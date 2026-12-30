import { draw, coinLogos } from "./home1.js";
import { blendPools, yieldReceipt } from "./blend-pools.js";
import { tokenAmount, watchWallet } from "./balances.js";

const money = (x) => window.formatClean(x),
  unit = (x) => money(x) + " USDC";

const PRICE_CACHE_KEY = "vautra_wallet_prices_v2";
const PRICE_TTL = 60_000;
let pendingPrices;
let walletTimer;
let repaintPrices;
window.addEventListener("storage", (event) => {
  if (event.key === PRICE_CACHE_KEY) repaintPrices?.();
});
const MASK_KEY = "vautra_balances_hidden";
let masked = false;
try {
  masked = localStorage.getItem(MASK_KEY) === "1";
} catch {}

function validPrices(prices) {
  return [prices?.USDC, prices?.XLM].every((p) => Number.isFinite(p) && p > 0);
}

function cachedPrices(ttl = PRICE_TTL) {
  try {
    const entry = JSON.parse(localStorage.getItem(PRICE_CACHE_KEY));
    if (validPrices(entry?.prices) && Date.now() - entry.ts < ttl)
      return entry.prices;
  } catch {}
  return null;
}

async function fetchPrices() {
  const response = await fetch(
    "https://api.coingecko.com/api/v3/simple/price?ids=usd-coin%2Cstellar&vs_currencies=usd",
    { signal: AbortSignal.timeout(12000) },
  );
  if (!response.ok) throw Error("Prices unavailable");
  const data = await response.json();
  const prices = { USDC: data["usd-coin"]?.usd, XLM: data.stellar?.usd };
  if (!validPrices(prices)) throw Error("Invalid prices");
  try {
    localStorage.setItem(PRICE_CACHE_KEY, JSON.stringify({ ts: Date.now(), prices }));
  } catch {}
  return prices;
}

// Keep the full Stellar amounts and quote precision until the final cent.
const tokenScale = 10_000_000n;
const quoteScale = 1_000_000_000_000n;
function holdingValue(amount, price) {
  return amount * BigInt(price.toFixed(12).replace(".", ""));
}

function dollars(value) {
  if (value === null) return "—";
  const scale = tokenScale * quoteScale;
  const cents = (value * 100n + scale / 2n) / scale;
  return "$" + (cents / 100n).toLocaleString("en-US") + "." +
    String(cents % 100n).padStart(2, "0");
}

function quantity(amount) {
  const neg = amount < 0n;
  const abs = neg ? -amount : amount;
  const whole = abs / tokenScale;
  const frac = String(abs % tokenScale).padStart(7, "0");
  const sign = neg ? "-" : "";
  if (whole === 0n) return sign + "0." + frac.slice(0, 4);
  return sign + whole.toLocaleString("en-US") + "." + frac.slice(0, 2);
}

function yieldAmount(n) {
  if (n == null) return "—";
  const [whole, fraction] = quantity(n).split(".");
  return whole + "." + (fraction || "").padEnd(2, "0");
}


function paintEarningsRows(card, results, masked) {
  const rows = results.map((result, index) => {
    const { id, symbol, name } = blendPools[index];
    const value = result.value;
    if (value && !value.shares) return "";
    const deposited = masked ? "••••" : yieldAmount(value?.deposited);
    const earned = masked ? "••••" : (value?.earned > 0n ? "+" : "") + yieldAmount(value?.earned);
    return `<button type="button" class="row asset" data-yield-pool="${id}">
      <div class="token">${coinLogos[symbol]}<div>${symbol}<small>${name}</small></div></div>
      <div class="price${deposited.length > 9 ? " precise" : ""}">${deposited}<small>${symbol}</small></div>
      <div class="price${earned.length > 8 ? " precise" : ""}"><b>${earned}</b><small>${symbol}</small></div>
    </button>`;
  }).join("");
  const container = card.querySelector(".positions");
  container.classList.remove("is-loading");
  container.innerHTML = rows ||
    '<div class="asset"><small>No active yield positions.</small></div>';
}

async function showEarnings(card, account, masked) {
  if (account.restoring) return;
  if (account.isDemo) {
    const results = blendPools.map((p) => {
      const entry = account.demoYield?.[p.id];
      if (!entry || !entry.deposited) {
        return { value: { deposited: 0n, total: 0n, earned: 0n, shares: 0n } };
      }
      const elapsed = BigInt(Math.max(1, Math.floor((Date.now() - (entry.at || Date.now())) / 1000)));
      const earned = (entry.deposited / 10_000n) + (entry.deposited * elapsed) / 500_000n;
      const e = earned > 0n ? earned : 100n;
      return {
        value: {
          deposited: entry.deposited,
          earned: e,
          total: entry.deposited + e,
          shares: entry.deposited + e,
        },
      };
    });
    account.yieldRows = results;
    paintEarningsRows(card, results, masked);
    return;
  }
  if (!window.gate) return;
  const cached = account.yieldRows;
  if (cached) paintEarningsRows(card, cached, masked);
  const results = await window.gate.readYieldPositions(account.address);
  if (!card.isConnected || window.pos !== account) return;
  account.yieldRows = results;
  paintEarningsRows(card, results, masked);
}

function showWallet(card, account, masked) {
  const total = document.querySelector(".summary h1");
  const rows = ["USDC", "XLM"].map((symbol) => ({
    symbol,
    element: card.querySelector('[data-coin="' + symbol + '"]'),
  }));
  card.insertAdjacentHTML("afterend", `<article class="earnings">
    <div class="row cap"><span>Yield</span><span>Deposited</span><span>Earned</span></div>
    <div class="positions is-loading"><div class="row asset"><span class="skel skel-lg"></span><span class="skel skel-sm"></span></div></div>
  </article>`);
  const earnings = card.nextElementSibling;
  if (masked) {
    if (!account.isDemo) {
      watchWallet(account);
      showEarnings(earnings, account, true);
    } else {
      showEarnings(earnings, account, true);
    }
    total.textContent = "••••";
    for (const { element } of rows) element.textContent = "••••";
    return;
  }

  let prices = account.isDemo ? { USDC: 1, XLM: 0.115 } : cachedPrices(5 * 60_000);
  let lastQuote = false;
  if (!prices) {
    prices = cachedPrices(86_400_000);
    lastQuote = !!prices;
  }
  function paint() {
    if (!card.isConnected || window.pos !== account) return;
    const feature = document.querySelector(".feature div:nth-child(3)");
    const waitingVault = account.restoring && !account.hasVault;
    feature.innerHTML = (account.unavailable || waitingVault ? "—" : "$" + tokenAmount(account.coll)) + "<small>Collateral</small>";
    document.querySelector(".feature small").textContent = account.unavailable
      ? "Balance unavailable" : waitingVault ? "Restoring session…" : account.coll ? "Borrow up to 50%" : "Deposit USDC to get started";
    let note = total.parentElement.querySelector(".restore-note");
    const known = account.hasWallet || account.isDemo;
    const message = !known ? (account.walletUnavailable ? "Balance unavailable. Retrying…" : "Syncing wallet…")
      : account.walletUnavailable || account.cachedWallet ? "Last verified balance · Updating…"
      : lastQuote ? "Last known value · Updating…" : "";
    if (message && !note) {
      note = document.createElement("div");
      note.className = "restore-note";
      note.setAttribute("role", "status");
      total.parentElement.prepend(note);
    }
    if (note) {
      if (message) note.textContent = message;
      else note.remove();
    }
    if (!known) {
      total.textContent = "—";
      for (const { element } of rows) element.textContent = "—";
      return;
    }
    const balances = { USDC: account.wallet, XLM: account.xlm };
    let sum = 0n;
    for (const { symbol, element } of rows) {
      const amount = balances[symbol];
      const value = prices ? holdingValue(amount, prices[symbol]) : amount === 0n ? 0n : null;
      sum = sum === null || value === null ? null : sum + value;
      const detail = document.createElement("small");
      detail.textContent = quantity(amount) + " " + symbol;
      element.replaceChildren(dollars(value), detail);
    }
    total.textContent = dollars(sum);
  }

  function refresh() {
    if (!card.isConnected) return;
    if (account.isDemo) {
      showEarnings(earnings, account, false);
      return;
    }
    showEarnings(earnings, account, false);
    walletTimer = setTimeout(refresh, PRICE_TTL);
    const latest = cachedPrices();
    if (latest) {
      prices = latest;
      lastQuote = false;
      paint();
    } else {
      pendingPrices ??= fetchPrices().finally(() => { pendingPrices = null; });
      pendingPrices.catch(() => null).then((rates) => {
        if (!card.isConnected) return;
        prices = rates || cachedPrices(5 * 60_000);
        lastQuote = !prices;
        if (lastQuote) prices = cachedPrices(86_400_000);
        if (!prices) lastQuote = false;
        if (!rates) {
          clearTimeout(walletTimer);
          walletTimer = setTimeout(refresh, 10_000);
        }
        paint();
      });
    }
  }

  if (!account.isDemo) {
    watchWallet(account, paint);
    repaintPrices = () => {
      const latest = cachedPrices();
      if (latest && card.isConnected) {
        prices = latest;
        lastQuote = false;
        paint();
      }
    };
  }
  paint();
  refresh();
}

export function renderHome(opts = {}) {
  const s = window.pos || { wallet: 0n, coll: 0n, debt: 0n, logs: [] },
    guest = window.route.includes("guest"),
    go = window.go;

  function sync() {
    clearTimeout(walletTimer);
    repaintPrices = null;
    const q = (x) => document.querySelector(x),
      all = (x) => [...document.querySelectorAll(x)];
    const show = (x) => (guest ? "—" : masked ? "••••" : "$" + tokenAmount(x));
    const card = q(".assets-card");
    if (card) {
      if (!guest) showWallet(card, s, masked);
      const featVal = q(".feature div:nth-child(3)");
      if (featVal)
        featVal.innerHTML =
          ((s.restoring && !s.hasSnapshot) || s.unavailable ? "—" : show(s.coll)) + "<small>Collateral</small>";
      all(".actions a").forEach((el, j) => {
        el.href = guest ? "#wallet" : "#" + ["Deposit", "Borrow", "Withdraw"][j];
      });
    }

    if (window.route === "Activity" && s.address) {
      const panel = q("article");
      if (s.logs.length) paintActivity(panel);
      if (s.restoring || s.isDemo) return;
      if (!s.logs.length) {
        panel.className = "ledger";
        panel.innerHTML =
          '<div class="entry"><span class="skel skel-circle"></span><span class="entry-main"><span class="skel skel-md"></span><span class="skel skel-sm" style="margin-top:8px"></span></span><span class="skel skel-sm"></span></div>';
      }
      window.gate.readActivity(s.address).then(entries => {
        if (!panel.isConnected || window.pos !== s) return;
        // Prefer settled amounts over the wallet preview, especially for Max.
        const hashes = new Set();
        s.logs = [...entries, ...s.logs].filter(({ hash }) => {
          if (!hash) return true;
          if (hashes.has(hash)) return false;
          hashes.add(hash);
          return true;
        })
          .sort((a, b) => b.t - a.t).slice(0, 100);
        window.saveLogs(s.address, s.logs);
        if (s.logs.length) paintActivity(panel);
        else {
          panel.className = "activity-empty";
          panel.textContent = "No activity yet.";
        }
      }).catch(() => {
        if (!s.logs.length) {
          panel.className = "activity-empty";
          panel.textContent = "Could not load activity. Try again.";
        }
      });
    }
  }

  function paintActivity(panel) {
      panel.className = "ledger";
      const info = {
        Deposit: ["Deposited", "↘"],
        Borrow: ["Borrowed", "↗"],
        Repay: ["Repaid", "↙"],
        Yield: ["Yield", "✦"],
        YieldDeposit: ["Yield deposit", "↘"],
        YieldWithdraw: ["Yield withdrawal", "↖"],
        Withdraw: ["Withdrew", "↖"],
      };
      const num = (v) => (masked ? "••••" : unit(v));
      const time = (t) =>
        new Date(t).toLocaleString("en-US", {
          month: "short",
          day: "numeric",
          hour: "numeric",
          minute: "2-digit",
        });
      panel.innerHTML = s.logs
        .map(({ k, v, t, hash, pool }) => {
          const meta = info[k] || [k, "•"];
          const market = blendPools.find(p => p.id === pool);
          const sign = ["Deposit", "Repay", "YieldDeposit"].includes(k) ? "−" : "+";
          const url = market ? yieldReceipt(hash) :
            "https://stellar.expert/explorer/testnet/tx/" + encodeURIComponent(hash);
          const txLink = s.isDemo
            ? '<span class="tx-link">Simulated</span>'
            : hash
              ? '<a class="tx-link" target="_blank" rel="noopener noreferrer" href="' +
                url +
                '">View tx</a>'
              : "";
          return (
            '<div class="entry">' +
            '<span class="glyph">' +
            meta[1] +
            "</span>" +
            '<span class="entry-main">' +
            meta[0] +
            "<time>" +
            time(t) +
            "</time>" +
            txLink +
            "</span>" +
            '<span class="sum">' +
            (masked ? "" : sign) +
            (market && !masked ? yieldAmount(v) + " " + market.symbol : num(v)) +
            "<em>Confirmed</em></span>" +
            "</div>"
          );
        })
        .join("");
  }

  function redraw() {
    if (window.route !== "Home" || window.pos?.restoring) watchWallet(window.pos);
    draw(opts);
    sync();
  }
  redraw();

  let connecting = false;
  document.body.onclick = (e) => {
    const yieldRow = e.target.closest("[data-yield-pool]");
    if (yieldRow) {
      e.preventDefault();
      window.selectedYieldPool = yieldRow.dataset.yieldPool;
      return window.go("Yield");
    }
    const copyBtn = e.target.closest("[data-copy-addr]");
    if (copyBtn) {
      e.preventDefault();
      return window.copyAddress(copyBtn);
    }
    if (e.target.closest("[data-toggle-balance]")) {
      masked = !masked;
      try {
        localStorage.setItem(MASK_KEY, masked ? "1" : "0");
      } catch {}
      return redraw();
    }
    // Let direct external tx links open normally in a new tab.
    if (e.target.closest(".tx-link, .earnings")) return;

    const link = e.target.closest("a,.asset");
    if (!link || link.disabled) return;
    e.preventDefault();
    if (link.getAttribute("aria-disabled") === "true" || connecting) return;

    if (link.matches(".demo-link")) {
      return window.startDemo?.();
    }
    if (link.matches(".choice")) {
      connecting = true;
      const walletId = link.dataset.walletId || "modal";
      const label = walletId === "varial" ? "Varial" : walletId === "xbull" ? "xBull" : "your wallet";
      const status = document.querySelector(".box small");
      const notify = (message) => {
        if (status) status.textContent = message;
      };
      notify("Approve the connection in " + label + ".");
      link.setAttribute("aria-disabled", "true");
      window.connect(notify, walletId).catch((error) => {
        notify(error.message || label + " did not connect. Try again.");
        connecting = false;
        link.removeAttribute("aria-disabled");
      });
      return;
    }
    if (link.matches("header .pill") && !guest) return window.accountBox();
    if (link.matches(".feature,.asset")) {
      return go(guest ? "wallet" : "Deposit");
    }
    if (link.matches(".actions a")) {
      return go(guest ? "wallet" : link.textContent.trim());
    }
    const href = link.getAttribute("href");
    if (href && href.startsWith("#")) go(href.slice(1));
  };
}
