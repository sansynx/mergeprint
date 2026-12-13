import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
mkdirSync("artifacts", { recursive: true });
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({ viewport: { width: 320, height: 750 } });
  const base = process.env.BASE_URL || "http://localhost:3891";
  const name = "W".repeat(39);
  let step = 0;
  await page.route("**/api/*", async (route) => {
    const req = route.request();
    if (req.method() === "GET")
      return route.fulfill({ status: 404, json: { absent: true } });
    if (step++ === 0)
      return route.fulfill({
        status: 202,
        json: { received: 100, total: 10000 },
      });
    if (step === 2) {
      await new Promise((resolve) => setTimeout(resolve, 800));
      return route.fulfill({
        json: {
          login: name,
          avatar: 1,
          rows: [],
          name: "A very long display name for a narrow screen",
          updated: Date.now(),
          ttl: 600000,
        },
      });
    }
    return route.fulfill({
      status: 404,
      json: { error: "GitHub has no public profile for @missingsample." },
    });
  });
  await page.goto(base + "/" + name);
  await page.waitForSelector(".loading");
  await page.waitForFunction(() =>
    document.querySelector("#notice").textContent.includes("10,000"),
  );
  await page.screenshot({ path: "artifacts/loading.png" });
  await page.waitForSelector("#report:visible");
  await page.waitForTimeout(350);
  assert.match(await page.locator("#rows").innerText(), /No external/);
  assert.equal(await page.locator("#user").textContent(), name);
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth),
    320,
  );
  await page.screenshot({ path: "artifacts/empty.png" });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.click(".help");
  assert.equal(
    await page.evaluate(
      () => document.querySelector("#about").getAnimations().length,
    ),
    0,
  );
  await page.keyboard.press("Escape");
  await page.fill("#handle", "missingsample");
  await page.click(".action");
  await page.waitForSelector("#notice.error");
  assert.match(await page.locator("#notice").textContent(), /@missingsample/);
  console.log(
    "Progress, max-length handle, empty report, reduced motion and missing profile passed.",
  );
} finally {
  await browser.close();
}
