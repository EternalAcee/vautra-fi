import {
  CircuitProver,
  setUltraHonkBackendLoader,
} from "stellar-confidential-token-sdk";
import register from "../node_modules/stellar-confidential-token-sdk/circuits/register.json";
import withdraw from "../node_modules/stellar-confidential-token-sdk/circuits/withdraw.json";
import regKey from "../node_modules/stellar-confidential-token-sdk/circuits/vks/register.vk.bin";
import outKey from "../node_modules/stellar-confidential-token-sdk/circuits/vks/withdraw.vk.bin";
setUltraHonkBackendLoader(async () => {
  const { UltraHonkBackend } = await import("/runtime/bb/index.js");
  return class extends UltraHonkBackend {
    constructor(code) {
      super(code, { threads: 1 });
    }
  };
});
export async function prove(name, inputs, key) {
  if (!crossOriginIsolated)
    throw Error(
      "Open this page directly in a current browser to enable local proofs.",
    );
  const artifact = name === "register" ? register : withdraw;
  if (
    !Buffer.from(key).equals(Buffer.from(name === "register" ? regKey : outKey))
  )
    throw Error("Unexpected verification key. Transaction stopped.");
  const prover = new CircuitProver(artifact);
  try {
    return (await prover.prove(inputs)).proof;
  } finally {
    await prover.destroy();
  }
}
