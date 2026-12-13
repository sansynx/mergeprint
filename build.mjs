import { palette, illustration } from "./prints.mjs";
import { cpSync, rmSync, readFileSync, writeFileSync } from "node:fs";
import { createCanvas, GlobalFonts, loadImage } from "@napi-rs/canvas";
import { build } from "esbuild";
import wawoff2 from "wawoff2";
rmSync("dist", { recursive: true, force: true });
cpSync("public", "dist", { recursive: true });
// Keep module exports in sync even when separate edge locations change versions
await build({
  entryPoints: ["public/app.js"],
  bundle: true,
  minify: true,
  format: "esm",
  outfile: "dist/app.js",
});
const fonts = {
  archivo: "@fontsource-variable/archivo/files/archivo-latin-wght-normal.woff2",
  plex: "@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-500-normal.woff2",
  display:
    "@fontsource/archivo-black/files/archivo-black-latin-400-normal.woff2",
};
for (const [name, file] of Object.entries(fonts)) {
  const bytes = readFileSync("node_modules/" + file);
  GlobalFonts.register(bytes, name);
  if (name === "display")
    writeFileSync("dist/display.ttf", await wawoff2.decompress(bytes));
  else writeFileSync("dist/" + name + ".woff2", bytes);
}
const orange = palette.summit.accent;
const ridge = await loadImage("public/ridge.webp");
const logo = await loadImage("public/mark.svg");
const icon = createCanvas(180, 180);
icon.getContext("2d").drawImage(logo, 0, 0, 180, 180);
writeFileSync("dist/touch.png", icon.toBuffer("image/png"));
// Use one coordinate space for the ridge and sun at every breakpoint
// Mask the bottom of the disk at the skyline so snow stays the color of paper
const mountain = createCanvas(2040, 800);
const m = mountain.getContext("2d");
m.fillStyle = "white";
m.fillRect(0, 0, 2040, 800);
m.drawImage(ridge, 0, 120, 2040, 680);
const pixels = m.getImageData(0, 0, 2040, 800).data;
m.save();
m.beginPath();
m.moveTo(860, 0);
for (let x = 860; x <= 1560; x++) {
  let y = 120;
  while (y < 750 && pixels[(y * 2040 + x) * 4] > 160) y++;
  m.lineTo(x, y);
}
m.lineTo(1560, 0);
m.closePath();
m.clip();
m.fillStyle = orange;
m.beginPath();
m.arc(1208, 255, 214, 0, Math.PI * 2);
m.fill();
m.restore();
writeFileSync("dist/summit.webp", mountain.toBuffer("image/webp", 89));
rmSync("dist/ridge.webp");
function art(home = false, scale = 1, style = "summit") {
  const { ink, paper, accent, dots } = palette[style];
  const contrast = style === "relay" ? paper : ink;
  const canvas = createCanvas(1200 * scale, 630 * scale),
    c = canvas.getContext("2d");
  c.scale(scale, scale);
  const box = (x, y, w, h, color = ink) => {
    c.fillStyle = color;
    c.fillRect(x, y, w, h);
  };
  const label = (s, x, y, size, font = "plex", align = "left", color = ink) => {
    c.textAlign = align;
    c.fillStyle = color;
    c.font = size + "px " + font;
    c.fillText(s, x, y);
  };
  box(0, 0, 1200, 630, paper);
  const end = home ? 630 : 356;
  for (let x = 9; x < 1200; x += 9)
    for (let y = 9; y < end; y += 9) box(x, y, 1.6, 1.6, dots);
  illustration(c, style, mountain, end);
  c.drawImage(logo, 44, 39, 46, 46);
  if (style !== "summit") {
    const mark = c.getImageData(44 * scale, 39 * scale, 46 * scale, 46 * scale);
    for (let i = 0; i < mark.data.length; i += 4) {
      const amount = Math.min(1, Math.max(0, (mark.data[i] - 19) / 236));
      for (let k = 0; k < 3; k++)
        mark.data[i + k] = Math.round(
          19 * (1 - amount) +
            parseInt(accent.slice(k * 2 + 1, k * 2 + 3), 16) * amount,
        );
    }
    c.putImageData(mark, 44 * scale, 39 * scale);
  }
  label("Mergeprint", 102, 76, 42, "display");
  if (home) {
    label("Your open source", 40, 230, 82, "display");
    label("contributions", 40, 319, 82, "display");
    label("GITHUB  /  EXTERNAL PULL REQUESTS", 44, 410, 26);
  } else {
    box(0, 356, 300, 194, accent);
    box(0, 356, 1200, 4);
    box(0, 550, 1200, 4);
    ["MERGED", "OPEN", "CLOSED", "REPOSITORIES"].forEach((k, i) => {
      if (i) box(i * 300, 356, 3, 194);
      label(k, i * 300 + 150, 412, 25, "plex", "center", i ? ink : contrast);
    });
    label("EXTERNAL PULL REQUESTS", 44, 600, 23);
    for (let i = 0; i < 12; i++) {
      c.fillStyle = accent;
      c.beginPath();
      c.moveTo(512 + i * 16, 577);
      c.lineTo(520 + i * 16, 577);
      c.lineTo(508 + i * 16, 601);
      c.lineTo(500 + i * 16, 601);
      c.fill();
    }
  }
  c.lineWidth = 10;
  c.strokeStyle = ink;
  c.strokeRect(0, 0, 1200, 630);
  return canvas.toBuffer("image/png");
}
writeFileSync("dist/social.png", art(true));
for (const style of Object.keys(palette)) {
  for (const scale of [1, 2])
    writeFileSync(
      "dist/print-" + style + (scale === 2 ? "-hd" : "") + ".png",
      art(false, scale, style),
    );
}
