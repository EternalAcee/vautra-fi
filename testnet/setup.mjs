import { Networks, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
import {
  roles,
  accountKey,
  balance,
  horizon,
  usdc,
  verifyNetwork,
} from "./network.mjs";

await verifyNetwork();
for (const role of roles) {
  try {
    const kp = await accountKey(role, true);
    const address = kp.publicKey();
    console.log(role, address);
    let account;
    try {
      account = await horizon.loadAccount(address);
    } catch (error) {
      if (error.response?.status !== 404 && error.response?.statusCode !== 404)
        throw error;
      const response = await fetch(
        "https://friendbot.stellar.org/?addr=" + address,
        { signal: AbortSignal.timeout(30000) },
      );
      if (!response.ok)
        throw Error("Testnet Friendbot returned " + response.status);
      account = await horizon.loadAccount(address);
    }
    if (!balance(account)) {
      const tx = new TransactionBuilder(account, {
        fee: "1000",
        networkPassphrase: Networks.TESTNET,
      })
        .addOperation(Operation.changeTrust({ asset: usdc }))
        .setTimeout(90)
        .build();
      tx.sign(kp);
      const result = await horizon.submitTransaction(tx);
      console.log("USDC trustline", result.hash);
    } else console.log("USDC trustline already present");
  } catch (error) {
    console.error(
      role,
      error.message,
      error.response?.data?.extras?.result_codes ?? "",
    );
    process.exitCode = 1;
  }
}
