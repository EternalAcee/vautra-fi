const icons = {
  Home: "M3 10L12 3 21 10V21H15V14H9V21H3Z",
  Portfolio: "M20 8H4Q2 8 2 6T4 4H18V8M2 6V18Q2 20 4 20H21V8M21 12H15V16H21",
  Activity: "M2 12H7L10 4 14 20 17 12H22",
  eye: "M1 12Q12 -4 23 12Q12 28 1 12ZM15 12A3 3 0 1 1 9 12A3 3 0 1 1 15 12",
  lock: "M5 10H19V21H5ZM8 10V7A4 4 0 0 1 16 7V10M12 14V17",
};
function icon(k) {
  return '<svg viewBox="0 0 24 24"><path d="' + icons[k] + '"/></svg>';
}
const slides = [
  [
    "Your assets,",
    "new liquidity.",
    "Deposit USDC as collateral and borrow against it on Stellar.",
  ],
  [
    "Borrow on",
    "Stellar.",
    "Deposit 1,000 USDC and borrow up to 500. Repay the same amount with no interest or fees.",
  ],
  [
    "Your vault,",
    "your privacy.",
    "Your collateral balance and internal transfers stay confidential. USDC deposits and withdrawals are public.",
  ],
  [
    "Connect your",
    "wallet.",
    "Connect to see your USDC balance and open your vault. You can also explore first.",
  ],
];
let masked = false;
function draw() {
  const route = parent.route,
    n = Number(route) - 1,
    guest = route.includes("guest"),
    page = route.split("-")[0],
    isDash = ["Home", "Portfolio", "Activity"].includes(page);
  const suffix = guest ? "-guest" : "",
    vault = guest ? "guest-vault-c.html" : "empty-vault-c.html";
  document.body.className = isDash ? "dash" : n < 4 ? "introSky" : "";
  const logo = '<a class=brand href="#1">Vautra</a>';
  let html =
    "<div class=sky></div><header>" +
    logo +
    (isDash
      ? '<div class=right><a class=pill href="#wallet">' +
        (guest ? "Connect wallet" : "GDK7…M5Q2") +
        '</a><button aria-label="Toggle balance visibility" onclick="masked=!masked;draw()">' +
        icon("eye") +
        "</button></div>"
      : "") +
    "</header>";
  if (route === "wallet") {
    html +=
      '<div class=box><div class=row><h2>Connect wallet</h2><a href="#4">×</a></div><p>Choose a Stellar wallet. You’ll approve the connection in your wallet.</p>' +
      ["Freighter", "xBull", "WalletConnect"]
        .map(
          (x) =>
            '<a class=choice href="#Home">' +
            icon("Portfolio") +
            x +
            "<span>›</span></a>",
        )
        .join("") +
      '<small>Preview only · No wallet access requested</small><a class=skip style="text-align:center" href="#Home-guest">Skip for now</a></div>';
  } else if (!isDash) {
    const [a, b, c] = slides[n];
    html +=
      "<div class=intro><div class=art><div class=seal>" +
      ["<div class=mark></div>", "50%", icon("lock"), icon("Portfolio")][n] +
      "</div></div><h1>" +
      a +
      " <i>" +
      b +
      "</i></h1><p>" +
      c +
      '</p><a class=cta href="#' +
      (n < 3 ? n + 2 : "wallet") +
      '">' +
      (n < 3 ? "Next →" : "Connect wallet") +
      "</a>" +
      (n >= 3 ? '<a class=skip href="#Home-guest">Skip for now</a>' : "") +
      (n < 3
        ? "<div class=steps>" +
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
      "</div>";
  } else {
    const home = page === "Home",
      hide = masked || guest,
      val = (x) => (guest ? "—" : masked ? "••••" : x);
    const coin = "<div class=coin>＄</div>";
    html +=
      "<main><div class=summary>" +
      (page === "Activity"
        ? "<h1>Activity</h1>"
        : (home ? "Wallet balance" : "Total portfolio value") +
          "<h1>" +
          val("$620<span>.00</span>") +
          "</h1>") +
      (home
        ? "<div class=actions>" +
          ["Deposit", "Borrow", "Withdraw"]
            .map((x, j) =>
              j
                ? '<a style="opacity:.65">' + x + "</a>"
                : '<a href="' + vault + '">' + x + "</a>",
            )
            .join("") +
          "</div>"
        : "") +
      "</div>";
    if (page === "Activity")
      html +=
        '<article style="padding:26px">' +
        (guest
          ? "Connect your wallet to see your activity."
          : "Your deposits, loans and repayments will appear here.") +
        "</article>";
    else {
      html += home
        ? '<a class=feature href="' +
          vault +
          '">' +
          coin +
          "<div>USDC vault<small>Borrow up to 50%</small></div><div>" +
          val("$0.00") +
          "<small>Collateral</small></div><b>›</b></a>"
        : "<article class=stats>" +
          ["Wallet", "Collateral", "Borrowed"]
            .map(
              (x, j) =>
                "<div><small>" +
                x +
                "</small><b>" +
                val(j ? "$0.00" : "$620.00") +
                "</b></div>",
            )
            .join("") +
          "</article>";
      html +=
        '<article><div class="row cap">Assets<span>' +
        (home ? "Price" : "Value") +
        "</span></div>" +
        [
          ["USDC", "USD Coin", "＄"],
          ["XLM", "Stellar", "✧"],
          ["BTC", "Bitcoin", "₿"],
          ["ETH", "Ethereum", "♦"],
          ["SOL", "Solana", "≋"],
        ]
          .map(
            ([s, name, sign], j) =>
              '<button class="row asset" ' +
              (j ? "disabled" : "onclick=\"location.href='" + vault + "'\"") +
              "><div class=token><div class=coin>" +
              sign +
              "</div><div>" +
              s +
              "<small>" +
              name +
              "</small></div></div><div class=price>" +
              (j ? "—" : home ? "$1.00" : val("$620.00")) +
              "<small>" +
              (j ? "Unavailable" : val("620 USDC")) +
              "</small></div></button>",
          )
          .join("") +
        "</article>";
    }
    html +=
      "</main><nav class=nav>" +
      ["Home", "Portfolio", "Activity"]
        .map(
          (x) =>
            '<a class="' +
            (page === x ? "on" : "") +
            '" href="#' +
            x +
            suffix +
            '">' +
            icon(x) +
            x +
            "</a>",
        )
        .join("") +
      "</nav>";
  }
  document.body.innerHTML = html;
  window.scrollTo(0, 0);
}
draw();
