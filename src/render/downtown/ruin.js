// What a broken building of the new DOWNTOWN looks like, in the same style
// and the same material: rooms and torn floors where a part has gone, heaps
// of its own bricks, cornices and painted wall where one came down, cracks
// where it was only hit. Built when something breaks, never by the frame.
import * as THREE from "three";
import { Kit, BRICK, PLASTER, TAR } from "./kit.js";
import { C } from "./art.js";

const dice = (s) => () => ((s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0) / 4294967296);
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1);
const CONC = "#a39a8c", DUST = "#7d6458", BR = "#a04634", BD = "#7c3527", RUST = "#7a3f26", INK = "#1d1519";

// A block turned any way; only its sides towards the camera.
function chunk(k, w, h, d, x, y, z, rx, ry, rz, colour, { rect = null, crop = null, ...o } = {}) {
  const X = w / 2, H = h / 2, Z = d / 2;
  M.compose(V.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz)), ONE);
  const S = [[[-X, -H, Z], [X, -H, Z], [X, H, Z], [-X, H, Z]], [[X, -H, -Z], [-X, -H, -Z], [-X, H, -Z], [X, H, -Z]], [[X, -H, Z], [X, -H, -Z], [X, H, -Z], [X, H, Z]], [[-X, -H, -Z], [-X, -H, Z], [-X, H, Z], [-X, H, -Z]], [[-X, H, Z], [X, H, Z], [X, H, -Z], [-X, H, -Z]], [[-X, -H, -Z], [X, -H, -Z], [X, -H, Z], [-X, -H, Z]]];
  S.forEach((f, i) => {
    const p = f.map((q) => V.set(...q).applyMatrix4(M).toArray()), a = p[1].map((v, j) => v - p[0][j]), b = p[3].map((v, j) => v - p[0][j]);
    const n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], l = Math.hypot(...n);
    if ((n[0] * 0.5 + n[1] + n[2] * 0.8) / l < -0.1) return;
    k.quad(p, colour, { ...o, shade: 0.72 + 0.28 * Math.max(0, n[1] / l), rect: i < 2 ? rect : null, crop });
  });
}
// The side of a standing part, laid bare. u0..u1 along the opening.
function torn(k, face, u0, u1, at, size, seed) {
  const R = dice(seed * 977 + 13), w = u1 - u0, mid = (u0 + u1) / 2, F = [0, 4.05, 7.1, 10.15, size.h];
  const put = (a, b, h, y, u, out, colour, o) => (face === "z" ? k.box(a, h, b, u, y, at + out, colour, { faces: "xyzX", ...o }) : k.box(b, h, a, at + out, y, u, colour, { faces: "xyzZ", ...o }));
  for (let f = 0; f < 4; f++) {
    const y = F[f], h = F[f + 1] - y;
    k.art(`room${(f + seed) % 4}`, w, h, face === "z" ? mid : -mid, y + h / 2, at + 0.02, face, "#4a3a3a", { rough: 0.95, glow: 0 });
    put(w, 0.34 + R() * 0.3, 0.26, F[f + 1] - 0.24, mid, 0.1, CONC, { kind: PLASTER });
    for (let i = 0; i < 4; i++) { const a = 0.25 + R() * 0.55; put(a, 0.3 + R() * 0.7, 0.2, F[f + 1] - 0.2, u0 + a / 2 + R() * (w - a), 0.3, f === 3 ? "#4a4650" : CONC, { kind: f === 3 ? TAR : PLASTER }); }
    for (let i = 0; i < 3; i++) put(0.05, 0.7 + R() * 0.7, 0.05, F[f + 1] - 0.14, u0 + R() * w, 0.45, RUST, { rough: 0.7 });
  }
  // Bricks left standing out at both ends.
  for (const s of [0, 1]) for (let y = 0; y < size.h - 0.3; y += 0.45) { const a = 0.12 + R() * 0.5; put(a, 0.34, 0.45, y, s ? u1 - a / 2 : u0 + a / 2, 0.08, R() > 0.4 ? BR : BD, { rough: 0.95, under: 0.8 }); }
}
// Where a part came down. Low enough to drive over, as the game has it.
function heap(k, q, size, seed) {
  const R = dice(seed * 613 + 7), { x, z, w, d } = q, any = () => (R() - 0.5) * 6.3, tilt = () => (R() - 0.5) * 0.7;
  const n = 9, rim = Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2, r = 0.62 + R() * 0.16; return [x + Math.sin(a) * w * r, 0.03, z + Math.cos(a) * d * r]; }), top = Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2, r = 0.26 + R() * 0.12; return [x + Math.sin(a) * w * r, 0.42 + R() * 0.3, z + Math.cos(a) * d * r]; });
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; k.quad([rim[i], rim[j], top[j], top[i]], i % 3 ? DUST : "#8d5340", { rough: 1, kind: PLASTER, shade: [0.6, 0.6, 1, 1] }), k.poly([[x, 0.72, z], top[i], top[j]], [0, 1, 0], i % 2 ? DUST : "#94705c", { rough: 1, kind: PLASTER }); }
  const spot = (r) => { const a = R() * 6.3, q = Math.sqrt(R()) * r; return [x + Math.cos(a) * q * w * 0.6, Math.max(0.12, 0.78 - q * 0.62), z + Math.sin(a) * q * d * 0.6]; };
  for (let i = 0; i < 5; i++) { const [a, b, c] = spot(1); chunk(k, 0.7 + R() * 0.8, 0.5 + R() * 0.5, 0.26, a, b + 0.05, c, -1.1 + tilt(), any(), tilt(), R() > 0.35 ? BR : BD, { kind: BRICK }); }
  for (let i = 0; i < 3; i++) { const [a, b, c] = spot(0.9); chunk(k, 0.8 + R() * 0.8, 0.18, 0.6 + R() * 0.5, a, b + 0.08, c, tilt(), any(), tilt(), CONC, { kind: PLASTER }); }
  for (let i = 0; i < 12; i++) { const [a, b, c] = spot(1.15), s = 0.16 + R() * 0.24; chunk(k, s * 1.6, s * 0.8, s, a, b, c, tilt(), any(), tilt(), [BR, BD, BR, CONC, C.cream, INK][(R() * 6) | 0]); }
  { const [a, b, c] = spot(0.8); chunk(k, 1.6, 0.34, 0.3, a, b + 0.16, c, tilt(), any() * 0.2, tilt(), C.cream, { rect: "cornice", crop: [R() * 0.7, 0, 0.18, 1], kind: PLASTER }); }
  for (let i = 0; i < 2; i++) { const [a, b, c] = spot(0.9); chunk(k, 0.05, 0.05, 1.5, a, b + 0.3, c, tilt(), any(), 0, RUST); }
  // Pieces of what this part wore: the painting, a window, the awning, the signs.
  const X = size.w / 2, Z = size.d / 2, [a, b, c] = spot(0.5), right = x + w / 2 > X - 0.1, front = z + d / 2 > Z - 0.1;
  if (right) for (let i = 0; i < 2; i++) { const [e, f, g] = spot(0.8); chunk(k, 1.25, 1.0, 0.24, e, f + 0.18, g, -1.0 + tilt() * 0.5, 0.3 + tilt(), tilt(), BR, { kind: BRICK, rect: "mural", crop: [R() * 0.7, 0.3 + R() * 0.45, 0.25, 0.15] }); }
  if (front) chunk(k, 1.0, 1.4, 0.08, a, b + 0.16, c, -1.25, tilt(), tilt(), C.dark, { rect: R() > 0.5 ? "sash" : "arch" }), chunk(k, 1.9, 0.8, 0.06, x, 0.34, z + d * 0.55, -1.2, tilt() * 0.6, tilt() * 0.4, C.red, { rect: "awning", crop: [R() * 0.7, 0, 0.2, 1] });
  if (front && right) chunk(k, 1.1, 3.7, 0.24, x + 0.5, 0.75, z + 0.3, -1.38, 0.75, 0.1, C.ink, { rect: "blade", glow: 0 });
  if (front && !right && x > -1.5 && x < 1.5) chunk(k, 3.2, 0.95, 0.2, x, 0.8, z + 0.5, -0.95, -0.2, 0.12, C.deep, { rect: "sign", crop: [0.18, 0, 0.44, 1] });
  if (x < 0 && !front && z < 0 && x > -X + w) k.tube(0.95, 0.7, x, 0.55, z, C.teal, { top: 0, cap: false, seg: 9, rough: 0.6 });
}
function cracks(k, q, size, hurt, seed) {
  const R = dice(seed * 331 + 5), n = 2 + Math.round(hurt * 5);
  const sides = [q.z + q.d / 2 > size.d / 2 - 0.1 && ["z", q.x, q.w, size.d / 2], q.x + q.w / 2 > size.w / 2 - 0.1 && ["x", q.z, q.d, size.w / 2]].filter(Boolean);
  for (const [f, mid, w, at] of sides) for (let i = 0; i < n; i++) {
    let u = mid + (R() - 0.5) * w * 0.5, y = 0.8 + R() * 2, a = Math.PI / 2 + (R() - 0.5) * 1.4;
    for (let j = 0, t = 0.13 + hurt * 0.1; j < 9; j++, t *= 0.86) {
      const l = 0.35 + R() * 0.5, U = u + Math.cos(a) * l, Y = y + Math.sin(a) * l, sx = -Math.sin(a) * t * 0.5, sy = Math.cos(a) * t * 0.5, e = at + 0.2;
      const P = (p, v) => (f === "z" ? [p, v, e] : [e, v, -p]), s = f === "z" ? 1 : -1;
      k.quad([P(u * s - sx, y - sy), P(U * s - sx * 0.86, Y - sy * 0.86), P(U * s + sx * 0.86, Y + sy * 0.86), P(u * s + sx, y + sy)], INK, { rough: 1 });
      (u = U), (y = Y), (a = Math.PI / 2 + (R() - 0.5) * 2);
    }
  }
}
// cells: [{ c (the game's own: alive, hp, id, cleared), x, z, w, d }].
export function ruin(cells, size) {
  const k = new Kit();
  for (const q of cells) {
    if (!q.c.alive) { if (!q.c.cleared) heap(k, q, size, q.c.id); continue; }
    const hurt = 1 - Math.max(0, q.c.hp) / 70;
    if (hurt > 0.02) cracks(k, q, size, hurt, q.c.id);
    const gone = (dx, dz) => cells.some((o) => !o.c.alive && Math.abs(o.x - q.x - dx * q.w) < 0.1 && Math.abs(o.z - q.z - dz * q.d) < 0.1);
    if (gone(1, 0)) torn(k, "x", q.z - q.d / 2, q.z + q.d / 2, q.x + q.w / 2, size, q.c.id);
    if (gone(0, 1)) torn(k, "z", q.x - q.w / 2, q.x + q.w / 2, q.z + q.d / 2, size, q.c.id + 50);
  }
  return k;
}
