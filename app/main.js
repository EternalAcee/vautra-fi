import {
  isConnected,
  requestAccess,
  getNetwork,
  getAddress,
  signMessage,
  signTransaction,
} from "@stellar/freighter-api";
import {
  Address,
  Asset,
  Networks,
  Keypair,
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
  buildRegisterWitness,
  encodeRegisterData,
  buildWithdrawWitness,
  encodeWithdrawData,
} from "stellar-confidential-token-sdk";
import ids from "../testnet/deployment.json" with { type: "json" };
import { prove } from "./proof.js";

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
async function checkWallet(address) {
  const net = await getNetwork();
  if (net.error || net.networkPassphrase !== networkPassphrase)
    throw Error("Switch Varial to Stellar Testnet and reconnect.");
  const a = await getAddress();
  if (a.error || a.address !== address)
    throw Error("Varial account changed. Reconnect your wallet.");
}
async function publicBalance(address) {
  let account;
  try {
    account = await horizon.loadAccount(address);
  } catch (e) {
    if (e.response?.status === 404 || e.response?.statusCode === 404)
      return {
        value: 0n,
        need: "Fund this address with test XLM, add test USDC in Varial and reconnect.",
      };
    throw Error("Cannot reach Stellar testnet.");
  }
  const line = account.balances.find(
    (b) => b.asset_code === usdc.code && b.asset_issuer === usdc.issuer,
  );
  if (!line?.is_authorized)
    return {
      value: 0n,
      need: "Add testnet USDC in Varial and reconnect before depositing.",
    };
  return { value: units(line.balance), need: null };
}
async function sync(s) {
  const [balance, account, raw] = await Promise.all([
    publicBalance(s.address),
    client.confidentialBalance(s.address),
    client.simulate(ids.vault, "position", [new Address(s.address).toScVal()]),
  ]);
  const { deposited, debt } = scValToNative(raw);
  let value = 0n;
  if (account) {
    if (
      !Buffer.from(pointToBytes(account.spendingKey)).equals(
        Buffer.from(pointToBytes(s.keys.Y)),
      )
    )
      throw Error("Confidential account does not match this wallet.");
    const state = await s.engine.sync();
    value = state.spendable.v;
  }
  return {
    address: s.address,
    public: balance.value,
    deposited,
    debt,
    need: balance.need,
    private: value,
    registered: !!account,
  };
}
function isVarialInAppBrowser() {
  return (
    typeof window !== "undefined" &&
    window.stellar?.platform === "mobile" &&
    window.stellar?.provider === "freighter"
  );
}
function getInjectedStellarProvider() {
  const s = typeof window !== "undefined" ? window.stellar : undefined;
  if (
    s &&
    typeof s.requestAccess === "function" &&
    typeof s.getAddress === "function" &&
    typeof s.getNetwork === "function" &&
    typeof s.signMessage === "function" &&
    typeof s.signTransaction === "function"
  ) {
    return s;
  }
  return null;
}
async function openWallet(status = () => {}) {
  const inAppBrowser = isVarialInAppBrowser();
  console.info("[Vautra Wallet] Detecting wallet environment", {
    inAppBrowser,
    hasWindowStellar: typeof window !== "undefined" && !!window.stellar,
    platform: typeof window !== "undefined" ? window.stellar?.platform : undefined,
    provider: typeof window !== "undefined" ? window.stellar?.provider : undefined,
    version: typeof window !== "undefined" ? window.stellar?.version : undefined,
  });

  if (inAppBrowser) {
    console.info("[Vautra Wallet] Chosen path: in-app browser");
    const injected = getInjectedStellarProvider();
    if (injected) {
      console.info(
        "[Vautra Wallet] Using direct injected window.stellar provider",
      );
      status("Approve the connection in Varial.");
      const { address, error } = await injected.requestAccess();
      if (error || !address) {
        console.error(
          "[Vautra Wallet] In-app injected requestAccess failed:",
          error,
        );
        throw Error("Connection declined in Varial.");
      }
      return {
        address,
        checkWallet: async (expected) => {
          const net = await injected.getNetwork();
          if (net.error || net.networkPassphrase !== networkPassphrase)
            throw Error("Switch Varial to Stellar Testnet and reconnect.");
          const a = await injected.getAddress();
          if (a.error || a.address !== expected)
            throw Error("Varial account changed. Reconnect your wallet.");
        },
        signMessage: (message) => injected.signMessage(message),
        signTransaction: (xdr, opts) => injected.signTransaction(xdr, opts),
      };
    }

    const webviewBridge = await isConnected().catch((err) => {
      console.warn(
        "[Vautra Wallet] isConnected() check failed inside webview:",
        err,
      );
      return { isConnected: false };
    });
    if (webviewBridge?.isConnected) {
      console.info(
        "[Vautra Wallet] Using direct @stellar/freighter-api bridge in webview",
      );
      status("Approve the connection in Varial.");
      const { address, error } = await requestAccess();
      if (error || !address) {
        console.error("[Vautra Wallet] Webview requestAccess failed:", error);
        throw Error("Connection declined in Varial.");
      }
      return { address, checkWallet, signMessage, signTransaction };
    }

    console.warn(
      "[Vautra Wallet] Varial in-app browser (v" +
        (window.stellar?.version ?? "unknown") +
        ") has no injected signing bridge and blocks freighterwallet:// redirects inside its WebView.",
    );
    showOpenInBrowserAction();
    throw Error(
      "Varial's in-app browser can't approve connections directly. Open this link in Safari or Chrome to connect with one tap.",
    );
  }

  const ext = await isConnected().catch((err) => {
    console.warn("[Vautra Wallet] Extension detection failed:", err);
    return { isConnected: false };
  });
  if (ext?.isConnected) {
    console.info("[Vautra Wallet] Chosen path: extension");
    status("Approve the connection in Varial.");
    const { address, error } = await requestAccess();
    if (error || !address) {
      console.error("[Vautra Wallet] Extension requestAccess failed:", error);
      throw Error("Connection declined in Varial.");
    }
    return { address, checkWallet, signMessage, signTransaction };
  }

  console.info("[Vautra Wallet] Chosen path: direct Varial mobile deep link");
  status("Opening Varial…");
  const { connectMobile } = await import("/runtime/mobile-wallet.js");
  return connectMobile(
    () => {
      session = null;
      window.dispatchEvent(new Event("vautra-wallet-disconnected"));
    },
    { status },
  );
}
function showOpenInBrowserAction() {
  if (typeof document === "undefined") return;
  const box = document.querySelector(".box");
  if (!box) return;
  document.getElementById("vautra-inapp-action")?.remove();
  const wrap = document.createElement("div");
  wrap.id = "vautra-inapp-action";
  wrap.style.cssText =
    "display:flex;flex-direction:column;gap:8px;margin-top:12px;";
  const copy = document.createElement("button");
  copy.type = "button";
  copy.textContent = "Copy link for Safari / Chrome";
  copy.style.cssText =
    "padding:12px 16px;border-radius:14px;border:none;background:#ff7022;color:#fff;font-weight:600;cursor:pointer;";
  copy.onclick = async () => {
    try {
      await navigator.clipboard.writeText(location.origin + location.pathname);
      copy.textContent = "Copied — paste in Safari or Chrome";
    } catch {
      copy.textContent = location.origin;
    }
  };
  wrap.append(copy);
  box.append(wrap);
}
async function connect(status = () => {}) {
  if (busy) throw Error("A request is in progress.");
  busy = true;
  let wallet;
  try {
    wallet = await openWallet(status);
    return await loadWallet(wallet, status);
  } catch (error) {
    console.error("[Vautra Wallet] Connection failed:", error);
    await wallet?.disconnect?.().catch(() => {});
    throw error;
  } finally {
    busy = false;
  }
}
async function loadWallet(wallet, status) {
  const { address } = wallet;
  await wallet.checkWallet(address);
  const [network, wrapped] = await Promise.all([
    client.server.getNetwork(),
    client.simulate(ids.vault, "token", []),
  ]);
  if (
    network.passphrase !== networkPassphrase ||
    scValToNative(wrapped) !== ids.token ||
    usdc.contractId(networkPassphrase) !== ids.underlying
  )
    throw Error("Unexpected testnet configuration.");
  // This deterministic SEP-53 signature is secret. Never persist or submit it.
  status("Sign the message in Varial to access your confidential balance.");
  const msg = new TextDecoder().decode(skSigningMessage(ids.token, address));
  const response = await wallet.signMessage(msg, {
    networkPassphrase,
    address,
  });
  if (response.error || !response.signedMessage)
    throw Error("Varial message signature required to access the vault.");
  const signature = Buffer.from(response.signedMessage, "base64");
  if (
    !Keypair.fromPublicKey(address).verify(
      Buffer.from(skSigningPayload(ids.token, address)),
      signature,
    )
  )
    throw Error("Invalid Varial signature.");
  const derived = deriveSk(signature, ids.token, address);
  const keys = deriveKeys(derived.sk, derived.addrF);
  const cursor =
    Number(localStorage.getItem("start:" + ids.token + address)) || 1;
  const engine = new StateEngine({
    client,
    keys,
    address,
    store: new MemoryStore(),
    fromLedger: cursor,
  });
  const next = { address, keys, engine, wallet };
  status("Checking Stellar testnet…");
  const result = await sync(next);
  await wallet.checkWallet(address);
  session = next;
  return result;
}
async function transact(kind, amount, status = () => {}) {
  const s = session;
  if (!s || busy)
    throw Error("Reconnect Varial or wait for the active transaction.");
  if (
    !["Deposit", "Borrow", "Repay", "Withdraw"].includes(kind) ||
    typeof amount !== "bigint" ||
    amount <= 0n
  )
    throw Error("Invalid transaction.");
  busy = true;
  let hash;
  try {
    const { address, keys } = s;
    await s.wallet.checkWallet(address);
    const before = await sync(s);
    if (before.need) throw Error(before.need);
    const deposit = kind === "Deposit";
    if (kind === "Borrow" && amount > before.deposited / 2n - before.debt)
      throw Error("Exceeds 50% of recorded deposits.");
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
      async sign(tx) {
        if (session !== s) throw Error("Wallet disconnected.");
        await s.wallet.checkWallet(address);
        status("Approve in Varial.");
        const { signedTxXdr, error } = await s.wallet.signTransaction(tx, {
          networkPassphrase,
          address,
        });
        if (error || !signedTxXdr)
          throw Error("Transaction declined in Varial.");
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
    const proof = async (name, inputs) => {
      const key = await client.simulate(ids.verifier, "get_verification_key", [
        xdr.ScVal.scvU32(deposit ? 0 : 1),
      ]);
      return prove(name, inputs, key.bytes());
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
    const args = [
      new Address(address).toScVal(),
      nativeToScVal(amount, { type: "i128" }),
    ];
    if (deposit) {
      let registration = xdr.ScVal.scvVoid();
      if (!before.registered) {
        localStorage.setItem(
          "start:" + ids.token + address,
          String(await client.latestLedger()),
        );
        const witness = buildRegisterWitness(keys, address);
        registration = encodeRegisterData(
          witness,
          await proof("register", witness.inputs),
        );
      }
      // A single host invocation, one wallet signature and one transaction hash.
      args.push(registration);
    } else if (kind === "Withdraw") {
      const { v, r } = await s.engine.spendableForProof();
      const witness = buildWithdrawWitness({
        keys,
        v,
        r,
        amount,
        kAudS: await client.auditorKey(0),
      });
      args.push(
        encodeWithdrawData(witness, await proof("withdraw", witness.inputs)),
      );
    }
    hash = (await client.invoke(ids.vault, kind.toLowerCase(), args, signer))
      .hash;
    const change = deposit ? amount : kind === "Withdraw" ? -amount : 0n;
    const loanChange =
      kind === "Borrow" ? amount : kind === "Repay" ? -amount : 0n;
    const expectedDeposit = before.deposited + change;
    for (let i = 0; i < 4; i++) {
      const after = await sync(s);
      if (
        after.private === before.private + change &&
        after.public === before.public - change + loanChange &&
        after.debt === before.debt + loanChange &&
        after.deposited === (expectedDeposit > 0n ? expectedDeposit : 0n)
      )
        return { ...after, hash };
      await new Promise((done) => setTimeout(done, 1000));
    }
    throw Error("Check balance.");
  } catch (e) {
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
window.gate = Object.freeze({
  connect,
  format,
  units,
  transact,
  disconnect() {
    session?.wallet.disconnect?.().catch(() => {});
    session = null;
  },
});
