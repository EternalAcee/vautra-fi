import { Address, nativeToScVal, xdr } from "@stellar/stellar-sdk";
import { buildRegisterWitness, buildWithdrawWitness, commit, encodeRegisterData,
  encodeWithdrawData, fpAdd } from "stellar-confidential-token-sdk";
import ids from "../testnet/proof.json" with {type:"json"};
import { prove } from "./proof.js";

const addr = h => new Address(h).toScVal();
const amount = v => nativeToScVal(v, {type:"i128"});
const none = () => xdr.ScVal.scvVoid();

async function threshold(keys, address, opening, position, op, draw = 0n) {
  const {v, r} = opening;
  const {nonce, debt} = position;
  const floor = op === 2 ? 2n * (debt + draw) : op === 1 && debt ? 2n * debt : 1n;
  if (v < floor || v >= 1n << 127n || !r)
    throw Error("Insufficient or unverified confidential collateral.");
  // Pin the same context the vault derives from its live state. When funding
  // or redeeming, the commitment changes atomically inside the wrapper call.
  const statement = xdr.ScVal.scvVec([
    xdr.ScVal.scvSymbol("vautra_v1"), addr(ids.vault), addr(ids.token), addr(address),
    nativeToScVal(nonce,{type:"u64"}), xdr.ScVal.scvU32(op), amount(draw), amount(debt),
  ]).toXDR();
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", Uint8Array.from(statement)));
  digest[0] = 0;
  const context = BigInt("0x" + Buffer.from(digest).toString("hex"));
  const c = commit(v,r).toAffine(), y = keys.Y.toAffine();
  const publicInputs = [c.x,c.y,y.x,y.y,floor,context];
  const worker = new Worker("/runtime/threshold-worker.js",{type:"module"});
  let timer;
  try {
    return await new Promise((resolve,reject) => {
      timer = setTimeout(() => reject(Error("Collateral proof timed out.")),45000);
      worker.onerror = () => reject(Error("Could not load the collateral proof."));
      worker.onmessage = ({data}) => {
        if (data.error || data.bytes?.length !== 256) reject(Error("Collateral proof failed."));
        else resolve(xdr.ScVal.scvBytes(Buffer.from(data.bytes)));
      };
      worker.postMessage({opening:{v,r,sk:keys.sk},publicInputs});
    });
  } finally {
    clearTimeout(timer);
    worker.terminate();
  }
}

export async function proofCall(client, s, kind, value, before, status) {
  const {address,keys,engine} = s;
  const {position} = before;
  const h = addr(address);
  const args = [h,amount(value)];
  const method = kind.toLowerCase();
  if (kind === "Repay") return [ids.vault,method,args];
  status("Verifying collateral on this device…");
  // sync() just verified both commitments for this operation.
  const existing = before.registered ? (await engine.current()).spendable : {v:0n,r:0n};
  if (kind === "Borrow") {
    args.push(await threshold(keys,address,existing,position,2,value));
    return [ids.vault,method,args];
  }
  const key = async id => (await client.simulate(ids.verifier,"get_verification_key",[xdr.ScVal.scvU32(id)])).bytes();
  async function redeem(opening, n, verify) {
    const [kAudS,vk] = await Promise.all([client.auditorKey(0),key(1)]);
    const w = buildWithdrawWitness({keys,v:opening.v,r:opening.r,amount:n,kAudS});
    // The witness fixes the next opening. Its two proofs can run together.
    const [proof,check] = await Promise.all([prove("withdraw",w.inputs,vk),verify(w.next)]);
    return {data:encodeWithdrawData(w,proof), next:w.next, check};
  }
  let outcome;
  if (kind === "Deposit") {
    let registration = none(), blind = none(), pledge;
    if (!before.registered) {
      const witness = buildRegisterWitness(keys,address);
      registration = encodeRegisterData(witness,await prove("register",witness.inputs,await key(0)));
    }
    const pending = (await engine.current()).receiving;
    let next = {v:existing.v + pending.v + value, r:fpAdd(existing.r,pending.r)};
    if (!next.r) {
      const refreshed = await redeem(next,0n,opening=>threshold(keys,address,opening,position,1));
      pledge = refreshed.check;
      blind = refreshed.data;
      next = refreshed.next;
    }
    args.push(registration,blind,pledge ?? await threshold(keys,address,next,position,1));
    outcome = next;
  } else {
    if (kind !== "Withdraw" || position.debt) throw Error("Repay your loan first.");
    const {data,next,check:unlock} = await redeem(existing,value,()=>threshold(keys,address,existing,position,3));
    const relock = next.v ? await threshold(keys,address,next,{...position,nonce:position.nonce+1n},1) : none();
    args.push(data,unlock,relock);
    outcome = next;
  }
  return [ids.wrap,method,args,outcome];
}
