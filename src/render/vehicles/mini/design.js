// MINI (approved): the small nimble one. STARTER's
// family - tall exaggerated glasshouse, a stub of a bonnet, small wheels -
// in a rounder two-box body: red with a cream roof, two big round lamps and
// nothing on the roof. CHASE CITY's own design, no real car, brand or race.
// Modelled at 2.76 m; its size in the game is 0.66 of that (scale).
// Metres, front is -z, wheels on y = 0. Visual only.
import * as THREE from "three";
import { Sculpture, meshField, rmax, rmin, sdBox, mix, projector, strip, patch, cut, softBox, plate, lathe, tube, ball, outline, at } from "../sculpt.js";
import { BLACK, KIT, WELL, TYRE, CHROME, STEEL, HIDE, S, V3, prof, sect, plan, plane, solid, poly2, run, swellRound, swell, flat, box, M } from "../planes.js";

const CREAM = 0xf0e8d4, GLOSS = [0.32, 0, 1, 0]; // (freshly polished)
const WHEELS = [{ z: -0.83, r: 0.27, width: 0.23, x: 0.765 }, { z: 0.84, r: 0.27, width: 0.23, x: 0.765 }];
const arch = (w, g = 0) => {
  const R = w.r + 0.055 + g, p = [[w.z - R, -0.3]];
  for (let i = 0; i <= 10; i++) { const a = Math.PI - (i / 10) * Math.PI; p.push([w.z + Math.cos(a) * R, w.r + 0.01 + Math.sin(a) * R]); }
  return [...p, [w.z + R, -0.3]];
};
const WIN = {
  door: [[-0.585, 0.98], [-0.37, 1.83], [0.2, 1.83], [0.235, 0.98]],
  quarter: [[0.335, 0.98], [0.3, 1.83], [0.85, 1.83], [1.01, 0.98]],
  screen: [[-0.705, 0.96], [-0.55, 1.84], [0.55, 1.84], [0.705, 0.96]],
  rear: [[-0.63, 1.09], [-0.51, 1.82], [0.51, 1.82], [0.63, 1.09]],
};
const SIDE = [0.815, 0.9, 0.635, 1.92], SCREEN = [-0.7, 0.86, -0.42, 1.93], REAR = [1.0, 1.92, 1.2, 0.86], ROOF = 1.888;
const sideX = (y) => mix(SIDE[0], SIDE[2], (y - SIDE[1]) / (SIDE[3] - SIDE[1]));
const screenZ = (y) => mix(SCREEN[0], SCREEN[2], (y - SCREEN[1]) / (SCREEN[3] - SCREEN[1]));
const rearZ = (y) => mix(REAR[0], REAR[2], (REAR[1] - y) / (REAR[1] - REAR[3]));

const lower = solid(0.075,
  prof(-1.02, 0.12, -1.25, 0.25), prof(-1.25, 0.25, -1.3, 0.6), prof(-1.3, 0.6, -1.22, 0.75), prof(-1.22, 0.75, -1.05, 0.82), prof(-1.05, 0.82, -0.62, 0.9),
  prof(-0.62, 0.9, 1.18, 0.94), prof(1.18, 0.94, 1.27, 0.86), prof(1.27, 0.86, 1.3, 0.5), prof(1.3, 0.5, 1.26, 0.25), prof(1.26, 0.25, 1.04, 0.12),
  plan(-1.3, 0.68, -1.18, 0.81), plan(-1.18, 0.81, -0.9, 0.88), plan(-0.9, 0.88, -0.2, 0.915), plan(0.6, 0.915, 1.05, 0.89), plan(1.05, 0.89, 1.3, 0.8),
  sect(0.83, 0.12, 0.905, 0.38), sect(0.905, 0.38, 0.91, 0.64), sect(0.91, 0.64, 0.84, 0.95),
  plane([0, -1, 0], [0, 0.12, 0]));
const cabin = solid(0.045,
  prof(...SCREEN), prof(-0.42, 1.93, -0.28, 2.03), prof(-0.28, 2.03, 0.3, 2.06), prof(0.3, 2.06, 0.88, 2.02), prof(0.88, 2.02, 1.0, 1.92), prof(...REAR),
  sect(...SIDE), sect(0.635, 1.92, 0.5, 2.03),
  plane([0, -1, 0], [0, 0.74, 0]));
// The front wings run into two big round lamp pods.
const LAMP = [0.615, 0.635, 0.162];
const pods = (x, y, z) => rmax(rmax(Math.hypot(x - LAMP[0], y - LAMP[1]) - LAMP[2] - 0.006, -1.325 - z, 0.02), z + 0.8, 0.02);
const arches = WHEELS.map((w) => ({ hole: poly2(arch(w), 0.02), lip: poly2(arch(w, 0.055), 0.02) }));
const flares = (x, y, z) => {
  let d = 9;
  for (const a of arches) { const p = a.lip(z, y); d = Math.min(d, rmax(rmax((p + (x - 0.945 + 0.04)) * 0.7071, x - 0.945, 0.012), rmax(p, 0.5 - x, 0.01), 0.012)); }
  return rmax(d, 0.235 - y, 0.015); // (short of the bottom: no hanging corners)
};
const skin = (x, y, z) => rmin(rmin(rmin(lower(x, y, z), pods(x, y, z), 0.05), flares(x, y, z), 0.02), cabin(x, y, z), 0.025);
const well = (x, y, z) => Math.min(...arches.map((a) => rmax(a.hole(z, y), 0.56 - x, 0.02)));
const WINF = Object.fromEntries(Object.entries(WIN).map(([k, v]) => [k, poly2(v, 0.06)]));
const holes = (x, y, z) => {
  let d = Math.max(Math.min(WINF.door(z, y), WINF.quarter(z, y)), 0.42 - x);
  d = Math.min(d, Math.max(WINF.screen(x, y), z), Math.max(WINF.rear(x, y), 0.5 - z));
  const room = Math.max(cabin(x, y, z) + 0.05, 0.86 - y);
  return Math.min(d, room, sdBox(x, y, z, 0, 0.78, 0.2, 0.7, 0.14, 0.76, 0.03));
};
const CARVE = [
  [0, 0.55, -1.3, 0.415, 0.125, 0.07, 0.05], // grille
];
const full = (x, y, z) => {
  let d = rmax(skin(x, y, z), -well(x, y, z), 0.01);
  d = rmax(d, -holes(x, y, z), 0.01);
  for (const b of CARVE) d = rmax(d, -sdBox(x, y, z, ...b), 0.008);
  return d;
};

const D = projector(skin, [2.4, 0, 0], [0, 0, 1], [0, 1, 0], [-1, 0, 0]);
const L = projector(skin, [-2.4, 0, 0], [0, 0, -1], [0, 1, 0], [1, 0, 0]);
const F = projector(skin, [0, 0, -3], [1, 0, 0], [0, 1, 0], [0, 0, 1]);
const R = projector(skin, [0, 0, 3], [1, 0, 0], [0, 1, 0], [0, 0, -1]);
const A = projector(skin, [0, 3, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0]);

// A plain cream steel wheel: dish, eight holes, a polished cap.
function wheel(w) {
  const s = new Sculpture(), { r, width } = w, h = width / 2, on = (l) => l.map(([a, b]) => [a * r, b * h]);
  s.add(lathe(on([[0.62, -0.9], [0.9, -1], [0.975, -0.9], [1, -0.76], [1, -0.28], [0.965, -0.26], [0.965, -0.18], [1, -0.16], [1, 0.16], [0.965, 0.18], [0.965, 0.26], [1, 0.28], [1, 0.76], [0.975, 0.9], [0.9, 1], [0.78, 1], [0.74, 0.94], [0.71, 0.86]]), 40), TYRE, S.rubber);
  s.add(lathe(on([[0.71, 0.84], [0.725, 0.98], [0.695, 1.0], [0.67, 0.86], [0.64, 0.4], [0.6, 0.3], [0.52, 0.5], [0.34, 0.62], [0.26, 0.5], [0.001, 0.5]]), 40), "rim", S.rim);
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; s.add(at(lathe(on([[0.075, 0.4], [0.075, 0.6], [0.062, 0.615], [0.055, 0.55], [0.001, 0.55]]), 14), 0, Math.cos(a) * 0.47 * r, Math.sin(a) * 0.47 * r), WELL, S.well); }
  s.add(lathe(on([[0.25, 0.48], [0.25, 0.68], [0.22, 0.82], [0.13, 0.92], [0.001, 0.95]]), 24), CHROME, S.chrome);
  for (let i = 0; i < 4; i++) { const a = ((i + 0.5) / 4) * Math.PI * 2; s.add(at(lathe(on([[0.03, 0.5], [0.03, 0.72], [0.001, 0.73]]), 6), 0, Math.cos(a) * 0.31 * r, Math.sin(a) * 0.31 * r), STEEL, S.steel); }
  return s.geometry();
}

const dark = (sx, y, z) => {
  const x = Math.abs(sx);
  let d = Math.min(holes(x, y, z) - 0.014, well(x, y, z) - 0.006, Math.max(cabin(x, y, z) + 0.03, 0.9 - y));
  for (const b of CARVE) d = Math.min(d, sdBox(x, y, z, ...b) - 0.006);
  return d;
};
function dense() {
  const s = new Sculpture(), g = meshField(full, { x1: 0.98, y0: 0.09, y1: 2.1, z0: -1.36, z1: 1.34, cell: [0.0125, 0.0125, 0.0125] });
  const [inside, outside] = cut(g, dark), [body, roof] = cut(outside, (x, y) => y - ROOF);
  s.parts.push(new Sculpture().add(inside, WELL, S.well).add(body, "paint", GLOSS).add(roof, "cap", GLOSS).geometry());
  return s;
}
// The start number: plain angular strokes, "20".
const DIGITS = [[[[-0.21, 0.1], [-0.17, 0.14], [-0.07, 0.14], [-0.03, 0.1], [-0.03, 0.03], [-0.21, -0.1], [-0.21, -0.14], [-0.03, -0.14]], false], [[[0.03, 0.1], [0.07, 0.14], [0.17, 0.14], [0.21, 0.1], [0.21, -0.1], [0.17, -0.14], [0.07, -0.14], [0.03, -0.1]], true]];
function details() {
  const s = new Sculpture();
  const ring = (proj, pts, opt) => {
    s.add(strip(proj, outline(swell(pts, 0.012), 0.07, 5), 0.036, { closed: true, lift: 0.006, round: 0.003 }), BLACK, S.kit, opt);
    s.add(strip(proj, outline(swell(pts, 0.034), 0.09, 5), 0.012, { closed: true, lift: 0.01, round: 0.004 }), CHROME, S.chrome, opt);
  };
  ring(D, WIN.door, M), ring(D, WIN.quarter, M), ring(F, WIN.screen), ring(R, WIN.rear);
  const line = (proj, pts, w, color, surf, lift = 0.008, opt = M) => s.add(strip(proj, run(pts, 0.06), w, { lift, round: lift * 0.4 }), color, surf, opt);
  const seam = (proj, pts, opt = M) => s.add(strip(proj, run(pts, 0.03), 0.0075, { lift: 0.003 }), WELL, S.well, opt);
  // Belt line, the gutter under the roof.
  line(D, [[-0.6, 0.922], [1.08, 0.94]], 0.016, CHROME, S.chrome);
  line(D, [[-0.4, ROOF], [0.98, ROOF]], 0.022, CHROME, S.chrome, 0.014), line(F, [[-0.61, ROOF], [0.61, ROOF]], 0.018, CHROME, S.chrome, 0.01, {}), line(R, [[-0.61, ROOF], [0.61, ROOF]], 0.018, CHROME, S.chrome, 0.01, {});
  seam(D, [[-0.47, 0.9], [-0.47, 0.5], [-0.42, 0.24], [0.2, 0.24], [0.285, 0.5], [0.285, 0.9]]);
  seam(A, [[0.42, -1.2], [0.6, -0.74]]), seam(A, [[-0.4, -1.215], [0.4, -1.215]], {});
  for (const w of WHEELS) {
    const l = arch(w, 0.03).slice(1, -1), low = [w.z - w.r - 0.085, 0.245], end = [w.z + w.r + 0.085, 0.245];
    s.add(strip(D, run([low, ...l, end], 0.04), 0.062, { lift: 0.008, round: 0.005 }), BLACK, S.kit, M);
  }
  s.add(box(0.05, 0.05, 0.98, 0.885, 0.165, 0.0, 0.012), BLACK, S.kit, M);
  // Bonnet: one broad stripe and a thin one beside it.
  for (const [x, w] of [[-0.05, 0.24], [0.15, 0.05]]) s.add(strip(A, run([[x, -1.2], [x, -0.72]], 0.03), w, { lift: 0.004, round: 0.002 }), "accent", S.paint);
  // Doors: cream plate and number, readable from both sides.
  for (const [P, zc] of [[D, -0.09], [L, 0.09]]) {
    s.add(patch(P, outline([[zc - 0.27, 0.36], [zc + 0.27, 0.36], [zc + 0.27, 0.8], [zc - 0.27, 0.8]], 0.05, 4), { lift: 0.005, edge: 0.006 }), CREAM, S.paint);
    for (const [pts, closed] of DIGITS) s.add(strip(P, (closed ? [...pts, pts[0]] : pts).map(([x, y]) => [zc - x, 0.58 + y]).flatMap((p, i, a) => (i ? run([a[i - 1], p], 0.04).slice(1) : [p])), 0.058, { lift: 0.0095, round: 0.002 }), BLACK, S.kit);
  }
  // Handle, round mirrors.
  s.add(box(0.03, 0.026, 0.14, 0.9, 0.86, 0.2, 0.008, 0, 0, 0.2), CHROME, S.chrome, M);
  s.add(at(at(lathe([[0.001, -0.045], [0.05, -0.035], [0.078, -0.01], [0.082, 0.015], [0.074, 0.02], [0.001, 0.016]], 22, "z"), 0, 0, 0), 0.955, 1.045, -0.56), CHROME, S.chrome, M);
  s.add(tube([V3(0.84, 0.94, -0.56), V3(0.9, 0.97, -0.57), V3(0.94, 1.02, -0.575)], 0.011, 6, 6), CHROME, S.chrome, M);
  // Wipers.
  for (const x of [-0.42, 0.14]) s.add(strip(F, run([[x, 0.985], [x + 0.36, 1.1]], 0.06), 0.014, { lift: 0.03, round: 0.004 }), BLACK, S.kit);

  // ---- face: two big lamps, a wide mouth of slats, a slim bumper
  const [lx, ly, lr] = LAMP, fz = -1.322, turn = (g, x, y, z) => at(at(g, 0, 0, 0, Math.PI), x, y, z);
  s.add(turn(lathe([[lr + 0.01, -0.02], [lr + 0.012, 0.02], [lr - 0.004, 0.04], [lr - 0.02, 0.034], [lr - 0.026, 0.006], [0.001, 0.002]], 36, "z"), lx, ly, fz), CHROME, S.chrome, M);
  s.add(turn(lathe([[lr - 0.024, 0.016], [0.1, 0.036], [0.05, 0.05], [0.001, 0.054]], 32, "z"), lx, ly, fz), 0xfff0c8, S.lens, M);
  for (const k of [-2, -1, 0, 1, 2]) s.add(box(0.005, 0.22 - Math.abs(k) * 0.034, 0.008, lx + k * 0.042, ly, fz - 0.044 + Math.abs(k) * 0.006, 0.002), 0xc4c8cc, S.lens, M);
  s.add(turn(lathe([[0.048, -0.02], [0.046, 0.02], [0.03, 0.034], [0.001, 0.038]], 18, "z"), lx + 0.02, 0.405, -1.275), 0xff7a10, S.amber, M);
  s.add(box(0.8, 0.24, 0.02, 0, 0.55, -1.232, 0.004), WELL, S.well);
  for (let i = 0; i < 6; i++) s.add(at(softBox(0.79 - (i === 0 || i === 5 ? 0.07 : 0), 0.02, 0.05, 0.006), 0, 0.452 + i * 0.039, -1.272, -0.35), CHROME, S.chrome);
  const mouth = outline([[-0.43, 0.41], [0.43, 0.41], [0.43, 0.69], [-0.43, 0.69]], 0.075, 5);
  s.add(strip(F, mouth, 0.026, { closed: true, lift: 0.014, round: 0.006 }), CHROME, S.chrome);
  const hex = (r, c, z, m) => s.add(at(plate([[-1, 0], [-0.56, 0.72], [0.56, 0.72], [1, 0], [0.56, -0.72], [-0.56, -0.72]].map(([a, b]) => [a * r, b * r]), 0.018, "z", 0.003), 0, 0.55, z), c, m);
  hex(0.072, CHROME, -1.31, S.chrome), hex(0.052, "paint", -1.317, S.paint);
  const bar = (e) => [[-0.85, 1.235], [-0.78, 1.3], [-0.6, 1.35], [0, 1.385], [0.6, 1.35], [0.78, 1.3], [0.85, 1.235]].map(([x, z]) => V3(x, 0.305, z * e));
  for (const e of [-1, 1]) {
    const g = tube(bar(e), 0.034, 10, 44); // (flattened: a blade, not a pipe)
    g.translate(0, -0.305, 0).scale(1, 1.35, 1).translate(0, 0.305, 0), g.computeVertexNormals(), s.add(g, CHROME, S.chrome);
    s.add(ball(0.036, 14, 10).scale(1, 1.35, 1).translate(0.85, 0.305, e * 1.235), CHROME, S.chrome, M);
    for (const x of [-0.36, 0.36]) s.add(box(0.062, 0.17, 0.07, x, 0.325, e * 1.4, 0.024), CHROME, S.chrome);
  }
  // ---- tail: upright lamps, a plate, two pipes in the middle
  const tz = 1.287;
  s.add(box(0.15, 0.3, 0.05, 0.7, 0.62, tz - 0.012, 0.024, 0, 0.12), CHROME, S.chrome, M);
  s.add(box(0.118, 0.15, 0.05, 0.7, 0.562, tz + 0.004, 0.02, 0, 0.12), 0xe5101c, S.tail, M), s.add(box(0.118, 0.095, 0.05, 0.7, 0.695, tz + 0.004, 0.02, 0, 0.12), 0xff7a10, S.amber, M);
  seam(R, [[-0.56, 0.44], [-0.56, 0.86], [0.56, 0.86], [0.56, 0.44], [-0.56, 0.44]], {});
  s.add(box(0.44, 0.15, 0.03, 0, 0.6, 1.3, 0.008), BLACK, S.kit), s.add(box(0.2, 0.03, 0.05, 0, 0.72, 1.3, 0.012), CHROME, S.chrome);
  for (const x of [-0.075, 0.075]) s.add(at(lathe([[0.036, -0.2], [0.048, -0.2], [0.05, 0.05], [0.044, 0.056], [0.04, 0.04], [0.038, -0.08], [0.001, -0.08]], 18, "z"), x, 0.155, 1.35), CHROME, S.chrome);
  // ---- inside
  for (const x of [-0.32, 0.32]) {
    s.add(box(0.42, 0.12, 0.4, x, 0.74, 0.04, 0.035, -0.08), HIDE, S.hide), s.add(box(0.42, 0.56, 0.11, x, 1.03, 0.25, 0.04, 0.18), HIDE, S.hide), s.add(box(0.24, 0.13, 0.08, x, 1.38, 0.32, 0.03, 0.18), HIDE, S.hide);
  }
  s.add(box(1.2, 0.3, 0.14, 0, 0.98, 0.84, 0.04, 0.16), HIDE, S.hide);
  s.add(box(1.34, 0.12, 0.2, 0, 0.92, -0.5, 0.03), BLACK, S.kit), s.add(at(lathe([[0.001, 0.02], [0.07, 0.02], [0.08, 0], [0.08, -0.05]], 20, "z"), 0, 1.0, -0.41), CHROME, S.chrome);
  const rimW = new THREE.TorusGeometry(0.13, 0.013, 6, 24);
  rimW.deleteAttribute("uv");
  s.add(at(rimW, -0.32, 1.04, -0.3, -0.5), BLACK, S.satin), s.add(box(0.24, 0.022, 0.012, -0.32, 1.04, -0.3, 0.004, -0.5), STEEL, S.steel);
  s.add(box(0.2, 0.05, 0.02, 0, 1.78, -0.41, 0.01), BLACK, S.kit);
  return s;
}
function glass() {
  const s = new Sculpture(), c = 0xffffff, g = 0.022, in_ = 0.02;
  const sn = [SIDE[3] - SIDE[1], SIDE[0] - SIDE[2], 0], fn = [0, SCREEN[2] - SCREEN[0], SCREEN[1] - SCREEN[3]], rn = [0, REAR[2] - REAR[0], REAR[1] - REAR[3]];
  for (const k of ["door", "quarter"]) s.add(flat(swell(WIN[k], g), (z, y) => [sideX(y) - in_, y, z], sn), c, S.glass, M);
  s.add(flat(swell(WIN.screen, g), (x, y) => [x, y, screenZ(y) + in_], fn), c, S.glass), s.add(flat(swell(WIN.rear, g), (x, y) => [x, y, rearZ(y) - in_], rn), c, S.glass);
  return s.geometry();
}
const LAMPS = { head: [LAMP[0], LAMP[1], -1.36], tail: [0.7, 0.6, 1.34] };
export default {
  id: "mini",
  scale: 0.66,
  palette: { paint: 0xc01a14, accent: CREAM, rim: 0xeae2cf, cap: CREAM },
  age: 0, // (clean: no rust, scratches or dirt)
  bounds: { x: 1.04, y: [0, 2.08], z: [-1.46, 1.46], skip: [0.86, 0.98] },
  high() {
    const wheels = WHEELS.map((w) => ({ x: w.x, y: w.r, z: w.z, geometry: wheel(w) }));
    return { dense: dense().occlude(full).parts, exact: details().occlude(full).geometry(), glass: glass(), wheels, lamps: LAMPS, plate: { rear: [0, 0.6, 1.32] } };
  },
  // The in-game models: STARTER's method, bumpers and mirrors as parts of
  // their own. fine: for MID.
  low(fine) {
    const field = (x, y, z) => rmax(skin(x, y, z), -well(x, y, z), 0.004);
    const ends = fine ? [[0.875, 1.21], [0.8, 1.315], [0.6, 1.385], [0.3, 1.412], [0, 1.42]] : [[0.875, 1.21], [0.62, 1.38], [0, 1.42]];
    const bar = [...ends, ...ends.slice(0, -1).reverse().map(([x, z]) => [-x, z])], blade = [...bar, ...bar.slice().reverse().map(([x, z]) => [x, z - 0.075])];
    const N = fine ? 14 : 8, disc = Array.from({ length: N }, (_, i) => [Math.cos(((i + 0.5) / N) * 2 * Math.PI) * 0.082, Math.sin(((i + 0.5) / N) * 2 * Math.PI) * 0.082]);
    return {
      shell: meshField(field, { x1: 0.98, y0: 0.09, y1: 2.1, z0: -1.36, z1: 1.34, cell: [0.02, 0.02, 0.02] }),
      parts: [
        ...[1, -1].flatMap((e) => [{ mesh: at(plate(blade.map(([x, z]) => [x, z * e]), 0.09, "y", fine ? 0.02 : 0), 0, 0.305, 0), color: "chrome" }, { at: [0.36, 0.325, 1.4 * e], size: [0.062, 0.17, 0.07], color: "chrome" }]),
        { mesh: at(plate(disc, 0.055, "z", fine ? 0.014 : 0), 0.955, 1.045, -0.57), both: true, color: "chrome" }, { at: [0.88, 0.97, -0.57], size: [0.1, 0.03, 0.03], color: "chrome" },
      ],
      hidden: (x, y, z) => well(Math.abs(x), y, z) < 0.012 && Math.abs(x) < 0.86,
      wheel: { r: WHEELS[0].r, width: WHEELS[0].width, front: 0.72 },
      axles: WHEELS.map((w) => ({ x: w.x, y: w.r, z: w.z })),
      lamps: LAMPS,
    };
  },
};
