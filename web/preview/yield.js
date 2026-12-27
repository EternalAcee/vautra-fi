import { mountPools } from "./yield-cards.js";

// Reuse the Vault's markup and styles. All balances here are integer stroops.
const unit = (n) => (n === null ? "—" : window.gate.formatExact(n) + " USDC");
let refreshTimer;

export function renderYield() {
  clearTimeout(refreshTimer);
  const q = (selector) => document.querySelector(selector);
  const account = window.pos;
  const action = q("#action"),
    input = q("#amount"),
    max = q("#max");
  const pools = mountPools(account?.address, selectMarket);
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
  copy.hidden = !account;
  copy.onclick = () => window.copyAddress(copy);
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
      link.href = "https://stellar.expert/explorer/testnet/tx/" + hash;
      link.textContent = "View transaction ↗";
      receipt.append(link);
    }
  }

  function limit() {
    if (!position) return 0n;
    if (withdraw) return position.total;
    if (position.allocated === null || !position.enabled) return 0n;
    const remaining = account.debt - position.allocated;
    return remaining < 0n
      ? 0n
      : remaining < position.wallet
        ? remaining
        : position.wallet;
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
    const xlm = pools.selected.symbol === "XLM";
    action.disabled =
      pending || (!!account && xlm) || (!!position && (!n || n > available));
    if (!pending)
      action.textContent = !account
        ? "Connect wallet"
        : xlm
          ? "Deposit to Blend"
          : !position
            ? "Retry"
            : withdraw
              ? "Withdraw from Blend"
              : "Deposit to Blend";
    q("#funds").textContent = withdraw
      ? "Available to withdraw"
      : "Wallet balance";
    q("#limit").textContent = position
      ? unit(withdraw ? position.total : position.wallet)
      : xlm && account && !account.restoring && window.gate
        ? unit(account.wallet)
        : "—";
    let message = xlm ? "Choose a USDC pool to deposit borrowed USDC." : "";
    if (position && !pending) {
      if (!withdraw && !position.enabled)
        message = "Blend deposits are paused.";
      else if (!withdraw && position.allocated === null)
        message = "Deposit history unavailable. You can still withdraw.";
      else if (!available && !withdraw)
        message = !account.debt
          ? "Borrow USDC from your vault to deposit."
          : position.wallet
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
    q("#pair").classList.remove("precise");
    q("#balance").textContent =
      q("#available").textContent =
      q("#debt").textContent =
        "—";
    selectTab(false);
    if (!account) {
      q("#status").textContent =
        "Connect your wallet to view your Blend position.";
    } else if (pools.selected.symbol === "XLM") {
      q("#balance").textContent = "0.00";
      q("#available").textContent = q("#debt").textContent = "0.00 USDC";
      q("#status").textContent = "This pool accepts XLM.";
    } else if (account.restoring) {
      pending = true;
      action.textContent = "Loading…";
      q("#status").textContent = "Restoring wallet…";
      update();
      refreshTimer = setTimeout(refresh, 12000);
    } else refresh();
  }

  async function refresh() {
    const version = ++revision;
    clearTimeout(refreshTimer);
    if (!active()) return;
    if (!position) {
      pending = true;
      action.textContent = "Loading…";
      q("#status").textContent = "Loading Blend position…";
      update();
    }
    try {
      if (!window.gate || account.restoring)
        throw Error("Wallet still loading.");
      const next = await window.gate.readYield(
        account.address,
        pools.selected.id,
      );
      if (!active() || version !== revision) return;
      position = next;
      account.wallet = next.wallet;
      account.xlm = next.xlm;
      account.hasTrustline = next.hasTrustline;
      const exact = window.gate.formatExact(next.total);
      const rounded = ((next.total + 50000n) / 100000n) * 100000n;
      q("#balance").textContent = rounded
        ? window.gate.formatExact(rounded)
        : exact;
      q("#balance").title = exact + " USDC";
      q("#status").textContent = next.shares
        ? "Current Blend position"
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
      refreshTimer = setTimeout(refresh, 30000);
    } catch {
      if (!active() || version !== revision) return;
      position = null;
      q("#balance").textContent =
        q("#available").textContent =
        q("#debt").textContent =
          "—";
      q("#status").textContent = "Could not refresh your Blend position.";
    } finally {
      if (active() && version === revision) {
        pending = false;
        update();
      }
    }
  }

  action.onclick = async () => {
    if (!account) return window.go("wallet");
    if (pending || pools.selected.symbol !== "USDC") return;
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
    notice("Preparing transaction…");
    try {
      const hash = await window.gate.transactYield(
        account.address,
        withdraw ? "Withdraw" : "Deposit",
        n,
        withdraw && n === position.total,
        notice,
        pools.selected.id,
      );
      notice(withdraw ? "Withdrawal confirmed" : "Deposit confirmed", hash);
      useMax = false;
      input.value = "";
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
  selectMarket();
}
