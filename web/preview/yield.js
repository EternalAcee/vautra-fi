import { mountPools } from "./yield-cards.js";
import { yieldReceipt } from "./blend-pools.js";
import { refreshAfterYield, watchWallet } from "./balances.js";

// Reuse the Vault's markup and styles. All balances here are integer stroops.
let refreshTimer;

export function renderYield() {
  clearTimeout(refreshTimer);
  const q = (selector) => document.querySelector(selector);
  const account = window.pos;
  const action = q("#action"),
    input = q("#amount"),
    max = q("#max");
  const pools = mountPools(selectMarket);
  const isXlm = () => pools.selected?.symbol === "XLM";
  const unit = (n) => n === null ? "—" : window.gate.formatExact(n) + " " + pools.selected.symbol;
  const needsLoan = () => pools.selected?.symbol === "USDC" && (account?.yieldDebt ?? account?.debt) === 0n && !account.restoring && !account.unavailable && !withdraw;
  const active = () => pools.connected && window.pos === account;
  let position,
    withdraw = false,
    pending = false,
    useMax = false,
    revision = 0;

  q("#title").textContent = "yield.";
  q(".info p").textContent =
    "Yield is variable and paid by Blend borrowers. This is testnet.";
  q("#available + .dim").textContent = "Deposited";
  q("#debt + .dim").textContent = "Yield earned";
  q("#balance").textContent =
    q("#available").textContent =
    q("#debt").textContent =
    q("#limit").textContent =
      "—";
  q(".backbtn").onclick = (event) => {
    event.preventDefault();
    window.go("Home");
  };
  q("#wallet").textContent = window.shortAddress();
  q("#wallet").onclick = () =>
    account ? window.accountBox() : window.go("wallet");
  const copy = q("#copyAddr");
  if (copy) {
    copy.hidden = !account;
    copy.onclick = () => window.copyAddress(copy);
  }
  const tabs = q(".tabs");
  tabs.innerHTML =
    '<button type="button">Deposit</button><button type="button">Withdraw</button>';
  const [depositTab, withdrawTab] = tabs.children;
  const hint = q("#hint");
  hint.setAttribute("role", "status");
  const receipt = q("#yieldLinkWrap");
  receipt.setAttribute("role", "status");
  receipt.replaceChildren();

  function notice(message, hash) {
    receipt.replaceChildren(message);
    receipt.hidden = !message;
    if (/^[0-9a-f]{64}$/i.test(hash || "")) {
      const link = document.createElement("a");
      link.className = "yield-link";
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.href = yieldReceipt(hash);
      link.textContent = "View transaction ↗";
      receipt.append(link);
    }
  }

  function limit() {
    if (!position) return 0n;
    if (withdraw) return position.total;
    if (account.walletUnavailable) return 0n;
    if (!position.enabled) return 0n;
    if (isXlm()) return account.xlm;
    if (account.unavailable) return 0n;
    if (position.allocated === null) return 0n;
    const remaining = (account.yieldDebt ?? account.debt) - position.allocated;
    return remaining < 0n
      ? 0n
      : remaining < account.wallet
        ? remaining
        : account.wallet;
  }

  function amount() {
    try {
      return window.gate.units(input.value.trim());
    } catch {
      return 0n;
    }
  }

  function update() {
    const available = limit();
    const n = amount();
    const locked = pending || !position;
    depositTab.disabled = locked;
    withdrawTab.disabled = locked || !position.total;
    input.disabled = max.disabled = locked || !available;
    const selected = pools.selected;
    action.disabled =
      !selected || pending || (!needsLoan() && !!position && (!n || n > available));
    if (!pending) {
      let label = withdraw ? "Withdraw from Blend" : "Deposit to Blend";
      if (selected && !account) label = "Connect wallet";
      else if (needsLoan()) label = "Go to Vault";
      else if (selected && !position) label = "Retry";
      action.textContent = label;
    }
    q("#funds").textContent = withdraw
      ? "Available to withdraw"
      : "Wallet balance";
    q("#limit").textContent = position && (withdraw || !account.walletUnavailable)
      ? unit(withdraw ? position.total : isXlm() ? account.xlm : account.wallet)
      : "—";
    let message = "";
    if (position && !pending) {
      if (needsLoan())
        message = position.shares ? "Borrow USDC from your vault to deposit." : "";
      else if (!withdraw && (account.walletUnavailable || (!isXlm() && account.unavailable)))
        message = "Balance unavailable. Retrying every 10 seconds.";
      else if (!withdraw && !position.enabled)
        message = "Blend deposits are paused.";
      else if (!withdraw && position.allocated === null)
        message = "Deposit history unavailable. You can still withdraw.";
      else if (!available && !withdraw)
        message = isXlm()
          ? "No XLM in your wallet."
          : account.wallet
            ? "All borrowed USDC is deposited."
            : "No USDC in your wallet.";
      else if (input.value && (!n || n > available))
        message = "Enter up to " + unit(available) + ".";
    }
    hint.textContent = message;
    max.title = "Use " + (position ? unit(available) : "maximum amount");
  }

  function selectTab(next) {
    withdraw = next;
    for (const tab of [depositTab, withdrawTab]) {
      const selected = (tab === withdrawTab) === withdraw;
      tab.classList.toggle("active", selected);
      tab.setAttribute("aria-pressed", String(selected));
    }
    q("#label").textContent = withdraw ? "Withdrawal amount" : "Deposit amount";
    useMax = false;
    input.value = "";
    update();
  }
  depositTab.onclick = () => selectTab(false);
  withdrawTab.onclick = () => selectTab(true);
  input.oninput = () => {
    useMax = false;
    update();
  };
  max.onclick = () => {
    useMax = true;
    input.value = window.gate.formatExact(limit());
    update();
  };
  function selectMarket() {
    ++revision;
    clearTimeout(refreshTimer);
    position = null;
    pending = false;
    notice("");
    q("#balance").removeAttribute("title");
    const market = pools.selected;
    q(".summary-card h2 span").textContent = market?.symbol ?? "";
    const token = q(".field-input .token");
    token.replaceChildren();
    if (market) {
      const symbol = document.createElement("span");
      symbol.textContent = market.symbol;
      token.append(pools.coin, symbol);
    }
    q("#pair").classList.remove("precise");
    const summaryCard = q(".summary-card");
    const cacheKey = account && market ? account.address + ":" + market.id : "";
    const cached = cacheKey && !account.restoring ? account.positions?.get(cacheKey) : null;
    if (cached) {
      position = cached;
      paintPosition(cached);
      summaryCard?.classList.remove("is-loading");
    } else {
      q("#balance").textContent =
        q("#available").textContent =
        q("#debt").textContent =
          "—";
    }
    selectTab(false);
    if (!market) {
      summaryCard?.classList.remove("is-loading");
      q("#status").textContent = "Current Blend position";
    } else if (!account) {
      summaryCard?.classList.remove("is-loading");
      q("#status").textContent =
        "Connect your wallet to view your Blend position.";
    } else if (account.restoring) {
      pending = true;
      summaryCard?.classList.add("is-loading");
      action.textContent = "Syncing…";
      q("#status").textContent = account.unavailable
        ? "Balances unavailable. Retrying every 10 seconds." : "Syncing wallet…";
      update();
    } else refresh();
  }

  function paintPosition(next) {
    const exact = window.gate.formatExact(next.total);
    const rounded = ((next.total + 50000n) / 100000n) * 100000n;
    q("#balance").textContent = rounded
      ? window.gate.formatExact(rounded)
      : exact;
    q("#balance").title = unit(next.total);
    q("#status").textContent = next.shares
      ? "Current Blend position"
      : isXlm()
        ? "Deposit wallet XLM to start earning"
        : !account.debt
          ? "Borrow USDC from your vault to start earning."
          : "Deposit borrowed USDC to start earning";
    q("#available").textContent = unit(next.deposited);
    q("#debt").textContent =
      (next.earned > 0n ? "+" : "") + unit(next.earned);
    q("#pair").classList.toggle(
      "precise",
      [q("#debt"), q("#available")].some((el) => el.textContent.length > 12),
    );
    if (withdraw && !next.total) selectTab(false);
    if (useMax && withdraw) input.value = exact;
  }

  async function refresh() {
    const version = ++revision;
    clearTimeout(refreshTimer);
    if (!active()) return;
    const summaryCard = q(".summary-card");
    if (!position) {
      pending = true;
      summaryCard?.classList.add("is-loading");
      action.textContent = withdraw ? "Withdraw from Blend" : "Deposit to Blend";
      q("#status").textContent = "Current Blend position";
      update();
    }
    try {
      if (account.isDemo) {
        account.demoYield ??= {};
        const base = account.demoYield[pools.selected.id];
        let next;
        if (!base || !base.deposited) {
          next = {
            deposited: 0n,
            total: 0n,
            earned: 0n,
            shares: 0n,
            enabled: true,
            allocated: account.demoAllocated ?? 0n,
          };
        } else {
          const elapsed = BigInt(Math.max(1, Math.floor((Date.now() - (base.at || Date.now())) / 1000)));
          const e = (base.deposited / 10_000n) + (base.deposited * elapsed) / 500_000n;
          const earned = e > 0n ? e : 100n;
          next = {
            deposited: base.deposited,
            earned,
            total: base.deposited + earned,
            shares: base.deposited + earned,
            enabled: true,
            allocated: account.demoAllocated ?? 0n,
          };
        }
        if (!active() || version !== revision) return;
        position = next;
        account.positions ??= new Map();
        account.positions.set(account.address + ":" + pools.selected.id, next);
        summaryCard?.classList.remove("is-loading");
        paintPosition(next);
        return;
      }
      if (!window.gate || account.restoring)
        throw Error("Wallet still loading.");
      const next = await window.gate.readYield(
        account.address,
        pools.selected.id,
      );
      if (!active() || version !== revision) return;
      position = next;
      account.positions ??= new Map();
      account.positions.set(account.address + ":" + pools.selected.id, next);
      summaryCard?.classList.remove("is-loading");
      paintPosition(next);
      refreshTimer = setTimeout(refresh, 30000);
    } catch {
      if (!active() || version !== revision) return;
      summaryCard?.classList.remove("is-loading");
      if (!position) {
        q("#balance").textContent =
          q("#available").textContent =
          q("#debt").textContent =
            "—";
        q("#status").textContent = "Could not refresh your Blend position.";
      }
      refreshTimer = setTimeout(refresh, 10_000);
    } finally {
      if (active() && version === revision) {
        pending = false;
        summaryCard?.classList.remove("is-loading");
        update();
      }
    }
  }

  action.onclick = async () => {
    if (pending || !pools.selected) return;
    if (!account) return window.go("wallet");
    if (needsLoan()) return window.go("Vault");
    if (!position && account.restoring) return window.location.reload();
    if (!position) return refresh();
    const n = amount();
    if (!n || n > limit()) return;
    clearTimeout(refreshTimer);
    ++revision;
    pending = true;
    pools.lock(true);
    action.textContent = withdraw ? "Withdrawing…" : "Depositing…";
    update();
    notice(account.isDemo ? "Simulating confirmation…" : "Preparing transaction…");
    const pool = pools.selected.id;
    try {
      let hash;
      if (account.isDemo) {
        await new Promise((r) => setTimeout(r, 420));
        account.demoYield ??= {};
        const cur = account.demoYield[pool] || {
          deposited: 0n,
          total: 0n,
          earned: 0n,
          shares: 0n,
        };
        const isXlm = pools.selected.symbol === "XLM";
        if (withdraw) {
          const curTotal = position?.total ?? cur.total;
          const nextDep = n >= curTotal ? 0n : cur.deposited > n ? cur.deposited - n : 0n;
          const nextTot = n >= curTotal ? 0n : curTotal - n;
          account.demoYield[pool] = {
            deposited: nextDep,
            total: nextTot,
            earned: nextDep > 0n ? cur.earned : 0n,
            shares: nextTot,
            at: nextDep > 0n ? (cur.at || Date.now()) : 0,
            enabled: true,
          };
          if (isXlm) account.xlm = (account.xlm ?? 0n) + n;
          else {
            account.wallet = (account.wallet ?? 0n) + n;
            const allocDelta = n > cur.deposited ? cur.deposited : n;
            account.demoAllocated = (account.demoAllocated ?? 0n) > allocDelta ? (account.demoAllocated ?? 0n) - allocDelta : 0n;
          }
        } else {
          if (isXlm) account.xlm = (account.xlm ?? 0n) - n;
          else {
            account.wallet = (account.wallet ?? 0n) - n;
            account.demoAllocated = (account.demoAllocated ?? 0n) + n;
          }
          const nextDep = cur.deposited + n;
          const nextEarned = (nextDep / 10_000n) || 100n;
          account.demoYield[pool] = {
            deposited: nextDep,
            total: nextDep + nextEarned,
            earned: nextEarned,
            shares: nextDep + nextEarned,
            at: cur.at || Date.now(),
            enabled: true,
          };
        }
        hash = Array.from({ length: 64 }, () =>
          Math.floor(Math.random() * 16).toString(16),
        ).join("");
      } else {
        hash = await window.gate.transactYield(
          account.address,
          withdraw ? "Withdraw" : "Deposit",
          n,
          withdraw && n === position.total,
          notice,
          pool,
        );
      }
      if (account.logs && !account.logs.some(entry => entry.hash === hash)) {
        account.logs.unshift({
          k: withdraw ? "YieldWithdraw" : "YieldDeposit",
          pool, v: n, t: Date.now(), hash,
        });
        if (!account.isDemo) window.saveLogs(account.address, account.logs);
      }
      account.positions?.clear();
      account.yieldRows = null;
      notice(
        (account.isDemo ? "Simulated confirmation: " : "") +
          (withdraw ? "Withdrawal confirmed" : "Deposit confirmed"),
        account.isDemo ? null : hash,
      );
      useMax = false;
      input.value = "";
      if (!account.isDemo) await refreshAfterYield(account);
    } catch (error) {
      notice(error.message || "Blend transaction not confirmed.", error.hash);
    } finally {
      if (active()) {
        pools.lock(false);
        pending = false;
        action.textContent = "Refreshing…";
        position = null;
        await refresh();
      }
    }
  };
  watchWallet(account, () => {
    if (position && !pending) {
      paintPosition(position);
      if (useMax && !withdraw) input.value = window.gate.formatExact(limit());
    }
    update();
  });
  selectMarket();
}
