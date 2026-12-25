import { UniversalProvider } from "@walletconnect/universal-provider";

const chain = "stellar:testnet";
const methods = [
  "stellar_signXDR",
  "stellar_signAndSubmitXDR",
  "stellar_signMessage",
  "stellar_signAuthEntry",
];
const requiredMethods = ["stellar_signMessage", "stellar_signXDR"];
// Varial's exact registered redirect scheme from WalletConnect Explorer API
// (https://explorer-api.walletconnect.com/v3/wallets — id 997a355c8f682468706a76cff1b004a7115f505fb962dac54b6e9b442dd1c380)
const varialRedirectBase = "freighterwallet://wc-redirect";
const providerEvents = [
  "session_delete",
  "session_update",
  "session_event",
  "disconnect",
];
let providerPromise;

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

function buildVarialDeepLink(uri) {
  return `${varialRedirectBase}?uri=${encodeURIComponent(uri)}`;
}

function openVarialApp(url) {
  if (typeof location !== "undefined" && typeof location.assign === "function") {
    location.assign(url);
  }
}

function renderOpenVarialAction(deepLink, onCancel) {
  if (typeof document === "undefined") return () => {};
  const box = document.querySelector(".box");
  if (!box) return () => {};
  document.getElementById("vautra-open-varial-wrap")?.remove();
  const wrap = document.createElement("div");
  wrap.id = "vautra-open-varial-wrap";
  wrap.style.cssText =
    "display:flex;flex-direction:column;gap:8px;margin-top:12px;";
  const link = document.createElement("a");
  link.href = deepLink;
  link.textContent = "Open Varial";
  link.style.cssText =
    "display:flex;align-items:center;justify-content:center;padding:12px 16px;border-radius:14px;background:#ff7022;color:#fff;font-weight:600;text-decoration:none;cursor:pointer;";
  // Prevent home2.js's global document.body.onclick handler from calling e.preventDefault().
  link.addEventListener("click", (e) => {
    e.stopPropagation();
  });
  const cancel = document.createElement("button");
  cancel.type = "button";
  cancel.textContent = "Cancel";
  cancel.style.cssText =
    "background:transparent;border:none;color:inherit;opacity:.65;padding:6px;cursor:pointer;font-size:13px;";
  cancel.addEventListener("click", (e) => {
    e.stopPropagation();
    onCancel();
  });
  wrap.append(link, cancel);
  box.append(wrap);
  return () => wrap.remove();
}

async function initProvider() {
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
    redirect: varialRedirectBase,
  });
  const provider = await UniversalProvider.init({
    projectId,
    logger: "error",
    metadata,
  });
  console.info("[Vautra Wallet] UniversalProvider ready");
  return provider;
}

export async function connectMobile(onDisconnect, { status = () => {} } = {}) {
  console.info("[Vautra Wallet] Starting direct Varial mobile connect");
  providerPromise ??= initProvider().catch((error) => {
    console.error("[Vautra Wallet] Failed to initialize WalletConnect:", error);
    providerPromise = undefined;
    throw error;
  });
  const provider = await providerPromise;

  // Clear expired session so a fresh pairing URI is created.
  if (provider.session && provider.session.expiry <= Date.now() / 1000) {
    console.info("[Vautra Wallet] Clearing expired WalletConnect session");
    await provider.disconnect().catch(() => {});
  }

  let settled = false;
  let uriReceived = false;
  let uriTimer;
  let cleanupAction = () => {};
  let rejectCanceled;

  const canceled = new Promise((_, reject) => {
    rejectCanceled = reject;
  });

  const onDisplayUri = (uri) => {
    uriReceived = true;
    clearTimeout(uriTimer);
    const deepLink = buildVarialDeepLink(uri);
    console.info("[Vautra Wallet] display_uri received, opening Varial directly", {
      redirect: varialRedirectBase,
      prefix: typeof uri === "string" ? uri.slice(0, 12) : typeof uri,
    });
    status("Tap Open Varial if it didn't open automatically.");
    cleanupAction = renderOpenVarialAction(deepLink, () => {
      if (!settled) {
        console.info("[Vautra Wallet] User canceled Varial connection");
        provider.abortPairingAttempt?.();
        rejectCanceled(Error("Connection canceled. Tap Varial to try again."));
      }
    });
    // Directly invoke Varial's registered scheme via location.assign (never window.open
    // with noopener/noreferrer, which iOS Safari blocks).
    openVarialApp(deepLink);
  };
  provider.on("display_uri", onDisplayUri);

  let session;
  try {
    console.info("[Vautra Wallet] Calling provider.connect()", {
      namespaces: {
        stellar: { chains: [chain], methods, events: ["accountsChanged"] },
      },
    });
    if (!provider.session) {
      uriTimer = setTimeout(() => {
        if (!settled && !uriReceived && !provider.session) {
          console.error("[Vautra Wallet] Timed out waiting for pairing URI");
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
    console.error("[Vautra Wallet] Mobile connect failed:", error);
    throw error;
  } finally {
    settled = true;
    clearTimeout(uriTimer);
    cleanupAction();
    provider.off("display_uri", onDisplayUri);
  }

  if (!session) {
    console.error("[Vautra Wallet] provider.connect() resolved without a session");
    throw Error("Retry pairing with Varial.");
  }

  const { topic } = session;
  console.info("[Vautra Wallet] Session approved", {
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
    console.info("[Vautra Wallet] Disconnecting session");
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
    console.info("[Vautra Wallet] Sending request to Varial:", method);
    const pending = provider.request({ method, params }, chain);
    // Bring Varial to the foreground so the user immediately sees the signing prompt.
    openVarialApp(varialRedirectBase);
    return pending;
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
