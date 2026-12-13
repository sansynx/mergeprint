import { DurableObject } from "cloudflare:workers";
import { advance, complete, LookupError } from "./data.mjs";
import { scrape } from "./context.mjs";
import { verifyLookup } from "./verify.mjs";
import {
  validLogin,
  stats,
  RETENTION_DAYS,
  REFRESH_MS,
} from "./public/common.js";
const hour = 3600000;
const dayMs = 24 * hour;
const expires = (meta) => meta.updated + RETENTION_DAYS * dayMs;
const response = (data, status = 200, cache = "MISS") =>
  Response.json(data, { status, headers: { "X-Report-Cache": cache } });
export class ReportStore extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    // A read-only miss should never create a persistent table
    this.initialized = !!this.sql
      .exec("SELECT 1 FROM sqlite_master WHERE type='table' AND name='objects'")
      .toArray().length;
    if (this.initialized) ctx.blockConcurrencyWhile(() => this.cleanup());
  }
  async cleanup() {
    if (!this.initialized) return;
    const now = Date.now();
    const state = Object.fromEntries(
      this.sql
        .exec(
          "SELECT k,v FROM objects WHERE k IN ('limits','meta','cursor','error')",
        )
        .toArray()
        .map(({ k, v }) => [k, JSON.parse(v)]),
    );
    const { limits, meta, cursor, error } = state;
    if (limits?.clients && (limits.window + 1) * 600000 <= now) {
      delete limits.clients;
      this.set("limits", limits);
      this.limits = limits;
    }
    if (this.meta?.updated !== meta?.updated) this.body = null;
    this.meta = meta;
    this.cursor = cursor && cursor.at + hour > now ? cursor : null;
    this.error = error && error.until > now ? error : null;
    if (meta && expires(meta) <= now) {
      this.sql.exec(
        "DELETE FROM objects WHERE k='meta' OR k LIKE ?",
        meta.version + ":%",
      );
      this.meta = null;
      this.body = null;
    }
    if (cursor && cursor.at + hour <= now)
      this.sql.exec(
        "DELETE FROM objects WHERE k='cursor' OR k LIKE ?",
        cursor.version + ":%",
      );
    if (error && error.until <= now)
      this.sql.exec("DELETE FROM objects WHERE k='error'");
    const deadlines = [
      limits && (limits.day + 1) * dayMs,
      limits?.clients && (limits.window + 1) * 600000,
      this.meta && expires(this.meta),
      cursor && cursor.at + hour,
      error?.until,
    ].filter((x) => x > now);
    const deadline = deadlines.length ? Math.min(...deadlines) : 0;
    if (deadline <= now) {
      await this.ctx.storage.deleteAll();
      this.limits = null;
      this.initialized = false;
      this.deadline = undefined;
      return;
    }
    this.deadline = deadline;
    if ((await this.ctx.storage.getAlarm()) !== deadline)
      await this.ctx.storage.setAlarm(deadline);
  }
  async alarm() {
    // A batch may still be waiting for the upstream response at the deadline
    if (this.pending) return this.ctx.storage.setAlarm(Date.now() + 60000);
    await this.ctx.blockConcurrencyWhile(() => this.cleanup());
  }
  get(key) {
    if (!this.initialized) return null;
    const v = this.sql
      .exec("SELECT v FROM objects WHERE k=?", key)
      .toArray()[0]?.v;
    return v ? JSON.parse(v) : null;
  }
  set(key, v) {
    if (!this.initialized) {
      this.sql.exec("CREATE TABLE objects (k TEXT PRIMARY KEY,v TEXT)");
      this.initialized = true;
    }
    this.sql.exec(
      "INSERT OR REPLACE INTO objects VALUES (?,?)",
      key,
      JSON.stringify(v),
    );
  }
  // Called by the private binding only — Budgets survive isolate restarts
  async reserve(client, cost) {
    const window = Math.floor(Date.now() / 600000),
      day = Math.floor(window / 144);
    let limits = this.limits ?? this.get("limits");
    if (!limits || limits.day !== day) limits = { day, used: 0 };
    if (limits.window !== window)
      Object.assign(limits, { window, clients: {} });
    if (client && (limits.clients[client] || 0) >= Number(this.env.PER_CLIENT))
      return false;
    if (limits.used + cost > Number(this.env.PER_DAY)) return false;
    if (client) limits.clients[client] = (limits.clients[client] || 0) + 1;
    limits.used += cost;
    this.limits = limits;
    this.set("limits", limits);
    const deadline = (window + 1) * 600000;
    if (this.deadline !== deadline) {
      this.deadline = deadline;
      await this.ctx.storage.setAlarm(deadline);
    }
    return true;
  }
  async fetch(req) {
    const { pathname, searchParams } = new URL(req.url);
    const login = pathname.slice(1);
    if (!validLogin(login)) return response({}, 400);
    if (this.deadline <= Date.now() && !this.pending)
      await this.ctx.blockConcurrencyWhile(() => this.cleanup());
    const meta = this.meta;
    const refresh =
      req.method === "POST" && req.headers.get("X-Refresh") === "1";
    if (meta) {
      const { version, ttl, ...info } = meta;
      info.expiresAt = expires(meta);
      if (searchParams.has("meta")) return response(info, 200, "HIT");
      if (!refresh || Date.now() - meta.updated < REFRESH_MS) {
        this.body ??= JSON.stringify({
          ...info,
          sitekey: this.env.TURNSTILE_SITEKEY,
          rows: this.rows(version).sort((a, b) => b.date.localeCompare(a.date)),
        });
        return new Response(this.body, {
          headers: {
            "Content-Type": "application/json",
            "X-Report-Cache": "HIT",
            "X-Expires-At": String(info.expiresAt),
          },
        });
      }
    } else if (searchParams.has("meta")) return response({}, 404);
    const unavailable = this.error;
    if (unavailable?.until > Date.now())
      return response(
        { error: unavailable.message },
        unavailable.status,
        "HIT",
      );
    if (req.method === "GET")
      return response(
        { absent: true, sitekey: this.env.TURNSTILE_SITEKEY },
        404,
      );
    if (this.pending) return response({ waiting: true }, 202);
    this.pending = true;
    try {
      const saved = this.cursor;
      const cursor = saved && Date.now() - saved.at < hour ? saved : null;
      const continuation = req.headers.get("X-Continuation");
      if (!continuation || continuation !== cursor?.ticket) {
        const client = req.headers.get("X-Client");
        if (!client)
          return response({ error: "Start your lookup on Mergeprint" }, 403);
        if (
          this.env.CHECKS &&
          !(await this.env.CHECKS.limit({ key: client })).success
        )
          return Response.json(
            { error: "Quick breather — try again in a minute" },
            { status: 429, headers: { "Retry-After": "60" } },
          );
        const valid = await verifyLookup(
          req.headers.get("X-Turnstile"),
          login,
          this.env,
        ).catch(() => false);
        if (!valid)
          return response(
            {
              error: "That check timed out — try the profile again",
            },
            403,
          );
      }
      const ticket = cursor?.ticket || crypto.randomUUID();
      const limiter = this.env.REPORTS.getByName("budget");
      const reserve = async (client, n) => {
        if (!(await limiter.reserve(client, n)))
          throw new LookupError(
            429,
            "We’re taking a lookup break — saved reports still work",
          );
      };
      if (!cursor && this.initialized)
        this.sql.exec(
          "DELETE FROM objects WHERE k LIKE '%:%' AND k NOT LIKE ?",
          (meta?.version || "") + ":%",
        );
      let client = cursor ? null : req.headers.get("X-Client");
      const next = await advance(
        login,
        cursor,
        (path) => scrape(path, this.env.CONTEXT_DEV_API_KEY),
        async (cost) => {
          await reserve(client, cost);
          client = null;
        },
      );
      const { received, total, parts, credits } = next.cursor;
      const version = cursor?.version || crypto.randomUUID();
      return this.ctx.storage.transactionSync(() => {
        if (next.rows.length)
          this.set(version + ":" + String(parts).padStart(4, "0"), next.rows);
        if (received < total) {
          this.set("cursor", {
            ...next.cursor,
            version,
            ticket,
            at: Date.now(),
          });
          return response({ received, total, credits, ticket }, 202);
        }
        const result = complete(
          next.cursor,
          parts === 1 ? next.rows : this.rows(version),
        );
        const { rows, ...info } = result;
        const summary = {
          ...info,
          total,
          version,
          counts: stats(rows).counts,
        };
        if (this.initialized)
          this.sql.exec(
            "DELETE FROM objects WHERE k NOT LIKE ?",
            version + ":%",
          );
        this.set("meta", summary);
        this.body = null;
        return response({
          ...info,
          total,
          counts: summary.counts,
          expiresAt: expires(info),
          sitekey: this.env.TURNSTILE_SITEKEY,
          rows,
        });
      });
    } catch (e) {
      const status = e instanceof LookupError ? e.code : 503;
      const message =
        e instanceof LookupError
          ? e.message
          : "GitHub history for @" +
            login +
            " is taking a little longer — give it a minute";
      if (status !== 429) {
        if (e instanceof LookupError && this.initialized) {
          this.sql.exec(
            "DELETE FROM objects WHERE k='cursor' OR (k LIKE '%:%' AND k NOT LIKE ?)",
            (meta?.version || "") + ":%",
          );
        }
        this.set("error", {
          message,
          status,
          until: Date.now() + (status === 404 || status === 422 ? hour : 60000),
        });
      }
      if (status === 503)
        console.warn(
          "Report unavailable",
          e.name,
          /^Context [0-9]+$/.test(e.message) ? e.message : "",
        );
      return response({ error: message }, status);
    } finally {
      this.pending = false;
      if (this.initialized)
        await this.ctx.blockConcurrencyWhile(() => this.cleanup());
    }
  }
  rows(version) {
    return this.sql
      .exec("SELECT v FROM objects WHERE k LIKE ? ORDER BY k", version + ":%")
      .toArray()
      .flatMap((r) => JSON.parse(r.v));
  }
}
export default {
  fetch() {
    return new Response(null, { status: 404 });
  },
};
