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
  submitWithdraw,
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
    throw Error("Switch Freighter to Stellar Testnet and reconnect.");
  const a = await getAddress();
  if (a.error || a.address !== address)
    throw Error("Freighter account changed. Reconnect your wallet.");
}
async function publicBalance(address) {
  let account;
  try {
    account = await horizon.loadAccount(address);
  } catch (e) {
    if (e.response?.status === 404 || e.response?.statusCode === 404)
      return {
        value: 0n,
        need: "Fund this address with test XLM, add test USDC in Freighter and reconnect.",
      };
    throw Error("Cannot reach Stellar testnet.");
  }
  const line = account.balances.find(
    (b) => b.asset_code === usdc.code && b.asset_issuer === usdc.issuer,
  );
  if (!line?.is_authorized)
    return {
      value: 0n,
      need: "Add testnet USDC in Freighter and reconnect before depositing.",
    };
  return { value: units(line.balance), need: null };
}
async function sync(s) {
  const [balance, account] = await Promise.all([
    publicBalance(s.address),
    client.confidentialBalance(s.address),
  ]);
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
    need: balance.need,
    private: value,
    registered: !!account,
  };
}
async function connect(status = () => {}) {
  if (busy) throw Error("A request is in progress.");
  session = null;
  status("Opening Freighter…");
  if (!(await isConnected()).isConnected)
    throw Error("Open this site in a browser with Freighter installed.");
  const { address, error } = await requestAccess();
  if (error || !address) throw Error("Connection declined in Freighter.");
  await checkWallet(address);
  const [network, wrapped] = await Promise.all([
    client.server.getNetwork(),
    client.simulate(ids.router, "token", []),
  ]);
  if (
    network.passphrase !== networkPassphrase ||
    scValToNative(wrapped) !== ids.token ||
    usdc.contractId(networkPassphrase) !== ids.underlying
  )
    throw Error("Unexpected testnet configuration.");
  // This deterministic SEP-53 signature is secret. Never persist or submit it.
  status("Sign the message in Freighter to access your confidential balance.");
  const msg = new TextDecoder().decode(skSigningMessage(ids.token, address));
  const response = await signMessage(msg, { networkPassphrase, address });
  if (response.error || !response.signedMessage)
    throw Error("Freighter message signature required to access the vault.");
  const signature = Buffer.from(response.signedMessage, "base64");
  if (
    !Keypair.fromPublicKey(address).verify(
      Buffer.from(skSigningPayload(ids.token, address)),
      signature,
    )
  )
    throw Error("Invalid Freighter signature.");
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
  const next = { address, keys, engine };
  status("Checking Stellar testnet…");
  const result = await sync(next);
  await checkWallet(address);
  session = next;
  return result;
}
async function transact(kind, amount, status = () => {}) {
  const s = session;
  if (!s || busy)
    throw Error("Reconnect Freighter or wait for the active transaction.");
  if (
    !["Deposit", "Withdraw"].includes(kind) ||
    typeof amount !== "bigint" ||
    amount <= 0n
  )
    throw Error("Invalid transaction.");
  busy = true;
  let hash;
  try {
    const { address, keys } = s;
    await checkWallet(address);
    const before = await sync(s);
    if (before.need) throw Error(before.need);
    const deposit = kind === "Deposit";
    if (amount > (deposit ? before.public : before.private))
      throw Error("Insufficient USDC.");
    const signer = {
      publicKey: address,
      async sign(tx) {
        if (session !== s) throw Error("Wallet disconnected.");
        await checkWallet(address);
        status("Approve in Freighter.");
        const { signedTxXdr, error } = await signTransaction(tx, {
          networkPassphrase,
          address,
        });
        if (error || !signedTxXdr)
          throw Error("Transaction declined in Freighter.");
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
    status(deposit ? "Preparing deposit…" : "Preparing withdrawal…");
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
      const args = [
        new Address(address).toScVal(),
        nativeToScVal(amount, { type: "i128" }),
        registration,
      ];
      hash = (await client.invoke(ids.router, "deposit", args, signer)).hash;
    } else {
      const { v, r } = await s.engine.spendableForProof();
      const witness = buildWithdrawWitness({
        keys,
        v,
        r,
        amount,
        kAudS: await client.auditorKey(0),
      });
      hash = (
        await submitWithdraw(
          client,
          signer,
          address,
          address,
          amount,
          witness,
          await proof("withdraw", witness.inputs),
        )
      ).hash;
    }
    const after = await sync(s);
    if (after.private !== before.private + (deposit ? amount : -amount))
      throw Error("Check balance.");
    return { ...after, hash };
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
    session = null;
  },
});
