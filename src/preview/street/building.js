// The one upgraded ordinary building of the test district: a corner tuning
// garage. One builder, three levels of detail:
//   high  every bar and tread as geometry, surfaces drawn by the shader
//   mid   the shapes that catch light; the rest is a picture taken of HIGH
//         (colour with its shading, normals, light)
//   low   the shell and the big roof pieces, the same picture at half size
// Around its own middle, the street faces are +z (front) and +x (side).
import * as THREE from "three";
import { RECTS, ART } from "./art.js";

export const SIZE = { w: 10, d: 8.5, h: 8.6 };
export const PLAIN = 0, BRICK = 1, PLASTER = 2, GLASS = 3, PAINTED = 4, SIGN = 5, LIT = 6;
// What the camera can see, side by side in the picture (metres).
export const VIEWS = {
  front: { n: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0], c: [0, 7, 0], w: 11.6, h: 14, x: 0, y: 0 },
  side: { n: [1, 0, 0], u: [0, 0, -1], v: [0, 1, 0], c: [0, 7, 0], w: 10.4, h: 14, x: 11.6, y: 0 },
  roof: { n: [0, 1, 0], u: [1, 0, 0], v: [0, 0, -1], c: [0, 0, 0.3], w: 11.6, h: 10, x: 0, y: 14 },
};
export const SHEET = 24; // metres across the whole picture
const PLAIN_AT = [17, 19]; // a swatch of dark wall for what no view shows

const C = { brick: 0xb8452f, brickDark: 0x8c3326, black: 0x1c1a22, steel: 0x3a3a44, trim: 0xe9dfcd, conc: 0x9d968c, roof: 0x2b2933, yellow: 0xffbf22, pink: 0xff2f7d, cyan: 0x23e0ff, wood: 0x8a5a34, warm: 0xffc98a, red: 0xd62f2a, grey: 0x8a8d96, mint: 0x35b89a };

class Kit {
  constructor(level) { (this.level = level), (this.parts = []); }
  // o: kind, rough, glow, rx/ry/rz, min (lowest level that has it: 0 low,
  // 1 mid, 2 high), whole (never cut by the wall cells), up (hidden from the
  // street behind something: MID and LOW take its colour from above).
  put(g, x, y, z, colour, { kind = PLAIN, rough = 0.8, glow = 0, rx = 0, ry = 0, rz = 0, min = 2, whole = null, metal = 0, rect = null, up = false, plain = false } = {}) {
    if (min > this.level) return g.dispose();
    g = g.index ? g.toNonIndexed() : g;
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1)));
    const n = g.attributes.position.count, c = new THREE.Color(colour), col = new Float32Array(n * 3), s = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3), s.set([kind, rough, glow, metal], i * 4);
    const uv = g.attributes.uv.array;
    if (rect) { const [a, b, w, h] = RECTS[rect]; for (let i = 0; i < n; i++) (uv[i * 2] = (a + 1 + uv[i * 2] * (w - 2)) / ART), (uv[i * 2 + 1] = 1 - (b + 1 + (1 - uv[i * 2 + 1]) * (h - 2)) / ART); }
    if ((up || plain) && this.level < 2) uv.fill(plain ? -99 : -9);
    this.parts.push({ pos: g.attributes.position.array, nor: g.attributes.normal.array, uv, col, s, whole });
    g.dispose();
  }
  box(w, h, d, x, y, z, colour, o) { this.put(new THREE.BoxGeometry(w, h, d), x, y, z, colour, o); }
  tube(r, h, x, y, z, colour, o = {}) { this.put(new THREE.CylinderGeometry(o.top ?? r, r, h, o.seg || (this.level > 1 ? 14 : 8), 1, !!o.open), x, y, z, colour, o); }
  // A flat picture; face: "z", "x" or "y".
  art(w, h, x, y, z, face, rect, o = {}) { this.put(new THREE.PlaneGeometry(w, h), x, y, z, 0xffffff, { kind: SIGN, rough: 0.6, min: 1, ry: face === "x" ? Math.PI / 2 : 0, rx: face === "y" ? -Math.PI / 2 : 0, ...o, rect }); }
}

function shape(k) {
  const { w: W, d: D, h: H } = SIZE, X = W / 2, Z = D / 2, high = k.level > 1;
  const G = 3.9; // ground floor
  // --- walls: brick above, black tile and concrete below
  // (Front ground floor: two garage bays and a door between piers.)
  const bays = [[-3.05, 3.1], [0.75, 3.1]], door = [3.55, 1.25];
  const back = { rough: 0.9, min: 0 };
  k.box(W, H - G, D, 0, G + (H - G) / 2, 0, C.brick, { kind: BRICK, rough: 0.9, min: 0 });
  if (high) {
    k.box(W, G, D - 2.4, 0, G / 2, -1.2, C.black, back);
    k.box(W, 0.55, 2.4, 0, G - 0.27, Z - 1.2, C.black, back);
    for (const [x, w] of [[-X + 0.2, 0.4], [-1.1 - 0.05, 0.62], [2.6, 0.55], [X - 0.2, 0.4]]) k.box(w, G, 2.4, x, G / 2, Z - 1.2, C.black, { ...back, rough: 0.55 });
    k.box(1.4, 0.8, 2.4, 3.6, 3, Z - 1.2, C.black, back);
  } else k.box(W, G, D, 0, G / 2, 0, C.black, back);
  // Plinth, belt course, cornice, parapet, piers.
  k.box(W + 0.16, 0.4, D + 0.16, 0, 0.2, 0, C.conc, { kind: PLASTER, min: 9 });
  k.box(W + 0.34, 0.26, D + 0.34, 0, G + 0.06, 0, C.trim, { kind: PLASTER, min: 1 });
  k.box(W + 0.2, 0.12, D + 0.2, 0, G + 0.25, 0, C.steel, { min: 2 });
  for (const [w, d, x, z] of [[W + 0.3, 0.42, 0, Z - 0.06], [W + 0.3, 0.42, 0, -Z + 0.06], [0.42, D + 0.3, X - 0.06, 0], [0.42, D + 0.3, -X + 0.06, 0]]) {
    k.box(w, 0.62, d, x, H + 0.31, z, C.brickDark, { kind: BRICK, min: 0 });
    k.box(w + 0.16, 0.16, d + 0.16, x, H + 0.68, z, C.trim, { kind: PLASTER, min: 1 });
    k.box(w + 0.12, 0.2, d + 0.12, x, H - 0.12, z, C.trim, { kind: PLASTER, min: 1 });
  }
  for (const x of [-X + 0.28, -0.05, X - 0.28]) k.box(0.56, H - G - 0.3, 0.3, x, G + (H - G) / 2, Z + 0.03, C.brickDark, { kind: BRICK, min: 1 });
  for (const z of [-Z + 0.28, Z - 0.28]) k.box(0.3, H - G - 0.3, 0.56, X + 0.03, G + (H - G) / 2, z, C.brickDark, { kind: BRICK, min: 1 });
  if (high) for (let i = 0; i < 24; i++) k.box(0.16, 0.16, 0.2, -X + 0.2 + i * (W - 0.4) / 23, H - 0.3, Z + 0.1, C.trim, { kind: PLASTER }), i < 20 && k.box(0.2, 0.16, 0.16, X + 0.1, H - 0.3, -Z + 0.2 + i * (D - 0.4) / 19, C.trim, { kind: PLASTER });
  // --- garage bays
  bays.forEach(([x, w], i) => {
    k.box(w + 0.3, 0.2, 0.22, x, 3.42, Z + 0.08, C.yellow, { min: 1, rough: 0.5 });
    for (const s of [-1, 1]) k.box(0.18, 3.35, 0.2, x + s * (w / 2 + 0.05), 1.68, Z + 0.07, C.yellow, { min: 1, rough: 0.5 });
    if (!high) return;
    if (i) {
      // Shut: a ribbed shutter with a throw-up on it.
      k.art(w, 3.3, x, 1.68, Z - 0.1, "z", "shutter", { kind: PAINTED, rough: 0.45 });
      for (let j = 0; j < 14; j++) k.box(w, 0.05, 0.05, x, 0.2 + j * 0.235, Z - 0.09, 0x2f3440, { rough: 0.4, metal: 0.6 });
      return;
    }
    // Open: a lit workshop, a car up on the lift, tools, tyres.
    const zb = Z - 2.36;
    k.box(w, 3.3, 0.06, x, 1.66, zb, 0xcfc4b2, { kind: PLASTER });
    k.box(w, 0.05, 2.4, x, 0.06, Z - 1.2, 0x6d6a72, { rough: 0.35 });
    for (const s of [-0.8, 0.8]) k.box(0.9, 0.07, 0.12, x + s, 3.24, Z - 1, 0xfff1d8, { kind: LIT, glow: 5 });
    k.box(w, 0.42, 0.08, x, 3.15, Z - 0.3, 0x3a4050, { metal: 0.5, rough: 0.4 });
    k.box(1.15, 0.95, 0.42, x + 0.85, 0.55, zb + 0.3, C.red, { rough: 0.3 });
    for (let j = 0; j < 4; j++) k.box(1.05, 0.03, 0.03, x + 0.85, 0.25 + j * 0.22, zb + 0.53, 0xe8e8ee, { metal: 0.8, rough: 0.3 });
    for (let j = 0; j < 8; j++) k.box(0.06, 0.35 + (j % 3) * 0.12, 0.04, x + 0.4 + j * 0.13, 1.75, zb + 0.06, 0x4a4c56, { metal: 0.7, rough: 0.35 });
    for (const [q, s] of [[-0.95, 1], [-0.35, 1]]) k.box(0.12, 2.3, 0.12, x + q, 1.2, zb + 0.9, C.yellow, { rough: 0.5 });
    // (The car on it: nose out.)
    k.box(1.35, 0.42, 1.7, x - 0.65, 1.72, zb + 1.15, C.cyan, { rough: 0.2 });
    k.box(1.15, 0.36, 0.9, x - 0.65, 2.1, zb + 0.95, 0x14151c, { rough: 0.1 });
    k.box(1.36, 0.14, 0.06, x - 0.65, 1.62, zb + 2.02, 0x15141a, {});
    for (const s of [-0.48, 0.48]) k.box(0.24, 0.12, 0.05, x - 0.65 + s, 1.78, zb + 2.02, 0xfff3c0, { kind: LIT, glow: 3 }), k.put(new THREE.CylinderGeometry(0.24, 0.24, 0.2, 14), x - 0.65 + s * 1.15, 1.45, zb + 1.7, 0x15141a, { rz: Math.PI / 2 });
  });
  // Shop door and its small canopy, posters.
  if (high) {
    k.box(1.15, 2.5, 0.08, door[0], 1.25, Z - 0.12, C.steel, { rough: 0.4 }), k.box(0.9, 2.1, 0.06, door[0], 1.28, Z - 0.08, 0x23303c, { kind: GLASS, rough: 0.08 });
    k.box(0.05, 0.6, 0.06, door[0] - 0.36, 1.2, Z, 0xd8dae0, { metal: 0.9, rough: 0.25 });
    k.art(0.42, 0.56, X - 0.24, 1.7, Z + 0.02, "z", "poster", { kind: PAINTED }), k.art(0.4, 0.54, 2.6, 1.9, Z + 0.02, "z", "poster2", { kind: PAINTED });
  }
  k.art(0.95, 0.4, door[0], 2.2, Z + 0.1, "z", "open", { glow: 3, min: 2 });
  k.box(1.7, 0.1, 0.9, door[0], 2.72, Z + 0.4, C.pink, { min: 1, rough: 0.5 });
  // Sign over the bays, with its case.
  k.box(7.2, 1, 0.24, -1.2, 4.62, Z + 0.28, 0x15121c, { min: 1, rough: 0.4 });
  k.art(7, 0.92, -1.2, 4.62, Z + 0.42, "z", "sign", { glow: 3.4, min: 1 });
  if (high) for (const x of [-4.2, -1.2, 1.8]) k.box(0.06, 0.06, 0.4, x, 5.2, Z + 0.2, C.steel);
  // Upper front: big steel-framed workshop windows, warm behind.
  const pane = (w, h, x, y, face, cols, rows) => {
    const at = (dx, dy, out) => (face === "z" ? [x + dx, y + dy, Z + out] : [X + out, y + dy, x - dx]), box = (a, b, t, dx, dy, out, c, o) => k.box(...(face === "z" ? [a, b, t] : [t, b, a]), ...at(dx, dy, out), c, o);
    box(w + 0.3, h + 0.3, 0.12, 0, 0, 0.02, C.black, { min: 1, rough: 0.5 });
    box(w, h, 0.04, 0, 0, 0.08, 0x23303c, { kind: GLASS, rough: 0.06, min: 1 });
    box(w + 0.4, 0.12, 0.3, 0, -h / 2 - 0.2, 0.12, C.trim, { kind: PLASTER, min: 1 });
    for (let i = -3; i < 4; i++) box(0.23, 0.36, i ? 0.2 : 0.34, i * 0.24, h / 2 + 0.3 - Math.abs(i) * 0.028, 0.09, i ? (i & 1 ? C.brickDark : 0xd0603f) : C.trim, { rough: 0.85, ...(face === "z" ? { rz: -i * 0.07 } : { rx: -i * 0.07 }) });
    for (const s of [-1, 1]) box(0.14, 0.24, 0.24, s * (w / 2 + 0.02), -h / 2 - 0.36, 0.1, C.trim, { kind: PLASTER });
    for (let i = 0; i <= cols; i++) box(0.06, h, 0.1, (i / cols - 0.5) * w, 0, 0.07, C.steel, { metal: 0.4, rough: 0.45 });
    for (let i = 0; i <= rows; i++) box(w, 0.06, 0.1, 0, (i / rows - 0.5) * h, 0.07, C.steel, { metal: 0.4, rough: 0.45 });
  };
  for (const x of [-3.45, -1.45, 1.35, 3.25]) pane(1.5, 1.9, x, 6.72, "z", 3, 4);
  // --- side: shop window with wheels on show, the mural, fire stairs
  if (high) {
    k.box(0.05, 2.1, 4.6, X + 0.01, 1.75, 1.2, 0x2b2333, { rough: 0.6 });
    for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) {
      const y = 1.25 + j * 0.98, z = 2.95 - i * 1.15, rim = [0xd8dae0, C.yellow, C.pink, C.cyan][(i + j) % 4];
      k.put(new THREE.CylinderGeometry(0.42, 0.42, 0.14, 18), X + 0.08, y, z, 0x141318, { rz: Math.PI / 2 });
      k.put(new THREE.CylinderGeometry(0.29, 0.29, 0.16, 18), X + 0.09, y, z, 0x2c2a33, { rz: Math.PI / 2 });
      for (let q = 0; q < 5; q++) k.box(0.05, 0.56, 0.07, X + 0.17, y, z, rim, { rx: (q * Math.PI) / 5, metal: 0.7, rough: 0.3 });
    }
    k.box(0.05, 0.05, 4.6, X + 0.24, 2.74, 1.2, 0xfff0d8, { kind: LIT, glow: 4 });
    for (const y of [0.7, 2.82]) k.box(0.3, 0.1, 4.8, X + 0.12, y, 1.2, C.pink, { rough: 0.4 });
    for (const z of [-1.15, 3.55]) k.box(0.3, 2.2, 0.1, X + 0.12, 1.76, z, C.pink, { rough: 0.4 });
  } else k.box(0.3, 2.3, 4.8, X + 0.05, 1.76, 1.2, 0x2b2333, { min: 1 });
  k.box(1, 0.12, 5, X + 0.45, 3.12, 1.2, C.cyan, { min: 1, rough: 0.6, rz: -0.24 });
  k.art(6.4, 3.35, X + 0.035, 6.2, 0.55, "x", "mural", { kind: PAINTED, rough: 0.75, min: 2 });
  // Three painted bands run out of the mural, round the corner and along
  // the front under the windows; a throw-up at the far end.
  [[C.pink, 5.28], [C.yellow, 5.44], [C.cyan, 5.6]].forEach(([c, y], i) => k.box(9.7 - i * 0.7, 0.12, 0.03, X - (9.7 - i * 0.7) / 2, y - 0.02, Z + 0.018, c, { kind: PAINTED, rough: 0.7 }));
  k.art(1.9, 1.24, -0.05, 6.75, Z + 0.21, "z", "tag", { kind: PAINTED, rough: 0.75, min: 1 });
  // Lamps over the mural.
  for (const z of [2.6, 0.5, -1.6]) k.box(0.55, 0.06, 0.06, X + 0.28, 8.15, z, C.steel), k.box(0.22, 0.12, 0.4, X + 0.55, 8.12, z, C.black), k.box(0.16, 0.04, 0.32, X + 0.55, 8.05, z, C.warm, { kind: LIT, glow: 4 });
  // Fire stairs at the far end.
  for (const y of [4.2, 6.9]) {
    k.box(1.05, 0.08, 1.5, X + 0.55, y, -3.45, C.black, { min: 1, rough: 0.5 });
    if (high) { for (let i = 0; i < 8; i++) k.box(0.03, 0.85, 0.03, X + 1.05, y + 0.45, -4.15 + i * 0.2, C.black); for (const q of [0.45, 0.88]) k.box(0.05, 0.05, 1.5, X + 1.05, y + q, -3.45, C.black), k.box(1, 0.05, 0.05, X + 0.55, y + q, -2.72, C.black); }
    else k.box(0.04, 0.06, 1.5, X + 1.05, y + 0.88, -3.45, C.black, { min: 1 });
  }
  if (high) for (let i = 0; i < 9; i++) k.box(0.5, 0.05, 0.16, X + 0.75, 4.45 + i * 0.28, -4.05 + i * 0.13, C.steel);
  // Tall neon at the corner.
  k.box(0.95, 3.5, 0.22, X + 0.62, 6.1, Z + 0.28, 0x15121c, { min: 1, rough: 0.4, whole: [X - 0.3, Z - 0.3] });
  for (const s of [1, -1]) k.art(0.86, 3.35, X + 0.62, 6.1, Z + 0.28 + s * 0.125, "z", "dash", { glow: 3.4, min: 1, ry: s > 0 ? 0 : Math.PI, whole: [X - 0.3, Z - 0.3] });
  // Pipes, meter boxes.
  k.tube(0.06, 8.2, X + 0.1, 4.2, -2.35, C.grey, { rough: 0.4, metal: 0.6 }), k.tube(0.07, 8, -X + 0.6, 4.1, Z + 0.22, C.grey, { rough: 0.4, metal: 0.6 });
  k.box(0.2, 0.6, 0.45, X + 0.1, 1.2, -1.85, C.grey, { rough: 0.5 });

  // --- roof: seen the most from the game's camera
  const Y = H + 0.02;
  k.box(W - 0.4, 0.06, D - 0.4, 0, Y, 0, C.roof, { kind: PLASTER, min: 0, rough: 0.95 });
  k.art(5.1, 1.95, -1.9, Y + 0.045, 2.55, "y", "roof", { kind: PAINTED, rough: 0.9, min: 2 });
  for (let i = 0; i < 12; i++) for (let j = 0; j < 2; j++) if ((i + j) & 1) k.box(0.4, 0.02, 0.4, 4.0 - j * 0.4, Y + 0.04, 3.55 - i * 0.4, 0xf4efe6, { min: 2 });
  const on = (x, z) => ({ whole: [x, z] }), up = { up: true };
  // Skylight.
  k.box(2.5, 0.4, 1.5, -2.9, Y + 0.2, -0.1, C.steel, { min: 0, ...up, ...on(-2.9, -0.1) }), k.box(2.3, 0.1, 1.3, -2.9, Y + 0.43, -0.1, 0xffd9a0, { kind: LIT, glow: 1.5, min: 0, ...on(-2.9, -0.1) });
  if (high) { for (let i = 0; i < 5; i++) k.box(0.06, 0.14, 1.4, -4 + i * 0.55, Y + 0.44, -0.1, C.steel, on(-2.9, -0.1)); k.box(2.4, 0.14, 0.06, -2.9, Y + 0.44, -0.1, C.steel, on(-2.9, -0.1)); }
  // Water tank on legs.
  const tx = 3.1, tz = -2.2, T = on(tx, tz);
  // (Seen from above, MID and LOW have the tank's lid on the roof too: covered.)
  if (!high) k.put(new THREE.PlaneGeometry(2.5, 2.5), tx, Y + 0.03, tz, C.roof, { rx: -Math.PI / 2, min: 0, plain: true, ...T });
  k.tube(1.02, 1.9, tx, Y + 3.2, tz, C.wood, { min: 0, rough: 0.85, seg: high ? 18 : 10, ...T });
  k.put(new THREE.ConeGeometry(1.18, 0.62, high ? 18 : 10), tx, Y + 4.45, tz, C.pink, { min: 0, rough: 0.5, ...T });
  for (const a of [0.6, 1.3, 1.9, 2.6]) k.tube(1.05, 0.06, tx, Y + a + 1.67, tz, C.steel, { seg: 18, ...T });
  for (const a of [-0.68, 0.68]) for (const b of [-0.68, 0.68]) k.box(0.13, 2.3, 0.13, tx + a, Y + 1.12, tz + b, C.steel, { min: 1, ...T });
  if (high) for (let i = 0; i < 18; i++) { const a = (i / 18) * Math.PI * 2; k.box(0.02, 1.88, 0.03, tx + Math.cos(a) * 1.02, Y + 3.2, tz + Math.sin(a) * 1.02, 0x5d3a20, { ry: -a, ...T }); }
  // Cooling units with their fans, ducts.
  for (const [x, z, s] of [[0.4, -0.4, 1], [2.2, 0.6, 0.85]]) {
    const o = on(x, z);
    k.box(1.35 * s, 0.85 * s, 1.1 * s, x, Y + 0.48 * s, z, 0xc9ccd3, { min: 0, rough: 0.45, metal: 0.3, ...up, ...o });
    k.tube(0.42 * s, 0.05, x, Y + 0.93 * s, z, 0x22222a, { min: 1, seg: high ? 16 : 8, ...o });
    if (high) { for (let i = 0; i < 4; i++) k.box(0.78 * s, 0.02, 0.1, x, Y + 0.965 * s, z, 0x5b5e68, { ry: (i * Math.PI) / 4, ...o }); for (let i = 0; i < 6; i++) k.box(1.37 * s, 0.03, 1.12 * s, x, Y + (0.15 + i * 0.12) * s, z, 0x8f939c, o); }
  }
  k.box(2.4, 0.3, 0.34, -0.9, Y + 0.3, -1.5, 0xa9adb6, { min: 1, ...up, metal: 0.5, rough: 0.35, ...on(-0.9, -1.5) }), k.box(0.34, 0.3, 1.1, 0.4, Y + 0.3, -1.2, 0xa9adb6, { min: 1, ...up, metal: 0.5, rough: 0.35, ...on(-0.9, -1.5) });
  for (const [x, z] of [[-4.2, -1.8], [-3.7, -1.8]]) k.tube(0.13, 0.7, x, Y + 0.35, z, C.grey, { min: 1, ...on(x, z) }), k.tube(0.22, 0.08, x, Y + 0.74, z, C.grey, { min: 1, ...on(x, z) });
  // A hang-out: crates for seats, a cooler, tyres.
  if (high) {
    for (const [x, z, r] of [[1.0, 1.9, 0.2]]) k.box(0.55, 0.4, 0.55, x, Y + 0.22, z, C.wood, { ry: r, ...on(x, z) });
    k.box(0.7, 0.4, 0.42, 1.1, Y + 0.22, 2.7, C.cyan, { ry: 0.3, rough: 0.35, ...on(1.1, 2.7) });
    for (let i = 0; i < 3; i++) k.put(new THREE.TorusGeometry(0.32, 0.14, 7, 14), 4.1, Y + 0.16 + i * 0.26, 0.9, 0x17161b, { rx: Math.PI / 2, ...on(4.1, 0.9) });
  }
  // The parapet steps up over the bays, with a round badge: the shape of
  // the house against the street, not only its lights.
  const px = -1.2, P = on(px, Z - 0.3), py = H + 0.7;
  k.box(5.2, 0.62, 0.44, px, py + 0.3, Z - 0.06, C.brickDark, { kind: BRICK, min: 0, ...P }), k.box(5.4, 0.15, 0.62, px, py + 0.66, Z - 0.06, C.trim, { kind: PLASTER, min: 1, ...P });
  k.box(2.7, 0.7, 0.44, px, py + 1.05, Z - 0.06, C.brickDark, { kind: BRICK, min: 0, ...P }), k.box(2.9, 0.15, 0.62, px, py + 1.46, Z - 0.06, C.trim, { kind: PLASTER, min: 1, ...P });
  k.tube(0.8, 0.16, px, py + 0.72, Z + 0.24, C.black, { rx: Math.PI / 2, min: 1, seg: high ? 24 : 12, ...P }), k.tube(0.68, 0.1, px, py + 0.72, Z + 0.3, C.yellow, { rx: Math.PI / 2, min: 1, seg: high ? 24 : 12, rough: 0.45, ...P });
  if (high) for (let i = 0; i < 3; i++) for (const s of [-1, 1]) k.box(0.5, 0.15, 0.07, px + (i - 1) * 0.33 + 0.06, py + 0.72 + s * 0.16, Z + 0.37, i === 1 ? C.pink : C.black, { rz: -s * 0.75, rough: 0.5, ...P });
  // Corner posts with caps, brackets under the cornice.
  for (const [x, z] of [[X - 0.06, Z - 0.06], [-X + 0.06, Z - 0.06], [X - 0.06, -Z + 0.06]]) k.box(0.72, 1.15, 0.72, x, H + 0.5, z, C.brickDark, { kind: BRICK, min: 1, ...on(x, z) }), k.box(0.9, 0.18, 0.9, x, H + 1.14, z, C.trim, { kind: PLASTER, min: 1, ...on(x, z) });
  if (high) { for (let i = 0; i < 19; i++) k.box(0.17, 0.26, 0.2, -X + 0.65 + i * 0.485, H - 0.34, Z + 0.1, C.trim, { kind: PLASTER }); for (let i = 0; i < 15; i++) k.box(0.2, 0.26, 0.17, X + 0.1, H - 0.34, -Z + 0.75 + i * 0.5, C.trim, { kind: PLASTER }); }
  // A retro yellow car of the house, nose out over the parapet.
  {
    const cx = 2.85, cz = Z - 0.75, q = on(cx, Z - 0.6), t = 0.16, y0 = Y + 1.0;
    const add = (w, h, d, x, y, z, c, o = {}) => k.box(w, h, d, cx + x, y0 + y * Math.cos(t) - z * Math.sin(t), cz + z * Math.cos(t) + y * Math.sin(t), c, { rx: t, min: 1, ...q, ...o });
    add(1.75, 0.55, 2.7, 0, 0, 0, C.yellow, { min: 0, rough: 0.3 }), add(1.4, 0.85, 1.35, 0, 0.68, -0.3, C.yellow, { min: 0, rough: 0.3 });
    add(1.22, 0.62, 1.4, 0, 0.7, -0.3, 0x15161d, { rough: 0.1 }), add(1.44, 0.62, 1.12, 0, 0.7, -0.3, 0x15161d, { rough: 0.1 });
    add(1.5, 0.3, 0.08, 0, 0.06, 1.34, 0x15161d), add(1.84, 0.16, 0.2, 0, -0.24, 1.36, 0x24242c, { rough: 0.4 });
    for (const s of [-1, 1]) {
      add(0.3, 0.24, 0.08, s * 0.55, 0.06, 1.38, 0xfff1c4, { kind: LIT, glow: 2.6 });
      for (const z of [-0.85, 0.85]) k.put(new THREE.CylinderGeometry(0.34, 0.34, 0.26, high ? 16 : 8), cx + s * 0.86, y0 - 0.26 - z * Math.sin(t), cz + z * Math.cos(t), 0x15141a, { rz: Math.PI / 2, min: 1, ...q }), high && k.put(new THREE.CylinderGeometry(0.2, 0.2, 0.28, 12), cx + s * 0.86, y0 - 0.26 - z * Math.sin(t), cz + z * Math.cos(t), 0xcfd2d8, { rz: Math.PI / 2, metal: 0.8, rough: 0.3, ...q });
      if (high) add(0.05, 0.04, 2.6, s * 0.89, 0.12, 0, C.black), add(0.1, 0.12, 0.2, s * 0.95, 0.45, 0.42, C.black);
    }
    if (high) for (const [z, h] of [[-0.8, 0.85], [0.6, 0.6]]) for (const s of [-0.6, 0.6]) k.box(0.1, h, 0.1, cx + s, Y + h / 2, cz + z, C.steel, q);
  }
  // Billboard along the far edge, facing the street, on a frame.
  const bz = -Z + 0.75;
  k.box(7.1, 2.75, 0.2, -1.2, Y + 3.35, bz, 0x15121c, { min: 0, rough: 0.4 });
  k.art(6.9, 2.5, -1.2, Y + 3.35, bz + 0.115, "z", "board", { glow: 3, min: 0 });
  for (const x of [-4.2, -2.2, -0.2, 1.8]) k.box(0.12, 2.05, 0.12, x, Y + 1.02, bz, C.steel, { min: 1 }), k.box(0.08, 3, 0.08, x, Y + 1.4, bz - 0.75, C.steel, { rx: 0.5 });
  if (high) k.box(7.1, 0.07, 0.5, -1.2, Y + 1.93, bz + 0.3, C.steel);
}

// Which picture (or swatch) each corner of a triangle takes, by the way it faces.
function sheet(p, nx, ny, nz) {
  const v = nz > 0.5 ? VIEWS.front : nx > 0.5 ? VIEWS.side : ny > 0.5 ? VIEWS.roof : null;
  if (!v) return [PLAIN_AT[0] / SHEET, 1 - PLAIN_AT[1] / SHEET];
  const d = [p[0] - v.c[0], p[1] - v.c[1], p[2] - v.c[2]], dot = (q) => d[0] * q[0] + d[1] * q[1] + d[2] * q[2];
  return [(v.x + v.w / 2 + dot(v.u)) / SHEET, 1 - (v.y + v.h / 2 - dot(v.v)) / SHEET];
}
const NUM = { pos: 3, nor: 3, uv: 2, col: 3, s: 4 };
// cells: [{ x, z, w, d }] in the building's own frame, or none (whole).
// Returns one geometry whose triangles run cell by cell (userData.ranges).
export function buildingGeometry(level, cells = null) {
  const kit = new Kit({ low: 0, mid: 1, high: 2 }[level]);
  shape(kit);
  const keys = Object.keys(NUM), all = (cells || [null]).map(() => Object.fromEntries(keys.map((k) => [k, []])));
  const lim = cells?.map((c) => {
    const e = 0.02, far = 6, x0 = c.x - c.w / 2, x1 = c.x + c.w / 2, z0 = c.z - c.d / 2, z1 = c.z + c.d / 2;
    return [x0 < -SIZE.w / 2 + e ? -far - 9 : x0, x1 > SIZE.w / 2 - e ? far + 9 : x1, z0 < -SIZE.d / 2 + e ? -far - 9 : z0, z1 > SIZE.d / 2 - e ? far + 9 : z1];
  });
  for (const p of kit.parts) {
    const n = p.pos.length / 3;
    const corner = (i) => keys.flatMap((k) => Array.from(p[k].subarray(i * NUM[k], (i + 1) * NUM[k])));
    const emit = (to, poly) => { for (let i = 1; i + 1 < poly.length; i++) for (const q of [poly[0], poly[i], poly[i + 1]]) { let o = 0; for (const k of keys) for (let j = 0; j < NUM[k]; j++) to[k].push(q[o++]); } };
    for (let t = 0; t < n; t += 3) {
      const tri = [corner(t), corner(t + 1), corner(t + 2)];
      if (!cells) { emit(all[0], tri); continue; }
      if (p.whole) { const i = lim.findIndex(([a, b, c, d]) => p.whole[0] >= a && p.whole[0] < b && p.whole[1] >= c && p.whole[1] < d); emit(all[i], tri); continue; }
      const xs = tri.map((q) => q[0]), zs = tri.map((q) => q[2]);
      lim.forEach((L, ci) => {
        if (Math.max(...xs) <= L[0] || Math.min(...xs) >= L[1] || Math.max(...zs) <= L[2] || Math.min(...zs) >= L[3]) return;
        let poly = tri;
        for (const [ax, v, s] of [[0, L[0], 1], [0, L[1], -1], [2, L[2], 1], [2, L[3], -1]]) {
          const out = [];
          poly.forEach((a, i) => {
            const b = poly[(i + 1) % poly.length], da = (a[ax] - v) * s, db = (b[ax] - v) * s;
            if (da >= 0) out.push(a);
            if (da >= 0 !== db >= 0) out.push(a.map((q, j) => q + (b[j] - q) * (da / (da - db))));
          });
          if ((poly = out).length < 3) return;
        }
        emit(all[ci], poly);
      });
    }
  }
  const flat = Object.fromEntries(keys.map((k) => [k, new Float32Array(all.reduce((a, c) => a + c[k].length, 0))])), ranges = [];
  let at = 0;
  for (const c of all) {
    for (const k of keys) flat[k].set(c[k], at * NUM[k]);
    ranges.push([at, c.pos.length / 3]), (at += c.pos.length / 3);
  }
  if (level !== "high") for (let i = 0; i < at; i++) flat.uv.set(sheet(flat.pos.subarray(i * 3, i * 3 + 3), ...(flat.uv[i * 2] < -50 ? [0, 0, 0] : flat.uv[i * 2] < -5 ? [0, 1, 0] : flat.nor.subarray(i * 3, i * 3 + 3))), i * 2);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(flat.pos, 3)), g.setAttribute("normal", new THREE.BufferAttribute(flat.nor, 3)), g.setAttribute("uv", new THREE.BufferAttribute(flat.uv, 2));
  if (level === "high") g.setAttribute("color", new THREE.BufferAttribute(flat.col, 3)), g.setAttribute("aS", new THREE.BufferAttribute(flat.s, 4));
  g.userData.ranges = ranges;
  g.computeBoundingSphere();
  return g;
}

// HIGH: one material that draws every surface of the building.
export function highMaterial(art, tiles, { bake = null } = {}) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uArt: { value: art }, uBrD: tiles.uBrD, uBrN: tiles.uBrN, uPlD: tiles.uPlD, uPlN: tiles.uPlN, uGlow: m.userData.glow, uBake: bake || { value: 0 } });
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec4 aS;\nvarying vec4 vS;\nvarying vec3 vAt, vN0;\nvarying vec2 vArt;\nvarying mat3 vToView;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\n  vS = aS; vAt = position; vN0 = normal; vArt = uv; vToView = normalMatrix;");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", `#include <common>
varying vec4 vS; varying vec3 vAt, vN0; varying vec2 vArt; varying mat3 vToView;
uniform sampler2D uArt, uBrD, uBrN, uPlD, uPlN;
uniform float uGlow, uBake;
float hHash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }`)
      .replace("#include <color_fragment>", `#include <color_fragment>
  int kind = int(vS.x + .5);
  vec3 hN = normalize(vN0), hGlow = vec3(0.), hT = vec3(0., 0., 1.), aN = abs(hN);
  vec2 hUv = aN.y > .7 ? vAt.xz : vec2(aN.x > aN.z ? vAt.z : vAt.x, vAt.y);
  if (kind == 1) { vec2 q = hUv / vec2(2., 1.); diffuseColor.rgb *= texture2D(uBrD, q).r * 2. * (.8 + .4 * texture2D(uPlD, hUv / 5.).r); hT = texture2D(uBrN, q).xyz * 2. - 1.; }
  else if (kind == 2) { diffuseColor.rgb *= texture2D(uPlD, hUv / 3.).r * 2.; hT = texture2D(uPlN, hUv / 3.).xyz * 2. - 1.; }
  else if (kind == 3) {
    // Behind the glass: a warm workshop, blinds half down in some panes.
    vec2 cell = floor(hUv / vec2(1.9, 2.6));
    float h = hHash(cell), up = fract(hUv.y / 2.6), blind = step(.62, h) * step(.5, up) * (.72 + .28 * step(.5, fract(hUv.y * 9.)));
    vec3 room = mix(vec3(1., .62, .28), vec3(1., .32, .55), step(.45, hHash(cell + 7.)) * .8) * (.35 + .65 * smoothstep(-.1, .9, up));
    room *= mix(1., .45, step(.35, hHash(floor(hUv * vec2(1.7, 1.3)))) * step(up, .42));
    diffuseColor.rgb = vec3(.02, .024, .03);
    hGlow = mix(room, vec3(.9, .8, .65) * .5, blind) * (.35 + .9 * uGlow);
  }
  else if (kind == 4) diffuseColor.rgb = texture2D(uArt, vArt).rgb * mix(1., texture2D(uBrD, hUv / vec2(2., 1.)).r * 2., .35);
  // (Lamps along the top of the painted wall, at night.)
  if (kind == 4 && hN.x > .7) hGlow = diffuseColor.rgb * uGlow * (.16 + .75 * smoothstep(4.2, 8.2, vAt.y));
  else if (kind == 5) { vec3 a = texture2D(uArt, vArt).rgb; diffuseColor.rgb = a * .5; hGlow = a * a * vS.z * (.4 + .6 * uGlow); }
  else if (kind == 6) hGlow = diffuseColor.rgb * vS.z * (.45 + .55 * uGlow);
  // Street grime low down, drier and lighter above.
  if (kind != 5 && kind != 6 && aN.y < .7) diffuseColor.rgb *= mix(.66, 1.04, smoothstep(0., 2.6, vAt.y + (texture2D(uPlD, hUv / 4.).r - .5) * 1.5));`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = vS.y;")
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor = vS.w;")
      .replace("#include <normal_fragment_maps>", `vec3 hB = hN;
  if (kind == 1 || kind == 2) {
    vec3 T = aN.x > .7 ? vec3(0., 0., 1.) : vec3(1., 0., 0.), B = aN.y > .7 ? vec3(0., 0., 1.) : vec3(0., 1., 0.);
    hB = normalize(T * hT.x * .8 + B * hT.y * .8 + hN * max(.25, hT.z));
    normal = normalize(vToView * hB);
  }`)
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n  totalEmissiveRadiance += hGlow;");
    if (bake) s.fragmentShader = s.fragmentShader.replace("#include <opaque_fragment>", `
  gl_FragColor = uBake < 1.5 ? linearToOutputTexel(vec4(diffuseColor.rgb, 1.)) : uBake < 2.5 ? vec4(hB * .5 + .5, 1.) : uBake < 3.5 ? vec4(sqrt(hGlow / 4.), 1.) : vec4(vec3(1. - vS.y * (1. - vS.w * .3)), 1.);`).replace("#include <tonemapping_fragment>", "").replace("#include <colorspace_fragment>", "");
  };
  m.userData.glow = { value: 0 };
  m.customProgramCacheKey = () => "streetHigh" + !!bake;
  return m;
}
// MID and LOW: everything from the pictures. Colour already holds the soft
// shading of corners and recesses; its alpha is gloss.
export function bakedBuildingMaterial({ map, normals, light }, { normal = true } = {}) {
  const m = new THREE.MeshStandardMaterial({ map });
  m.userData.wholeCar = true; // (night: not one big glowing sign)
  m.userData.env = 1;
  m.userData.glow = { value: 0 };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uNormals: { value: normals }, uLight: { value: light }, uGlow: m.userData.glow });
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying mat3 vToView;").replace("#include <begin_vertex>", "#include <begin_vertex>\n  vToView = normalMatrix;");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform sampler2D uNormals, uLight;\nuniform float uGlow;\nvarying mat3 vToView;")
      .replace("#include <map_fragment>", "vec4 bT = texture2D(map, vMapUv);\n  diffuseColor.rgb *= bT.rgb;")
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = 1. - clamp(bT.a * 2. - 1., 0., 1.);")
      .replace("#include <emissivemap_fragment>", "vec3 bL = texture2D(uLight, vMapUv).rgb;\n  totalEmissiveRadiance += bL * bL * 4. * (.42 + .58 * uGlow);");
    if (normal) s.fragmentShader = s.fragmentShader.replace("#include <normal_fragment_maps>", "vec3 bN = texture2D(uNormals, vMapUv).xyz;\n  if (dot(bN, bN) > .1) normal = normalize(vToView * (bN * 2. - 1.));");
  };
  m.customProgramCacheKey = () => "streetBaked" + normal;
  return m;
}
