import { UniversalProvider } from "@walletconnect/universal-provider";
import { createAppKit } from "@reown/appkit/core";
import { mainnet } from "@reown/appkit/networks";

const chain = "stellar:testnet";
const methods = [
  "stellar_signXDR",
  "stellar_signAndSubmitXDR",
  "stellar_signMessage",
  "stellar_signAuthEntry",
];
const requiredMethods = ["stellar_signMessage", "stellar_signXDR"];
const varialWalletId =
  "997a355c8f682468706a76cff1b004a7115f505fb962dac54b6e9b442dd1c380";
const providerEvents = [
  "session_delete",
  "session_update",
  "session_event",
  "disconnect",
];
let statePromise;

function extractAccountAddress(session) {
  const namespace =
    session?.namespaces?.stellar ?? session?.namespaces?.[chain];
  const account =
    namespace?.accounts?.find((id) => id.startsWith(chain + ":")) ??
    namespace?.accounts?.[0];
  if (!account) return { namespace, account: null, address: null };
  const address = account.startsWith(chain + ":")
    ? account.slice(chain.length + 1)
    : account.split(":")[2] ?? account;
  return { namespace, account, address };
}

async function initClient() {
  const projectId = process.env.WALLETCONNECT_PROJECT_ID;
  if (!projectId) {
    console.error("[Vautra Wallet] Missing WALLETCONNECT_PROJECT_ID");
    throw Error("Vautra mobile pairing is awaiting configuration.");
  }
  const metadata = {
    name: "Vautra Fi",
    description: "USDC vault on Stellar testnet",
    url: location.origin,
    icons: [location.origin + "/assets/mark.png"],
  };
  console.info("[Vautra Wallet] Initializing UniversalProvider", {
    projectId: projectId.slice(0, 6) + "…",
    chain,
    methods,
    varialWalletId,
  });
  const provider = await UniversalProvider.init({
    projectId,
    logger: "error",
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
  console.info("[Vautra Wallet] UniversalProvider and AppKit modal ready");
  return { provider, modal };
}

export async function connectMobile(
  onDisconnect,
  { inAppBrowser = false, status = () => {} } = {},
) {
  console.info("[Vautra Wallet] Starting connectMobile", {
    path: inAppBrowser ? "in-app browser (WalletConnect fallback)" : "WalletConnect",
    inAppBrowser,
  });
  statePromise ??= initClient().catch((error) => {
    console.error("[Vautra Wallet] Failed to initialize WalletConnect:", error);
    statePromise = undefined;
    throw error;
  });
  const { provider, modal } = await statePromise;

  // Discard an expired cached session before attempting a fresh pairing.
  if (provider.session && provider.session.expiry <= Date.now() / 1000) {
    console.info("[Vautra Wallet] Clearing expired WalletConnect session");
    await provider.disconnect().catch(() => {});
  }

  let settled = false;
  let modalOpened = false;
  let uriReceived = false;
  let cancelTimer;
  let uriTimer;
  let unsubscribeState;
  let rejectCanceled;

  const canceled = new Promise((_, reject) => {
    rejectCanceled = reject;
  });

  if (typeof modal.subscribeState === "function") {
    unsubscribeState = modal.subscribeState((state) => {
      if (state?.open) {
        modalOpened = true;
        clearTimeout(cancelTimer);
        return;
      }
      const visible =
        typeof document === "undefined" ||
        document.visibilityState === "visible";
      if (modalOpened && !settled && !provider.session && visible) {
        clearTimeout(cancelTimer);
        cancelTimer = setTimeout(() => {
          if (!settled && !provider.session) {
            console.info(
              "[Vautra Wallet] WalletConnect modal closed before approval",
            );
            provider.abortPairingAttempt?.();
            rejectCanceled(Error("Wallet connection canceled."));
          }
        }, 400);
      }
    });
  }

  const onDisplayUri = (uri) => {
    uriReceived = true;
    clearTimeout(uriTimer);
    console.info("[Vautra Wallet] WalletConnect display_uri received", {
      inAppBrowser,
      prefix: typeof uri === "string" ? uri.slice(0, 12) : typeof uri,
    });
    status(
      inAppBrowser
        ? "In Varial's browser: copy the pairing link or scan the QR code to approve."
        : "Select Varial or scan the QR code in the modal.",
    );
    // Open the AppKit modal with the URI — never call location.assign("freighterwallet://...")
    // directly inside Varial's webview, as that hangs on "Opening Varial…".
    modal.open({ uri });
  };
  provider.on("display_uri", onDisplayUri);

  let session;
  try {
    console.info("[Vautra Wallet] Calling provider.connect()", {
      namespaces: {
        stellar: { chains: [chain], methods, events: ["accountsChanged"] },
      },
    });
    await modal.open().catch((err) => {
      console.warn("[Vautra Wallet] Initial modal.open() warning:", err);
    });
    if (!provider.session) {
      uriTimer = setTimeout(() => {
        if (!settled && !uriReceived && !provider.session) {
          console.error(
            "[Vautra Wallet] Timed out waiting for WalletConnect display_uri",
          );
          provider.abortPairingAttempt?.();
          rejectCanceled(
            Error(
              "Could not reach WalletConnect relay. Check your connection and try again.",
            ),
          );
        }
      }, 20000);
    }
    const connectPromise = provider.connect({
      namespaces: {
        stellar: {
          methods,
          chains: [chain],
          events: ["accountsChanged"],
        },
      },
    });
    session = await Promise.race([connectPromise, canceled]);
    settled = true;
  } catch (error) {
    settled = true;
    console.error("[Vautra Wallet] WalletConnect connect() failed:", error);
    throw error;
  } finally {
    settled = true;
    clearTimeout(cancelTimer);
    clearTimeout(uriTimer);
    unsubscribeState?.();
    provider.off("display_uri", onDisplayUri);
    await modal.close().catch(() => {});
  }

  if (!session) {
    console.error("[Vautra Wallet] provider.connect() resolved without a session");
    throw Error("Retry pairing with Varial.");
  }

  const { topic } = session;
  console.info("[Vautra Wallet] WalletConnect session approved", {
    topic,
    namespaces: Object.keys(session.namespaces ?? {}),
  });

  let active = true;
  function currentAddress() {
    if (!active) throw Error("Reconnect Varial.");
    const activeSession = provider.session ?? session;
    const { namespace, account, address } =
      extractAccountAddress(activeSession);
    if (
      !activeSession ||
      activeSession.expiry <= Date.now() / 1000 ||
      !account ||
      !address ||
      !account.startsWith(chain + ":") ||
      !requiredMethods.every((method) => namespace?.methods?.includes(method))
    ) {
      console.error("[Vautra Wallet] Invalid or expired Stellar session", {
        expiry: activeSession?.expiry,
        account,
        methods: namespace?.methods,
      });
      throw Error("Reconnect Varial with Stellar testnet selected.");
    }
    return address;
  }
  function clear() {
    active = false;
    for (const event of providerEvents) provider.off(event, changed);
    provider.client?.off?.("session_expire", changed);
  }
  async function disconnect() {
    console.info("[Vautra Wallet] Disconnecting WalletConnect session");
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
    console.info("[Vautra Wallet] Session invalidated", {
      event: event?.params?.event?.name ?? "disconnect",
      topic: eventTopic,
    });
    clear();
    onDisconnect();
  }
  for (const event of providerEvents) provider.on(event, changed);
  provider.client?.on?.("session_expire", changed);
  const request = (method, params) => {
    console.info("[Vautra Wallet] Sending WalletConnect request:", method);
    return provider.request({ method, params }, chain);
  };
  try {
    const address = currentAddress();
    console.info("[Vautra Wallet] Connected address from session:", address);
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
    console.error("[Vautra Wallet] Session validation failed:", error);
    await disconnect().catch(() => {});
    throw error;
  }
}
