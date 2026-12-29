// Watch the exact signed envelope. Neither a hung send response nor a failed
// status lookup should strand a signed payment in a two-minute spinner.
const wait = ms => new Promise(done => setTimeout(done, ms));
const key = owner => "vautra_pending_testnet:" + owner;
const active = new Map();
function remember(owner, record) {
  if (record) active.set(owner, record);
  else active.delete(owner);
  try {
    if (record) localStorage.setItem(key(owner),JSON.stringify(record));
    else localStorage.removeItem(key(owner));
  } catch {}
}
function pending(hash) {
  return Object.assign(Error("Stellar confirmation is pending. Check the transaction before trying again."), {hash, pending:true});
}

async function check(server, hash, secondary) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2400);
  try {
    if (secondary) {
      const response = await fetch("https://horizon-testnet.stellar.org/transactions/"+hash, {
        signal:controller.signal, cache:"no-store",
      });
      if (!response.ok) return null;
      const data = await response.json();
      if (data.hash !== hash || typeof data.successful !== "boolean") return null;
      return {status:data.successful ? "SUCCESS" : "FAILED", ledger:data.ledger};
    }
    const response = await fetch(server.serverURL.toString(), {
      method:"POST", headers:{"Content-Type":"application/json"}, signal:controller.signal,
      body:JSON.stringify({jsonrpc:"2.0",id:1,method:"getTransaction",params:{hash}}),
    });
    if (!response.ok) return null;
    const {result} = await response.json();
    if (result?.txHash !== hash || !["SUCCESS","FAILED"].includes(result.status)) return null;
    return result;
  } catch { return null; }
  finally { clearTimeout(timer); }
}

export async function checkPrevious(server, owner) {
  let record = active.get(owner);
  try { record ??= JSON.parse(localStorage.getItem(key(owner))); } catch {}
  if (!record || !/^[0-9a-f]{64}$/.test(record.hash)) return;
  const result = await check(server,record.hash,false) ?? await check(server,record.hash,true);
  if (!result && Date.now() < record.expires) throw Object.assign(pending(record.hash), {previous:true});
  remember(owner,null);
  if (result?.status === "SUCCESS")
    throw Object.assign(Error("Your previous transaction confirmed. Check your refreshed balance before continuing."),{hash:record.hash,confirmed:true,previous:true});
}

export async function confirmVault(server, signed, signer) {
  const hash = signed.hash().toString("hex");
  const owner = signer.publicKey;
  const start = performance.now();
  remember(owner,{hash,expires:Number(signed.timeBounds.maxTime)*1000+10000});
  const finish = () => remember(owner,null);
  let submission;
  // Only a definitive queue refusal can retry the identical signed envelope.
  // A lost response may already have accepted it. In that case only read.
  async function send() {
    for (let attempt=0;attempt<2;attempt++) {
      if (performance.now()-start > 8000) return;
      const sent = await server.sendTransaction(signed);
      if (sent.hash !== hash) return;
      if (sent.status !== "TRY_AGAIN_LATER" || attempt===1) {
        submission = sent.status;
        return;
      }
      await wait(500);
    }
  }
  send().catch(()=>{});
  let secondary, retryAt=3000;
  let attempts=0;
  while (performance.now()-start < 10500) {
    await wait(attempts++ ? 420 : 350);
    if (submission === "ERROR" || submission === "TRY_AGAIN_LATER") {
      finish();
      throw Error(submission === "ERROR" ? "Stellar rejected the transaction. Refresh your balance." : "Stellar is busy. The transaction was not accepted.");
    }
    const elapsed = performance.now()-start;
    if (elapsed > retryAt && !secondary) {
      retryAt = elapsed + 1600;
      secondary = check(server,hash,true).then(r=>{if (!r) secondary=null;return r});
    }
    const primary = check(server,hash,false);
    const result = secondary ? await Promise.race([primary,secondary.then(r=>r||primary)]) : await primary;
    if (!result) continue;
    finish();
    if (result.status === "FAILED")
      throw Object.assign(Error("Stellar reported a failed transaction."),{hash});
    signer.receipt = result;
    return hash;
  }
  throw pending(hash);
}
