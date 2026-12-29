// All screens share the same account. Only the current read may publish a result.
const interval = 10_000;
const prefix = "vautra_snap:";
const walletPrefix = "vautra_wallet_testnet:";
let timer, reading, repaint;
let lastRead = 0;
let channel;
try { channel = new BroadcastChannel("vautra-balance-refresh"); } catch {}

export function tokenAmount(amount) {
  const whole = (amount / 10_000_000n).toLocaleString("en-US");
  const fraction = String(amount % 10_000_000n).padStart(7, "0").replace(/0{1,5}$/, "");
  return whole + "." + fraction;
}

function sessionSnapshot(address) {
  try {
    const s = JSON.parse(sessionStorage.getItem(prefix + address));
    if (!s || Date.now() - s.at > 60_000 || !Number.isFinite(s.at)) return null;
    for (const k of ["wallet", "xlm", "coll", "deposited", "debt"]) {
      if (!/^\d+$/.test(s[k])) return null;
      s[k] = BigInt(s[k]);
    }
    return s;
  } catch { return null; }
}

// Only public token amounts persist across openings. Collateral, debt and
// confidential state remain session-only. All cached data is display-only.
export function readSnapshot(address) {
  const snapshot = sessionSnapshot(address);
  try {
    const w = JSON.parse(localStorage.getItem(walletPrefix + address));
    if (w && w.address === address && Number.isFinite(w.at) &&
        w.at <= Date.now() && Date.now() - w.at < 86400000 &&
        (!snapshot || w.at > snapshot.at) &&
        typeof w.hasTrustline === "boolean" &&
        /^\d{1,19}$/.test(w.wallet) && /^\d{1,19}$/.test(w.xlm)) {
      return { ...snapshot, at: w.at, wallet: BigInt(w.wallet), xlm: BigInt(w.xlm),
        hasTrustline: w.hasTrustline };
    }
  } catch {}
  return snapshot;
}

function saveWalletAmounts(s) {
  if (!s.hasWallet || s.walletFailures || s.isDemo || s !== window.pos) return;
  try {
    localStorage.setItem(walletPrefix + s.address, JSON.stringify({
      address: s.address, at: Date.now(), wallet: String(s.wallet),
      xlm: String(s.xlm), hasTrustline: s.hasTrustline,
    }));
  } catch {}
}

export function saveSnapshot(s) {
  if (s !== window.pos || !s?.address || s.isDemo) return;
  saveWalletAmounts(s);
  try {
    if (s.walletFailures || s.vaultFailures || s.restoring || !s.hasWallet || !s.hasVault) {
      return;
    }
    if (!s.legacy) {
      sessionStorage.removeItem(prefix + s.address);
      return;
    }
    const {wallet, xlm, hasTrustline, coll, deposited, debt, registered} = s;
    sessionStorage.setItem(prefix + s.address, JSON.stringify(
      {at: Date.now(), wallet, xlm, hasTrustline, coll, deposited, debt, registered},
      (_, v) => typeof v === "bigint" ? String(v) : v,
    ));
  } catch {}
}

export function stopBalances(account) {
  clearTimeout(timer);
  reading = repaint = null;
  lastRead = 0;
  try { sessionStorage.removeItem(prefix + account.address); } catch {}
  try { localStorage.removeItem(walletPrefix + account.address); } catch {}
}

function schedule(s) {
  clearTimeout(timer);
  // Retry one transient miss promptly. Avoid flooding either endpoint on outage.
  let delay = Math.max(250, 1800 - (Date.now() - lastRead));
  if (s.walletFailures || s.vaultFailures) delay = interval;
  if (s.walletFailures === 1 || s.vaultFailures === 1) delay = 300;
  timer = setTimeout(() => {
    if (s === window.pos && !document.hidden) refreshBalances(s);
  }, delay);
}

function publish(s, fields, rerender = false) {
  const changed = Object.keys(fields).some(k => fields[k] !== s[k]);
  Object.assign(s, fields);
  saveSnapshot(s);
  schedule(s);
  if (!changed) return;
  document.querySelector("#fundsBox")?.dispatchEvent(new Event("balances"));
  if (!rerender || window.route === "Yield") repaint?.();
}

// A confirmed operation supersedes every earlier network request.
export function updateWallet(s, result) {
  if (s !== window.pos || result.address !== s.address) return;
  reading = null;
  lastRead = Date.now();
  publish(s, {
    wallet: result.public, xlm: result.xlm, hasTrustline: result.hasTrustline,
    legacy:result.legacy, needsProofAccess:result.needsProofAccess,
    need: result.need, coll: result.private, deposited: result.deposited,
    debt: result.debt, registered: result.registered,
    hasWallet: true, hasVault: true, walletFailures: 0, vaultFailures: 0, cachedWallet: false,
    walletUnavailable: false, unavailable: false,
  });
  channel?.postMessage(s.address);
}

export async function refreshBalances(s, force = false) {
  if (!s || s !== window.pos || s.isDemo || !window.gate) return;
  if (!force && reading?.account === s) return reading.done;
  clearTimeout(timer);
  const job = {account: s, started: Date.now()};
  reading = job;
  job.done = read(s, job);
  return job.done;
}

async function read(s, job) {
  const initial = s.restoring;
  // Paint as soon as wallet data arrives, even if the vault is still loading.
  const onWallet = ({value, xlm, hasTrustline, need}) => {
    if (window.route !== "Home" || reading !== job || s !== window.pos ||
        typeof value !== "bigint" || typeof xlm !== "bigint") return;
    if (!initial && !s.walletUnavailable && s.wallet === value && s.xlm === xlm) return;
    Object.assign(s, { wallet: value, xlm, hasTrustline, need, hasWallet: true,
      walletFailures: 0, walletUnavailable: false, cachedWallet: false });
    saveWalletAmounts(s);
    document.querySelector("#fundsBox")?.dispatchEvent(new Event("balances"));
    repaint?.();
  };
  let snapshot;
  try {
    snapshot = await (initial
      ? window.gate.restoreSession(s.address, {interactive: false, onWallet})
      : window.gate.readBalances(s.address, onWallet));
  } catch {}
  if (reading !== job || window.pos !== s) return;
  reading = null;
  lastRead = job.started;
  const walletOk = typeof snapshot?.public === "bigint" && typeof snapshot.xlm === "bigint";
  const vaultOk = typeof snapshot?.deposited === "bigint" && typeof snapshot.debt === "bigint";
  const walletFailures = walletOk ? 0 : (s.walletFailures || 0) + 1;
  const vaultFailures = vaultOk ? 0 : (s.vaultFailures || 0) + 1;
  // With no verified data, keep loading through the first transient failure.
  const restoring = initial && !s.hasWallet && !walletOk && walletFailures < 2;
  const fields = {
    restoring, walletFailures, vaultFailures,
    walletUnavailable: walletFailures >= 2 || (!walletOk && !s.hasWallet && !restoring),
    unavailable: vaultFailures >= 2 || (!vaultOk && !s.hasVault && !restoring),
  };
  if (walletOk) Object.assign(fields, {
    wallet: snapshot.public, xlm: snapshot.xlm, need: snapshot.need,
    hasTrustline: snapshot.hasTrustline, hasWallet: true, cachedWallet: false,
  });
  if (vaultOk) {
    Object.assign(fields, {legacy:snapshot.legacy, needsProofAccess:snapshot.needsProofAccess, deposited: snapshot.deposited, debt: snapshot.debt, hasVault: true});
    // Preserve the wallet's recovered token balance on ordinary public polls.
    if (initial || !s.hasVault || s.deposited !== snapshot.deposited) {
      fields.coll = snapshot.private;
      fields.registered = snapshot.registered;
    }
  }
  window.restoringSession = restoring && !s.hasSnapshot;
  const restored = initial && !restoring;
  publish(s, fields, restored);
  if (restored) window.dispatchEvent(new Event("vautra-restored"));
}

export function watchWallet(account, onChange) {
  repaint = onChange;
  if (!account || account.isDemo || account.restoring) return;
  if (Date.now() - lastRead > 2000 && !account.walletFailures && !account.vaultFailures)
    refreshBalances(account);
}

export function refreshAfterYield(account) {
  if (account !== window.pos) return;
  try { sessionStorage.removeItem(prefix + account.address); } catch {}
  try { localStorage.removeItem(walletPrefix + account.address); } catch {}
  channel?.postMessage(account.address);
  return refreshBalances(account, true);
}

function resume() {
  if (!document.hidden && (!window.pos?.restoring || window.pos.walletFailures))
    refreshBalances(window.pos);
}
document.addEventListener("visibilitychange", resume);
window.addEventListener("online", resume);
if (channel) channel.onmessage = ({data}) => {
  if (window.pos?.address === data) {
    try { sessionStorage.removeItem(prefix + data); } catch {}
    refreshBalances(window.pos, true);
  }
};
