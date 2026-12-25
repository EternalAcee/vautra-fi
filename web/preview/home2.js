(() => {
  const providers = ["Freighter", "xBull", "WalletConnect"],
    key = "vautraMockProvider";
  let current =
    localStorage.getItem(key) ||
    sessionStorage.getItem("lastMock") ||
    providers[0];
  const onHome = typeof window.draw === "function";
  const base = location.pathname.includes("deposit-")
    ? "deposit-home.html"
    : "vautra-flow-c.html";
  function popup(confirm = false) {
    document.querySelector("#accountBox")?.remove();
    const d = document.createElement("dialog");
    d.id = "accountBox";
    document.body.append(d);
    d.innerHTML =
      '<button class="close" aria-label="Close">×</button>' +
      (confirm
        ? "<h3>Do you want to disconnect?</h3><p>" +
          current +
          ' · GDK7…M5Q2</p><button class="go">Disconnect</button><button class="cancel">Cancel</button><label><input type="checkbox"> Remember me</label><p>Return directly to Home on this device.</p>'
        : "<h3>Wallet options</h3><p>GDK7…M5Q2</p>" +
          providers
            .map(
              (p) =>
                '<button data-provider="' +
                p +
                '">' +
                p +
                (p === current ? "　✓" : "") +
                "</button>",
            )
            .join("") +
          '<button class="exit">Disconnect</button>');
    d.querySelector(".close").onclick = () => d.close();
    if (confirm) {
      d.querySelector("input").checked = !!localStorage.getItem(key);
      d.querySelector(".cancel").onclick = () => popup();
      d.querySelector(".go").onclick = () => {
        const saved = d.querySelector("input").checked;
        if (saved) localStorage.setItem(key, current);
        else localStorage.removeItem(key);
        d.close();
        parent.go("Home-guest");
      };
    } else {
      d.querySelector(".exit").onclick = () => popup(true);
      d.querySelectorAll("[data-provider]").forEach(
        (b) =>
          (b.onclick = () => {
            current = b.dataset.provider;
            sessionStorage.setItem("lastMock", current);
            d.close();
          }),
      );
    }
    d.showModal();
  }
  document.addEventListener(
    "click",
    (e) => {
      const a = e.target.closest("header .pill");
      if (
        a &&
        !location.hash.includes("guest") &&
        a.textContent.includes("GDK7")
      ) {
        e.preventDefault();
        e.stopPropagation();
        popup();
        return;
      }
      const choice = e.target.closest(".choice");
      if (choice) {
        current =
          providers[
            Array.from(document.querySelectorAll(".choice")).indexOf(choice)
          ];
        sessionStorage.setItem("lastMock", current);
      }
    },
    true,
  );
})();
const money = (x) => (x / 100).toFixed(2),
  unit = (x) => money(x) + " USDC";
(function homeJS() {
  const s = parent.pos,
    guest = parent.route.includes("guest"),
    go = parent.go;
  const original = window.draw;
  function sync() {
    const q = (x) => document.querySelector(x),
      all = (x) => [...document.querySelectorAll(x)];
    const show = (x) => (guest ? "—" : masked ? "••••" : "$" + money(x));
    const intro = q(".intro"),
      n = Number(parent.route) - 1;
    if (intro && n < 4) {
      const v = parent.design;
      document.body.classList.add("variant" + v);
      const data = [
        [
          "Borrow against your USDC.",
          "Deposit USDC as collateral in your Stellar vault. Your deposit sets how much you can borrow.",
          "Collateral",
          "1,000 USDC",
          "Available to borrow",
          "500 USDC",
        ],
        [
          "Borrow up to 50%.",
          "With 1,000 USDC deposited, borrow up to 500. Repay the full loan to withdraw your collateral.",
          "Loan amount",
          "300 USDC",
          "Full repayment",
          "300 USDC",
        ],
        [
          "Know what stays private.",
          "Your vault balance and internal transfers stay confidential. Deposit and withdrawal amounts are public.",
          "Vault balance",
          "Hidden",
          "USDC deposit",
          "Public",
        ],
      ][n] || [q("h1").textContent, q(".intro p").textContent];
      q("h1").textContent = data[0];
      q(".intro p").textContent = data[1];
      q(".art").innerHTML =
        v === 2
          ? '<div class="example"><div class="brand">Vautra</div><small>' +
            data[2] +
            "</small><strong>" +
            data[3] +
            '</strong><div class="metric">' +
            data[4] +
            "<b>" +
            data[5] +
            "</b></div></div>"
          : v === 3
            ? '<div class="number">0' + (n + 1) + " <span>/ 03</span></div>"
            : "";
      q(".intro").insertAdjacentHTML(
        "beforeend",
        '<link rel="stylesheet" href="home.css">',
      );
      if (v === 1) {
        const defs =
          '<defs><linearGradient id="rim" x2=".8" y2="1"><stop stop-color="#fff1cb"/><stop offset=".26" stop-color="#ff9b46"/><stop offset=".52" stop-color="#9a330a"/><stop offset=".77" stop-color="#ff7022"/><stop offset="1" stop-color="#ffdd9d"/></linearGradient><linearGradient id="face" x2=".45" y2="1"><stop stop-color="#ffb065"/><stop offset=".32" stop-color="#ac4116"/><stop offset=".8" stop-color="#30130d"/><stop offset="1" stop-color="#120c09"/></linearGradient><linearGradient id="glass" x2=".8" y2="1"><stop stop-color="#ffc799" stop-opacity=".78"/><stop offset=".43" stop-color="#39130b" stop-opacity=".92"/><stop offset="1" stop-color="#110d0b"/></linearGradient></defs>';
        const coin =
          '<g transform="rotate(-14) scale(.89 1)"><circle cx="11" r="77" fill="url(#rim)"/><circle r="77" fill="url(#face)" stroke="url(#rim)" stroke-width="5"/><circle r="67" fill="none" stroke="#ffd3ab" opacity=".4"/><g fill="none" stroke="#fff1d6" stroke-width="7" stroke-linecap="round"><path d="M-26 -44 A51 51 0 0 0 -26 44 M26 -44 A51 51 0 0 1 26 44 M17 -19 C10 -36 -22 -31 -18 -12 C-14 3 18 -5 18 14 C18 33 -12 33 -19 20 M0 -38V-29 M0 29V38"/></g></g>';
        const art = [
          '<g transform="translate(160 95) scale(.86)">' +
            coin +
            '</g><path d="M52 137L160 177 268 137V175L160 218 52 175Z" fill="url(#glass)" stroke="url(#rim)" stroke-width="2"/><path d="M52 149L160 189 268 149" fill="none" stroke="#ff8839" stroke-width="3"/>',
          '<g transform="translate(160 116) rotate(-10)"><circle r="88" fill="url(#glass)" stroke="url(#rim)" stroke-width="3"/><path d="M-75 0A75 75 0 0 1 75 0" fill="none" stroke="url(#rim)" stroke-width="12" stroke-linecap="round"/><path d="M-75 0A75 75 0 0 0 75 0" fill="none" stroke="#ffb77b" stroke-opacity=".5" stroke-dasharray="2 7" stroke-width="7"/><text y="18" text-anchor="middle" font-size="48" font-weight="600" fill="#fff0da">50%</text></g>',
          '<path d="M160 18Q204 47 248 48V106Q248 177 160 216Q72 177 72 106V48Q116 47 160 18Z" fill="url(#glass)" stroke="url(#rim)" stroke-width="6"/><path d="M160 32Q199 57 234 60V106Q234 169 160 201Q86 169 86 106V60Q121 57 160 32Z" fill="none" stroke="#ffbb7d" opacity=".5"/><path d="M135 111V91a25 25 0 0 1 50 0V111" fill="none" stroke="url(#rim)" stroke-width="10"/><rect x="120" y="102" width="80" height="59" rx="12" fill="url(#rim)"/><path d="M160 125v14" stroke="#481900" stroke-width="9" stroke-linecap="round"/>',
        ];
        art[3] =
          '<g stroke="url(#rim)" stroke-width="5" stroke-linejoin="round"><path d="M62 79Q51 63 76 55L213 24 230 85Z" fill="url(#face)"/><rect x="58" y="64" width="199" height="138" rx="24" fill="url(#glass)"/><rect x="186" y="109" width="82" height="48" rx="18" fill="url(#face)"/><circle cx="210" cy="133" r="6" fill="#ffdfb3"/></g>';
        q(".art").innerHTML =
          '<svg viewBox="0 0 320 240">' + defs + art[n] + "</svg>";
        q(".intro").insertAdjacentHTML(
          "beforeend",
          '<link rel="stylesheet" href="home.css">',
        );
      }
    }
    const cap = q(".cap span");
    if (cap) {
      cap.textContent = "Price";
      q(".summary h1").textContent = show(
        q(".feature") ? s.wallet : s.wallet + s.coll - s.debt,
      );
      if (q(".feature"))
        q(".feature div:nth-child(3)").innerHTML =
          show(s.coll) + "<small>Collateral</small>";
      all(".stats b").forEach(
        (el, j) => (el.textContent = show([s.wallet, s.coll, s.debt][j])),
      );
      all(".asset .price").forEach(
        (p, j) =>
          (p.innerHTML =
            ["$1.00", "$0.1148", "$47,177.00", "$1,532.20", "$59.17"][j] +
            (!j && !guest && s.wallet
              ? "<small>" + (masked ? "••••" : unit(s.wallet)) + "</small>"
              : "")),
      );
      all(".actions a").forEach((el, j) => {
        el.style.opacity = 1;
        el.href = "#" + ["Deposit", "Borrow", "Withdraw"][j];
      });
      q(".asset").onclick = null;
    }
    if (parent.route === "Activity" && s.logs.length) {
      const panel = q("article");
      panel.className = "ledger";
      const info = {
        Deposit: ["Deposit", "↘", "Wallet → Vault"],
        Borrow: ["Borrow", "↗", "Pool → Wallet"],
        Repay: ["Repayment", "↙", "Wallet → Pool"],
        Withdraw: ["Withdrawal", "↖", "Vault → Wallet"],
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
        .map(
          ({ k, v, t }) =>
            '<button class="entry"><span class="glyph">' +
            info[k][1] +
            "</span><span>" +
            info[k][0] +
            "<time>" +
            time(t) +
            '</time></span><span class="sum">' +
            (masked ? "" : ["Deposit", "Repay"].includes(k) ? "−" : "+") +
            num(v) +
            "<em>Confirmed</em></span><b>›</b></button>",
        )
        .join("");
      const modal = document.createElement("dialog");
      modal.id = "receipt";
      document.body.append(modal);
      const line = (k, v) =>
        '<div class="receiptLine"><label>' + k + "</label>" + v + "</div>";
      all(".entry").forEach(
        (el, j) =>
          (el.onclick = () => {
            const { k, v, t, w, c, d } = s.logs[j];
            modal.innerHTML =
              '<button aria-label="Close">×</button><span style="color:#ff913f">Confirmed</span><h2>' +
              info[k][0] +
              "</h2><p>" +
              time(t) +
              " · Stellar testnet</p>" +
              line("Amount", num(v)) +
              line("Transfer", info[k][2]) +
              line("Wallet after", num(w)) +
              line("Collateral after", num(c)) +
              line("Loan after", num(d));
            modal.querySelector("button").onclick = () => modal.close();
            modal.onclick = (e) => {
              if (
                e.target === modal &&
                e.clientX < modal.getBoundingClientRect().left
              )
                modal.close();
            };
            modal.showModal();
          }),
      );
    }
  }
  window.draw = () => {
    original();
    sync();
  };
  sync();
  document.addEventListener("click", (e) => {
    const link = e.target.closest("a,.asset");
    if (!link || link.disabled) return;
    e.preventDefault();
    if (link.matches(".feature,.asset,.actions a"))
      go(
        guest
          ? "wallet"
          : link.matches(".actions a")
            ? link.textContent
            : "Deposit",
      );
    else go(link.getAttribute("href").slice(1));
  });
})();
(function motion() {
  const reduce = matchMedia("(prefers-reduced-motion:reduce)").matches;
  if (document.querySelector(".intro")) return;
  const all = (s) => Array.from(document.querySelectorAll(s));
  function play(el, j = 0, modal = false) {
    if (!el || reduce) return;
    const mode = modal ? 0 : qVault() ? 2 : 0;
    function qVault() {
      return !!document.querySelector("#home");
    }
    const start = [
      { transform: "translateY(" + (modal ? 46 : 28) + "px)", opacity: 0 },
      { transform: modal ? "scale(.94)" : "translateX(36px)", opacity: 0 },
      { filter: "blur(9px)", opacity: 0, transform: "scale(.975)" },
    ][mode];
    el.getAnimations()
      .filter((a) => a.id === "study")
      .forEach((a) => a.cancel());
    el.animate([start, { transform: "none", filter: "none", opacity: 1 }], {
      id: "study",
      duration: [550, 400, 590][mode],
      delay: Math.min(j, 8) * [65, 38, 42][mode],
      easing: "cubic-bezier(.18,.78,.22,1)",
      fill: "backwards",
    });
  }
  function show(d) {
    play(d, 0, true);
    Array.from(d.querySelectorAll(".receiptLine,.flex,.choice,.go")).forEach(
      (e, j) => play(e, j + 1),
    );
  }
  if (document.querySelector("#sheet")) {
    window.riseSheet = play;
    if (parent.focusVault) play(document.querySelector("#home"));
    return;
  }
  window.replay = () => {
    const d = document.querySelector("dialog[open]");
    if (d) return show(d);
    if (/^(Portfolio|Activity)/.test(parent.route)) return;
    all(
      ".summary,.actions a,.feature,.stats,.cap,.asset,.entry,main>h1,#home article,.info,.box,.choice",
    ).forEach((e, j) => play(e, j));
    const active = document.querySelector(".nav .on");
    if (active && !reduce)
      active.animate(
        [{ backgroundColor: "transparent" }, { backgroundColor: "#402719" }],
        { duration: 480 },
      );
  };
  new MutationObserver((list) => {
    const d = document.querySelector("dialog[open]");
    if (d && list.some((m) => m.target === d || m.target === document.body))
      show(d);
    else if (
      list.some(
        (m) =>
          m.target === document.body &&
          m.addedNodes.length &&
          m.addedNodes[0].nodeName !== "DIALOG",
      )
    )
      replay();
  }).observe(document.body, {
    attributes: true,
    attributeFilter: ["open"],
    childList: true,
    subtree: true,
  });
  replay();
})();
