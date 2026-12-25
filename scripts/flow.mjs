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
      isMobile: width === 390,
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
    await page.waitForURL("**/preview/index.html*");
    // The wallet browser must be able to open the app without about:srcdoc.
    const app = page;
    await app.locator(".intro .cta").waitFor();
    assert.equal(page.frames().length, 1);
    for (let i = 0; i < 4; i++) {
      await app.locator(".intro .cta").click();
      await page.waitForTimeout(270);
    }

    await app.locator(".choice").waitFor();
    assert.equal(await app.locator(".choice").count(), 1);
    assert.match(await app.locator(".choice").innerText(), /Varial/);
    assert.equal(await app.locator("input[type=password]").count(), 0);
    assert.equal(await page.evaluate(() => window.pos), null);
    await page.waitForFunction(() => !!window.gate);
    await app.locator(".choice").click();
    await app
      .locator(".box small")
      .filter({ hasText: /browser with Varial/ })
      .waitFor({ timeout: 15000 });
    assert.equal(await page.evaluate(() => window.pos), null);
    await app.locator(".box .skip").click();
    await app.locator("[data-toggle-balance]").click();
    await app.locator('.nav a[href="#Portfolio-guest"]').click();
    await app.locator('.nav a[href="#Activity-guest"]').click();
    await app.locator('.nav a[href="#Home-guest"]').click();
    await app.locator(".actions a").first().click();
    await app.locator(".choice").waitFor();
    assert.equal(page.frames().length, 1);
    console.log(
      width,
      "Approved onboarding, Varial only, no simulated fallback",
    );
    await page.close();
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
