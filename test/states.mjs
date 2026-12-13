import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
mkdirSync("artifacts", { recursive: true });
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({ viewport: { width: 320, height: 750 } });
  const base = process.env.BASE_URL || "http://localhost:3891";
  const name = "W".repeat(39);
  await page.addInitScript(() => {
    window.turnstile = {
      render(element, options) {
        setTimeout(() => options.callback("test"), 100);
        return "widget";
      },
      remove() {},
    };
  });
  let step = 0,
    refreshes = 0;
  await page.route("**/api/*", async (route) => {
    const req = route.request();
    if (req.url().endsWith("/api/updating")) {
      const refresh = req.method() === "POST";
      if (refresh) {
        assert.equal(req.headers()["x-refresh"], "1");
        refreshes++;
      }
      const total = refresh ? 15 : 10;
      const updated = Date.now() - (refresh ? 0 : 2 * 86400000);
      const rows = Array.from({ length: total }, (_, i) => ({
        repo: "org/project",
        number: i + 1,
        state: "open",
        title: "PR " + i,
        date: new Date(updated).toISOString(),
      }));
      return route.fulfill({
        json: {
          login: "updating",
          name: "",
          avatar: 1,
          sitekey: "test",
          updated,
          rows,
          total,
        },
      });
    }
    if (req.url().endsWith("/api/prolific")) {
      const updated = Date.UTC(2024, 7, 15);
      const rows = Array.from({ length: 10000 }, (_, index) => ({
        repo: "org/repo",
        number: 12754 - index,
        state: "merged",
        title: "Contribution " + (12754 - index),
        date: new Date(updated - index * 60000).toISOString(),
      }));
      return route.fulfill({
        json: {
          login: "prolific",
          avatar: 1,
          name: "",
          rows,
          updated,
          total: rows.length,
          available: 12754,
          expiresAt: Date.now() + 86400000,
        },
      });
    }
    if (req.url().endsWith("/api/expiring")) {
      return route.fulfill({
        json: {
          login: "expiring",
          avatar: 1,
          name: "",
          rows: [],
          total: 0,
          updated: Date.now() - 15 * 86400000 + 1000,
          expiresAt: Date.now() + 1000,
        },
      });
    }
    if (req.method() === "GET")
      return route.fulfill({
        status: 404,
        json: { absent: true, sitekey: "test" },
      });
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
          total: 0,
        },
      });
    }
    return route.fulfill({
      status: 404,
      json: { error: "GitHub has no public profile for @missingsample" },
    });
  });
  await page.goto(base + "/" + name);
  await page.waitForSelector(".loading");
  await page.waitForFunction(() =>
    document.querySelector("#notice").textContent.includes("10,000"),
  );
  const dots = page.locator(".feedback .dots");
  assert.equal(await dots.locator("i").count(), 3);
  assert.ok((await dots.boundingBox()).width <= 24);
  await page.screenshot({ path: "artifacts/loading.png" });
  assert.equal(
    await page.evaluate(() =>
      Math.round(
        document.querySelector("footer").getBoundingClientRect().bottom,
      ),
    ),
    750,
  );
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
  await page.goto(base + "/prolific");
  await page.waitForSelector("#coverage:visible");
  assert.match(
    await page.locator("#coverage").innerText(),
    /newest 10,000 of 12,754/,
  );
  const first = page.locator("#rows strong").first();
  assert.equal(await first.textContent(), "Contribution 12754");
  await page.selectOption("#sort", "oldest");
  assert.equal(await first.textContent(), "Contribution 2755");
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth),
    320,
  );
  assert.match(await page.locator(".bar small").last().textContent(), /Aug/);
  await page.goto(base + "/updating");
  await page.waitForSelector("#fresh:visible");
  assert.equal(await page.locator("#total").textContent(), "10 external PRs");
  await page.click("#refresh");
  await page.waitForFunction(
    () => document.querySelector("#total").textContent === "15 external PRs",
  );
  assert.equal(refreshes, 1);
  assert.ok(await page.locator("#fresh").isHidden());
  assert.match(await page.locator("#notice").innerText(), /5 more PRs/);
  await page.goto(base + "/expiring");
  await page.waitForSelector("#report:visible");
  await page.waitForSelector("#report", { state: "hidden" });
  assert.ok(await page.locator("#share").isDisabled());
  assert.match(await page.locator("#notice").innerText(), /expired/);
  await page.goto(base);
  await page.waitForSelector("#welcome:visible");
  assert.ok(await page.locator("#verify").isHidden());
  console.log(
    "Expiry, empty homepage, compact loader, newest 10k, snapshot dates, progress, max-length handle, empty report, reduced motion and missing profile passed",
  );
} finally {
  await browser.close();
}
