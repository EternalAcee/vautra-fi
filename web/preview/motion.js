let observer;

export function motion() {
  observer?.disconnect();
  const reduce = matchMedia("(prefers-reduced-motion:reduce)").matches;
  // Never flash or unmount onboarding / Activity / Yield pages.
  if (
    document.querySelector(".intro") ||
    /^(Activity|Yield)/.test(window.route)
  )
    return;

  const all = (s) => Array.from(document.querySelectorAll(s));
  const isMobile =
    matchMedia("(pointer: coarse)").matches || innerWidth < 761;
  function play(el, j = 0, modal = false) {
    if (!el || reduce) return;
    if (!modal && isMobile) return;
    const start = {
      transform: "translateY(" + (modal ? 14 : 8) + "px)",
      opacity: modal ? 0.98 : 0.96,
    };
    el.getAnimations()
      .filter((a) => a.id === "study")
      .forEach((a) => a.cancel());
    el.animate([start, { transform: "none", opacity: 1 }], {
      id: "study",
      duration: modal ? 260 : 200,
      delay: Math.min(j, 4) * 20,
      easing: "cubic-bezier(.18,.78,.22,1)",
      fill: "backwards",
    });
  }

  function show(d) {
    play(d, 0, true);
  }

  if (document.querySelector("#sheet")) {
    window.riseSheet = play;
    return;
  }

  observer = new MutationObserver((list) => {
    const d = document.querySelector("dialog[open]");
    if (d && list.some((m) => m.target === d)) show(d);
  });
  observer.observe(document.body, {
    attributes: true,
    attributeFilter: ["open"],
    subtree: true,
  });
}
