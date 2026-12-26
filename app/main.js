import { xBullWalletConnect } from "@creit.tech/xbull-wallet-connect";
import {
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
function decodeSignature(raw) {
  const value = String(raw || "").trim();
  if (/^[a-f0-9]{128}$/i.test(value)) return Buffer.from(value, "hex");
  return Buffer.from(value, "base64");
}
function createXBullWallet(address) {
  return {
    address,
    async checkWallet(expected) {
      if (address !== expected)
        throw Error("xBull account changed. Reconnect your wallet.");
    },
    async signMessage(message, opts = {}) {
      const bridge = new xBullWalletConnect();
      try {
        const result = await bridge.signMessage(message, {
          address: opts.address ?? address,
          networkPassphrase: opts.networkPassphrase ?? networkPassphrase,
        });
        return result;
      } finally {
        bridge.closeConnections();
      }
    },
    async signTransaction(xdr, opts = {}) {
      const bridge = new xBullWalletConnect();
      try {
        const signedTxXdr = await bridge.sign({
          xdr,
          publicKey: opts.address ?? address,
          network: opts.networkPassphrase ?? networkPassphrase,
        });
        return { signedTxXdr };
      } finally {
        bridge.closeConnections();
      }
    },
    disconnect() {},
  };
}
function exactUnits(n) {
  return `${n / scale}.${String(n % scale).padStart(7, "0")}`;
}
async function publicBalance(address) {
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
    xlm: balance.xlm,
    hasTrustline: balance.hasTrustline,
    deposited,
    debt,
    need: balance.need,
    private: value,
    registered: !!account,
  };
}
async function openWallet() {
  const bridge = new xBullWalletConnect();
  try {
    const address = await bridge.connect();
    if (!address) throw Error("Connection declined in xBull.");
    return createXBullWallet(address);
  } catch (error) {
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
        status("Approve in xBull.");
        const { signedTxXdr, error } = await s.wallet.signTransaction(tx, {
          networkPassphrase,
          address,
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
    const after = await sync(s);
    return { ...after, hash: submitted.hash };
  } finally {
    busy = false;
  }
}
window.gate = Object.freeze({
  connect,
  format,
  units,
  transact,
  fundTestnet,
  disconnect() {
    const prev = session;
    session = null;
    Promise.resolve(prev?.wallet?.disconnect?.()).catch(() => {});
  },
});
