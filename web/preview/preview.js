import { renderHome } from "./home2.js";
import { renderVault } from "./vault1.js";
import { motion } from "./motion.js";

const vaultHTML =
  '<header><a style="color:inherit;text-decoration:none" href="#Home" class=logo>Vautra</a><nav><button class=active>Vault</button><button>Activity</button></nav><div class=flex><span class=net>Testnet</span><button class=pill id=wallet>Connect wallet</button></div></header>\n<main><h1>Your <i id=title>vault.</i></h1>\n<section id=home><article><div class=flex><small>Collateral</small><span class=lock><svg viewBox="0 0 24 24"><rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 018 0v3M12 14v3"/></svg>Confidential</span></div>\n<h2><output id=balance>—</output> <span>USDC</span></h2><p id=status>Connect your wallet to see your vault balance.</p>\n<div class=pair><div><div class=dim>Available to borrow</div><strong id=available>— USDC</strong></div><div><div class=dim>Outstanding loan</div><strong id=debt>— USDC</strong></div></div>\n<div class=track><div id=bar></div></div><div class="flex dim"><span id=ltv>Loan-to-value</span><span>50% maximum</span></div></article>\n<article><nav class=tabs></nav><div class=field><div class="flex dim"><label for=amount id=label>Deposit amount</label><button id=max>Max</button></div><div class=flex><input type=text inputmode=decimal placeholder="0.00" id=amount><div class=token><span class=coin>＄</span> USDC</div></div><div class="flex dim"><span id=funds>Wallet balance</span><span id=limit>— USDC</span></div></div>\n<button class=cta id=action>Connect wallet</button><div class=hint id=hint>Deposit amounts are public on Stellar.</div></article></section>\n<article id=historyPanel hidden></article>\n<div class=info><b>What stays <i>hidden?</i></b><p>The token balance is confidential. The lending vault publicly records net deposits and debt.</p></div>\n<footer><span>Stellar · USDC lending vault</span><button id=historyBtn>View activity</button></footer></main>\n\r\n\r\n\r\n\n<dialog id=sheet></dialog>';
window.design = 1;

window.pos = null;
window.shortAddress = () =>
  pos.address.slice(0, 4) + "…" + pos.address.slice(-4);
window.go = function (route, returning = false) {
  const vault = ["Deposit", "Borrow", "Repay", "Withdraw"];
  if (!pos && vault.includes(route)) route = "wallet";
  if (!pos && ["Home", "Portfolio", "Activity"].includes(route))
    route += "-guest";
  if (pos && route === "wallet") route = "Home";
  window.focusVault = returning || !vault.includes(window.route);
  window.route = route;
  // Wallet browsers can reject about:srcdoc. Render in the HTTPS page itself.
  const inVault = vault.includes(route);
  document.getElementById("homeStyle").media = inVault ? "not all" : "all";
  document.getElementById("vaultStyle").media = inVault ? "all" : "not all";
  document.body.onclick = null;
  if (inVault) {
    document.body.className = "";
    document.body.innerHTML = vaultHTML;
    renderVault();
    window.scrollTo(0, 0);
  } else renderHome();
  motion();
};

window.connect = async function (status) {
  if (!window.gate)
    throw Error("Wallet support is still loading. Please retry.");
  const account = await gate.connect(status);
  pos = {
    address: account.address,
    need: account.need,
    wallet: account.public,
    xlm: account.xlm ?? 0n,
    coll: account.private,
    deposited: account.deposited,
    debt: account.debt,
    registered: account.registered,
    logs: [],
  };
  go("Home");
  window.fundsBox();
};

window.addEventListener("vautra-wallet-disconnected", () => {
  if (!window.pos) return;
  window.pos = null;
  go("wallet");
});

function formatXlm(n = 0n) {
  const whole = n / 10000000n;
  return whole.toLocaleString("en-US");
}

function formatUsd(n = 0n) {
  if (n === 0n) return "$0.00";
  return "$" + gate.format(n);
}

window.fundsBox = function () {
  if (!window.pos) return;
  document.querySelector("#fundsBox")?.remove();
  document.querySelector("#accountBox")?.remove();
  const d = document.createElement("dialog");
  d.id = "fundsBox";
  document.body.append(d);

  const explorerUrl =
    "https://stellar.expert/explorer/testnet/account/" +
    encodeURIComponent(pos.address);

  d.innerHTML =
    '<div class="funds-head">' +
    "<h3>Your Funds</h3>" +
    '<button type="button" class="close" aria-label="Close">×</button>' +
    "</div>" +
    '<a class="funds-addr" target="_blank" rel="noopener noreferrer" href="' +
    explorerUrl +
    '"></a>' +
    '<div class="funds-rows">' +
    '<div class="funds-row"><span>Available on Vautra</span><strong id="fb-vautra"></strong></div>' +
    '<div class="funds-row"><span>Test tokens in wallet</span><strong id="fb-usdc"></strong></div>' +
    '<div class="funds-row"><span>Test XLM for fees</span><strong id="fb-xlm"></strong></div>' +
    "</div>" +
    '<div class="funds-status" id="fb-status" hidden></div>' +
    '<button type="button" class="funds-cta" id="fb-fund">Get Testnet XLM &amp; USDC</button>' +
    '<div class="funds-sub">Keeps ~60% test XLM for fees &amp; swaps ~40% into Testnet USDC</div>' +
    '<button type="button" class="funds-exit" id="fb-disconnect">Disconnect</button>';

  d.querySelector(".funds-addr").textContent = pos.address;

  const paintBalances = () => {
    d.querySelector("#fb-vautra").textContent = formatUsd(pos.coll ?? 0n);
    d.querySelector("#fb-usdc").textContent = formatUsd(pos.wallet ?? 0n);
    d.querySelector("#fb-xlm").textContent = formatXlm(pos.xlm ?? 0n);
  };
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

  fundBtn.onclick = async () => {
    if (fundBtn.disabled) return;
    fundBtn.disabled = true;
    statusEl.hidden = false;
    statusEl.className = "funds-status";
    statusEl.textContent = "Preparing Testnet funding…";
    try {
      const updated = await gate.fundTestnet((msg) => {
        statusEl.textContent = msg;
      });
      pos.wallet = updated.public;
      pos.xlm = updated.xlm ?? pos.xlm;
      pos.coll = updated.private;
      pos.deposited = updated.deposited;
      pos.debt = updated.debt;
      pos.need = updated.need;
      pos.registered = updated.registered;
      paintBalances();
      statusEl.className = "funds-status ok";
      statusEl.textContent = "Testnet XLM & USDC funded.";
      // Refresh the Home page behind the popup without closing the popup
      const currentDialog = d;
      if (document.body.contains(currentDialog)) {
        const balanceEl = document.querySelector(".summary h1");
        if (balanceEl)
          balanceEl.textContent =
            "$" + gate.format(pos.wallet + pos.coll - pos.debt);
        const assetSmall = document.querySelector(".asset .price small");
        if (assetSmall) assetSmall.textContent = gate.format(pos.wallet) + " USDC";
      }
    } catch (err) {
      statusEl.className = "funds-status err";
      statusEl.textContent = err?.message || "Funding failed. Try again.";
    } finally {
      fundBtn.disabled = false;
    }
  };

  disconnectBtn.onclick = () => {
    try {
      gate.disconnect();
    } catch {}
    pos = null;
    d.close();
    d.remove();
    go("Home-guest");
  };

  d.showModal();
};

window.accountBox = function () {
  window.fundsBox();
};
if (location.hash === "#returning") {
  const seen = localStorage.getItem("flowSeen");
  localStorage.setItem("flowSeen", "yes");
  go(seen ? "4" : "1");
} else go("1");
