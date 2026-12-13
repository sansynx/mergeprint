import {
  homeTitle,
  profileTitle,
  freshHours,
  smallLimit,
  themes,
  MAX_PRS,
  selectRows,
  stats,
  parseLogin,
  chart,
} from "./common.js";
const $ = (s) => document.querySelector(s);
const icons = {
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
  const bins = chart(profile.rows, Number($("#period").value));
  if (!bins.some((b) => b.count)) {
    $("#plot").innerHTML =
      '<div class="grid empty">No merges in this period.</div>';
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
      .join("") || "<p>No external repositories yet.</p>"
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
      " pull requests yet.</p>";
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
function draw(data) {
  profile = data;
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
    "Updated " +
    date(updated, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }) +
    " UTC";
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
let design = themes[0];
$("#small-limit").textContent = smallLimit;
$("#small-hours").textContent = freshHours.small;
$("#large-hours").textContent = freshHours.large;
$("#limit").textContent = MAX_PRS.toLocaleString("en-US");
function activeDesign() {
  const selected = new URLSearchParams(location.search).get("style");
  return themes.includes(selected) ? selected : themes[0];
}
function saved(data) {
  const age = Math.max(0, Math.floor((Date.now() - data.updated) / 60000));
  const when =
    age === 0
      ? "just now"
      : age < 60
        ? age + " min ago"
        : Math.floor(age / 60) + "h ago";
  return "@" + data.login + " · Saved report from " + when + " · 0 new credits";
}
async function load(login, push = false) {
  request?.abort();
  const current = (request = new AbortController());
  input.removeAttribute("aria-invalid");
  notice.className = "loading";
  notice.textContent = "Checking for a saved report for @" + login + "…";
  $("form").setAttribute("aria-busy", "true");
  const signal = current.signal;
  const path = "/api/" + login;
  try {
    let data,
      hit = false;
    if (
      profile?.login.toLowerCase() === login &&
      Date.now() - profile.updated < profile.ttl
    ) {
      data = profile;
      hit = true;
    } else {
      let res = await fetch(path, { signal });
      data = await res.json();
      hit = res.ok && res.headers.get("x-report-cache") === "HIT";
      if (!hit) {
        if (!res.ok && res.status !== 404)
          return fail(
            data.error ||
              "The report store is unavailable. Try again in a minute.",
          );
        const stale = res.ok ? data : null;
        notice.textContent = stale
          ? "Checking for new PRs since " + date(stale.updated) + "…"
          : "Finding public pull requests by @" + login + "…";
        while (true) {
          res = await fetch(path, {
            method: "POST",
            signal,
            headers: { "X-Mergeprint": "lookup" },
          });
          data = await res.json();
          if (signal.aborted) return;
          if (!res.ok) {
            if (!stale) return fail(data.error);
            if (push) history.pushState({}, "", "/" + stale.login);
            design = activeDesign();
            draw(stale);
            notice.className = "saved";
            notice.textContent =
              "Showing @" +
              stale.login +
              " from " +
              date(stale.updated) +
              ". " +
              data.error;
            return;
          }
          if (res.status !== 202) {
            hit = res.headers.get("x-report-cache") === "HIT";
            break;
          }
          if (data.waiting) {
            notice.textContent =
              "A report for @" + login + " is already in progress. Joining it…";
            await new Promise((resolve) => setTimeout(resolve, 1200));
          } else
            notice.textContent =
              "@" +
              login +
              " · Checked " +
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
    design = activeDesign();
    input.value = "";
    notice.className = "saved";
    notice.textContent = push
      ? hit
        ? saved(data)
        : "@" +
          data.login +
          " · " +
          data.total +
          " external PRs verified · " +
          data.credits +
          " Context credits"
      : "";
    if (data !== profile || $("#report").hidden) draw(data);
  } catch {
    if (!signal.aborted)
      fail(
        "The connection dropped while loading @" +
          login +
          ". Submit again to resume.",
      );
  } finally {
    if (current === request) $("form").removeAttribute("aria-busy");
  }
}
function route() {
  const login = parseLogin(
    location.pathname.slice(1) || document.body.dataset.example,
  );
  $("#report").hidden = true;
  $("dialog[open]")?.close();
  $("#share").disabled = true;
  if (login) load(login);
  else fail("Enter a GitHub username or profile URL.");
}
$("form").onsubmit = (e) => {
  e.preventDefault();
  const login = parseLogin(input.value);
  if (!login) {
    request?.abort();
    return fail(
      "Enter a GitHub username or profile URL, with no repository name.",
    );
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
        showCard(design);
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
const frame = $("#frame"),
  preview = $("#card"),
  download = $("#download");
$("#themes").innerHTML = themes
  .map((t) => '<button data-theme="' + t + '"><span></span>' + t + "</button>")
  .join("");
$("#themes").onclick = (e) => {
  const b = e.target.closest("button");
  if (b && b.dataset.theme !== design) showCard(b.dataset.theme);
};
function showCard(theme) {
  design = theme;
  $("#copied").textContent = "";
  frame.setAttribute("aria-busy", "true");
  download.removeAttribute("href");
  download.setAttribute("aria-disabled", "true");
  for (const b of $("#themes").children)
    b.setAttribute("aria-pressed", b.dataset.theme === theme);
  const path =
    "/card/" + profile.login + ".png?style=" + theme + "&v=" + profile.updated;
  preview.onload = () => {
    frame.removeAttribute("aria-busy");
    download.href = path;
    download.removeAttribute("aria-disabled");
  };
  preview.onerror = () => {
    frame.removeAttribute("aria-busy");
    $("#copied").textContent =
      "The print failed to load. Choose a different design or reopen this card.";
  };
  preview.src = path;
  preview.alt = profile.login + " · " + theme + " contribution card";
  download.download = profile.login + "-" + theme + ".png";
}
$("#copy").onclick = async () => {
  const url =
    location.origin +
    "/" +
    profile.login +
    (design === themes[0] ? "" : "?style=" + design);
  try {
    await navigator.clipboard.writeText(url);
    $("#copied").textContent =
      "Link copied for @" + profile.login + " · " + design;
  } catch {
    $("#copied").textContent = url;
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
