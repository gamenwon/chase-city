// The parts the buildings of the new DOWNTOWN share. A face is one street
// side: { face: "z" | "x", span, at }; u runs along it from the left as
// seen from the street, 0 in the middle.
import { BRICK, PLASTER, TAR } from "./kit.js";
import { C } from "./art.js";

export const IRON = "#26242c", TIN = "#a9aca8", TRIM = C.cream, STONE = { kind: PLASTER, rough: 0.85 }, BRICKS = { kind: BRICK, rough: 0.92 }, ROOF = { kind: TAR, rough: 0.95 };
export const sides = ({ w, d }) => ({ z: { face: "z", span: w, at: d / 2 }, x: { face: "x", span: d, at: w / 2 } });
// A box on a face: u, y its foot; out: from the wall to its back.
export const on = (k, f, w, h, d, u, y, out, colour, o) => (f.face === "z" ? k.box(w, h, d, u, y, f.at + out + d / 2, colour, o) : k.box(d, h, w, f.at + out + d / 2, y, -u, colour, o));
export const pic = (k, f, rect, w, h, u, y, colour, o = {}) => k.art(rect, w, h, u, y + h / 2, f.at + (o.out ?? 0.02), f.face, colour, o);
export const point = (f, u, y, out) => (f.face === "z" ? [u, y, f.at + out] : [f.at + out, y, -u]);
// A ledge right round the two street sides.
export function band(k, { w, d }, y, h, out, rect, colour = TRIM) {
  const X = w / 2, Z = d / 2, o = { rect, rough: 0.85, kind: PLASTER };
  k.box(w + out * 2, h, out, 0, y, Z + out / 2, colour, { faces: "yX", ...STONE }), k.box(out, h, d + out, X + out / 2, y, out / 2, colour, { faces: "yZ", ...STONE });
  k.quad([[-X - out, y, Z + out], [X + out, y, Z + out], [X + out, y + h, Z + out], [-X - out, y + h, Z + out]], colour, { ...o, crop: rect && [0, 0, Math.min(1, w / 10), 1] });
  k.quad([[X + out, y, Z + out], [X + out, y, -Z], [X + out, y + h, -Z], [X + out, y + h, Z + out]], colour, { ...o, crop: rect && [0, 0, Math.min(1, d / 10), 1] });
}
// Low wall round the roof.
export function parapet(k, { w, d }, y, h, colour, wall, trim = TRIM) {
  const X = w / 2, Z = d / 2;
  for (const [a, b, x, z, f] of [[w, 0.3, 0, Z - 0.15, "yZz"], [w, 0.3, 0, -Z + 0.15, "yz"], [0.3, d, X - 0.15, 0, "yXx"], [0.3, d, -X + 0.15, 0, "yx"]]) k.box(a, h, b, x, y, z, colour, { ...wall, faces: f, under: 1 }), k.box(a + 0.1, 0.14, b + 0.12, x, y + h, z, trim, { ...STONE, faces: "xyzXZ", under: 1 });
}
// The flat roof itself, darker where the low wall stands.
export function deck(k, { w, d }, y, colour) {
  const X = w / 2, Z = d / 2;
  k.quad([[-X, y, Z], [X, y, Z], [X, y, -Z], [-X, y, -Z]], colour, ROOF);
  for (const [a, b, s, t] of [[Z - 1.1, Z - 0.3, 1, 0.55], [-Z + 0.3, -Z + 1.1, 0.55, 1]]) k.quad([[-X, y + 0.01, b], [X, y + 0.01, b], [X, y + 0.01, a], [-X, y + 0.01, a]], colour, { ...ROOF, shade: [t, t, s, s] });
}
export function window(k, f, rect, u, y, wall, { s = 1, colour, trim = TRIM, sill = true } = {}) {
  const w = 1.5 * Math.min(1, s * 1.1), h = 2.12 * s, lit = /Lit|Plant|Curtain/.test(rect);
  pic(k, f, rect, w, h, u, y, colour, { ...wall, glow: lit ? 1.15 : 0.12 });
  if (!sill) return;
  on(k, f, w + 0.22, 0.14, 0.26, u, y - 0.13, 0, trim, STONE);
  if (!rect.startsWith("arch")) on(k, f, w + 0.22, 0.22, 0.12, u, y + h - 0.02, 0, trim, STONE);
}
// Cloth over a shop front: stripes of two colours, or the shared red one.
export function awning(k, f, u0, u1, y, { out = 1.05, drop = 0.6, a = C.red, b = C.cream, open = true } = {}) {
  const n = Math.max(2, Math.round((u1 - u0) / 0.62));
  for (let i = 0; i < n; i++) {
    const p = u0 + ((u1 - u0) * i) / n, q = u0 + ((u1 - u0) * (i + 1)) / n, c = i % 2 ? b : a, o = { rough: 0.9 };
    k.quad([point(f, p, y - drop, out), point(f, q, y - drop, out), point(f, q, y, 0.1), point(f, p, y, 0.1)], c, { ...o, shade: [1, 1, 0.72, 0.72] });
    k.quad([point(f, p, y - drop - 0.28, out), point(f, q, y - drop - 0.28, out), point(f, q, y - drop, out), point(f, p, y - drop, out)], c, { ...o, shade: 0.74 });
  }
  // (Its cheek on the side the camera sees.)
  if (open && f.face === "z") k.poly([point(f, u1, y - drop - 0.28, out), point(f, u1, y - drop - 0.28, 0.1), point(f, u1, y, 0.1), point(f, u1, y - drop, out)], [1, 0, 0], a, { rough: 0.9, shade: 0.7 });
  if (open && f.face === "x") k.poly([point(f, u0, y - drop - 0.28, 0.1), point(f, u0, y - drop - 0.28, out), point(f, u0, y - drop, out), point(f, u0, y, 0.1)], [0, 0, 1], a, { rough: 0.9, shade: 0.8 });
}
export function fireStairs(k, f, u, y0, FH, floors) {
  const r = { rough: 0.6 }, front = f.face === "z" ? "xz" : "xz", rail = f.face === "z" ? "yz" : "xy";
  for (let i = 0; i < floors; i++) {
    const y = y0 + i * FH;
    on(k, f, 2.5, 0.09, 1.05, u, y, 0.1, IRON, r);
    for (const q of [0.5, 0.92]) on(k, f, 2.5, 0.06, 0.06, u, y + q, 1.09, IRON, { ...r, faces: rail }), on(k, f, 0.06, 0.06, 1.0, u + (f.face === "z" ? 1.22 : -1.22), y + q, 0.12, IRON, { ...r, faces: f.face === "z" ? "xy" : "yz" });
    for (let j = 0; j < 7; j++) on(k, f, 0.05, 0.92, 0.05, u - 1.22 + j * 0.407, y, 1.09, IRON, { ...r, faces: front, min: j % 6 > 0 });
    if (i === floors - 1) break;
    const a = [u + 0.85, y + 0.09], b = [u - 0.75, y + FH];
    for (const q of [0.35, 0.8]) k.quad([point(f, b[0] - 0.09, b[1], q), point(f, a[0] - 0.09, a[1], q), point(f, a[0] + 0.09, a[1], q), point(f, b[0] + 0.09, b[1], q)], IRON, r);
    for (let j = 1; j < 8; j++) { const t = j / 8; on(k, f, 0.22, 0.05, 0.45, a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, 0.345, "#3a3742", { ...r, faces: rail, min: true }); }
  }
}
// A balcony with a solid front.
export function balcony(k, f, u, y, w, colour) {
  on(k, f, w, 0.16, 1.0, u, y, 0, TRIM, STONE), on(k, f, w, 0.72, 0.12, u, y + 0.16, 0.88, colour, STONE), on(k, f, 0.12, 0.72, 0.9, u + (f.face === "z" ? 1 : -1) * (w / 2 - 0.06), y + 0.16, 0, colour, STONE), on(k, f, w + 0.08, 0.1, 0.2, u, y + 0.88, 0.84, TRIM, STONE);
}
// --- on the roof (x, z: the middle; y: the deck)
export function tank(k, x, y, z, cone = C.teal) {
  k.on(x, z, () => {
    for (const [a, b] of [[-0.72, 0.72], [0.72, 0.72], [0.72, -0.72], [-0.72, -0.72]]) k.box(0.15, 1.75, 0.15, x + a, y, z + b, IRON, { faces: "xz" });
    k.box(1.7, 0.08, 0.08, x, y + 0.85, z + 0.74, IRON, { faces: "yz" }), k.box(0.08, 0.08, 1.7, x + 0.74, y + 0.85, z, IRON, { faces: "xy" }), k.box(2.1, 0.14, 2.1, x, y + 1.75, z, IRON);
    k.tube(1.02, 1.95, x, y + 1.89, z, "#8a5c3a", { art: "staves", cap: false, rough: 0.9 }), k.tube(1.16, 0.75, x, y + 3.8, z, cone, { top: 0, cap: false, rough: 0.6 }), k.box(0.12, 0.3, 0.12, x, y + 4.45, z, IRON);
  });
}
export function hut(k, x, y, z, colour, tag = "tagC") {
  k.on(x, z, () => { k.box(2.5, 2.35, 2.1, x, y, z, colour, STONE), k.box(2.8, 0.2, 2.4, x, y + 2.35, z, TRIM, { ...STONE, under: 0.8 }), k.art("hut", 0.95, 1.9, x - 0.55, y + 0.96, z + 1.07, "z", TRIM, {}), tag && k.art(tag, 1.5, 1.2, -z - 0.1, y + 1.15, x + 1.27, "x", colour, STONE), vent(k, x + 0.6, y + 2.55, z - 0.3, 2); });
}
export function unit(k, x, y, z) { k.on(x, z, () => { k.box(1.35, 0.95, 1.15, x, y + 0.12, z, TIN, { art: { z: "unit" }, rough: 0.6 }), k.art("fan", 0.98, 0.98, x, z, y + 1.09, "y", TIN, {}); }); }
export function vent(k, x, y, z, s = 1) { const r = 0.13 * s; k.tube(r, 0.6, x, y, z, TIN, { seg: 6 }), k.tube(r + 0.09, 0.12, x, y + 0.6, z, TIN, { seg: 6 }); }
export function skylight(k, x, y, z) { k.on(x, z, () => { k.box(2.0, 0.32, 1.35, x, y, z, IRON), k.art("skylight", 1.9, 1.25, x, z, y + 0.33, "y", IRON, { glow: 1 }); }); }
