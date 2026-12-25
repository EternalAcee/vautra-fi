import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome", headless: true });
const base = "http://127.0.0.1:4173/";
const errors = [];
try {
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
  ]) {
    const page = await browser.newPage({
      viewport: { width, height },
      hasTouch: width === 390,
    });
    page.setDefaultTimeout(6000);
    page.on("pageerror", (err) => {
      errors.push(err.message);
      console.log("error", err.message);
    });
    page.on("response", (r) => {
      if (r.status() > 399) errors.push(r.url());
    });
    await page.goto(base);
    const events = await page.evaluate(() =>
      document
        .getAnimations()
        .map((a) => [a.effect.target.tagName, a.effect.getTiming().duration]),
    );
    console.log(width, events);
    await page.waitForTimeout(1600);
    if (width === 390) await page.touchscreen.tap(105, 210);
    else await page.mouse.click(440, 195);
    await page.waitForSelector("#water feDisplacementMap", {
      state: "attached",
    });
    await page.locator(".actions a").click();
    await page.waitForTimeout(1500);
    const vis = page.frameLocator("#privacy iframe");
    await vis.locator("button").last().click();
    await page.waitForTimeout(360);
    assert.equal(
      await vis.locator("section span").first().innerText(),
      "1,000 USDC",
    );
    await vis.locator("button").first().click();
    await page.waitForTimeout(370);
    assert.equal(
      await vis.locator("section span").first().innerText(),
      "Hidden",
    );
    await page.locator("#loan").press("End");
    assert.deepEqual(
      await page.locator("output,[data-loan]").allInnerTexts(),
      Array(4).fill("500 USDC"),
    );
    await page.locator("#loan").press("Home");
    assert.deepEqual(
      await page.locator("output,[data-loan]").allInnerTexts(),
      Array(4).fill("0 USDC"),
    );
    await page.locator("summary").nth(1).click();
    await page.waitForTimeout(450);
    assert.equal(await page.locator("details").nth(1).getAttribute("open"), "");
    await page.locator("summary").nth(1).click();
    await page.waitForTimeout(360);
    assert.equal(
      await page.locator("details").nth(1).getAttribute("open"),
      null,
    );
    console.log(width, "landing checks passed");
    await page.locator(width === 390 ? ".end button" : ".ghost").click();
    await page.waitForURL("**/app/");
    await page.locator("#enter:enabled").waitFor();
    await page.goto(base + "preview/index.html");
    const app = page.frameLocator("iframe");
    for (let i = 0; i < 4; i++) {
      await app.locator(".intro .cta").click();
      await page.waitForTimeout(270);
    }
    await app.locator(".choice").first().click();
    await app.locator(".actions a").first().click();
    for (const [k, val] of [
      ["Deposit", "400"],
      ["Borrow", "150"],
      ["Repay", null],
      ["Withdraw", "400"],
    ]) {
      await app.locator(".tabs button.active").filter({ hasText: k }).waitFor();
      if (val) await app.locator("#amount").fill(val);
      await app.locator("#action").click();
      await app.locator("#sheet .cta").click();
      await app.locator("#sheet .cta").click();
      await app.locator("#sheet .successTitle").waitFor();
      await app.locator("#sheet .cta").click();
    }
    const pos = await page.evaluate(() => window.pos);
    assert.deepEqual(
      [pos.wallet, pos.coll, pos.debt, pos.logs.length],
      [62000, 0, 0, 4],
    );
    console.log(width, "approved simulation complete");
    await page.close();
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
