import { cpSync, rmSync, readFileSync, writeFileSync } from "node:fs";
import { createCanvas, GlobalFonts, loadImage } from "@napi-rs/canvas";
import wawoff2 from "wawoff2";
import { themes } from "./public/common.js";
rmSync("dist", { recursive: true, force: true });
cpSync("public", "dist", { recursive: true });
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
const ink = "#141410",
  paper = "#f6f5ed",
  orange = "#ff5927";
const ridge = await loadImage("public/ridge.webp");
const logo = await loadImage("public/mark.svg");
const icon = createCanvas(180, 180);
icon.getContext("2d").drawImage(logo, 0, 0, 180, 180);
writeFileSync("dist/touch.png", icon.toBuffer("image/png"));
function art(theme, home = false) {
  const canvas = createCanvas(1200, 630),
    c = canvas.getContext("2d");
  const bg = { summit: paper, orbit: "#201936", weave: "#f8ecbe" }[theme];
  const accent = { summit: orange, orbit: "#bda5ff", weave: "#1745dc" }[theme];
  const fg = theme === "orbit" ? paper : ink;
  const box = (x, y, w, h, color) => {
    c.fillStyle = color;
    c.fillRect(x, y, w, h);
  };
  const circle = (x, y, r, color) => {
    c.fillStyle = color;
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
  };
  const label = (s, x, y, size, font = "plex", color = fg, align = "left") => {
    c.textAlign = align;
    c.fillStyle = color;
    c.font = size + "px " + font;
    c.fillText(s, x, y);
  };
  box(0, 0, 1200, 630, bg);
  c.save();
  c.beginPath();
  c.rect(0, 0, 1200, home ? 630 : 414);
  c.clip();
  if (theme === "summit") {
    const end = home ? 630 : 414;
    circle(867, end - 174, 132, orange);
    c.globalCompositeOperation = "multiply";
    c.drawImage(ridge, 300, end - 300, 900, 300);
    c.globalCompositeOperation = "source-over";
    const fade = c.createLinearGradient(540, end - 70, 720, end);
    fade.addColorStop(0, paper);
    fade.addColorStop(1, "rgba(246,245,237,0)");
    box(300, end - 301, 440, 301, fade);
  } else if (theme === "orbit") {
    for (let i = 0; i < 21; i++) {
      c.beginPath();
      c.ellipse(
        982,
        217,
        93 + i * 13,
        42 + i * 7,
        -0.89 + i * 0.027,
        0,
        2 * Math.PI,
      );
      c.strokeStyle = accent;
      c.lineWidth = 6;
      c.stroke();
    }
    circle(982, 217, 56, "#ff8656");
    circle(803, 316, 19, paper);
    circle(1130, 92, 10, paper);
  } else {
    c.translate(690, -30);
    for (let j = 0; j < 4; j++)
      for (let i = 0; i < 5; i++) {
        c.save();
        c.translate(64 + i * 128, 64 + j * 128);
        c.rotate((Math.PI / 2) * ((i + j) % 4));
        box(-64, -64, 128, 128, (i + j) % 3 === 0 ? "#ff713f" : accent);
        for (let k = 0; k < 5; k++) {
          c.beginPath();
          c.arc(-64, -64, 14 + k * 25, 0, Math.PI / 2);
          c.strokeStyle = bg;
          c.lineWidth = 12;
          c.stroke();
        }
        c.restore();
      }
  }
  c.restore();
  c.drawImage(logo, 42, 38, 50, 50);
  label("Mergeprint", 107, 78, 44, "display");
  if (home) {
    label("Your open source", 40, 234, 81, "display");
    label("contributions.", 40, 320, 81, "display");
    label("GITHUB  /  EXTERNAL PULL REQUESTS", 44, 415, 26);
  } else {
    label("EXTERNAL PULL REQUESTS", 44, 373, 26);
    box(0, 414, 300, 216, accent);
    box(0, 414, 1200, 4, fg);
    ["MERGED", "OPEN", "CLOSED", "REPOS"].forEach((s, i) => {
      if (i) box(i * 300, 414, 3, 216, fg);
      label(
        s,
        i * 300 + 150,
        592,
        26,
        "plex",
        !i ? (theme === "weave" ? paper : ink) : fg,
        "center",
      );
    });
  }
  c.strokeStyle = ink;
  c.lineWidth = 12;
  c.strokeRect(0, 0, 1200, 630);
  return canvas.toBuffer("image/png");
}
for (const t of themes) writeFileSync("dist/" + t + ".png", art(t));
writeFileSync("dist/social.png", art("summit", true));
