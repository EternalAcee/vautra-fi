import {
  Keypair,
  Operation,
  Networks,
  Horizon,
  TransactionBuilder,
  Asset,
  xdr,
} from "@stellar/stellar-sdk";
import {
  ChainClient,
  StateEngine,
  keypairSigner,
  skSigningPayload,
  deriveSk,
  deriveKeys,
  buildRegisterWitness,
  buildWithdrawWitness,
  submitRegister,
  submitDeposit,
  submitMerge,
  submitWithdraw,
  pointToBytes,
} from "stellar-confidential-token-sdk";
import deployment from "../testnet/deployment.json" with { type: "json" };

const net = Networks.TESTNET;
const usdc = new Asset(
  "USDC",
  "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
);
if (usdc.contractId(net) !== deployment.underlying)
  throw Error("Unexpected underlying asset");
export const token = deployment.token;
const horizon = new Horizon.Server("https://horizon-testnet.stellar.org");
const client = new ChainClient({
  networkPassphrase: net,
  rpcUrl: "https://soroban-testnet.stellar.org",
  contracts: deployment,
});
export function units(value) {
  if (!/^\d{1,12}(\.\d{1,7})?$/.test(value))
    throw Error("Enter a USDC amount with up to 7 decimal places.");
  const [whole, fraction = ""] = value.split(".");
  const amount = BigInt(whole + fraction.padEnd(7, "0"));
  if (amount > 9223372036854775807n) throw Error("Amount too large.");
  return amount;
}
export const format = (n) =>
  n / 10000000n +
  "." +
  String(n % 10000000n)
    .padStart(7, "0")
    .replace(/0{1,5}$/, "");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export class Wallet {
  constructor(data, store, notify, prove) {
    this.data = data;
    this.kp = Keypair.fromSecret(data.secret);
    this.address = this.kp.publicKey();
    this.signer = keypairSigner(data.secret, net);
    this.notify = notify;
    this.prove = prove;
    const root = this.kp.sign(
      Buffer.from(skSigningPayload(token, this.address)),
    );
    const { sk, addrF } = deriveSk(root, token, this.address);
    this.keys = deriveKeys(sk, addrF);
    this.engine = new StateEngine({
      client,
      address: this.address,
      keys: this.keys,
      fromLedger: data.fromLedger,
      store,
    });
  }
  static async create() {
    if ((await client.server.getNetwork()).passphrase !== net)
      throw Error("Expected Stellar testnet.");
    return {
      secret: Keypair.random().secret(),
      token,
      fromLedger: await client.latestLedger(),
      receipts: [],
    };
  }
  async record(label, result) {
    this.data.receipts.unshift({ label, hash: result.hash });
    this.data.receipts.length = Math.min(20, this.data.receipts.length);
    await this.notify(label + " confirmed", result.hash);
  }
  async classic(label, op) {
    const acc = await horizon.loadAccount(this.address);
    const tx = new TransactionBuilder(acc, {
      networkPassphrase: net,
      fee: "1000",
    })
      .addOperation(op)
      .setTimeout(90)
      .build();
    tx.sign(this.kp);
    await this.record(label, await horizon.submitTransaction(tx));
  }
  async publicBalance() {
    try {
      const acc = await horizon.loadAccount(this.address);
      const line = acc.balances.find(
        (b) => b.asset_code === "USDC" && b.asset_issuer === usdc.issuer,
      );
      return {
        active: true,
        trust: !!line?.is_authorized,
        public: units(line?.balance ?? "0"),
      };
    } catch (e) {
      if (e.response?.status === 404 || e.response?.statusCode === 404)
        return { active: false, trust: false, public: 0n };
      throw e;
    }
  }
  async activate() {
    const b = await this.publicBalance();
    if (!b.active) {
      await this.notify("Requesting free test XLM from Friendbot…");
      const response = await fetch(
        "https://friendbot.stellar.org/?addr=" + this.address,
        { signal: AbortSignal.timeout(45000) },
      );
      if (!response.ok && !(await this.publicBalance()).active)
        throw Error("Friendbot is busy. Retry activation in a minute.");
    }
    if (!b.trust) {
      await this.notify("Opening your test USDC trustline…");
      await this.classic(
        "USDC trustline",
        Operation.changeTrust({ asset: usdc }),
      );
    }
  }
  async fund() {
    await this.notify("Exchanging up to 10 test XLM for 1 test USDC…");
    await this.classic(
      "Get test USDC",
      Operation.pathPaymentStrictReceive({
        sendAsset: Asset.native(),
        sendMax: "10",
        destination: this.address,
        destAsset: usdc,
        destAmount: "1",
        path: [],
      }),
    );
  }
  async sync() {
    const b = await this.publicBalance();
    const acc = await client.confidentialBalance(this.address);
    if (!acc) return { ...b, registered: false, private: 0n, pending: 0n };
    if (
      !Buffer.from(pointToBytes(acc.spendingKey)).equals(
        Buffer.from(pointToBytes(this.keys.Y)),
      )
    )
      throw Error("Wallet does not match the registered confidential key.");
    const state = await this.engine.sync();
    return {
      ...b,
      registered: true,
      private: state.spendable.v,
      pending: state.receiving.v,
      ledger: state.syncedLedger,
    };
  }
  async proof(name, inputs) {
    await this.notify("Building your " + name + " proof on this device…");
    const key = await client.simulate(
      deployment.verifier,
      "get_verification_key",
      [xdr.ScVal.scvU32(name === "register" ? 0 : 1)],
    );
    return this.prove(name, inputs, key.bytes());
  }
  async register() {
    if (await client.confidentialBalance(this.address)) return;
    const rw = buildRegisterWitness(this.keys, this.address);
    const proof = await this.proof("register", rw.inputs);
    await this.notify("Registering confidential keys…");
    await this.record(
      "Registration",
      await submitRegister(client, this.signer, this.address, 0, rw, proof),
    );
  }
  async deposit(amount) {
    const b = await this.sync();
    if (!b.trust || amount <= 0n || amount > b.public)
      throw Error("Check your public USDC balance.");
    if (b.pending) throw Error("Finish the previous wrap first.");
    if (!b.registered) await this.register();
    await this.notify("Depositing USDC into the confidential token contract…");
    await this.record(
      "Deposit",
      await submitDeposit(
        client,
        this.signer,
        this.address,
        this.address,
        amount,
      ),
    );
    await this.merge();
  }
  async merge() {
    await this.notify(
      "Merging your receiving balance into spendable confidential USDC…",
    );
    await this.record(
      "Wrap",
      await submitMerge(client, this.signer, this.address),
    );
  }
  async withdraw(amount) {
    const b = await this.sync();
    if (amount <= 0n || amount > b.private)
      throw Error("Check your spendable confidential balance.");
    const { v, r } = await this.engine.spendableForProof();
    const ww = buildWithdrawWitness({
      keys: this.keys,
      v,
      r,
      amount,
      kAudS: await client.auditorKey(0),
    });
    const proof = await this.proof("withdraw", ww.inputs);
    await this.notify("Withdrawing to your public testnet wallet…");
    await this.record(
      "Withdrawal",
      await submitWithdraw(
        client,
        this.signer,
        this.address,
        this.address,
        amount,
        ww,
        proof,
      ),
    );
  }
}
