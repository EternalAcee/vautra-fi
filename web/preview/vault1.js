const money = (x) => parent.gate.format(x),
  unit = (x) => money(x) + " USDC";
(function vaultJS() {
  const q = (selector) => document.querySelector(selector),
    s = parent.pos,
    go = parent.go,
    k = parent.route,
    deposit = k === "Deposit",
    m = q("#sheet"),
    input = q("#amount"),
    action = q("#action"),
    hint = q("#hint"),
    noun = deposit ? "deposit" : "withdrawal",
    max = deposit ? s.wallet : s.coll;
  q(".logo").onclick = (e) => {
    e.preventDefault();
    go("Home");
  };
  window.activityView = (on) => go(on ? "Activity" : "Deposit");
  q("#wallet").onclick = () => parent.accountBox();
  q("#wallet").textContent = parent.shortAddress();
  q("#balance").textContent = money(s.coll);
  q("#status").textContent = s.coll
    ? "Your collateral balance is confidential."
    : "Deposit USDC to open your vault.";
  ["Deposit", "Borrow", "Repay", "Withdraw"].forEach((x) => {
    const b = document.createElement("button");
    b.textContent = x;
    b.className = k === x ? "active" : "";
    b.disabled = x === "Borrow" || x === "Repay";
    b.onclick = () => go(x);
    q(".tabs").append(b);
  });
  q("#label").textContent = k + " amount";
  q("#funds").textContent = deposit ? "Wallet balance" : "Unlocked collateral";
  q("#limit").textContent = unit(max);
  action.insertAdjacentHTML(
    "beforebegin",
    '<div class="flex dim" style="margin-top:12px"><span>' +
      (deposit ? "Vault after deposit" : "Remaining collateral") +
      '</span><span id="credit"></span></div>',
  );
  function readAmount() {
    try {
      const n = parent.gate.units(input.value.trim());
      return n > 0n && n <= max ? n : null;
    } catch {
      return null;
    }
  }
  function update() {
    const amount = readAmount();
    q("#credit").textContent = amount
      ? unit(deposit ? s.coll + amount : s.coll - amount)
      : "—";
    action.disabled = !amount;
    action.textContent = "Review " + noun;
    hint.textContent =
      input.value && !amount
        ? "Enter up to " + unit(max) + "."
        : deposit
          ? "Deposit amounts are public on Stellar."
          : "Withdrawal amounts are public on Stellar.";
    if (!max) {
      hint.textContent = deposit
        ? s.need || "Fund your Freighter wallet with test USDC and reconnect."
        : "Deposit collateral first.";
      action.disabled = deposit;
      action.textContent = "Deposit USDC";
      action.onclick = () => go("Deposit");
    }
  }
  input.oninput = update;
  q("#max").onclick = () => {
    input.value = money(max);
    update();
  };
  action.onclick = () => {
    const amount = readAmount();
    if (amount) review(amount);
  };
  update();

  const row = (a, b) => "<div class=flex>" + a + "<b>" + b + "</b></div>";
  const head = "<small>Stellar · USDC</small>";
  let pending = false,
    confirmed = false;
  function sheet(html, animate) {
    m.getAnimations().forEach((a) => a.cancel());
    m.innerHTML = html;
    if (!m.open) m.showModal();
    if (animate) window.riseSheet?.(m, 0, true);
  }
  function review(amount) {
    const w = deposit ? s.wallet - amount : s.wallet + amount;
    const c = deposit ? s.coll + amount : s.coll - amount;
    sheet(
      head +
        "<h2>Review " +
        noun +
        "</h2><div class=big>" +
        unit(amount) +
        "</div>" +
        row("Wallet after " + noun, unit(w)) +
        row("Vault collateral", unit(c)) +
        row("Account", parent.shortAddress()) +
        "<p class=note>Your " +
        noun +
        " amount is public on Stellar.</p>" +
        "<button class=cta>Continue to wallet</button><button class=back>Back</button>",
      true,
    );
    m.querySelector(".cta").onclick = () => submit(amount);
    m.querySelector(".back").onclick = () => m.close();
  }
  async function submit(amount) {
    if (pending || confirmed) return;
    pending = true;
    sheet(
      head +
        '<div class="badge spin"></div><h2>Confirming ' +
        noun +
        "</h2><p class=note role=status></p>",
    );
    const status = m.querySelector("[role=status]");
    const notify = (text) => (status.textContent = text);
    notify("Waiting for Freighter…");
    try {
      const result = await parent.gate.transact(k, amount, notify);
      if (result.address !== s.address)
        throw Error("The connected wallet changed. Reconnect Freighter.");
      if (!/^[a-f0-9]{64}$/i.test(result.hash))
        throw Error("Check your wallet activity before retrying.");
      s.wallet = result.public;
      s.coll = result.private;
      s.registered = result.registered;
      s.logs.unshift({
        k,
        v: amount,
        t: Date.now(),
        w: s.wallet,
        c: s.coll,
        hash: result.hash,
      });
      confirmed = true;
      sheet(
        head +
          '<h2 class="successTitle"><svg class=done viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="4"><circle cx="32" cy="32" r="29"/><path d="M17 32l10 10 20-20" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/></svg><span>' +
          (deposit ? "Deposit confirmed" : "Withdrawal confirmed") +
          "</span></h2>" +
          row(k, unit(amount)) +
          row("Wallet balance", unit(s.wallet)) +
          row("Vault collateral", unit(s.coll)) +
          "<button class=cta>View my vault</button>",
        true,
      );
      m.querySelector(".cta").onclick = () => go("Deposit", true);
    } catch (error) {
      sheet(
        head +
          "<h2>" +
          (deposit ? "Deposit" : "Withdrawal") +
          " not confirmed</h2><p class=note role=alert></p><button class=back>Back</button>",
      );
      m.querySelector("[role=alert]").textContent =
        error.message || "Check Freighter before retrying.";
      m.querySelector(".back").onclick = () => m.close();
    } finally {
      pending = false;
    }
  }
  m.oncancel = (e) => {
    if (pending || confirmed) e.preventDefault();
    if (confirmed) go("Deposit", true);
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
