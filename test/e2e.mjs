import { chromium } from "playwright";
import { AxeBuilder } from "@axe-core/playwright";
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { stats } from "../public/common.js";

const base = process.env.BASE_URL || "http://localhost:3891";
mkdirSync("artifacts", { recursive: true });
const browser = await chromium.launch({ channel: "chrome" });
const errors = [];
try {
  for (const width of [1440, 390]) {
    const context = await browser.newContext({
      viewport: { width, height: width === 390 ? 844 : 980 },
      permissions: ["clipboard-read", "clipboard-write"],
      isMobile: width === 390,
      hasTouch: width === 390,
    });
    const page = await context.newPage();
    page.on("pageerror", (e) => errors.push(e.message));
    page.setDefaultTimeout(45000);
    await page.goto(base);
    await page.waitForSelector("#user:visible");
    await page.waitForTimeout(300);
    await page.click(".help");
    await page.waitForSelector("#about[open]");
    await page.keyboard.press("Escape");
    await page.keyboard.press("/");
    assert.equal(
      await page.evaluate(() => document.activeElement.id),
      "handle",
    );
    async function submit(value) {
      await page.fill("#handle", value);
      await page.click(".action");
    }
    await submit("https://github.com/name/project");
    await page.waitForSelector("#notice.error");
    for (const login of ["MokiMeow", "sansynx"]) {
      const started = Date.now();
      await submit(
        login === "sansynx" ? "https://github.com/sansynx/" : "mokimeow",
      );
      await page.waitForURL(base + "/" + login);
      await page.waitForFunction(
        (name) => document.querySelector("#user").textContent === name,
        login,
      );
      const elapsed = Date.now() - started;
      const res = await context.request.get(
        base + "/api/" + login.toLowerCase(),
      );
      assert.equal(res.headers()["x-report-cache"], "HIT");
      const profile = await res.json();
      const { counts } = stats(profile.rows);
      assert.equal(await page.locator("#user").textContent(), profile.login);
      await submit("@" + login.toLowerCase());
      await page.waitForFunction(() =>
        document.querySelector("#notice").textContent.includes("0 new credits"),
      );
      await page.waitForTimeout(450);
      console.log(
        width,
        login,
        "search to report",
        elapsed,
        "ms",
        res.headers()["x-report-cache"],
        counts,
      );
      const values = await page.locator(".metrics strong").allTextContents();
      assert.deepEqual(values, Object.values(counts).map(String));
      assert.equal(
        await page.locator("#total").textContent(),
        profile.rows.length + " external PRs",
      );
      await page.evaluate(() => document.fonts.ready);
      await page.waitForFunction(() =>
        [...document.querySelectorAll("#portrait,#leaders img")].every(
          (i) => i.complete && i.naturalWidth > 0,
        ),
      );
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth),
        width,
      );
      await page.screenshot({
        path: "artifacts/" + login + "-" + width + ".png",
        fullPage: true,
      });
      const { violations } = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();
      for (const v of violations)
        errors.push([v.id, v.nodes[0].target, v.nodes[0].failureSummary]);
      await page.selectOption("#period", "12");
      assert.equal(await page.locator(".bar").count(), 12);
      const sum = (await page.locator(".bar small").allTextContents()).reduce(
        (s, t) => s + Number(t.match(/· (\d+)/)[1]),
        0,
      );
      const now = new Date();
      const cutoff = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11, 1);
      assert.equal(
        sum,
        profile.rows.filter(
          (r) => r.state === "merged" && Date.parse(r.date) >= cutoff,
        ).length,
      );
      await page.locator(".bar").last().focus();
      assert.ok(await page.locator(".bar small").last().isVisible());
      await page.selectOption("#period", "24");
      assert.equal(await page.locator(".bar").count(), 24);
      await page.click(".all");
      assert.equal(
        await page.locator("#repoList a").count(),
        counts.repositories,
      );
      await page.click("#repositories .close");
      for (const status of ["all", "open", "closed", "merged"]) {
        await page.click("[data-filter=" + status + "]");
        const visible = await page.locator("#rows .status").allTextContents();
        assert.equal(
          visible.length,
          Math.min(10, counts[status] ?? profile.total),
        );
        assert.ok(visible.every((v) => status === "all" || v === status));
        for (const order of ["oldest", "latest"]) {
          await page.selectOption("#sort", order);
          const sorted = profile.rows.filter(
            (r) => status === "all" || r.state === status,
          );
          if (order === "oldest") sorted.reverse();
          const links = await page
            .locator("#rows a")
            .evaluateAll((links) => links.map((a) => a.href));
          assert.deepEqual(
            links,
            sorted
              .slice(0, 10)
              .map((r) => "https://github.com/" + r.repo + "/pull/" + r.number),
          );
        }
      }
      await page.click('[data-move="1"]');
      assert.match(await page.locator("#pages span").textContent(), /^11–/);
      await page.click("#share");
      await page.waitForFunction(
        () => document.querySelector("#card").naturalWidth === 1200,
      );
      for (const theme of ["orbit", "weave", "summit"]) {
        await page.click("[data-theme=" + theme + "]");
        await page.waitForSelector("#download[href]");
        assert.ok(
          (await page.locator("#card").getAttribute("src")).includes(theme),
        );
        await page.click("#copy");
        const link = await page.evaluate(() => navigator.clipboard.readText());
        assert.equal(
          link,
          base + "/" + login + (theme === "summit" ? "" : "?style=" + theme),
        );
        const html = await (await context.request.get(link)).text();
        assert.ok(
          html.includes(
            'property="og:image" content="' +
              base +
              "/card/" +
              login +
              ".png?style=" +
              theme,
          ),
        );
      }
      await page.click("#copy");
      assert.equal(
        await page.evaluate(() => navigator.clipboard.readText()),
        base + "/" + login,
      );
      const [download] = await Promise.all([
        page.waitForEvent("download"),
        page.click("#download"),
      ]);
      const target = "artifacts/" + download.suggestedFilename();
      await download.saveAs(target);
      const png = readFileSync(target);
      assert.equal(png.readUInt32BE(16), 1200);
      assert.equal(png.readUInt32BE(20), 630);
      await page.click("#sharing .close");
      await page.evaluate(() => window.scrollTo(0, 0));
    }
    await page.goBack();
    await page.waitForFunction(
      () => document.querySelector("#user").textContent === "MokiMeow",
    );
    await context.close();
  }
  console.log("Browser and accessibility findings", errors);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
