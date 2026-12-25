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
(function vaultJS() {
  const q = (x) => document.querySelector(x),
    s = parent.pos,
    go = parent.go,
    k = parent.route,
    keys = ["Deposit", "Borrow", "Repay", "Withdraw"],
    i = keys.indexOf(k),
    m = q("#sheet"),
    input = q("#amount"),
    action = q("#action"),
    hint = q("#hint");
  const left = Math.max(0, Math.floor(s.coll / 2) - s.debt),
    max = [s.wallet, left, s.debt, s.debt ? 0 : s.coll][i];
  q(".logo").onclick = (e) => {
    e.preventDefault();
    go("Home");
  };
  window.activityView = (on) => go(on ? "Activity" : "Deposit");
  q("#wallet").textContent = "GDK7…M5Q2";
  q("#balance").textContent = money(s.coll);
  q("#available").textContent = unit(left);
  q("#debt").textContent = unit(s.debt);
  q("#status").textContent = s.coll
    ? "Your collateral balance is confidential."
    : "Deposit USDC to start borrowing.";
  const ltv = s.coll ? (s.debt / s.coll) * 100 : 0;
  q("#bar").style.width = ltv * 2 + "%";
  q("#ltv").textContent = +ltv.toFixed(2) + "% loan-to-value";
  keys.forEach((x, j) => {
    let b = document.createElement("button");
    b.textContent = x;
    b.className = k === x ? "active" : "";
    b.onclick = () => go(x);
    b.disabled = (j === 2 && !s.debt) || (j === 3 && !!s.debt);
    q(".tabs").append(b);
  });
  q("#label").textContent = i === 2 ? "Full repayment" : k + " amount";
  q("#funds").textContent = [
    "Wallet balance",
    "Available to borrow",
    "Wallet balance",
    "Unlocked collateral",
  ][i];
  q("#limit").textContent = unit(i === 2 ? s.wallet : max);
  input.readOnly = i === 2;
  if (i === 2) input.value = money(max);
  q("#max").hidden = i === 2;
  action.insertAdjacentHTML(
    "beforebegin",
    '<div class="flex dim" style="margin-top:12px"><span>' +
      [
        "Borrowing limit after deposit",
        "Full repayment",
        "Collateral to unlock",
        "Remaining collateral",
      ][i] +
      '</span><span id="credit"></span></div>',
  );
  const noun = ["deposit", "loan", "repayment", "withdrawal"][i];
  let v = 0,
    phase = 0;
  function update() {
    v = Math.round(Number(input.value) * 100);
    const ok = /^\d+(\.\d{1,2})?$/.test(input.value) && v > 0 && v <= max;
    q("#credit").textContent = ok
      ? unit([Math.floor((s.coll + v) / 2), s.debt + v, s.coll, s.coll - v][i])
      : "—";
    action.disabled = !ok;
    action.textContent = "Review " + noun;
    hint.textContent =
      input.value && !ok
        ? "Enter up to " + unit(max) + "."
        : [
            "Deposit amounts are public on Stellar.",
            "Borrow up to 50% of your collateral.",
            "Full repayment required.",
            "Withdrawal amounts are public on Stellar.",
          ][i];
    if (!max) {
      const target = s.debt ? "Repay" : "Deposit";
      action.disabled = k === target;
      action.textContent = target + " USDC";
      action.onclick = () => go(target);
      hint.textContent = s.debt
        ? "Repay the loan first."
        : i === 0
          ? "No USDC available."
          : "Deposit collateral first.";
    }
  }
  input.oninput = update;
  q("#max").onclick = () => {
    input.value = money(max);
    update();
  };
  action.onclick = () => step(1);
  update();
  const row = (a, b) => "<div class=flex>" + a + "<b>" + b + "</b></div>";
  function step(n) {
    const rise = (n === 1 && phase === 0) || n === 4;
    phase = n;
    if (n === 0) {
      m.close();
      return;
    }
    const w = s.wallet + (i === 0 || i === 2 ? -v : v),
      c = s.coll + (i === 0 ? v : i === 3 ? -v : 0),
      d = s.debt + (i === 1 ? v : i === 2 ? -v : 0);
    const total = "<div class=big>" + unit(v) + "</div>";
    let html = "<small>Stellar · USDC</small>",
      label = "",
      back = "";
    if (n === 1) {
      html +=
        "<h2>Review " +
        noun +
        "</h2>" +
        total +
        row("Wallet after " + noun, unit(w)) +
        row("Vault collateral", unit(c)) +
        row(
          i === 0 ? "Borrowing limit" : "Outstanding loan",
          unit(i === 0 ? Math.floor(c / 2) : d),
        ) +
        "<p class=note>" +
        [
          "Your deposit amount is public on Stellar.",
          "Repay in full before withdrawing your collateral.",
          "Your collateral stays in the vault until you withdraw it.",
          "Your withdrawal amount is public on Stellar.",
        ][i] +
        "</p>";
      label = "Continue to wallet";
      back = "Back";
    }
    if (n === 2) {
      html =
        "<small>Wallet approval · Preview</small><h2>Approve " +
        noun +
        "?</h2>" +
        total +
        row("Account", "GDK7…M5Q2") +
        row("Network", "Stellar testnet") +
        "<p class=note>Simulation only. No funds will move.</p>";
      label = "Approve " + noun;
      back = "Decline";
    }
    if (n === 3) {
      html +=
        '<div class="badge spin"></div><h2>Confirming ' +
        noun +
        "</h2>" +
        row("Status", "Pending");
      setTimeout(() => step(4), 1100);
    }
    if (n === 4) {
      Object.assign(s, { wallet: w, coll: c, debt: d });
      s.logs.unshift({ k, v, t: Date.now(), w, c, d });
      html +=
        '<h2 class="successTitle"><svg class=done viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="4"><circle cx="32" cy="32" r="29"/><path d="M17 32l10 10 20-20" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/></svg><span>' +
        [
          "Deposit confirmed",
          "Loan confirmed",
          "Loan repaid",
          "Withdrawal confirmed",
        ][i] +
        "</span></h2>" +
        row(k, unit(v)) +
        row("Wallet balance", unit(w)) +
        row("Vault collateral", unit(c)) +
        row("Outstanding loan", unit(d));
      label = "View my vault";
    }
    if (label) html += "<button class=cta>" + label + "</button>";
    if (back) html += "<button class=back>" + back + "</button>";
    m.getAnimations().forEach((a) => a.cancel());
    m.innerHTML = html;
    if (!m.open) m.showModal();
    if (rise) window.riseSheet(m, 0, true);
    if (label)
      m.querySelector(".cta").onclick = () =>
        n === 4
          ? go(["Borrow", "Repay", "Withdraw", "Deposit"][i], true)
          : step(n + 1);
    if (back) m.querySelector(".back").onclick = () => step(n - 1);
  }
  m.oncancel = (e) => {
    e.preventDefault();
    if (phase === 4) m.querySelector(".cta").click();
    else if (phase < 3) step(0);
  };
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
