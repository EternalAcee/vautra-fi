let observer;

export function motion() {
  observer?.disconnect();
  const reduce = matchMedia("(prefers-reduced-motion:reduce)").matches;
  if (document.querySelector(".intro")) return;
  const all = (s) => Array.from(document.querySelectorAll(s));
  function play(el, j = 0, modal = false) {
    if (!el || reduce) return;
    const mode = modal ? 0 : qVault() ? 2 : 0;
    function qVault() {
      return !!document.querySelector("#home");
    }
    const start = [
      { transform: "translateY(" + (modal ? 46 : 28) + "px)", opacity: 0 },
      { transform: modal ? "scale(.94)" : "translateX(36px)", opacity: 0 },
      { filter: "blur(9px)", opacity: 0, transform: "scale(.975)" },
    ][mode];
    el.getAnimations()
      .filter((a) => a.id === "study")
      .forEach((a) => a.cancel());
    el.animate([start, { transform: "none", filter: "none", opacity: 1 }], {
      id: "study",
      duration: [550, 400, 590][mode],
      delay: Math.min(j, 8) * [65, 38, 42][mode],
      easing: "cubic-bezier(.18,.78,.22,1)",
      fill: "backwards",
    });
  }
  function show(d) {
    play(d, 0, true);
    Array.from(d.querySelectorAll(".receiptLine,.flex,.choice,.go")).forEach(
      (e, j) => play(e, j + 1),
    );
  }
  if (document.querySelector("#sheet")) {
    window.riseSheet = play;
    if (window.focusVault) play(document.querySelector("#home"));
    return;
  }
  const replay = () => {
    const d = document.querySelector("dialog[open]");
    if (d) return show(d);
    if (/^(Portfolio|Activity)/.test(window.route)) return;
    all(
      ".summary,.actions a,.feature,.stats,.cap,.asset,.entry,main>h1,#home article,.info,.box,.choice",
    ).forEach((e, j) => play(e, j));
    const active = document.querySelector(".nav .on");
    if (active && !reduce)
      active.animate(
        [{ backgroundColor: "transparent" }, { backgroundColor: "#402719" }],
        { duration: 480 },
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
