const money = (x) => window.gate.format(x),
  unit = (x) => money(x) + " USDC";

export function renderVault() {
  const q = (selector) => document.querySelector(selector),
    s = window.pos,
    go = window.go,
    k = window.route,
    deposit = k === "Deposit",
    m = q("#sheet"),
    input = q("#amount"),
    action = q("#action"),
    hint = q("#hint"),
    keys = ["Deposit", "Borrow", "Repay", "Withdraw"],
    i = keys.indexOf(k),
    noun = ["deposit", "loan", "repayment", "withdrawal"][i],
    left = s.deposited / 2n - s.debt,
    max = [s.wallet, left, s.debt, s.debt ? 0n : s.coll][i];
  q(".logo").onclick = (e) => {
    e.preventDefault();
    go("Home");
  };
  q("header nav button:first-child").onclick = () => go("Deposit");
  q("header nav button:last-child").onclick = q("#historyBtn").onclick = () =>
    go("Activity");
  q("#wallet").onclick = () => window.accountBox();
  q("#wallet").textContent = window.shortAddress();
  q("#balance").textContent = money(s.coll);
  q("#status").textContent = s.debt
    ? "Repay in full to withdraw your collateral."
    : s.coll
      ? "Net deposits and debt are public."
      : "Deposit USDC to start borrowing.";
  q("#available").textContent = unit(left);
  q("#debt").textContent = unit(s.debt);
  const ltv = s.deposited ? Number((s.debt * 10000n) / s.deposited) / 100 : 0;
  q("#bar").style.width = ltv * 2 + "%";
  q("#ltv").textContent = ltv + "% loan-to-value";
  keys.forEach((x, j) => {
    const b = document.createElement("button");
    b.textContent = x;
    b.className = k === x ? "active" : "";
    b.disabled = (j === 2 && !s.debt) || (j === 3 && !!s.debt);
    b.onclick = () => go(x);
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
  function readAmount() {
    try {
      const n = window.gate.units(input.value.trim());
      return n > 0n && n <= max && (i !== 2 || (n === max && s.wallet >= n))
        ? n
        : null;
    } catch {
      return null;
    }
  }
  function update() {
    const amount = readAmount();
    q("#credit").textContent = amount
      ? unit(
          [
            (s.deposited + amount) / 2n,
            s.debt + amount,
            s.coll,
            s.coll - amount,
          ][i],
        )
      : "—";
    action.disabled = !amount;
    action.textContent = "Review " + noun;
    hint.textContent =
      input.value && !amount
        ? "Enter up to " + unit(max) + "."
        : [
            "Deposit amounts are public on Stellar.",
            "Borrow up to 50% of your collateral.",
            "Full repayment required.",
            "Withdrawal amounts are public on Stellar.",
          ][i];
    if (i === 2 && s.wallet < s.debt)
      hint.textContent = "Insufficient USDC for full repayment.";
    if (!max) {
      const target = s.debt ? "Repay" : "Deposit";
      action.disabled = k === target;
      action.textContent = target + " USDC";
      action.onclick = () => go(target);
      hint.textContent = s.debt
        ? i === 1
          ? "Borrowing limit reached."
          : "Repay the loan first."
        : deposit
          ? s.need || "Fund your Varial wallet with test USDC and reconnect."
          : s.coll && i === 1
            ? "Deposit more USDC to increase your limit."
            : "Deposit collateral first.";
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
    const w = s.wallet + ([0, 2].includes(i) ? -amount : amount);
    const c = s.coll + (deposit ? amount : i === 3 ? -amount : 0n);
    const d = s.debt + (i === 1 ? amount : i === 2 ? -amount : 0n);
    sheet(
      head +
        "<h2>Review " +
        noun +
        "</h2><div class=big>" +
        unit(amount) +
        "</div>" +
        row("Wallet after " + noun, unit(w)) +
        row("Vault collateral", unit(c)) +
        row(
          deposit ? "Borrowing limit" : "Outstanding loan",
          unit(deposit ? (s.deposited + amount) / 2n : d),
        ) +
        "<p class=note>" +
        [
          "Your deposit amount is public on Stellar.",
          "Repay in full before withdrawing your collateral.",
          "Your collateral stays in the vault until you withdraw it.",
          "Your withdrawal amount is public on Stellar.",
        ][i] +
        "</p>" +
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
    notify("Waiting for Varial…");
    try {
      const result = await window.gate.transact(k, amount, notify);
      if (result.address !== s.address)
        throw Error("The connected wallet changed. Reconnect Varial.");
      if (!/^[a-f0-9]{64}$/i.test(result.hash))
        throw Error("Check your wallet activity before retrying.");
      s.wallet = result.public;
      s.coll = result.private;
      s.deposited = result.deposited;
      s.debt = result.debt;
      s.registered = result.registered;
      s.logs.unshift({
        k,
        v: amount,
        t: Date.now(),
        w: s.wallet,
        c: s.coll,
        d: s.debt,
        hash: result.hash,
      });
      confirmed = true;
      sheet(
        head +
          '<h2 class="successTitle"><svg class=done viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="4"><circle cx="32" cy="32" r="29"/><path d="M17 32l10 10 20-20" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/></svg><span>' +
          [
            "Deposit confirmed",
            "Loan confirmed",
            "Loan repaid",
            "Withdrawal confirmed",
          ][i] +
          "</span></h2>" +
          row(k, unit(amount)) +
          row("Wallet balance", unit(s.wallet)) +
          row("Vault collateral", unit(s.coll)) +
          row("Outstanding loan", unit(s.debt)) +
          "<button class=cta>View my vault</button>",
        true,
      );
      m.querySelector(".cta").onclick = () =>
        go(["Borrow", "Repay", "Withdraw", "Deposit"][i], true);
    } catch (error) {
      sheet(
        head +
          "<h2>" +
          ["Deposit", "Loan", "Repayment", "Withdrawal"][i] +
          " not confirmed</h2><p class=note role=alert></p><button class=back>Back</button>",
      );
      m.querySelector("[role=alert]").textContent =
        error.message || "Check Varial before retrying.";
      m.querySelector(".back").onclick = () => m.close();
    } finally {
      pending = false;
    }
  }
  m.oncancel = (e) => {
    if (pending || confirmed) e.preventDefault();
    if (confirmed) go(["Borrow", "Repay", "Withdraw", "Deposit"][i], true);
  };
}
