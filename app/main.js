import { xBullWalletConnect } from "@creit.tech/xbull-wallet-connect";
import {
  Account,
  Address,
  Asset,
  Networks,
  Keypair,
  Operation,
  TransactionBuilder,
  xdr,
  nativeToScVal,
  scValToNative,
  Horizon,
} from "@stellar/stellar-sdk";
import {
  ChainClient,
  StateEngine,
  MemoryStore,
  deriveSk,
  deriveKeys,
  skSigningPayload,
  skSigningMessage,
  pointToBytes,
  commit,
  buildRegisterWitness,
  encodeRegisterData,
  buildWithdrawWitness,
  encodeWithdrawData,
} from "stellar-confidential-token-sdk";
import ids from "../testnet/deployment.json" with { type: "json" };
import privateIds from "../testnet/proof.json" with { type: "json" };
import { checkPrevious, confirmVault } from "./vault-confirm.js";
import { proofCall } from "./collateral.js";
import { prove } from "./proof.js";
import { invoke, readSourceAccount } from "./transactions.js";
import { walletActivity, blendAsset, blendPosition, readBlendPool, submitBlend, walletPositions } from "./blend.js";

const networkPassphrase = Networks.TESTNET;
const usdc = new Asset(
  "USDC",
  "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
);
const horizon = new Horizon.Server("https://horizon-testnet.stellar.org");
const client = new ChainClient({
  rpcUrl: "https://soroban-testnet.stellar.org",
  networkPassphrase,
  contracts: ids,
});
// The SDK uses an unfunded placeholder for read-only simulations. Supply its
// normal zero-sequence fallback locally. Real signers always use a fresh read.
const readSource = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";
const getAccount = client.server.getAccount.bind(client.server);
client.server.getAccount = async (id) =>
  id === readSource ? new Account(id, "0") : getAccount(id);
const proofClient = new ChainClient({...client.cfg, contracts:privateIds});
proofClient.server.getAccount = client.server.getAccount;
const addressArg = a => new Address(a).toScVal();
async function positionFor(address) {
  const h = [addressArg(address)];
  const [legacy, current] = await Promise.all([
    client.simulate(ids.vault, "position", h).then(scValToNative),
    proofClient.simulate(privateIds.vault, "position", h).then(scValToNative).catch(() => null),
  ]);
  // Never route a private deposit to the public contract on an RPC error.
  if (legacy.deposited || legacy.debt) return {...legacy, legacy:true};
  if (typeof current?.locked !== "boolean" || typeof current.debt !== "bigint" ||
      typeof current.nonce !== "bigint" || "deposited" in current)
    throw Error("Could not verify the collateral proof vault.");
  return {...current, legacy:false};
}
const scale = 10000000n;
function units(s) {
  if (!/^\d{1,12}(\.\d{1,7})?$/.test(s))
    throw Error("Enter USDC with up to seven decimal places.");
  const [a, b = ""] = s.split(".");
  const amount = BigInt(a) * scale + BigInt(b.padEnd(7, "0"));
  if (amount > 9223372036854775807n) throw Error("Amount too large.");
  return amount;
}
function format(n) {
  const neg = n < 0n;
  const abs = neg ? -n : n;
  const whole = abs / scale;
  const fracRaw = String(abs % scale).padStart(7, "0");
  const sign = neg ? "-" : "";
  if (abs === 0n) return "0.00";
  if (whole === 0n) {
    const trimmed = fracRaw.slice(0, 4).replace(/0+$/, "");
    return sign + "0." + (trimmed || "00");
  }
  return sign + whole.toLocaleString("en-US") + "." + fracRaw.slice(0, 2);
}
function formatExact(n) {
  return (
    n / scale +
    "." +
    String(n % scale)
      .padStart(7, "0")
      .replace(/0{1,5}$/, "")
  );
}
let session,
  busy = false;
function decodeSignature(raw) {
  const value = String(raw || "").trim();
  if (/^[a-f0-9]{128}$/i.test(value)) return Buffer.from(value, "hex");
  return Buffer.from(value, "base64");
}
function hasNativeXBull() {
  return Boolean(
    typeof window !== "undefined" &&
      (window?.webkit?.messageHandlers?.cordova_iab || window.xBullSDK),
  );
}
function ensureTapStyle() {
  if (typeof document === "undefined" || document.getElementById("xbullTapStyle"))
    return;
  const s = document.createElement("style");
  s.id = "xbullTapStyle";
  s.textContent =
    "#xbullTapBox{width:min(92vw,420px);margin:auto;padding:28px 24px;border:none;border-radius:22px;background:#131211;color:#fff;box-shadow:0 24px 64px rgba(0,0,0,.78);text-align:center;font-family:Helvetica Neue,Helvetica,Arial,sans-serif}" +
    "#xbullTapBox::backdrop{background:#000b;backdrop-filter:blur(4px)}" +
    "#xbullTapBox h3{margin:0 0 10px;font-size:20px;font-weight:600;color:#fff}" +
    "#xbullTapBox p{margin:0 0 22px;font-size:14px;line-height:1.45;color:#b5aba2}" +
    "#xbullTapBox .tap-go{display:block;width:100%;padding:14px 18px;border:none;border-radius:32px;background:#ff8433;color:#190d06;font-size:14px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;cursor:pointer;margin-bottom:10px}" +
    "#xbullTapBox .tap-go:disabled{opacity:.6;cursor:wait}" +
    "#xbullTapBox .tap-cancel{display:block;width:100%;padding:12px 18px;border:1px solid rgba(255,255,255,.14);border-radius:32px;background:transparent;color:#ff924e;font-size:13px;font-weight:600;cursor:pointer}";
  document.head.append(s);
}
// iOS Safari blocks window.open() after any await (connect, RPC, or ZK proving).
// For web-popup xBull on mobile/browsers without the extension, trigger every
// signing popup synchronously from a fresh user tap.
function runInXBullPopup({ title, body, button, start, cancelMessage }) {
  if (hasNativeXBull() || typeof document === "undefined") {
    return start();
  }
  ensureTapStyle();
  document.getElementById("xbullTapBox")?.remove();
  return new Promise((resolve, reject) => {
    const d = document.createElement("dialog");
    d.id = "xbullTapBox";
    d.innerHTML =
      "<h3></h3><p></p>" +
      '<button type="button" class="tap-go"></button>' +
      '<button type="button" class="tap-cancel">Cancel</button>';
    d.querySelector("h3").textContent = title;
    d.querySelector("p").textContent = body;
    const goBtn = d.querySelector(".tap-go");
    const cancelBtn = d.querySelector(".tap-cancel");
    goBtn.textContent = button;
    let activeCleanup;
    let settled = false;
    const finish = (fn) => {
      if (settled) return;
      settled = true;
      try {
        activeCleanup?.();
      } catch {}
      d.close();
      d.remove();
      fn();
    };
    cancelBtn.onclick = () =>
      finish(() => reject(Error(cancelMessage || "Canceled in xBull.")));
    d.addEventListener("cancel", (e) => {
      e.preventDefault();
      finish(() => reject(Error(cancelMessage || "Canceled in xBull.")));
    });
    goBtn.onclick = () => {
      // Must call start() synchronously here so Safari preserves the user gesture!
      goBtn.disabled = true;
      goBtn.textContent = "Waiting for xBull…";
      let started;
      try {
        started = start((cleanup) => {
          activeCleanup = cleanup;
        });
      } catch (err) {
        return finish(() => reject(err));
      }
      Promise.resolve(started).then(
        (res) => finish(() => resolve(res)),
        (err) => finish(() => reject(err)),
      );
    };
    document.body.append(d);
    d.showModal();
  });
}
function withPopupCheck(fn) {
  if (hasNativeXBull() || typeof window === "undefined") return fn();
  const origOpen = window.open;
  let blocked = false;
  window.open = function (...args) {
    const win = origOpen.apply(this, args);
    if (!win) blocked = true;
    return win;
  };
  try {
    const result = fn();
    if (blocked) {
      Promise.resolve(result).catch(() => {});
      throw Error(
        "Pop-up was blocked by your browser. Tap Allow pop-ups and try again.",
      );
    }
    return result;
  } finally {
    window.open = origOpen;
  }
}
function createXBullWallet(address) {
  return {
    address,
    async checkWallet(expected) {
      if (address !== expected)
        throw Error("xBull account changed. Reconnect your wallet.");
    },
    signMessage(message, opts = {}) {
      return runInXBullPopup({
        title: "Verify your wallet",
        body: "Tap below to sign the recovery message in xBull and unlock your confidential balance.",
        button: "Sign in xBull",
        cancelMessage: "xBull message signature canceled.",
        start: (onCleanup) => {
          const bridge = new xBullWalletConnect();
          onCleanup?.(() => bridge.closeConnections());
          try {
            return withPopupCheck(() =>
              bridge.signMessage(message, {
                address: opts.address ?? address,
                networkPassphrase: opts.networkPassphrase ?? networkPassphrase,
              }),
            ).finally(() => bridge.closeConnections());
          } catch (err) {
            bridge.closeConnections();
            throw err;
          }
        },
      });
    },
    signTransaction(xdr, opts = {}) {
      const label = opts.label || "transaction";
      return runInXBullPopup({
        title: "Approve " + label,
        body: "Tap below to open xBull and approve this Stellar Testnet transaction.",
        button: "Approve in xBull",
        cancelMessage: "Transaction canceled in xBull.",
        start: (onCleanup) => {
          const bridge = new xBullWalletConnect();
          onCleanup?.(() => bridge.closeConnections());
          try {
            return withPopupCheck(() =>
              bridge.sign({
                xdr,
                publicKey: opts.address ?? address,
                network: opts.networkPassphrase ?? networkPassphrase,
              }),
            )
              .then((signedTxXdr) => ({ signedTxXdr }))
              .finally(() => bridge.closeConnections());
          } catch (err) {
            bridge.closeConnections();
            throw err;
          }
        },
      });
    },
    disconnect() {},
  };
}
function exactUnits(n) {
  return `${n / scale}.${String(n % scale).padStart(7, "0")}`;
}
async function horizonBalance(address) {
  let account;
  try {
    account = await horizon.loadAccount(address);
  } catch (e) {
    if (e.response?.status === 404 || e.response?.statusCode === 404)
      return {
        value: 0n,
        xlm: 0n,
        hasTrustline: false,
        need: "Fund this address with test XLM, add test USDC in xBull and reconnect.",
      };
    throw Error("Cannot reach Stellar testnet.");
  }
  const native = account.balances.find((b) => b.asset_type === "native");
  const xlm = native ? units(native.balance) : 0n;
  const line = account.balances.find(
    (b) => b.asset_code === usdc.code && b.asset_issuer === usdc.issuer,
  );
  if (!line?.is_authorized)
    return {
      value: 0n,
      xlm,
      hasTrustline: false,
      need: "Add testnet USDC in xBull and reconnect before depositing.",
    };
  return { value: units(line.balance), xlm, hasTrustline: true, need: null };
}

// The account and its exact USDC trustline come from the same Stellar ledger.
// This also works during an outage of Horizon's account endpoint.
async function ledgerBalance(address, extra = []) {
  const accountId = Keypair.fromPublicKey(address).xdrAccountId();
  const native = xdr.LedgerKey.account(new xdr.LedgerKeyAccount({ accountId }));
  const trust = xdr.LedgerKey.trustline(new xdr.LedgerKeyTrustLine({
    accountId, asset: usdc.toTrustLineXDRObject(),
  }));
  const { entries, latestLedger } = await client.server.getLedgerEntries(native, trust, ...extra);
  const find = key => entries.find(e => e.key.toXDR("base64") === key.toXDR("base64"))?.val;
  const account = find(native)?.account();
  if (!account) throw Error("Wallet account missing from ledger.");
  const line = find(trust)?.trustLine();
  const hasTrustline = !!(line && (line.flags() & 1));
  return {
    ...(extra.length ? { latestLedger, extra:extra.map(k=>find(k)?.contractData().val()) } : {}),
    value: hasTrustline ? BigInt(line.balance().toString()) : 0n,
    xlm: BigInt(account.balance().toString()),
    hasTrustline,
    need: hasTrustline ? null : "Add testnet USDC in xBull and reconnect before depositing.",
  };
}

// One ledger read verifies the wallet, loan and commitment at the same height.
// Replaying token history is only needed when preparing a fresh proof.
async function confirmedBalances(s, before, receipt, delta, loanDelta, outcome) {
  const h = addressArg(s.address);
  const key = (contract, entry) => xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({
    contract:new Address(contract).toScAddress(), key:entry,
    durability:xdr.ContractDataDurability.persistent(),
  }));
  const account = xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("Account"), h]);
  const balance = await ledgerBalance(s.address, [
    key(privateIds.vault,h), key(privateIds.token,account),
  ]);
  if (balance.latestLedger < receipt.ledger || balance.extra.some(v=>!v)) return null;
  const [p, token] = balance.extra.map(v=>scValToNative(v));
  const opening = outcome ?? (await s.engine.current()).spendable;
  const deposited = before.private + delta;
  if (!balance.hasTrustline || balance.value !== before.public-delta+loanDelta ||
      p.debt !== before.debt+loanDelta || p.nonce <= before.position.nonce ||
      p.locked !== (deposited>0n) || opening.v !== deposited ||
      !Buffer.from(token.spending_public_key).equals(Buffer.from(pointToBytes(s.keys.Y))) ||
      !Buffer.from(token.spendable_commitment).equals(Buffer.from(pointToBytes(commit(opening.v, opening.r)))))
    return null;
  s.verified = {nonce:p.nonce, deposited};
  return {...before, public:balance.value, xlm:balance.xlm, position:p,
    private:deposited, deposited, debt:p.debt, registered:true};
}

async function publicBalance(address) {
  let timer;
  try {
    // Give RPC a head start. On a slow read, accept the first successful
    // answer. Neither source ever reads cached UI balances for signing.
    const primary = ledgerBalance(address);
    const backup = new Promise((resolve) => {
      timer = setTimeout(resolve, 550);
      primary.catch(() => resolve());
    }).then(() => horizonBalance(address));
    return await Promise.any([primary, backup]);
  } catch {
    throw Error("Cannot reach Stellar testnet.");
  } finally {
    clearTimeout(timer);
  }
}
async function confidentialState(s) {
  const account = await s.client.confidentialBalance(s.address);
  if (!account) return null;
  if (!Buffer.from(pointToBytes(account.spendingKey)).equals(Buffer.from(pointToBytes(s.keys.Y))))
    throw Error("Confidential account does not match this wallet.");
  return s.engine.sync();
}
async function sync(s, route) {
  const [balance, confidential, position] = await Promise.all([
    publicBalance(s.address), confidentialState(s), route ?? positionFor(s.address),
  ]);
  const value = confidential?.spendable.v ?? 0n;
  if (position.legacy !== s.legacy && (position.locked || position.legacy || value))
    throw Error("Vault changed. Reconnect your wallet.");
  const deposited = position.legacy ? position.deposited : position.locked ? value : 0n;
  if (position.locked && !value) throw Error("Could not verify confidential collateral.");
  const state = {
    address:s.address, public:balance.value, xlm:balance.xlm, hasTrustline:balance.hasTrustline,
    deposited, debt:position.debt, need:balance.need, private:s.legacy ? value : deposited,
    registered:!!confidential, position, legacy:position.legacy, needsProofAccess:false,
  };
  if (!s.legacy) s.verified = {nonce:position.nonce, deposited};
  return state;
}
async function openWallet() {
  const bridge = new xBullWalletConnect();
  try {
    const address = await withPopupCheck(() => bridge.connect());
    if (!address) throw Error("Wallet connection cancelled.");
    return createXBullWallet(address);
  } catch (error) {
    // Closing the xBull popup completes its connection stream without a value.
    if (error?.name === "EmptyError" || error?.message === "no elements in sequence")
      throw Error("Wallet connection cancelled.");
    throw Error(error?.message || "Connection declined in xBull.");
  } finally {
    bridge.closeConnections();
  }
}
async function connect(status = () => {}) {
  if (busy) throw Error("A request is in progress.");
  busy = true;
  let wallet;
  try {
    status("Opening xBull…");
    wallet = await openWallet();
    return await loadWallet(wallet, status);
  } catch (error) {
    await wallet?.disconnect?.();
    throw error;
  } finally {
    busy = false;
  }
}
async function loadWallet(wallet, status) {
  const previous = session;
  const { address } = wallet;
  await wallet.checkWallet(address);
  if (previous?.address === address && previous.engine && previous.keys && previous.legacy === (await positionFor(address)).legacy) {
    const snapshot = await sync(previous);
    if (session !== previous) throw Error("Wallet disconnected.");
    return snapshot;
  }
  const [network, wrapped, position] = await Promise.all([
    client.server.getNetwork(),
    client.simulate(ids.vault, "token", []), positionFor(address),
  ]);
  if (
    network.passphrase !== networkPassphrase ||
    scValToNative(wrapped) !== ids.token ||
    usdc.contractId(networkPassphrase) !== ids.underlying
  )
    throw Error("Unexpected testnet configuration.");
  const legacy = position.legacy;
  const token = legacy ? ids.token : privateIds.token;
  if (!legacy) {
    const config = scValToNative(await client.simulate(privateIds.vault,"settings",[]));
    if (config.token !== token || config.pool !== privateIds.pool || config.asset !== ids.underlying ||
        config.wrap !== privateIds.wrap) throw Error("Unexpected proof vault settings.");
  }
  // This deterministic SEP-53 signature is secret. Never persist or submit it.
  status("Sign the message in xBull to access your confidential balance.");
  const msg = new TextDecoder().decode(skSigningMessage(token, address));
  const response = await wallet.signMessage(msg, {
    networkPassphrase,
    address,
  });
  if (response?.error || !response?.signedMessage)
    throw Error("xBull message signature required to access the vault.");
  const signature = decodeSignature(response.signedMessage);
  if (
    !Keypair.fromPublicKey(address).verify(
      Buffer.from(skSigningPayload(token, address)),
      signature,
    )
  )
    throw Error("Invalid xBull signature.");
  const derived = deriveSk(signature, token, address);
  const keys = deriveKeys(derived.sk, derived.addrF);
  signature.fill(0);
  const cursor =
    Number(localStorage.getItem("start:" + token + address)) || 1;
  const engine = legacy ? createEngine(keys,address,cursor) : new StateEngine({client:proofClient,keys,address,store:new MemoryStore(),fromLedger:privateIds.tokenLedger});
  const next = { address, keys, engine, wallet, legacy, client:legacy ? client : proofClient };
  status("Checking Stellar testnet…");
  const result = await balanceRead(sync(next));
  await wallet.checkWallet(address);
  if (session !== previous) throw Error("Wallet disconnected.");
  session = next;
  return result;
}
function createEngine(keys, address, fromLedger) {
  return new StateEngine({ client, keys, address, store: new MemoryStore(), fromLedger });
}
// Borrow and repay move public USDC only. Never use a partial read to sign.
async function loanState(address) {
  const snapshot = await syncPublicOnly(address);
  if (typeof snapshot.public !== "bigint" || typeof snapshot.xlm !== "bigint" ||
      typeof snapshot.deposited !== "bigint" || typeof snapshot.debt !== "bigint")
    throw Error("Could not verify wallet and vault balances.");
  return snapshot;
}
async function readLiquidity(legacy = window.pos?.legacy) {
  try {
    const value = scValToNative(await client.simulate(ids.underlying, "balance", [
      new Address(legacy ? ids.pool : privateIds.pool).toScVal(),
    ]));
    if (typeof value === "bigint" && value >= 0n) return value;
  } catch {}
  throw Error("Could not check lending pool availability. Try again.");
}

async function transact(kind, amount, status = () => {}) {
  let s = session;
  if (!s || busy)
    throw Error("Reconnect xBull or wait for the active transaction.");
  if (
    !["Deposit", "Borrow", "Repay", "Withdraw"].includes(kind) ||
    typeof amount !== "bigint" ||
    amount <= 0n
  )
    throw Error("Invalid transaction.");
  busy = true;
  let hash;
  try {
    const loan = kind === "Borrow" || kind === "Repay";
    const deposit = kind === "Deposit";
    await s.wallet.checkWallet(s.address);
    let before, liquidity, source;
    await checkPrevious(client.server, s.address);
    const route = await balanceRead(positionFor(s.address));
    let restored;
    if (deposit && route.legacy && !window.pos?.legacy) throw Error("Vault changed. Review your position before depositing.");
    if (s !== session) throw Error("Wallet disconnected.");
    if (route.legacy && loan && s.partial) s.legacy = true;
    if (s.legacy !== route.legacy || !s.engine && !route.legacy) {
      restored = await loadWallet(s.wallet, status);
      s = session;
    }
    if (!s || session !== s) throw Error("Wallet disconnected.");
    if (!s.legacy) {
      [before, liquidity] = await balanceRead(Promise.all([restored ?? sync(s,route), kind === "Borrow" ? readLiquidity(false) : null]));
    } else if (loan) {
      [before, liquidity, source] = await Promise.all([
        loanState(s.address),
        kind === "Borrow" ? readLiquidity(true) : null,
        readSourceAccount(client.server, s.address),
      ]);
    } else if (!s.keys || !s.engine) {
      before = await loadWallet(s.wallet, status);
      s = session;
      if (!s?.keys || !s?.engine)
        throw Error("Reconnect xBull to continue.");
    } else before = await sync(s);
    if (session !== s) throw Error("Wallet disconnected.");
    const { address, keys } = s;
    if (before.need) throw Error(before.need);
    if (s.legacy && !before.legacy)
      throw Error("Earlier position closed. Reconnect to use the proof vault.");
    if (kind === "Borrow" && amount > before.deposited / 2n - before.debt)
      throw Error("Exceeds 50% of recorded deposits.");
    if (kind === "Borrow" && amount > liquidity)
      throw Error("The lending pool has less USDC available now. Review your loan amount.");
    if (kind === "Repay" && amount !== before.debt)
      throw Error("Repay the full outstanding balance.");
    if (kind === "Withdraw" && before.debt)
      throw Error("Repay your loan in full first.");
    if (
      kind !== "Borrow" &&
      amount > (kind === "Withdraw" ? before.private : before.public)
    )
      throw Error("Insufficient USDC.");
    const signer = {
      confirm: confirmVault,
      publicKey: address,
      source,
      async sign(tx) {
        if (session !== s) throw Error("Wallet disconnected.");
        await s.wallet.checkWallet(address);
        status("Approve in xBull.");
        const { signedTxXdr, error } = await s.wallet.signTransaction(tx, {
          networkPassphrase,
          address,
          label: {
            Deposit: "deposit",
            Borrow: "borrow",
            Repay: "repayment",
            Withdraw: "withdrawal",
          }[kind],
        });
        if (error || !signedTxXdr)
          throw Error("Transaction declined in xBull.");
        const signed = TransactionBuilder.fromXDR(
          signedTxXdr,
          networkPassphrase,
        );
        const original = TransactionBuilder.fromXDR(tx, networkPassphrase);
        if (
          signed.source !== address ||
          !Buffer.from(original.hash()).equals(Buffer.from(signed.hash())) ||
          !signed.signatures.some((sig) =>
            Keypair.fromPublicKey(address).verify(
              signed.hash(),
              sig.signature(),
            ),
          )
        )
          throw Error("Invalid transaction signature.");
        if (session !== s) throw Error("Wallet disconnected.");
        status("Confirming on Stellar testnet…");
        return signedTxXdr;
      },
    };
    if (!s.legacy) {
      const [target, method, args, outcome] = await balanceRead(
        proofCall(proofClient, s, kind, amount, before, status), 45000,
        "Collateral verification timed out. Nothing was sent.",
      );
      hash = await invoke(client.server, target, method, args, signer);
      const delta = deposit ? amount : kind === "Withdraw" ? -amount : 0n;
      const loanDelta = kind === "Borrow" ? amount : kind === "Repay" ? -amount : 0n;
      const quick = await balanceRead(confirmedBalances(s,before,signer.receipt,delta,loanDelta,outcome), 2200).catch(()=>null);
      if (quick) return {...quick,hash};
      const after = await balanceRead(sync(s), 3500);
      if (after.private === before.private + delta && after.debt === before.debt + loanDelta &&
          after.public === before.public - delta + loanDelta && after.position.locked === (after.private>0n))
        return {...after,hash};
      throw Error("Check proof vault balance.");
    }
    const proofKey = () =>
      client.simulate(ids.verifier, "get_verification_key", [
        xdr.ScVal.scvU32(deposit ? 0 : 1),
      ]);
    status(
      "Preparing " +
        {
          Deposit: "deposit",
          Borrow: "loan",
          Repay: "repayment",
          Withdraw: "withdrawal",
        }[kind] +
        "…",
    );
    const args = [
      new Address(address).toScVal(),
      nativeToScVal(amount, { type: "i128" }),
    ];
    if (deposit) {
      let registration = xdr.ScVal.scvVoid();
      if (!before.registered) {
        const [ledger, key] = await Promise.all([client.latestLedger(), proofKey()]);
        localStorage.setItem("start:" + ids.token + address, String(ledger));
        // A new account has no earlier token events to replay after registration.
        s.engine = createEngine(keys, address, ledger);
        const witness = buildRegisterWitness(keys, address);
        const [proof, account] = await Promise.all([
          prove("register", witness.inputs, key.bytes()),
          readSourceAccount(client.server, address),
        ]);
        signer.source = account;
        registration = encodeRegisterData(witness, proof);
      }
      // A single host invocation, one wallet signature and one transaction hash.
      args.push(registration);
    } else if (kind === "Withdraw") {
      const [{ v, r }, kAudS, key] = await Promise.all([
        s.engine.spendableForProof(), client.auditorKey(0), proofKey(),
      ]);
      const witness = buildWithdrawWitness({
        keys,
        v,
        r,
        amount,
        kAudS,
      });
      const [proof, account] = await Promise.all([
        prove("withdraw", witness.inputs, key.bytes()),
        readSourceAccount(client.server, address),
      ]);
      signer.source = account;
      args.push(encodeWithdrawData(witness, proof));
    }
    hash = await invoke(client.server, ids.vault, kind.toLowerCase(), args, signer);
    const change = deposit ? amount : kind === "Withdraw" ? -amount : 0n;
    const loanChange =
      kind === "Borrow" ? amount : kind === "Repay" ? -amount : 0n;
    const expectedDeposit = before.deposited + change;
    for (let i = 0; i < 4; i++) {
      const after = await (loan ? loanState(address) : sync(s));
      if (
        after.private === before.private + change &&
        after.public === before.public - change + loanChange &&
        after.debt === before.debt + loanChange &&
        after.deposited === (expectedDeposit > 0n ? expectedDeposit : 0n)
      )
        return { ...after, hash };
      if (i < 3) await new Promise((done) => setTimeout(done, 500));
    }
    throw Error("Check balance.");
  } catch (e) {
    if (kind === "Borrow" && !hash && /simulate borrow failed:.*Contract, #10/.test(e.message)) {
      const available = await readLiquidity();
      if (available < amount)
        throw Error("Insufficient USDC in the lending pool. Review your loan amount.");
    }
    if (hash) throw Object.assign(Error("Confirmed on Stellar. Reconnect to refresh your balance. Do not resubmit."), {hash,confirmed:true});
    throw e;
  } finally {
    busy = false;
  }
}
async function fundTestnet(status = () => {}) {
  const s = session;
  if (!s || busy)
    throw Error("Reconnect xBull or wait for the active transaction.");
  busy = true;
  try {
    const { address } = s;
    await s.wallet.checkWallet(address);
    let account;
    try {
      account = await horizon.loadAccount(address);
    } catch (e) {
      if (e.response?.status !== 404 && e.response?.statusCode !== 404)
        throw Error("Cannot reach Stellar testnet.");
      status("Funding test XLM via Friendbot…");
      const r = await fetch(
        "https://friendbot.stellar.org/?addr=" + encodeURIComponent(address),
      );
      if (!r.ok) throw Error("Friendbot failed. Try again in a moment.");
      account = await horizon.loadAccount(address);
    }
    const native = account.balances.find((b) => b.asset_type === "native");
    const xlm = native ? units(native.balance) : 0n;
    if (xlm < 5n * scale) {
      status("Funding test XLM via Friendbot…");
      const r = await fetch(
        "https://friendbot.stellar.org/?addr=" + encodeURIComponent(address),
      );
      if (!r.ok) throw Error("Friendbot failed. Try again in a moment.");
      account = await horizon.loadAccount(address);
    }
    const refreshedNative = account.balances.find(
      (b) => b.asset_type === "native",
    );
    const currentXlm = refreshedNative ? units(refreshedNative.balance) : 0n;
    const hasUsdcLine = account.balances.some(
      (b) =>
        b.asset_code === usdc.code &&
        b.asset_issuer === usdc.issuer &&
        b.is_authorized,
    );

    status("Finding Testnet DEX swap route…");
    let swapOp = null;
    for (const pct of [40n, 25n, 10n, 5n]) {
      const sendAmount = (currentXlm * pct) / 100n;
      if (sendAmount <= 0n) continue;
      const paths = await horizon
        .strictSendPaths(Asset.native(), exactUnits(sendAmount), [usdc])
        .call()
        .catch(() => ({ records: [] }));
      const best = paths.records
        .filter((rec) => Number(rec.destination_amount) > 0)
        .sort(
          (a, b) =>
            Number(b.destination_amount) - Number(a.destination_amount),
        )[0];
      if (best) {
        const destUnits = units(best.destination_amount);
        const destMin = (destUnits * 90n) / 100n;
        swapOp = Operation.pathPaymentStrictSend({
          sendAsset: Asset.native(),
          sendAmount: exactUnits(sendAmount),
          destination: address,
          destAsset: usdc,
          destMin: exactUnits(destMin > 0n ? destMin : 1n),
          path: best.path.map((p) =>
            p.asset_type === "native"
              ? Asset.native()
              : new Asset(p.asset_code, p.asset_issuer),
          ),
        });
        break;
      }
    }
    if (!swapOp) {
      const paths = await horizon
        .strictReceivePaths([Asset.native()], usdc, "10.0000000")
        .call()
        .catch(() => ({ records: [] }));
      const best = paths.records[0];
      if (!best)
        throw Error(
          "Test XLM is funded, but no Testnet DEX path to USDC was available right now.",
        );
      swapOp = Operation.pathPaymentStrictReceive({
        sendAsset: Asset.native(),
        sendMax: exactUnits((units(best.source_amount) * 115n) / 100n),
        destination: address,
        destAsset: usdc,
        destAmount: "10.0000000",
        path: best.path.map((p) =>
          p.asset_type === "native"
            ? Asset.native()
            : new Asset(p.asset_code, p.asset_issuer),
        ),
      });
    }

    const txBuilder = new TransactionBuilder(account, {
      fee: "1000",
      networkPassphrase,
    });
    if (!hasUsdcLine) txBuilder.addOperation(Operation.changeTrust({ asset: usdc }));
    txBuilder.addOperation(swapOp);
    const unsignedXdr = txBuilder.setTimeout(90).build().toXDR();

    status("Approve in xBull to receive Testnet USDC…");
    const { signedTxXdr, error } = await s.wallet.signTransaction(unsignedXdr, {
      networkPassphrase,
      address,
      label: "funding swap",
    });
    if (error || !signedTxXdr) throw Error("Funding canceled in xBull.");
    const signed = TransactionBuilder.fromXDR(signedTxXdr, networkPassphrase);
    const original = TransactionBuilder.fromXDR(unsignedXdr, networkPassphrase);
    if (
      signed.source !== address ||
      !Buffer.from(original.hash()).equals(Buffer.from(signed.hash())) ||
      !signed.signatures.some((sig) =>
        Keypair.fromPublicKey(address).verify(signed.hash(), sig.signature()),
      )
    ) {
      throw Error("Invalid transaction signature.");
    }
    status("Confirming on Stellar testnet…");
    const submitted = await horizon.submitTransaction(signed);
    const after = await (s.engine ? sync(s) : loanState(address));
    return { ...after, hash: submitted.hash };
  } finally {
    busy = false;
  }
}
function balanceRead(request, limit = 9000, message = "Balance read timed out.") {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(Error(message)), limit);
  });
  return Promise.race([request, timeout]).finally(() => clearTimeout(timer));
}
async function syncPublicOnly(address, onWallet) {
  // A temporary RPC failure must not hide valid Horizon balances (or vice versa).
  const limit = onWallet ? 2300 : undefined;
  const [wallet, vault] = await Promise.allSettled([
    balanceRead(publicBalance(address), limit).then(balance => {
      onWallet?.(balance);
      return balance;
    }),
    balanceRead(positionFor(address), limit),
  ]);
  const snapshot = { address, partial: true };
  if (wallet.status === "fulfilled") {
    const { value, xlm, hasTrustline, need } = wallet.value;
    Object.assign(snapshot, { public: value, xlm, hasTrustline, need });
  }
  if (vault.status === "fulfilled") {
    const p = vault.value;
    const verified = session?.address === address && session.verified;
    const available = verified && verified.nonce === p.nonce;
    const deposited = p.legacy ? p.deposited : p.locked && available ? verified.deposited : 0n;
    Object.assign(snapshot, { deposited, debt:p.debt, private:deposited, legacy:p.legacy,
      needsProofAccess:!!p.locked && !available, registered:deposited>0n || p.debt>0n });
  }
  return snapshot;
}
async function restoreSession(address, { interactive = false, status = () => {}, onWallet } = {}) {
  if (!address || busy) return null;
  if (!interactive) {
    // Immediate non-intrusive read-only restore on reload (never pops up iOS dialog unexpectedly).
    if (session?.address !== address) session = {
      address,
      keys: null,
      engine: null,
      wallet: createXBullWallet(address),
      partial: true,
    };
    return syncPublicOnly(address, onWallet);
  }
  busy = true;
  try {
    const wallet = createXBullWallet(address);
    return await loadWallet(wallet, status);
  } finally {
    busy = false;
  }
}
async function readYield(address, pool, withdraw) {
  const [position, balance] = await Promise.all([
    blendPosition(client, ids.underlying, address, pool, withdraw),
    publicBalance(address),
  ]);
  return { ...position, wallet: balance.value, xlm: balance.xlm, hasTrustline: balance.hasTrustline, need: balance.need };
}

async function transactYield(address, kind, amount, all, status, pool) {
  const s = session;
  if (!s || s.address !== address || busy)
    throw Error("Reconnect xBull or wait for the active transaction.");
  if (!["Deposit", "Withdraw"].includes(kind) || typeof amount !== "bigint" || amount <= 0n)
    throw Error("Enter a valid amount.");
  busy = true;
  try {
    const withdraw = kind === "Withdraw";
    const xlm = blendAsset(pool, ids.underlying) !== ids.underlying;
    const [position, vault] = await Promise.all([
      readYield(address, pool, withdraw),
      !withdraw && !xlm ? positionFor(address) : null,
    ]);
    if (!xlm && !position.hasTrustline) throw Error("Add the testnet USDC trustline in xBull.");
    if (withdraw) {
      if (!position.total || (!all && amount > position.total))
        throw Error("Check your current Blend balance.");
    } else if (xlm) {
      if (!position.enabled || amount > position.xlm)
        throw Error("Check your XLM balance and pool availability.");
    } else {
      const { debt } = vault;
      if (!position.enabled || position.allocated === null || amount > position.wallet ||
          amount + position.allocated > debt)
        throw Error("Check your wallet balance and remaining borrowed USDC.");
    }
    return await submitBlend({
      client, pool, usdc: ids.underlying, owner: address, wallet: s.wallet,
      current: () => session === s, amount, withdraw, all, status,
    });
  } finally {
    busy = false;
  }
}

window.gate = Object.freeze({
  // Load only public proof code while the user enters the amount. No wallet
  // unlock, proof generation or submission is performed by this warm-up.
  warmProof() {
    return Promise.allSettled([
      import("/runtime/bb/index.js"),
      import("/runtime/bb/barretenberg.js"),
    ]);
  },
  readLiquidity,
  readYieldPositions: (owner) => walletPositions(client, ids.underlying, owner),
  readActivity: (owner) => walletActivity(horizon, usdc, owner, units, ids.vault, privateIds),
  readBalances: syncPublicOnly,
  readYieldPool: (id) => readBlendPool(id, ids.underlying),
  readYield: (owner, pool) => blendPosition(client, ids.underlying, owner, pool),
  transactYield,
  connect,
  restoreSession,
  format,
  formatExact,
  units,
  transact,
  fundTestnet,
  disconnect() {
    const prev = session;
    session = null;
    try {
      localStorage.removeItem("vautra_last_wallet");
    } catch {}
    Promise.resolve(prev?.wallet?.disconnect?.()).catch(() => {});
  },
});
