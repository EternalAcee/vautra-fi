import { groth16 } from "snarkjs";

const encodeWord = (value) => BigInt(value).toString(16).padStart(64, "0");

let assetsPromise;
function loadAssets() {
  if (!assetsPromise) {
    assetsPromise = Promise.all([
      fetch("/runtime/threshold.wasm").then((r) => {
        if (!r.ok) throw Error("Could not load threshold.wasm");
        return r.arrayBuffer();
      }),
      fetch("/runtime/threshold.zkey").then((r) => {
        if (!r.ok) throw Error("Could not load threshold.zkey");
        return r.arrayBuffer();
      }),
    ]).then(([wasm, zkey]) => ({
      wasm: new Uint8Array(wasm),
      zkey: new Uint8Array(zkey),
    }));
  }
  return assetsPromise;
}

self.onmessage = async ({ data }) => {
  if (data?.type === "warm") {
    loadAssets().then(
      () => self.postMessage({ type: "warmed" }),
      () => {},
    );
    return;
  }
  const { id, publicInputs, opening } = data;
  const [cx, cy, yx, yy, floor, context] = publicInputs;
  try {
    const { wasm, zkey } = await loadAssets();
    const witness = {
      cx,
      cy,
      yx,
      yy,
      floor,
      context,
      value: opening.v,
      blind: opening.r,
      sk: opening.sk,
    };
    const { proof, publicSignals } = await groth16.fullProve(
      witness,
      wasm,
      zkey,
      undefined,
      undefined,
      { singleThread: true },
    );
    if (
      publicSignals.length !== publicInputs.length ||
      publicSignals.some((input, index) => BigInt(input) !== publicInputs[index])
    ) {
      throw Error("Proof public signal mismatch.");
    }
    const { pi_a: a, pi_b: b, pi_c: c } = proof;
    const words = [a[0], a[1], b[0][1], b[0][0], b[1][1], b[1][0], c[0], c[1]];
    const bytes = Uint8Array.from(
      words.map(encodeWord).join("").match(/../g),
      (byte) => parseInt(byte, 16),
    );
    self.postMessage({ id, bytes }, [bytes.buffer]);
  } catch (err) {
    self.postMessage({
      id,
      error: err?.message || "Could not generate the collateral proof.",
    });
  }
};
