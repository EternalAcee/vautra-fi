import { UniversalProvider } from "@walletconnect/universal-provider";
import { createAppKit } from "@reown/appkit/core";
import { mainnet } from "@reown/appkit/networks";

const chain = "stellar:testnet";
const methods = ["stellar_signMessage", "stellar_signXDR"];
const varialWalletId =
  "997a355c8f682468706a76cff1b004a7115f505fb962dac54b6e9b442dd1c380";
const providerEvents = ["session_delete", "session_update", "session_event", "disconnect"];
let statePromise;

async function initClient() {
  const projectId = process.env.WALLETCONNECT_PROJECT_ID;
  if (!projectId)
    throw Error("Vautra mobile pairing is awaiting configuration.");
  const metadata = {
    name: "Vautra Fi",
    description: "USDC vault on Stellar testnet",
    url: location.origin,
    icons: [location.origin + "/assets/mark.png"],
  };
  const provider = await UniversalProvider.init({
    projectId,
    logger: "silent",
    metadata,
  });
  const modal = createAppKit({
    projectId,
    networks: [mainnet],
    universalProvider: provider,
    manualWCControl: true,
    featuredWalletIds: [varialWalletId],
    metadata,
  });
  return { provider, modal };
}

export async function connectMobile(onDisconnect) {
  statePromise ??= initClient().catch((error) => {
    statePromise = undefined;
    throw error;
  });
  const { provider, modal } = await statePromise;
  const onDisplayUri = (uri) => {
    modal.open({ uri });
  };
  provider.on("display_uri", onDisplayUri);
  let session;
  try {
    session = await provider.connect({
      namespaces: {
        stellar: { chains: [chain], methods, events: ["accountsChanged"] },
      },
    });
  } finally {
    provider.off("display_uri", onDisplayUri);
    await modal.close().catch(() => {});
  }
  if (!session) throw Error("Retry pairing with Varial.");
  const { topic } = session;
  let active = true;
  function currentAddress() {
    if (!active) throw Error("Reconnect Varial.");
    const activeSession = provider.session ?? session;
    const namespace =
      activeSession?.namespaces[chain] ?? activeSession?.namespaces.stellar;
    const account = namespace?.accounts.find((id) =>
      id.startsWith(chain + ":"),
    );
    if (
      !activeSession ||
      activeSession.expiry <= Date.now() / 1000 ||
      !account ||
      !methods.every((method) => namespace.methods.includes(method))
    ) {
      throw Error("Reconnect Varial with Stellar testnet selected.");
    }
    return account.slice(chain.length + 1);
  }
  function clear() {
    active = false;
    for (const event of providerEvents) provider.off(event, changed);
    provider.client?.off?.("session_expire", changed);
  }
  async function disconnect() {
    clear();
    if (provider.session) await provider.disconnect();
  }
  function changed(event) {
    const eventTopic = event?.topic ?? event?.data;
    if (eventTopic && eventTopic !== topic) return;
    if (
      event?.params?.event &&
      !["accountsChanged", "chainChanged"].includes(event.params.event.name)
    )
      return;
    clear();
    onDisconnect();
  }
  for (const event of providerEvents) provider.on(event, changed);
  provider.client?.on?.("session_expire", changed);
  const request = (method, params) => provider.request({ method, params }, chain);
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
