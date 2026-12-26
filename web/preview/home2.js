import { draw } from "./home1.js";

const money = (x) => window.formatClean(x),
  unit = (x) => money(x) + " USDC";

const PRICE_CACHE_KEY = "vautra_prices_v1";
const DEFAULT_PRICES = {
  USDC: 1,
  XLM: 0.28,
  BTC: 95000,
  ETH: 3300,
  SOL: 190,
};

function readCachedPrices() {
  try {
    const raw = JSON.parse(sessionStorage.getItem(PRICE_CACHE_KEY) || "null");
    if (raw?.ts && Date.now() - raw.ts < 5 * 60 * 1000 && raw.prices)
      return raw.prices;
  } catch {}
  return null;
}

function formatPrice(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) return "—";
  if (value < 1) return "$" + value.toFixed(4).replace(/0+$/, "").replace(/\.$/, ".00");
  if (value >= 1000)
    return (
      "$" +
      value.toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })
    );
  return "$" + value.toFixed(2);
}

let priceFetchStarted = false;
function paintPrices(prices, guest, masked, walletBalance) {
  document.querySelectorAll(".asset .price").forEach((el) => {
    const sym = el.getAttribute("data-coin");
    const priceText = formatPrice(prices[sym] ?? DEFAULT_PRICES[sym]);
    if (sym === "USDC" && !guest) {
      el.innerHTML =
        priceText +
        "<small>" +
        (masked ? "••••" : unit(walletBalance)) +
        "</small>";
    } else {
      el.textContent = priceText;
    }
  });
}

function ensureLivePrices(cb) {
  const cached = readCachedPrices();
  if (cached) {
    cb(cached);
    return;
  }
  cb(DEFAULT_PRICES);
  if (priceFetchStarted) return;
  priceFetchStarted = true;
  fetch(
    "https://api.coingecko.com/api/v3/simple/price?ids=stellar,bitcoin,ethereum,solana&vs_currencies=usd",
  )
    .then((r) => (r.ok ? r.json() : null))
    .then((data) => {
      if (!data) return;
      const prices = {
        USDC: 1,
        XLM: data.stellar?.usd ?? DEFAULT_PRICES.XLM,
        BTC: data.bitcoin?.usd ?? DEFAULT_PRICES.BTC,
        ETH: data.ethereum?.usd ?? DEFAULT_PRICES.ETH,
        SOL: data.solana?.usd ?? DEFAULT_PRICES.SOL,
      };
      try {
        sessionStorage.setItem(
          PRICE_CACHE_KEY,
          JSON.stringify({ ts: Date.now(), prices }),
        );
      } catch {}
      cb(prices);
    })
    .catch(() => {})
    .finally(() => {
      priceFetchStarted = false;
    });
}

export function renderHome(opts = {}) {
  const s = window.pos || { wallet: 0n, coll: 0n, debt: 0n, logs: [] },
    guest = window.route.includes("guest"),
    go = window.go;
  let masked = false;

  function sync() {
    const q = (x) => document.querySelector(x),
      all = (x) => [...document.querySelectorAll(x)];
    const show = (x) => (guest ? "—" : masked ? "••••" : "$" + money(x));
    const cap = q(".cap span");
    if (cap) {
      cap.textContent = "Price";
      const summaryVal = q(".summary h1");
      if (summaryVal) summaryVal.textContent = show(s.wallet);
      const featVal = q(".feature div:nth-child(3)");
      if (featVal)
        featVal.innerHTML =
          show(s.coll) + "<small>Collateral</small>";
      all(".actions a").forEach((el, j) => {
        el.href = guest ? "#wallet" : "#" + ["Deposit", "Borrow", "Withdraw"][j];
      });
      ensureLivePrices((prices) =>
        paintPrices(prices, guest, masked, s.wallet),
      );
    }

    if (window.route === "Activity" && s.logs.length) {
      const panel = q("article");
      panel.className = "ledger";
      const info = {
        Deposit: ["Deposited", "↘"],
        Borrow: ["Borrowed", "↗"],
        Repay: ["Repaid", "↙"],
        Yield: ["Yield", "✦"],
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
        .map(({ k, v, t, hash }) => {
          const meta = info[k] || [k, "•"];
          const sign = ["Deposit", "Repay"].includes(k) ? "−" : "+";
          const txLink = hash
            ? '<a class="tx-link" target="_blank" rel="noopener noreferrer" href="https://stellar.expert/explorer/testnet/tx/' +
              encodeURIComponent(hash) +
              '">View tx ↗</a>'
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
            num(v) +
            "<em>Confirmed</em></span>" +
            "</div>"
          );
        })
        .join("");
    }
  }

  function redraw() {
    draw(opts);
    sync();
  }
  redraw();

  let connecting = false;
  document.body.onclick = (e) => {
    const copyBtn = e.target.closest("[data-copy-addr]");
    if (copyBtn) {
      e.preventDefault();
      return window.copyAddress(copyBtn);
    }
    if (e.target.closest("[data-toggle-balance]")) {
      masked = !masked;
      return redraw();
    }
    // Let direct external tx links open normally in a new tab.
    if (e.target.closest(".tx-link")) return;

    const link = e.target.closest("a,.asset");
    if (!link || link.disabled) return;
    e.preventDefault();
    if (link.getAttribute("aria-disabled") === "true" || connecting) return;

    if (link.matches(".choice")) {
      connecting = true;
      const status = document.querySelector(".box small");
      const notify = (message) => {
        if (status) status.textContent = message;
      };
      notify("Approve the connection in xBull.");
      link.setAttribute("aria-disabled", "true");
      window.connect(notify).catch((error) => {
        notify(error.message || "xBull did not connect. Try again.");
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
