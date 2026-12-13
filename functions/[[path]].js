import { validLogin, homeTitle, profileTitle } from "../public/common.js";
import { card } from "../card.mjs";

const policy =
  "default-src 'self'; script-src 'self' https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; style-src 'self' 'unsafe-inline'; img-src 'self' https://github.com https://avatars.githubusercontent.com; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'self'";
const safe = (s) =>
  s.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");
function metadata(origin, path, profile, preview) {
  const title = profile ? profileTitle(profile.login) : homeTitle;
  const description = profile
    ? "@" +
      profile.login +
      (profile.available > profile.total ? " · Latest " : " opened ") +
      profile.total +
      " external pull requests across " +
      profile.counts.repositories +
      " public GitHub repositories. " +
      profile.counts.merged +
      " merged, " +
      profile.counts.open +
      " open and " +
      profile.counts.closed +
      " closed without merging."
    : "Explore external GitHub pull requests, see your merge history, and share a contribution card with your open source stats.";
  const canonical = origin + (profile ? "/" + profile.login : path);
  const img =
    origin +
    (profile
      ? "/card/" + profile.login + ".png?v=" + profile.updated
      : "/social.png");
  const pairs = {
    description: description,
    robots: preview
      ? "noindex, follow"
      : "index, follow, max-image-preview:large",
    "og:title": title,
    "og:description": description,
    "og:image": img,
    "og:image:alt": description,
    "og:image:type": "image/png",
    "og:image:width": "1200",
    "og:image:height": "630",
    "og:type": "website",
    "og:site_name": "Mergeprint",
    "og:url": canonical,
    "twitter:card": "summary_large_image",
    "twitter:image": img,
    "twitter:title": title,
    "twitter:description": description,
    "twitter:image:alt": description,
  };
  return (
    "<title>" +
    safe(title) +
    '</title><link rel="canonical" href="' +
    safe(canonical) +
    '">' +
    Object.entries(pairs)
      .map(
        ([k, v]) =>
          "<meta " +
          (k.startsWith("og:") ? "property" : "name") +
          '="' +
          k +
          '" content="' +
          safe(v) +
          '">',
      )
      .join("")
  );
}
async function handle({ request, env, waitUntil }) {
  const url = new URL(request.url),
    path = url.pathname;
  const asset = (p) => env.ASSETS.fetch(new URL(p, url));
  const api = path.match(/^\/api\/([\w-]+)$/);
  const pic = path.match(/^\/card\/([\w-]+)\.png$/);
  const post = request.method === "POST";
  if (!["HEAD", "GET"].includes(request.method) && !(post && api))
    return new Response(null, { status: 405 });
  if (path === "/robots.txt")
    return new Response(
      "User-agent: *\nDisallow: /api/\nSitemap: " +
        url.origin +
        "/sitemap.xml\n",
    );
  if (path === "/sitemap.xml")
    return new Response(
      '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>' +
        url.origin +
        "/</loc></url></urlset>",
      { headers: { "content-type": "application/xml" } },
    );
  const home = path === "/";
  const user =
    api?.[1] || pic?.[1] || (home ? env.FEATURED_LOGIN : path.slice(1));
  if (!validLogin(user))
    return /\.[a-z0-9]+$/i.test(path) && !pic
      ? env.ASSETS.fetch(request)
      : new Response("Profile not found", { status: 404 });
  const login = user.toLowerCase();
  const stub = env.REPORTS.getByName("profile:" + login);
  const address = "https://store/" + login;
  if (api) {
    const headers = {};
    if (post) {
      if (
        request.headers.get("origin") !== url.origin ||
        request.headers.get("x-mergeprint") !== "lookup"
      )
        return Response.json(
          { error: "Start your lookup on Mergeprint." },
          { status: 403 },
        );
      const key =
        (request.headers.get("cf-connecting-ip") || "local") +
        Math.floor(Date.now() / 600000);
      const bytes = await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(key),
      );
      for (const key of ["X-Continuation", "X-Turnstile"]) {
        const value = request.headers.get(key);
        if (value && value.length <= 2048) headers[key] = value;
      }
      headers["X-Client"] = Array.from(new Uint8Array(bytes)).join("-");
    }
    return stub.fetch(address, { method: post ? "POST" : "GET", headers });
  }
  const meta = home ? null : await stub.fetch(address + "?meta");
  const info = meta?.ok ? await meta.json() : null;
  if (pic) {
    if (!info) return new Response("Report not yet created", { status: 404 });
    const hd = url.searchParams.get("size") === "2x";
    const key = new Request(
      url.origin +
        "/card/" +
        login +
        ".png?print=2&size=" +
        (hd ? "2x" : "1x") +
        "&v=" +
        info.updated,
    );
    const cached = await caches.default.match(key);
    if (cached) return cached;
    const png = await card(info, hd, asset);
    const result = new Response(png, {
      headers: {
        "Content-Type": "image/png",
        "Cache-Control": "public,max-age=3600",
        "Content-Disposition":
          (hd ? "attachment" : "inline") +
          '; filename="' +
          login +
          '-mergeprint.png"',
      },
    });
    waitUntil(caches.default.put(key, result.clone()));
    return result;
  }
  const source = await (await asset("/")).text();
  const preview =
    url.hostname.endsWith(".trycloudflare.com") ||
    (url.hostname.split(".").length > 3 &&
      url.hostname.endsWith(".pages.dev")) ||
    (!home && !info);
  const summary = info
    ? "@" +
      info.login +
      (info.available > info.total ? " · Latest " : " opened ") +
      info.total +
      " external pull requests. " +
      info.counts.merged +
      " merged, " +
      info.counts.open +
      " open, " +
      info.counts.closed +
      " closed."
    : "Explore public pull requests to other people’s GitHub repositories.";
  const html = source
    .replace("<!--SUMMARY-->", safe(summary))
    .replace("<!--META-->", metadata(url.origin, path, info, preview))
    .replace("FEATURED_LOGIN", env.FEATURED_LOGIN);
  return new Response(html, {
    headers: {
      "Content-Type": "text/html;charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}
export async function onRequest(context) {
  let res;
  try {
    res = await handle(context);
  } catch (e) {
    console.warn("Request failed", e.name);
    res = Response.json(
      { error: "Mergeprint couldn’t open that report. Try again shortly." },
      { status: 503 },
    );
  }
  const response = new Response(res.body, res);
  response.headers.set("Content-Security-Policy", policy);
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  response.headers.set(
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=()",
  );
  if (!response.headers.has("Cache-Control"))
    response.headers.set("Cache-Control", "no-store");
  return response;
}
