import { Address, nativeToScVal, xdr } from "@stellar/stellar-sdk";
import {
  buildRegisterWitness,
  buildWithdrawWitness,
  commit,
  encodeRegisterData,
  encodeWithdrawData,
  fpAdd,
} from "stellar-confidential-token-sdk";
import ids from "../testnet/proof.json" with { type: "json" };
import { prove } from "./proof.js";

const addr = (h) => new Address(h).toScVal();
const amount = (v) => nativeToScVal(v, { type: "i128" });
const none = () => xdr.ScVal.scvVoid();

let sharedWorker = null;
let nextReqId = 1;
const pendingReqs = new Map();

function getWorker() {
  if (!sharedWorker) {
    sharedWorker = new Worker("/runtime/threshold-worker.js", { type: "module" });
    sharedWorker.onmessage = ({ data }) => {
      if (data?.type === "warmed") return;
      const entry = pendingReqs.get(data?.id);
      if (!entry) return;
      pendingReqs.delete(data.id);
      clearTimeout(entry.timer);
      if (data.error || data.bytes?.length !== 256) {
        entry.reject(Error(data.error || "Collateral proof failed."));
      } else {
        entry.resolve(xdr.ScVal.scvBytes(Buffer.from(data.bytes)));
      }
    };
    sharedWorker.onerror = () => {
      for (const [, entry] of pendingReqs) {
        clearTimeout(entry.timer);
        entry.reject(Error("Could not load the collateral proof."));
      }
      pendingReqs.clear();
      sharedWorker?.terminate();
      sharedWorker = null;
    };
  }
  return sharedWorker;
}

export function warmThreshold() {
  if (typeof Worker === "undefined") return;
  try {
    getWorker().postMessage({ type: "warm" });
  } catch {}
}

export async function threshold(keys, address, opening, position, op, draw = 0n) {
  const { v, r } = opening;
  const { nonce, debt } = position;
  const floor =
    op === 2 ? 2n * (debt + draw) : op === 1 && debt ? 2n * debt : 1n;
  if (v < floor || v >= 1n << 127n || !r) {
    throw Error("Insufficient or unverified confidential collateral.");
  }
  const statement = xdr.ScVal.scvVec([
    xdr.ScVal.scvSymbol("vautra_v1"),
    addr(ids.vault),
    addr(ids.token),
    addr(address),
    nativeToScVal(nonce, { type: "u64" }),
    xdr.ScVal.scvU32(op),
    amount(draw),
    amount(debt),
  ]).toXDR();
  const digest = new Uint8Array(
    await crypto.subtle.digest("SHA-256", Uint8Array.from(statement)),
  );
  digest[0] = 0;
  const context = BigInt("0x" + Buffer.from(digest).toString("hex"));
  const c = commit(v, r).toAffine();
  const y = keys.Y.toAffine();
  const publicInputs = [c.x, c.y, y.x, y.y, floor, context];
  const worker = getWorker();
  const id = nextReqId++;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pendingReqs.delete(id);
      reject(Error("Collateral proof timed out."));
    }, 30000);
    pendingReqs.set(id, { resolve, reject, timer });
    worker.postMessage({
      id,
      opening: { v, r, sk: keys.sk },
      publicInputs,
    });
  });
}

export async function proofCall(client, s, kind, value, before, status) {
  const { address, keys, engine } = s;
  const { position } = before;
  const h = addr(address);
  const args = [h, amount(value)];
  const method = kind.toLowerCase();
  if (kind === "Repay") return [ids.vault, method, args, before.opening ?? null];

  status("Verifying collateral on this device…");
  const curState = before.registered ? await engine.current() : null;
  const existing = curState?.spendable ?? { v: 0n, r: 0n };

  if (kind === "Borrow") {
    const proof = await threshold(keys, address, existing, position, 2, value);
    args.push(proof);
    return [ids.vault, method, args, existing];
  }

  const key = async (id) =>
    (
      await client.simulate(ids.verifier, "get_verification_key", [
        xdr.ScVal.scvU32(id),
      ])
    ).bytes();

  if (kind === "Deposit") {
    const pending = curState?.receiving ?? { v: 0n, r: 0n };
    let next = {
      v: existing.v + pending.v + value,
      r: fpAdd(existing.r, pending.r),
    };
    const needReg = !before.registered;
    const needBlind = !next.r;

    const [regVk, kAudS, wdVk] = await Promise.all([
      needReg ? key(0) : null,
      needBlind ? client.auditorKey(0) : null,
      needBlind ? key(1) : null,
    ]);

    const regWitness = needReg ? buildRegisterWitness(keys, address) : null;
    const blindWitness = needBlind
      ? buildWithdrawWitness({ keys, v: next.v, r: next.r, amount: 0n, kAudS })
      : null;
    if (blindWitness) next = blindWitness.next;

    // Run Groth16 threshold proof in its Web Worker while Barretenberg proofs run serially
    // (UltraHonkBackend shares a single WASM linear memory on the main thread).
    const pledgePromise = threshold(keys, address, next, position, 1);
    const regProof = regWitness
      ? await prove("register", regWitness.inputs, regVk)
      : null;
    const blindProof = blindWitness
      ? await prove("withdraw", blindWitness.inputs, wdVk)
      : null;
    const pledgeProof = await pledgePromise;

    const registration = regWitness ? encodeRegisterData(regWitness, regProof) : none();
    const blind = blindWitness ? encodeWithdrawData(blindWitness, blindProof) : none();
    args.push(registration, blind, pledgeProof);
    return [ids.wrap, method, args, next];
  }

  if (kind !== "Withdraw" || position.debt) {
    throw Error("Repay your loan first.");
  }
  const [kAudS, wdVk] = await Promise.all([client.auditorKey(0), key(1)]);
  const wdWitness = buildWithdrawWitness({
    keys,
    v: existing.v,
    r: existing.r,
    amount: value,
    kAudS,
  });
  const next = wdWitness.next;
  const [wdProof, unlockProof, relockProof] = await Promise.all([
    prove("withdraw", wdWitness.inputs, wdVk),
    threshold(keys, address, existing, position, 3),
    next.v
      ? threshold(keys, address, next, { ...position, nonce: position.nonce + 1n }, 1)
      : Promise.resolve(none()),
  ]);
  args.push(encodeWithdrawData(wdWitness, wdProof), unlockProof, relockProof);
  return [ids.wrap, method, args, next];
}
