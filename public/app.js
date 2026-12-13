import { verify } from "./verify.js";
import {
  homeTitle,
  profileTitle,
  MAX_PRS,
  RETENTION_DAYS,
  reportExpiry,
  REFRESH_MS,
  printName,
  selectRows,
  stats,
  parseLogin,
  chart,
} from "./common.js";
const $ = (s) => document.querySelector(s);
const icons = {
  refresh: '<path d="M20 11a8 8 0 1 0-2 6M20 4v7h-7"/>',
  github:
    '<path fill="currentColor" stroke="none" d="M12 .7a11.5 11.5 0 0 0-3.64 22.41c.58.1.79-.25.79-.56v-2.13c-3.2.7-3.88-1.36-3.88-1.36-.52-1.33-1.28-1.68-1.28-1.68-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.7 0-1.26.45-2.29 1.19-3.09-.12-.3-.52-1.47.11-3.05 0 0 .97-.31 3.16 1.18a11 11 0 0 1 5.76 0c2.19-1.49 3.16-1.18 3.16-1.18.63 1.58.23 2.75.11 3.05.74.8 1.19 1.83 1.19 3.09 0 4.43-2.69 5.4-5.25 5.69.41.36.78 1.06.78 2.14v3.14c0 .31.21.67.79.56A11.5 11.5 0 0 0 12 .7Z"/>',
  info: '<circle cx="12" cy="12" r="9.5"/><path d="M12 11v6m0-10v.3"/>',
  arrow: '<path d="M3 12h18m-7-7 7 7-7 7"/>',
  right: '<path d="M3 12h18m-7-7 7 7-7 7"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  external: '<path d="M5 19 19 5M6 5h13v13"/>',
  share:
    '<circle cx="6" cy="12" r="3"/><circle cx="18" cy="5" r="3"/><circle cx="18" cy="19" r="3"/><path d="m9 10.5 6-4m-6 7 6 4"/>',
  merged:
    '<circle cx="6" cy="5" r="2.7"/><circle cx="6" cy="19" r="2.7"/><circle cx="18" cy="15" r="2.7"/><path d="M6 8v8m0-8q2 7 9 7"/>',
  open: '<circle cx="5" cy="5" r="2.5"/><circle cx="5" cy="19" r="2.5"/><circle cx="19" cy="19" r="2.5"/><path d="M5 8v8m14 0V9q0-4-4-4h-3m3-3-3 3 3 3"/>',
  closed:
    '<circle cx="5" cy="5" r="2.5"/><circle cx="5" cy="19" r="2.5"/><circle cx="19" cy="19" r="2.5"/><path d="M5 8v8m14 0v-4m-4-9 6 6m0-6-6 6"/>',
  repositories:
    '<path d="M4 19V5a2 2 0 0 1 2-2h14v14H6a2 2 0 0 0 0 4h14m-1-4v4M8 3v14"/>',
  close: '<path d="m5 5 14 14M5 19 19 5"/>',
  link: '<path d="m10 8 4-4a4.3 4.3 0 0 1 6 6l-4 4M8 10l-4 4a4.3 4.3 0 0 0 6 6l4-4m-6 0 8-8"/>',
  download: '<path d="M12 2v13m-5-5 5 5 5-5M3 15v6h18v-6"/>',
};
const icon = (k) =>
  '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
  icons[k] +
  "</svg>";
document
  .querySelectorAll("[data-icon]")
  .forEach((el) => (el.innerHTML = icon(el.dataset.icon)));
const esc = (s) =>
  s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const date = (ms, opts = { month: "short", day: "numeric", year: "numeric" }) =>
  new Date(ms).toLocaleDateString("en-US", { timeZone: "UTC", ...opts });
const input = $("#handle"),
  notice = $("#notice");
const mobile = matchMedia("(max-width: 430px)");
function placeholder() {
  input.placeholder = mobile.matches
    ? "GitHub username or URL"
    : "GitHub username or profile URL";
}
mobile.addEventListener("change", placeholder);
placeholder();
let profile,
  filter = "all",
  page = 0,
  request;
function drawChart() {
  const bins = chart(
    profile.rows,
    Number($("#period").value),
    new Date(profile.updated),
  );
  if (!bins.some((b) => b.count)) {
    $("#plot").innerHTML =
      '<div class="grid empty">No merges here yet — try a wider range</div>';
    return;
  }
  const max = Math.max(...bins.map((b) => b.count), 1);
  const step = Math.ceil(max / 4),
    limit = step * 4;
  let lines = "",
    bars = "",
    labels = "",
    last = "";
  bins.forEach((b, i) => {
    const x = (100 * i) / bins.length;
    const month = date(b.start, { month: "short" });
    if (
      bins.length === 12 ||
      (Number($("#period").value) === 6 && month !== last) ||
      (Number($("#period").value) === 24 && i % 3 === 0)
    ) {
      labels += '<span style="left:' + x + '%">' + month + "</span>";
      last = month;
    }
    const period =
      date(b.start, { month: "short", day: "numeric" }) + " – " + date(b.end);
    const text = period + " · " + b.count + " merged";
    bars +=
      '<div tabindex="0" role="img" aria-label="' +
      text +
      '" class="bar ' +
      (i < bins.length / 2 ? "early" : "late") +
      '" style="--h:' +
      (100 * b.count) / limit +
      '%"><span></span><small>' +
      text +
      "</small></div>";
  });
  for (let i = 0; i <= 4; i++)
    lines +=
      '<div class="line" style="bottom:' +
      i * 25 +
      '%"><span>' +
      step * i +
      "</span></div>";
  $("#plot").innerHTML =
    '<div class="grid">' +
    lines +
    '<div class="bars">' +
    bars +
    '</div><div class="labels">' +
    labels +
    "</div></div>";
}
function repoLinks(pairs) {
  return (
    pairs
      .map(
        ([repo, n]) =>
          '<a class="repo" href="https://github.com/' +
          repo +
          '" target="_blank" rel="noopener"><img loading="lazy" width="24" height="24" alt="" src="https://github.com/' +
          repo.split("/")[0] +
          '.png?size=48"><span>' +
          repo +
          "</span><b>" +
          n +
          " <em>PR" +
          (n === 1 ? "" : "s") +
          "</em></b></a>",
      )
      .join("") || "<p>No outside repos yet</p>"
  );
}
function drawRows() {
  const items = selectRows(profile.rows, filter, $("#sort").value);
  const start = page * 10;
  $("#filters").innerHTML = ["all", "merged", "open", "closed"]
    .map(
      (k) =>
        '<button data-filter="' +
        k +
        '" aria-pressed="' +
        (filter === k) +
        '">' +
        k +
        "</button>",
    )
    .join("");
  $("#rows").innerHTML =
    items
      .slice(start, start + 10)
      .map(
        (r) =>
          '<a class="pr" href="https://github.com/' +
          r.repo +
          "/pull/" +
          r.number +
          '" target="_blank" rel="noopener"><div><strong>' +
          esc(r.title) +
          "</strong><small>" +
          r.repo +
          " #" +
          r.number +
          '</small></div><span class="status">' +
          icon(r.state) +
          r.state +
          "</span><time>" +
          date(r.date) +
          "</time>" +
          icon("external") +
          "</a>",
      )
      .join("") ||
    "<p>No " +
      (filter === "all" ? "external" : filter) +
      " pull requests yet</p>";
  $("#pages").innerHTML =
    items.length <= 10
      ? ""
      : "<span>" +
        (start + 1) +
        "–" +
        Math.min(start + 10, items.length) +
        " of " +
        items.length +
        '</span><button data-move="-1" ' +
        (page ? "" : "disabled") +
        '>Previous</button><button data-move="1" ' +
        (start + 10 >= items.length ? "disabled" : "") +
        ">Next</button>";
}
let expiry,
  freshTimer,
  loadedAt = 0;
function showFresh() {
  clearTimeout(freshTimer);
  const remaining = profile ? profile.updated + REFRESH_MS - Date.now() : 0;
  $("#fresh").hidden = !profile || remaining > 0;
  if (!profile) return;
  if (remaining > 0) freshTimer = setTimeout(showFresh, remaining + 20);
  else
    $("#fresh span").textContent =
      "Shipped more since " +
      date(profile.updated, { month: "short", day: "numeric" }) +
      "?";
}
$("#refresh").onclick = () => load(profile.login.toLowerCase(), true, true);
function expireReport() {
  if (!profile?.expiresAt || profile.expiresAt > Date.now()) return;
  profile = undefined;
  $("dialog[open]")?.close();
  $("#report").hidden = true;
  $("#share").disabled = true;
  $("#updated").textContent = "";
  if (!$("form").hasAttribute("aria-busy")) {
    notice.className = "saved";
    notice.textContent = "Your print expired — pop in a handle for a fresh one";
  }
}
window.addEventListener("pageshow", expireReport);
document.addEventListener("visibilitychange", expireReport);
function draw(data) {
  data.expiresAt = reportExpiry(data);
  profile = data;
  loadedAt = Date.now();
  showFresh();
  clearTimeout(expiry);
  if (data.expiresAt)
    expiry = setTimeout(expireReport, Math.max(0, data.expiresAt - Date.now()));
  const { login, name, avatar, rows, updated } = data;
  const { counts, repos } = stats(rows);
  document.title = location.pathname === "/" ? homeTitle : profileTitle(login);
  $("#user").href = "https://github.com/" + login;
  $("#user").innerHTML = login + icon("external");

  $("#portrait").src =
    "https://avatars.githubusercontent.com/u/" + avatar + "?s=224";
  $("#fullName").textContent = name;
  $(".metrics").classList.toggle("wide", rows.length >= 1000);
  $("#total").textContent =
    rows.length + " external PR" + (rows.length === 1 ? "" : "s");
  const limited = data.available > rows.length;
  $("#coverage").hidden = !limited;
  $("#coverage").textContent = limited
    ? "Showing the newest " +
      rows.length.toLocaleString("en-US") +
      " of " +
      data.available.toLocaleString("en-US") +
      " external PRs by creation date · All stats use this selection"
    : "";
  $(".metrics").innerHTML = Object.entries(counts)
    .map(
      ([k, n]) =>
        "<div><span>" + icon(k) + k + "</span><strong>" + n + "</strong></div>",
    )
    .join("");
  $("#leaders").innerHTML = repoLinks(repos.slice(0, 5));
  $("#repoList").replaceChildren();
  $(".all").hidden = !repos.length;
  filter = "all";
  $("#sort").value = "latest";
  page = 0;
  $("#period").value = "6";
  drawChart();
  drawRows();
  $("#updated").textContent =
    "Saved " +
    date(updated, { month: "short", day: "numeric" }) +
    (data.expiresAt
      ? " · Expires " +
        date(data.expiresAt, {
          month: "short",
          day: "numeric",
          hour: "2-digit",
          minute: "2-digit",
          hour12: false,
        }) +
        " UTC"
      : "");
  $("#report").hidden = false;
  fitName();
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
    $("#report").animate(
      [
        { opacity: 0.5, transform: "translateY(5px)" },
        { opacity: 1, transform: "none" },
      ],
      { duration: 250, easing: "ease-out" },
    );
  $("#share").disabled = false;
}
function fitName() {
  if (!profile || $("#report").hidden) return;
  const user = $("#user");
  user.style.fontSize =
    "clamp(16px," + Math.min(17, 116 / profile.login.length) + "cqw,1em)";
  const size = parseFloat(getComputedStyle(user).fontSize);
  if (user.offsetHeight > size * 1.5)
    user.style.fontSize = Math.max(16, size * 0.78) + "px";
}
window.addEventListener("resize", fitName);
document.fonts.ready.then(fitName);
function fail(message) {
  notice.textContent = message;
  notice.className = "error";
  input.setAttribute("aria-invalid", "true");
  input.focus();
}
$("#retention").textContent = RETENTION_DAYS;
$("#limit").textContent = MAX_PRS.toLocaleString("en-US");
function saved(data) {
  const age = Math.max(0, Math.floor((Date.now() - data.updated) / 60000));
  const when =
    age >= 1440
      ? date(data.updated)
      : age === 0
        ? "just now"
        : age < 60
          ? age + " min ago"
          : Math.floor(age / 60) + "h ago";
  return "@" + data.login + " · Saved " + when + " · 0 new credits";
}
async function load(login, push = false, refresh = false) {
  const previous = profile?.total;
  $("#refresh").disabled = true;
  request?.abort();
  $("#welcome").hidden = true;
  const current = (request = new AbortController());
  input.removeAttribute("aria-invalid");
  notice.className = "loading";
  notice.textContent = "Checking for a saved report for @" + login;
  $("form").setAttribute("aria-busy", "true");
  const signal = current.signal;
  const path = "/api/" + login;
  try {
    let data,
      hit = false;
    if (
      !refresh &&
      Date.now() - loadedAt < 120000 &&
      profile?.login.toLowerCase() === login &&
      (!profile.expiresAt || profile.expiresAt > Date.now())
    ) {
      data = profile;
      hit = true;
    } else {
      let res;
      if (refresh && profile?.sitekey) data = profile;
      else {
        res = await fetch(path, { signal });
        data = await res.json();
        hit = res.ok && !refresh;
      }
      if (!hit) {
        if (!push && location.pathname === "/") {
          notice.textContent = "";
          notice.className = "";
          $("#welcome").hidden = false;
          return;
        }
        if (!data.absent && !refresh)
          return fail(
            data.error || "The report took a detour — try again in a minute",
          );
        notice.className = "loading";
        notice.textContent = "Getting ready for @" + login;
        let token;
        try {
          token = await verify(login, data.sitekey, signal);
        } catch (error) {
          if (!signal.aborted) fail(error.message);
          return;
        }
        notice.className = "loading";
        notice.textContent = "Finding public pull requests by @" + login;
        let ticket;
        while (true) {
          res = await fetch(path, {
            method: "POST",
            signal,
            headers: {
              "X-Mergeprint": "lookup",
              ...(refresh ? { "X-Refresh": "1" } : {}),
              ...(ticket
                ? { "X-Continuation": ticket }
                : { "X-Turnstile": token }),
            },
          });
          data = await res.json();
          if (signal.aborted) return;
          if (!res.ok) return fail(data.error);
          if (data.ticket) ticket = data.ticket;
          if (res.status !== 202) {
            hit = res.headers.get("x-report-cache") === "HIT";
            break;
          }
          if (data.waiting) {
            notice.textContent =
              "A report for @" + login + " is already cooking — joining in";
            await new Promise((resolve) => setTimeout(resolve, 1200));
          } else
            notice.textContent =
              "Checked " +
              data.received.toLocaleString("en-US") +
              " of " +
              data.total.toLocaleString("en-US") +
              " PRs";
        }
      }
    }
    if (signal.aborted) return;
    if (push && location.pathname.toLowerCase() !== "/" + login)
      history.pushState({}, "", "/" + data.login);

    input.value = "";
    notice.className = "saved";
    notice.textContent = push
      ? hit
        ? saved(data)
        : "@" +
          data.login +
          " · " +
          data.total +
          " external PRs · " +
          data.credits +
          " Context credits"
      : "";
    if (refresh) {
      const delta = data.total - previous;
      notice.textContent = hit
        ? "You’re all caught up"
        : delta > 0
          ? "Nice — " +
            delta +
            " more PR" +
            (delta === 1 ? "" : "s") +
            " on your print!"
          : "All caught up — " + data.total + " PRs on your print";
    }
    if (data !== profile || $("#report").hidden) draw(data);
  } catch {
    if (!signal.aborted)
      fail("Lost the connection to @" + login + " — give it another go");
  } finally {
    if (current === request) {
      $("form").removeAttribute("aria-busy");
      $("#refresh").disabled = false;
    }
  }
}
function route() {
  const login = parseLogin(
    location.pathname.slice(1) || document.body.dataset.example,
  );
  $("#report").hidden = true;
  $("#updated").textContent = "";
  $("dialog[open]")?.close();
  $("#share").disabled = true;
  if (login) load(login);
  else fail("Pop in a GitHub handle or profile link");
}
$("form").onsubmit = (e) => {
  e.preventDefault();
  const login = parseLogin(input.value);
  if (!login) {
    request?.abort();
    return fail("Just the handle or profile link — leave the repo out");
  }
  load(login, true);
};
document.addEventListener("keydown", (e) => {
  if (
    e.key === "/" &&
    e.target !== input &&
    !$("dialog[open]") &&
    !e.ctrlKey &&
    !e.metaKey
  ) {
    e.preventDefault();
    input.focus();
  }
});
$("#period").onchange = drawChart;
$("#sort").onchange = () => {
  page = 0;
  drawRows();
};
$("#filters").onclick = (e) => {
  if (!e.target.dataset.filter) return;
  filter = e.target.dataset.filter;
  page = 0;
  drawRows();
  $("#filters [aria-pressed=true]").focus({ preventScroll: true });
};
$("#pages").onclick = (e) => {
  if (!e.target.dataset.move) return;
  page += Number(e.target.dataset.move);
  drawRows();
  $("#history").scrollIntoView();
  $("#rows a")?.focus({ preventScroll: true });
};
document.querySelectorAll("[data-dialog]").forEach(
  (el) =>
    (el.onclick = () => {
      const id = el.dataset.dialog;
      if (id === "sharing") {
        showCard();
      }
      if (id === "repositories")
        $("#repoList").innerHTML = repoLinks(stats(profile.rows).repos);
      $("#" + id).showModal();
    }),
);
document.querySelectorAll("dialog").forEach((dialog) => {
  dialog.querySelector(".close").onclick = () => dialog.close();
  dialog.onclick = (e) => {
    if (e.target !== dialog) return;
    const box = dialog.getBoundingClientRect();
    if (
      e.clientX < box.left ||
      e.clientX > box.right ||
      e.clientY < box.top ||
      e.clientY > box.bottom
    )
      dialog.close();
  };
});
let edition = printName(new URL(location.href).searchParams.get("print"));
$("#editions").onclick = (e) => {
  const option = e.target.closest("[data-print]");
  if (!option || option.dataset.print === edition) return;
  edition = printName(option.dataset.print);
  showCard();
};
const frame = $("#frame"),
  preview = $("#card"),
  download = $("#download");
function showCard() {
  $("#copied").textContent = "";
  frame.setAttribute("aria-busy", "true");
  download.removeAttribute("href");
  download.setAttribute("aria-disabled", "true");
  for (const el of document.querySelectorAll("[data-print]"))
    el.setAttribute("aria-pressed", el.dataset.print === edition);
  const path =
    "/card/" +
    profile.login +
    ".png?v=" +
    profile.updated +
    "&print=" +
    edition;
  preview.onload = () => {
    frame.removeAttribute("aria-busy");
    download.href = path + "&size=2x";
    download.removeAttribute("aria-disabled");
  };
  preview.onerror = () => {
    frame.removeAttribute("aria-busy");
    $("#copied").textContent =
      "The card got stuck — you can still share the link";
  };
  preview.src = path;
  preview.alt = "External pull request report for " + profile.login;
  download.download = profile.login + "-mergeprint-" + edition + ".png";
  $("#native-share").hidden = !navigator.share;
}
const profileUrl = () =>
  location.origin +
  "/" +
  profile.login +
  (edition === "summit" ? "" : "?print=" + edition);
$("#copy").onclick = async () => {
  try {
    await navigator.clipboard.writeText(profileUrl());
    $("#copied").textContent =
      "Ready to share! Link copied for @" + profile.login;
  } catch {
    $("#copied").textContent = profileUrl();
  }
};
$("#native-share").onclick = async () => {
  const { merged, open, closed, repositories } = stats(profile.rows).counts;
  try {
    await navigator.share({
      title: profileTitle(profile.login),
      url: profileUrl(),
      text:
        "@" +
        profile.login +
        " · " +
        (profile.available > profile.rows.length ? "Latest " : "") +
        profile.rows.length +
        " external PRs across " +
        repositories +
        " repositories · " +
        merged +
        " merged, " +
        open +
        " open, " +
        closed +
        " closed",
    });
  } catch (e) {
    if (e.name !== "AbortError")
      $("#copied").textContent = "Grab the link to share your print";
  }
};
input.addEventListener("input", () => {
  if (notice.classList.contains("error")) {
    notice.textContent = "";
    input.removeAttribute("aria-invalid");
  }
});
window.onpopstate = route;
route();
