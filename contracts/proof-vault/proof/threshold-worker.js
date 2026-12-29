import { groth16 } from "snarkjs";
import verificationKey from "./vk.json";

const encodeWord = (value) => BigInt(value).toString(16).padStart(64, "0");
self.onmessage = async ({ data: { publicInputs, opening } }) => {
  const [cx, cy, yx, yy, floor, context] = publicInputs;
  try {
    const witness = { cx, cy, yx, yy, floor, context, value: opening.v, blind: opening.r, sk: opening.sk };
    const { proof, publicSignals } = await groth16.fullProve(
      witness, "/runtime/threshold.wasm", "/runtime/threshold.zkey",
      undefined, undefined, { singleThread: true },
    );
    if (publicSignals.length !== publicInputs.length ||
        publicSignals.some((input, index) => BigInt(input) !== publicInputs[index]) ||
        !await groth16.verify(verificationKey, publicSignals, proof)) {
      throw Error("Proof verification failed.");
    }
    const { pi_a: a, pi_b: b, pi_c: c } = proof;
    const words = [a[0], a[1], b[0][1], b[0][0], b[1][1], b[1][0], c[0], c[1]];
    const bytes = Uint8Array.from(words.map(encodeWord).join("").match(/../g), byte => parseInt(byte, 16));
    self.postMessage({ bytes }, [bytes.buffer]);
  } catch {
    self.postMessage({ error: "Could not generate and verify the collateral proof." });
  }
};
