import {
  validLogin,
  homeTitle,
  profileTitle,
  reportExpiry,
  printName,
} from "../public/common.js";
import { discovery } from "../discovery.mjs";
import { card } from "../card.mjs";

const policy =
  "default-src 'self'; script-src 'self' https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; style-src 'self' 'unsafe-inline'; img-src 'self' https://github.com https://avatars.githubusercontent.com; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'self'";
const safe = (s) =>
  s.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");
// During a rolling deployment, a Durable Object may still return the old schema
async function readMeta(stub, address) {
  const result = await stub.fetch(address + "?meta");
  if (!result.ok) return null;
  const report = await result.json();
  report.expiresAt = reportExpiry(report);
  return report.expiresAt > Date.now() ? report : null;
}
function metadata(origin, path, profile, preview, print) {
  const title = profile ? profileTitle(profile.login) : homeTitle;
  const description = profile
    ? "@" +
      profile.login +
      (profile.available > profile.total ? " · Latest " : " opened ") +
      profile.total +
      " external pull requests across " +
      profile.counts.repositories +
      " public GitHub repositories · " +
      profile.counts.merged +
      " merged, " +
      profile.counts.open +
      " open and " +
      profile.counts.closed +
      " closed without merging"
    : "Where did your code land? See your GitHub PRs in other people’s repos, explore weekly merges and share your open source stats";
  const canonical = origin + (profile ? "/" + profile.login : path);
  const img =
    origin +
    (profile
      ? "/card/" +
        profile.login +
        ".png?v=" +
        profile.updated +
        (print === "summit" ? "" : "&print=" + print)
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
    "og:locale": "en_US",
    "og:site_name": "Mergeprint",
    "og:url": canonical,
    "twitter:card": "summary_large_image",
    "twitter:image": img,
    "twitter:title": title,
    "twitter:description": description,
    "twitter:image:alt": description,
  };
  const schema = {
    "@context": "https://schema.org",
    name: title,
    url: canonical,
    description,
    image: img,
    inLanguage: "en",
    ...(profile
      ? {
          "@type": "Report",
          about: {
            "@type": "Person",
            name: profile.name || profile.login,
            alternateName: "@" + profile.login,
            url: "https://github.com/" + profile.login,
          },
          datePublished: new Date(profile.updated).toISOString(),
          expires: new Date(profile.expiresAt).toISOString(),
          isPartOf: {
            "@type": "WebSite",
            name: "Mergeprint",
            url: origin + "/",
          },
        }
      : {
          "@type": "WebApplication",
          applicationCategory: "DeveloperApplication",
          operatingSystem: "Web",
          publisher: {
            "@type": "Organization",
            name: "Mergeprint",
            url: origin + "/",
            logo: origin + "/touch.png",
          },
        }),
  };
  return (
    '<link rel="describedby" type="text/plain" href="/llms.txt"><link rel="service-desc" type="application/json" href="/openapi.json">' +
    (profile
      ? '<link rel="alternate" type="application/json" href="/api/' +
        profile.login +
        '">'
      : "") +
    (profile || path === "/"
      ? '<script type="application/ld+json">' +
        JSON.stringify(schema).replaceAll("<", "\\u003c") +
        "</script>"
      : "") +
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
  const docs = discovery(path, url.origin);
  if (docs) return docs;
  if (path === "/sitemap.xml") {
    // Publish the featured example without exposing an index of visitors’ searches
    const featured = env.FEATURED_LOGIN.toLowerCase();
    const report = await readMeta(
      env.REPORTS.getByName("profile:" + featured),
      "https://store/" + featured,
    );
    const item = report
      ? `<url><loc>${url.origin}/${report.login}</loc><lastmod>${new Date(report.updated).toISOString()}</lastmod></url>`
      : "";
    return new Response(
      `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${url.origin}/</loc></url>${item}</urlset>`,
      { headers: { "Content-Type": "application/xml; charset=utf-8" } },
    );
  }
  const home = path === "/";
  const user =
    api?.[1] || pic?.[1] || (home ? env.FEATURED_LOGIN : path.slice(1));
  if (!validLogin(user))
    return /\.[a-z0-9]+$/i.test(path) && !pic
      ? env.ASSETS.fetch(request)
      : new Response("Profile not found", { status: 404 });
  const login = user.toLowerCase();
  const print = printName(url.searchParams.get("print"));
  const stub = env.REPORTS.getByName("profile:" + login);
  const address = "https://store/" + login;
  if (api) {
    const headers = {};
    const cacheKey = new Request(url.origin + "/api/" + login + "?snapshot=1");
    if (!post) {
      const cached = await caches.default.match(cacheKey);
      if (cached && Number(cached.headers.get("X-Expires-At")) > Date.now()) {
        const hit = new Response(cached.body, cached);
        hit.headers.set("X-Report-Source", "edge");
        return hit;
      }
    }
    if (post) {
      if (
        request.headers.get("origin") !== url.origin ||
        request.headers.get("x-mergeprint") !== "lookup"
      )
        return Response.json(
          { error: "Start with a GitHub handle on Mergeprint" },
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
      headers["X-Client"] = Array.from(
        new Uint8Array(bytes).slice(0, 12),
        (b) => b.toString(16).padStart(2, "0"),
      ).join("");
      if (request.headers.get("X-Refresh") === "1") headers["X-Refresh"] = "1";
    }
    const result = await stub.fetch(address, {
      method: post ? "POST" : "GET",
      headers,
    });
    const response = new Response(result.body, result);
    response.headers.set("X-Robots-Tag", "noindex");
    if (result.status === 429 && !response.headers.has("Retry-After"))
      response.headers.set("Retry-After", "600");
    if (
      post &&
      result.status === 200 &&
      result.headers.get("X-Report-Cache") === "MISS"
    ) {
      await caches.default.delete(cacheKey).catch(() => false);
    }
    if (!post && result.status === 200 && request.method === "GET") {
      const ttl = Math.min(
        120,
        Math.floor(
          (Number(result.headers.get("X-Expires-At")) - Date.now()) / 1000,
        ),
      );
      if (ttl > 0) {
        response.headers.set(
          "Cache-Control",
          "public,max-age=0,s-maxage=" + ttl + ",must-revalidate",
        );
        waitUntil(
          caches.default.put(cacheKey, response.clone()).catch(() => {}),
        );
      }
    }
    return response;
  }
  const info = home ? null : await readMeta(stub, address);
  if (pic) {
    if (!info) return new Response("Report not yet created", { status: 404 });
    const hd = url.searchParams.get("size") === "2x";
    const key = new Request(
      url.origin +
        "/card/" +
        login +
        ".png?design=3&print=" +
        print +
        "&size=" +
        (hd ? "2x" : "1x") +
        "&v=" +
        info.updated,
    );
    const cached = await caches.default.match(key);
    if (cached) return cached;
    const png = await card(info, hd, asset, print);
    const ttl = Math.min(
      3600,
      Math.floor((info.expiresAt - Date.now()) / 1000),
    );
    if (ttl <= 0) return new Response("Report expired", { status: 404 });
    const result = new Response(png, {
      headers: {
        "Content-Type": "image/png",
        "Cache-Control": "public,max-age=" + ttl + ",must-revalidate",
        "Content-Disposition":
          (hd ? "attachment" : "inline") +
          '; filename="' +
          login +
          "-mergeprint" +
          (print === "summit" ? "" : "-" + print) +
          '.png"',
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
      " external pull requests · " +
      info.counts.merged +
      " merged, " +
      info.counts.open +
      " open, " +
      info.counts.closed +
      " closed across " +
      info.counts.repositories +
      " repositories · Saved " +
      new Date(info.updated).toISOString().slice(0, 10)
    : "Explore public pull requests to other people’s GitHub repositories";
  const html = source
    .replace("<!--SUMMARY-->", safe(summary))
    .replace("<!--META-->", () =>
      metadata(url.origin, path, info, preview, print),
    )
    .replace(
      'data-example="FEATURED_LOGIN"',
      'data-example="' + safe(env.FEATURED_LOGIN) + '"',
    );
  return new Response(html, {
    headers: {
      "Content-Type": "text/html;charset=utf-8",
      Link:
        '</llms.txt>; rel="describedby"; type="text/plain", </openapi.json>; rel="service-desc"; type="application/json"' +
        (info
          ? ", </api/" +
            info.login +
            '>; rel="alternate"; type="application/json"'
          : ""),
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
      { error: "That report slipped away — give it another go" },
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
