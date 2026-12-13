import { DurableObject } from "cloudflare:workers";
import { advance, complete, LookupError } from "./data.mjs";
import { scrape } from "./context.mjs";
import { verifyLookup } from "./verify.mjs";
import { validLogin, stats, RETENTION_DAYS } from "./public/common.js";
const hour = 3600000;
const dayMs = 24 * hour;
const expires = (meta) => meta.updated + RETENTION_DAYS * dayMs;
const response = (data, status = 200, cache = "MISS") =>
  Response.json(data, { status, headers: { "X-Report-Cache": cache } });
export class ReportStore extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    // A read-only miss should never create a persistent table.
    this.initialized = !!this.sql
      .exec("SELECT 1 FROM sqlite_master WHERE type='table' AND name='objects'")
      .toArray().length;
    if (this.initialized) ctx.blockConcurrencyWhile(() => this.cleanup());
  }
  async cleanup() {
    if (!this.initialized) return;
    const now = Date.now();
    const limits = this.get("limits");
    const meta = this.get("meta");
    const cursor = this.get("cursor");
    const error = this.get("error");
    const deadline = limits
      ? (limits.day + 1) * dayMs
      : meta
        ? expires(meta)
        : Math.max(cursor ? cursor.at + hour : 0, error?.until || 0);
    if (deadline <= now) {
      await this.ctx.storage.deleteAll();
      this.initialized = false;
      this.deadline = undefined;
      return;
    }
    this.deadline = deadline;
    if ((await this.ctx.storage.getAlarm()) !== deadline)
      await this.ctx.storage.setAlarm(deadline);
  }
  async alarm() {
    // A batch may still be waiting for the upstream response at the deadline.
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
  // Called by the private binding only. Budgets survive isolate restarts.
  async reserve(client, cost) {
    const window = Math.floor(Date.now() / 600000),
      day = Math.floor(window / 144);
    let limits = this.get("limits");
    if (!limits || limits.day !== day) limits = { day, used: 0 };
    if (limits.window !== window)
      Object.assign(limits, { window, clients: {} });
    if (client && (limits.clients[client] || 0) >= Number(this.env.PER_CLIENT))
      return false;
    if (limits.used + cost > Number(this.env.PER_DAY)) return false;
    if (client) limits.clients[client] = (limits.clients[client] || 0) + 1;
    limits.used += cost;
    this.set("limits", limits);
    const deadline = (day + 1) * dayMs;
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
    const meta = this.get("meta");
    if (meta) {
      delete meta.ttl;
      meta.expiresAt = expires(meta);
    }
    if (searchParams.has("meta")) return response(meta || {}, meta ? 200 : 404);
    if (meta) {
      return response(
        {
          ...meta,
          rows: this.rows(meta.version).sort((a, b) =>
            b.date.localeCompare(a.date),
          ),
        },
        200,
        "HIT",
      );
    }
    const unavailable = this.get("error");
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
      const saved = this.get("cursor");
      const cursor = saved && Date.now() - saved.at < hour ? saved : null;
      const continuation = req.headers.get("X-Continuation");
      if (!continuation || continuation !== cursor?.ticket) {
        const valid = await verifyLookup(
          req.headers.get("X-Turnstile"),
          login,
          this.env,
        ).catch(() => false);
        if (!valid)
          return response(
            {
              error:
                "Verification expired. Submit the profile again to continue.",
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
            "The lookup allowance has been reached. Saved reports are still available.",
          );
      };
      if (!cursor) {
        await reserve(req.headers.get("X-Client"), 0);
        // Without a completed report or a resumable cursor, discard abandoned batches.
        if (this.initialized)
          this.sql.exec("DELETE FROM objects WHERE k LIKE '%:%'");
      }
      const next = await advance(login, cursor, async (path) => {
        await reserve(null, 1);
        return scrape(path, this.env.CONTEXT_DEV_API_KEY);
      });
      const { received, total, parts, credits } = next.cursor;
      const version = cursor?.version || crypto.randomUUID();
      return this.ctx.storage.transactionSync(() => {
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
        const result = complete(next.cursor, this.rows(version));
        const { rows, ...info } = result;
        const summary = {
          ...info,
          expiresAt: expires(info),
          total,
          version,
          counts: stats(rows).counts,
        };
        this.sql.exec("DELETE FROM objects WHERE k NOT LIKE ?", version + ":%");
        this.set("meta", summary);
        return response({ ...summary, rows });
      });
    } catch (e) {
      const status = e instanceof LookupError ? e.code : 503;
      const message =
        e instanceof LookupError
          ? e.message
          : "GitHub history for @" +
            login +
            " is taking longer than expected. Try again in a minute.";
      if (status !== 429) {
        if (e instanceof LookupError) this.set("cursor", null);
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
