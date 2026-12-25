import { readFileSync, writeFileSync, existsSync } from "node:fs";
import {
  Networks,
  Asset,
  Operation,
  TransactionBuilder,
  Address,
  scValToNative,
  xdr,
  nativeToScVal,
} from "@stellar/stellar-sdk";
import {
  ChainClient,
  keypairSigner,
  randomScalar,
  grantRole,
  hasRole,
  auditorPublicKey,
  pointToBytes,
} from "stellar-confidential-token-sdk";
import { accountKey, usdc, horizon, balance } from "./network.mjs";

const kp = await accountKey("liquidity");
const admin = kp.publicKey(),
  net = Networks.TESTNET;
const state = ".local/deploy.json";
const d = existsSync(state)
  ? JSON.parse(readFileSync(state))
  : { admin, underlying: usdc.contractId(net) };
if (d.admin !== admin || d.underlying !== usdc.contractId(net))
  throw Error("Wrong deployment");
const save = () => writeFileSync(state, JSON.stringify(d, null, 2));
const client = new ChainClient({
  networkPassphrase: net,
  rpcUrl: "https://soroban-testnet.stellar.org",
  contracts: d,
});
const signer = keypairSigner(kp.secret(), net);
const server = client.server;
if ((await server.getNetwork()).passphrase !== net)
  throw Error("Wrong network");
const addr = (a) => new Address(a).toScVal(),
  who = addr(admin),
  u = xdr.ScVal.scvU32,
  bytes = (b) => xdr.ScVal.scvBytes(Buffer.from(b));
async function send(op, label) {
  const tx = new TransactionBuilder(await server.getAccount(admin), {
    networkPassphrase: net,
    fee: "1000",
  })
    .addOperation(op)
    .setTimeout(150)
    .build();
  const prepared = await server.prepareTransaction(tx);
  prepared.sign(kp);
  const sent = await server.sendTransaction(prepared);
  console.log(sent.status, sent.hash);
  if (sent.status === "ERROR")
    throw Error(sent.errorResult.result().switch().name);
  for (let i = 0; i < 60; i++) {
    await new Promise((r) => setTimeout(r, 2000));
    const result = await server.getTransaction(sent.hash);
    if (result.status === "SUCCESS") {
      if (label) d[label] = sent.hash;
      return scValToNative(result.returnValue);
    }
    if (result.status === "FAILED") throw Error("Failed " + sent.hash);
  }
  throw Error("Timed out");
}
async function deploy(name, wasm, args) {
  if (d[name]) return;
  const hash = name + "Hash";
  if (!d[hash]) {
    const code = readFileSync(
      "work/stellar-contracts-0.8.0/target/wasm32v1-none/release/confidential_" +
        wasm +
        "_example.wasm",
    );
    d[hash] = Buffer.from(
      await send(Operation.uploadContractWasm({ wasm: code })),
    ).toString("hex");
    save();
  }
  d[name] = await send(
    Operation.createCustomContract({
      address: new Address(admin),
      wasmHash: Buffer.from(d[hash], "hex"),
      constructorArgs: args,
    }),
  );
  console.log(name, d[name]);
  save();
}
await deploy("verifier", "verifier", [who, who]);
for (const [i, name] of Object.entries({
  0: "register",
  1: "withdraw",
  2: "transfer",
  3: "spender_transfer",
  4: "set_spender",
  100: "clawback",
})) {
  const vk = readFileSync(
    "node_modules/stellar-confidential-token-sdk/circuits/vks/" +
      name +
      ".vk.bin",
  );
  if (!d["vk" + i]) {
    const result = await client.invoke(
      d.verifier,
      "register_verification_key",
      [u(+i), bytes(vk), who],
      signer,
    );
    d["vk" + i] = result.hash;
    save();
    console.log(name, result.hash);
  }
  const actual = await client.simulate(d.verifier, "get_verification_key", [
    u(+i),
  ]);
  if (!Buffer.from(actual.bytes()).equals(vk)) throw Error("VK mismatch");
}
await deploy("auditor", "auditor", [who, who]);
if (!d.auditorTx) {
  const file = ".local/auditor.secret";
  if (!existsSync(file))
    writeFileSync(file, String(randomScalar()), { flag: "wx", mode: 0o600 });
  const point = pointToBytes(
    auditorPublicKey(BigInt(readFileSync(file, "utf8"))),
  );
  d.auditorTx = (
    await client.invoke(
      d.auditor,
      "register_key",
      [u(0), bytes(point), who],
      signer,
    )
  ).hash;
  save();
}
await deploy("token", "compliant_token", [
  who,
  addr(d.underlying),
  addr(d.verifier),
  addr(d.auditor),
  nativeToScVal(
    { policy: null, sac_passthrough: true },
    { type: { policy: ["symbol"], sac_passthrough: ["symbol"] } },
  ),
]);

// Keep the Gate 1 address as historical evidence. Only the new vault can draw.
if (!d.vault) {
  for (const [key, file] of [
    ["poolHash", "vautra_pool"],
    ["vaultHash", "vautra"],
  ]) {
    if (!d[key]) {
      const code = readFileSync(
        "contracts/target/wasm32v1-none/release/" + file + ".wasm",
      );
      d[key] = Buffer.from(
        await send(Operation.uploadContractWasm({ wasm: code })),
      ).toString("hex");
      save();
    }
  }
  d.vault = await send(
    Operation.createCustomContract({
      address: new Address(admin),
      wasmHash: Buffer.from(d.vaultHash, "hex"),
      constructorArgs: [
        addr(d.token),
        addr(d.underlying),
        bytes(Buffer.from(d.poolHash, "hex")),
      ],
    }),
    "vaultTx",
  );
  save();
}
const view = async (id, fn, args = []) =>
  scValToNative(await client.simulate(id, fn, args));
d.pool = await view(d.vault, "pool");
if (
  (await view(d.pool, "vault")) !== d.vault ||
  (await view(d.vault, "token")) !== d.token
)
  throw Error("Contract bindings do not match");
console.log("vault", d.vault, "pool", d.pool);
if (!(await hasRole(client, d.token, d.vault, "freezer"))) {
  d.lockTx = (
    await grantRole(client, signer, d.token, d.vault, "freezer", admin)
  ).hash;
  save();
}
if (!d.fundingTx) {
  const source = await horizon.loadAccount(admin);
  const target = "1000";
  if (Number(balance(source)?.balance ?? 0) < Number(target)) {
    const tx = new TransactionBuilder(source, {
      networkPassphrase: net,
      fee: "1000",
    })
      .addOperation(
        Operation.pathPaymentStrictReceive({
          sendAsset: Asset.native(),
          sendMax: "2000",
          destAsset: usdc,
          destAmount: target,
          destination: admin,
          path: [],
        }),
      )
      .setTimeout(120)
      .build();
    tx.sign(kp);
    console.log(
      "Testnet funding swap",
      (await horizon.submitTransaction(tx)).hash,
    );
  }
  d.fundingTx = (
    await client.invoke(
      d.underlying,
      "transfer",
      [who, addr(d.pool), nativeToScVal(10000000000n, { type: "i128" })],
      signer,
    )
  ).hash;
  save();
}
console.log("pool units", await view(d.underlying, "balance", [addr(d.pool)]));
writeFileSync("testnet/deployment.json", JSON.stringify(d, null, 2) + "\n");
