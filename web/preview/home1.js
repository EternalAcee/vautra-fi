const icons = {
  Home: "M3 10L12 3 21 10V21H15V14H9V21H3Z",
  Vault: "M4 8h16v11a2 2 0 01-2 2H6a2 2 0 01-2-2V8zm4 0V6a4 4 0 018 0v2m-4 6v2",
  Yield: "M4 17l6-6 4 4 6-8M14 7h6v6",
  Activity: "M2 12H7L10 4 14 20 17 12H22",
  Portfolio: "M20 8H4Q2 8 2 6T4 4H18V8M2 6V18Q2 20 4 20H21V8M21 12H15V16H21",
  eye: "M1 12Q12 -4 23 12Q12 28 1 12ZM15 12A3 3 0 1 1 9 12A3 3 0 1 1 15 12",
  lock: "M5 10H19V21H5ZM8 10V7A4 4 0 0 1 16 7V10M12 14V17",
  back: "M15 5l-7 7 7 7",
  copy: "M9 9h10v10H9zM6 15H5a2 2 0 01-2-2V5a2 2 0 012-2h8a2 2 0 012 2v1",
};

export const coinLogos = {
  USDC:
    '<div class="coin coin-usdc" aria-hidden="true"><svg viewBox="0 0 24 24"><text x="12" y="16.5" text-anchor="middle" fill="#fff" font-size="13" font-weight="700">$</text></svg></div>',
  XLM:
    '<div class="coin coin-xlm" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 14.5L19 7.5M5 18L19 11" stroke="#fff" stroke-width="2" stroke-linecap="round"/></svg></div>',
  BTC:
    '<div class="coin coin-btc" aria-hidden="true"><svg viewBox="0 0 24 24"><text x="12" y="16.5" text-anchor="middle" fill="#fff" font-size="13" font-weight="700">₿</text></svg></div>',
  ETH:
    '<div class="coin coin-eth" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 4L7 12l5 3 5-3-5-8zm0 16l-5-7 5 3 5-3-5 7z" fill="#fff" stroke="none"/></svg></div>',
  SOL:
    '<div class="coin coin-sol" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M6 8h11l1.5-1.5H7.5L6 8zm0 4.5h11l1.5-1.5H7.5L6 12.5zm0 4.5h11l1.5-1.5H7.5L6 17z" fill="#fff" stroke="none"/></svg></div>',
};

function icon(k) {
  return '<svg width="20" height="20" fill="none" viewBox="0 0 24 24" aria-hidden="true"><path d="' + icons[k] + '" stroke-linecap="round" stroke-linejoin="round"/></svg>';
}

const slides = [
  [
    "Borrow against your USDC.",
    "Deposit USDC as collateral in your Stellar vault. Your deposit sets how much you can borrow.",
  ],
  [
    "Borrow up to 50%.",
    "With 1,000 USDC deposited, borrow up to 500. Repay the full loan to withdraw your collateral.",
  ],
  [
    "Know what stays private.",
    "Your collateral balance in the vault is private. Deposits and withdrawals are public.",
  ],
  [
    "Connect your wallet.",
    "Connect to see your USDC balance and open your vault.",
  ],
];

const slideSvgs = (() => {
  const defs =
    '<defs><linearGradient id="rim" x2=".8" y2="1"><stop stop-color="#fff1cb"/><stop offset=".26" stop-color="#ff9b46"/><stop offset=".52" stop-color="#9a330a"/><stop offset=".77" stop-color="#ff7022"/><stop offset="1" stop-color="#ffdd9d"/></linearGradient><linearGradient id="face" x2=".45" y2="1"><stop stop-color="#ffb065"/><stop offset=".32" stop-color="#ac4116"/><stop offset=".8" stop-color="#30130d"/><stop offset="1" stop-color="#120c09"/></linearGradient><linearGradient id="glass" x2=".8" y2="1"><stop stop-color="#ffc799" stop-opacity=".78"/><stop offset=".43" stop-color="#39130b" stop-opacity=".92"/><stop offset="1" stop-color="#110d0b"/></linearGradient></defs>';
  const coin =
    '<g transform="rotate(-14) scale(.89 1)"><circle cx="11" r="77" fill="url(#rim)"/><circle r="77" fill="url(#face)" stroke="url(#rim)" stroke-width="5"/><circle r="67" fill="none" stroke="#ffd3ab" opacity=".4"/><g fill="none" stroke="#fff1d6" stroke-width="7" stroke-linecap="round"><path d="M-26 -44 A51 51 0 0 0 -26 44 M26 -44 A51 51 0 0 1 26 44 M17 -19 C10 -36 -22 -31 -18 -12 C-14 3 18 -5 18 14 C18 33 -12 33 -19 20 M0 -38V-29 M0 29V38"/></g></g>';
  return [
    '<svg viewBox="0 0 320 240">' +
      defs +
      '<g transform="translate(160 95) scale(.86)">' +
      coin +
      '</g><path d="M52 137L160 177 268 137V175L160 218 52 175Z" fill="url(#glass)" stroke="url(#rim)" stroke-width="2"/><path d="M52 149L160 189 268 149" fill="none" stroke="#ff8839" stroke-width="3"/></svg>',
    '<svg viewBox="0 0 320 240">' +
      defs +
      '<g transform="translate(160 116) rotate(-10)"><circle r="88" fill="url(#glass)" stroke="url(#rim)" stroke-width="3"/><path d="M-75 0A75 75 0 0 1 75 0" fill="none" stroke="url(#rim)" stroke-width="12" stroke-linecap="round"/><path d="M-75 0A75 75 0 0 0 75 0" fill="none" stroke="#ffb77b" stroke-opacity=".5" stroke-dasharray="2 7" stroke-width="7"/><text y="18" text-anchor="middle" font-size="48" font-weight="600" fill="#fff0da">50%</text></g></svg>',
    '<svg viewBox="0 0 320 240">' +
      defs +
      '<path d="M160 18Q204 47 248 48V106Q248 177 160 216Q72 177 72 106V48Q116 47 160 18Z" fill="url(#glass)" stroke="url(#rim)" stroke-width="6"/><path d="M160 32Q199 57 234 60V106Q234 169 160 201Q86 169 86 106V60Q121 57 160 32Z" fill="none" stroke="#ffbb7d" opacity=".5"/><path d="M135 111V91a25 25 0 0 1 50 0V111" fill="none" stroke="url(#rim)" stroke-width="10"/><rect x="120" y="102" width="80" height="59" rx="12" fill="url(#rim)"/><path d="M160 125v14" stroke="#481900" stroke-width="9" stroke-linecap="round"/></svg>',
    '<svg viewBox="0 0 320 240">' +
      defs +
      '<g stroke="url(#rim)" stroke-width="5" stroke-linejoin="round"><path d="M62 79Q51 63 76 55L213 24 230 85Z" fill="url(#face)"/><rect x="58" y="64" width="199" height="138" rx="24" fill="url(#glass)"/><rect x="186" y="109" width="82" height="48" rx="18" fill="url(#face)"/><circle cx="210" cy="133" r="6" fill="#ffdfb3"/></g></svg>',
  ];
})();

export function updateIntroInPlace(n) {
  const intro = document.querySelector(".intro");
  if (!intro) return false;
  intro.querySelector(".art").innerHTML = slideSvgs[n];
  intro.querySelector("h1").textContent = slides[n][0];
  intro.querySelector("p").textContent = slides[n][1];
  const cta = intro.querySelector(".cta");
  cta.href = "#" + (n < 3 ? n + 2 : "wallet");
  cta.textContent = n < 3 ? "Next" : "Connect wallet";
  let steps = intro.querySelector(".steps");
  if (n < 3) {
    if (!steps) {
      steps = document.createElement("div");
      steps.className = "steps";
      intro.append(steps);
    }
    steps.innerHTML = [1, 2, 3]
      .map(
        (j) =>
          '<a aria-label="Step ' +
          j +
          '" class="' +
          (j === n + 1 ? "on" : "") +
          '" href="#' +
          j +
          '"></a>',
      )
      .join("");
  } else {
    steps?.remove();
  }
  return true;
}

export function draw(opts = {}) {
  const route = window.route,
    n = Number(route) - 1,
    guest = route.includes("guest"),
    page = route.split("-")[0],
    isHome = page === "Home",
    isActivity = page === "Activity",
    isDash = isHome || isActivity;
  const suffix = guest ? "-guest" : "";
  const vault = "#Deposit";

  // Smooth in-place update between onboarding steps (no blank flash / no unmount).
  if (opts.inPlaceIntro && n >= 0 && n < 4 && updateIntroInPlace(n)) {
    return;
  }

  document.body.className = isDash ? "dash" : n < 4 ? "introSky variant1" : "";

  const walletControls =
    '<div class="right">' +
    '<span class="net">Testnet</span>' +
    '<div class="wallet-group">' +
    '<a class="pill" href="#wallet">' +
    (guest ? "Connect wallet" : window.shortAddress()) +
    "</a>" +
    "</div>" +
    (isHome && !guest
      ? '<button type="button" aria-label="Toggle balance visibility" data-toggle-balance>' +
        icon("eye") +
        "</button>"
      : "") +
    "</div>";

  let html = "<div class=sky></div><header>";
  if (isActivity) {
    html +=
      '<a class="backbtn" href="#Home' +
      suffix +
      '" aria-label="Back to Home">' +
      icon("back") +
      "</a>" +
      walletControls;
  } else if (isHome) {
    html += '<a class="brand" href="#Home' + suffix + '">Vautra</a>' + walletControls;
  } else {
    html +=
      '<a class="brand" href="#' +
      (route === "wallet" ? "Home-guest" : "1") +
      '">Vautra</a>' +
      (n >= 0 && n < 4 && route !== "wallet"
        ? '<a class="skip-top" href="#Home-guest">Skip</a>'
        : "");
  }
  html += "</header>";

  if (route === "wallet") {
    html +=
      '<div class="box">' +
      '<div class="row"><h2>Connect wallet</h2><a href="#Home-guest" aria-label="Close">×</a></div>' +
      "<p>Choose a Stellar wallet. You’ll approve the connection in your wallet.</p>" +
      '<a class="choice" href="#wallet">' +
      icon("Portfolio") +
      "xBull<span>›</span></a>" +
      '<a class="demo-link" href="#Home">Try interactive demo</a>' +
      '<small role="status">Make sure your wallet is on Stellar Testnet</small>' +
      '<a class="skip" style="text-align:center" href="#Home-guest">Skip for now</a>' +
      "</div>";
  } else if (!isDash) {
    const [title, copy] = slides[n];
    html +=
      '<div class="intro">' +
      '<div class="art">' +
      slideSvgs[n] +
      "</div>" +
      '<div class="intro-copy">' +
      "<h1>" +
      title +
      "</h1>" +
      "<p>" +
      copy +
      "</p>" +
      "</div>" +
      '<div class="intro-foot">' +
      '<a class="cta" href="#' +
      (n < 3 ? n + 2 : "wallet") +
      '">' +
      (n < 3 ? "Next" : "Connect wallet") +
      "</a>" +
      (n < 3
        ? '<div class="steps">' +
          [1, 2, 3]
            .map(
              (j) =>
                '<a aria-label="Step ' +
                j +
                '" class="' +
                (j === n + 1 ? "on" : "") +
                '" href="#' +
                j +
                '"></a>',
            )
            .join("") +
          "</div>"
        : "") +
      "</div>" +
      "</div>";
  } else {
    html += isActivity ? '<main class="activity-page">' : "<main>";
    if (isActivity) {
      html +=
        '<div class="summary sub-summary"><h1>Activity.</h1></div>' +
        (guest
          ? '<article class="activity-guest">' +
            '<div class="ag-head">No wallet connected</div>' +
            "<p>Connect xBull wallet to view vault deposits, borrows, and yield positions.</p>" +
            '<a class="cta ag-cta" href="#wallet">Connect wallet</a>' +
            "</article>"
          : '<article class="activity-empty">Your deposits, loans, repayments and withdrawals will appear here.</article>');
    } else {
      const restoring = window.restoringSession
        ? '<div class="restore-note" role="status">' +
          (window.pos?.unavailable ? "Balances unavailable. Retrying every 10 seconds." : "Restoring session…") + "</div>"
        : "";
      html +=
        '<div class="summary">' +
        restoring +
        "Wallet balance" +
        "<h1>—</h1>" +
        '<div class="actions">' +
        '<a href="' + vault + '">Deposit</a>' +
        '<a href="#Borrow">Borrow</a>' +
        '<a href="#Withdraw">Withdraw</a>' +
        "</div>" +
        "</div>" +
        '<a class="feature" href="' +
        vault +
        '">' +
        coinLogos.USDC +
        "<div>USDC vault<small>" +
        (!guest && (window.pos?.coll ?? 0n) === 0n
          ? "Deposit USDC to get started"
          : "Borrow up to 50%") +
        "</small></div>" +
        "<div>—<small>Collateral</small></div>" +
        "<b>›</b>" +
        "</a>" +
        '<article class="assets-card"><div class="row cap">Assets<span>Value</span></div>' +
        [
          ["USDC", "USD Coin"],
          ["XLM", "Stellar"],
          ["BTC", "Bitcoin"],
          ["ETH", "Ethereum"],
          ["SOL", "Solana"],
        ]
          .map(
            ([sym, name], j) =>
              '<button class="row asset" ' +
              (j ? "disabled" : 'data-go-vault="1"') +
              '><div class="token">' +
              coinLogos[sym] +
              "<div>" +
              sym +
              "<small>" +
              name +
              "</small></div></div>" +
              '<div class="price" data-coin="' +
              sym +
              '">—</div></button>',
          )
          .join("") +
        "</article>";
    }
    html += "</main>";

    // Bottom navigation bar appears ONLY on the Home page (4 tabs: Home, Vault, Yield, Activity).
    if (isHome) {
      html +=
        '<nav class="nav" aria-label="Main navigation">' +
        [
          ["Home", "#Home" + suffix],
          ["Vault", guest ? "#wallet" : "#Deposit"],
          ["Yield", "#Yield" + suffix],
          ["Activity", "#Activity" + suffix],
        ]
          .map(
            ([label, href]) =>
              '<a class="' +
              (page === label ? "on" : "") +
              '" href="' +
              href +
              '">' +
              icon(label) +
              label +
              "</a>",
          )
          .join("") +
        "</nav>";
    }
  }
  document.body.innerHTML = html;
  window.scrollTo(0, 0);
}
