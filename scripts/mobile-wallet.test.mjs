import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { SignClient } from "@walletconnect/sign-client";
import { connectMobile } from "../app/mobile-wallet.js";

test("Varial pairing, signature formats and session invalidation", async (t) => {
  const chain = "stellar:testnet";
  const address = "G".padEnd(56, "A");
  const uri = "wc:test@2?relay-protocol=irn&symKey=test";
  const client = new EventEmitter();
  const namespace = {
    accounts: [chain + ":" + address],
    methods: ["stellar_signMessage", "stellar_signXDR"],
  };
  client.session = {
    get: () => ({
      expiry: Date.now() / 1000 + 60,
      namespaces: { stellar: namespace },
    }),
    keys: ["approved"],
  };
  client.connect = async ({ requiredNamespaces }) => {
    assert.deepEqual(requiredNamespaces.stellar.chains, [chain]);
    assert.deepEqual(requiredNamespaces.stellar.methods, namespace.methods);
    return { uri, approval: async () => ({ topic: "approved" }) };
  };
  client.request = async ({ topic, chainId, request }) => {
    assert.equal(topic, "approved");
    assert.equal(chainId, chain);
    if (request.method === "stellar_signMessage") {
      assert.deepEqual(request.params, { message: "recovery" });
      return { signature: "test message response" };
    }
    assert.equal(request.method, "stellar_signXDR");
    assert.deepEqual(request.params, { xdr: "unsigned test input" });
    return { signedXDR: "test transaction response" };
  };
  t.mock.method(SignClient, "init", async () => client);
  const oldId = process.env.WALLETCONNECT_PROJECT_ID;
  process.env.WALLETCONNECT_PROJECT_ID = "local-test";
  globalThis.location = {
    origin: "https://example.test",
    assign: (url) =>
      assert.equal(url, "freighterwallet://wc?uri=" + encodeURIComponent(uri)),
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
  client.emit("session_delete", { topic: "approved" });
  assert.equal(disconnected, true);
  await assert.rejects(wallet.checkWallet(address), /Reconnect/);
});
