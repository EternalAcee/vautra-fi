let observer;

export function motion() {
  observer?.disconnect();
  const reduce = matchMedia("(prefers-reduced-motion:reduce)").matches;
  if (document.querySelector(".intro")) return;

  const all = (s) => Array.from(document.querySelectorAll(s));
  const isMobile =
    matchMedia("(pointer: coarse)").matches || innerWidth < 761;

  function play(el, j = 0, modal = false) {
    if (!el || reduce) return;
    const isVault = !!document.querySelector("#home");
    const useBlur = !modal && isVault && !isMobile;
    const start = modal
      ? { transform: "translateY(36px)", opacity: 0 }
      : useBlur
        ? { filter: "blur(9px)", opacity: 0, transform: "scale(.975)" }
        : {
            transform: "translateY(" + (isMobile ? 18 : 26) + "px)",
            opacity: 0,
          };

    el.getAnimations()
      .filter((a) => a.id === "study")
      .forEach((a) => a.cancel());
    el.animate(
      [
        start,
        useBlur
          ? { transform: "none", filter: "none", opacity: 1 }
          : { transform: "none", opacity: 1 },
      ],
      {
        id: "study",
        duration: modal ? 420 : useBlur ? 540 : isMobile ? 420 : 520,
        delay: Math.min(j, 8) * (isMobile ? 40 : 58),
        easing: "cubic-bezier(.18,.78,.22,1)",
        fill: "backwards",
      },
    );
  }

  function show(d) {
    play(d, 0, true);
    Array.from(
      d.querySelectorAll(".receiptLine,.flex,.choice,.go,.funds-row,.funds-cta,.funds-exit"),
    ).forEach((e, j) => play(e, j + 1, false));
  }

  if (document.querySelector("#sheet")) {
    window.riseSheet = play;
    if (window.focusVault) {
      all(".vault-main > h1, .pick, #home article, .info").forEach((el, j) =>
        play(el, j),
      );
    }
    return;
  }

  const replay = () => {
    const d = document.querySelector("dialog[open]");
    if (d) return show(d);
    all(
      ".summary,.actions a,.feature,.stats,.cap,.asset,.earnings,.entry,.activity-guest,.activity-empty,main>h1,#home article,.info,.box,.choice",
    ).forEach((e, j) => play(e, j));
    const active = document.querySelector(".nav .on");
    if (active && !reduce)
      active.animate(
        [{ backgroundColor: "transparent" }, { backgroundColor: "#402719" }],
        { duration: 420, easing: "ease-out" },
      );
  };

  observer = new MutationObserver((list) => {
    const d = document.querySelector("dialog[open]");
    if (d && list.some((m) => m.target === d || m.target === document.body))
      show(d);
    else if (
      list.some(
        (m) =>
          m.target === document.body &&
          m.addedNodes.length &&
          m.addedNodes[0].nodeName !== "DIALOG",
      )
    )
      replay();
  });
  observer.observe(document.body, {
    attributes: true,
    attributeFilter: ["open"],
    childList: true,
    subtree: true,
  });
  replay();
}
