import { readFileSync, writeFileSync, existsSync } from "node:fs";
import {
  Networks,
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
  auditorPublicKey,
  pointToBytes,
} from "stellar-confidential-token-sdk";
import { accountKey, usdc, verifyNetwork } from "./network.mjs";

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
async function send(op) {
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
    if (result.status === "SUCCESS") return scValToNative(result.returnValue);
    if (result.status === "FAILED") throw Error("Failed " + sent.hash);
  }
  throw Error("Timed out");
}
async function deploy(name, wasm, args) {
  if (d[name]) return;
  const hash = name + "Hash";
  if (!d[hash]) {
    const code = readFileSync(
      name === "router"
        ? "contracts/target/wasm32v1-none/release/vautra.wasm"
        : "work/stellar-contracts-0.8.0/target/wasm32v1-none/release/confidential_" +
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
await deploy("router", "vautra", [addr(d.token)]);
if (scValToNative(await client.simulate(d.router, "token", [])) !== d.token)
  throw Error("Wrong router token");
console.log("Verified", d.router, d.token);
writeFileSync("testnet/deployment.json", JSON.stringify(d, null, 2) + "\n");
