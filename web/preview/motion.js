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
  function play(el, j = 0, modal = false) {
    if (!el || reduce) return;
    const start = {
      transform: "translateY(" + (modal ? 18 : 12) + "px)",
      opacity: modal ? 0.98 : 0.95,
    };
    el.getAnimations()
      .filter((a) => a.id === "study")
      .forEach((a) => a.cancel());
    el.animate([start, { transform: "none", opacity: 1 }], {
      id: "study",
      duration: modal ? 380 : 280,
      delay: Math.min(j, 6) * 28,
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
