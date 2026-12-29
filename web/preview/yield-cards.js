import { blendPools } from "./blend-pools.js";

const poolDataCache = new Map();
const compact = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumSignificantDigits: 3,
});
function rate(value) {
  const percent = value * 100;
  if (percent > 0 && percent < 0.00001) return "<0.00001%";
  return (
    (percent > 0 && percent < 0.01
      ? Number(percent.toPrecision(3)).toString()
      : percent.toFixed(2)) + "%"
  );
}

export function mountPools(onChange) {
  // Wallet restoration can redraw the same view after the user taps a card.
  const requested = window.selectedYieldPool;
  window.selectedYieldPool = null;
  const previous = document.querySelector(".yieldView .pick");
  const pressed = previous?.querySelector('.market[aria-pressed="true"]');
  let selected =
    blendPools.find((p) => p.id === requested) ||
    blendPools.find((p) => p.id === pressed?.dataset.pool);
  previous?.remove();
  const root = document.createElement("div");
  root.className = "pick";
  root.setAttribute("role", "group");
  root.setAttribute("aria-label", "Blend pools");
  root.innerHTML = `
    <div class="choices"></div>
    <div class="pager"></div>
    <div class="yielding" aria-live="polite">Select a pool to get started.</div>`;
  document.querySelector("#home").before(root);
  const strip = root.querySelector(".choices");
  const dots = root.querySelector(".pager");
  const label = root.querySelector(".yielding");

  function mark(index) {
    Array.from(dots.children).forEach((dot, i) =>
      dot.setAttribute("aria-current", i === index),
    );
  }
  function show(index, smooth = true) {
    if (strip.scrollWidth <= strip.clientWidth) return;
    strip.scrollTo({
      left: strip.children[index].offsetLeft - strip.children[0].offsetLeft,
      behavior:
        smooth && !matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "smooth"
          : "instant",
    });
    mark(index);
  }
  // Swiping previews a card. Only an explicit tap changes the transaction target.
  strip.onscroll = () => {
    const step = strip.children[1].offsetLeft - strip.children[0].offsetLeft;
    if (step > 0) mark(Math.round(strip.scrollLeft / step));
  };
  function highlight() {
    Array.from(strip.children).forEach((card, i) =>
      card.setAttribute("aria-pressed", blendPools[i] === selected),
    );
    if (!selected) return;
    const name = document.createElement("b");
    name.textContent = selected.symbol + " " + selected.name;
    label.replaceChildren("Yielding in: ", name);
  }
  blendPools.forEach((pool, i) => {
    const name = pool.symbol + " " + pool.name;
    const card = document.createElement("button");
    card.type = "button";
    card.className = "market";
    card.dataset.pool = pool.id;
    card.title = name + " · " + pool.id;
    const coin =
      pool.symbol === "XLM"
        ? '<span class="coin-sm xlm" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 14.5L19 7.5M5 18L19 11" stroke="#fff" stroke-width="2" stroke-linecap="round"/></svg></span>'
        : '<span class="coin-sm" aria-hidden="true">$</span>';
    card.innerHTML = `
      <span class="pooltop">${coin}
        <span class="poolname">${name}<span class="source">${pool.symbol === "XLM" ? "Wallet XLM" : "Borrowed USDC"}</span></span>
        <span class="pickstate" aria-hidden="true">
          <svg viewBox="0 0 16 16" stroke-linecap="round" stroke-linejoin="round"><path d="M2.6 8.3l3.4 3.5 7.4-7.6"/></svg>
        </span>
      </span>
      <span class="poolstats">
        <span class="poolval"><span class="poolnum">…</span>Supply APY</span>
        <span class="poolval"><span class="poolnum"><span class="supply">…</span> <span class="currency">${pool.symbol}</span></span>Total supplied</span>
      </span>`;
    card.onclick = () => {
      show(i);
      if (selected === pool) return;
      selected = pool;
      highlight();
      onChange();
    };
    strip.append(card);
    const dot = document.createElement("button");
    dot.type = "button";
    dot.setAttribute("aria-label", "Show " + name);
    dot.onclick = () => show(i);
    dots.append(dot);
  });
  highlight();
  mark(selected ? blendPools.indexOf(selected) : 0);
  // The vault stylesheet can finish loading after the page is restored.
  // Reveal the selected card when the carousel gets its mobile width.
  const layout = new ResizeObserver(() => {
    if (!root.isConnected) layout.disconnect();
    else if (selected) show(blendPools.indexOf(selected), false);
  });
  layout.observe(strip);

  async function refreshCards() {
    if (!root.isConnected) return;
    await Promise.all(
      blendPools.map(async (pool, index) => {
        const card = strip.children[index];
        const apy = card.querySelector(".poolnum");
        const supplied = card.querySelector(".supply");
        const applyData = (data) => {
          apy.textContent = rate(data.apy);
          supplied.textContent = compact.format(data.supplied);
          supplied.title =
            data.supplied.toLocaleString("en-US", {
              maximumFractionDigits: 7,
            }) +
            " " +
            pool.symbol;
          card.classList.remove("is-loading");
        };
        const cached = poolDataCache.get(pool.id);
        if (cached) applyData(cached);
        else card.classList.add("is-loading");
        try {
          const data = await window.gate.readYieldPool(pool.id);
          poolDataCache.set(pool.id, data);
          if (root.isConnected) applyData(data);
        } catch {
          card.classList.remove("is-loading");
          if (!cached) {
            apy.textContent = supplied.textContent = "—";
            supplied.removeAttribute("title");
          }
        }
      }),
    );
    if (root.isConnected) setTimeout(refreshCards, 30000);
  }
  if (window.gate || document.readyState === "complete") refreshCards();
  else window.addEventListener("load", refreshCards, { once: true });

  return {
    get selected() {
      return selected;
    },
    get coin() {
      return strip.querySelector('[aria-pressed="true"] .coin-sm')?.cloneNode(true);
    },
    get connected() {
      return root.isConnected;
    },
    lock(locked) {
      for (const card of strip.children) card.disabled = locked;
    },
  };
}
