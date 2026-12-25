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
    coll: account.private,
    deposited: account.deposited,
    debt: account.debt,
    registered: account.registered,
    logs: [],
  };
  go("Home");
};

window.addEventListener("vautra-wallet-disconnected", () => {
  if (!window.pos) return;
  window.pos = null;
  go("wallet");
});

window.accountBox = function (confirm = false) {
  document.querySelector("#accountBox")?.remove();
  const d = document.createElement("dialog");
  d.id = "accountBox";
  document.body.append(d);
  d.innerHTML =
    '<button class="close" aria-label="Close">×</button>' +
    (confirm
      ? '<h3>Do you want to disconnect?</h3><p></p><button class="go">Disconnect</button><button class="cancel">Cancel</button>'
      : '<h3>Wallet options</h3><p></p><button data-provider="Varial" disabled>Varial　✓</button><button class="exit">Disconnect</button>');
  d.querySelector("p").textContent =
    (confirm ? "Varial · " : "") + shortAddress();
  d.querySelector(".close").onclick = () => d.close();
  if (confirm) {
    d.querySelector(".cancel").onclick = () => accountBox();
    d.querySelector(".go").onclick = () => {
      gate.disconnect();
      pos = null;
      d.close();
      go("Home-guest");
    };
  } else d.querySelector(".exit").onclick = () => accountBox(true);
  d.showModal();
};
if (location.hash === "#returning") {
  const seen = localStorage.getItem("flowSeen");
  localStorage.setItem("flowSeen", "yes");
  go(seen ? "4" : "1");
} else go("1");
