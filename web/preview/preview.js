import { renderHome } from "./home2.js";
import { renderVault } from "./vault1.js";
import { renderYield } from "./yield.js";
import { updateWallet } from "./balances.js";
import { motion } from "./motion.js";

const backIcon =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const copyIcon =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="9" width="10" height="10" rx="2"/><path d="M6 15H5a2 2 0 01-2-2V5a2 2 0 012-2h8a2 2 0 012 2v1"/></svg>';

const vaultHTML =
  '<header class="subhead">' +
  '<a class="backbtn" href="#Home" aria-label="Back to Home">' + backIcon + "</a>" +
  '<div class="flex head-right">' +
  '<span class="net">Testnet</span>' +
  '<div class="wallet-group">' +
  '<button class="pill" id="wallet">Connect wallet</button>' +
  "</div>" +
  "</div>" +
  "</header>" +
  '<main class="vault-main">' +
  '<h1>Your <i id="title">vault.</i></h1>' +
  '<section id="home">' +
  '<article class="summary-card">' +
  '<h2><output id="balance">0.00</output> <span>USDC</span></h2>' +
  '<p id="status"></p>' +
  '<div class="pair" id="pair">' +
  '<div><strong id="available">0.00 USDC</strong><div class="dim">Available to borrow</div></div>' +
  '<div><strong id="debt">0.00 USDC</strong><div class="dim">Outstanding loan</div></div>' +
  "</div>" +
  "</article>" +
  '<article class="action-card">' +
  '<nav class="tabs"></nav>' +
  '<div class="field">' +
  '<div class="field-row dim"><label for="amount" id="label">Deposit amount</label><button id="max" type="button">Max</button></div>' +
  '<div class="field-row field-input"><input type="text" inputmode="decimal" placeholder="0.00" id="amount"><div class="token"><span class="coin-sm" aria-hidden="true">$</span><span>USDC</span></div></div>' +
  '<div class="field-row dim"><span id="funds">Wallet balance</span><span id="limit">0.00 USDC</span></div>' +
  "</div>" +
  '<div class="extra-row dim" id="extraRow" hidden><span id="extraLabel"></span><span id="credit"></span></div>' +
  '<button class="cta" id="action" type="button">Review deposit</button>' +
  '<div class="yield-link-wrap" id="yieldLinkWrap" hidden><a class="yield-link" href="#Yield">Go to Yield →</a></div>' +
  '<div class="hint" id="hint"></div>' +
  "</article>" +
  "</section>" +
  '<div class="info"><p>Your collateral balance in the vault is private. Deposit and withdrawals are public.</p></div>' +
  "</main>" +
  '<dialog id="sheet"></dialog>';

window.design = 1;
window.pos = null;
window.lastBorrowDone = false;
window.restoringSession = false;

const SESSION_KEY = "vautra_last_wallet";
const ONBOARDING_KEY = "vautra_onboarding_seen";
const LOGS_PREFIX = "vautra_logs:";
const VAULT_ROUTES = ["Deposit", "Borrow", "Repay", "Withdraw"];
const APP_ROUTES = ["Home", "Vault", "Yield", "Activity", ...VAULT_ROUTES, "wallet"];
const INTRO_ROUTES = ["1", "2", "3", "4"];

window.shortAddress = () =>
  window.pos?.address
    ? window.pos.address.slice(0, 4) + "…" + window.pos.address.slice(-4)
    : "Connect wallet";

window.formatClean = (n = 0n) => {
  const v = typeof n === "bigint" ? n : BigInt(n || 0);
  if (window.gate?.format) return window.gate.format(v);
  const scale = 10000000n;
  const neg = v < 0n;
  const abs = neg ? -v : v;
  const whole = abs / scale;
  const frac = String(abs % scale).padStart(7, "0");
  if (abs === 0n) return "0.00";
  if (whole === 0n) {
    const t = frac.slice(0, 4).replace(/0+$/, "");
    return (neg ? "-" : "") + "0." + (t || "00");
  }
  return (neg ? "-" : "") + whole.toLocaleString("en-US") + "." + frac.slice(0, 2);
};

window.copyAddress = async function (btn) {
  if (!window.pos?.address) return;
  try {
    await navigator.clipboard.writeText(window.pos.address);
    if (btn) {
      btn.classList.add("copied");
      btn.setAttribute("title", "Copied!");
      setTimeout(() => {
        btn.classList.remove("copied");
        btn.setAttribute("title", "Copy address");
      }, 1400);
    }
  } catch {}
};

function loadLogs(address) {
  if (!address) return [];
  try {
    const raw = JSON.parse(localStorage.getItem(LOGS_PREFIX + address) || "[]");
    return Array.isArray(raw)
      ? raw.map((item) => ({
          ...item,
          v: BigInt(item.v || 0),
          w: BigInt(item.w || 0),
          c: BigInt(item.c || 0),
          d: BigInt(item.d || 0),
        }))
      : [];
  } catch {
    return [];
  }
}

window.saveLogs = function (address, logs) {
  if (!address) return;
  try {
    localStorage.setItem(
      LOGS_PREFIX + address,
      JSON.stringify(
        (logs || []).slice(0, 100).map((item) => ({
          ...item,
          v: String(item.v ?? 0n),
          w: String(item.w ?? 0n),
          c: String(item.c ?? 0n),
          d: String(item.d ?? 0n),
        })),
      ),
    );
  } catch {}
};

function readSavedWallet() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.address) return parsed;
  } catch {}
  return null;
}

function saveWallet(address, provider = "xbull") {
  try {
    localStorage.setItem(SESSION_KEY, JSON.stringify({ provider, address }));
  } catch {}
}

function markOnboardingSeen() {
  try {
    localStorage.setItem(ONBOARDING_KEY, "1");
    localStorage.setItem("flowSeen", "yes");
  } catch {}
}

function hasSeenOnboarding() {
  try {
    return (
      localStorage.getItem(ONBOARDING_KEY) === "1" ||
      localStorage.getItem("flowSeen") === "yes"
    );
  } catch {
    return false;
  }
}

function normalizeRoute(raw) {
  let r = String(raw || "").replace(/^#/, "").split("?")[0];
  if (r === "returning") return hasSeenOnboarding() ? "Home-guest" : "1";
  if (r === "Vault") return "Deposit";
  if (r === "Portfolio") return "Home";
  if (r === "Home-guest" || r === "Activity-guest" || r === "Yield-guest")
    return r;
  if (INTRO_ROUTES.includes(r) || APP_ROUTES.includes(r)) return r;
  return "";
}

const SNAPSHOT_PREFIX = "vautra_snap:";
function readSnapshot(address) {
  if (!address) return null;
  try {
    const s = JSON.parse(sessionStorage.getItem(SNAPSHOT_PREFIX + address) || "null");
    if (!s) return null;
    return {
      wallet: BigInt(s.wallet || 0),
      xlm: BigInt(s.xlm || 0),
      hasTrustline: s.hasTrustline !== false,
      coll: BigInt(s.coll || 0),
      deposited: BigInt(s.deposited || 0),
      debt: BigInt(s.debt || 0),
      registered: !!s.registered,
    };
  } catch {
    return null;
  }
}
function saveSnapshot(account) {
  if (!account?.address || account.isDemo) return;
  try {
    sessionStorage.setItem(
      SNAPSHOT_PREFIX + account.address,
      JSON.stringify({
        wallet: String(account.wallet ?? 0n),
        xlm: String(account.xlm ?? 0n),
        hasTrustline: account.hasTrustline !== false,
        coll: String(account.coll ?? 0n),
        deposited: String(account.deposited ?? 0n),
        debt: String(account.debt ?? 0n),
        registered: !!account.registered,
      }),
    );
  } catch {}
}

function resolveInitialRoute() {
  const fromHash = normalizeRoute(location.hash);
  const savedWallet = readSavedWallet();
  if (savedWallet) {
    const snap = readSnapshot(savedWallet.address);
    window.pos = {
      address: savedWallet.address,
      need: null,
      wallet: snap?.wallet ?? 0n,
      xlm: snap?.xlm ?? 0n,
      hasTrustline: snap?.hasTrustline ?? true,
      coll: snap?.coll ?? 0n,
      deposited: snap?.deposited ?? 0n,
      debt: snap?.debt ?? 0n,
      registered: snap?.registered ?? false,
      logs: loadLogs(savedWallet.address),
      restoring: !snap,
    };
    window.restoringSession = !snap;
    if (fromHash && !INTRO_ROUTES.includes(fromHash) && fromHash !== "wallet")
      return fromHash.replace(/-guest$/, "");
    return "Home";
  }
  if (fromHash) {
    if (INTRO_ROUTES.includes(fromHash) && hasSeenOnboarding())
      return "Home-guest";
    return fromHash;
  }
  if (hasSeenOnboarding()) return "Home-guest";
  return "1";
}

function setHash(route, replace = false) {
  const target = "#" + route;
  if (location.hash === target) return;
  try {
    if (replace) history.replaceState({ route }, "", target);
    else history.pushState({ route }, "", target);
  } catch {
    location.hash = target;
  }
}

let returnToYield = false;
window.go = function (route, returning = false, opts = {}) {
  const { fromHistory = false, replace = false } = opts;
  let next = normalizeRoute(route) || "Home";

  if (next === "Vault") next = "Deposit";
  const isGuest = !window.pos;
  if (isGuest && VAULT_ROUTES.includes(next)) next = "wallet";
  if (isGuest && ["Home", "Yield", "Activity"].includes(next))
    next += "-guest";
  if (!isGuest && next.endsWith("-guest")) next = next.replace(/-guest$/, "");
  if (!isGuest && next === "wallet") next = "Home";

  // Leaving onboarding marks it seen so future visits skip directly to the app.
  if (
    INTRO_ROUTES.includes(window.route) &&
    !INTRO_ROUTES.includes(next)
  ) {
    markOnboardingSeen();
  }
  if (next === "Home" || next === "Home-guest" || next === "wallet") {
    if (hasSeenOnboarding() || window.route === "4") markOnboardingSeen();
  }

  const prevRoute = window.route;
  returnToYield = next === "wallet" && prevRoute === "Yield-guest";
  const wasIntro = INTRO_ROUTES.includes(prevRoute);
  const nextIntro = INTRO_ROUTES.includes(next);
  window.focusVault = returning || !VAULT_ROUTES.includes(prevRoute);
  window.route = next;

  if (!fromHistory) setHash(next, replace);

  const inVault = VAULT_ROUTES.includes(next);
  const inYield = next === "Yield" || next === "Yield-guest";
  document.getElementById("homeStyle").media = inVault || inYield ? "not all" : "all";
  document.getElementById("vaultStyle").media = inVault || inYield ? "all" : "not all";

  if (inYield) {
    document.body.onclick = null;
    document.body.className = "yieldView";
    document.body.innerHTML = vaultHTML;
    window.scrollTo(0, 0);
    renderYield();
  } else if (inVault) {
    document.body.onclick = null;
    document.body.className = "";
    const keepDom =
      VAULT_ROUTES.includes(prevRoute) &&
      document.querySelector("#sheet") &&
      document.querySelector("#home");
    if (!keepDom) {
      document.body.innerHTML = vaultHTML;
      window.scrollTo(0, 0);
    } else {
      // Clear stale extra tabs before re-rendering cleanly without page flicker
      document.querySelector(".tabs").innerHTML = "";
    }
    renderVault();
  } else {
    renderHome({ inPlaceIntro: wasIntro && nextIntro });
  }
  motion();
};

window.addEventListener("popstate", () => {
  const target = normalizeRoute(location.hash);
  if (target && target !== window.route) {
    window.go(target, false, { fromHistory: true });
  }
});

window.addEventListener("hashchange", () => {
  const target = normalizeRoute(location.hash);
  if (target && target !== window.route) {
    window.go(target, false, { fromHistory: true });
  }
});

function needsFunding(p) {
  if (!p || p.restoring || p.walletUnavailable) return false;
  return !p.hasTrustline || (p.wallet ?? 0n) === 0n || (p.xlm ?? 0n) === 0n;
}

window.startDemo = function () {
  markOnboardingSeen();
  window.restoringSession = false;
  window.pos = {
    address: "GDEMOVAUTRAFIINTERACTIVEDEMOWALLET000000000000000000DEMO",
    need: null,
    wallet: 1000_0000000n,
    xlm: 500_0000000n,
    hasTrustline: true,
    coll: 250_0000000n,
    deposited: 250_0000000n,
    debt: 100_0000000n,
    registered: true,
    isDemo: true,
    restoring: false,
    logs: [
      {
        k: "Deposit",
        v: 250_0000000n,
        t: Date.now() - 3600_000,
        w: 1000_0000000n,
        c: 250_0000000n,
        d: 0n,
        hash: "7501c7ad8e4ed570245f807858c2e7a649d72f033d5cf6e5a11878e70b47bc0d",
      },
      {
        k: "Borrow",
        v: 100_0000000n,
        t: Date.now() - 1800_000,
        w: 1100_0000000n,
        c: 250_0000000n,
        d: 100_0000000n,
        hash: "28966f14a246a0f2a52fb3b9093b5468653698c3b5b22527b47c652c0d04d6e2",
      },
    ],
  };
  window.go("Home", false, { replace: true });
};

window.connect = async function (status) {
  if (!window.gate)
    throw Error("Wallet support is still loading. Please retry.");
  const account = await window.gate.connect(status);
  saveWallet(account.address, "xbull");
  markOnboardingSeen();
  window.restoringSession = false;
  window.pos = {
    address: account.address,
    need: account.need,
    wallet: account.public,
    xlm: account.xlm ?? 0n,
    hasTrustline: account.hasTrustline ?? true,
    coll: account.private,
    deposited: account.deposited,
    debt: account.debt,
    registered: account.registered,
    logs: loadLogs(account.address),
    restoring: false,
  };
  saveSnapshot(window.pos);
  window.go(returnToYield ? "Yield" : "Home", false, { replace: true });
  // Only pop up the funding dialog automatically if the wallet lacks test XLM or USDC.
  if (needsFunding(window.pos)) {
    window.fundsBox({ showFunding: true });
  }
};

window.addEventListener("vautra-wallet-disconnected", () => {
  if (!window.pos) return;
  window.pos = null;
  window.restoringSession = false;
  window.go("wallet");
});

function formatXlm(n = 0n) {
  return window.formatClean(n);
}

function formatUsd(n = 0n) {
  return "$" + window.formatClean(n);
}

window.fundsBox = function (opts = {}) {
  if (!window.pos) return;
  document.querySelector("#fundsBox")?.remove();
  document.querySelector("#accountBox")?.remove();
  const d = document.createElement("dialog");
  d.id = "fundsBox";
  document.body.append(d);

  const showFunding =
    opts.showFunding !== undefined ? opts.showFunding : needsFunding(window.pos);

  d.innerHTML =
    '<div class="funds-head">' +
    "<h3>Connected</h3>" +
    '<button type="button" class="close" aria-label="Close">×</button>' +
    "</div>" +
    '<div class="funds-rows">' +
    '<div class="funds-row"><span>Available on Vautra</span><strong id="fb-vautra"></strong></div>' +
    '<div class="funds-row"><span>Test tokens in wallet</span><strong id="fb-usdc"></strong></div>' +
    '<div class="funds-row"><span>Test XLM for fees</span><strong id="fb-xlm"></strong></div>' +
    "</div>" +
    (showFunding
      ? '<div class="funds-status" id="fb-status" hidden></div>' +
        '<button type="button" class="funds-cta" id="fb-fund">Get Testnet XLM &amp; USDC</button>'
      : "") +
    '<button type="button" class="funds-exit" id="fb-disconnect">Disconnect</button>';

  let funding = false;
  const paintBalances = () => {
    const s = window.pos;
    const missing = s.restoring || s.walletUnavailable;
    d.querySelector("#fb-vautra").textContent = s.restoring ? "—" : formatUsd(s.coll);
    d.querySelector("#fb-usdc").textContent = missing ? "—" : formatUsd(s.wallet);
    d.querySelector("#fb-xlm").textContent = missing ? "—" : formatXlm(s.xlm);
    const fund = d.querySelector("#fb-fund");
    if (fund) fund.disabled = missing || funding;
  };
  d.addEventListener("balances", paintBalances);
  paintBalances();

  const statusEl = d.querySelector("#fb-status");
  const fundBtn = d.querySelector("#fb-fund");
  const disconnectBtn = d.querySelector("#fb-disconnect");
  const closeBtn = d.querySelector(".close");

  closeBtn.onclick = () => {
    d.close();
    d.remove();
  };
  d.onclick = (e) => {
    if (e.target === d) {
      d.close();
      d.remove();
    }
  };

  if (fundBtn) {
    fundBtn.onclick = async () => {
      if (fundBtn.disabled) return;
      const account = window.pos;
      funding = true;
      fundBtn.disabled = true;
      statusEl.hidden = false;
      statusEl.className = "funds-status";
      statusEl.textContent = "Preparing Testnet funding…";
      try {
        const updated = await window.gate.fundTestnet((msg) => {
          statusEl.textContent = msg;
        });
        if (account !== window.pos) return;
        window.pos.coll = updated.private;
        window.pos.deposited = updated.deposited;
        window.pos.debt = updated.debt;
        updateWallet(account, updated);
        window.pos.registered = updated.registered;
        paintBalances();
        statusEl.className = "funds-status ok";
        statusEl.textContent = "Testnet XLM & USDC funded.";
      } catch (err) {
        statusEl.className = "funds-status err";
        statusEl.textContent = err?.message || "Funding failed. Try again.";
      } finally {
        funding = false;
        if (account === window.pos) paintBalances();
      }
    };
  }

  disconnectBtn.onclick = () => {
    try {
      window.gate?.disconnect();
    } catch {}
    try {
      localStorage.removeItem(SESSION_KEY);
    } catch {}
    window.pos = null;
    window.lastBorrowDone = false;
    window.restoringSession = false;
    d.close();
    d.remove();
    window.go("Home-guest", false, { replace: true });
  };

  d.showModal();
};

window.accountBox = function () {
  window.fundsBox();
};

// Soft auto-restore when /runtime/app.js finishes loading.
function tryRestoreSavedSession() {
  const account = window.pos;
  if (!account || account.isDemo) return;
  function redraw() {
    if (window.route === "Yield") renderYield();
    else if (VAULT_ROUTES.includes(window.route)) renderVault();
    else renderHome({ inPlaceIntro: false });
  }
  let attempts = 0;
  const run = async () => {
    if (window.pos !== account) return;
    if (!window.gate?.restoreSession && ++attempts < 40) return setTimeout(run, 100);
    let snap;
    try {
      snap = await window.gate?.restoreSession(account.address, { interactive: false });
    } catch {}
    if (window.pos !== account) return;
    if (!snap) {
      setTimeout(run, 10_000);
      if (account.restoring && !account.unavailable) {
        account.unavailable = true;
        redraw();
      }
      return;
    }
    const hadSnapshot = !account.restoring;
    const changed =
      account.wallet !== snap.public ||
      account.xlm !== snap.xlm ||
      account.coll !== snap.private ||
      account.deposited !== snap.deposited ||
      account.debt !== snap.debt;
    Object.assign(account, {
      wallet: snap.public, xlm: snap.xlm, hasTrustline: snap.hasTrustline,
      coll: snap.private, deposited: snap.deposited, debt: snap.debt,
      need: snap.need, registered: snap.registered, restoring: false, unavailable: false,
    });
    saveSnapshot(account);
    window.restoringSession = false;
    document.querySelector("#fundsBox")?.dispatchEvent(new Event("balances"));
    if (!hadSnapshot || changed) redraw();
  };
  run();
}

const initialRoute = resolveInitialRoute();
window.go(initialRoute, false, { replace: true });
if (readSavedWallet()) tryRestoreSavedSession();
