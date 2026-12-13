import assert from "node:assert/strict";
import { chromium } from "playwright";

const base = process.env.BASE_URL || "http://localhost:3891";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({ javaScriptEnabled: false });
  const read = async (path) => {
    const response = await page.request.get(base + path);
    assert.equal(response.status(), 200, path);
    return response;
  };
  assert.match(
    await (await read("/robots.txt")).text(),
    /Sitemap: https?:\/\/.+\/sitemap.xml/,
  );
  assert.ok(
    (await (await read("/sitemap.xml")).text()).includes(
      "<loc>" + base + "/</loc>",
    ),
  );
  assert.match(await (await read("/llms.txt")).text(), /15 days/);
  const spec = await (await read("/openapi.json")).json();
  assert.deepEqual(Object.keys(spec.paths["/api/{login}"]), ["get"]);
  for (const path of ["/", "/sansynx", "/MokiMeow"]) {
    const response = await page.goto(base + path);
    assert.equal(response.status(), 200);
    assert.match(response.headers().link, /service-desc/);
    const schema = JSON.parse(
      await page.locator('script[type="application/ld+json"]').textContent(),
    );
    assert.equal(schema.url, base + path);
    assert.equal(schema["@type"], path === "/" ? "WebApplication" : "Report");
    assert.equal(
      await page.locator('link[rel="canonical"]').getAttribute("href"),
      schema.url,
    );
    assert.equal(
      await page.locator('meta[property="og:image"]').getAttribute("content"),
      schema.image,
    );
    assert.equal(
      await page.locator('meta[name="twitter:image"]').getAttribute("content"),
      schema.image,
    );
    const img = await page.request.get(schema.image);
    assert.equal(img.headers()["content-type"], "image/png");
    const buf = await img.body();
    assert.equal(buf.readUInt32BE(16), 1200);
    assert.equal(buf.readUInt32BE(20), 630);
    if (path !== "/") {
      const json = await read(
        await page.locator('link[rel="alternate"]').getAttribute("href"),
      );
      assert.equal(json.headers()["x-report-cache"], "HIT");
      const report = await json.json();
      assert.equal(report.expiresAt - report.updated, 15 * 86400000);
      assert.equal(Date.parse(schema.expires), report.expiresAt);
      assert.ok(
        (await page.locator("noscript").textContent()).includes(
          report.total + " external pull requests",
        ),
      );
    }
  }
  await page.goto(base + "/mergeprint-no-report-fixture-147093");
  assert.match(
    await page.locator('meta[name="robots"]').getAttribute("content"),
    /noindex/,
  );
  console.log(
    "No-JS metadata, canonical URLs, social PNGs, JSON-LD, agent links, robots and sitemap passed.",
  );
} finally {
  await browser.close();
}
