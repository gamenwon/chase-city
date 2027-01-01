// MONSTER: the big one. The family's
// stub of a bonnet and tall glasshouse, on a small body carried high over
// four huge block-treaded tyres: springs, axles and links in plain sight, a
// tube bumper with a winch and two lamps, a roll hoop and a spare tyre
// behind. CHASE CITY's own design, no real car, brand or race truck.
// Metres, front is -z, wheels on y = 0. Visual only.
import * as THREE from "three";
import { Sculpture, meshField, rmax, rmin, sdBox, mix, projector, strip, cut, softBox, plate, lathe, tube, ball, at, indexed } from "../sculpt.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { BLACK, KIT, WELL, TYRE, CHROME, STEEL, HIDE, S, V3, plane, prof, sect, plan, solid, poly2, run, swellRound, swell, flat, box, M } from "../planes.js";

const GLOSS = [0.32, 0, 1, 0], RED = 0xc8201a, TREAD = 0x2b2a2e;
const WHEELS = [{ z: -0.97, r: 0.82, width: 0.6, x: 1.04 }, { z: 0.97, r: 0.82, width: 0.6, x: 1.04 }];
// Fenders: only a slim lip on the body, the tyres stand free (asked for).
const arch = (w) => { const e = Math.sign(w.z); return [[-0.8, 1.42], [-0.72, 1.58], [-0.52, 1.76], [0.33, 1.76], [0.45, 1.64], [0.49, 1.46]].map(([a, y]) => [w.z + a * e, y]); };
const WIN = {
  door: [[-0.755, 1.99], [-0.47, 2.92], [0.14, 2.92], [0.16, 1.99]],
  quarter: [[0.25, 1.99], [0.235, 2.92], [0.65, 2.92], [0.755, 1.99]],
  screen: [[-0.585, 1.98], [-0.465, 2.93], [0.465, 2.93], [0.585, 1.98]],
  rear: [[-0.53, 2.04], [-0.445, 2.92], [0.445, 2.92], [0.53, 2.04]],
};
const SIDE = [0.69, 1.93, 0.54, 3.0], SCREEN = [-0.92, 1.88, -0.56, 3.0], REAR = [0.78, 3.01, 0.9, 1.88];
const sideX = (y) => mix(SIDE[0], SIDE[2], (y - SIDE[1]) / (SIDE[3] - SIDE[1]));
const screenZ = (y) => mix(SCREEN[0], SCREEN[2], (y - SCREEN[1]) / (SCREEN[3] - SCREEN[1]));
const rearZ = (y) => mix(REAR[0], REAR[2], (REAR[1] - y) / (REAR[1] - REAR[3]));

const lower = solid(0.03,
  prof(-1.36, 1.12, -1.44, 1.3), prof(-1.44, 1.3, -1.44, 1.78), prof(-1.44, 1.78, -1.37, 1.86), prof(-1.37, 1.86, -0.6, 1.93),
  prof(-0.6, 1.93, 1.38, 1.94), prof(1.38, 1.94, 1.44, 1.87), prof(1.44, 1.87, 1.42, 1.22), prof(1.42, 1.22, 1.32, 1.12),
  plan(-1.44, 0.62, -1.3, 0.69), plan(1.32, 0.7, 1.44, 0.66),
  plane([0, -1, 0], [0, 1.12, 0]), sect(0.68, 1.12, 0.715, 1.6), sect(0.715, 1.6, 0.69, 1.93));
const cabin = solid(0.026,
  prof(...SCREEN), prof(-0.56, 3.0, -0.46, 3.065), prof(-0.46, 3.065, 0.68, 3.075), prof(0.68, 3.075, 0.78, 3.01), prof(...REAR),
  sect(...SIDE), sect(0.54, 3.0, 0.44, 3.065),
  plane([0, -1, 0], [0, 1.88, 0]));
const scoop = solid(0.014, plane([0, 0.6, -1], [0, 1.92, -1.33]), plane([0, 1, -0.09], [0, 1.95, -1.12]), plane([1, 0.5, 0], [0.33, 1.93, 0]), plane([0, -1, 0], [0, 1.8, 0]), plane([0, 0, 1], [0, 0, -0.85]));
const arches = WHEELS.map((w) => ({ hole: poly2(arch(w), 0.04), lip: poly2(swell(arch(w), 0.045), 0.04) }));
const flares = (x, y, z) => {
  let d = 9;
  for (const a of arches) d = Math.min(d, rmax(rmax(a.lip(z, y), -a.hole(z, y), 0.008), rmax(x - 0.82, Math.max(0.6 - x, 1.46 - y), 0.012), 0.014));
  return d;
};
// Black lining under each fender, a finger proud of it.
const liners = (x, y, z) => {
  let d = 9;
  for (const a of arches) d = Math.min(d, rmax(rmax(a.hole(z, y) - 0.012, -a.hole(z, y) - 0.03, 0.004), rmax(x - 0.83, Math.max(0.6 - x, 1.44 - y), 0.006), 0.006));
  return d;
};
const skin = (x, y, z) => rmin(rmin(rmin(lower(x, y, z), flares(x, y, z), 0.012), scoop(x, y, z), 0.014), cabin(x, y, z), 0.016);
const WINF = Object.fromEntries(Object.entries(WIN).map(([k, v]) => [k, poly2(v, 0.04)]));
const holes = (x, y, z) => {
  let d = Math.max(Math.min(WINF.door(z, y), WINF.quarter(z, y)), 0.34 - x);
  d = Math.min(d, Math.max(WINF.screen(x, y), z), Math.max(WINF.rear(x, y), 0.3 - z));
  return Math.min(d, Math.max(cabin(x, y, z) + 0.05, 1.93 - y), sdBox(x, y, z, 0, 1.83, 0, 0.59, 0.14, 0.7, 0.03));
};
const CARVE = [
  [0, 1.6, -1.44, 0.57, 0.15, 0.07, 0.03], // the face: grille and lamps
  [0, 1.93, 1.16, 0.57, 0.18, 0.18, 0.02], // the open bed
];
const full = (x, y, z) => {
  let d = rmax(skin(x, y, z), -holes(x, y, z), 0.01);
  for (const b of CARVE) d = rmax(d, -sdBox(x, y, z, ...b), 0.008);
  return d;
};
const D = projector(skin, [2.4, 0, 0], [0, 0, 1], [0, 1, 0], [-1, 0, 0]);
const B = projector(lower, [2.4, 0, 0], [0, 0, 1], [0, 1, 0], [-1, 0, 0]);
const F = projector(skin, [0, 0, -3], [1, 0, 0], [0, 1, 0], [0, 0, 1]);
const R = projector(skin, [0, 0, 3], [1, 0, 0], [0, 1, 0], [0, 0, -1]);
const A = projector(skin, [0, 4, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0]);

// The tyre: a round carcass, three staggered rows of big blocks and heavy
// lugs over both shoulders. rim: false for the spare's plain back.
// (A block without its buried underside: down, -1 along y or +-1 along x.)
function block(w, h, d, r, axis = 1, down = -1) {
  const g = softBox(w, h, d, r), p = g.attributes.position.array, half = [w, h][axis] / 2 - r * 0.8;
  const ix = Array.from(g.index.array), keep = [];
  for (let i = 0; i < ix.length; i += 3) if (![0, 1, 2].every((k) => p[ix[i + k] * 3 + axis] * down > half)) keep.push(ix[i], ix[i + 1], ix[i + 2]);
  return g.setIndex(keep), g;
}
function tyre(s, r, h, n = 14) {
  const T = 0.05 * (r / 0.82), a = r - T;
  s.add(lathe([[0.56, -0.8], [0.72, -0.98], [0.86, -1], [0.945, -0.86], [0.975, -0.55], [0.98, 0], [0.975, 0.55], [0.945, 0.86], [0.86, 1], [0.72, 0.98], [0.62, 0.9], [0.56, 0.8]].map(([p, q]) => [p * a, q * h * 0.94]), 44), TYRE, S.rubber);
  const step = (Math.PI * 2) / n, long = step * r;
  for (let i = 0; i < n; i++) {
    for (const [x, w, off] of [[-0.44, 0.38, 0.5], [0, 0.42, 0], [0.44, 0.38, 0.5]]) {
      const t = (i + off) * step, q = r - T * 0.75 - (x ? 0.006 : 0);
      s.add(at(block(w * h, T * 1.5, long * 0.86, 0.016), x * h, Math.cos(t) * q, Math.sin(t) * q, t), TREAD, S.rubber);
    }
    for (const e of [-1, 1]) {
      // (Bent over the shoulder: the tread half and the wall half.)
      const t = i * step, lug = block(0.27 * h, T * 1.6, long * 0.8, 0.016), wall = block(T * 1.1, 0.17 * r, long * 0.72, 0.014, 0, -e);
      s.add(at(at(lug, 0, 0, 0, 0, 0, -e * 0.42), e * 0.86 * h, Math.cos(t) * (r - T * 1.15), Math.sin(t) * (r - T * 1.15), t), TREAD, S.rubber);
      if (e > 0) s.add(at(at(wall, 0, 0, 0, 0, 0, e * 0.12), e * 0.95 * h, Math.cos(t) * r * 0.85, Math.sin(t) * r * 0.85, t), TREAD, S.rubber);
    }
  }
}
function wheel(w) {
  const s = new Sculpture(), { r, width } = w, h = width / 2, on = (l) => l.map(([a, b]) => [a * r, b * h]);
  tyre(s, r, h);
  // A bolted ring, a deep dish, six split spokes, a heavy hub.
  s.add(lathe(on([[0.585, 0.78], [0.59, 0.93], [0.56, 0.97], [0.5, 0.96], [0.485, 0.9], [0.475, 0.3], [0.46, 0.2]]), 40), "rim", S.rim);
  s.add(lathe(on([[0.47, 0.22], [0.46, 0.05], [0.001, 0.05]]), 28), BLACK, S.kit);
  s.add(lathe(on([[0.46, -0.2], [0.56, -0.8], [0.52, -0.82], [0.4, -0.3], [0.001, -0.3]]), 24), KIT, S.kit);
  for (let i = 0; i < 12; i++) { const a = ((i + 0.5) / 12) * Math.PI * 2; s.add(at(lathe(on([[0.02, 0.92], [0.02, 1.0], [0.001, 1.01]]), 6), 0, Math.cos(a) * 0.532 * r, Math.sin(a) * 0.532 * r), CHROME, S.chrome); }
  for (let i = 0; i < 6; i++) for (const k of [-1, 1]) {
    const a = (i / 6) * Math.PI * 2 + k * 0.2;
    s.add(at(plate([[-0.036, 0.15], [0.036, 0.15], [0.05, 0.5], [-0.05, 0.5]].map(([z, y]) => [z * r, y * r]), 0.08, "x", 0.012), h * 0.45, 0, 0, a), "rim", S.rim);
  }
  s.add(lathe(on([[0.2, 0.1], [0.2, 0.6], [0.18, 0.66], [0.13, 0.66], [0.12, 0.86], [0.1, 0.9], [0.001, 0.9]]), 24), KIT, S.steel);
  s.add(at(plate([0, 1, 2, 3, 4, 5].map((i) => [Math.cos((i * Math.PI) / 3) * 0.08 * r, Math.sin((i * Math.PI) / 3) * 0.08 * r]), 0.02, "x", 0.004), h * 0.905, 0, 0), "accent", S.paint);
  for (let i = 0; i < 6; i++) { const a = ((i + 0.5) / 6) * Math.PI * 2; s.add(at(lathe(on([[0.018, 0.6], [0.018, 0.74], [0.001, 0.75]]), 6), 0, Math.cos(a) * 0.16 * r, Math.sin(a) * 0.16 * r), CHROME, S.chrome); }
  return s.geometry();
}

// The same wheel for MID: plain blocks (no undersides), the face drawn on.
function midWheel({ r, width }) {
  const h = width / 2, n = 14, q = r - 0.045, out = [], add = (g) => (g.deleteAttribute("uv"), out.push(indexed(g)));
  add(lathe([[0.001, 0.12], [0.1, 0.24], [0.2, 0.14], [0.46, 0.06], [0.485, 0.27], [0.58, 0.28], [0.66, 0.27], [0.85, 0.285], [0.94, 0.25], [0.945, -0.25], [0.8, -0.28], [0.3, -0.2]].reverse().map(([a, b]) => [a * r, b]), 28));
  const block = (w, t, d, x, a, tilt = 0) => { const g = new THREE.BoxGeometry(w, t, d); g.setIndex(Array.from(g.index.array).filter((_, i) => i < 18 || i >= 24)); add(at(at(g, 0, 0, 0, 0, 0, tilt), x, Math.cos(a) * q, Math.sin(a) * q, a)); };
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2, half = Math.PI / n, long = r * half * 1.72;
    block(0.42 * h, 0.09, long, 0, t);
    for (const e of [-1, 1]) block(0.38 * h, 0.09, long, e * 0.44 * h, t + half), block(0.3 * h, 0.1, long * 0.94, e * 0.84 * h, t, -e * 0.45);
  }
  return mergeGeometries(out);
}

const CELL = [0.0125, 0.0125, 0.0125];
const dark = (sx, y, z) => {
  const x = Math.abs(sx);
  let d = Math.min(holes(x, y, z) - 0.014, Math.max(cabin(x, y, z) + 0.03, 1.95 - y), sdBox(x, y, z, 0, 1.83, 0, 0.605, 0.15, 0.715, 0.01));
  for (const b of CARVE) d = Math.min(d, sdBox(x, y, z, ...b) - 0.006);
  return d;
};
function dense() {
  const s = new Sculpture(), b = { x1: 1.2, y0: 1.06, y1: 3.12, z0: -1.72, z1: 1.72, cell: CELL };
  const [inside, outside] = cut(meshField(full, b), dark), lined = meshField(liners, { ...b, y0: 1.4, y1: 1.84 });
  s.parts.push(new Sculpture().add(inside, WELL, S.well).add(outside, "paint", GLOSS).geometry());
  return s.add(lined, KIT, S.kit);
}
const helix = (r, y0, y1, turns) => Array.from({ length: turns * 8 + 1 }, (_, i) => V3(Math.cos((i / 8) * 2 * Math.PI) * r, mix(y0, y1, i / (turns * 8)), Math.sin((i / 8) * 2 * Math.PI) * r));
const pipe = (pts, r, n = 24, seg = 9) => tube(pts.map((p) => V3(...p)), r, seg, n);
// What carries it: a frame, two axles, springs, dampers, links.
function chassis(s) {
  s.add(box(0.1, 0.12, 2.6, 0.42, 1.08, 0, 0.015), BLACK, S.kit, M);
  for (const z of [-1.2, -0.35, 0.35, 1.2]) s.add(box(0.84, 0.08, 0.1, 0, 1.07, z, 0.012), BLACK, S.kit);
  s.add(box(0.5, 0.2, 0.62, 0, 1.0, 0, 0.04), KIT, S.kit); // (gearbox, tank)
  for (const w of WHEELS) {
    const e = Math.sign(w.z), y = w.r;
    s.add(at(lathe([[0.001, -0.8], [0.075, -0.8], [0.075, 0.8], [0.001, 0.8]], 14), 0, y, w.z), KIT, S.steel);
    s.add(at(ball(0.2, 18, 12).scale(0.9, 1, 1), 0.0, y, w.z), KIT, S.satin), s.add(at(lathe([[0.15, 0.1], [0.15, 0.17], [0.13, 0.19], [0.001, 0.2]], 18, "z"), 0, y, w.z, e < 0 ? Math.PI : 0), STEEL, S.steel);
    s.add(tube(helix(0.095, y + 0.06, y + 0.44, 4).map((p) => p.add(V3(0.52, 0, w.z))), 0.024, 6, 36), "accent", S.paint, M);
    s.add(at(lathe([[0.001, 0], [0.05, 0], [0.05, 0.24], [0.028, 0.25], [0.028, 0.46], [0.001, 0.46]], 12).rotateZ(Math.PI / 2), 0.52, y, w.z), CHROME, S.chrome, M);
    s.add(box(0.24, 0.05, 0.24, 0.52, y + 0.04, w.z, 0.012), BLACK, S.kit, M), s.add(box(0.24, 0.05, 0.24, 0.52, y + 0.45, w.z, 0.012), BLACK, S.kit, M);
    // Links from the axle to the middle of the frame, a prop shaft.
    s.add(pipe([[0.44, y - 0.02, w.z - e * 0.05], [0.36, 1.0, e * 0.2]], 0.034, 1, 10), STEEL, S.steel, M);
    s.add(pipe([[0, y + 0.02, w.z - e * 0.18], [0, 0.96, e * 0.28]], 0.04, 1, 10), STEEL, S.steel);
    // A slanting damper at the car's end.
    s.add(pipe([[0.3, y + 0.05, w.z + e * 0.1], [0.36, 1.12, w.z + e * 0.3]], 0.042, 1, 12), "accent", S.paint, M), s.add(pipe([[0.36, 1.1, w.z + e * 0.29], [0.38, 1.2, w.z + e * 0.36]], 0.024, 1, 10), CHROME, S.chrome, M);
  }
}
const lampRound = (s, x, y, z, r, opt = M) => {
  const turn = (g) => at(at(g, 0, 0, 0, Math.PI), x, y, z);
  s.add(turn(lathe([[0.001, -0.09], [r * 0.7, -0.08], [r, -0.03], [r, 0.03], [r - 0.012, 0.036], [r - 0.02, 0.012], [0.001, 0.008]], 28, "z")), BLACK, S.satin, opt);
  s.add(turn(lathe([[r - 0.02, 0.014], [r * 0.5, 0.026], [0.001, 0.032]], 24, "z")), 0xfff0c8, S.lens, opt);
  for (const k of [-0.42, 0, 0.42]) {
    const l = Math.sqrt(1 - k * k) * r * 1.9;
    s.add(box(0.009, l, 0.01, x + k * r, y, z - 0.04, 0.003), BLACK, S.satin, opt), s.add(box(l, 0.009, 0.01, x, y + k * r, z - 0.04, 0.003), BLACK, S.satin, opt);
  }
};
// Five round lamps on the roof, each under a yellow cover with a grin (our
// own face, no lamp maker's). Small amber markers along the roof's front.
function roofLamps(s) {
  const R = 0.128, y = 3.225, z = 0.42, YEL = 0xffb300, COVER = [0.3, 0, 1, 0.14];
  s.add(pipe([[-0.56, 3.085, z + 0.03], [0.56, 3.085, z + 0.03]], 0.024, 1, 8), BLACK, S.satin);
  for (const x of [-0.36, 0.36]) s.add(box(0.05, 0.05, 0.12, x, 3.075, z + 0.03, 0.01), BLACK, S.kit);
  for (let i = -2; i <= 2; i++) {
    const one = new Sculpture(), face = (g) => at(g, 0, 0, 0, Math.PI); // (towards the front)
    one.add(face(lathe([[0.001, -0.085], [R * 0.62, -0.075], [R * 0.96, -0.02], [R * 0.96, 0.015]], 22, "z")), BLACK, S.satin);
    one.add(face(lathe([[R * 0.95, 0], [R, 0.006], [R, 0.03], [R * 0.9, 0.044], [R * 0.5, 0.052], [0.001, 0.055]], 26, "z")), YEL, COVER);
    for (const e of [-1, 1]) one.add(at(ball(1, 8, 6).scale(0.0165, 0.029, 0.008), e * 0.042, 0.034, -0.054), BLACK, S.satin);
    const grin = Array.from({ length: 9 }, (_, k) => { const a = Math.PI * (1.1 + (0.8 * k) / 8); return V3(Math.cos(a) * 0.078, Math.sin(a) * 0.07 + 0.006, -0.05); });
    one.add(tube(grin, 0.0095, 5, 12), BLACK, S.satin);
    for (const e of [-1, 1]) one.add(at(ball(0.0125, 6, 5), e * 0.0745, -0.015, -0.049), BLACK, S.satin);
    one.add(box(0.03, 0.06, 0.03, 0, -R - 0.012, 0.02, 0.006), BLACK, S.kit);
    s.parts.push(one.geometry().rotateX(0.14).translate(i * 0.262, y, z)); // (leaning back a little)
  }
  for (let i = -2; i <= 2; i++) s.add(box(0.075, 0.034, 0.075, i * 0.185, 3.082, -0.41, 0.012), 0xff7a10, S.amber);
}
function details() {
  const s = new Sculpture();
  chassis(s), roofLamps(s);
  const ring = (proj, pts, opt) => s.add(strip(proj, swellRound(pts, 0.01), 0.04, { closed: true, lift: 0.007, round: 0.003 }), BLACK, S.kit, opt);
  ring(D, WIN.door, M), ring(D, WIN.quarter, M), ring(F, WIN.screen), ring(R, WIN.rear);
  const line = (proj, pts, w, color, surf, lift = 0.008, opt = M) => s.add(strip(proj, run(pts, 0.05), w, { lift, round: lift * 0.4 }), color, surf, opt);
  const seam = (proj, pts, opt = M) => s.add(strip(proj, run(pts, 0.03), 0.01, { lift: 0.0035 }), WELL, S.well, opt);
  // Door and bonnet; a black panel on the scoop.
  seam(D, [[-0.52, 1.92], [-0.52, 1.8]]), seam(D, [[0.205, 1.92], [0.205, 1.68], [0.12, 1.5], [0.12, 1.26], [-0.12, 1.26], [-0.12, 1.5], [-0.24, 1.7]]);
  seam(A, [[0.5, -1.38], [0.52, -0.95]]);
  s.add(strip(A, run([[0, -1.27], [0, -0.94]], 0.04), 0.46, { lift: 0.004, round: 0.002 }), BLACK, S.satin);
  for (let i = 0; i < 3; i++) s.add(strip(A, run([[-0.16, -1.2 + i * 0.09], [0.16, -1.2 + i * 0.09]], 0.04), 0.03, { lift: 0.012, round: 0.004 }), KIT, S.satin);
  // Sides: one orange bolt from the nose to the tail, over the fenders.
  line(B, [[-1.3, 1.85], [-0.42, 1.85], [-0.32, 1.785], [-0.2, 1.9], [-0.1, 1.85], [1.3, 1.85]], 0.05, "accent", GLOSS, 0.005);
  s.add(box(0.05, 0.07, 0.34, 0.7, 1.15, 0, 0.012), BLACK, S.kit, M);
  s.add(box(0.03, 0.03, 0.14, 0.712, 1.9, 0.09, 0.008), BLACK, S.kit, M);
  // Mirrors, square, on two short arms.
  s.add(at(plate([[-0.1, -0.09], [0.09, -0.1], [0.09, 0.1], [-0.07, 0.1]], 0.17, "x", 0.02), 0.86, 2.2, -0.76, 0, Math.PI / 2 - 1.45), KIT, S.kit, M), s.add(box(0.14, 0.16, 0.008, 0.86, 2.2, -0.66, 0.003), CHROME, S.chrome, M);
  for (const y of [2.15, 2.25]) s.add(box(0.2, 0.022, 0.03, 0.72, y, -0.76, 0.006), BLACK, S.kit, M);
  // Amber lamps on the body's front corners.
  s.add(box(0.05, 0.07, 0.15, 0.7, 1.79, -1.27, 0.014), 0xff7a10, S.amber, M);
  // Wipers, antenna.
  for (const x of [-0.36, 0.12]) s.add(strip(F, run([[x, 2.01], [x + 0.3, 2.12]], 0.06), 0.014, { lift: 0.03, round: 0.004 }), BLACK, S.kit);
  s.add(pipe([[-0.58, 1.88, -1.06], [-0.585, 2.22, -1.04], [-0.6, 2.56, -1.0]], 0.007, 8, 6), BLACK, S.kit), s.add(at(ball(0.018, 10, 8), -0.6, 2.57, -1.0), RED, S.satin);

  // ---- face: a dark mouth of slats between two round lamps
  const fz = -1.38;
  s.add(box(1.12, 0.28, 0.02, 0, 1.6, fz + 0.01, 0.004), WELL, S.well);
  for (let i = 0; i < 5; i++) s.add(at(softBox(0.62, 0.026, 0.05, 0.007), 0, 1.496 + i * 0.052, fz - 0.03, -0.35), KIT, S.satin);
  for (const x of [0.32]) s.add(box(0.022, 0.29, 0.06, x, 1.6, fz - 0.03, 0.006), "paint", GLOSS, M);
  s.add(box(0.225, 0.28, 0.03, 0.452, 1.6, fz - 0.01, 0.008), KIT, S.satin, M);
  s.add(at(at(lathe([[0.112, -0.01], [0.112, 0.045], [0.098, 0.056], [0.088, 0.05], [0.082, 0.02], [0.001, 0.014]], 32, "z"), 0, 0, 0, Math.PI), 0.45, 1.6, fz - 0.03), CHROME, S.chrome, M);
  s.add(at(at(lathe([[0.086, 0.034], [0.055, 0.048], [0.001, 0.056]], 26, "z"), 0, 0, 0, Math.PI), 0.45, 1.6, fz - 0.03), 0xfff0c8, S.lens, M);
  // Bumper: a plate with a winch, tubes round it, two shackles, two lamps.
  s.add(box(0.9, 0.22, 0.2, 0, 1.24, -1.55, 0.03), BLACK, S.kit);
  s.add(box(0.44, 0.13, 0.02, 0, 1.25, -1.655, 0.004), WELL, S.well), s.add(at(lathe([[0.001, -0.17], [0.05, -0.17], [0.05, 0.17], [0.001, 0.17]], 18), 0, 1.25, -1.63), STEEL, S.steel);
  for (let i = -5; i < 6; i++) s.add(at(lathe([[0.048, -0.013], [0.057, 0], [0.048, 0.013]], 16), i * 0.029, 1.25, -1.63), 0xb9b4a6, S.satin);
  s.add(box(0.15, 0.075, 0.03, 0, 1.25, -1.7, 0.012), STEEL, S.steel), s.add(box(0.045, 0.1, 0.03, 0, 1.21, -1.725, 0.012), RED, S.satin);
  const main = [[0.42, 1.24, -1.6], [0.56, 1.25, -1.61], [0.65, 1.31, -1.58], [0.67, 1.4, -1.5], [0.67, 1.46, -1.4]];
  s.add(pipe(main, 0.05, 16, 10), BLACK, S.satin, M);
  s.add(pipe([[-0.31, 1.24, -1.62], [-0.31, 1.46, -1.67], [-0.27, 1.63, -1.67], [-0.16, 1.7, -1.66], [0.16, 1.7, -1.66], [0.27, 1.63, -1.67], [0.31, 1.46, -1.67], [0.31, 1.24, -1.62]], 0.045, 34, 10), BLACK, S.satin);
  for (const x of [0.33]) {
    s.add(box(0.05, 0.1, 0.07, x, 1.15, -1.66, 0.014), RED, S.satin, M);
    s.add(pipe([[x - 0.045, 1.14, -1.7], [x - 0.055, 1.06, -1.71], [x, 1.0, -1.71], [x + 0.055, 1.06, -1.71], [x + 0.045, 1.14, -1.7]], 0.017, 12, 6), CHROME, S.chrome, M);
  }
  lampRound(s, 0.15, 1.85, -1.64, 0.115), s.add(box(0.03, 0.08, 0.03, 0.15, 1.735, -1.63, 0.006), BLACK, S.kit, M);

  // ---- the bed: a hoop with two braces, an extinguisher, the spare tyre
  s.add(pipe([[-0.61, 1.9, 1.04], [-0.6, 2.4, 1.03], [-0.55, 2.78, 1.02], [-0.4, 2.88, 1.02], [0.4, 2.88, 1.02], [0.55, 2.78, 1.02], [0.6, 2.4, 1.03], [0.61, 1.9, 1.04]], 0.048, 34, 10), BLACK, S.satin);
  s.add(pipe([[0.54, 2.76, 1.02], [0.6, 2.36, 1.22], [0.62, 1.91, 1.38]], 0.042, 10, 8), BLACK, S.satin, M), s.add(pipe([[-0.59, 2.4, 1.03], [0.59, 2.4, 1.03]], 0.036, 1, 10), BLACK, S.satin);
  s.add(at(lathe([[0.001, -0.15], [0.05, -0.145], [0.058, -0.12], [0.058, 0.1], [0.03, 0.14], [0.022, 0.18], [0.001, 0.18]], 16).rotateZ(Math.PI / 2), -0.42, 2.6, 1.1), RED, S.satin), s.add(box(0.06, 0.03, 0.05, -0.42, 2.78, 1.11, 0.008), BLACK, S.kit);
  const spare = new Sculpture();
  tyre(spare, 0.52, 0.16, 12);
  spare.add(lathe([[0.3, 0.12], [0.3, 0.15], [0.27, 0.155], [0.25, 0.1], [0.16, 0.08], [0.12, 0.12], [0.001, 0.125]], 28), "rim", S.rim);
  spare.add(at(plate([0, 1, 2, 3, 4, 5].map((i) => [Math.cos((i * Math.PI) / 3) * 0.09, Math.sin((i * Math.PI) / 3) * 0.09]), 0.022, "x", 0.004), 0.135, 0, 0), "accent", S.paint);
  s.parts.push(spare.geometry().rotateY(-Math.PI / 2).translate(0, 2.0, 1.625));
  s.add(box(0.3, 0.3, 0.1, 0, 1.9, 1.46, 0.02), BLACK, S.kit);
  // ---- tail: upright lamps, a tube bumper, the plate
  s.add(box(0.13, 0.3, 0.05, 0.585, 1.62, 1.43, 0.012), KIT, S.satin, M), s.add(box(0.1, 0.16, 0.05, 0.585, 1.57, 1.445, 0.014), 0xe5101c, S.tail, M), s.add(box(0.1, 0.09, 0.05, 0.585, 1.71, 1.445, 0.014), 0xff7a10, S.amber, M);
  s.add(box(0.8, 0.2, 0.16, 0, 1.22, 1.47, 0.03), BLACK, S.kit);
  s.add(pipe([[0.38, 1.22, 1.5], [0.56, 1.23, 1.52], [0.65, 1.28, 1.48], [0.67, 1.36, 1.38]], 0.05, 14, 10), BLACK, S.satin, M);
  for (const x of [0.3]) s.add(at(lathe([[0.05, -0.2], [0.062, -0.2], [0.064, 0.05], [0.055, 0.056], [0.05, 0.04], [0.048, -0.08], [0.001, -0.08]], 18, "z"), x, 1.07, 1.5), CHROME, S.chrome, M);

  // ---- inside
  for (const x of [-0.29, 0.29]) s.add(box(0.36, 0.12, 0.38, x, 1.85, 0.0, 0.03, -0.08), HIDE, S.hide), s.add(box(0.36, 0.5, 0.1, x, 2.13, 0.2, 0.035, 0.16), HIDE, S.hide), s.add(box(0.2, 0.12, 0.07, x, 2.47, 0.26, 0.025, 0.16), HIDE, S.hide);
  s.add(box(1.12, 0.12, 0.16, 0, 1.95, -0.72, 0.03), BLACK, S.kit);
  const rimW = new THREE.TorusGeometry(0.115, 0.013, 6, 22);
  rimW.deleteAttribute("uv");
  s.add(at(rimW, -0.29, 2.09, -0.5, -0.5), BLACK, S.satin), s.add(box(0.21, 0.02, 0.012, -0.29, 2.09, -0.5, 0.004, -0.5), STEEL, S.steel);
  s.add(box(0.18, 0.05, 0.02, 0, 2.86, -0.5, 0.008), BLACK, S.kit);
  return s;
}
function glass() {
  const s = new Sculpture(), c = 0xffffff, g = 0.02, in_ = 0.02;
  const sn = [SIDE[3] - SIDE[1], SIDE[0] - SIDE[2], 0], fn = [0, SCREEN[2] - SCREEN[0], SCREEN[1] - SCREEN[3]], rn = [0, REAR[2] - REAR[0], REAR[1] - REAR[3]];
  for (const k of ["door", "quarter"]) s.add(flat(swell(WIN[k], g), (z, y) => [sideX(y) - in_, y, z], sn), c, S.glass, M);
  s.add(flat(swell(WIN.screen, g), (x, y) => [x, y, screenZ(y) + in_], fn), c, S.glass), s.add(flat(swell(WIN.rear, g), (x, y) => [x, y, rearZ(y) - in_], rn), c, S.glass);
  return s.geometry();
}
const LAMPS = { head: [0.45, 1.6, -1.46], tail: [0.585, 1.6, 1.48] };
export default {
  id: "monster",
  palette: { paint: 0x8a3df2, accent: 0xff8a00, rim: 0xb9bbc0, cap: 0x8a3df2 },
  age: 0, // (bought with coins: clean)
  budget: { panels: [10600, 0.002], parts: [12000, 0.004], wheel: [5000, 0.004] }, // (its tread is half of the car)
  // (Below 0.84 m there is only running gear: plain parts.)
  bounds: {
    x: 1.36, y: [0.84, 3.36], z: [-1.8, 1.8], skip: [0.76, 2.05], wheel: 1.7,
    kit: { x: 0.56, y: [1.46, 2.56], z: [1.49, 1.8] }, // (the spare tyre)
    apart: [{ x: 0.75, y: [1.955, 2.98], z: [0.93, 1.48] }, { x: 0.4, y: [1.37, 1.73], z: [-1.8, -1.59] }], // (roll hoop, bumper hoop)
  },
  high() {
    const wheels = WHEELS.map((w) => ({ x: w.x, y: w.r, z: w.z, geometry: wheel(w) }));
    return { dense: dense().occlude(full).parts, exact: details().occlude(full).geometry(), glass: glass(), wheels, lamps: LAMPS, plate: { rear: [0, 1.24, 1.56] } };
  },
  low(fine) {
    const bed = [0, 1.93, 1.16, 0.57, 0.18, 0.18, 0.02], inBed = (x, y, z) => sdBox(x, y, z, ...bed), dark = "dark";
    // A round thing facing the front (e = -1) or the rear, closed by a cone.
    const disc = (r, d, n, x, y, z, e = -1) => at(at(lathe([[0.001, -d], [r, 0], [r * 0.98, d * 0.4], [0.001, d * 0.4]], n, "z"), 0, 0, 0, e < 0 ? Math.PI : 0), x, y, z);
    // A bar between two points, square, open at its ends.
    const bar = (a, b, r, n = 1) => ({ mesh: tube([V3(...a), V3(...a).lerp(V3(...b), 0.5), V3(...b)], r, fine ? 7 : 4, n), color: dark });
    const both = (p) => ({ ...p, both: true });
    const spare = at(lathe([[0.001, -0.1], [0.5, -0.1], [0.52, 0.08], [0.3, 0.11], [0.001, 0.12]], fine ? 24 : 10, "z"), 0, 2.0, 1.625);
    return {
      shell: meshField((x, y, z) => rmax(skin(x, y, z), -inBed(x, y, z), 0.004), { x1: 1.2, y0: 1.06, y1: 3.12, z0: -1.52, z1: 1.52, cell: [0.02, 0.02, 0.02] }),
      parts: [
        ...[-2, -1, 0, 1, 2].map((i) => ({ mesh: disc(0.128, 0.075, fine ? 18 : 8, i * 0.262, 3.225, 0.41) })),
        { at: [0, 3.085, 0.45], size: [1.1, 0.05, 0.05], color: dark },
        { mesh: spare, set: "kit-" },
        both(bar([0.6, 1.9, 1.04], [0.57, 2.8, 1.02], 0.055)), bar([-0.58, 2.86, 1.02], [0.58, 2.86, 1.02], 0.055), both(bar([0.56, 2.72, 1.02], [0.62, 1.9, 1.39], 0.05)),
        { at: [0, 1.24, -1.56], size: [1.24, 0.22, 0.2] }, { at: [0.31, 1.52, -1.66], size: [0.08, 0.4, 0.08], color: dark }, { at: [0, 1.7, -1.66], size: [0.62, 0.08, 0.08], color: dark },
        { mesh: disc(0.115, 0.09, fine ? 16 : 6, 0.15, 1.85, -1.62), both: true },
        { at: [0, 1.22, 1.47], size: [1.2, 0.2, 0.18] },
        { at: [0.86, 2.2, -0.74], size: [0.18, 0.2, 0.14], color: dark },
        ...WHEELS.map((w) => ({ at: [0, w.r, w.z], size: [1.6, 0.16, 0.16], color: dark })),
        ...(fine ? WHEELS.flatMap((w) => [{ mesh: disc(0.2, 0.2, 14, 0, w.r, w.z, Math.sign(w.z)), color: dark }, { at: [0.52, 1.07, w.z], size: [0.2, 0.36, 0.2] }]) : []),
        { at: [0, 1.04, 0], size: [0.9, 0.16, 2.6], color: dark },
      ],
      hidden: (x, y, z) => inBed(Math.abs(x), y, z) < 0.015 && y < 1.92,
      wheel: { r: WHEELS[0].r, width: WHEELS[0].width, front: 0.6, ...(fine && { mesh: midWheel(WHEELS[0]) }) },
      axles: WHEELS.map((w) => ({ x: w.x, y: w.r, z: w.z })),
      lamps: LAMPS,
    };
  },
};
