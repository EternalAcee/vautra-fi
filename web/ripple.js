const frame = document.querySelector("#landing"),
  stage = document.documentElement,
  canvas = document.querySelector("canvas"),
  ctx = canvas.getContext("2d"),
  filter = document.getElementById("water");

let raf = 0,
  waves = [],
  mapUrl = "";

function isMobileViewport() {
  return (
    matchMedia("(pointer: coarse)").matches ||
    matchMedia("(hover: none)").matches ||
    window.innerWidth <= 760
  );
}

function ensureDisplacementMap() {
  if (mapUrl) return mapUrl;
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
  mapUrl = map.toDataURL();
  return mapUrl;
}

function rebuildDesktopFilter() {
  if (isMobileViewport() || !waves.length) {
    frame.style.filter = "none";
    filter.innerHTML = "";
    return;
  }
  const url = ensureDisplacementMap();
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
  frame.style.filter = "url(#water)";
}

function splash(x, y) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  waves.push({ x, y, start: performance.now(), mobile: isMobileViewport() });
  if (waves.length > 4) waves.shift();
  rebuildDesktopFilter();
  if (!raf) raf = requestAnimationFrame(draw);
}

function drawRing(x, y, radius, alpha, thickness) {
  if (radius <= 2 || alpha <= 0.005) return;
  const inner = Math.max(0, radius - thickness);
  const outer = radius + thickness * 0.7;
  const g = ctx.createRadialGradient(x, y, inner, x, y, outer);
  g.addColorStop(0, "transparent");
  g.addColorStop(0.28, "rgba(16, 9, 0, 0.36)");
  g.addColorStop(0.56, "rgba(255, 244, 214, 0.62)");
  g.addColorStop(0.76, "rgba(255, 146, 72, 0.28)");
  g.addColorStop(1, "transparent");
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, outer, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function draw(now) {
  const duration = 900;
  const prevLen = waves.length;
  waves = waves.filter((w) => now - w.start < duration);
  if (prevLen !== waves.length) rebuildDesktopFilter();

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const cw = stage.clientWidth;
  const ch = stage.clientHeight;
  if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(ch * dpr)) {
    canvas.width = Math.round(cw * dpr);
    canvas.height = Math.round(ch * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cw, ch);

  const mobile = isMobileViewport();

  for (const w of waves) {
    const t = Math.max(0, Math.min(1, (now - w.start) / duration));
    const ease = 1 - Math.pow(1 - t, 2.4);
    const fade = Math.pow(1 - t, 1.65);
    const maxR = mobile ? 132 : 176;
    const r = 10 + maxR * ease;
    const x = w.x;
    const y = w.y;

    if (!mobile && w.img && w.dist) {
      w.img.setAttribute("x", x - r);
      w.img.setAttribute("y", y - r + window.scrollY);
      w.img.setAttribute("width", r * 2);
      w.img.setAttribute("height", r * 2);
      w.dist.setAttribute("scale", 34 * fade);
    }

    if (mobile) {
      // Multi-ring liquid water ripple (pure 2D Retina canvas, zero DOM filter blackouts)
      drawRing(x, y, r, fade * 0.9, 14);
      if (t > 0.1) {
        const t2 = (t - 0.1) / 0.9;
        const r2 = 6 + maxR * 0.72 * (1 - Math.pow(1 - t2, 2.2));
        drawRing(x, y, r2, Math.pow(1 - t2, 1.8) * 0.58, 10);
      }
      if (t > 0.22) {
        const t3 = (t - 0.22) / 0.78;
        const r3 = 4 + maxR * 0.45 * (1 - Math.pow(1 - t3, 2.0));
        drawRing(x, y, r3, Math.pow(1 - t3, 2.0) * 0.34, 7);
      }
    } else {
      const ring = r * 0.74;
      const gradient = ctx.createRadialGradient(x, y, 0, x, y, ring * 1.1);
      gradient.addColorStop(0, "transparent");
      gradient.addColorStop(0.76, "transparent");
      gradient.addColorStop(0.85, "#10090055");
      gradient.addColorStop(0.897, "#fff4d6ad");
      gradient.addColorStop(0.93, "#ff98533d");
      gradient.addColorStop(1, "transparent");
      ctx.save();
      ctx.globalAlpha = fade;
      ctx.fillStyle = gradient;
      ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
      ctx.restore();
    }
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
        Math.hypot(e.clientX - start[0], e.clientY - start[1]) > 10 ||
        performance.now() - start[3] > 500 ||
        Math.abs(start[4] - window.scrollY) > 4 ||
        e.target.matches("input")
      )
        return;
      splash(e.clientX, e.clientY);
      start = null;
    },
    { capture: true },
  );
}

connect(window);
