import {
  CircuitProver,
  setUltraHonkBackendLoader,
} from "stellar-confidential-token-sdk";
import register from "../node_modules/stellar-confidential-token-sdk/circuits/register.json";
import withdraw from "../node_modules/stellar-confidential-token-sdk/circuits/withdraw.json";
import regKey from "../node_modules/stellar-confidential-token-sdk/circuits/vks/register.vk.bin";
import outKey from "../node_modules/stellar-confidential-token-sdk/circuits/vks/withdraw.vk.bin";

const threads =
  typeof SharedArrayBuffer !== "undefined" && globalThis.crossOriginIsolated
    ? Math.min(4, globalThis.navigator?.hardwareConcurrency || 2)
    : 1;

setUltraHonkBackendLoader(async () => {
  const { UltraHonkBackend } = await import("/runtime/bb/index.js");
  return class extends UltraHonkBackend {
    constructor(code) {
      super(code, { threads });
    }
  };
});

const provers = {};

export async function prove(name, inputs, key) {
  const artifact = name === "register" ? register : withdraw;
  if (
    !Buffer.from(key).equals(Buffer.from(name === "register" ? regKey : outKey))
  )
    throw Error("Unexpected verification key. Transaction stopped.");
  provers[name] ??= new CircuitProver(artifact);
  return (await provers[name].prove(inputs)).proof;
}
