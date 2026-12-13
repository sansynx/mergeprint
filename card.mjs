import { palette } from "./prints.mjs";
import { Resvg, initWasm } from "@resvg/resvg-wasm";
import wasm from "@resvg/resvg-wasm/index_bg.wasm";

let ready;
function base64(bytes) {
  let data = "";
  for (let k = 0; k < bytes.length; k += 8192)
    data += String.fromCharCode(...bytes.subarray(k, k + 8192));
  return btoa(data);
}
async function image(res) {
  if (!res.ok) throw new Error("Image unavailable");
  const type = res.headers.get("content-type")?.split(";")[0];
  if (!["image/png", "image/jpeg"].includes(type))
    throw new Error("Image format");
  return (
    "data:" +
    type +
    ";base64," +
    base64(new Uint8Array(await res.arrayBuffer()))
  );
}
export async function card(info, hd, asset, style = "summit") {
  ready ??= initWasm(wasm);
  const [background, avatar, font] = await Promise.all([
    asset("/print-" + style + (hd ? "-hd" : "") + ".png").then(image),
    fetch("https://avatars.githubusercontent.com/u/" + info.avatar + "?s=360", {
      signal: AbortSignal.timeout(4000),
    })
      .then(image)
      .catch(() => null),
    asset("/display.ttf").then((r) => r.arrayBuffer()),
    ready,
  ]);
  const fg = palette[style].ink;
  const text = (value, x, y, size, fill = fg, anchor = "start") =>
    '<text x="' +
    x +
    '" y="' +
    y +
    '" font-family="Archivo Black" font-size="' +
    size +
    '" fill="' +
    fill +
    '" text-anchor="' +
    anchor +
    '">' +
    value +
    "</text>";
  const login = info.login;
  // Balance long handles across lines without clipping the art or the PR count
  const lines =
    login.length <= 15
      ? [login]
      : [
          login.slice(0, Math.ceil(login.length / 2)),
          login.slice(Math.ceil(login.length / 2)),
        ];
  const units = (line) =>
    [...line].reduce(
      (n, c) =>
        n +
        (/[MWmw]/.test(c)
          ? 1.1
          : /[ilI1]/.test(c)
            ? 0.5
            : /[A-Z]/.test(c)
              ? 0.86
              : 0.7),
      0,
    );
  const size = Math.min(
    lines.length === 1 ? 84 : 48,
    Math.floor(442 / Math.max(...lines.map(units))),
  );
  const handle = lines
    .map((line, i) =>
      text(line, 198, 217 - (lines.length - i - 1) * size * 1.05, size),
    )
    .join("");
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1200" height="630">' +
    '<image href="' +
    background +
    '" width="1200" height="630"/>' +
    (avatar
      ? '<image x="44" y="155" width="128" height="128" href="' + avatar + '"/>'
      : text("@", 54, 250, 88)) +
    '<rect x="44" y="155" width="128" height="128" stroke="' +
    fg +
    '" fill="none" stroke-width="4"/>' +
    handle +
    text(
      (info.available > info.total ? "Latest " : "") +
        info.total.toLocaleString("en-US") +
        " PR" +
        (info.total === 1 ? "" : "s"),
      200,
      277,
      38,
    ) +
    ["merged", "open", "closed", "repositories"]
      .map((k, i) =>
        text(
          info.counts[k],
          150 + i * 300,
          518,
          Math.min(105, Math.floor(345 / String(info.counts[k]).length)),
          i === 0 && style === "relay" ? palette[style].paper : fg,
          "middle",
        ),
      )
      .join("") +
    text(
      new Date(info.updated)
        .toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
          year: "numeric",
          timeZone: "UTC",
        })
        .toUpperCase(),
      1155,
      601,
      27,
      fg,
      "end",
    ) +
    "</svg>";
  const renderer = new Resvg(svg, {
    fitTo: { mode: "width", value: hd ? 2400 : 1200 },
    font: {
      fontBuffers: [new Uint8Array(font)],
      defaultFontFamily: "Archivo Black",
      loadSystemFonts: false,
    },
  });
  try {
    const rendered = renderer.render();
    try {
      return rendered.asPng();
    } finally {
      rendered.free();
    }
  } finally {
    renderer.free();
  }
}
