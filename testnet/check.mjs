import { loadCircuit } from "stellar-confidential-token-sdk/proving/artifacts";
import { CircuitProver } from "stellar-confidential-token-sdk";
import {
  roles,
  accountKey,
  balance,
  horizon,
  verifyNetwork,
} from "./network.mjs";

for (const name of ["register", "transfer", "withdraw"]) {
  const circuit = loadCircuit(name);
  if (!circuit.bytecode || typeof CircuitProver !== "function")
    throw Error("Missing SDK component " + name);
}
console.log(
  "Confidential Token SDK loaded with register, transfer and withdraw circuits",
);
await verifyNetwork();
for (const role of roles) {
  const address = (await accountKey(role)).publicKey();
  const account = await horizon.loadAccount(address);
  const token = balance(account);
  if (!token || !token.is_authorized)
    throw Error("Missing authorized USDC trustline for " + role);
  console.log(role, address, "testnet USDC", token.balance);
}
