const stage = document.documentElement,
  canvas = document.querySelector("canvas"),
  ctx = canvas.getContext("2d"),
  filter = document.getElementById("water"),
  SECTION_SEL = ".hero-stage, #landing > section, #landing > .end, #landing > footer";

let raf = 0,
  waves = [],
  activeTarget = null;

const map = document.createElement("canvas");
map.width = map.height = 256;
const g = map.getContext("2d"),
  pixels = g.createImageData(256, 256);
for (let i = 0; i < 65536; i++) {
  const x = ((i % 256) - 127.5) / 128,
    y = ((i >> 8) - 127.5) / 128,
    r = Math.hypot(x, y),
    v = (r - 0.74) * 12;
  const f = (120 * Math.sin(v * 2) * Math.exp(-v * v * 0.55)) / (r || 1);
  pixels.data.set([128 + x * f, 128 + y * f, 128, 255], i * 4);
}
g.putImageData(pixels, 0, 0);
const url = map.toDataURL();

function setTarget(el) {
  if (activeTarget && activeTarget !== el) {
    activeTarget.style.filter = "none";
  }
  activeTarget = el;
}

function rebuild() {
  if (!waves.length || !activeTarget) {
    if (activeTarget) activeTarget.style.filter = "none";
    filter.innerHTML = "";
    return;
  }
  filter.innerHTML =
    '<feFlood flood-color="#808080" result="gray"/>' +
    waves
      .map(
        (w, i) =>
          '<feImage href="' +
          url +
          '" preserveAspectRatio="none" result="wave' +
          i +
          '"/><feComposite in="wave' +
          i +
          '" in2="gray" operator="over" result="field' +
          i +
          '"/><feDisplacementMap in="' +
          (i ? "dist" + (i - 1) : "SourceGraphic") +
          '" in2="field' +
          i +
          '" xChannelSelector="R" yChannelSelector="G" result="dist' +
          i +
          '"/>',
      )
      .join("");
  waves.forEach((w, i) => {
    w.img = filter.children[i * 3 + 1];
    w.dist = filter.children[i * 3 + 3];
  });
  activeTarget.style.filter = "url(#water)";
}

function splash(x, y, el) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const target =
    (el && el.closest && el.closest(SECTION_SEL)) ||
    document.querySelector(".hero-stage");
  if (!target) return;
  if (activeTarget !== target) {
    waves = [];
    setTarget(target);
  }
  waves.push({ x, y, start: performance.now() });
  if (waves.length > 4) waves.shift();
  rebuild();
  if (!raf) raf = requestAnimationFrame(draw);
}

function draw(now) {
  const n = waves.length;
  waves = waves.filter((w) => now - w.start < 850);
  if (n !== waves.length) rebuild();
  if (
    canvas.width !== stage.clientWidth ||
    canvas.height !== stage.clientHeight
  ) {
    canvas.width = stage.clientWidth;
    canvas.height = stage.clientHeight;
  }
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const rect = activeTarget ? activeTarget.getBoundingClientRect() : { left: 0, top: 0 };

  for (const w of waves) {
    const t = Math.max(0, (now - w.start) / 850),
      a = (1 - t) ** 1.5,
      r = 8 + (canvas.width < 600 ? 118 : 174) * (1 - (1 - t) ** 2),
      x = w.x,
      y = w.y;

    if (w.img && w.dist) {
      w.img.setAttribute("x", x - rect.left - r);
      w.img.setAttribute("y", y - rect.top - r);
      w.img.setAttribute("width", r * 2);
      w.img.setAttribute("height", r * 2);
      w.dist.setAttribute("scale", 34 * a);
    }

    const ring = r * 0.74;
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, ring * 1.1);
    for (const [p, c] of [
      [0, "transparent"],
      [0.76, "transparent"],
      [0.85, "#10090055"],
      [0.897, "#fff4d6ad"],
      [0.93, "#ff98533d"],
      [1, "transparent"],
    ])
      gradient.addColorStop(p, c);
    ctx.globalAlpha = a;
    ctx.fillStyle = gradient;
    ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  raf = waves.length ? requestAnimationFrame(draw) : 0;
}

function connect(win) {
  let start;
  win.addEventListener(
    "pointerdown",
    (e) => {
      if (e.button === 0)
        start = [
          e.clientX,
          e.clientY,
          e.pointerId,
          performance.now(),
          window.scrollY,
        ];
    },
    { capture: true },
  );
  win.addEventListener("pointercancel", () => (start = null));
  win.addEventListener(
    "pointerup",
    (e) => {
      if (
        !start ||
        start[2] !== e.pointerId ||
        Math.hypot(e.clientX - start[0], e.clientY - start[1]) > 8 ||
        performance.now() - start[3] > 500 ||
        start[4] !== window.scrollY ||
        e.target.matches("input")
      )
        return;
      splash(e.clientX, e.clientY, e.target);
      start = null;
    },
    { capture: true },
  );
}

connect(window);
