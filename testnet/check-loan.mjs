// Read-only checks. No secrets, submissions or mock balances.
import assert from "node:assert/strict";
import {
  Address,
  Networks,
  nativeToScVal,
  scValToNative,
  xdr,
  Contract,
  TransactionBuilder,
  rpc,
} from "@stellar/stellar-sdk";
import { ChainClient } from "stellar-confidential-token-sdk";
import ids from "./deployment.json" with { type: "json" };
const [holder, mode] = process.argv.slice(2);
const who = new Address(holder).toScVal();
const addr = (a) => new Address(a).toScVal();
const units = (n) => nativeToScVal(n, { type: "i128" });
const client = new ChainClient({
  rpcUrl: "https://soroban-testnet.stellar.org",
  networkPassphrase: Networks.TESTNET,
  contracts: ids,
});
assert.equal((await client.server.getNetwork()).passphrase, Networks.TESTNET);
const read = async (c, fn, ...args) =>
  scValToNative(await client.simulate(c, fn, args));
const [position, pool, frozen, account] = await Promise.all([
  read(ids.vault, "position", who),
  read(ids.underlying, "balance", addr(ids.pool)),
  read(ids.token, "is_frozen", who),
  client.server.getAccount(holder),
]);
console.log(
  "Position and pool (10^7 units per USDC)",
  position,
  pool,
  "locked",
  frozen,
);
async function test(c, fn, args) {
  const tx = new TransactionBuilder(account, {
    networkPassphrase: Networks.TESTNET,
    fee: "100",
  })
    .addOperation(new Contract(c).call(fn, ...args))
    .setTimeout(60)
    .build();
  return client.server.simulateTransaction(tx);
}
async function reject(c, fn, args, code) {
  const sim = await test(c, fn, args);
  console.log(
    fn,
    "ledger",
    sim.latestLedger,
    sim.error?.split("\n")[0] ?? "unexpected success",
  );
  assert.ok(
    sim.error?.includes("Contract, #" + code + ")"),
    sim.error?.slice(0, 150),
  );
}
if (mode === "limit") {
  assert.ok(position.deposited > 0n && frozen);
  await reject(
    ids.vault,
    "borrow",
    [who, units(position.deposited / 2n - position.debt + 1n)],
    2,
  );
  const request = await test(ids.pool, "draw", [who, units(1n)]);
  const auth = request.result.auth[0].credentials().address();
  assert.equal(Address.fromScAddress(auth.address()).toString(), ids.vault);
  console.log(
    "Direct draw requires the vault contract as authorization principal",
    ids.vault,
  );
}
if (mode === "debt") {
  assert.ok(position.debt > 0n && frozen);
  await reject(
    ids.vault,
    "borrow",
    [who, units(position.deposited / 2n - position.debt + 1n)],
    2,
  );
  await reject(ids.vault, "repay", [who, units(position.debt - 1n)], 4);
  await reject(
    ids.vault,
    "withdraw",
    [who, units(1n), xdr.ScVal.scvBytes(Buffer.alloc(0))],
    3,
  );
  // A public example envelope for decoding. The freeze check must run before verification.
  const example = await client.server.getTransaction(
    "f908b91f5cb63cb87d13801097cffd5a91379f08d61402c75dba1fc067ea8af8",
  );
  if (example.status !== "SUCCESS")
    throw Error(
      "Gate 1 example expired. Token-level rejection check incomplete.",
    );
  {
    const data = TransactionBuilder.fromXDR(
      example.envelopeXdr,
      Networks.TESTNET,
    )
      .operations[0].func.invokeContract()
      .args()[3];
    await reject(ids.token, "withdraw", [who, who, units(1n), data], 3601);
  }
}
