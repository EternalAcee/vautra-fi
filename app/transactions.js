import { BASE_FEE, Contract, Networks, TransactionBuilder, rpc } from "@stellar/stellar-sdk";

// Fetch once per action alongside independent checks. Never reuse a sequence
// across transactions, or after a slow proof, network read or wallet switch.
export async function readSourceAccount(server, address) {
  const started = performance.now();
  // A failed speculative read falls back to the normal lookup in invoke.
  const account = await server.getAccount(address).catch(() => null);
  return account ? { started, account } : null;
}

// Use the SDK's simulation and assembly, with a shorter wait for confirmation.
// Bound vault preparation separately from the wallet prompt and submission.
export async function invoke(server, contract, method, args, signer, simulate) {
  const prepare = async request => {
    if (!signer.confirm) return request;
    let timer;
    try {
      return await Promise.race([request, new Promise((_,reject)=>{
        timer = setTimeout(()=>reject(Error("Stellar took too long to prepare the transaction. Nothing was sent.")),12000);
      })]);
    } finally { clearTimeout(timer); }
  };
  const prepared = signer.source;
  const source = prepared && performance.now() - prepared.started < 2000 &&
      prepared.account.accountId() === signer.publicKey
    ? prepared.account
    : await prepare(server.getAccount(signer.publicKey));
  const config = { networkPassphrase: Networks.TESTNET, fee: BASE_FEE };
  const tx = new TransactionBuilder(source, config)
    .addOperation(new Contract(contract).call(method, ...args))
    .setTimeout(180)
    .build();
  const sim = await prepare(simulate ? simulate(tx) : server.simulateTransaction(tx));
  if (rpc.Api.isSimulationError(sim))
    throw Error(`simulate ${method} failed: ${sim.error}`);
  const unsigned = rpc.assembleTransaction(tx, sim).build();
  const signed = TransactionBuilder.fromXDR(await signer.sign(unsigned.toXDR()), Networks.TESTNET);
  if (signer.confirm) return signer.confirm(server, signed, signer);
  const hash = signed.hash().toString("hex");
  const sent = await server.sendTransaction(signed);
  if (sent.status === "ERROR")
    throw Error(`send ${method} rejected: ${JSON.stringify(sent.errorResult)}`);
  if (sent.hash !== hash) throw Error("Unexpected transaction ID. Check Stellar before retrying. " + hash);

  const start = performance.now();
  let readTime = 0;
  while (performance.now() - start < 120_000) {
    // Count RPC latency toward the early polling interval. Keep reads serial
    // and back off on transport errors and long confirmations.
    const delay = performance.now() - start < 12_000 ? Math.max(200, 450 - readTime) : 2000;
    await new Promise(resolve => setTimeout(resolve, delay));
    const requested = performance.now();
    const result = await server.getTransaction(hash).catch(() => null);
    readTime = result ? performance.now() - requested : 0;
    if (result?.status === rpc.Api.GetTransactionStatus.SUCCESS) return hash;
    if (result?.status === rpc.Api.GetTransactionStatus.FAILED)
      throw Error(`${method} failed on-chain (tx ${hash})`);
  }
  throw Error("Confirmation pending. Check Stellar before retrying. " + hash);
}
