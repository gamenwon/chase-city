// The one picture every building of the new DOWNTOWN shares: windows, shop
// fronts, signs, wall paintings, cornices, roof parts, the inside of a
// broken building. Drawn once by scripts/downtown-assets.mjs into
// atlas.webp (colour; clear = the wall behind shows) and atlas-l.webp
// (red: light it gives, green: gloss, blue: the light is lamp-warm rather
// than its own colour). Our own names and drawings only.
import { BRANDS } from "../../world/brands.js";
export const ATLAS = 2048, TALL = 2560; // its size in pixels, across and down
export const RECTS = {
  mural: [0, 0, 800, 1090],
  shopA: [810, 0, 420, 360], shopB: [1240, 0, 420, 360], door: [1670, 0, 190, 360], hut: [1870, 0, 120, 240],
  ...Object.fromEntries(["sash", "sashLit", "sashBlind", "sashCurtain", "sashUnit", "sashPlant", "sashBoard", "arch", "archLit", "archBlind", "archCurtain", "steel", "steelLit", "steelBroken"].map((k, i) => [k, [810 + (i % 7) * 175, 370 + Math.floor(i / 7) * 246, 170, 240]])),
  sign: [810, 862, 1024, 136], blade: [1844, 862, 170, 600], sign2: [810, 1004, 700, 90],
  awning: [0, 1100, 1024, 110], valance: [0, 1214, 1024, 60], cornice: [0, 1278, 1024, 110], belt: [0, 1392, 1024, 44],
  tagA: [1034, 1100, 400, 200], tagB: [1440, 1100, 330, 200], posters: [1034, 1336, 380, 230], steelDoor: [1420, 1310, 170, 330],
  fan: [1600, 1310, 160, 160], unit: [1600, 1474, 220, 150],
  roofArt: [0, 1440, 640, 330], patch: [0, 1776, 500, 260], skylight: [650, 1440, 370, 220], staves: [650, 1666, 370, 100], tagC: [780, 1776, 250, 200],
  room0: [1034, 1650, 250, 185], room1: [1290, 1650, 250, 185], room2: [1034, 1842, 250, 185], room3: [1290, 1842, 250, 185], shutter: [1550, 1640, 240, 206], shopC: [1800, 1640, 240, 206], shopD: [1800, 1850, 240, 206], shopE: [1550, 1850, 240, 206],
  skater: [1330, 2064, 360, 492], racer: [1700, 2064, 340, 190], phones: [1700, 2262, 166, 166], piston: [1874, 2262, 166, 294], tagD: [1700, 2436, 166, 118],
  // Every shop's name (world/brands.js), four to a row.
  ...Object.fromEntries(Object.keys(BRANDS).map((k, i) => [`shop:${k}`, [(i % 4) * 330, 2064 + Math.floor(i / 4) * 62, 326, 58]])),
};
export const C = { ink: "#231f28", cream: "#ecdcb9", brick: "#b2472f", mustard: "#e8a62c", orange: "#df6227", red: "#c8382b", teal: "#2f8b84", deep: "#1f3b45", sky: "#8fc0c4", steel: "#59616b", dark: "#2b2a33", warm: "#ffd28a" };
export const FONT = "'Inter Display','Inter',sans-serif";
const rng = (s) => () => ((s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0) / 4294967296);
let R = rng(3);

// Both pictures are drawn by the same calls: L is the light one's canvas.
export function drawAtlas(colour, light) {
  R = rng(3);
  (colour.width = ATLAS), (colour.height = TALL), (light.width = ATLAS / 2), (light.height = TALL / 2);
  const g = colour.getContext("2d"), l = light.getContext("2d");
  (l.fillStyle = "#003000"), l.fillRect(0, 0, ATLAS, TALL), l.scale(0.5, 0.5);
  for (const [name, draw] of Object.entries(DRAW)) for (const key of name === "shop:" ? Object.keys(RECTS).filter((k) => k.startsWith(name)) : name.split("|")) {
    const [x, y, w, h] = RECTS[key];
    R = rng(x * 31 + y * 7 + 3); // (each its own dice: one redrawn leaves the rest alone)
    for (const c of [g, l]) c.save(), c.beginPath(), c.rect(x, y, w, h), c.clip(), c.translate(x, y);
    draw(g, w, h, l, key), g.restore(), l.restore();
  }
}
const poly = (g, fill, ...p) => { g.beginPath(), p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))), g.closePath(), (g.fillStyle = fill), g.fill(); };
const box = (g, fill, x, y, w, h) => ((g.fillStyle = fill), g.fillRect(x, y, w, h));
const round = (g, fill, x, y, w, h, r) => (g.beginPath(), g.roundRect(x, y, w, h, r), (g.fillStyle = fill), g.fill());
const dot = (g, fill, x, y, r) => (g.beginPath(), g.arc(x, y, r, 0, 7), (g.fillStyle = fill), g.fill());
const fade = (g, x0, y0, x1, y1, ...stops) => { const q = g.createLinearGradient(x0, y0, x1, y1); stops.forEach((c, i) => q.addColorStop(i / (stops.length - 1), c)); return q; };
function type(g, s, x, y, size, fill, { line, width = 0, skew = 0, stretch = 1, spacing = 0, weight = 900, align = "center" } = {}) {
  g.save(), g.translate(x, y), g.transform(stretch, 0, skew, 1, 0, 0);
  g.font = `${weight} ${size}px ${FONT}`, (g.letterSpacing = `${spacing}px`), (g.textAlign = align), (g.textBaseline = "middle"), (g.lineJoin = "round");
  if (line) (g.lineWidth = width), (g.strokeStyle = line), g.strokeText(s, 0, 0);
  if (fill) (g.fillStyle = fill), g.fillText(s, 0, 0);
  g.restore();
}
// Age: specks, streaks and chips over what is there (never where it is clear).
function wear(g, w, h, { specks = 200, streaks = 10, chips = 0, dark = 0.16 } = {}) {
  g.save(), (g.globalCompositeOperation = "source-atop");
  for (let i = 0; i < specks; i++) box(g, R() > 0.5 ? `rgba(20,14,18,${R() * dark})` : `rgba(255,240,215,${R() * dark})`, R() * w, R() * h, 1 + R() ** 3 * w * 0.05, 1 + R() ** 3 * h * 0.03);
  for (let i = 0; i < streaks; i++) { const x = R() * w, y = R() * h * 0.6, a = R() * dark; box(g, fade(g, 0, y, 0, h, `rgba(30,18,16,${a})`, "rgba(30,18,16,0)"), x, y, 2 + R() * 8, h); }
  g.globalCompositeOperation = "destination-out";
  for (let i = 0; i < chips; i++) { const x = R() * w, y = R() * h, r = 2 + R() ** 4 * 26; poly(g, "#000", ...Array.from({ length: 7 }, (_, j) => { const a = j * 0.9, q = r * (0.5 + R() * 0.7); return [x + Math.cos(a) * q * 1.5, y + Math.sin(a) * q]; })); }
  g.restore();
}
// A hatchback like our own first car, from the side (about 5 x 2 units).
function hatch(g, x, y, k, turn, body = C.mustard, line = C.ink) {
  g.save(), g.translate(x, y), g.rotate(turn), g.scale(k, k);
  poly(g, line, [-2.35, 0.02], [-2.45, -1.0], [-1.95, -1.15], [-1.4, -2.2], [0.75, -2.25], [1.35, -1.2], [2.3, -1.0], [2.45, 0.02]);
  poly(g, body, [-2.2, -0.12], [-2.3, -0.92], [-1.82, -1.05], [-1.3, -2.06], [0.66, -2.1], [1.25, -1.06], [2.18, -0.9], [2.3, -0.12]);
  poly(g, "#fff3c9", [-1.28, -2.05], [0.66, -2.09], [0.72, -1.99], [-1.33, -1.95]);
  poly(g, "#2c3a45", [-1.62, -1.12], [-1.2, -1.9], [-0.42, -1.92], [-0.42, -1.1]), poly(g, "#2c3a45", [-0.26, -1.1], [-0.26, -1.92], [0.58, -1.94], [1.02, -1.08]);
  poly(g, "#6f98a0", [-1.3, -1.5], [-1.1, -1.88], [-0.8, -1.88], [-1.1, -1.3]), poly(g, "#6f98a0", [0.1, -1.4], [0.3, -1.9], [0.52, -1.9], [0.4, -1.35]);
  poly(g, C.orange, [-2.26, -0.62], [2.24, -0.6], [2.27, -0.42], [-2.24, -0.42]), box(g, "#fff6d8", 2.0, -0.88, 0.26, 0.24), box(g, C.red, -2.3, -0.9, 0.14, 0.26);
  for (const q of [-1.42, 1.42]) for (const [r, c] of [[0.62, line], [0.36, C.cream], [0.2, line]]) dot(g, c, q, -0.08, r);
  g.restore();
}
// A radio-cassette with two speakers.
function boombox(g, x, y, w, h) {
  g.save(), g.translate(x, y);
  (g.strokeStyle = C.ink), (g.lineWidth = h * 0.09), g.beginPath(), g.roundRect(w * 0.16, -h * 0.2, w * 0.68, h * 0.4, 14), g.stroke();
  round(g, C.ink, -10, -10, w + 20, h + 20, 24), round(g, "#cfd2cc", 0, 0, w, h, 16), round(g, "#8b9298", 0, h * 0.86, w, h * 0.14, 14), box(g, "#e9ebe2", 10, 8, w - 20, 8);
  for (const s of [0.2, 0.8]) for (const [r, c] of [[0.37, C.ink], [0.32, "#4c525b"], [0.27, C.ink], [0.2, "#343943"], [0.1, C.mustard], [0.05, C.ink]]) dot(g, c, w * s, h * 0.6, r * h);
  round(g, C.ink, w * 0.355, h * 0.36, w * 0.29, h * 0.42, 8), round(g, C.red, w * 0.375, h * 0.42, w * 0.25, h * 0.28, 5), box(g, C.cream, w * 0.395, h * 0.46, w * 0.21, h * 0.1), round(g, C.ink, w * 0.42, h * 0.58, w * 0.16, h * 0.09, 6);
  for (const s of [0.455, 0.545]) dot(g, C.cream, w * s, h * 0.625, h * 0.03);
  round(g, C.ink, w * 0.05, h * 0.07, w * 0.9, h * 0.15, 6), box(g, C.orange, w * 0.07, h * 0.1, w * 0.56, h * 0.09);
  for (let i = 0; i < 18; i++) box(g, C.ink, w * (0.09 + i * 0.03), h * 0.1, 3, h * (i % 3 ? 0.04 : 0.08));
  for (let i = 0; i < 4; i++) dot(g, "#e9ebe2", w * (0.69 + i * 0.07), h * 0.145, h * 0.05);
  for (let i = 0; i < 6; i++) box(g, i ? "#59616b" : C.red, w * (0.36 + i * 0.048), h * 0.8, w * 0.04, h * 0.06);
  g.restore();
}
// Bubble letters with their shine and drop shadow.
function throwUp(g, s, x, y, size, fill, line, shine, o = {}) {
  const t = { skew: -0.12, spacing: -size * 0.05, ...o };
  type(g, s, x + size * 0.07, y + size * 0.08, size, line, { ...t, line, width: size * 0.34 }), type(g, s, x, y, size, fill, { ...t, line: C.cream, width: size * 0.3 });
  type(g, s, x, y, size, fill, { ...t, line, width: size * 0.2 }), type(g, s, x, y, size, fill, { ...t, line: fill, width: size * 0.07 });
  g.save(), g.beginPath(), g.rect(x - size * 4, y - size * 0.42, size * 8, size * 0.2), g.clip(), type(g, s, x, y, size, shine, t), g.restore();
}
function crown(g, x, y, w, c) { g.save(), (g.strokeStyle = c), (g.lineWidth = w * 0.13), (g.lineJoin = g.lineCap = "round"), g.beginPath(), [[0, 1], [-0.1, 0.2], [0.27, 0.6], [0.5, 0], [0.73, 0.6], [1.1, 0.2], [1, 1], [0, 1]].forEach(([a, b], i) => (i ? g.lineTo : g.moveTo).call(g, x + a * w, y + b * w * 0.7)), g.stroke(), g.restore(); }

// Glass: a cool dark pane with the sky in it; lit: a warm room.
function glass(g, l, x, y, w, h, room = 0) {
  box(g, fade(g, x, y, x, y + h, "#1d2731", "#2f4350", "#40606c"), x, y, w, h);
  if (room) box(g, fade(g, x, y, x, y + h, "#c98a45", "#8d5630", "#4b3230"), x, y, w, h);
  g.save(), g.beginPath(), g.rect(x, y, w, h), g.clip();
  for (const [a, b, o] of [[0.1, 0.22, 0.3], [0.4, 0.07, 0.2]]) poly(g, `rgba(190,226,228,${o})`, [x + w * a, y + h], [x + w * (a + b), y + h], [x + w * (a + b) + h * 0.45, y], [x + w * a + h * 0.45, y]);
  box(g, "rgba(12,10,18,.45)", x, y, w, h * 0.07), box(g, "rgba(12,10,18,.4)", x, y, w * 0.06, h), g.restore();
  box(l, room ? "#c8c0ff" : "#00d800", x, y, w, h);
}
const DRAW = {
  mural(g, w, h, l) {
    box(l, fade(l, 0, 0, 0, h, "#b03000", "#703000", "#383000"), 0, 0, w, h);
    // Painted straight on the brick: its edges are rough.
    const cx = w * 0.5, cy = h * 0.5;
    poly(g, C.orange, [14, 40], [w * 0.4, 12], [w - 16, 34], [w - 10, h * 0.5], [w - 26, h - 20], [w * 0.5, h - 8], [18, h - 30], [8, h * 0.45]);
    g.save(), (g.globalCompositeOperation = "source-atop");
    for (let i = 0; i < 18; i++) { const a = (i / 18) * Math.PI * 2 + 0.09, b = a + Math.PI / 18; poly(g, i % 3 ? C.mustard : C.cream, [cx, cy], [cx + Math.cos(a) * 1400, cy + Math.sin(a) * 1400], [cx + Math.cos(b) * 1400, cy + Math.sin(b) * 1400]); }
    dot(g, C.red, cx, cy * 0.84, 330), dot(g, C.orange, cx, cy * 0.84, 296);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 24; x++) dot(g, C.red, x * 34 + (y % 2) * 17, 20 + y * 26, Math.max(0, 9 - y * 0.62));
    poly(g, C.teal, [0, h * 0.7], [w, h * 0.62], [w, h], [0, h]), poly(g, C.cream, [0, h * 0.7], [w, h * 0.62], [w, h * 0.64], [0, h * 0.72]), poly(g, C.deep, [0, h * 0.86], [w, h * 0.8], [w, h], [0, h]);
    // Speed squares.
    for (let i = 0; i < 22; i++) for (let j = 0; j < 2; j++) if ((i + j) & 1) box(g, C.ink, i * 38, h * 0.735 - i * 3.2 + j * 26, 38, 26);
    g.restore();
    boombox(g, 86, h * 0.41, w - 172, 300);
    // Our car, out over the top of it.
    for (const [y, x] of [[0.3, 40], [0.335, 76], [0.365, 30]]) poly(g, C.cream, [x, h * y], [x + 190, h * y - 26], [x + 190, h * y - 14], [x, h * y + 10]);
    hatch(g, w * 0.55, h * 0.375, 118, -0.2);
    throwUp(g, "CRASH", w * 0.5, h * 0.81, 190, C.cream, C.ink, "#ffffff", { stretch: 0.98 });
    crown(g, w * 0.12, h * 0.08, 120, C.ink), type(g, "PLAY IT LOUD", w * 0.62, h * 0.085, 62, C.ink, { skew: -0.1, spacing: 2 });
    type(g, "EST. 1986 · CRASH & DASH CITY", w * 0.5, h * 0.955, 34, C.mustard, { spacing: 4 });
    wear(g, w, h, { specks: 900, streaks: 40, chips: 150 });
  },
  "shopA|shopB"(g, w, h, l, key) {
    box(g, C.dark, 0, 0, w, h), box(l, "#a0b8ff", 12, 12, w - 24, h - 64);
    box(g, fade(g, 0, 0, 0, h, "#7a4a2c", "#d9a35c", "#a5683a"), 12, 12, w - 24, h - 64);
    if (key === "shopA") {
      // Record sleeves on the back wall and in crates.
      const P = [C.red, C.teal, C.mustard, C.cream, C.deep, C.orange];
      for (let j = 0; j < 2; j++) for (let i = 0; i < 6; i++) { const x = 28 + i * 63, y = 24 + j * 72, c = P[(i * 5 + j * 2) % 6]; box(g, "rgba(30,16,14,.4)", x + 4, y + 5, 54, 60), box(g, c, x, y, 54, 60), dot(g, C.ink, x + 27, y + 33, 17), dot(g, P[(i + j * 3 + 1) % 6], x + 27, y + 33, 6); }
      for (let i = 0; i < 3; i++) { const x = 26 + i * 126; for (let q = 0; q < 12; q++) box(g, P[(q * 7 + i) % 6], x + 5 + q * 8.6, 178 + (q % 3) * 7, 7.4, 60); box(g, "#6b4226", x, 206, 114, 88), box(g, "#8d5a34", x + 4, 211, 106, 24), box(g, "#8d5a34", x + 4, 242, 106, 24), box(g, "#4a2c1c", x + 38, 217, 38, 10); }
    } else {
      box(g, "#5a3524", 12, 186, w - 24, 12), boombox(g, 34, 92, 168, 88), boombox(g, 236, 108, 134, 70);
      for (let i = 0; i < 9; i++) { const x = 26 + i * 42; box(g, [C.red, C.teal, C.mustard][i % 3], x, 206 + (i % 2) * 6, 36, 26), box(g, C.cream, x + 4, 210 + (i % 2) * 6, 28, 8), box(g, [C.mustard, C.orange, C.teal][i % 3], x, 240, 36, 26), box(g, C.ink, x + 8, 252, 20, 8); }
      type(g, "TAPES", w * 0.5, 50, 58, C.cream, { line: C.red, width: 16, skew: -0.12 });
    }
    poly(g, "rgba(220,240,238,.2)", [60, h], [130, h], [300, 0], [230, 0]), poly(g, "rgba(220,240,238,.14)", [150, h], [170, h], [340, 0], [320, 0]), box(g, "rgba(20,12,18,.5)", 0, 0, w, 26);
    // Frame, mullions, the painted panel under the window.
    for (const x of [0, w * 0.333 - 4, w * 0.666 - 4, w - 12]) box(g, C.dark, x, 0, 12, h), box(g, "#4b4a55", x + 2, 0, 3, h - 52), box(l, "#003000", x, 0, 12, h);
    box(g, C.dark, 0, 0, w, 12), box(g, C.deep, 0, h - 52, w, 52), box(g, "#3a6470", 0, h - 52, w, 5);
    for (let i = 0; i < 3; i++) (g.strokeStyle = "#13272f"), (g.lineWidth = 4), g.strokeRect(18 + i * w * 0.333, h - 38, w * 0.333 - 30, 26);
    wear(g, w, h, { specks: 60, streaks: 4 });
  },
  door(g, w, h, l) {
    box(g, C.dark, 0, 0, w, h), glass(g, l, 14, 14, w - 28, 62, 1), box(g, C.red, 14, 88, w - 28, h - 88), box(g, "#e0584a", 14, 88, w - 28, 5), glass(g, l, 38, 112, w - 76, 150, 1);
    round(g, C.cream, 54, 150, w - 108, 46, 6), type(g, "OPEN", w / 2, 174, 26, C.red), box(l, "#603000", 54, 150, w - 108, 46);
    (g.strokeStyle = "#8c241b"), (g.lineWidth = 5), g.strokeRect(38, 282, w - 76, 56), box(g, C.mustard, w - 34, 196, 8, 56), wear(g, w, h, { specks: 40, streaks: 3 });
  },
  hut(g, w, h) {
    box(g, "#4a515b", 0, 0, w, h), box(g, "#6d7681", 8, 8, w - 16, h - 8), box(g, "#828c96", 8, 8, w - 16, 5), box(g, C.ink, w - 30, h * 0.5, 9, 24);
    for (let i = 0; i < 6; i++) box(g, "#3f454e", 26, 34 + i * 11, w - 52, 5);
    type(g, "KD", w * 0.45, h * 0.72, 48, C.mustard, { skew: -0.2, line: C.ink, width: 8 }), wear(g, w, h, { specks: 60, streaks: 6 });
  },
  "sash|sashLit|sashBlind|sashCurtain|sashUnit|sashPlant|sashBoard|arch|archLit|archBlind|archCurtain|steel|steelLit|steelBroken"(g, w, h, l, key) {
    const arch = key.startsWith("arch"), steel = key.startsWith("steel"), what = key.replace(/^(sash|arch|steel)/, ""), F = steel ? "#33343e" : C.cream, S = steel ? "#1d1d25" : "#a8916c", H = steel ? "#5a5d69" : "#fff6dc";
    if (arch) {
      // Voussoirs round the head, the frame inside them.
      for (const c of [g, l]) c.save();
      const cx = w / 2, cy = 88;
      for (let i = 0; i < 9; i++) { const a = Math.PI + (i / 9) * Math.PI, b = a + Math.PI / 9 - 0.03, q = i === 4 ? 92 : 84; poly(g, i % 2 ? "#d3bf97" : C.cream, [cx + Math.cos(a) * 58, cy + Math.sin(a) * 58], [cx + Math.cos(a) * q, cy + Math.sin(a) * q], [cx + Math.cos(b) * q, cy + Math.sin(b) * q], [cx + Math.cos(b) * 58, cy + Math.sin(b) * 58]); }
      for (const c of [g, l]) c.beginPath(), c.arc(cx, cy, 62, Math.PI, 0), c.lineTo(cx + 62, h), c.lineTo(cx - 62, h), c.closePath(), c.clip();
    }
    const x0 = arch ? 23 : 8, W = w - x0 * 2, y0 = arch ? 26 : 6, Hh = h - y0 - 2;
    box(g, S, x0, y0, W, Hh), box(g, F, x0 + 3, y0 + 3, W - 6, Hh - 3), box(g, H, x0 + 3, y0 + 3, 4, Hh);
    const cols = steel ? 3 : 2, rows = steel ? 4 : 2, m = steel ? 6 : 9, e = steel ? 9 : 14, cw = (W - e * 2 - m * (cols - 1)) / cols, ch = (Hh - e * 2 - m * (rows - 1)) / rows, lit = /Lit|Plant/.test(what);
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const x = x0 + e + i * (cw + m), y = y0 + e + j * (ch + m);
      box(g, "#14131a", x - 2, y - 3, cw + 3, ch + 4), glass(g, l, x, y, cw, ch, lit);
      if (what === "Broken" && (i * 3 + j) % 4 === 1) poly(g, "#0d0c12", [x + 4, y + 8], [x + cw * 0.5, y], [x + cw - 3, y + ch * 0.4], [x + cw * 0.7, y + ch - 3], [x + 5, y + ch * 0.8]);
    }
    if (steel && what === "Lit") box(g, "rgba(60,30,24,.45)", x0 + 8, y0 + Hh * 0.62, W - 16, Hh * 0.36);
    if (!steel) box(g, F, x0 + 4, y0 + Hh / 2 - 7, W - 8, 13), box(g, H, x0 + 4, y0 + Hh / 2 - 7, W - 8, 3), box(g, S, x0 + 4, y0 + Hh / 2 + 6, W - 8, 3);
    if (what === "Blind") for (let i = 0; i < 9; i++) box(g, i % 2 ? "#cdbb93" : "#e6d5ad", x0 + e, y0 + e + i * 9, W - e * 2, 8), box(l, "#200030", x0 + e, y0 + e, W - e * 2, 82);
    if (what === "Curtain") for (const s of [0, 1]) poly(g, C.orange, [x0 + (s ? W - e : e), y0 + e], [x0 + (s ? W - 60 : 60), y0 + e], [x0 + (s ? W - 30 : 30), y0 + Hh - e], [x0 + (s ? W - e : e), y0 + Hh - e]), poly(g, "#a8451c", [x0 + (s ? W - e - 14 : e + 14), y0 + e], [x0 + (s ? W - 40 : 40), y0 + e], [x0 + (s ? W - 26 : 26), y0 + Hh - e], [x0 + (s ? W - e - 8 : e + 8), y0 + Hh - e]);
    if (what === "Unit") round(g, "#15141b", x0 + 22, y0 + Hh * 0.58, W - 40, 82, 4), round(g, "#c9c7bb", x0 + 18, y0 + Hh * 0.56, W - 36, 78, 4), [0, 1, 2, 3, 4].forEach((i) => box(g, "#77787a", x0 + 26, y0 + Hh * 0.56 + 12 + i * 12, W - 52, 5));
    if (what === "Plant") { box(g, C.brick, x0 + 28, h - 44, W - 56, 30); for (let i = 0; i < 16; i++) dot(g, ["#3d6b34", "#5b8c3e", "#7aa84a"][i % 3], x0 + 30 + R() * (W - 60), h - 60 - R() * 40, 8 + R() * 8); }
    if (what === "Board") for (let i = 0; i < 6; i++) { g.save(), g.translate(w / 2, 30 + i * 38), g.rotate((R() - 0.5) * 0.12), box(g, "#3b2417", -W / 2 + 2, -13, W - 4, 32), box(g, i % 2 ? "#a87445" : "#93623a", -W / 2 + 2, -15, W - 4, 29), dot(g, "#33251d", -W / 2 + 14, 0, 3), dot(g, "#33251d", W / 2 - 14, 0, 3), g.restore(); }
    if (what === "Board") box(l, "#003000", 0, 0, w, h), type(g, "NO", w / 2, h / 2, 74, C.red, { skew: -0.2 });
    box(g, "rgba(24,14,20,.45)", x0, y0, W, 9), wear(g, w, h, { specks: 30, streaks: 3 });
    if (arch) for (const c of [g, l]) c.restore();
  },
  sign(g, w, h, l) {
    box(g, C.deep, 0, 0, w, h), box(g, C.cream, 8, 8, w - 16, h - 16), box(g, C.deep, 14, 14, w - 28, h - 28);
    [C.red, C.orange, C.mustard].forEach((c, i) => { for (const s of [0, 1]) box(g, c, s ? w - 196 : 22, 34 + i * 24, 174, 17); });
    for (const x of [196, w - 196]) poly(g, C.deep, [x - 28, 20], [x + 30, 20], [x + 30, h - 20], [x - 28, h - 20]);
    type(g, "TURBO TAPES", w / 2, h / 2 + 5, 92, C.cream, { line: C.ink, width: 14, skew: -0.14, spacing: 1 });
    box(l, "#701000", 14, 14, w - 28, h - 28), wear(g, w, h, { specks: 200, streaks: 14 });
  },
  sign2(g, w, h, l) { box(g, C.red, 0, 0, w, h), box(g, C.cream, 0, 0, w, 7), box(g, C.cream, 0, h - 7, w, 7), type(g, "RECORDS · RADIO · REPAIRS", w / 2, h / 2 + 2, 44, C.cream, { spacing: 2 }), box(l, "#501000", 0, 0, w, h), wear(g, w, h, { specks: 90, streaks: 8 }); },
  blade(g, w, h, l) {
    box(g, C.ink, 0, 0, w, h), box(g, C.mustard, 8, 8, w - 16, h - 16), box(g, C.red, 18, 18, w - 36, h - 36);
    box(l, "#602000", 8, 8, w - 16, h - 16);
    [..."TAPES"].forEach((c, i) => type(g, c, w / 2, 146 + i * 93, 98, C.cream, { line: C.ink, width: 12 }));
    round(g, C.ink, 36, 27, w - 72, 50, 7), box(g, C.cream, 45, 34, w - 90, 15), dot(g, C.cream, w / 2 - 19, 62, 7), dot(g, C.cream, w / 2 + 19, 62, 7);
    for (let i = 0; i < 19; i++) for (const x of [13, w - 13]) dot(g, "#fff3c4", x, 16 + i * 31.5, 5), dot(l, "#ff40ff", x, 16 + i * 31.5, 7);
    wear(g, w, h, { specks: 90, streaks: 8 });
  },
  awning(g, w, h) { for (let i = 0; i < 16; i++) box(g, i % 2 ? C.cream : C.red, (i * w) / 16, 0, w / 16 + 1, h); box(g, fade(g, 0, 0, 0, h, "rgba(25,12,20,.4)", "rgba(25,12,20,0)", "rgba(255,240,210,.12)"), 0, 0, w, h), wear(g, w, h, { specks: 180, streaks: 12 }); },
  valance(g, w, h) { box(g, "#8f2a20", 0, 0, w, h); for (let i = 0; i < 16; i++) box(g, i % 2 ? "#d9c8a2" : "#a93227", (i * w) / 16, 0, w / 16 + 1, h); box(g, "rgba(20,10,16,.35)", 0, 0, w, 6), wear(g, w, h, { specks: 40, streaks: 3 }); },
  cornice(g, w, h) {
    box(g, C.cream, 0, 0, w, h), box(g, "#fff5da", 0, 0, w, 8), box(g, "#b9a27a", 0, 34, w, 6), box(g, "#57432f", 0, 46, w, 34);
    for (let i = 0; i < 40; i++) box(g, "#dccaa2", (i * w) / 40 + 3, 44, w / 40 - 9, 32), box(g, "#fbeecb", (i * w) / 40 + 3, 44, 4, 32);
    box(g, "#c9b48c", 0, 80, w, 30), box(g, "#8d7650", 0, 104, w, 6), wear(g, w, h, { specks: 300, streaks: 30, dark: 0.22 });
  },
  belt(g, w, h) { box(g, C.cream, 0, 0, w, h), box(g, "#fff5da", 0, 0, w, 7), box(g, "#a48c64", 0, h - 11, w, 11), wear(g, w, h, { specks: 160, streaks: 20, dark: 0.22 }); },
  tagA(g, w, h) { throwUp(g, "DASH", w * 0.48, h * 0.58, 128, C.teal, C.ink, "#a5dcd2"), crown(g, w * 0.72, 8, 60, C.mustard), wear(g, w, h, { specks: 80, streaks: 0, chips: 26 }); for (let i = 0; i < 6; i++) box(g, C.teal, 70 + R() * 240, h * 0.76, 4, 16 + R() * 26); },
  tagB(g, w, h) { throwUp(g, "KRSH", w * 0.48, h * 0.55, 104, "#d9d8cf", C.ink, "#ffffff"), wear(g, w, h, { specks: 60, streaks: 0, chips: 20 }); },
  tagC(g, w, h) { type(g, "CD", w * 0.46, h * 0.56, 130, C.mustard, { skew: -0.2, line: C.ink, width: 22 }), type(g, "CD", w * 0.46, h * 0.56, 130, C.mustard, { skew: -0.2 }), crown(g, w * 0.6, 8, 46, C.red), wear(g, w, h, { specks: 40, streaks: 0, chips: 18 }); },
  posters(g, w, h) {
    const sheet = (x, y, r, c, draw) => { g.save(), g.translate(x, y), g.rotate(r), box(g, "rgba(20,10,14,.45)", -48, -66, 104, 140), box(g, c, -52, -70, 104, 140), draw(), g.restore(); };
    sheet(62, 98, -0.05, C.mustard, () => (hatch(g, 0, 18, 18, -0.12, C.red), type(g, "NIGHT", 0, -48, 28, C.ink), type(g, "RUN", 0, 50, 36, C.red)));
    sheet(172, 108, 0.04, C.teal, () => (dot(g, C.ink, 0, -6, 38), dot(g, C.orange, 0, -6, 13), dot(g, C.cream, 0, -6, 4), type(g, "45 RPM", 0, 52, 24, C.cream)));
    sheet(282, 98, -0.03, C.cream, () => (type(g, "WAN", 0, -40, 36, C.red), type(g, "TED", 0, -4, 36, C.red), hatch(g, 0, 54, 17, 0)));
    sheet(330, 158, 0.12, C.orange, () => (type(g, "LOUD", 0, -30, 32, C.cream), type(g, "LOUD", 0, 4, 32, C.ink), type(g, "LOUD", 0, 38, 32, C.cream)));
    wear(g, w, h, { specks: 90, streaks: 0, chips: 12 });
  },
  steelDoor(g, w, h) { box(g, C.dark, 0, 0, w, h), box(g, "#3e6f70", 12, 12, w - 24, h - 12), box(g, "#5f9693", 12, 12, w - 24, 5), box(g, "#2c5255", 28, 40, w - 56, 110), box(g, "#2c5255", 28, 180, w - 56, 110), box(g, C.mustard, w - 40, 160, 14, 28), type(g, "K", w * 0.45, 110, 90, C.cream, { skew: -0.2 }), wear(g, w, h, { specks: 60, streaks: 8 }); },
  fan(g, w, h) { box(g, "#b7b9b4", 0, 0, w, h), dot(g, "#6c6f70", w / 2, h / 2, 74), dot(g, C.ink, w / 2, h / 2, 68); for (let i = 0; i < 5; i++) g.save(), g.translate(w / 2, h / 2), g.rotate(i * 1.257), poly(g, "#6d747b", [0, -6], [58, -26], [62, 10], [0, 8]), g.restore(); (g.strokeStyle = "#9b9e9b"), (g.lineWidth = 3); for (const r of [24, 46, 68]) g.beginPath(), g.arc(w / 2, h / 2, r, 0, 7), g.stroke(); dot(g, "#a9aca8", w / 2, h / 2, 13), wear(g, w, h, { specks: 30, streaks: 0 }); },
  unit(g, w, h) { box(g, "#a9aca8", 0, 0, w, h), box(g, "#d2d4cd", 0, 0, w, 8); for (let i = 0; i < 9; i++) box(g, "#4c5156", 16, 24 + i * 13, w * 0.6, 7), box(g, "#c4c7c1", 16, 31 + i * 13, w * 0.6, 3); box(g, "#83898a", w * 0.72, 22, w * 0.22, h - 40), box(g, C.mustard, w * 0.76, 34, 22, 16), wear(g, w, h, { specks: 60, streaks: 8 }); },
  roofArt(g, w, h) {
    // A tape, rolled on with white paint, half worn away.
    g.save(), (g.globalAlpha = 0.86), round(g, C.cream, 20, 20, w - 40, h - 40, 26), (g.globalCompositeOperation = "destination-out"), round(g, "#000", 62, 128, w - 124, 104, 40), poly(g, "#000", [150, h - 20], [176, h - 66], [w - 176, h - 66], [w - 150, h - 20]), box(g, "#000", 60, 100, w - 120, 8), g.restore();
    g.save(), (g.globalAlpha = 0.86); for (const x of [0.25, 0.75]) dot(g, C.cream, w * x, 180, 34); box(g, C.red, 60, 44, w - 120, 48), type(g, "TURBO TAPES", w / 2, 70, 46, C.cream, { skew: -0.12 }), g.restore();
    g.save(), (g.globalCompositeOperation = "destination-out"); for (const x of [0.25, 0.75]) dot(g, "#000", w * x, 180, 15); g.restore(), wear(g, w, h, { specks: 500, streaks: 0, chips: 190 });
  },
  patch(g, w, h) { (g.lineWidth = 7), (g.strokeStyle = "rgba(24,22,28,.75)"); for (const [x, y, a, b] of [[30, 26, 200, 130], [220, 70, 250, 90], [90, 170, 260, 74]]) box(g, "rgba(78,74,82,.85)", x, y, a, b), g.strokeRect(x, y, a, b); for (let i = 0; i < 12; i++) dot(g, "rgba(20,18,24,.35)", R() * w, R() * h, 6 + R() * 18); },
  skylight(g, w, h, l) { box(g, "#4b525c", 0, 0, w, h); for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) glass(g, l, 12 + i * 89, 12 + j * 101, 79, 91, (i + j) % 3 !== 1); wear(g, w, h, { specks: 40, streaks: 0 }); },
  staves(g, w, h) { for (let i = 0; i < 14; i++) box(g, ["#8a5c3a", "#7a4f31", "#94663f"][i % 3], (i * w) / 14, 0, w / 14 - 2, h), box(g, "#4a2e1e", ((i + 1) * w) / 14 - 3, 0, 3, h); for (const y of [12, 46, 80]) box(g, "#3a3a42", 0, y, w, 7), box(g, "#6a6a72", 0, y, w, 2); wear(g, w, h, { specks: 60, streaks: 10 }); },
  "room0|room1|room2|room3"(g, w, h, l, key) {
    const i = +key.at(-1), wall = ["#a9794c", "#5f8e87", "#b5583e", "#8d7f8f"][i];
    box(g, fade(g, 0, 0, 0, h, "#2c2027", wall, wall), 0, 0, w, h);
    for (let q = 0; q < 9; q++) box(g, "rgba(255,235,200,.1)", q * 30, 0, 12, h);
    box(g, "#3b2720", 0, h - 14, w, 14), box(g, "rgba(20,12,18,.45)", 0, 0, 24, h), box(g, "rgba(20,12,18,.3)", w - 20, 0, 20, h);
    if (i === 0) box(g, "#4a2d20", 40, 70, 90, 101), [0, 1, 2].forEach((q) => { for (let j = 0; j < 9; j++) box(g, [C.red, C.teal, C.mustard, C.cream][(j + q) % 4], 46 + j * 9, 76 + q * 32, 7, 22); }), dot(g, C.ink, 180, 70, 26), dot(g, C.orange, 180, 70, 9);
    if (i === 1) round(g, C.red, 50, 112, 130, 46, 10), round(g, "#8f2a20", 40, 128, 150, 36, 8), box(g, C.cream, 90, 40, 56, 40), box(g, C.ink, 96, 46, 44, 28);
    if (i === 2) box(g, "#4c515b", 60, 60, 56, 111), box(g, "#7b838d", 64, 64, 48, 50), box(g, "#4a2d20", 140, 118, 80, 8), box(g, "#4a2d20", 146, 126, 7, 46), box(g, "#4a2d20", 206, 126, 7, 46), dot(g, C.warm, 180, 104, 13);
    if (i === 3) box(g, "#a87445", 40, 126, 60, 46), box(g, "#93623a", 86, 100, 56, 40), box(g, "#a87445", 120, 136, 64, 36), box(g, C.cream, 46, 142, 48, 6);
    wear(g, w, h, { specks: 90, streaks: 8, dark: 0.3 });
  },
  shutter(g, w, h) { box(g, "#6f7880", 0, 0, w, h); for (let y = 0; y < h; y += 12) box(g, "#454c54", 0, y, w, 4), box(g, "#929ba2", 0, y + 5, w, 2); throwUp(g, "24-7", w / 2, h * 0.52, 78, C.orange, C.ink, "#ffc995"), wear(g, w, h, { specks: 80, streaks: 14 }); },
  "shopC|shopD|shopE"(g, w, h, l, key) {
    box(g, C.dark, 0, 0, w, h), box(l, "#a0b8ff", 8, 8, w - 16, h - 38), box(g, fade(g, 0, 0, 0, h, "#6d4530", "#e0ad66", "#a5683a"), 8, 8, w - 16, h - 38);
    if (key === "shopC") {
      // A counter: lamps, a menu, stools.
      for (let i = 0; i < 4; i++) { const x = 32 + i * 58; box(g, C.ink, x - 1, 8, 3, 22), poly(g, C.red, [x - 13, 44], [x + 13, 44], [x + 6, 28], [x - 6, 28]), dot(g, "#fff0c0", x, 46, 6); }
      box(g, C.deep, 60, 60, 120, 40); for (let i = 0; i < 3; i++) box(g, C.cream, 68, 67 + i * 11, 60 + ((i * 37) % 40), 5);
      box(g, C.cream, 8, 118, w - 16, 9), box(g, C.teal, 8, 127, w - 16, 42); for (let i = 0; i < 5; i++) round(g, C.red, 20 + i * 44, 130, 28, 9, 4), box(g, "#cfd2cc", 32 + i * 44, 139, 4, 32);
    } else if (key === "shopD") {
      for (let j = 0; j < 4; j++) { for (let i = 0; i < 17; i++) { const c = [C.red, C.teal, C.mustard, C.cream, C.orange, "#5b8c3e"][(i * 5 + j * 3) % 6], q = 18 + ((i * 7 + j * 5) % 3) * 4; box(g, c, 13 + i * 13, 40 + j * 38 - q, 10, q); } box(g, "#6b4226", 8, 40 + j * 38, w - 16, 5); }
    } else {
      for (let j = 0; j < 3; j++) { box(g, "#6b4226", 8, 70 + j * 46, w - 16, 6); for (let i = 0; i < 7; i++) { const x = 25 + i * 32, y = 56 + j * 46; box(g, C.brick, x - 8, y, 16, 14); for (let q = 0; q < 6; q++) dot(g, ["#3d6b34", "#5b8c3e", [C.red, C.mustard, C.cream, C.orange][(i + j) % 4]][q % 3], x - 9 + R() * 18, y - 4 - R() * 16, 5); } }
    }
    poly(g, "rgba(220,240,238,.2)", [30, h], [74, h], [170, 0], [126, 0]), box(g, "rgba(20,12,18,.5)", 0, 0, w, 14);
    for (const x of [0, w / 2 - 4, w - 8]) box(g, C.dark, x, 0, 8, h), box(l, "#003000", x, 0, 8, h);
    box(g, C.dark, 0, 0, w, 8), box(g, C.dark, 0, h - 30, w, 30), box(g, "#4b4a55", 0, h - 30, w, 3), wear(g, w, h, { specks: 30, streaks: 2 });
  },
  skater(g, w, h) {
    g.save(), (g.lineWidth = 34); [C.red, C.orange, C.mustard].forEach((c, i) => { (g.strokeStyle = c), g.beginPath(), g.arc(w * 0.1, h * 0.98, w * (0.86 - i * 0.094), -Math.PI / 2 - 0.4, 0.2), g.stroke(); }), g.restore();
    for (let i = 0; i < 12; i++) for (let j = 0; j < 3; j++) box(g, (i + j) & 1 ? C.ink : C.cream, i * 30, h - 92 + j * 28, 30, 28);
    const body = (o, c) => { g.save(), g.translate(w * 0.54, h * 0.4), (g.lineJoin = g.lineCap = "round"), (g.strokeStyle = c), (g.fillStyle = c); const limb = (t, ...p) => { (g.lineWidth = t + o), g.beginPath(), p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))), g.stroke(); };
      limb(40, [6, -40], [-14, 20]), limb(26, [-12, 24], [44, 54], [30, 108]), limb(26, [-16, 26], [-50, 66], [-86, 92]), limb(18, [12, -46], [62, -74], [100, -112]), limb(18, [0, -44], [-52, -58], [-92, -34]);
      g.beginPath(), g.arc(26, -88, 23 + o / 2, 0, 7), g.fill(), limb(13, [22, -106], [58, -98]), g.save(), g.rotate(-0.06), limb(15, [-122, 104], [-102, 122], [62, 128], [84, 114]), g.restore(); for (const x of [-78, 44]) g.beginPath(), g.arc(x, 142, 9 + o / 2, 0, 7), g.fill(); g.restore(); };
    body(22, C.cream), body(0, C.ink), crown(g, w * 0.08, 16, 74, C.mustard), wear(g, w, h, { specks: 200, streaks: 0, chips: 60 });
  },
  racer(g, w, h) {
    for (let i = 0; i < 9; i++) for (let j = 0; j < 4; j++) if ((i + j) & 1) poly(g, C.ink, [w * 0.5 + i * 20 - j * 5, 18 + j * 19], [w * 0.5 + i * 20 + 20 - j * 5, 18 + j * 19], [w * 0.5 + i * 20 + 15 - j * 5, 37 + j * 19], [w * 0.5 + i * 20 - 5 - j * 5, 37 + j * 19]);
    for (const [y, t, c] of [[104, 16, C.red], [126, 9, C.mustard]]) box(g, c, 0, y, w, t);
    hatch(g, w * 0.4, h * 0.84, 54, -0.02, C.red), wear(g, w, h, { specks: 90, streaks: 0, chips: 30 });
  },
  phones(g, w, h) { round(g, C.mustard, 4, 4, w - 8, h - 8, 10), (g.lineCap = "round"), (g.strokeStyle = C.ink), (g.lineWidth = 15), g.beginPath(), g.arc(w / 2, h * 0.55, 46, Math.PI, 0), g.stroke(); for (const s of [-1, 1]) round(g, C.ink, w / 2 + s * 46 - 15, h * 0.52, 30, 50, 11), round(g, C.red, w / 2 + s * 46 - 7, h * 0.59, 14, 26, 6); wear(g, w, h, { specks: 50, streaks: 0, chips: 16 }); },
  piston(g, w, h) {
    for (let i = 0; i < 9; i++) { const a = i * 0.698; poly(g, i % 2 ? C.red : C.orange, [w / 2, h * 0.36], [w / 2 + Math.cos(a) * 128, h * 0.36 + Math.sin(a) * 128], [w / 2 + Math.cos(a + 0.42) * 128, h * 0.36 + Math.sin(a + 0.42) * 128]); }
    g.save(), g.translate(w / 2, h * 0.48), g.rotate(0.24); round(g, C.ink, -50, -112, 100, 92, 8), round(g, C.cream, -43, -105, 86, 78, 5); for (const y of [-93, -79, -65]) box(g, C.ink, -43, y, 86, 6); poly(g, C.ink, [-20, -30], [20, -30], [27, 88], [-27, 88]), poly(g, "#c6bfae", [-12, -22], [12, -22], [18, 84], [-18, 84]), dot(g, C.ink, 0, 98, 40), dot(g, C.cream, 0, 98, 32), dot(g, C.ink, 0, 98, 17); g.restore(), wear(g, w, h, { specks: 70, streaks: 0, chips: 26 });
  },
  tagD(g, w, h) { throwUp(g, "OK", w * 0.47, h * 0.55, 76, C.orange, C.ink, "#ffd2a5"), wear(g, w, h, { specks: 30, streaks: 0, chips: 2 }); },
  "shop:"(g, w, h, l, key) {
    const b = BRANDS[key.slice(5)], tone = (c, k) => { const n = parseInt(c.slice(1), 16), m = [16, 8, 0].map((q) => (n >> q) & 255), grey = (m[0] + m[1] + m[2]) / 3; return `rgb(${m.map((v, i) => Math.round((v * (1 - k) + grey * k) * 0.92 + [18, 12, 8][i])).join()})`; };
    box(g, C.ink, 0, 0, w, h), box(g, tone(b.bg, 0.22), 4, 4, w - 8, h - 8), (g.strokeStyle = tone(b.fg, 0.1)), (g.lineWidth = 2.5), g.strokeRect(9, 9, w - 18, h - 18), box(l, "#701000", 4, 4, w - 8, h - 8);
    type(g, b.name, w / 2, h / 2 + 2, 37, tone(b.fg, 0.08), { skew: -0.1, spacing: 2, stretch: Math.min(1, 11.5 / b.name.length) }), wear(g, w, h, { specks: 40, streaks: 5 });
  },
};
