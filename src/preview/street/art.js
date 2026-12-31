// The painted and lit artwork of the test garage: our own names and
// drawings only. Drawn once by scripts/street-assets.mjs into
// baked/art.webp (so that no device needs the fonts). RECTS: x, y, w, h in
// the 1024 picture.
export const ART = 1024;
export const RECTS = {
  mural: [0, 0, 1024, 460],
  sign: [0, 470, 700, 120],
  board: [0, 600, 700, 250],
  dash: [710, 470, 110, 380],
  shutter: [830, 470, 194, 190],
  open: [830, 670, 194, 80],
  poster: [830, 760, 90, 120],
  poster2: [930, 760, 90, 120],
  arrow: [0, 860, 380, 150],
  roof: [390, 860, 420, 160],
  tag: [820, 890, 204, 134],
};
const FONT = "'Inter Display','Inter',sans-serif";
const PINK = "#ff2f7d", CYAN = "#23e0ff", GOLD = "#ffc02e", INK = "#17131f";
const rng = (s) => () => ((s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0) / 4294967296);

function area(g, name, draw) {
  const [x, y, w, h] = RECTS[name];
  g.save(), g.beginPath(), g.rect(x, y, w, h), g.clip(), g.translate(x, y), draw(w, h), g.restore();
}
function text(g, s, x, y, size, { fill, line, width = 0, skew = -0.22, stretch = 1, spacing = 0 }) {
  g.save(), g.translate(x, y), g.transform(stretch, 0, skew, 1, 0, 0);
  g.font = `900 ${size}px ${FONT}`, g.letterSpacing = `${spacing}px`, (g.textAlign = "center"), (g.textBaseline = "middle"), (g.lineJoin = "round");
  if (line) (g.lineWidth = width), (g.strokeStyle = line), g.strokeText(s, 0, 0);
  if (fill) (g.fillStyle = fill), g.fillText(s, 0, 0);
  g.restore();
}
// A neon tube: soft halo, colour, white-hot core.
function tube(g, colour, width, path) {
  g.lineCap = g.lineJoin = "round";
  for (const [w, a, c, b] of [[width * 2.2, 0.35, colour, width * 3], [width, 1, colour, 0], [width * 0.38, 0.9, "#fff", 0]]) {
    g.save(), (g.globalAlpha = a), (g.lineWidth = w), (g.strokeStyle = c), (g.shadowColor = colour), (g.shadowBlur = b), path(), g.restore();
  }
}
function neonText(g, s, x, y, size, colour, width = size * 0.075, spacing = 0) {
  tube(g, colour, width, () => {
    g.translate(x, y), g.transform(1, 0, -0.2, 1, 0, 0);
    g.font = `800 ${size}px ${FONT}`, g.letterSpacing = `${spacing}px`, (g.textAlign = "center"), (g.textBaseline = "middle"), g.strokeText(s, 0, 0);
  });
}
// A low, wide street car seen from the side (about 5 x 1.5 units).
function streetCar(g, x, y, k, body, dark, light) {
  g.save(), g.translate(x, y), g.scale(k, k);
  const p = (pts, fill) => { g.beginPath(), pts.forEach(([a, b], i) => (i ? g.lineTo(a, b) : g.moveTo(a, b))), g.closePath(), (g.fillStyle = fill), g.fill(); };
  p([[-2.5, -0.35], [-2.45, -0.85], [-1.35, -1], [-0.75, -1.62], [0.75, -1.66], [1.45, -1.02], [2.4, -1.12], [2.55, -0.35]], body);
  p([[2.1, -1.1], [2.65, -1.42], [2.7, -1.3], [2.35, -1.08]], dark);
  p([[-1.12, -1.02], [-0.66, -1.5], [-0.05, -1.52], [-0.05, -1]], dark), p([[0.06, -1], [0.06, -1.52], [0.68, -1.54], [1.16, -1.03]], dark);
  p([[-2.48, -0.62], [2.5, -0.7], [2.5, -0.6], [-2.48, -0.5]], light), p([[-2.6, -0.25], [2.6, -0.25], [2.5, -0.38], [-2.55, -0.38]], dark);
  p([[-2.48, -0.8], [-2.1, -0.84], [-2.15, -0.68], [-2.48, -0.68]], "#fff6c8");
  for (const w of [-1.55, 1.55]) for (const [r, c] of [[0.52, body], [0.47, "#0c0a10"], [0.31, "#d9dbe2"], [0.24, "#4a4853"], [0.1, light]]) g.beginPath(), g.arc(w, -0.36, r, 0, 7), (g.fillStyle = c), g.fill();
  g.restore();
}
export function drawArt(canvas) {
  canvas.width = canvas.height = ART;
  const g = canvas.getContext("2d"), R = rng(11);
  g.fillStyle = INK, g.fillRect(0, 0, ART, ART);
  area(g, "mural", (w, h) => {
    const sky = g.createLinearGradient(0, 0, 0, h);
    [[0, "#2a1550"], [0.35, "#8a1f7a"], [0.62, "#ff3d6b"], [0.85, "#ff9a2e"], [1, "#ffd45a"]].forEach(([t, c]) => sky.addColorStop(t, c));
    g.fillStyle = sky, g.fillRect(0, 0, w, h);
    // Sun in slices, rays, dots.
    g.fillStyle = "#ffe27a";
    for (let i = 0; i < 9; i++) { const y = h * 0.28 + i * 27; g.save(), g.beginPath(), g.rect(0, y, w, 24 - i * 2), g.clip(), g.beginPath(), g.arc(w * 0.68, h * 0.62, 175, 0, 7), g.fill(), g.restore(); }
    g.fillStyle = "rgba(23,19,31,.32)";
    for (let y = 0; y < 14; y++) for (let x = 0; x < 26; x++) g.beginPath(), g.arc(x * 17 + (y % 2) * 8, y * 15 + 4, Math.max(0, 6.4 - (x + y) * 0.26), 0, 7), g.fill();
    for (const [y, t, c] of [[0.8, 26, CYAN], [0.87, 12, "#fff"], [0.92, 34, INK]]) (g.fillStyle = c), g.beginPath(), g.moveTo(0, h * y), g.lineTo(w, h * (y - 0.06)), g.lineTo(w, h * (y - 0.06) + t), g.lineTo(0, h * y + t), g.fill();
    streetCar(g, w * 0.66, h * 0.93, 118, PINK, "#1b1626", CYAN);
    for (let i = 0; i < 9; i++) (g.fillStyle = i % 2 ? "#fff" : CYAN), g.fillRect(w * 0.94 - 20 + R() * 30, h * (0.45 + i * 0.045), 40 + R() * 80, 5);
    for (const [o, c] of [[11, INK], [0, null]]) text(g, "DASH!", w * 0.315 + o, h * 0.42 + o, 205, c ? { fill: c, line: c, width: 34 } : { fill: "#fff", line: INK, width: 30 });
    text(g, "DASH!", w * 0.315, h * 0.42, 205, { fill: GOLD });
    text(g, "RUN THE CITY", w * 0.235, h * 0.75, 44, { fill: "#fff", line: INK, width: 12, spacing: 3 });
    // Spray and drips.
    for (let i = 0; i < 240; i++) (g.fillStyle = [PINK, CYAN, GOLD, "#fff"][i & 3]), (g.globalAlpha = 0.75), g.beginPath(), g.arc(R() * w, R() * h, R() ** 4 * 7 + 0.7, 0, 7), g.fill();
    g.globalAlpha = 1;
  });
  area(g, "sign", (w, h) => {
    g.fillStyle = "#0d0a14", g.fillRect(0, 0, w, h);
    neonText(g, "DASH GARAGE", w / 2, h / 2 + 3, 78, PINK, 6.5, 6);
    tube(g, CYAN, 3.4, () => { g.beginPath(), g.moveTo(14, h - 12), g.lineTo(w - 26, h - 12), g.moveTo(26, 12), g.lineTo(w - 14, 12), g.stroke(); });
  });
  area(g, "board", (w, h) => {
    g.fillStyle = "#100b1c", g.fillRect(0, 0, w, h);
    neonText(g, "CRASH", w * 0.36, h * 0.3, 106, CYAN, 9, 4);
    neonText(g, "& DASH", w * 0.6, h * 0.72, 106, PINK, 9, 4);
    tube(g, GOLD, 6, () => { g.beginPath(); for (let i = 0; i < 3; i++) g.moveTo(556 + i * 40, 34), g.lineTo(590 + i * 40, 70), g.lineTo(556 + i * 40, 106); g.stroke(); });
    tube(g, GOLD, 4, () => { g.beginPath(), g.moveTo(24, h - 26), g.lineTo(170, h - 26), g.moveTo(24, h - 44), g.lineTo(120, h - 44), g.stroke(); });
  });
  area(g, "dash", (w, h) => {
    g.fillStyle = "#0d0a14", g.fillRect(0, 0, w, h);
    ["D", "A", "S", "H"].forEach((c, i) => neonText(g, c, w / 2, 56 + i * 90, 84, i % 2 ? CYAN : GOLD, 8));
  });
  area(g, "shutter", (w, h) => {
    g.fillStyle = "#3b4250", g.fillRect(0, 0, w, h);
    g.fillStyle = CYAN, g.beginPath(), g.moveTo(0, h * 0.55), g.lineTo(w, h * 0.18), g.lineTo(w, h * 0.5), g.lineTo(0, h * 0.87), g.fill();
    text(g, "24H", w / 2, h * 0.52, 74, { fill: "#fff", line: INK, width: 16 });
    for (let y = 0; y < h; y += 12) (g.fillStyle = "rgba(0,0,0,.38)"), g.fillRect(0, y, w, 3), (g.fillStyle = "rgba(255,255,255,.16)"), g.fillRect(0, y + 4, w, 3);
  });
  area(g, "open", (w, h) => {
    g.fillStyle = "#0d0a14", g.fillRect(0, 0, w, h);
    neonText(g, "OPEN", w / 2, h / 2 + 2, 50, "#4dff9a", 5, 3);
  });
  area(g, "poster", (w, h) => { g.fillStyle = GOLD, g.fillRect(0, 0, w, h), streetCar(g, w / 2, h * 0.72, 15, INK, "#fff", PINK), text(g, "NIGHT", w / 2, 22, 20, { fill: INK }), text(g, "RUN", w / 2, h - 16, 24, { fill: PINK }); });
  area(g, "poster2", (w, h) => { g.fillStyle = PINK, g.fillRect(0, 0, w, h), (g.fillStyle = "#fff"), g.beginPath(), g.arc(w / 2, h * 0.42, 30, 0, 7), g.fill(), (g.fillStyle = INK), g.beginPath(), g.arc(w / 2, h * 0.42, 21, 0, 7), g.fill(), text(g, "TYRES", w / 2, h - 20, 22, { fill: "#fff" }); });
  area(g, "arrow", (w, h) => {
    g.fillStyle = "#0d0a14", g.fillRect(0, 0, w, h);
    tube(g, GOLD, 8, () => { g.beginPath(); for (let i = 0; i < 4; i++) g.moveTo(44 + i * 84, 24), g.lineTo(100 + i * 84, h / 2), g.lineTo(44 + i * 84, h - 24); g.stroke(); });
  });
  area(g, "tag", (w, h) => {
    // (On its own wash of colour: it hangs on a pier between two windows.)
    g.fillStyle = "#1d1826", g.fillRect(0, 0, w, h);
    for (const [r, c] of [[62, PINK], [48, GOLD], [33, CYAN]]) (g.fillStyle = c), g.beginPath(), g.ellipse(w / 2, h * 0.52, r * 1.5, r, -0.12, 0, 7), g.fill();
    text(g, "CD", w / 2, h * 0.55, 104, { fill: "#fff", line: INK, width: 20 });
    g.strokeStyle = GOLD, (g.lineWidth = 6), g.beginPath(), g.moveTo(64, 26), g.lineTo(74, 8), g.lineTo(88, 22), g.lineTo(102, 5), g.lineTo(116, 21), g.lineTo(131, 7), g.lineTo(138, 25), g.stroke();
    for (let i = 0; i < 60; i++) (g.fillStyle = [PINK, CYAN, "#fff"][i % 3]), g.beginPath(), g.arc(R() * w, R() * h, R() ** 3 * 4 + 0.5, 0, 7), g.fill();
    for (let i = 0; i < 7; i++) g.fillRect(40 + R() * 130, h * 0.72, 3, 12 + R() * 26);
  });
  area(g, "roof", (w, h) => {
    g.fillStyle = "#2b2933", g.fillRect(0, 0, w, h);
    text(g, "DASH", w / 2, h * 0.53, 150, { fill: "#f4efe6", stretch: 0.92 });
    for (let i = 0; i < 700; i++) (g.fillStyle = "rgba(43,41,51,.6)"), g.fillRect(R() * w, R() * h, R() ** 3 * 22 + 1, R() ** 3 * 9 + 1);
  });
  return canvas;
}
