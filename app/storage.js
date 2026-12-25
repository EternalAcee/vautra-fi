import { bigintReplacer, reviveState } from "stellar-confidential-token-sdk";
import { token } from "./wallet.js";
const slot = "vautra-testnet-v1:" + token;
const bytes = (n) => crypto.getRandomValues(new Uint8Array(n));
const encode = (a) => Buffer.from(a).toString("base64");
const decode = (s) => Uint8Array.from(Buffer.from(s, "base64"));
export const backup = () => localStorage.getItem(slot);
export async function vault(password, data, raw) {
  const salt = raw ? decode(JSON.parse(raw).salt) : bytes(16);
  const enc = new TextEncoder();
  const base = await crypto.subtle.importKey(
    "raw",
    enc.encode(password),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  const key = await crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: 600000 },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
  if (raw) {
    const { iv, cipher } = JSON.parse(raw);
    try {
      data = JSON.parse(
        new TextDecoder().decode(
          await crypto.subtle.decrypt(
            { name: "AES-GCM", iv: decode(iv) },
            key,
            decode(cipher),
          ),
        ),
      );
    } catch {
      throw Error("Incorrect password or damaged backup.");
    }
  }
  if (data.token !== token)
    throw Error("This backup belongs to another deployment.");
  let previous = backup();
  async function persist() {
    const iv = bytes(12);
    const cipher = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv },
      key,
      enc.encode(JSON.stringify(data, bigintReplacer)),
    );
    if (previous !== backup())
      throw Error("Wallet changed in another tab. Reload to sync.");
    previous = JSON.stringify({
      salt: encode(salt),
      iv: encode(iv),
      cipher: encode(cipher),
    });
    localStorage.setItem(slot, previous);
  }
  return {
    data,
    persist,
    store: {
      async load() {
        return data.state ? reviveState(data.state) : null;
      },
      async save(state) {
        data.state = state;
        await persist();
      },
    },
  };
}
