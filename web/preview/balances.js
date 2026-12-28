// All screens share the same account. Only the current read may publish a result.
const interval = 10_000;
const prefix = "vautra_snap:";
let timer, reading, repaint;
let lastRead = 0;
let channel;
try { channel = new BroadcastChannel("vautra-balance-refresh"); } catch {}

export function tokenAmount(amount) {
  const whole = (amount / 10_000_000n).toLocaleString("en-US");
  const fraction = String(amount % 10_000_000n).padStart(7, "0").replace(/0{1,5}$/, "");
  return whole + "." + fraction;
}

export function readSnapshot(address) {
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

export function saveSnapshot(s) {
  if (s !== window.pos || !s?.address || s.isDemo) return;
  try {
    if (s.walletFailures || s.vaultFailures || s.restoring || !s.hasWallet || !s.hasVault) {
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
}

function schedule(s) {
  clearTimeout(timer);
  timer = setTimeout(() => {
    if (s === window.pos && !document.hidden) refreshBalances(s);
  }, interval);
}

function publish(s, fields, rerender = false) {
  const changed = Object.keys(fields).some(k => fields[k] !== s[k]);
  Object.assign(s, fields);
  saveSnapshot(s);
  schedule(s);
  if (!changed) return;
  document.querySelector("#fundsBox")?.dispatchEvent(new Event("balances"));
  if (!rerender) repaint?.();
}

// A confirmed operation supersedes every earlier network request.
export function updateWallet(s, result) {
  if (s !== window.pos || result.address !== s.address) return;
  reading = null;
  lastRead = Date.now();
  publish(s, {
    wallet: result.public, xlm: result.xlm, hasTrustline: result.hasTrustline,
    need: result.need, coll: result.private, deposited: result.deposited,
    debt: result.debt, registered: result.registered,
    hasWallet: true, hasVault: true, walletFailures: 0, vaultFailures: 0,
    walletUnavailable: false, unavailable: false,
  });
  channel?.postMessage(s.address);
}

export async function refreshBalances(s, force = false) {
  if (!s || s !== window.pos || s.isDemo || !window.gate) return;
  if (!force && reading?.account === s) return reading.done;
  clearTimeout(timer);
  const job = {account: s};
  reading = job;
  job.done = read(s, job);
  return job.done;
}

async function read(s, job) {
  const initial = s.restoring;
  let snapshot;
  try {
    snapshot = await (initial
      ? window.gate.restoreSession(s.address, {interactive: false})
      : window.gate.readBalances(s.address));
  } catch {}
  if (reading !== job || window.pos !== s) return;
  reading = null;
  lastRead = Date.now();
  const walletOk = typeof snapshot?.public === "bigint" && typeof snapshot.xlm === "bigint";
  const vaultOk = typeof snapshot?.deposited === "bigint" && typeof snapshot.debt === "bigint";
  const walletFailures = walletOk ? 0 : (s.walletFailures || 0) + 1;
  const vaultFailures = vaultOk ? 0 : (s.vaultFailures || 0) + 1;
  // With no verified data, keep loading through the first transient failure.
  const restoring = initial && !s.hasSnapshot && !walletOk && walletFailures < 2;
  const fields = {
    restoring, walletFailures, vaultFailures,
    walletUnavailable: walletFailures >= 2 || (!walletOk && !s.hasWallet && !restoring),
    unavailable: vaultFailures >= 2 || (!vaultOk && !s.hasVault && !restoring),
  };
  if (walletOk) Object.assign(fields, {
    wallet: snapshot.public, xlm: snapshot.xlm, need: snapshot.need,
    hasTrustline: snapshot.hasTrustline, hasWallet: true,
  });
  if (vaultOk) {
    Object.assign(fields, {deposited: snapshot.deposited, debt: snapshot.debt, hasVault: true});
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
