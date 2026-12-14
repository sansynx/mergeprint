import { chromium } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
const base = process.env.BASE_URL || "http://localhost:3891";
mkdirSync("artifacts", { recursive: true });
const b = await chromium.launch({ channel: "chrome" });
try {
  const page = await b.newPage({
    viewport: { width: 390, height: 844 },
    permissions: ["clipboard-read", "clipboard-write"],
  });
  const profile = base + "/sansynx";
  let original;
  for (const query of ["", "?print=relay", "?print=tide"]) {
    const doc = await page.goto(profile + query);
    await page.click("#share");
    await page.waitForSelector("#download[href]");
    assert.equal(await page.locator("#sharing img").count(), 1);
    assert.equal(await page.locator("[data-print]").count(), 0);
    const preview = await page.locator("#card").getAttribute("src");
    const link = await page.locator("#download").getAttribute("href");
    assert.equal(link, preview + "&size=2x");
    assert.ok(!link.includes("print="));
    const png = await page.request.get(
      base + link + (query ? "&" + query.slice(1) : ""),
    );
    assert.equal(png.status(), 200);
    const bytes = await png.body();
    assert.equal(bytes.readUInt32BE(16), 2400);
    assert.equal(bytes.readUInt32BE(20), 1260);
    if (!query) {
      original = bytes;
      writeFileSync("artifacts/summit-hd.png", bytes);
      await page.screenshot({ path: "artifacts/share-summit.png" });
    } else assert.ok(bytes.equals(original));
    await page.click("#copy");
    assert.equal(
      await page.evaluate(() => navigator.clipboard.readText()),
      profile,
    );
    const og = (await doc.text()).match(
      /property="og:image" content="([^"]+)"/,
    )[1];
    assert.equal(og, base + preview);
  }
  console.log(
    "Single card, HD download, clean share URL and legacy social links passed",
  );
  // Hold the local widget open so a test key cannot start a paid lookup
  if (new URL(base).hostname === "localhost") {
    await page.route("**/api/mergeprint-check-layout-67101", (route) =>
      route.fulfill({ status: 404, json: { absent: true, sitekey: "test" } }),
    );
    await page.addInitScript(() => {
      window.turnstile = {
        render() {
          return "layout";
        },
        remove() {},
      };
    });
  }
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: width === 320 ? 568 : 844 });
    await page.goto(base + "/mergeprint-check-layout-67101");
    await page.waitForSelector("#challenge[open]");
    await page.waitForTimeout(950);
    const box = await page.locator("#challenge").boundingBox();
    assert.ok(Math.abs(box.x + box.width / 2 - width / 2) < 2);
    assert.ok(
      Math.abs(box.y + box.height / 2 - page.viewportSize().height / 2) < 2,
    );
    assert.ok(
      await page
        .locator("#challenge")
        .evaluate((el) =>
          getComputedStyle(el, "::backdrop").backdropFilter.includes("blur"),
        ),
    );
    await page.screenshot({ path: "artifacts/challenge-" + width + ".png" });
    await page.keyboard.press("Escape");
    await page.waitForSelector("#challenge", { state: "hidden" });
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth),
      width,
    );
  }
  console.log("Centered verification, blur and cancellation passed");
} finally {
  await b.close();
}
