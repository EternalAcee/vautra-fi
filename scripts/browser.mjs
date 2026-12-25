import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
mkdirSync("work", { recursive: true });
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
const browser = await chromium.launch({ channel: "chrome", headless: true });
const site = process.argv[2] || "http://127.0.0.1:4173";
const width = Number(process.argv[3] || 390);
let p = await browser.newPage({
  viewport: { width, height: width > 600 ? 900 : 844 },
  hasTouch: width < 600,
  isMobile: width < 600,
});
p.on("pageerror", (err) =>
  console.log("error", err.message.slice(0, 140), err.stack?.slice(0, 200)),
);
p.on("console", (msg) => {
  if (msg.type() === "error") console.log(msg.text().slice(0, 200));
});
p.on("requestfailed", (r) =>
  console.log(r.url().split("?")[0].slice(0, 120), r.failure()),
);
p.setDefaultTimeout(25000);
const pass = randomBytes(24).toString("hex");
const el = (id) => p.locator("#" + id);
async function go(id) {
  await el(id).click();
  await p.waitForFunction(
    () => !document.getElementById("enter").disabled,
    null,
    { timeout: 160000 },
  );
  const status = await el("status").textContent();
  console.log(
    id,
    status,
    await el("public").textContent(),
    await el("balance").textContent(),
  );
  if (await el("status").evaluate((e) => e.classList.contains("error")))
    throw Error(status);
  assert.equal(
    await p.evaluate(() => document.documentElement.scrollWidth > innerWidth),
    false,
  );
}
try {
  await p.goto(site + "/app/");
  await p.screenshot({ path: "work/start" + width + ".png" });
  console.log("isolated", await p.evaluate(() => crossOriginIsolated));
  await el("password").fill(pass);
  await go("enter");
  await go("activate");
  await go("fund");
  await el("amount").fill("0.25");
  await go("send");
  await el("lock").click();
  await p.waitForLoadState("domcontentloaded");
  await el("password").fill(pass);
  await go("enter");
  await go("refresh");
  assert.equal(await el("balance").textContent(), "0.25");
  await p.screenshot({ path: "work/balance" + width + ".png", fullPage: true });
  // Move the encrypted snapshot to a fresh, isolated browser context.
  const original = await el("address").textContent();
  const download = p.waitForEvent("download");
  await el("backup").click();
  const file = await (await download).path();
  const next = await browser.newPage({
    viewport: { width, height: 844 },
    hasTouch: width < 600,
    isMobile: width < 600,
  });
  await next.goto(site + "/app/");
  await next.locator("#enter:enabled").waitFor();
  await next.locator("#file").setInputFiles(file);
  await next.getByText("Restore your wallet").waitFor();
  p = next;
  await el("password").fill(pass);
  await go("enter");
  await go("refresh");
  assert.equal(await el("address").textContent(), original);
  assert.equal(await el("balance").textContent(), "0.25");
  console.log("Encrypted recovery verified");
  await el("withdraw").click();
  await el("max").click();
  await go("send");
  assert.equal(await el("balance").textContent(), "0.00");
  assert.equal(await el("public").textContent(), "1.00 USDC");
  console.log(
    "PASS",
    width,
    await p.locator("#receipts a").evaluateAll((as) => as.map((a) => a.href)),
  );
} finally {
  await p
    .screenshot({ path: "work/end" + width + ".png", fullPage: true })
    .catch(() => {});
  await browser.close();
}
