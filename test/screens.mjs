import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
mkdirSync("artifacts", { recursive: true });
const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage();
page.on("pageerror", console.error);
page.on("requestfailed", (req) => console.error(req.url(), req.failure()));
for (const width of [1440, 390, 768, 320]) {
  await page.setViewportSize({ width, height: 950 });
  await page.goto(
    (process.env.BASE_URL || "http://localhost:3891") +
      "/" +
      (width === 390 ? "MokiMeow" : ""),
  );
  await page.waitForSelector(".repo");
  await page.evaluate(() => document.fonts.ready);
  await page.waitForFunction(() =>
    [...document.querySelectorAll("#portrait,#leaders img")].every(
      (i) => i.complete && i.naturalWidth > 0,
    ),
  );
  await page.waitForTimeout(420);
  await page.screenshot({ path: "artifacts/" + width + ".png" });
  for (const id of ["about", "sharing"]) {
    await page.click("[data-dialog=" + id + "]");
    if (id === "sharing") await page.waitForSelector("#download[href]");
    await page.waitForTimeout(260);
    await page.screenshot({ path: "artifacts/" + id + "-" + width + ".png" });
    await page.keyboard.press("Escape");
  }
}
await browser.close();
