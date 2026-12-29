const loan = document.getElementById("loan");
function updateLoan() {
  const value = loan.value + " USDC";
  loan.setAttribute("aria-valuetext", value);
  for (const output of document.querySelectorAll("#cases output, [data-loan]"))
    output.textContent = value;
}
if (loan) {
  loan.addEventListener("input", updateLoan);
  updateLoan();
}

// Inline privacy comparison card with scramble reveal + 'Not live' tag
(() => {
  const panel = document.getElementById("privacy-panel");
  const tabs = [...document.querySelectorAll("[data-privacy-tab]")];
  if (!panel || !tabs.length) return;
  let current = -1;

  function show(n) {
    if (n === current) return;
    const animate =
      current !== -1 &&
      !matchMedia("(prefers-reduced-motion: reduce)").matches;
    current = n;
    tabs.forEach((b, i) => b.setAttribute("aria-pressed", String(i === n)));
    const rows = n
      ? [
          ["USDC deposit", "1,000 USDC"],
          ["USDC withdrawal", "1,000 USDC"],
        ]
      : [
          ["Collateral balance", "Hidden"],
          [
            'Internal transfer amount<span class="not-live">Not live</span>',
            "Hidden",
          ],
        ];
    panel.innerHTML =
      "<h3>" +
      (n ? "Visible on Stellar" : "Hidden from the public") +
      '</h3><p class="sub">' +
      (n
        ? "Anyone can see these amounts."
        : "These amounts stay private inside the vault.") +
      "</p>" +
      rows
        .map(
          ([k, v]) =>
            '<div class="kv"><span>' + k + "</span><strong>" + v + "</strong></div>",
        )
        .join("") +
      '<small class="foot">Example vault cycle · Stellar</small>';
    if (animate) {
      panel.querySelectorAll("strong").forEach((el) => {
        const end = el.textContent;
        for (let i = 0; i < 8; i++) {
          setTimeout(
            () =>
              (el.textContent =
                i === 7
                  ? end
                  : Array.from({ length: 6 }, () =>
                      Math.random() > 0.5 ? "•" : "×",
                    ).join("")),
            i * 38,
          );
        }
      });
    }
  }

  tabs.forEach((btn) =>
    btn.addEventListener("click", () =>
      show(Number(btn.getAttribute("data-privacy-tab"))),
    ),
  );
  show(0);
})();

// Yield pool card selection
(() => {
  const cards = [...document.querySelectorAll("[data-yield-card]")];
  cards.forEach((card) =>
    card.addEventListener("click", () =>
      cards.forEach((c) => c.classList.toggle("active", c === card)),
    ),
  );
})();

// Hero entrance, smooth mobile-safe scroll reveals, and FAQ accordion
(() => {
  const q = (s) => document.querySelector(s),
    all = (s) => [...document.querySelectorAll(s)];
  history.scrollRestoration = "manual";
  if (!location.hash) scrollTo(0, 0);

  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const isMobile = matchMedia("(max-width: 760px), (pointer: coarse)").matches;

  if (!reduce) {
    const anim = (a, from, t = 0, ms = 520) =>
      a &&
      a.animate(
        [from, { opacity: 1, transform: "none", clipPath: "inset(0 0 0 0)" }],
        {
          duration: ms,
          delay: t + 80,
          easing: "cubic-bezier(.2,.72,.22,1)",
          fill: "backwards",
        },
      );
    anim(q("header"), { opacity: 0 }, 0, 380);
    [
      q("h1 span"),
      q("h1 i"),
      q("main p"),
      ...all(".actions>*"),
      q(".sample"),
    ].forEach((a, j) =>
      anim(
        a,
        j < 2
          ? { clipPath: "inset(0 100% 0 0)" }
          : { opacity: 0, transform: "translateX(-12px)" },
        [50, 180, 310, 410, 470, 540][j] || 540,
        j < 2 ? 720 : 460,
      ),
    );

    function lift(el) {
      const distance = innerWidth < 761 ? 76 : 92;
      el.animate(
        [
          {
            opacity: 0,
            transform: "translateY(" + distance + "px)",
          },
          { opacity: 1, transform: "translateY(0)" },
        ],
        {
          duration: 780,
          easing: "cubic-bezier(.18,.75,.22,1)",
        },
      );
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const el = entry.target;
          observer.unobserve(el);
          el.style.opacity = "";
          lift(el);
          if (el.matches(".device")) {
            all(".phone>*").forEach((a, j) =>
              a.animate(
                [
                  { opacity: 0, transform: "translateY(14px)" },
                  { opacity: 1, transform: "none" },
                ],
                {
                  duration: 480,
                  delay: 320 + j * 65,
                  fill: "backwards",
                  easing: "ease-out",
                },
              ),
            );
          }
        }
      },
      { rootMargin: "0px 0px -4% 0px" },
    );

    all(
      "#privacy > div,#how .quiet,#how article,#yield .quiet,#yield .row > div,#cases .quiet,#cases .row > div,#cases form,#faq .quiet,#faq > div,.end,footer",
    ).forEach((el) => {
      el.style.opacity = "0";
      observer.observe(el);
    });
  }

  const items = all("details");
  function flip(el) {
    const closed = !el.open;
    el.open = true;
    const body = el.querySelector(".more-body") || el.querySelector("p");
    if (!body) {
      el.open = closed;
      return;
    }
    const h = body.scrollHeight + "px";
    const motion = body.animate(
      [
        { height: "0px", opacity: 0 },
        { height: h, opacity: 1 },
      ],
      {
        duration: closed ? 280 : 200,
        direction: closed ? "normal" : "reverse",
        easing: "ease-out",
      },
    );
    motion.onfinish = () => (el.open = closed);
  }
  items.forEach((el) => {
    const summary = el.querySelector("summary");
    if (!summary) return;
    summary.onclick = (e) => {
      e.preventDefault();
      flip(el);
    };
  });
})();

for (const button of document.querySelectorAll("[data-launch]")) {
  button.addEventListener("click", () => {
    location.assign(location.protocol === "file:" ? "preview/index.html" : "/app");
  });
}
