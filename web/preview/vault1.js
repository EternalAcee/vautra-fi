import { tokenAmount, updateWallet, watchWallet } from "./balances.js";

const money = tokenAmount,
  unit = (x) => money(x) + " USDC";
let renderId = 0;

export function renderVault() {
  const q = (selector) => document.querySelector(selector),
    s = window.pos,
    go = window.go,
    k = window.route,
    deposit = k === "Deposit",
    borrow = k === "Borrow",
    repay = k === "Repay",
    withdraw = k === "Withdraw",
    m = q("#sheet"),
    input = q("#amount"),
    action = q("#action"),
    hint = q("#hint"),
    extraRow = q("#extraRow"),
    extraLabel = q("#extraLabel"),
    creditEl = q("#credit"),
    yieldWrap = q("#yieldLinkWrap"),
    pairEl = q("#pair"),
    keys = ["Deposit", "Borrow", "Repay", "Withdraw"],
    i = keys.indexOf(k),
    noun = ["deposit", "loan", "repayment", "withdrawal"][i],
    deposited = s.deposited, debt = s.debt, collateral = s.coll,
    unavailable = s.unavailable, legacy = s.legacy, needsAccess = s.needsProofAccess,
    capacity = deposited / 2n - debt > 0n ? deposited / 2n - debt : 0n,
    current = ++renderId;
  const privacyNote = q(".info p");
  privacyNote.dataset.proof ??= privacyNote.textContent;
  privacyNote.textContent = s.legacy
    ? "This earlier vault records collateral on Stellar. Fully withdraw to start a new position with a proof."
    : privacyNote.dataset.proof;
  let left = 0n;
  let max = [s.wallet, left, s.debt, s.debt ? 0n : s.coll][i];
  let poolMessage = "";
  input.disabled = q("#max").disabled = false;

  q(".backbtn").onclick = (e) => {
    e.preventDefault();
    go("Home");
  };
  const copyBtn = q("#copyAddr");
  if (copyBtn) copyBtn.onclick = () => window.copyAddress(copyBtn);
  q("#wallet").onclick = () => window.accountBox();
  q("#wallet").textContent = window.shortAddress();

  q("#balance").textContent = money(s.coll);
  q("#status").textContent = repay
    ? "Repay in full to withdraw your collateral."
    : borrow
      ? "Borrow 50% maximum"
      : deposit
        ? "Deposit USDC to start borrowing."
        : s.debt
          ? "Repay your loan before withdrawing."
          : "Withdraw unlocked USDC to your wallet.";

  // Labels sit under their values; hide the pair card on Repay to keep it uncluttered.
  pairEl.hidden = repay;
  q("#available").textContent = unit(left);
  q("#debt").textContent = unit(s.debt);

  const tabsEl = q(".tabs");
  tabsEl.innerHTML = "";
  keys.forEach((x, j) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = x;
    b.className = k === x ? "active" : "";
    b.disabled = (j === 2 && !s.debt) || (j === 3 && !!s.debt);
    b.onclick = () => go(x);
    tabsEl.append(b);
  });

  q("#label").textContent = repay ? "Repayment amount" : k + " amount";
  q("#funds").textContent = [
    "Wallet balance",
    "Borrow limit",
    "Wallet balance",
    "Unlocked collateral",
  ][i];
  q("#limit").textContent = unit(repay ? s.wallet : max);

  input.value = "";
  input.readOnly = repay;
  if (repay) input.value = window.gate?.formatExact ? window.gate.formatExact(max) : money(max);
  q("#max").hidden = repay;

  // Extra summary row:
  // - Deposit: NO borrowing limit after deposit row (belongs on Borrow tab)
  // - Borrow: show debt after borrow
  // - Repay: NO "Collateral to unlock" row
  // - Withdraw: show remaining collateral
  if (borrow) {
    extraRow.hidden = false;
    extraLabel.textContent = "Borrow limit remaining";
  } else if (withdraw) {
    extraRow.hidden = false;
    extraLabel.textContent = "Remaining collateral";
  } else {
    extraRow.hidden = true;
    extraLabel.textContent = "";
  }

  // "Go to Yield" shows ONLY under "Review loan" after a Borrow transaction completes.
  yieldWrap.hidden = !(borrow && window.lastBorrowDone);
  const yieldLink = yieldWrap.querySelector("a");
  if (yieldLink) {
    yieldLink.onclick = (e) => {
      e.preventDefault();
      go("Yield");
    };
  }

  function readAmount() {
    try {
      const val = input.value.trim();
      if (!val) return null;
      const n = window.gate.units(val);
      return n > 0n && n <= max && (!repay || (n === max && s.wallet >= n))
        ? n
        : null;
    } catch {
      return null;
    }
  }

  function update() {
    if (s.restoring || s.walletUnavailable || s.unavailable) {
      if ((s.restoring && !s.hasSnapshot) || s.unavailable) {
        q("#balance").textContent = q("#debt").textContent = q("#available").textContent = "—";
        q("#status").textContent = s.unavailable ? "Balances unavailable" : "Restoring session…";
        creditEl.textContent = "—";
        input.value = "";
      }
      if (!s.hasSnapshot || s.walletUnavailable || s.unavailable) q("#limit").textContent = "—";
      input.disabled = q("#max").disabled = action.disabled = true;
      action.textContent = "Review " + noun;
      hint.textContent = s.restoring && !s.unavailable ? "" : "Balance unavailable. Retrying every 10 seconds.";
      return;
    }
    if (s.needsProofAccess) {
      input.disabled = q("#max").disabled = true;
      q("#balance").textContent = q("#available").textContent = q("#limit").textContent = "—";
      q("#status").textContent = "Verify your wallet to view your confidential collateral.";
      hint.textContent = "";
      action.disabled = false;
      action.textContent = "Verify with xBull";
      action.onclick = async () => {
        if (pending) return;
        pending = true;
        action.disabled = true;
        try {
          const result = await window.gate.restoreSession(s.address, {interactive:true,
            status:text=>{hint.textContent=text;}});
          if (!result || result.address !== s.address) throw Error("Reconnect xBull.");
          updateWallet(s, result);
          if (current===renderId && window.pos===s) renderVault();
        } catch (error) {
          hint.textContent=error.message;
          action.disabled=false;
        } finally {pending=false;}
      };
      return;
    }
    const amount = readAmount();
    if (borrow) {
      const rem = amount ? left - amount : left;
      creditEl.textContent = unit(rem > 0n ? rem : 0n);
    } else if (withdraw) {
      creditEl.textContent = amount ? unit(s.coll - amount) : "—";
    }

    action.disabled = !amount;
    action.textContent = "Review " + noun;
    action.onclick = () => {
      const amt = readAmount();
      if (amt) review(amt);
    };

    if (borrow && poolMessage) {
      action.disabled = true;
      hint.textContent = poolMessage;
    } else if (input.value && !amount && !repay) {
      hint.textContent = "Enter up to " + unit(max) + ".";
    } else if (repay && s.wallet < s.debt) {
      hint.textContent = "Insufficient USDC to repay.";
    } else if (borrow && !s.deposited) {
      action.disabled = true;
      action.textContent = "Review loan";
      hint.textContent = "Deposit USDC collateral first.";
    } else if (borrow && capacity <= 0n) {
      action.disabled = true;
      action.textContent = "Review loan";
      hint.textContent = "Already at the 50% borrow limit.";
    } else if (withdraw && s.debt > 0n) {
      action.disabled = true;
      action.textContent = "Review withdrawal";
      hint.textContent = "Repay your loan before withdrawing.";
    } else if (withdraw && s.coll === 0n) {
      action.disabled = true;
      action.textContent = "Review withdrawal";
      hint.textContent = "Deposit USDC collateral first.";
    } else if (deposit && !s.wallet) {
      action.disabled = true;
      action.textContent = "Review deposit";
      hint.textContent = s.need || "Add test USDC to your wallet first.";
    } else {
      hint.textContent = "";
    }
  }

  input.oninput = update;
  input.onfocus = !s.isDemo && ((deposit && !s.registered) || withdraw)
    ? () => window.gate?.warmProof?.() : null;
  q("#max").onclick = () => {
    input.value = window.gate?.formatExact
      ? window.gate.formatExact(max)
      : money(max);
    update();
  };
  function refreshWallet() {
    if (s.restoring || pending || confirmed) return;
    if (deposited !== s.deposited || debt !== s.debt || collateral !== s.coll ||
        unavailable !== s.unavailable || legacy !== s.legacy || needsAccess !== s.needsProofAccess) {
      if (m.open && m.querySelector(".big")) m.close();
      renderVault();
      return;
    }
    if (deposit) max = s.wallet;
    input.disabled = q("#max").disabled = borrow && !!capacity && !left;
    q("#limit").textContent = borrow && capacity ? q("#available").textContent : unit(repay ? s.wallet : max);
    update();
    // Keep an open review in sync without touching a signing or success sheet.
    if (m.open && !pending && !confirmed && m.querySelector(".big")) {
      if (action.disabled) m.close();
      else review(readAmount());
    }
  }
  watchWallet(s, refreshWallet);
  update();
  if (!s.restoring && !s.unavailable && capacity && !repay) checkPool();

  async function checkPool() {
    const available = q("#available");
    available.textContent = "…";
    if (borrow) {
      poolMessage = "Checking lending pool…";
      input.disabled = q("#max").disabled = true;
      q("#limit").textContent = "…";
      update();
    }
    const funds = s.isDemo ? 1_000_000_0000000n : await window.gate.readLiquidity(s.legacy).catch(() => null);
    if (current !== renderId || !input.isConnected || window.pos !== s) return;
    left = funds === null ? 0n : funds < capacity ? funds : capacity;
    const shown = funds === null ? "—" : left % 100000n
      ? window.gate.formatExact(left) + " USDC" : unit(left);
    available.textContent = shown;
    if (!borrow) return;
    max = left;
    q("#limit").textContent = shown;
    poolMessage = funds === null
      ? "Could not check pool availability. Tap Borrow to retry."
      : !funds ? "No USDC available in the lending pool. Try again later." : "";
    input.disabled = q("#max").disabled = !max;
    update();
  }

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
    const c = s.coll + (deposit ? amount : withdraw ? -amount : 0n);
    const d = s.debt + (borrow ? amount : repay ? -amount : 0n);
    sheet(
      head +
        "<h2>Review " +
        noun +
        "</h2><div class=big>" +
        unit(amount) +
        "</div>" +
        (s.legacy && deposit ? "<p class=note>This top-up stays in the earlier vault. Its collateral balance is visible on Stellar.</p>" : "") +
        row("Wallet after " + noun, unit(w)) +
        row("Vault collateral", unit(c)) +
        row("Outstanding loan", unit(d)) +
        "<button class=cta>" +
        (s.isDemo ? "Confirm (Demo)" : "Continue to wallet") +
        "</button><button class=back>Back</button>",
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
        '</h2><p class=note role=status></p>',
    );
    const status = m.querySelector("[role=status]");
    const notify = (text) => (status.textContent = text);
    notify(s.isDemo ? "Simulating confirmation…" : "Waiting for xBull…");
    try {
      let result;
      if (s.isDemo) {
        await new Promise((r) => setTimeout(r, 420));
        const w = s.wallet + ([0, 2].includes(i) ? -amount : amount);
        const c = s.coll + (deposit ? amount : withdraw ? -amount : 0n);
        const d = s.debt + (borrow ? amount : repay ? -amount : 0n);
        const hash = Array.from({ length: 64 }, () =>
          Math.floor(Math.random() * 16).toString(16),
        ).join("");
        result = {
          address: s.address,
          hash,
          public: w,
          private: c,
          xlm: s.xlm,
          hasTrustline: true,
          need: null,
          deposited: c,
          debt: d,
          registered: true,
        };
      } else {
        result = await window.gate.transact(k, amount, notify);
      }
      if (result.address !== s.address)
        throw Error("The connected wallet changed. Reconnect xBull.");
      if (!/^[a-f0-9]{64}$/i.test(result.hash))
        throw Error("Check your wallet activity before retrying.");
      updateWallet(s, result);
      s.logs.unshift({
        k,
        v: amount,
        t: Date.now(),
        w: s.wallet,
        c: s.legacy ? s.coll : 0n,
        d: s.debt,
        hash: result.hash,
      });
      if (!s.isDemo) window.saveLogs?.(s.address, s.logs);
      if (borrow) window.lastBorrowDone = true;
      confirmed = true;
      if (m.isConnected && window.pos === s) renderVault();
      sheet(
        head +
          '<h2 class="successTitle"><svg class=done viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="4"><circle cx="32" cy="32" r="29"/><path d="M17 32l10 10 20-20" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/></svg><span>' +
          [
            "Deposit confirmed",
            "Loan confirmed",
            "Loan repaid",
            "Withdrawal confirmed",
          ][i] +
          (s.isDemo ? " (Simulated)" : "") +
          "</span></h2>" +
          row(k, unit(amount)) +
          row("Wallet balance", unit(s.wallet)) +
          row("Vault collateral", unit(s.coll)) +
          row("Outstanding loan", unit(s.debt)) +
          '<button class=cta>' +
          (borrow ? "Back to Borrow" : "View my vault") +
          "</button>",
        true,
      );
      m.querySelector(".cta").onclick = () => {
        m.close();
        go(borrow ? "Borrow" : ["Borrow", "Borrow", "Withdraw", "Deposit"][i], true);
      };
    } catch (error) {
      sheet(
        head +
          "<h2>" +
          (error.previous ? "Previous transaction" : ["Deposit", "Loan", "Repayment", "Withdrawal"][i]) +
          (error.confirmed ? " confirmed" : error.pending ? " pending" : " not confirmed") +
          '</h2><p class=note role=alert></p><button class=back>Back</button>',
      );
      m.querySelector("[role=alert]").textContent =
        error.message || "Check xBull before retrying.";
      if (/^[0-9a-f]{64}$/.test(error.hash)) {
        const link=document.createElement("a");
        link.href="https://horizon-testnet.stellar.org/transactions/"+error.hash;
        link.className="yield-link";
        link.textContent="View transaction ↗";
        link.target="_blank";
        link.rel="noopener noreferrer";
        m.querySelector(".back").before(link);
      }
      m.querySelector(".back").onclick = () => {
        m.close();
        if (borrow) checkPool();
      };
    } finally {
      pending = false;
    }
  }

  m.oncancel = (e) => {
    if (pending || confirmed) e.preventDefault();
    if (confirmed) {
      m.close();
      go(borrow ? "Borrow" : ["Borrow", "Borrow", "Withdraw", "Deposit"][i], true);
    }
  };
}
