import { Wallet, token, units, format } from "./wallet.js";
import { backup, vault } from "./storage.js";
import { prove } from "./proof.js";
const $ = (id) => document.getElementById(id);
const explorer = "https://stellar.expert/explorer/testnet/";
$("explorer").href = explorer + "contract/" + token;
let wallet,
  storage,
  balance,
  shown = false,
  out = false,
  busy = false,
  raw = backup();
function mode() {
  $("enter").disabled = false;
  $("enter").textContent = raw ? "Unlock wallet" : "Create test wallet";
  $("title").textContent = raw ? "Unlock your wallet" : "Create a test wallet";
  if (raw) {
    $("password").autocomplete = "current-password";
    $("intro").textContent =
      "Enter your password to open the encrypted wallet on this device.";
    $("restore").hidden = true;
  }
}
mode();
$("file").onchange = async () => {
  const f = $("file").files[0];
  if (!f || f.size > 100000)
    return message("Select a Vautra backup under 100 KB.", true);
  raw = await f.text();
  mode();
  $("title").textContent = "Restore your wallet";
};
function message(s, err = false) {
  $("status").className = err ? "error" : "";
  $("status").textContent = s;
}
function render() {
  if (!wallet) return;
  $("address").textContent = wallet.address;
  $("public").textContent = balance ? format(balance.public) + " USDC" : "—";
  $("balance").textContent =
    shown && balance ? format(balance.private) : "••••";
  $("reveal").textContent = shown ? "Hide" : "Show";
  $("ledger").textContent = !balance
    ? "Refresh to verify your balance"
    : balance.ledger
      ? "Verified against ledger " + balance.ledger
      : "Your first deposit registers your confidential keys.";
  $("activate").hidden = !balance || balance.trust;
  $("fund").hidden = !balance?.trust;
  $("source").textContent = balance?.trust
    ? "Exchange up to 10 free test XLM for 1 test USDC, or send test USDC to your address."
    : "Activate with free test XLM and open a USDC trustline.";
  $("deposit").setAttribute("aria-pressed", String(!out));
  $("withdraw").setAttribute("aria-pressed", String(out));
  $("send").textContent = out ? "Withdraw to wallet" : "Deposit & wrap";
  $("hint").textContent = out
    ? "Your withdrawal amount and wallet address will be public."
    : "The deposit is public. Your browser verifies the wrapped balance locally.";
  $("merge").hidden = !balance?.pending;
  $("send").hidden = !!balance?.pending;
  if (balance?.pending)
    $("hint").textContent =
      "A deposit has settled. Finish wrapping before continuing. You won’t be charged another deposit.";
  $("send").disabled =
    busy || !balance?.trust || !(out ? balance.private : balance.public);
  $("max").disabled = busy || !balance;
  $("activity").hidden = !wallet.data.receipts.length;
  $("receipts").replaceChildren(
    ...wallet.data.receipts.map(({ hash, label }) => {
      const a = document.createElement("a");
      a.href = explorer + "tx/" + encodeURIComponent(hash);
      a.target = "_blank";
      a.rel = "noopener";
      a.textContent = label;
      const span = document.createElement("span");
      span.textContent = hash.slice(0, 8) + "…" + hash.slice(-6) + " ↗";
      a.append(span);
      return a;
    }),
  );
}
async function refresh() {
  balance = undefined;
  render();
  balance = await wallet.sync();
  render();
}
async function run(action) {
  if (busy) return;
  busy = true;
  document.querySelectorAll("button,input").forEach((b) => (b.disabled = true));
  try {
    message("Checking Stellar testnet…");
    await action();
    await refresh();
    message(
      !balance.trust
        ? "Activate your wallet to get started."
        : !balance.public && !balance.private && !balance.pending
          ? "Wallet ready. Get test USDC to make your first deposit."
          : "Balances updated. Keep a current backup and sync at least weekly.",
    );
  } catch (e) {
    const code = e.response?.data?.extras?.result_codes?.operations?.[0];
    const reason =
      code === "op_too_few_offers" || code === "op_over_sendmax"
        ? "No exchange offer right now. Try again or send test USDC to this wallet."
        : code || String(e.message).split("\n")[0].slice(0, 160);
    if (wallet)
      try {
        await refresh();
      } catch {}
    message(reason + " Check activity before retrying.", true);
  } finally {
    busy = false;
    document
      .querySelectorAll("button,input")
      .forEach((b) => (b.disabled = false));
    render();
  }
}
$("open").onsubmit = (e) => {
  e.preventDefault();
  run(async () => {
    if (!raw && backup())
      throw Error("Wallet already exists. Reload this page.");
    storage = await vault(
      $("password").value,
      raw ? null : await Wallet.create(),
      raw,
    );
    const next = new Wallet(
      storage.data,
      storage.store,
      async (s, hash) => {
        if (hash) await storage.persist();
        render();
        message(s);
      },
      prove,
    );
    await storage.persist();
    wallet = next;
    $("password").value = "";
    $("gate").hidden = true;
    $("lock").hidden = $("desk").hidden = false;
    render();
  });
};
$("lock").onclick = () => location.reload();
$("activate").onclick = () => run(() => wallet.activate());
$("fund").onclick = () => run(() => wallet.fund());
$("refresh").onclick = () =>
  run(async () => {
    shown = true;
  });
$("merge").onclick = () => run(() => wallet.merge());
$("reveal").onclick = () => {
  shown = !shown;
  render();
};
$("copy").onclick = async () => {
  try {
    await navigator.clipboard.writeText(wallet.address);
    message("Wallet address copied.");
  } catch {
    message("Select the address above to copy it.");
  }
};
$("backup").onclick = () => {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([backup()], { type: "application/json" }),
  );
  link.download = "vautra-" + wallet.address.slice(0, 8) + ".json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  message(
    "Keep your encrypted backup safe. Restore it on a fresh browser with your password.",
  );
};
for (const id of ["deposit", "withdraw"])
  $(id).onclick = () => {
    out = id === "withdraw";
    $("amount").value = "";
    render();
  };
$("max").onclick = () => {
  $("amount").value = format(out ? balance.private : balance.public);
};
$("transfer").onsubmit = (e) => {
  e.preventDefault();
  run(async () => {
    const n = units($("amount").value.trim());
    if (!n) throw Error("Enter an amount above zero.");
    if (out) await wallet.withdraw(n);
    else await wallet.deposit(n);
    $("amount").value = "";
  });
};
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    shown = false;
    render();
  }
});
window.addEventListener("storage", (e) => {
  if (e.key === "vautra-testnet-v1:" + token) location.reload();
});
