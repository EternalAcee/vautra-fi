const loan = document.getElementById("loan");
function updateLoan() {
  const value = loan.value + " USDC";
  loan.setAttribute("aria-valuetext", value);
  for (const output of document.querySelectorAll("#cases output, [data-loan]"))
    output.textContent = value;
}
loan.addEventListener("input", updateLoan);
updateLoan();

(() => {
  const q = (s) => document.querySelector(s),
    all = (s) => [...document.querySelectorAll(s)];
  history.scrollRestoration = "manual";
  if (!location.hash) scrollTo(0, 0);
  const anim = (a, from, t = 0, ms = 660) =>
    a.animate(
      [from, { opacity: 1, transform: "none", clipPath: "inset(0 0 0 0)" }],
      {
        duration: ms,
        delay: t + 130,
        easing: "cubic-bezier(.2,.72,.22,1)",
        fill: "backwards",
      },
    );
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  anim(q("header"), { opacity: 0 }, 0, 450);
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
        : { opacity: 0, transform: "translateX(-15px)" },
      [70, 245, 440, 590, 680, 790][j],
      j < 2 ? 920 : 580,
    ),
  );
  const isMobile =
    matchMedia("(pointer: coarse)").matches || innerWidth < 761;
  function lift(el) {
    const distance = isMobile ? 28 : 92;
    el.animate(
      [
        { opacity: 0, transform: "translateY(" + distance + "px)" },
        { opacity: 1, transform: "translateY(0)" },
      ],
      {
        duration: isMobile ? 380 : 820,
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
        if (el.matches(".device") && !isMobile)
          all(".phone>*").forEach((a, j) =>
            a.animate(
              [
                { opacity: 0, filter: "blur(8px)" },
                { opacity: 1, filter: "blur(0px)" },
              ],
              {
                duration: 490,
                delay: 380 + j * 65,
                fill: "backwards",
                easing: "ease-out",
              },
            ),
          );
      }
    },
    { rootMargin: "0px 0px -6% 0px" },
  );
  all(
    "#privacy > div,#how .quiet,#how article,#cases .quiet,#cases .row > div,#cases form,#faq .quiet,#faq > div,.end,footer",
  ).forEach((el) => {
    el.style.opacity = "0";
    observer.observe(el);
  });
  const items = all("details");
  function flip(el) {
    const closed = !el.open;
    el.open = true;
    const kids = [...el.children].filter((node) => node.tagName !== "SUMMARY");
    const target = kids.length === 1 ? kids[0] : el;
    const startH =
      kids.length === 1
        ? "0px"
        : el.querySelector("summary").offsetHeight + "px";
    const endH =
      kids.length === 1 ? target.scrollHeight + "px" : el.scrollHeight + "px";
    if (kids.length > 1) target.style.overflow = "hidden";
    const motion = target.animate(
      kids.length === 1
        ? [
            { height: startH, opacity: 0 },
            { height: endH, opacity: 1 },
          ]
        : [
            { height: startH },
            { height: endH },
          ],
      {
        duration: closed ? 300 : 210,
        direction: closed ? "normal" : "reverse",
        easing: "ease-out",
      },
    );
    motion.onfinish = () => {
      if (kids.length > 1) target.style.overflow = "";
      el.open = closed;
    };
  }
  items.forEach(
    (el) =>
      (el.querySelector("summary").onclick = (e) => {
        e.preventDefault();
        flip(el);
      }),
  );
})();

for (const button of document.querySelectorAll("[data-launch]"))
  button.addEventListener("click", () => {
    location.assign("/app");
  });
