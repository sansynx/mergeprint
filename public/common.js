export const validLogin = (s) =>
  typeof s === "string" &&
  /^[a-z0-9](?:[a-z0-9]|-(?=[a-z0-9])){0,38}$/i.test(s);
export function parseLogin(input) {
  const value = input.trim();
  const match = value.match(
    /^(?:https?:\/\/)?(?:www\.)?github\.com\/([^/?#]+)\/?(?:[?#].*)?$/i,
  );
  const login = match ? match[1] : value.replace(/^@/, "");
  return validLogin(login) ? login.toLowerCase() : null;
}

export function stats(rows) {
  const counts = { merged: 0, open: 0, closed: 0 };
  const repos = new Map();
  for (const r of rows) {
    counts[r.state]++;
    repos.set(r.repo, (repos.get(r.repo) || 0) + 1);
  }
  counts.repositories = repos.size;
  return {
    counts,
    repos: [...repos].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])),
  };
}
export function chart(rows, months, now = new Date()) {
  const year = now.getUTCFullYear(),
    month = now.getUTCMonth();
  const weeks = months === 6;
  const start = Date.UTC(year, month - months + 1, 1);
  const bins = [];
  const unit = 7 * 86400000;
  for (let t = start; t <= now.getTime();) {
    const d = new Date(t);
    const end = weeks
      ? t + unit
      : Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
    bins.push({ start: t, end: Math.min(end - 1, now.getTime()), count: 0 });
    t = end;
  }
  for (const r of rows)
    if (r.state === "merged") {
      const ms = Date.parse(r.date);
      const b = bins.find((b) => b.start <= ms && ms <= b.end);
      if (b) b.count++;
    }
  return bins;
}
export const RETENTION_DAYS = 15;
export const reportExpiry = (report) =>
  report.expiresAt ?? report.updated + RETENTION_DAYS * 86_400_000;
export const MAX_PRS = 10_000;
export const homeTitle =
  "Mergeprint — GitHub pull requests in external repositories";
export const profileTitle = (login) =>
  "@" + login + " · GitHub contributions | Mergeprint";

export function selectRows(rows, filter, order) {
  const result = rows.filter((r) => filter === "all" || filter === r.state);
  return order === "oldest" ? result.reverse() : result;
}

export const REFRESH_MS = 24 * 60 * 60 * 1000;
export const prints = ["summit", "relay", "tide"];
export const printName = (name) => (prints.includes(name) ? name : prints[0]);
