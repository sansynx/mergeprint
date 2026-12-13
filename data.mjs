import { validLogin, MAX_PRS } from "./public/common.js";
export class LookupError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}
const unavailable = () =>
  new LookupError(
    503,
    "GitHub missed a few pages — give it another go in a minute",
  );
export function summarize(login, items) {
  const seen = new Set();
  const rows = [];
  for (const item of items) {
    const match =
      /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\/pull\/(\d+)$/.exec(
        item.html_url,
      );
    if (
      !match ||
      !item.pull_request ||
      item.user?.login?.toLowerCase() !== login.toLowerCase()
    )
      throw unavailable();
    const [, owner, project, number] = match;
    if (owner.toLowerCase() === login.toLowerCase() || seen.has(item.html_url))
      continue;
    seen.add(item.html_url);
    const merged = item.pull_request.merged_at;
    rows.push({
      repo: owner + "/" + project,
      number,
      title: item.title,
      state: merged ? "merged" : item.state,
      created: item.created_at,
      date: merged || item.closed_at || item.created_at,
    });
  }
  return rows;
}
// Each step fits a short-lived request — The browser continues with a new
// request after the server commits the batch and its cursor together
export async function advance(
  input,
  previous,
  request,
  reserve = async () => {},
) {
  const cursor = previous
    ? { ...previous }
    : { page: 1, received: 0, credits: 0, until: "", parts: 0 };
  async function read(path) {
    const { body, credits } = await request(path);
    cursor.credits += credits;
    if (body.message === "Not Found" && path.startsWith("users/"))
      throw new LookupError(
        404,
        "No sign of @" +
          input +
          " on GitHub — check the spelling or paste their profile link",
      );
    return body;
  }
  if (!previous) {
    await reserve(1);
    const profile = await read("users/" + input);
    if (profile.type === "Organization")
      throw new LookupError(
        422,
        "@" + input + " is an organization — try a teammate’s GitHub handle",
      );
    if (
      profile.type !== "User" ||
      !validLogin(profile.login) ||
      profile.login.toLowerCase() !== input ||
      !Number.isSafeInteger(profile.id)
    )
      throw unavailable();
    Object.assign(cursor, {
      login: profile.login,
      avatar: profile.id,
      name: profile.name || "",
    });
  }
  const search = async (page) => {
    const result = await read(
      "search/issues?" +
        new URLSearchParams({
          q:
            "is:pr is:public author:" +
            input +
            " -user:" +
            input +
            cursor.until,
          sort: "created",
          order: "desc",
          per_page: 100,
          page,
        }),
    );
    if (
      result.incomplete_results ||
      !Array.isArray(result.items) ||
      !Number.isInteger(result.total_count)
    )
      throw unavailable();
    if (cursor.total === undefined) {
      cursor.available = result.total_count;
      cursor.total = Math.min(MAX_PRS, cursor.available);
    }
    return summarize(cursor.login, result.items);
  };
  const pages = previous
    ? Math.min(
        3,
        11 - cursor.page,
        Math.ceil((cursor.total - cursor.received) / 100),
      )
    : 1;
  await reserve(pages);
  let rows = (
    await Promise.all(
      Array.from({ length: pages }, (_, i) => search(cursor.page + i)),
    )
  ).flat();
  if (cursor.total && rows.length === 0) throw unavailable();
  // Search is creation-descending — Crop only the last page, before display sorting
  if (cursor.available > cursor.total)
    rows = rows.slice(0, cursor.total - cursor.received);
  cursor.page += pages;
  cursor.parts++;
  if (cursor.received + rows.length < cursor.total) {
    if (rows.length !== pages * 100) throw unavailable();
    if (cursor.page === 11) {
      // Include the last second again so simultaneous PRs never straddle search windows
      const last = rows.reduce(
        (old, r) => (old < r.created ? old : r.created),
        rows[0].created,
      );
      if (cursor.until === " created:<=" + last) throw unavailable();
      cursor.until = " created:<=" + last;
      cursor.page = 1;
      rows = rows.filter((r) => r.created !== last);
    }
  }
  cursor.received += rows.length;
  if (cursor.received > cursor.total) throw unavailable();
  return { cursor, rows };
}
export function complete(cursor, rows, now = Date.now()) {
  if (
    rows.length !== cursor.total ||
    new Set(rows.map((r) => r.repo + "#" + r.number)).size !== cursor.total
  )
    throw unavailable();
  const { login, name, avatar, credits } = cursor;
  rows.sort((a, b) => b.date.localeCompare(a.date));
  return {
    login,
    name,
    avatar,
    credits,
    rows,
    available: cursor.available,
    updated: now,
  };
}
