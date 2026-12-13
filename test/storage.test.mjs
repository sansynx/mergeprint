import { test } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { setTimeout as pause } from "node:timers/promises";

test("snapshot lifetime, alarms, verification, concurrency and spending limits", async (t) => {
  // Only the test worker can backdate a report or inspect its SQLite table
  const bundle = await build({
    stdin: {
      contents: `
    import {ReportStore} from "./store.mjs";
    export class TestStore extends ReportStore {
      async age(remaining){
        const meta=this.get("meta");
        this.sql.exec("DELETE FROM objects WHERE k='error'");
        this.set("meta",{...meta,updated:Date.now()-15*86400000+remaining});
        await this.cleanup();
      }
      async inspect(){
        return {alarm:await this.ctx.storage.getAlarm(),tables:this.sql.exec("SELECT name FROM sqlite_master WHERE name='objects'").toArray().length};
      }
    }
    export default {async fetch(req,env) {
      const url=new URL(req.url);
      const store=env.REPORTS.getByName("profile:"+url.pathname);
      if(url.searchParams.has("age")) await store.age(Number(url.searchParams.get("age")));
      if(url.searchParams.has("inspect")) return Response.json(await store.inspect());
      return store.fetch(req);
    }}
  `,
      resolveDir: process.cwd(),
    },
    bundle: true,
    format: "esm",
    external: ["cloudflare:workers"],
    write: false,
  });
  let scrapes = 0,
    total = 10;
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      modules: true,
      script: bundle.outputFiles[0].text,
      compatibilityDate: "2026-12-08",
      durableObjects: { REPORTS: { className: "TestStore", useSQLite: true } },
      bindings: {
        PER_CLIENT: "1",
        PER_DAY: "6",
        TURNSTILE_SECRET: "test",
        TURNSTILE_HOST: "unit.example",
        CONTEXT_DEV_API_KEY: "test",
      },
      outboundService: async (req) => {
        const data = await req.json();
        if (new URL(req.url).hostname === "challenges.cloudflare.com") {
          await pause(70);
          return Response.json({
            success: true,
            action: "report",
            hostname: "unit.example",
            cdata: data.response,
          });
        }
        scrapes++;
        const value = data.url.includes("users/")
          ? { login: "dev", type: "User", id: 5 }
          : {
              total_count: total,
              incomplete_results: total === 16,
              items: Array.from({ length: total }, (_, i) => ({
                user: { login: "dev" },
                html_url: "https://github.com/other/project/pull/" + (i + 1),
                pull_request: { merged_at: null },
                state: "open",
                title: "PR " + i,
                created_at: new Date(Date.UTC(2025, 0, i + 1)).toISOString(),
              })),
            };
        return Response.json({
          bytes: {
            data: {
              base64: Buffer.from(JSON.stringify(value)).toString("base64"),
            },
          },
        });
      },
    }),
  );
  t.after(() => mf.dispose());
  const get = (path) => mf.dispatchFetch("https://store/" + path);
  const post = (name, token = "", client = "a", refresh = false) =>
    mf.dispatchFetch("https://store/" + name, {
      method: "POST",
      headers: {
        "X-Turnstile": token,
        "X-Client": client,
        "X-Refresh": refresh ? "1" : "0",
      },
    });
  assert.equal((await get("dev")).status, 404);
  assert.equal((await post("dev")).status, 403);
  assert.equal((await post("dev", "other")).status, 403);
  assert.equal(scrapes, 0);
  assert.equal((await (await get("dev?inspect")).json()).tables, 0);
  const attempts = await Promise.all([post("dev", "dev"), post("dev", "dev")]);
  assert.deepEqual(attempts.map((r) => r.status).sort(), [200, 202]);
  const saved = await attempts.find((r) => r.status === 200).json();
  assert.equal(saved.expiresAt - saved.updated, 15 * 86400000);
  assert.equal(
    (await (await get("dev?inspect")).json()).alarm,
    saved.expiresAt,
  );
  assert.equal((await post("second", "second")).status, 429);
  assert.equal(saved.total, 10);
  assert.equal(
    (await post("dev", "dev", "b", true)).headers.get("x-report-cache"),
    "HIT",
  );
  assert.equal((await post("dev")).headers.get("x-report-cache"), "HIT");
  assert.equal(
    (await (await get("dev?meta")).json()).expiresAt,
    saved.expiresAt,
  );
  assert.equal(scrapes, 2);
  const age = () => get("dev?age=" + 13 * 86400000);
  await age();
  assert.equal((await post("dev", "", "b", true)).status, 403);
  total = 15;
  const updated = await (await post("dev", "dev", "b", true)).json();
  assert.equal(updated.total, 15);
  assert.equal(updated.counts.open, 15);
  assert.equal((await (await get("dev")).json()).rows.length, 15);
  assert.equal(scrapes, 4);
  await age();
  total = 16;
  assert.equal((await post("dev", "dev", "c", true)).status, 503);
  assert.equal((await (await get("dev")).json()).total, 15);
  assert.equal((await post("third", "third", "d")).status, 429);
  assert.equal(scrapes, 6);
  assert.equal((await get("dev?age=600")).status, 200);
  await pause(1500);
  assert.deepEqual(await (await get("dev?inspect")).json(), {
    alarm: null,
    tables: 0,
  });
  assert.equal((await get("dev?meta")).status, 404);
  assert.equal((await get("dev")).status, 404);
  assert.equal((await post("dev")).status, 403);
  assert.equal(scrapes, 6);
});
