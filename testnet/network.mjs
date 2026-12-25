import { Asset, Horizon, Networks, rpc } from "@stellar/stellar-sdk";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { Keypair } from "@stellar/stellar-sdk";

export const usdc = new Asset(
  "USDC",
  "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
);
export const horizon = new Horizon.Server(
  "https://horizon-testnet.stellar.org",
);
export const roles = ["borrower", "liquidity"];
export const balance = (account) =>
  account.balances.find(
    (b) => b.asset_code === usdc.code && b.asset_issuer === usdc.issuer,
  );

export async function verifyNetwork() {
  const server = new rpc.Server("https://soroban-testnet.stellar.org");
  const [network, root] = await Promise.all([
    server.getNetwork(),
    horizon.root(),
  ]);
  if (
    network.passphrase !== Networks.TESTNET ||
    root.network_passphrase !== Networks.TESTNET
  ) {
    throw Error("Expected Stellar testnet");
  }
  console.log("Stellar testnet, protocol", network.protocolVersion);
}

export async function accountKey(role, create = false) {
  if (!roles.includes(role)) throw Error("Unexpected role");
  const directory = new URL("../.local/", import.meta.url);
  const file = new URL(role + ".secret", directory);
  try {
    return Keypair.fromSecret((await readFile(file, "utf8")).trim());
  } catch (error) {
    if (error.code !== "ENOENT" || !create) throw error;
  }
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const kp = Keypair.random();
  await writeFile(file, kp.secret(), { flag: "wx", mode: 0o600 });
  return kp;
}
