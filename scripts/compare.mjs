import { chromium } from "playwright-core";
import { PNG } from "pngjs";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import assert from "node:assert/strict";
await mkdir("work", { recursive: true });
const browser = await chromium.launch({ channel: "chrome", headless: true });
const base = "http://127.0.0.1:4173/";
const reference = await readFile("../vautra-complete.html", "utf8");
const errors = [];
const mismatches = [];
try {
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
    [1024, 768],
    [820, 1180],
    [768, 1024],
    [320, 650],
  ]) {
    const context = await browser.newContext({
      viewport: { width, height },
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();
    const ref = await context.newPage();
    for (const tab of [page, ref])
      tab.on("pageerror", (error) => errors.push(error.message));
    await ref.route("**/approved.html", (r) =>
      r.fulfill({ body: reference, contentType: "text/html" }),
    );
    await ref.route("**/stellar-ridge.png", (r) =>
      r.fulfill({ path: "../stellar-ridge.png", contentType: "image/png" }),
    );
    await Promise.all([page.goto(base), ref.goto(base + "approved.html")]);
    const original = ref.frames()[1];
    const calc = async (frame) =>
      frame.evaluate(() => [
        document.documentElement.scrollWidth,
        document.documentElement.scrollHeight,
        ...Array.from(
          document.querySelectorAll(
            "header,h1,main,p,.sample,#privacy,.visual,#how,#cases,.phone,#faq,.end,footer",
          ),
        ).map((el) => [
          el.tagName,
          ...["x", "y", "width", "height"].map(
            (k) => el.getBoundingClientRect()[k],
          ),
        ]),
      ]);
    const settle = async (f) =>
      f.evaluate(async () => {
        await new Promise((resolve) =>
          requestAnimationFrame(() =>
            requestAnimationFrame(() => setTimeout(resolve, 65)),
          ),
        );
        document.getAnimations().forEach((a) => a.finish());
      });
    const move = async (f, y) => {
      await f.evaluate(
        (y) => window.scrollTo({ top: y, behavior: "instant" }),
        y,
      );
      await settle(f);
    };
    await Promise.all([settle(original), settle(page)]);
    const [a, b] = await Promise.all([calc(original), calc(page)]);
    console.log(
      "width",
      width,
      "document",
      a.slice(0, 2),
      b.slice(0, 2),
      "layout diffs",
      a
        .map((v, i) =>
          JSON.stringify(v) === JSON.stringify(b[i]) ? null : [v, b[i]],
        )
        .filter(Boolean)
        .slice(0, 3),
    );
    if (JSON.stringify(a) !== JSON.stringify(b))
      mismatches.push({ width, layout: true });
    if (width === 1440 || width === 390) {
      for (let y = 0; y < a[1]; y += height) {
        await Promise.all([move(page, y), move(original, y)]);
        const [aa, bb] = await Promise.all([
          ref.screenshot(),
          page.screenshot(),
        ]);
        const left = PNG.sync.read(aa).data,
          right = PNG.sync.read(bb).data;
        let count = 0,
          lo = height,
          hi = 0;
        for (let j = 0; j < left.length; j += 4)
          if (!left.subarray(j, j + 4).equals(right.subarray(j, j + 4))) {
            count++;
            const row = Math.floor(j / (4 * width));
            lo = Math.min(row, lo);
            hi = Math.max(row, hi);
          }
        console.log("scroll", y, "diff pixels", count, count ? [lo, hi] : "");
        if (count) mismatches.push({ width, y, count });
        await writeFile("work/current-" + width + "-" + y + ".png", bb);
        if (count) await writeFile("work/ref-" + width + "-" + y + ".png", aa);
      }
    }
    await context.close();
  }
  console.log("errors", errors);
  assert.equal(errors.length, 0);
  assert.deepEqual(mismatches, []);
} finally {
  await browser.close();
}
