import { BASE_FEE, Contract, Networks, TransactionBuilder, rpc } from "@stellar/stellar-sdk";

// Use the SDK's simulation and assembly, with a shorter wait for confirmation.
// Only the read is repeated. Never re-sign or re-submit on a slow response.
export async function invoke(server, contract, method, args, signer, simulate) {
  const source = await server.getAccount(signer.publicKey);
  const config = { networkPassphrase: Networks.TESTNET, fee: BASE_FEE };
  const tx = new TransactionBuilder(source, config)
    .addOperation(new Contract(contract).call(method, ...args))
    .setTimeout(180)
    .build();
  const sim = await (simulate ? simulate(tx) : server.simulateTransaction(tx));
  if (rpc.Api.isSimulationError(sim))
    throw Error(`simulate ${method} failed: ${sim.error}`);
  const unsigned = rpc.assembleTransaction(tx, sim).build();
  const signed = TransactionBuilder.fromXDR(await signer.sign(unsigned.toXDR()), Networks.TESTNET);
  const hash = signed.hash().toString("hex");
  const sent = await server.sendTransaction(signed);
  if (sent.status === "ERROR")
    throw Error(`send ${method} rejected: ${JSON.stringify(sent.errorResult)}`);
  if (sent.hash !== hash) throw Error("Unexpected transaction ID. Check Stellar before retrying. " + hash);

  const start = performance.now();
  while (performance.now() - start < 120_000) {
    const delay = performance.now() - start < 12_000 ? 450 : 2000;
    await new Promise(resolve => setTimeout(resolve, delay));
    const result = await server.getTransaction(hash).catch(() => null);
    if (result?.status === rpc.Api.GetTransactionStatus.SUCCESS) return hash;
    if (result?.status === rpc.Api.GetTransactionStatus.FAILED)
      throw Error(`${method} failed on-chain (tx ${hash})`);
  }
  throw Error("Confirmation pending. Check Stellar before retrying. " + hash);
}
