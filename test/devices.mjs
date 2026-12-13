import { chromium, firefox, webkit } from "playwright";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
mkdirSync("artifacts", { recursive: true });
const base = process.env.BASE_URL || "http://localhost:3891";
const screens = [
  [320, 568],
  [360, 800],
  [390, 844],
  [430, 932],
  [667, 375],
  [768, 1024],
  [1024, 768],
  [1440, 900],
  [1920, 1080],
];
const failed = [];
await Promise.all(
  [chromium, firefox, webkit].map(async (engine) => {
    const browser = await engine.launch(
      engine === chromium ? { channel: "chrome" } : {},
    );
    try {
      for (const [width, height] of screens) {
        const name = engine.name() + "-" + width;
        const p = await browser.newPage({
          viewport: { width, height },
          hasTouch: width < 1000,
          isMobile: width < 1000 && engine !== firefox,
        });
        p.on("pageerror", (e) => failed.push([name, e.message]));
        p.setDefaultTimeout(12000);
        try {
          await p.goto(base + "/sansynx", { waitUntil: "domcontentloaded" });
          await p.waitForSelector("#user:visible");
          await p.evaluate(() => document.fonts.ready);
          await p.waitForTimeout(290);
          const check = async (selector) => {
            const layout = await p.evaluate((s) => {
              const root = document.querySelector(s);
              const rect = root.getBoundingClientRect();
              return [
                document.documentElement.scrollWidth,
                root.scrollWidth - root.clientWidth,
                Math.floor(rect.left),
                Math.ceil(rect.right),
              ];
            }, selector);
            assert.ok(
              layout[0] <= width &&
                layout[1] <= 1 &&
                layout[2] >= -1 &&
                layout[3] <= width + 1,
              selector + " " + layout,
            );
          };
          await check("body");
          await check("#filters");
          await check(".metrics");
          await check("footer");
          await p.click('[data-filter="open"]');
          await p.selectOption("#sort", "oldest");
          assert.ok(
            (await p.locator("#rows .status").allTextContents()).every(
              (v) => v === "open",
            ),
          );
          await p.evaluate(() =>
            window.scrollTo({ top: 0, behavior: "instant" }),
          );
          if ([320, 390, 768, 1440].includes(width))
            await p.screenshot({ path: "artifacts/" + name + ".png" });
          for (const [trigger, id] of [
            [".help", "#about"],
            ["#share", "#sharing"],
            [".all", "#repositories"],
          ]) {
            await p.click(trigger);
            await p.waitForSelector(id + "[open]");
            if (id === "#sharing") await p.waitForSelector("#download[href]");
            await check(id);
            await p.click(id + " .close");
          }
          console.log(name, "ok");
        } catch (e) {
          failed.push([name, e.message.slice(0, 195)]);
        } finally {
          await p.close();
        }
      }
    } finally {
      await browser.close();
    }
  }),
);
assert.deepEqual(failed, []);
