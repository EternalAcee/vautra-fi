// One wallet snapshot for Home, the account dialog, Vault and Yield.
const retryDelay = 10_000;
let timer;
let revision = 0;
let repaint;

function schedule(account, delay) {
  clearTimeout(timer);
  timer = setTimeout(() => refresh(account), delay);
}

function notify(account) {
  document.querySelector("#fundsBox")?.dispatchEvent(new Event("balances"));
  repaint?.(account);
}

export function updateWallet(account, snapshot) {
  if (account !== window.pos) return;
  ++revision;
  const wallet = snapshot.public ?? snapshot.wallet ?? snapshot.value;
  const changed = account.walletUnavailable || account.wallet !== wallet ||
    account.xlm !== snapshot.xlm || account.hasTrustline !== snapshot.hasTrustline;
  account.wallet = wallet;
  account.xlm = snapshot.xlm;
  account.hasTrustline = snapshot.hasTrustline;
  account.need = snapshot.need;
  account.walletUnavailable = false;
  schedule(account, 60_000);
  if (changed) notify(account);
}

async function refresh(account) {
  if (!account || account !== window.pos || account.restoring) return;
  const request = ++revision;
  let snapshot;
  try {
    snapshot = await window.gate.readWalletBalances(account.address);
  } catch {
    if (account !== window.pos || request !== revision) return;
    account.walletUnavailable = true;
    schedule(account, retryDelay);
    notify(account);
    return;
  }
  if (request === revision) updateWallet(account, snapshot);
}

export function watchWallet(account, onChange) {
  repaint = onChange;
  if (!account || account.restoring) {
    clearTimeout(timer);
    ++revision;
  } else if (!account.walletUnavailable) {
    refresh(account);
  }
}

document.addEventListener("visibilitychange", () => {
  if (!document.hidden && !window.pos?.walletUnavailable) refresh(window.pos);
});
