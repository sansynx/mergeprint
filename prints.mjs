export const palette = {
  summit: {
    paper: "#f6f5ed",
    ink: "#141410",
    accent: "#ff5927",
    dots: "#deddd5",
  },
  relay: {
    paper: "#101b1a",
    ink: "#efffea",
    accent: "#c1ff59",
    dots: "#33443d",
  },
  tide: {
    paper: "#fff3de",
    ink: "#192460",
    accent: "#ff795b",
    dots: "#e7d9ca",
  },
};
export function illustration(c, style, mountain, end) {
  c.save();
  c.beginPath();
  c.rect(0, 0, 1200, end);
  c.clip();
  function disc(x, y, r, color) {
    c.fillStyle = color;
    c.beginPath();
    c.arc(x, y, r, 0, 2 * Math.PI);
    c.fill();
  }
  const { ink, accent, paper } = palette[style];
  if (style === "summit") {
    c.globalCompositeOperation = "multiply";
    c.drawImage(mountain, 390, end - 318, 810, 318);
    c.globalCompositeOperation = "source-over";
    const fade = c.createLinearGradient(545, end - 20, 730, end);
    fade.addColorStop(0, paper);
    fade.addColorStop(1, "rgba(246,245,237,0)");
    c.fillStyle = fade;
    c.fillRect(488, end - 205, 248, 205);
  } else if (style === "relay") {
    // Parallel tracks turn into a branching transit map
    const rails = ["#398e77", "#5fcdc0", ink, accent, "#9adc52", "#4f8960"];
    for (let i = 0; i < 6; i++) {
      const y = 325 - i * 30;
      c.strokeStyle = rails[i];
      c.lineWidth = 17;
      c.beginPath();
      c.moveTo(627 + i * 20, 450);
      c.lineTo(627 + i * 20, 410 - i * 10);
      c.lineTo(800 - i * 10, y);
      c.lineTo(890 - i * 10, y);
      c.bezierCurveTo(
        970 - i * 10,
        y,
        993 - i * 10,
        y - 130,
        1085 - i * 10,
        y - 130,
      );
      c.lineTo(1250, y - 130);
      c.stroke();
      if (i % 2 === 1) {
        const x = 867 - i * 10;
        disc(x, y, 16, rails[i]);
        disc(x, y, 8, paper);
      }
      if (i % 2 === 0) {
        disc(1115, y - 130, 16, rails[i]);
        disc(1115, y - 130, 8, paper);
      }
    }
    for (let i = 0; i < 3; i++) {
      c.fillStyle = accent;
      c.beginPath();
      c.moveTo(690 + i * 24, 46);
      c.lineTo(706 + i * 24, 62);
      c.lineTo(690 + i * 24, 78);
      c.lineTo(701 + i * 24, 78);
      c.lineTo(717 + i * 24, 62);
      c.lineTo(701 + i * 24, 46);
      c.fill();
    }
  } else {
    // A setting sun behind a stack of individually drawn waves
    disc(969, 166, 126, accent);
    for (let i = 0; i < 10; i++) {
      c.fillStyle = paper;
      c.fillRect(838, 141 + i * 12, 264, i * 0.8 + 1);
    }
    for (let i = 0; i < 11; i++) {
      const base = 230 + i * 16;
      c.beginPath();
      c.moveTo(567, 378);
      c.bezierCurveTo(720, 344, 729 + i * 4, base - 104, 885, base - 24);
      c.bezierCurveTo(1040, base + 38, 1086, base - 103, 1210, base - 97);
      c.lineTo(1210, 400);
      c.lineTo(567, 400);
      c.closePath();
      c.fillStyle = ["#94b1ff", "#5869da", "#3646b2", ink][
        Math.min(3, Math.floor(i / 2))
      ];
      c.fill();
      c.lineWidth = 3;
      c.strokeStyle = paper;
      c.stroke();
    }
    for (const [x, y, r] of [
      [720, 106, 16],
      [788, 65, 23],
      [821, 107, 11],
    ]) {
      c.strokeStyle = ink;
      c.lineWidth = 4;
      c.beginPath();
      c.moveTo(x - r, y);
      c.quadraticCurveTo(x - 4, y, x, y + 9);
      c.quadraticCurveTo(x + 3, y - 3, x + r, y - 5);
      c.stroke();
    }
  }
  c.restore();
}
