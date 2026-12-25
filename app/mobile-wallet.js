import { SignClient } from "@walletconnect/sign-client";

const chain = "stellar:testnet";
const methods = ["stellar_signMessage", "stellar_signXDR"];
let clientPromise;

function initClient() {
  const projectId = process.env.WALLETCONNECT_PROJECT_ID;
  if (!projectId)
    throw Error("Vautra mobile pairing is awaiting configuration.");
  // Keep WalletConnect request history, including recovery signatures, in memory.
  const data = new Map();
  return SignClient.init({
    projectId,
    logger: "silent",
    storage: {
      getKeys: async () => [...data.keys()],
      getEntries: async () => [...data.entries()],
      getItem: async (key) => data.get(key),
      setItem: async (key, value) => {
        data.set(key, value);
      },
      removeItem: async (key) => {
        data.delete(key);
      },
    },
    metadata: {
      name: "Vautra Fi",
      description: "USDC vault on Stellar testnet",
      url: location.origin,
      icons: [location.origin + "/assets/mark.png"],
    },
  });
}

export async function connectMobile(onDisconnect) {
  clientPromise ??= initClient().catch((error) => {
    clientPromise = undefined;
    throw error;
  });
  const client = await clientPromise;
  const { uri, approval } = await client.connect({
    requiredNamespaces: {
      stellar: { chains: [chain], methods, events: ["accountsChanged"] },
    },
  });
  if (!uri) throw Error("Retry pairing with Varial.");
  const approved = approval();
  location.assign("freighterwallet://wc?uri=" + encodeURIComponent(uri));
  const { topic } = await approved;
  let active = true;
  function currentAddress() {
    if (!active) throw Error("Reconnect Varial.");
    const session = client.session.get(topic);
    const namespace = session.namespaces[chain] ?? session.namespaces.stellar;
    const account = namespace?.accounts.find((id) =>
      id.startsWith(chain + ":"),
    );
    if (
      session.expiry <= Date.now() / 1000 ||
      !account ||
      !methods.every((method) => namespace.methods.includes(method))
    ) {
      throw Error("Reconnect Varial with Stellar testnet selected.");
    }
    return account.slice(chain.length + 1);
  }
  function clear() {
    active = false;
    for (const event of [
      "session_delete",
      "session_expire",
      "session_update",
      "session_event",
    ])
      client.off(event, changed);
  }
  async function disconnect() {
    clear();
    if (client.session.keys.includes(topic))
      await client.disconnect({
        topic,
        reason: { code: 6000, message: "Disconnected" },
      });
  }
  function changed(event) {
    if (event.topic !== topic) return;
    if (
      event.params?.event &&
      !["accountsChanged", "chainChanged"].includes(event.params.event.name)
    )
      return;
    clear();
    onDisconnect();
  }
  for (const event of [
    "session_delete",
    "session_expire",
    "session_update",
    "session_event",
  ])
    client.on(event, changed);
  const request = (method, params) =>
    client.request({ topic, chainId: chain, request: { method, params } });
  try {
    const address = currentAddress();
    return {
      address,
      disconnect,
      async checkWallet(expected) {
        if (currentAddress() !== expected)
          throw Error("Varial account changed. Reconnect your wallet.");
      },
      async signMessage(message) {
        const result = await request("stellar_signMessage", { message });
        return { signedMessage: result.signature };
      },
      async signTransaction(xdr) {
        const result = await request("stellar_signXDR", { xdr });
        return { signedTxXdr: result.signedXDR };
      },
    };
  } catch (error) {
    await disconnect().catch(() => {});
    throw error;
  }
}
