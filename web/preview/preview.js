// Approved walkthrough only. No wallet access or network transactions.
const frame = document.querySelector("iframe");
const homeHTML =
  '<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><link rel="stylesheet" href="home.css"><title>Vautra · Wallet concept</title>\n<body><script src="home1.js"></script>\r\n\r\n\r\n\r\n\r\n<script src="home2.js"></script>';
const vaultHTML =
  '<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width, initial-scale=1"><link rel="stylesheet" href="vault.css"><title>Vautra · App concept</title>\n\n<header><a style="color:inherit;text-decoration:none" href="deposit-home.html#Home" class=logo>Vautra</a><nav><button class=active onclick="activityView(false)">Vault</button><button onclick="activityView(true)">Activity</button></nav><div class=flex><span class=net>Testnet</span><button class=pill id=wallet onclick="location.href=\'deposit-home.html#Home\'">Connect wallet</button></div></header>\n<main><h1>Your <i id=title>vault.</i></h1>\n<section id=home><article><div class=flex><small>Collateral</small><span class=lock><svg viewBox="0 0 24 24"><rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 018 0v3M12 14v3"/></svg>Confidential</span></div>\n<h2><output id=balance>—</output> <span>USDC</span></h2><p id=status>Connect your wallet to see your vault balance.</p>\n<div class=pair><div><div class=dim>Available to borrow</div><strong id=available>— USDC</strong></div><div><div class=dim>Outstanding loan</div><strong id=debt>— USDC</strong></div></div>\n<div class=track><div id=bar></div></div><div class="flex dim"><span id=ltv>Loan-to-value</span><span>50% maximum</span></div></article>\n<article><nav class=tabs></nav><div class=field><div class="flex dim"><label for=amount id=label>Deposit amount</label><button id=max onclick="fill()">Max</button></div><div class=flex><input type=text inputmode=decimal placeholder="0.00" id=amount><div class=token><span class=coin>＄</span> USDC</div></div><div class="flex dim"><span id=funds>Wallet balance</span><span id=limit>— USDC</span></div></div>\n<button class=cta id=action onclick="act()">Connect wallet</button><div class=hint id=hint>Deposit amounts are public on Stellar.</div></article></section>\n<article id=historyPanel hidden></article>\n<div class=info><b>What stays <i>hidden?</i></b><p>Collateral balances and transfers inside the vault are confidential. USDC deposit and withdrawal amounts remain public.</p></div>\n<footer><span>Stellar · USDC lending vault</span><button onclick="activityView(!home.hidden)" id=historyBtn>View activity</button></footer></main>\n\r\n\r\n\r\n\n<dialog id=sheet></dialog><script src="vault1.js"></script>';
window.design = 1;

window.pos = { wallet: 62000, coll: 0, debt: 0, logs: [] };
window.go = function (k, returning = false) {
  window.focusVault =
    returning ||
    !["Deposit", "Borrow", "Repay", "Withdraw"].includes(window.route);
  if (k === "wallet" && localStorage.getItem("vautraMockProvider")) k = "Home";
  window.route = k;
  frame.onload = null;
  frame.srcdoc = ["Deposit", "Borrow", "Repay", "Withdraw"].includes(k)
    ? vaultHTML
    : homeHTML;
};

if (location.hash === "#returning") {
  const seen = localStorage.getItem("flowSeen");
  localStorage.setItem("flowSeen", "yes");
  go(localStorage.getItem("vautraMockProvider") ? "Home" : seen ? "4" : "1");
} else go("1");
