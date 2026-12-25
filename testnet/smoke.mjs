import { Wallet, units, format } from "../app/wallet.js";
import { accountKey } from "./network.mjs";
import { CircuitProver } from "stellar-confidential-token-sdk";
import { loadCircuit } from "stellar-confidential-token-sdk/proving/artifacts";
import { JsonFileStore } from "stellar-confidential-token-sdk/state/json-store";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
const ledgerFile = ".local/first-ledger.txt";
const data = await Wallet.create();
data.secret = (await accountKey("borrower")).secret();
if (!existsSync(ledgerFile)) writeFileSync(ledgerFile, String(data.fromLedger));
data.fromLedger = Number(readFileSync(ledgerFile));
const w = new Wallet(
  data,
  new JsonFileStore(".local/state.json"),
  console.log,
  async (name, inputs, key) => {
    assert.ok(
      Buffer.from(key).equals(
        readFileSync(
          "node_modules/stellar-confidential-token-sdk/circuits/vks/" +
            name +
            ".vk.bin",
        ),
      ),
    );
    const p = new CircuitProver(loadCircuit(name));
    try {
      return (await p.prove(inputs)).proof;
    } finally {
      await p.destroy();
    }
  },
);
try {
  await w.activate();
  let b = await w.sync();
  console.log(b);
  if (b.pending) await w.merge();
  b = await w.sync();
  if (!b.private) {
    if (b.public < units("0.25")) await w.fund();
    await w.deposit(units("0.25"));
  }
  b = await w.sync();
  console.log(b);
  assert.equal(format(b.private), "0.25");
  await w.withdraw(b.private);
  const after = await w.sync();
  assert.equal(after.private, 0n);
  assert.equal(after.public, b.public + b.private);
  console.log("Round trip verified", after);
} catch (e) {
  console.error(
    e.message?.slice(0, 500),
    e.response?.data?.extras?.result_codes,
  );
  process.exitCode = 1;
}
