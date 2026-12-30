import {
  StellarWalletsKit,
  Networks as KitNetworks,
  SwkAppDarkTheme,
} from "@creit.tech/stellar-wallets-kit";
import { defaultModules } from "@creit.tech/stellar-wallets-kit/modules/utils";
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
} from "stellar-confidential-token-sdk";
import ids from "../testnet/proof.json" with { type: "json" };
import legacyIds from "../testnet/deployment.json" with { type: "json" };
import { proofCall, warmThreshold } from "./collateral.js";
import { invoke, readSourceAccount } from "./transactions.js";
import { walletActivity, blendAsset, blendPosition, readBlendPool, submitBlend, walletPositions } from "./blend.js";

const networkPassphrase = Networks.TESTNET;
const WALLET_ID_KEY = "vautra_wallet_id";
let kitReady = false;
const WALLET_BADGES = {
  albedo: ["#1b2234", "#93c5fd", "A"],
  xbull: ["#241838", "#f59e0b", "xB"],
  varial: ["#26150b", "#ea7f2e", "V"],
  fordefi: ["#102a30", "#38bdf8", "F"],
  rabet: ["#1f2430", "#e5e7eb", "R"],
  lobstr: ["#0d2847", "#60a5fa", "L"],
  hana: ["#231636", "#c084fc", "H"],
  klever: ["#2e1233", "#f472b6", "K"],
  onekey: ["#0e2e1c", "#4ade80", "1K"],
  bitget: ["#0a2d3d", "#22d3ee", "B"],
  cactus: ["#112e1e", "#86efac", "C"],
};
function walletIconSvg(name = "", id = "") {
  const key = (id + " " + name).toLowerCase();
  const match = Object.entries(WALLET_BADGES).find(([k]) => key.includes(k));
  const [bg, fg, label] = match ? match[1] : ["#232225", "#f3f4f6", (name.trim()[0] || "W").toUpperCase()];
  const fontSize = label.length > 1 ? 16 : 20;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 44 44"><rect width="44" height="44" rx="22" fill="${bg}"/><rect x="1" y="1" width="42" height="42" rx="21" fill="none" stroke="${fg}" stroke-opacity="0.35" stroke-width="1.5"/><text x="22" y="22" dy=".36em" text-anchor="middle" font-family="system-ui,-apple-system,sans-serif" font-size="${fontSize}" font-weight="700" fill="${fg}">${label}</text></svg>`;
  return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
}
function ensureKit() {
  if (kitReady || typeof window === "undefined") return;
  kitReady = true;
  const modules = defaultModules().map((m) => {
    if (typeof m.productIcon === "string" && !m.productIcon.startsWith("data:")) {
      Object.defineProperty(m, "productIcon", {
        value: walletIconSvg(m.productName, m.productId),
        configurable: true,
        enumerable: true,
      });
    }
    return m;
  });
  StellarWalletsKit.init({
    network: KitNetworks.TESTNET,
    modules,
    theme: SwkAppDarkTheme,
  });
}
function saveWalletId(id) {
  if (!id) return;
  try { localStorage.setItem(WALLET_ID_KEY, id); } catch {}
}
function readWalletId() {
  try { return localStorage.getItem(WALLET_ID_KEY) || "xbull"; } catch { return "xbull"; }
}
function clearWalletId() {
  try { localStorage.removeItem(WALLET_ID_KEY); } catch {}
}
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
function createKitWallet(address, walletId = "xbull") {
  ensureKit();
  if (walletId) {
    try { StellarWalletsKit.setWallet(walletId); } catch {}
  }
  const labelFor = walletId === "varial" ? "Varial" : walletId === "xbull" ? "xBull" : "your wallet";
  const needsXBullTap = () => walletId === "xbull" && !hasNativeXBull();
  return {
    address,
    walletId,
    async checkWallet(expected) {
      if (address !== expected)
        throw Error("Connected wallet account changed. Reconnect your wallet.");
    },
    signMessage(message, opts = {}) {
      const exec = () => {
        if (walletId) {
          try { StellarWalletsKit.setWallet(walletId); } catch {}
        }
        return StellarWalletsKit.signMessage(message, {
          address: opts.address ?? address,
          networkPassphrase: opts.networkPassphrase ?? networkPassphrase,
        });
      };
      if (!needsXBullTap()) return exec();
      return runInXBullPopup({
        title: "Verify your wallet",
        body: "Tap below to sign the recovery message in xBull and unlock your confidential balance.",
        button: "Sign in xBull",
        cancelMessage: "xBull message signature canceled.",
        start: () => withPopupCheck(exec),
      });
    },
    signTransaction(xdr, opts = {}) {
      const label = opts.label || "transaction";
      const exec = () => {
        if (walletId) {
          try { StellarWalletsKit.setWallet(walletId); } catch {}
        }
        return StellarWalletsKit.signTransaction(xdr, {
          address: opts.address ?? address,
          networkPassphrase: opts.networkPassphrase ?? networkPassphrase,
        });
      };
      if (!needsXBullTap()) return exec();
      return runInXBullPopup({
        title: "Approve " + label,
        body: "Tap below to open " + labelFor + " and approve this Stellar Testnet transaction.",
        button: "Approve in " + labelFor,
        cancelMessage: "Transaction canceled in " + labelFor + ".",
        start: () => withPopupCheck(exec),
      });
    },
    async disconnect() {
      try { await StellarWalletsKit.disconnect(); } catch {}
    },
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
async function ledgerBalance(address) {
  const accountId = Keypair.fromPublicKey(address).xdrAccountId();
  const native = xdr.LedgerKey.account(new xdr.LedgerKeyAccount({ accountId }));
  const trust = xdr.LedgerKey.trustline(new xdr.LedgerKeyTrustLine({
    accountId, asset: usdc.toTrustLineXDRObject(),
  }));
  const { entries } = await client.server.getLedgerEntries(native, trust);
  const find = key => entries.find(e => e.key.toXDR("base64") === key.toXDR("base64"))?.val;
  const account = find(native)?.account();
  if (!account) throw Error("Wallet account missing from ledger.");
  const line = find(trust)?.trustLine();
  const hasTrustline = !!(line && (line.flags() & 1));
  return {
    value: hasTrustline ? BigInt(line.balance().toString()) : 0n,
    xlm: BigInt(account.balance().toString()),
    hasTrustline,
    need: hasTrustline ? null : "Add testnet USDC in xBull and reconnect before depositing.",
  };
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
const sessionKeyName = (address) => "vautra_key:" + ids.token + ":" + address;
function saveSessionKey(address, derived) {
  if (!address || !derived) return;
  try {
    localStorage.setItem(
      sessionKeyName(address),
      JSON.stringify({ sk: String(derived.sk), addrF: String(derived.addrF) }),
    );
  } catch {}
}
function readSessionKey(address) {
  if (!address) return null;
  try {
    const raw = JSON.parse(localStorage.getItem(sessionKeyName(address)));
    if (!raw || !/^\d+$/.test(raw.sk) || !/^\d+$/.test(raw.addrF)) return null;
    return { sk: BigInt(raw.sk), addrF: BigInt(raw.addrF) };
  } catch {
    return null;
  }
}
function clearSessionKey(address) {
  if (!address) return;
  try { localStorage.removeItem(sessionKeyName(address)); } catch {}
}

const openingKey = (address) => "vautra_opening:" + ids.vault + ":" + address;
function saveOpening(address, opening, nonce) {
  if (!address || !opening) return;
  try {
    localStorage.setItem(
      openingKey(address),
      JSON.stringify({ v: String(opening.v), r: String(opening.r), nonce: String(nonce ?? 0n) }),
    );
  } catch {}
}
function readOpening(address) {
  try {
    const raw = JSON.parse(localStorage.getItem(openingKey(address)));
    if (!raw || !/^\d+$/.test(raw.v) || !/^\d+$/.test(raw.r)) return null;
    return { v: BigInt(raw.v), r: BigInt(raw.r), nonce: /^\d+$/.test(raw.nonce) ? BigInt(raw.nonce) : 0n };
  } catch {
    return null;
  }
}
function clearOpening(address) {
  if (!address) return;
  try { localStorage.removeItem(openingKey(address)); } catch {}
}
function commitmentMatches(ct, opening) {
  if (!ct?.spendableBalance || !opening) return false;
  try {
    return commit(opening.v, opening.r).equals(ct.spendableBalance);
  } catch {
    return false;
  }
}

async function confidentialState(s) {
  const account = await client.confidentialBalance(s.address);
  if (!account) return null;
  if (!Buffer.from(pointToBytes(account.spendingKey)).equals(Buffer.from(pointToBytes(s.keys.Y))))
    throw Error("Confidential account does not match this wallet.");
  return s.engine.sync();
}
async function legacyDebt(address) {
  try {
    const raw = await client.simulate(legacyIds.vault, "position", [new Address(address).toScVal()]);
    const debt = scValToNative(raw)?.debt;
    return typeof debt === "bigint" && debt > 0n ? debt : 0n;
  } catch {
    return 0n;
  }
}

async function sync(s) {
  const [balance, confidential, raw, oldDebt] = await Promise.all([
    publicBalance(s.address),
    confidentialState(s),
    client.simulate(ids.vault, "position", [new Address(s.address).toScVal()]),
    legacyDebt(s.address),
  ]);
  const position = scValToNative(raw);
  const opening = confidential?.spendable ?? { v: 0n, r: 0n };
  const deposited = position.locked ? opening.v : 0n;
  if (confidential) saveOpening(s.address, opening, position.nonce);
  else clearOpening(s.address);
  return {
    address: s.address,
    public: balance.value,
    xlm: balance.xlm,
    hasTrustline: balance.hasTrustline,
    deposited,
    debt: position.debt,
    yieldDebt: position.debt + oldDebt,
    need: balance.need,
    private: deposited,
    registered: !!confidential,
    position,
    opening,
    needsUnlock: false,
  };
}
async function openWallet(walletId) {
  ensureKit();
  try {
    let address;
    let selectedId = walletId;
    if (walletId && walletId !== "modal") {
      StellarWalletsKit.setWallet(walletId);
      const res =
        walletId === "xbull"
          ? await withPopupCheck(() => StellarWalletsKit.fetchAddress())
          : await StellarWalletsKit.fetchAddress();
      address = res?.address;
    } else {
      const res = await StellarWalletsKit.authModal();
      address = res?.address;
      try {
        selectedId = StellarWalletsKit.selectedModule?.productId || "xbull";
      } catch {
        selectedId = "xbull";
      }
    }
    if (!address) throw Error("Wallet connection cancelled.");
    saveWalletId(selectedId);
    return createKitWallet(address, selectedId);
  } catch (error) {
    if (error?.name === "EmptyError" || error?.message === "no elements in sequence")
      throw Error("Wallet connection cancelled.");
    throw Error(error?.message || "Wallet connection declined.");
  }
}
async function connect(status = () => {}, walletId) {
  if (busy) throw Error("A request is in progress.");
  busy = true;
  let wallet;
  try {
    status(walletId === "varial" ? "Opening Varial…" : walletId === "xbull" ? "Opening xBull…" : "Opening Stellar Wallets Kit…");
    wallet = await openWallet(walletId);
    const result = await loadWallet(wallet, status);
    return { ...result, walletId: wallet.walletId };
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
  if (previous?.address === address && previous.engine && previous.keys) {
    const snapshot = await sync(previous);
    if (session !== previous) throw Error("Wallet disconnected.");
    return snapshot;
  }
  const [network, settingsRaw] = await Promise.all([
    client.server.getNetwork(),
    client.simulate(ids.vault, "settings", []),
  ]);
  const cfg = scValToNative(settingsRaw);
  if (
    network.passphrase !== networkPassphrase ||
    cfg.token !== ids.token ||
    cfg.pool !== ids.pool ||
    cfg.wrap !== ids.wrap ||
    cfg.asset !== ids.underlying ||
    usdc.contractId(networkPassphrase) !== ids.underlying
  )
    throw Error("Unexpected testnet configuration.");
  // This deterministic SEP-53 signature is secret. Never persist or submit it.
  status("Sign the message in xBull to access your confidential balance.");
  const msg = new TextDecoder().decode(skSigningMessage(ids.token, address));
  const response = await wallet.signMessage(msg, {
    networkPassphrase,
    address,
  });
  if (response?.error || !response?.signedMessage)
    throw Error("xBull message signature required to access the vault.");
  const signature = decodeSignature(response.signedMessage);
  if (
    !Keypair.fromPublicKey(address).verify(
      Buffer.from(skSigningPayload(ids.token, address)),
      signature,
    )
  )
    throw Error("Invalid xBull signature.");
  const derived = deriveSk(signature, ids.token, address);
  saveSessionKey(address, derived);
  const keys = deriveKeys(derived.sk, derived.addrF);
  signature.fill(0);
  const cursor =
    Number(localStorage.getItem("start:" + ids.token + address)) || ids.tokenLedger;
  const engine = createEngine(keys, address, cursor);
  const next = { address, keys, engine, wallet };
  status("Checking Stellar testnet…");
  const result = await sync(next);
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
async function readLiquidity() {
  try {
    const value = scValToNative(await client.simulate(ids.underlying, "balance", [
      new Address(ids.pool).toScVal(),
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
    const repay = kind === "Repay";
    const deposit = kind === "Deposit";
    await s.wallet.checkWallet(s.address);
    let before, liquidity, source;
    if (repay) {
      [before, source] = await Promise.all([
        loanState(s.address),
        readSourceAccount(client.server, s.address),
      ]);
    } else if (!s.keys || !s.engine) {
      [before, liquidity] = await Promise.all([
        loadWallet(s.wallet, status),
        kind === "Borrow" ? readLiquidity() : null,
      ]);
      s = session;
      if (!s?.keys || !s?.engine)
        throw Error("Reconnect xBull to continue.");
    } else {
      [before, liquidity] = await Promise.all([
        sync(s),
        kind === "Borrow" ? readLiquidity() : null,
      ]);
    }
    if (session !== s) throw Error("Wallet disconnected.");
    const { address, keys } = s;
    if (before.need) throw Error(before.need);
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
    if (deposit && !before.registered) {
      const ledger = await client.latestLedger();
      localStorage.setItem("start:" + ids.token + address, String(ledger));
      s.engine = createEngine(keys, address, ledger);
    }
    const [[target, method, args, outcome], freshSource] = await Promise.all([
      proofCall(client, s, kind, amount, before, status),
      source ? Promise.resolve(source) : readSourceAccount(client.server, address),
    ]);
    signer.source = freshSource;
    hash = await invoke(client.server, target, method, args, signer);
    const change = deposit ? amount : kind === "Withdraw" ? -amount : 0n;
    const loanChange =
      kind === "Borrow" ? amount : kind === "Repay" ? -amount : 0n;
    const expectedDeposit = before.deposited + change;
    for (let i = 0; i < 4; i++) {
      const [bal, posRaw, ct] = await Promise.all([
        publicBalance(address),
        client.simulate(ids.vault, "position", [new Address(address).toScVal()]),
        client.confidentialBalance(address).catch(() => null),
      ]);
      const p = scValToNative(posRaw);
      const nextOpening = outcome ?? readOpening(address) ?? { v: expectedDeposit, r: 0n };
      const commOk = expectedDeposit === 0n ? !p.locked : (p.locked && commitmentMatches(ct, nextOpening));
      if (
        commOk &&
        bal.value === before.public - change + loanChange &&
        p.debt === before.debt + loanChange
      ) {
        if (expectedDeposit > 0n) saveOpening(address, nextOpening, p.nonce);
        else clearOpening(address);
        return {
          address,
          public: bal.value,
          xlm: bal.xlm,
          hasTrustline: bal.hasTrustline,
          need: bal.need,
          deposited: expectedDeposit > 0n ? expectedDeposit : 0n,
          private: expectedDeposit > 0n ? expectedDeposit : 0n,
          debt: p.debt,
          registered: !!ct,
          position: p,
          needsUnlock: false,
          hash,
        };
      }
      if (i < 3) await new Promise((done) => setTimeout(done, 450));
    }
    throw Error("Check balance.");
  } catch (e) {
    if (kind === "Borrow" && !hash && /simulate borrow failed:.*Contract, #10/.test(e.message)) {
      const available = await readLiquidity();
      if (available < amount)
        throw Error("Insufficient USDC in the lending pool. Review your loan amount.");
    }
    if (hash)
      throw Error(
        "Confirmed on Stellar. Reconnect to refresh your balance. Do not resubmit. " +
          hash,
      );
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
function balanceRead(request, limit = 9000) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(Error("Balance read timed out.")), limit);
  });
  return Promise.race([request, timeout]).finally(() => clearTimeout(timer));
}
async function syncPublicOnly(address, onWallet) {
  // A temporary RPC failure must not hide valid Horizon balances (or vice versa).
  const limit = onWallet ? 8000 : undefined;
  const [wallet, vault, ctRes, oldDebtRes] = await Promise.allSettled([
    balanceRead(publicBalance(address), limit).then(balance => {
      onWallet?.(balance);
      return balance;
    }),
    balanceRead(client.simulate(ids.vault, "position", [new Address(address).toScVal()]), limit),
    balanceRead(client.confidentialBalance(address).catch(() => null), limit),
    balanceRead(legacyDebt(address), limit),
  ]);
  const snapshot = { address, partial: true };
  if (wallet.status === "fulfilled") {
    const { value, xlm, hasTrustline, need } = wallet.value;
    Object.assign(snapshot, { public: value, xlm, hasTrustline, need });
  }
  if (vault.status === "fulfilled") {
    const p = scValToNative(vault.value);
    const oldDebt = oldDebtRes.status === "fulfilled" ? oldDebtRes.value : 0n;
    const ct = ctRes.status === "fulfilled" ? ctRes.value : null;
    let opening = readOpening(address);
    let verified = p.locked && commitmentMatches(ct, opening);
    if (p.locked && !verified && session?.address === address && session.keys && session.engine) {
      const recovered = await confidentialState(session).catch(() => null);
      if (recovered?.spendable && commitmentMatches(ct, recovered.spendable)) {
        opening = recovered.spendable;
        verified = true;
        saveOpening(address, opening, p.nonce);
      }
    }
    const deposited = verified ? opening.v : 0n;
    Object.assign(snapshot, {
      deposited,
      debt: p.debt,
      yieldDebt: p.debt + oldDebt,
      private: deposited,
      registered: !!ct || p.locked || p.debt > 0n,
      position: p,
      opening: verified ? opening : null,
      needsUnlock: Boolean(p.locked && !verified),
    });
  }
  return snapshot;
}
async function restoreSession(address, { interactive = false, status = () => {}, onWallet } = {}) {
  if (!address || busy) return null;
  if (!interactive) {
    // Immediate non-intrusive restore on reload (reuses tab-local session key if available
    // so Vault transactions never double-prompt xBull for signMessage + signTransaction).
    if (session?.address !== address) {
      const cached = readSessionKey(address);
      const keys = cached ? deriveKeys(cached.sk, cached.addrF) : null;
      const cursor = Number(localStorage.getItem("start:" + ids.token + address)) || ids.tokenLedger;
      const engine = keys ? createEngine(keys, address, cursor) : null;
      session = {
        address,
        keys,
        engine,
        wallet: createKitWallet(address, readWalletId()),
        partial: !keys,
      };
    }
    return syncPublicOnly(address, onWallet);
  }
  busy = true;
  try {
    const wallet = createKitWallet(address, readWalletId());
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
    const [position, vault, oldDebt] = await Promise.all([
      readYield(address, pool, withdraw),
      !withdraw && !xlm ? client.simulate(ids.vault, "position", [new Address(address).toScVal()]) : null,
      !withdraw && !xlm ? legacyDebt(address) : 0n,
    ]);
    if (!xlm && !position.hasTrustline) throw Error("Add the testnet USDC trustline in xBull.");
    if (withdraw) {
      if (!position.total || (!all && amount > position.total))
        throw Error("Check your current Blend balance.");
    } else if (xlm) {
      if (!position.enabled || amount > position.xlm)
        throw Error("Check your XLM balance and pool availability.");
    } else {
      const { debt } = scValToNative(vault);
      if (!position.enabled || position.allocated === null || amount > position.wallet ||
          amount + position.allocated > debt + oldDebt)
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
    warmThreshold();
    return Promise.allSettled([
      import("/runtime/bb/index.js"),
      import("/runtime/bb/barretenberg.js"),
    ]);
  },
  readLiquidity,
  readYieldPositions: (owner) => walletPositions(client, ids.underlying, owner),
  readActivity: (owner) => walletActivity(horizon, usdc, owner, units, ids.vault),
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
    clearOpening(prev?.address);
    clearSessionKey(prev?.address);
    clearWalletId();
    try {
      localStorage.removeItem("vautra_last_wallet");
    } catch {}
    Promise.resolve(prev?.wallet?.disconnect?.()).catch(() => {});
  },
});
