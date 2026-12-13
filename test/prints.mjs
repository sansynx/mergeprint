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
  await page.goto(base + "/sansynx");
  await page.click("#share");
  const sizes = new Set();
  for (const name of ["relay", "tide", "summit"]) {
    await page.click('[data-print="' + name + '"]');
    await page.waitForSelector("#download[href]");
    const link = await page.locator("#download").getAttribute("href");
    assert.ok(link.includes("print=" + name));
    const png = await page.request.get(base + link);
    assert.equal(png.status(), 200);
    const bytes = await png.body();
    sizes.add(bytes.length);
    assert.equal(bytes.readUInt32BE(16), 2400);
    assert.equal(bytes.readUInt32BE(20), 1260);
    writeFileSync("artifacts/" + name + "-hd.png", bytes);
    await page.click("#copy");
    const shared = await page.evaluate(() => navigator.clipboard.readText());
    assert.equal(
      shared,
      base + "/sansynx" + (name === "summit" ? "" : "?print=" + name),
    );
    const doc = await (await page.request.get(shared)).text();
    const og = doc
      .match(/property="og:image" content="([^"]+)"/)[1]
      .replaceAll("&amp;", "&");
    assert.equal(new URL(og).searchParams.get("print") || "summit", name);
    await page.screenshot({ path: "artifacts/share-" + name + ".png" });
  }
  assert.equal(sizes.size, 3);
  console.log(
    "Three distinct HD prints with matching profile links and social images",
  );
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
