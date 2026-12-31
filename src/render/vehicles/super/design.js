// SUPER (approved): the fast one. STARTER's angular
// retro language, slammed to the road: a very short bonnet with the engine
// standing out of it, an exaggerated tall glasshouse, wide square hips, an
// air dam and a big hoop wing. CHASE CITY's own design, no real car or brand.
// Metres, front is -z, wheels on y = 0. Visual only.
import * as THREE from "three";
import { Sculpture, meshField, rmax, rmin, sdBox, mix, projector, strip, cut, softBox, plate, lathe, tube, at } from "../sculpt.js";
import { BLACK, KIT, WELL, TYRE, CHROME, STEEL, HIDE, S, V3, plane, prof, sect, plan, solid, poly2, run, swellRound, swell, flat, box, M } from "../planes.js";

const WHEELS = [{ z: -0.9, r: 0.295, width: 0.26, x: 0.79 }, { z: 0.88, r: 0.33, width: 0.34, x: 0.8 }];
const arch = (w, g = 0) => { const k = w.r / 0.295; return [[-0.36, -0.3], [-0.345, 0.1], [-0.19, 0.3], [0.19, 0.3], [0.345, 0.1], [0.36, -0.3]].map(([a, b]) => [w.z + a * k + Math.sign(a) * g, w.r + b * k + (b > 0 ? g * 0.7 : 0)]); };
const WIN = {
  door: [[-0.665, 0.875], [-0.335, 1.93], [0.17, 1.93], [0.225, 0.875]],
  quarter: [[0.315, 0.875], [0.265, 1.93], [0.375, 1.93], [0.76, 0.98], [0.755, 0.875]],
  screen: [[-0.665, 0.86], [-0.445, 1.94], [0.445, 1.94], [0.665, 0.86]],
  rear: [[-0.62, 1.05], [-0.44, 1.92], [0.44, 1.92], [0.62, 1.05]],
};
const SIDE = [0.79, 0.83, 0.535, 1.98], SCREEN = [-0.79, 0.77, -0.43, 1.985], REAR = [0.48, 1.985, 0.95, 0.85];
const sideX = (y) => mix(SIDE[0], SIDE[2], (y - SIDE[1]) / (SIDE[3] - SIDE[1]));
const screenZ = (y) => mix(SCREEN[0], SCREEN[2], (y - SCREEN[1]) / (SCREEN[3] - SCREEN[1]));
const rearZ = (y) => mix(REAR[0], REAR[2], (REAR[1] - y) / (REAR[1] - REAR[3]));
const hoodY = (z) => 0.7 + 0.12 * (z + 1.47);

const lower = solid(0.012,
  // An upright face, a short bonnet, a low belt, a stub of a boot.
  prof(-1.47, 0.09, -1.5, 0.36), prof(-1.5, 0.36, -1.5, 0.66), prof(-1.5, 0.66, -1.44, 0.7036), prof(-1.44, 0.7036, -0.7, 0.7924),
  prof(-0.7, 0.805, 1.36, 0.845), prof(1.36, 0.845, 1.42, 0.8), prof(1.42, 0.8, 1.41, 0.4), prof(1.41, 0.4, 1.32, 0.12),
  plan(-1.5, 0.72, -1.38, 0.82), plan(-1.38, 0.82, -0.95, 0.885), plan(1.0, 0.92, 1.42, 0.86),
  plane([0.22, 1, -0.11], [0.55, 0.715, -1.4]),
  plane([0, -1, 0], [0, 0.09, 0]),
  sect(0.82, 0.09, 0.845, 0.3), sect(0.845, 0.3, 0.895, 0.56),
  plane([0.3, 0.1, -0.008], [0.895, 0.56, 0]));
const cabin = solid(0.014,
  prof(...SCREEN), prof(-0.43, 1.985, -0.35, 2.035), prof(-0.35, 2.035, 0.38, 2.04), prof(0.38, 2.04, 0.48, 1.985), prof(...REAR),
  sect(...SIDE), sect(0.535, 1.98, 0.45, 2.035),
  plane([0, -1, 0], [0, 0.72, 0]));
const arches = WHEELS.map((w) => ({ hole: poly2(arch(w), 0.05), lip: poly2(arch(w, 0.06), 0.06) }));
// Square hips, standing well out over wide wheels.
const FLARE = [0.955, 1.0];
const flares = (x, y, z) => {
  let d = 9;
  arches.forEach((a, i) => { const p = a.lip(z, y); d = Math.min(d, rmax(rmax((p + (x - FLARE[i] + 0.045)) * 0.7071, x - FLARE[i], 0.008), rmax(p, 0.5 - x, 0.01), 0.01)); });
  return rmax(d, 0.12 - y, 0.01);
};
// A power bulge the engine stands in.
const bulge = solid(0.01, plane([0, 0.6, -1], [0, 0.74, -1.4]), plane([0, 1, -0.05], [0, 0.785, -1.2]), plane([1, 0.55, 0], [0.4, 0.77, 0]), plane([0, -1, 0], [0, 0.6, 0]), plane([0, 0, 1], [0, 0, -0.68]));
const skin = (x, y, z) => rmin(rmin(rmin(lower(x, y, z), flares(x, y, z), 0.008), bulge(x, y, z), 0.01), cabin(x, y, z), 0.012);
const well = (x, y, z) => Math.min(...arches.map((a) => rmax(a.hole(z, y), 0.54 - x, 0.02)));
const WINF = Object.fromEntries(Object.entries(WIN).map(([k, v]) => [k, poly2(v, 0.03)]));
const holes = (x, y, z) => {
  let d = Math.max(Math.min(WINF.door(z, y), WINF.quarter(z, y)), 0.36 - x);
  d = Math.min(d, Math.max(WINF.screen(x, y), z), Math.max(WINF.rear(x, y), 0.3 - z));
  const room = Math.max(cabin(x, y, z) + 0.05, 0.82 - y);
  return Math.min(d, room, sdBox(x, y, z, 0, 0.74, 0.0, 0.68, 0.14, 0.62, 0.03));
};
const CARVE = [
  [0, 0.545, -1.5, 0.735, 0.108, 0.09, 0.012], // the face: grille and lamps
  [0, 0.2, -1.5, 0.4, 0.06, 0.14, 0.012], // intake in the dam
  [0, 0.6, 1.44, 0.72, 0.105, 0.08, 0.012], // tail panel
  [0, 0.2, 1.4, 0.56, 0.1, 0.16, 0.012],
  [0, 0.8, -1.07, 0.27, 0.12, 0.24, 0.02], // the hole for the engine
];
const full = (x, y, z) => {
  let d = rmax(skin(x, y, z), -well(x, y, z), 0.01);
  d = rmax(d, -holes(x, y, z), 0.008);
  for (const b of CARVE) d = Math.max(d, -sdBox(x, y, z, ...b));
  return d;
};
const lips = (y, z) => Math.min(...arches.map((a) => a.lip(z, y)));
const foot = (y) => Math.min(1, Math.max(0, (0.185 - y) / 0.045)); // (a lip along the bottom)
const inSill = (x, y, z) => Math.max(Math.abs(z) - 0.75, y - 0.27, -lips(y, z));
const sill = (x, y, z) => rmax(lower(x, y, z) - 0.03 - foot(y) * 0.035, inSill(x, y, z) - 0.002, 0.008);
// Air dam and rear skirt, pieces of their own.
const apron = (g, end, top) => (x, y, z) => rmax(rmax(rmax(rmax(lower(x, Math.max(y, 0.36), z) - g - foot(y) * 0.045, y - top, 0.012), 0.065 - y, 0.012), end(z), 0.012), -lips(y, z) + 0.012, 0.006);
const damF = (x, y, z) => { let d = apron(0.045, (q) => q + 1.27, 0.42)(x, y, z); d = Math.max(d, -sdBox(x, y, z, 0, 0.2, -1.55, 0.42, 0.055, 0.14, 0.012)); return Math.max(d, -sdBox(x, y, z, 0.6, 0.2, -1.55, 0.1, 0.05, 0.09, 0.01)); };
const damR = (x, y, z) => Math.max(apron(0.045, (q) => 1.26 - q, 0.47)(x, y, z), -sdBox(x, y, z, 0, 0.17, 1.44, 0.56, 0.12, 0.2, 0.012));

const D = projector(skin, [2.4, 0, 0], [0, 0, 1], [0, 1, 0], [-1, 0, 0]);
const F = projector(skin, [0, 0, -3], [1, 0, 0], [0, 1, 0], [0, 0, 1]);
const R = projector(skin, [0, 0, 3], [1, 0, 0], [0, 1, 0], [0, 0, -1]);
const A = projector(skin, [0, 3, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0]);

// Deep polished lip, a dark five-blade star.
function wheel(w) {
  const s = new Sculpture(), { r, width } = w, h = width / 2;
  s.add(lathe([[0.64, -0.9], [0.9, -1], [0.975, -0.9], [1, -0.78], [1, -0.3], [0.968, -0.28], [0.968, -0.2], [1, -0.18], [1, 0.18], [0.968, 0.2], [0.968, 0.28], [1, 0.3], [1, 0.78], [0.975, 0.9], [0.9, 1], [0.8, 1], [0.77, 0.96], [0.74, 0.9]].map(([a, b]) => [a * r, b * h]), 40), TYRE, S.rubber);
  s.add(lathe([[0.74, 0.86], [0.755, 1.03], [0.72, 1.04], [0.705, 0.92], [0.67, 0.7], [0.65, 0.3], [0.62, 0.25]].map(([a, b]) => [a * r, b * h]), 40), CHROME, S.chrome);
  s.add(lathe([[0.63, 0.3], [0.6, -0.2], [0.001, -0.2]].map(([a, b]) => [a * r, b * h]), 24), BLACK, S.kit);
  s.add(lathe([[0.5, -0.18], [0.5, -0.02], [0.2, -0.02]].map(([a, b]) => [a * r, b * h]), 24), STEEL, S.steel);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    s.add(at(plate([[-0.13, 0.15], [0.13, 0.15], [0.12, 0.45], [0.2, 0.69], [-0.2, 0.69], [-0.12, 0.45]].map(([z, y]) => [z * r, y * r]), 0.05, "x", 0.01), h * 0.42, 0, 0, a), "rim", S.rim);
    s.add(at(softBox(0.014, 0.3 * r, 0.035 * r, 0.003), h * 0.42 + 0.028, Math.cos(a) * 0.42 * r, Math.sin(a) * 0.42 * r, a), CHROME, S.chrome);
  }
  s.add(lathe([[0.25, 0.3], [0.25, 0.58], [0.22, 0.64], [0.12, 0.64], [0.11, 0.8], [0.09, 0.84], [0.001, 0.84]].map(([a, b]) => [a * r, b * h]), 24), "rim", S.steel);
  for (let i = 0; i < 5; i++) { const a = ((i + 0.5) / 5) * Math.PI * 2; s.add(at(lathe([[0.03, 0.55], [0.03, 0.72], [0.001, 0.72]].map(([p, q]) => [p * r, q * h]), 6), 0, Math.cos(a) * 0.175 * r, Math.sin(a) * 0.175 * r), CHROME, S.chrome); }
  return s.geometry();
}

const CELL = [0.0125, 0.0125, 0.0125];
const dark = (sx, y, z) => {
  const x = Math.abs(sx);
  let d = Math.min(holes(x, y, z) - 0.014, well(x, y, z) - 0.006, Math.max(cabin(x, y, z) + 0.03, 0.85 - y), sdBox(x, y, z, 0, 0.74, 0, 0.695, 0.15, 0.635, 0.01));
  for (const b of CARVE) d = Math.min(d, sdBox(x, y, z, ...b) - 0.009);
  return d;
};
function shell(s, f, b, color, surf) {
  const g = meshField(f, { ...b, cell: CELL });
  if (color) return s.add(g, color, surf);
  const [inside, outside] = cut(g, dark), half = new Sculpture().add(inside, WELL, S.well).add(outside, "paint", S.paint);
  s.parts.push(half.geometry());
}
function dense() {
  const s = new Sculpture();
  shell(s, (x, y, z) => Math.max(full(x, y, z), -inSill(x, y, z)), { x1: 1.02, y0: 0.07, y1: 2.08, z0: -1.54, z1: 1.48 }, null);
  shell(s, sill, { x1: 1.0, y0: 0.07, y1: 0.31, z0: -0.8, z1: 0.8 }, KIT, S.kit);
  shell(s, damF, { x1: 1.0, y0: 0.04, y1: 0.45, z0: -1.62, z1: -1.24 }, "accent", S.paint);
  shell(s, damR, { x1: 1.0, y0: 0.04, y1: 0.5, z0: 1.23, z1: 1.54 }, "accent", S.paint);
  return s;
}
// The engine, a few big plain shapes: a dark ribbed blower, its belt in
// front, two flat air filters with polished lids on top.
function engine(s) {
  const alu = 0xa6a8ae, dark = 0x34363c, y = 0.8, z = -1.05;
  s.add(box(0.52, 0.03, 0.46, 0, 0.765, z - 0.01, 0.008), BLACK, S.kit);
  s.add(box(0.4, 0.09, 0.42, 0, y + 0.02, z, 0.02), 0x4b4d54, S.steel);
  // Blower: two drums side by side, ribbed.
  for (const x of [-0.078, 0.078]) s.add(at(lathe([[0.001, -0.225], [0.085, -0.225], [0.1, -0.21], [0.1, 0.21], [0.085, 0.225], [0.001, 0.225]], 26, "z"), x, y + 0.145, z), dark, S.steel);
  s.add(box(0.17, 0.2, 0.42, 0, y + 0.145, z, 0.02), dark, S.steel);
  for (let i = 0; i < 6; i++) for (const x of [-0.078, 0.078]) s.add(at(lathe([[0.09, -0.01], [0.112, -0.008], [0.112, 0.008], [0.09, 0.01]], 26, "z"), x, y + 0.145, z - 0.165 + i * 0.066), dark, S.steel);
  for (const x of [-0.078, 0.078]) s.add(at(at(lathe([[0.075, 0], [0.072, 0.014], [0.03, 0.018], [0.026, 0.03], [0.001, 0.032]], 22, "z"), 0, 0, 0, Math.PI), x, y + 0.145, z - 0.222), alu, S.steel);
  // Neck and the two filters.
  s.add(box(0.23, 0.05, 0.38, 0, y + 0.262, z + 0.01, 0.012), alu, S.steel);
  for (const q of [-0.105, 0.115]) {
    s.add(box(0.17, 0.05, 0.13, 0, y + 0.302, z + q, 0.012), dark, S.steel);
    s.add(box(0.41, 0.016, 0.205, 0, y + 0.332, z + q, 0.006), CHROME, S.chrome);
    s.add(box(0.375, 0.07, 0.172, 0, y + 0.372, z + q, 0.012), 0x7a2a17, S.kit);
    for (let i = -8; i < 9; i++) s.add(box(0.008, 0.064, 0.184, i * 0.0215, y + 0.372, z + q, 0.002), 0x99381f, S.kit);
    for (let i = -3; i < 4; i++) s.add(box(0.386, 0.064, 0.008, 0, y + 0.372, z + q + i * 0.0235, 0.002), 0x99381f, S.kit);
    s.add(box(0.41, 0.026, 0.205, 0, y + 0.418, z + q, 0.011), CHROME, S.chrome);
    s.add(at(lathe([[0.02, 0], [0.018, 0.014], [0.001, 0.017]], 12), 0, y + 0.43, z + q, 0, 0, Math.PI / 2), CHROME, S.chrome);
  }
  // The belt: one broad loop round two pulleys.
  const top = [0.02, y + 0.15, 0.07], low = [0.02, y - 0.02, 0.088], loop = [];
  for (let i = 0; i <= 14; i++) { const a = (i / 14) * Math.PI; loop.push([top[0] + Math.cos(a) * top[2], top[1] + Math.sin(a) * top[2]]); }
  for (let i = 0; i <= 14; i++) { const a = Math.PI + (i / 14) * Math.PI; loop.push([low[0] + Math.cos(a) * low[2], low[1] + Math.sin(a) * low[2]]); }
  s.add(at(plate(loop, 0.085, "z", 0.006), 0, 0, z - 0.3), BLACK, S.kit);
  for (const [x, h, r] of [top, low]) s.add(at(at(lathe([[r - 0.014, 0.036], [r - 0.012, 0.052], [r - 0.024, 0.054], [r - 0.032, 0.046], [0.024, 0.046], [0.022, 0.06], [0.001, 0.062]], 26, "z"), 0, 0, 0, Math.PI), x, h, z - 0.3), alu, S.chrome);
}
function details() {
  const s = new Sculpture();
  const ring = (proj, pts, opt) => s.add(strip(proj, swellRound(pts, 0.008), 0.034, { closed: true, lift: 0.006, round: 0.003 }), BLACK, S.kit, opt);
  ring(D, WIN.door, M), ring(D, WIN.quarter, M), ring(F, WIN.screen), ring(R, WIN.rear);
  const line = (proj, pts, w, color, surf, lift = 0.008, opt = M) => s.add(strip(proj, run(pts), w, { lift, round: lift * 0.4 }), color, surf, opt);
  const seam = (proj, pts, opt = M) => s.add(strip(proj, run(pts, 0.03), 0.011, { lift: 0.0035 }), WELL, S.well, opt);
  line(D, [[-0.64, 0.832], [1.0, 0.838]], 0.016, CHROME, S.chrome);
  seam(D, [[-0.5, 0.82], [-0.5, 0.56], [-0.47, 0.28]]), seam(D, [[0.262, 0.82], [0.262, 0.56], [0.25, 0.28]]);
  seam(A, [[0.62, -1.42], [0.68, -0.8]]), seam(A, [[-0.62, 1.0], [0.62, 1.0]], {}), seam(A, [[0.62, 1.0], [0.66, 1.36]]);
  for (const w of WHEELS) {
    const l = swellRound(arch(w), 0.01), low = l.findIndex((p, i) => p[1] < 0.13 && l[(i + 1) % l.length][1] >= 0.13);
    s.add(strip(D, [...l.slice(low + 1), ...l.slice(0, low + 1)].filter((p) => p[1] >= 0.13), 0.036, { lift: 0.007, round: 0.004 }), BLACK, S.kit, M);
  }
  // Side: handle, mirrors like STARTER's.
  const sh = Math.atan2(0.05, 0.26);
  s.add(box(0.014, 0.05, 0.16, 0.879, 0.715, 0.13, 0.004, 0, 0, sh * 1.6), BLACK, S.kit, M), s.add(box(0.022, 0.022, 0.13, 0.892, 0.72, 0.13, 0.006, 0, 0, sh * 1.6), CHROME, S.chrome, M);
  s.add(at(plate([[-0.07, -0.045], [0.055, -0.055], [0.055, 0.055], [-0.035, 0.045]], 0.15, "x", 0.012), 0.93, 0.965, -0.52), KIT, S.kit, M);
  s.add(box(0.125, 0.082, 0.006, 0.93, 0.965, -0.463, 0.002), CHROME, S.chrome, M), s.add(box(0.14, 0.03, 0.05, 0.82, 0.905, -0.52, 0.008), BLACK, S.kit, M);
  // Bonnet pins, wipers.
  for (const [x, z] of [[0.5, -1.33]]) s.add(at(lathe([[0.03, 0], [0.03, 0.006], [0.012, 0.008], [0.012, 0.022], [0.001, 0.024]], 14), x, hoodY(z) + 0.006, z, 0, 0, Math.PI / 2), CHROME, S.chrome, M);
  // (Bigger than any bonnet could hide.)
  const e = new Sculpture();
  engine(e), s.parts.push(e.geometry().translate(0, -0.77, 0.98).scale(1.2, 1.2, 1.16).translate(0, 0.768, -0.985));

  // ---- face: STARTER's round lamps in square cells, between them a slatted grille
  const fz = -1.42;
  s.add(box(1.44, 0.2, 0.02, 0, 0.545, fz + 0.005, 0.003), WELL, S.well);
  for (let i = 0; i < 5; i++) s.add(box(0.62, 0.011, 0.03, 0, 0.468 + i * 0.0385, fz - 0.04, 0.003), KIT, S.satin);
  for (const x of [0, 0.1, 0.2]) s.add(box(0.012, 0.19, 0.03, x, 0.545, fz - 0.03, 0.003), KIT, S.satin, x ? M : {});
  for (const y of [0.446, 0.644]) s.add(box(1.46, 0.013, 0.022, 0, y, fz - 0.072, 0.004), CHROME, S.chrome);
  [[0.62, 0xf4f6ff], [0.42, 0xffe9a8]].forEach(([x, c]) => {
    s.add(box(0.19, 0.178, 0.024, x, 0.545, fz - 0.02, 0.006), KIT, S.satin, M);
    s.add(at(at(lathe([[0.084, 0.01], [0.082, 0.03], [0.074, 0.028], [0.07, 0.008], [0.001, 0.005]], 28, "z"), 0, 0, 0, Math.PI), x, 0.545, fz - 0.026), CHROME, S.chrome, M);
    s.add(at(at(lathe([[0.071, 0.018], [0.05, 0.03], [0.025, 0.037], [0.001, 0.039]], 24, "z"), 0, 0, 0, Math.PI), x, 0.545, fz - 0.026), c, S.lens, M);
    for (const k of [-1, 0, 1]) s.add(box(0.0045, 0.11 - Math.abs(k) * 0.024, 0.006, x + k * 0.031, 0.545, fz - 0.064, 0.0015), 0xb9c0cc, S.lens, M);
  });
  // A brow over the lamps: the frown.
  s.add(at(softBox(0.42, 0.036, 0.07, 0.008), 0.52, 0.652, fz - 0.066, 0, 0, 0.1), "paint", S.paint, M);
  const hex = (r, c, z, m) => s.add(at(plate([[-1, 0], [-0.56, 0.72], [0.56, 0.72], [1, 0], [0.56, -0.72], [-0.56, -0.72]].map(([a, b]) => [a * r, b * r]), 0.016, "z", 0.003), 0, 0.545, z), c, m);
  hex(0.062, CHROME, fz - 0.062, S.chrome), hex(0.045, "paint", fz - 0.068, S.paint);
  // Dam: mesh, amber lamps, tow hook, splitter.
  s.add(box(0.8, 0.11, 0.02, 0, 0.2, -1.4, 0.003), WELL, S.well);
  for (let i = 0; i < 3; i++) s.add(box(0.8, 0.008, 0.02, 0, 0.172 + i * 0.028, -1.46, 0.003), STEEL, S.steel);
  s.add(box(0.18, 0.086, 0.04, 0.6, 0.2, -1.49, 0.01), 0xff6a08, S.amber, M);
  for (const k of [-1, 0, 1]) s.add(box(0.17, 0.006, 0.01, 0.6, 0.2 + k * 0.024, -1.513, 0.002), 0xff8a1c, S.amber, M);
  const hook = new THREE.TorusGeometry(0.036, 0.011, 8, 18); hook.deleteAttribute("uv");
  s.add(at(hook, -0.47, 0.32, -1.575, 0, Math.PI / 2), 0xb3261d, S.kit);
  s.add(at(plate([[-0.78, -1.64], [0.78, -1.64], [0.93, -1.5], [0.95, -1.3], [-0.95, -1.3], [-0.93, -1.5]], 0.022, "y", 0.007), 0, 0.066, 0), BLACK, S.kit);
  // Skirts' lower blade.
  s.add(box(0.06, 0.02, 1.0, 0.93, 0.085, 0.0, 0.006), BLACK, S.kit, M);

  // ---- the hoop wing: two leaning legs and a deep blade
  const leg = [[1.02, 0.83], [1.36, 0.83], [1.62, 1.44], [1.62, 1.53], [1.27, 1.53], [1.24, 1.47], [1.36, 1.44], [1.21, 1.02]];
  s.add(at(plate(leg.map(([z, y]) => [z, y]), 0.075, "x", 0.02), 0.66, 0, 0), "cap", S.paint, M);
  s.add(at(plate([[1.24, 1.455], [1.6, 1.5], [1.63, 1.545], [1.6, 1.56], [1.26, 1.525]], 1.4, "x", 0.012), 0, 0, 0), "cap", S.paint);
  s.add(box(1.3, 0.05, 0.02, 0, 1.578, 1.615, 0.006, -0.2), BLACK, S.kit);
  // ---- tail: black panel, STARTER's square lamps, diffuser, two fat pipes
  s.add(box(1.42, 0.21, 0.02, 0, 0.6, 1.372, 0.004), BLACK, S.satin);
  const tz = 1.39;
  for (const y of [0.503, 0.697]) s.add(box(1.42, 0.013, 0.024, 0, y, tz + 0.022, 0.004), CHROME, S.chrome);
  [[0.625, 0xff7a10, S.amber], [0.48, 0xe5101c, S.tail], [0.335, 0xe5101c, S.tail]].forEach(([x, c, m]) => {
    s.add(box(0.138, 0.172, 0.026, x, 0.6, tz - 0.002, 0.006), KIT, S.satin, M), s.add(box(0.12, 0.154, 0.03, x, 0.6, tz + 0.008, 0.012), c, m, M);
    for (const k of [-1, 0, 1]) s.add(box(0.114, 0.006, 0.01, x, 0.6 + k * 0.04, tz + 0.024, 0.002), c, m, M);
  });
  s.add(box(1.1, 0.18, 0.02, 0, 0.18, 1.27, 0.004), WELL, S.well);
  for (const x of [0.1, 0.24]) s.add(box(0.016, 0.17, 0.24, x, 0.155, 1.4, 0.005), KIT, S.kit, M);
  s.add(at(lathe([[0.05, -0.2], [0.068, -0.2], [0.072, 0.07], [0.066, 0.078], [0.058, 0.07], [0.056, -0.06], [0.001, -0.06]], 24, "z"), 0.42, 0.19, 1.48), CHROME, S.chrome, M);
  // ---- inside: two bucket seats, a hoop behind them, a small wheel
  for (const x of [-0.32, 0.32]) {
    s.add(box(0.4, 0.12, 0.42, x, 0.66, -0.1, 0.03, -0.1), HIDE, S.hide), s.add(box(0.4, 0.62, 0.11, x, 0.98, 0.14, 0.035, 0.22), HIDE, S.hide);
    for (const k of [-1, 1]) s.add(box(0.065, 0.36, 0.15, x + k * 0.18, 0.86, 0.07, 0.02, 0.22), BLACK, S.kit);
    s.add(box(0.23, 0.14, 0.08, x, 1.35, 0.24, 0.025, 0.22), HIDE, S.hide);
  }
  s.add(box(1.3, 0.14, 0.2, 0, 0.83, -0.56, 0.03, 0.1), BLACK, S.kit), s.add(box(0.32, 0.06, 0.15, -0.32, 0.92, -0.49, 0.02), KIT, S.kit);
  const rimW = new THREE.TorusGeometry(0.115, 0.013, 6, 22);
  rimW.deleteAttribute("uv");
  s.add(at(rimW, -0.32, 0.96, -0.34, -0.4), BLACK, S.satin), s.add(box(0.21, 0.02, 0.012, -0.32, 0.96, -0.34, 0.004, -0.4), STEEL, S.steel);
  s.add(box(0.2, 0.05, 0.02, 0, 1.87, -0.4, 0.008), BLACK, S.kit);
  return s;
}
function glass() {
  const s = new Sculpture(), c = 0xffffff, g = 0.018, in_ = 0.02;
  const sn = [SIDE[3] - SIDE[1], SIDE[0] - SIDE[2], 0], fn = [0, SCREEN[2] - SCREEN[0], SCREEN[1] - SCREEN[3]], rn = [0, REAR[2] - REAR[0], REAR[1] - REAR[3]];
  for (const k of ["door", "quarter"]) s.add(flat(swell(WIN[k], g), (z, y) => [sideX(y) - in_, y, z], sn), c, S.glass, M);
  s.add(flat(swell(WIN.screen, g), (x, y) => [x, y, screenZ(y) + in_], fn), c, S.glass), s.add(flat(swell(WIN.rear, g), (x, y) => [x, y, rearZ(y) - in_], rn), c, S.glass);
  return s.geometry();
}
const LAMPS = { head: [0.52, 0.545, -1.5], tail: [0.48, 0.6, 1.42] };
export default {
  id: "super",
  // Yellow all over (accent: the aprons, cap: the wing), warmer than STARTER's.
  palette: { paint: 0xf28c00, accent: 0xf28c00, rim: 0xb9bbc0, cap: 0xf28c00 },
  age: 0, // (clean: no rust, scratches or dirt)
  bounds: { x: 1.04, y: [0, 2.08], z: [-1.68, 1.68], skip: [0.86, 0.93], kit: { x: 0.3, y: [0.81, 1.35], z: [-1.48, -0.79] }, apart: [{ x: 0.86, y: [0.86, 1.7], z: [1.0, 1.7] }] },
  high() {
    const wheels = WHEELS.map((w) => ({ x: w.x, y: w.r, z: w.z, geometry: wheel(w) }));
    return { dense: dense().occlude(full).parts, exact: details().occlude(full).geometry(), glass: glass(), wheels, lamps: LAMPS, plate: { rear: [0, 0.6, 1.425] } };
  },
  // The in-game models: STARTER's method, with the engine and the wing as
  // parts of their own. fine: for MID.
  low(fine) {
    const skirt = (f, end) => (x, y, z) => Math.max(f(x, y, z), end(z)), damFront = skirt(apron(0.045, (q) => q + 1.27, 0.42), (z) => z + 1.27), damRear = skirt(apron(0.045, (q) => 1.26 - q, 0.47), (z) => 1.26 - z);
    const field = (x, y, z) => Math.min(rmax(skin(x, y, z), -well(x, y, z), 0.004), sill(x, y, z), damFront(x, y, z), damRear(x, y, z));
    // Outlines (x, y) of the blower's two drums and of the belt.
    const drums = [[-0.214, 0.93], [-0.214, 1.03], [-0.16, 1.112], [0.16, 1.112], [0.214, 1.03], [0.214, 0.93], [0.16, 0.8], [-0.16, 0.8]], belt = [[-0.05, 0.8], [-0.078, 0.9], [-0.06, 1.02], [0.024, 1.07], [0.108, 1.02], [0.126, 0.9], [0.1, 0.8]];
    const b = fine ? 0.012 : 0, kit = (g) => ({ mesh: g, set: "kit-" }), pipe = lathe([[0.072, -0.12], [0.072, 0.078], [0.001, 0.078]], fine ? 14 : 6, "z");
    const wing = [[1.24, 1.455], [1.6, 1.5], [1.63, 1.545], [1.6, 1.56], [1.26, 1.525]], leg = [[1.02, 0.83], [1.36, 0.83], [1.62, 1.44], [1.62, 1.53], [1.27, 1.5], [1.36, 1.44], [1.21, 1.02]];
    return {
      shell: meshField(field, { x1: 1.02, y0: 0.05, y1: 2.08, z0: -1.62, z1: 1.54, cell: [0.02, 0.02, 0.02] }),
      parts: [
        kit(at(plate(drums, 0.52, "z", b), 0, 0, -1.066)), kit(at(plate(belt, 0.11, "z", b), 0, 0, -1.414)),
        kit(box(0.27, 0.14, 0.44, 0, 1.15, -1.055, 0.001)), ...(fine ? [-1.188, -0.933] : [-1.0605]).map((z) => kit(softBox(0.492, 0.13, fine ? 0.24 : 0.494, b).translate(0, 1.262, z))),
        { mesh: at(plate(leg, 0.075, "x", b), 0.66, 0, 0), both: true, color: "paint" }, { mesh: plate(wing, 1.4, "x", b), color: "paint" }, { at: [0, 1.578, 1.615], size: [1.3, 0.05, 0.02], color: "dark" },
        { at: [0, 0.066, -1.47], size: [1.8, 0.022, 0.32], color: "dark" },
        { mesh: at(pipe, 0.42, 0.19, 1.48), both: true, color: "chrome" },
        { at: [0.93, 0.965, -0.52], size: [0.15, 0.1, 0.12], color: "dark" }, { at: [0.84, 0.905, -0.52], size: [0.1, 0.03, 0.05], color: "dark" },
      ],
      hidden: (x, y, z) => well(Math.abs(x), y, z) < 0.012 && Math.abs(x) < 0.87,
      wheel: { r: WHEELS[0].r, width: WHEELS[0].width, front: 0.76 },
      sizes: WHEELS.map((w) => [w.width / WHEELS[0].width, w.r / WHEELS[0].r]),
      axles: WHEELS.map((w) => ({ x: w.x, y: w.r, z: w.z })),
      lamps: LAMPS,
    };
  },
};
