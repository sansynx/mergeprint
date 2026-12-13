import test from "node:test";
import assert from "node:assert/strict";
import { parseLogin, stats, chart, selectRows } from "../public/common.js";
import { summarize, advance, complete } from "../data.mjs";

test("parses profile URLs and rejects repository URLs and malformed usernames", () => {
  for (const input of [
    "https://www.github.com/A-b/?tab=overview",
    " github.com/a-B ",
    "@A-b",
    "a-b",
  ])
    assert.equal(parseLogin(input), "a-b");
  for (const input of [
    "a--b",
    "a-",
    "-",
    "",
    "github.com/example/project",
    "example.com/a-b",
    "a".repeat(40),
  ])
    assert.equal(parseLogin(input), null);
});
const pr = (n, owner = "other") => ({
  html_url: "https://github.com/" + owner + "/repo/pull/" + n,
  user: { login: "Example" },
  title: "PR " + n,
  created_at: new Date(1730000000000 - n * 1000).toISOString(),
  state: "open",
  pull_request: { merged_at: null },
});
test("ignores self-owned and duplicate contributions, splits open, merged and closed correctly", () => {
  const rows = summarize("example", [
    pr(1, "EXAMPLE"),
    pr(2),
    pr(2),
    { ...pr(3), state: "closed" },
    {
      ...pr(4, "org"),
      state: "closed",
      pull_request: { merged_at: "2025-01-01T00:00:00Z" },
    },
  ]);
  assert.deepEqual(stats(rows).counts, {
    merged: 1,
    closed: 1,
    open: 1,
    repositories: 2,
  });
  assert.deepEqual(stats(rows).repos, [
    ["other/repo", 2],
    ["org/repo", 1],
  ]);
});
test("graph counts UTC merge dates at boundaries across years and leap days", () => {
  const rows = [
    "2023-12-31T23:59:59Z",
    "2024-01-01T00:00:00Z",
    "2024-02-29T14:00:00Z",
    "2024-06-01T12:01:01Z",
  ].map((date) => ({ state: "merged", date }));
  const now = new Date("2024-06-01T12:01:01Z");
  assert.equal(
    chart(rows, 6, now).reduce((s, b) => s + b.count, 0),
    3,
  );
  assert.equal(
    chart(rows, 12, now).reduce((s, b) => s + b.count, 0),
    4,
  );
  assert.equal(chart([], 24, now).length, 24);
});
async function simulate(n) {
  const list = Array.from({ length: n }, (_, i) => pr(i + 1));
  if (n >= 1001) list[1000].created_at = list[999].created_at;
  let cursor,
    calls = 0;
  const all = [];
  do {
    const result = await advance("example", cursor, async (path) => {
      calls++;
      if (path.startsWith("users/"))
        return { body: { type: "User", login: "Example", id: 1 }, credits: 1 };
      const params = new URLSearchParams(path.split("?")[1]);
      const bound = params.get("q").split("<=")[1];
      const subset = list.filter((item) => !bound || item.created_at <= bound);
      assert.equal(params.get("sort"), "created");
      assert.equal(params.get("order"), "desc");
      const page = Number(params.get("page"));
      assert.ok(page <= 10);
      return {
        body: {
          total_count: subset.length,
          items: subset.slice((page - 1) * 100, page * 100),
        },
        credits: 1,
      };
    });
    cursor = result.cursor;
    all.push(...result.rows);
  } while (cursor.received < cursor.total);
  const data = complete(cursor, all);
  assert.equal(data.rows.length, Math.min(n, 10000));
  assert.equal(data.credits, calls);
  return data;
}
test("10,000 PRs including tied timestamps use 102 successful scrapes", async () => {
  assert.equal((await simulate(10000)).credits, 102);
  for (const n of [10001, 12754, 67000]) {
    const { rows, available, credits } = await simulate(n);
    assert.equal(available, n);
    assert.equal(credits, 102);
    assert.deepEqual(
      rows.map((r) => +r.number),
      Array.from({ length: 10000 }, (_, i) => i + 1),
    );
  }
});
test("empty and small reports use two scrapes", async () => {
  for (const n of [0, 1, 100]) assert.equal((await simulate(n)).credits, 2);
});
test("incomplete responses are rejected", async () => {
  await assert.rejects(
    advance("example", null, async (path) => ({
      body: path.startsWith("users/")
        ? { type: "User", login: "example", id: 1 }
        : { total_count: 1, items: [], incomplete_results: true },
      credits: 1,
    })),
    { code: 503 },
  );
});
test("sorting preserves all statuses and never mutates cached rows", () => {
  const rows = [
    { state: "open", n: 4 },
    { state: "merged", n: 3 },
    { state: "closed", n: 2 },
    { state: "open", n: 1 },
  ];
  for (const key of ["all", "merged", "open", "closed"]) {
    const newest = selectRows(rows, key, "latest");
    assert.deepEqual(selectRows(rows, key, "oldest"), newest.slice().reverse());
    assert.ok(newest.every((r) => key === "all" || r.state === key));
  }
  assert.equal(rows[0].n, 4);
});

import { verifyLookup } from "../verify.mjs";
test("only accepts verified tokens for the expected site, action and username", async () => {
  const config = { TURNSTILE_HOST: "unit.example", TURNSTILE_SECRET: "test" };
  const ok = {
    success: true,
    hostname: config.TURNSTILE_HOST,
    action: "report",
    cdata: "test",
  };
  const verify = (changes) =>
    verifyLookup("test", "test", config, async () =>
      Response.json({ ...ok, ...changes }),
    );
  assert.equal(await verify({}), true);
  for (const changes of [
    { success: false },
    { hostname: "wrong.example" },
    { action: "other" },
    { cdata: "other" },
  ])
    assert.equal(await verify(changes), false);
  assert.equal(await verifyLookup(null, "test", config), false);
});
