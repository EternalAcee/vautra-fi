import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { UniversalProvider } from "@walletconnect/universal-provider";
import { connectMobile } from "../app/mobile-wallet.js";

test("Varial pairing, signature formats and session invalidation", async (t) => {
  const chain = "stellar:testnet";
  const address = "G".padEnd(56, "A");
  const uri = "wc:test@2?relay-protocol=irn&symKey=test";
  const provider = new EventEmitter();
  const namespace = {
    accounts: [chain + ":" + address],
    methods: ["stellar_signMessage", "stellar_signXDR"],
  };
  const session = {
    topic: "approved",
    expiry: Date.now() / 1000 + 60,
    namespaces: { stellar: namespace },
  };
  provider.client = new EventEmitter();
  provider.connect = async ({ namespaces }) => {
    assert.deepEqual(namespaces.stellar.chains, [chain]);
    assert.deepEqual(namespaces.stellar.methods, namespace.methods);
    provider.emit("display_uri", uri);
    provider.session = session;
    return session;
  };
  provider.disconnect = async () => {
    provider.session = undefined;
  };
  provider.request = async ({ method, params }, chainId) => {
    assert.equal(chainId, chain);
    if (method === "stellar_signMessage") {
      assert.deepEqual(params, { message: "recovery" });
      return { signature: "test message response" };
    }
    assert.equal(method, "stellar_signXDR");
    assert.deepEqual(params, { xdr: "unsigned test input" });
    return { signedXDR: "test transaction response" };
  };
  t.mock.method(UniversalProvider, "init", async () => provider);
  const oldId = process.env.WALLETCONNECT_PROJECT_ID;
  process.env.WALLETCONNECT_PROJECT_ID = "local-test";
  globalThis.location = {
    origin: "https://example.test",
  };
  t.after(() => {
    delete globalThis.location;
    if (oldId === undefined) delete process.env.WALLETCONNECT_PROJECT_ID;
    else process.env.WALLETCONNECT_PROJECT_ID = oldId;
  });
  let disconnected = false;
  const wallet = await connectMobile(() => {
    disconnected = true;
  });
  await wallet.checkWallet(address);
  await assert.rejects(wallet.checkWallet("other"), /account changed/);
  assert.deepEqual(await wallet.signMessage("recovery"), {
    signedMessage: "test message response",
  });
  assert.deepEqual(await wallet.signTransaction("unsigned test input"), {
    signedTxXdr: "test transaction response",
  });
  provider.emit("session_delete", { topic: "approved" });
  assert.equal(disconnected, true);
  await assert.rejects(wallet.checkWallet(address), /Reconnect/);
});
