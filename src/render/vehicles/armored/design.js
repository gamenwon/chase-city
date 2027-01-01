// ARMORED (approved): a boxy cab-over expedition van
// on two crawler tracks. The family's look: no bonnet to speak of, tall
// windows, every one of them behind a black wire guard. Two spare tyres and
// two big caged lamps ride on top. Matt black, with yellow as its second colour. CHASE CITY's own design, number and stripes:
// no real van, brand, sponsor or race.
// Metres, front is -z, tracks on y = 0. Visual only.
import * as THREE from "three";
import { Sculpture, meshField, rmax, rmin, sdBox, mix, projector, strip, cut, softBox, plate, lathe, tube, ball, at } from "../sculpt.js";
import { BLACK, KIT, WELL, TYRE, CHROME, STEEL, S as SHINY, V3, prof, sect, plan, plane, solid, poly2, run, swell, swellRound, flat, box, M } from "../planes.js";
import { loopOf, outlineOf } from "../track.js";

// Matt all over (asked for), yellow included: only glass and lamps shine.
const S = { ...SHINY, satin: [0.86, 0, 0, 0], kit: [0.92, 0, 0, 0], steel: [0.7, 0.35, 0, 0], chrome: [0.55, 0.6, 0, 0], rim: [0.7, 0.35, 0, 0] };
const PAINT = [0.84, 0, 0, 0], MATT = [0.94, 0, 0, 0], COAL = 0x2a2b2f, IRON = 0x2b2c31, TREAD = 0x2b2a2e, SEAT = 0x3b3c42, TRACKS = [0.55, 0.45, 0, 0], YEL = "accent";
const TRACK = { x: 0.85, width: 0.48 };
// The track runs round these (z, y, radius): sprocket, end rollers, idler.
const LOOP = [[-1.16, 0.56, 0.25], [-0.75, 0.29, 0.235], [0.75, 0.29, 0.235], [1.16, 0.56, 0.25]];
const ROLLERS = [{ z: -1.16, y: 0.56, r: 0.25, kind: "sprocket" }, ...[-0.75, -0.25, 0.25, 0.75].map((z) => ({ z, y: 0.29, r: 0.235 })), { z: 1.16, y: 0.56, r: 0.25, kind: "idler" }];

// ------------------------------------------------------------------ body
const WIN = {
  door: [[-1.345, 1.5], [-1.07, 2.35], [-0.5, 2.35], [-0.5, 1.5]],
  port: [[-0.32, 1.66], [-0.32, 2.33], [-0.07, 2.33], [-0.07, 1.66]],
  quarter: [[0.13, 1.5], [0.13, 2.35], [0.9, 2.35], [0.9, 1.5]],
  screen: [[0.045, 1.55], [0.045, 2.38], [0.82, 2.38], [0.91, 1.55]], // (each half)
  rear: [[0.07, 1.6], [0.07, 2.32], [0.75, 2.32], [0.8, 1.6]],
};
const SIDE = [1.08, 1.46, 0.98, 2.44], SCREEN = [-1.53, 1.48, -1.22, 2.44], REAR = [1.44, 2.44, 1.5, 1.46];
const sideX = (y) => mix(SIDE[0], SIDE[2], (y - SIDE[1]) / (SIDE[3] - SIDE[1]));
const screenZ = (y) => mix(SCREEN[0], SCREEN[2], (y - SCREEN[1]) / (SCREEN[3] - SCREEN[1]));
const rearZ = (y) => mix(REAR[0], REAR[2], (REAR[1] - y) / (REAR[1] - REAR[3]));
const van = solid(0.04,
  prof(-1.46, 0.9, -1.55, 1.0), prof(-1.55, 1.0, -1.57, 1.4), prof(-1.57, 1.4, -1.53, 1.48), prof(...SCREEN), prof(-1.22, 2.44, -1.08, 2.55), prof(-1.08, 2.55, 1.34, 2.56), prof(1.34, 2.56, 1.44, 2.44), prof(...REAR), prof(1.5, 1.46, 1.5, 1.0), prof(1.5, 1.0, 1.42, 0.9),
  plane([0, -1, 0], [0, 0.9, 0]), sect(1.02, 0.9, 1.08, 0.98), sect(1.08, 0.98, 1.08, 1.46), sect(...SIDE), sect(0.98, 2.44, 0.84, 2.56), plan(-1.57, 0.96, -1.44, 1.08), plan(1.42, 1.08, 1.5, 1.02));
const tub = solid(0.03,
  prof(-1.0, 0.17, -1.4, 0.56), prof(-1.4, 0.56, -1.4, 0.95), prof(1.4, 0.95, 1.4, 0.56), prof(1.4, 0.56, 1.0, 0.17),
  plane([0, -1, 0], [0, 0.17, 0]), plane([0, 1, 0], [0, 0.95, 0]), plane([1, 0, 0], [0.57, 0, 0]));
const skin = (x, y, z) => rmin(van(x, y, z), tub(x, y, z), 0.01);
const WINF = Object.fromEntries(Object.entries(WIN).map(([k, v]) => [k, poly2(v, k === "port" ? 0.12 : 0.05)]));
const room = (x, y, z) => Math.max(van(x, y, z) + 0.055, 1.4 - y);
const holes = (x, y, z) => {
  let d = Math.max(Math.min(WINF.door(z, y), WINF.port(z, y), WINF.quarter(z, y)), 0.6 - x);
  d = Math.min(d, Math.max(WINF.screen(x, y), z + 0.9), Math.max(WINF.rear(x, y), 1 - z));
  return Math.min(d, room(x, y, z));
};
const CARVE = [[0, 1.2, -1.58, 0.52, 0.15, 0.07, 0.04]]; // the grille
const full = (x, y, z) => { let d = rmax(skin(x, y, z), -holes(x, y, z), 0.01); for (const b of CARVE) d = rmax(d, -sdBox(x, y, z, ...b), 0.008); return d; };
const D = projector(van, [2.4, 0, 0], [0, 0, 1], [0, 1, 0], [-1, 0, 0]);
const F = projector(van, [0, 0, -3], [1, 0, 0], [0, 1, 0], [0, 0, 1]);
const R = projector(van, [0, 0, 3], [1, 0, 0], [0, 1, 0], [0, 0, -1]);
const A = projector(van, [0, 4, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0]);
const dark = (sx, y, z) => { const x = Math.abs(sx); let d = Math.min(holes(x, y, z) - 0.014, tub(x, y, z) - 0.004, Math.max(0.905 - y, -9)); for (const b of CARVE) d = Math.min(d, sdBox(x, y, z, ...b) - 0.005); return d; };
function dense() {
  const s = new Sculpture(), [inside, outside] = cut(meshField(full, { x1: 1.12, y0: 0.12, y1: 2.6, z0: -1.62, z1: 1.56, cell: [0.0135, 0.0135, 0.0135] }), dark);
  s.parts.push(new Sculpture().add(inside, WELL, S.well).add(outside, "paint", PAINT).geometry());
  return s;
}

// ---------------------------------------------------------------- tracks
const hex = (r) => [0, 1, 2, 3, 4, 5].map((i) => [Math.cos((i * Math.PI) / 3) * r, Math.sin((i * Math.PI) / 3) * r]);
const bolt = (r = 0.022, h = 0.014) => lathe([[r, 0], [r * 0.8, h], [0.001, h]], 6, "z");
const pipe = (pts, r, n = 16, seg = 8) => tube(pts.map((p) => V3(...p)), r, seg, n);
function roller({ r, kind }) {
  const s = new Sculpture(), h = TRACK.width / 2, on = (l) => l.map(([a, b]) => [a * r, b * h]);
  if (kind === "sprocket") {
    s.add(lathe(on([[0.001, 0.62], [0.3, 0.62], [0.34, 0.5], [0.72, 0.46], [0.86, 0.5], [0.86, -0.5], [0.5, -0.6], [0.001, -0.6]]), 24), IRON, S.steel);
    for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2; s.add(at(plate([[-0.055, 0.8], [0.055, 0.8], [0.025, 0.99], [-0.025, 0.99]].map(([z, y]) => [z * r * 1.6, y * r]), 0.05, "x", 0.006), h * 0.42, 0, 0, a), STEEL, S.steel); }
  } else {
    s.add(lathe(on([[0.66, 0.7], [0.72, 0.88], [0.97, 0.88], [1, 0.78], [1, -0.78], [0.97, -0.88], [0.5, -0.8]]), 28), 0x1d1c20, S.rubber);
    s.add(lathe(on([[0.73, 0.86], [0.66, 0.86], [0.6, 0.62], [0.42, 0.56], [0.36, 0.78], [0.27, 0.86], [0.001, 0.86]]), 26), COAL, PAINT);
    for (let i = 0; i < 6; i++) { const a = ((i + 0.5) / 6) * Math.PI * 2; s.add(at(at(bolt(0.022, 0.02), 0, 0, 0, 0, Math.PI / 2), h * 0.6, Math.cos(a) * r * 0.51, Math.sin(a) * r * 0.51), CHROME, S.chrome); }
  }
  s.add(at(plate(hex(0.17 * r), 0.03, "x", 0.004), h * (kind === "sprocket" ? 0.66 : 0.9), 0, 0), YEL, PAINT);
  return s.geometry();
}
// One link, flat, its outside up: a plate with one straight rubber bar.
function link(long) {
  const s = new Sculpture(), w = TRACK.width;
  s.add(box(w, 0.04, long * 0.86, 0, -0.02, 0, 0.01), 0x3a3a3e, TRACKS);
  s.add(box(w * 0.94, 0.04, long * 0.4, 0, 0.014, 0, 0.012), 0x232326, S.rubber);
  return s.geometry();
}

// ---------------------------------------------------------------- pieces
// The number 07 in plain bars, readable from either side.
const BARS = { 0: [[0, 0.5, 1, 0], [0, -0.5, 1, 0], [-0.5, 0, 0, 1], [0.5, 0, 0, 1]], 7: [[0, 0.5, 1, 0], [0.5, 0, 0, 1]] };
const number = (text, h, t, put) => [...text].forEach((c, i) => BARS[c].forEach(([a, b, w, l]) => put((i - (text.length - 1) / 2) * h * 0.95 + a * h * 0.58, b * h, w * h * 0.58 + t, l * h + t)));
function spare(r, h) {
  const s = new Sculpture(), n = 16, a = r - 0.03, step = (Math.PI * 2) / n;
  s.add(lathe([[0.5, -0.8], [0.7, -1], [0.88, -0.96], [0.97, -0.6], [0.98, 0], [0.97, 0.6], [0.88, 0.96], [0.7, 1], [0.56, 0.86], [0.52, 0.6]].map(([p, q]) => [p * a, q * h * 0.92]), 40), TYRE, S.rubber);
  for (let i = 0; i < n; i++) for (const e of [-1, 1]) { const t = (i + (e > 0 ? 0.5 : 0)) * step; s.add(at(softBox(h * 0.98, 0.05, step * r * 0.74, 0.012), e * h * 0.5, Math.cos(t) * (r - 0.025), Math.sin(t) * (r - 0.025), t), TREAD, S.rubber); }
  s.add(lathe([[0.54, 0.7], [0.5, 0.78], [0.45, 0.5], [0.3, 0.4], [0.24, 0.62], [0.001, 0.64]].map(([p, q]) => [p * a, q * h]), 30), "rim", S.rim);
  for (let i = 0; i < 5; i++) { const t = (i / 5) * Math.PI * 2; s.add(at(at(bolt(0.018, 0.016), 0, 0, 0, 0, Math.PI / 2), h * 0.44, Math.cos(t) * a * 0.37, Math.sin(t) * a * 0.37), CHROME, S.chrome); }
  return s.geometry().rotateZ(Math.PI / 2);
}
function lampRound(s, x, y, z, r, opt = M) {
  const turn = (g) => at(at(g, 0, 0, 0, Math.PI), x, y, z);
  s.add(turn(lathe([[0.001, -0.13], [r * 0.55, -0.12], [r * 0.95, -0.04], [r, 0.03], [r - 0.012, 0.04], [r - 0.022, 0.012], [0.001, 0.008]], 32, "z")), BLACK, S.satin, opt);
  s.add(turn(lathe([[r - 0.022, 0.014], [r * 0.5, 0.03], [0.001, 0.037]], 28, "z")), 0xfff0c8, S.lens, opt);
  for (const k of [-0.5, 0, 0.5]) { const l = Math.sqrt(1 - k * k) * r * 1.9; s.add(box(0.011, l, 0.011, x + k * r, y, z - 0.048, 0.003), BLACK, S.satin, opt), s.add(box(l, 0.011, 0.011, x, y + k * r, z - 0.048, 0.003), BLACK, S.satin, opt); }
}
function details() {
  const s = new Sculpture();
  const ring = (proj, pts, opt = M, r = 0) => s.add(strip(proj, r ? grown(pts, r) : swellRound(pts, 0.012), 0.045, { closed: true, lift: 0.008, round: 0.003 }), BLACK, S.kit, opt);
  const grown = (pts, r) => { const q = swell(pts, 0.012), out = []; q.forEach((p, i) => { const a = q[(i + 3) % 4], b = q[(i + 1) % 4], k = (u) => { const l = Math.hypot(u[0] - p[0], u[1] - p[1]); return [(u[0] - p[0]) / l, (u[1] - p[1]) / l]; }, u = k(a), v = k(b); for (let j = 0; j <= 5; j++) { const t = (j / 5) * (Math.PI / 2); out.push([p[0] + (u[0] * (1 - Math.sin(t)) + v[0] * (1 - Math.cos(t))) * r, p[1] + (u[1] * (1 - Math.sin(t)) + v[1] * (1 - Math.cos(t))) * r]); } }); return out; };
  ring(D, WIN.door), ring(D, WIN.port, M, 0.12), ring(D, WIN.quarter), ring(F, WIN.screen), ring(R, WIN.rear);
  // Black wire guards, a hand's breadth of mesh, proud of the glass.
  const guard = (proj, pts, nu, nv) => {
    const across = (k, c) => { const o = 1 - k, hit = []; pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; if ((p[k] - c) * (q[k] - c) < 0) hit.push(p[o] + ((q[o] - p[o]) * (c - p[k])) / (q[k] - p[k])); }); return [Math.min(...hit), Math.max(...hit)]; };
    for (const [k, n] of [[0, nu], [1, nv]]) {
      const v = pts.map((p) => p[k]), a = Math.min(...v), b = Math.max(...v);
      for (let i = 1; i < n; i++) { const c = a + ((b - a) * i) / n, [from, to] = across(k, c); s.add(strip(proj, k ? [[from, c], [to, c]] : [[c, from], [c, to]], 0.016, { lift: k ? 0.03 : 0.036, round: 0.004 }), IRON, S.satin, M); }
    }
    s.add(strip(proj, swellRound(pts, 0.004), 0.034, { closed: true, lift: 0.034, round: 0.006 }), IRON, S.satin, M);
  };
  guard(D, WIN.door, 8, 8), guard(D, WIN.port, 3, 7), guard(D, WIN.quarter, 8, 8), guard(F, WIN.screen, 8, 8), guard(R, WIN.rear, 7, 7);
  const line = (proj, pts, w, c, f, lift = 0.006, opt = M) => s.add(strip(proj, run(pts, 0.05), w, { lift, round: lift * 0.4 }), c, f, opt);
  const seam = (proj, pts, opt = M) => line(proj, pts, 0.012, WELL, S.well, 0.003, opt);
  // Flanks: a yellow band under the windows, thin lines, four bars on the
  // door and the number behind it.
  line(D, [[-1.42, 1.425], [1.46, 1.425]], 0.045, YEL, PAINT), line(D, [[-1.42, 1.0], [1.46, 1.0]], 0.026, YEL, PAINT);
  for (let i = 0; i < 4; i++) line(D, [[-1.3 + i * 0.02, 1.335 - i * 0.078], [-0.84 + i * 0.02, 1.335 - i * 0.078]], 0.046, YEL, PAINT, 0.007);
  for (const e of [1, -1]) number("07", 0.24, 0.062, (u, v, w, h) => s.add(box(0.012, h, w, e * 1.083, 1.21 + v, 0.5 - e * u, 0.003), YEL, PAINT));
  seam(D, [[-1.43, 1.38], [-1.43, 0.95], [-0.42, 0.95], [-0.42, 2.42]]), seam(D, [[0.03, 2.42], [0.03, 0.95]]), seam(D, [[0.99, 2.42], [0.99, 0.95]]);
  for (const y of [1.1, 1.36]) s.add(box(0.03, 0.07, 0.05, 1.085, y, -1.43, 0.008), IRON, S.satin, M);
  s.add(box(0.035, 0.035, 0.15, 1.095, 1.29, -0.54, 0.01), CHROME, S.chrome, M);
  // A locker with louvres behind the last window.
  for (let i = 0; i < 6; i++) s.add(at(softBox(0.03, 0.035, 0.28, 0.008), sideX(1.66 + i * 0.1) + 0.006, 1.66 + i * 0.1, 1.2, 0, 0, 0.5), IRON, S.satin, M);
  // Mirrors, tall and square, on two arms ahead of the doors.
  s.add(box(0.15, 0.34, 0.09, 1.27, 1.84, -1.46, 0.03), KIT, S.kit, M), s.add(box(0.12, 0.29, 0.01, 1.27, 1.84, -1.412, 0.004), CHROME, S.chrome, M);
  for (const y of [1.74, 1.94]) s.add(pipe([[1.0, y, -1.32], [1.24, y, -1.46]], 0.014, 1, 6), BLACK, S.satin, M);
  // Roof: ribs across it, a hatch.
  for (const z of [-0.95, -0.6, -0.25, 0.1, 0.45, 0.8, 1.15]) line(A, [[-0.8, z], [0.8, z]], 0.035, "paint", PAINT, 0.018, {});

  // ---- on the roof: two big lamps, two spares under yellow straps
  lampRound(s, 0.6, 2.77, -1.03, 0.17), s.add(box(0.07, 0.1, 0.1, 0.6, 2.58, -1.0, 0.014), BLACK, S.kit, M);
  for (const x of [-0.2, 0, 0.2]) s.add(box(0.1, 0.045, 0.07, x, 2.575, -1.06, 0.014), 0xff7a10, S.amber);
  for (const [x, z] of [[-0.3, -0.4], [0.3, 0.72]]) {
    s.parts.push(spare(0.43, 0.115).translate(x, 2.69, z));
    s.add(box(0.07, 0.012, 0.86, x, 2.812, z, 0.004), YEL, S.satin);
    for (const e of [-1, 1]) s.add(box(0.07, 0.24, 0.014, x, 2.69, z + e * 0.436, 0.004), YEL, S.satin);
  }
  s.add(at(lathe([[0.2, 0], [0.2, 0.04], [0.16, 0.06], [0.001, 0.06]], 24).rotateZ(Math.PI / 2), 0.42, 2.555, -0.42), COAL, MATT), s.add(box(0.13, 0.03, 0.035, 0.42, 2.625, -0.42, 0.01), IRON, S.steel);
  s.add(pipe([[-0.86, 2.5, 1.2], [-0.87, 2.9, 1.22], [-0.9, 3.25, 1.28]], 0.008, 8, 6), BLACK, S.kit), s.add(at(ball(0.026, 12, 8), -0.9, 3.27, 1.283), YEL, PAINT);

  // ---- face: slats in a frame, two round lamps, a bumper with a tow eye
  const fz = -1.53;
  s.add(box(1.03, 0.29, 0.02, 0, 1.2, fz + 0.015, 0.004), WELL, S.well);
  for (let i = 0; i < 6; i++) s.add(at(softBox(0.98, 0.024, 0.05, 0.007), 0, 1.09 + i * 0.044, fz - 0.015, -0.35), IRON, S.satin);
  s.add(strip(F, swellRound([[-0.52, 1.05], [0.52, 1.05], [0.52, 1.35], [-0.52, 1.35]], 0.01), 0.035, { closed: true, lift: 0.014, round: 0.006 }), IRON, S.steel);
  s.add(box(0.2, 0.075, 0.03, 0.3, 1.27, fz - 0.05, 0.008), YEL, PAINT); // (one yellow tab, off centre)
  const turn = (g, x, y, z) => at(at(g, 0, 0, 0, Math.PI), x, y, z);
  s.add(turn(lathe([[0.15, -0.02], [0.15, 0.03], [0.135, 0.045], [0.12, 0.04], [0.112, 0.01], [0.001, 0.006]], 34, "z"), 0.765, 1.2, -1.565), IRON, S.steel, M);
  s.add(turn(lathe([[0.115, 0.02], [0.07, 0.04], [0.001, 0.05]], 28, "z"), 0.765, 1.2, -1.565), 0xfff0c8, S.lens, M);
  s.add(box(0.19, 0.055, 0.03, 0.765, 1.015, -1.565, 0.012), 0xff7a10, S.amber, M);
  for (const x of [0.12]) s.add(strip(F, run([[x, 1.585], [x + 0.5, 1.68]], 0.06), 0.016, { lift: 0.03, round: 0.004 }), BLACK, S.kit, M);
  s.add(box(2.12, 0.24, 0.2, 0, 0.79, -1.67, 0.035), COAL, MATT);
  for (const x of [0.72, 0.85, 0.98]) s.add(at(plate([[-0.065, -0.095], [-0.005, -0.095], [0.065, 0.095], [0.005, 0.095]], 0.014, "z", 0.003), x - 0.03, 0.79, -1.772), YEL, PAINT, M);
  s.add(box(0.36, 0.17, 0.06, 0, 0.79, -1.78, 0.02), IRON, S.steel), s.add(at(new THREE.TorusGeometry(0.06, 0.02, 6, 16).rotateY(Math.PI / 2), 0, 0.77, -1.84), YEL, PAINT);
  for (const x of [0.13]) for (const y of [0.745, 0.835]) s.add(turn(bolt(0.018, 0.016), x, y, -1.81), CHROME, S.chrome, M);
  s.add(box(0.98, 0.26, 0.05, 0, 0.55, -1.42, 0.02, 0.35), IRON, S.satin); // (a sump plate)

  // ---- tail: two doors, upright lamps, a bumper, flaps behind the tracks
  seam(R, [[0, 2.42], [0, 0.97]], {}), seam(R, [[0.9, 0.97], [0.9, 2.4]]);
  for (const y of [1.1, 1.5, 2.2]) s.add(box(0.12, 0.05, 0.03, 0.9, y, rearZ(Math.max(y, 1.46)) + 0.008, 0.008), IRON, S.satin, M);
  s.add(box(0.035, 0.2, 0.035, 0.1, 1.3, 1.515, 0.01), CHROME, S.chrome);
  line(R, [[-0.98, 1.425], [0.98, 1.425]], 0.045, YEL, PAINT, 0.006, {});
  s.add(box(0.13, 0.3, 0.04, 0.955, 1.2, 1.505, 0.014), KIT, S.satin, M), s.add(box(0.1, 0.15, 0.04, 0.955, 1.15, 1.522, 0.014), 0xe5101c, S.tail, M), s.add(box(0.1, 0.08, 0.04, 0.955, 1.285, 1.522, 0.014), 0xff7a10, S.amber, M);
  s.add(box(2.1, 0.22, 0.16, 0, 0.79, 1.56, 0.03), COAL, MATT);
  s.add(box(0.5, 0.42, 0.03, TRACK.x, 0.52, 1.6, 0.01, -0.08), 0x1b1b1e, S.rubber, M), s.add(box(0.36, 0.035, 0.012, TRACK.x, 0.4, 1.628, 0.004, -0.08), YEL, PAINT, M);
  s.add(at(lathe([[0.05, -0.2], [0.062, -0.2], [0.064, 0.05], [0.055, 0.056], [0.05, 0.04], [0.048, -0.08], [0.001, -0.08]], 18, "z"), 0.42, 0.6, 1.5), CHROME, S.chrome);

  // ---- what the rollers hang on
  for (const w of ROLLERS) s.add(at(lathe([[0.001, 0.5], [0.05, 0.5], [0.05, 0.8], [0.001, 0.8]], 10), 0, w.y, w.z), KIT, S.steel, M);

  // ---- inside
  s.add(box(1.96, 0.05, 2.7, 0, 1.42, 0, 0.01), 0x1c1c20, S.kit);
  for (const x of [-0.46, 0.46]) s.add(box(0.46, 0.13, 0.44, x, 1.53, -0.78, 0.035, -0.08), SEAT, S.hide), s.add(box(0.46, 0.52, 0.11, x, 1.83, -0.54, 0.04, 0.14), SEAT, S.hide), s.add(box(0.26, 0.14, 0.08, x, 2.17, -0.48, 0.03, 0.14), SEAT, S.hide), s.add(box(0.07, 0.4, 0.012, x, 1.84, -0.602, 0.004, 0.14), YEL, S.satin);
  s.add(box(1.8, 0.14, 0.2, 0, 1.47, -1.32, 0.04), BLACK, S.kit);
  const rimW = new THREE.TorusGeometry(0.14, 0.015, 6, 24);
  rimW.deleteAttribute("uv");
  s.add(at(rimW, -0.46, 1.66, -1.12, -0.75), BLACK, S.satin), s.add(box(0.26, 0.022, 0.014, -0.46, 1.66, -1.12, 0.004, -0.75), STEEL, S.steel);
  s.add(box(0.34, 0.12, 1.3, 0.78, 1.55, 0.55, 0.03), SEAT, S.hide, M); // (benches)
  return s;
}
function glass() {
  const s = new Sculpture(), g = 0.02, in_ = 0.025, c = 0xffffff;
  const sn = [SIDE[3] - SIDE[1], SIDE[0] - SIDE[2], 0], fn = [0, SCREEN[2] - SCREEN[0], SCREEN[1] - SCREEN[3]], rn = [0, REAR[2] - REAR[0], REAR[1] - REAR[3]];
  for (const k of ["door", "port", "quarter"]) s.add(flat(k === "port" ? WIN.port : swell(WIN[k], g), (z, y) => [sideX(y) - in_, y, z], sn), c, S.glass, M);
  s.add(flat(swell(WIN.screen, g), (x, y) => [x, y, screenZ(y) + in_], fn), c, S.glass, M), s.add(flat(swell(WIN.rear, g), (x, y) => [x, y, rearZ(y) - in_], rn), c, S.glass, M);
  return s.geometry();
}
const LAMPS = { head: [0.765, 1.2, -1.62], tail: [0.955, 1.15, 1.55] };
export default {
  id: "armored",
  palette: { paint: 0x1c1d20, accent: 0xffb400, rim: 0x8b8e95, cap: 0x1c1d20 },
  age: 0, // (bought with coins: clean)
  budget: { panels: [9000, 0.002], parts: [16000, 0.003], wheel: [620, 0.002], link: [90, 0.002] },
  tracked: true,
  bounds: {
    x: 1.14, y: [0, 2.96], z: [-1.8, 1.68], wheel: 0, skip: [1.13, 1.6],
    apart: [{ x: 1, y: [2.98, 3.5], z: [1, 1.5] }], // (the aerial)
    swatches: { paint: [28, 29, 32, 0], coal: [42, 43, 47, 0], tread: [58, 58, 62, 0] },
  },
  high() {
    const wheels = ROLLERS.map((w) => ({ x: TRACK.x, y: w.y, z: w.z, r: w.r, geometry: roller(w) })), loop = loopOf(LOOP, 0.03, 0.17);
    return { dense: dense().occlude(full).parts, exact: details().occlude(full).geometry(), glass: glass(), wheels, lamps: LAMPS, plate: { rear: [0, 0.79, 1.647] }, track: { x: TRACK.x, links: loop, geometry: link(loop.long) } };
  },
  low(fine) {
    const disc = (r, d, n, x, y, z) => at(at(lathe([[0.001, -d], [r, 0], [r * 0.98, d * 0.4], [0.001, d * 0.4]], n, "z"), 0, 0, 0, Math.PI), x, y, z);
    // The track's side, closed, with the rollers drawn on it.
    const side = flat(outlineOf(LOOP), (z, y) => [TRACK.x + TRACK.width / 2 - (fine ? 0.02 : 0.012), y, z], [1, 0, 0]);
    const round = (l) => lathe(l, fine ? 24 : 9).rotateZ(Math.PI / 2), tyre = (x, z) => [{ mesh: round([[0.43, -0.11], [0.43, 0.085]]).translate(x, 2.69, z), color: "tyre" }, { mesh: round([[0.43, 0.085], [0.4, 0.115], [0.3, 0.115], [0.24, 0.085], [0.001, 0.09]]).translate(x, 2.69, z) }];
    return {
      body: {
        shell: meshField(van, { x1: 1.12, y0: 0.86, y1: 2.6, z0: -1.62, z1: 1.56, cell: [0.02, 0.02, 0.02] }), triangles: fine ? 4200 : 1060,
        parts: [
          { at: [0, 0.54, 0], size: [1.14, 0.74, 2.5], color: "dark" },
          { at: [0, 0.79, -1.67], size: [2.12, 0.24, 0.2] }, { at: [0, 0.79, 1.56], size: [2.1, 0.22, 0.16] }, { at: [0.85, 0.52, 1.6], size: [0.5, 0.42, 0.03] },
          { at: [1.27, 1.84, -1.46], size: [0.15, 0.34, 0.1], color: "coal" }, { at: [1.14, 1.84, -1.42], size: [0.2, 0.04, 0.03], color: "dark" },
          { mesh: side, both: true }, { mesh: disc(0.17, 0.12, fine ? 22 : 8, 0.6, 2.77, -1.04), both: true }, ...tyre(-0.3, -0.4), ...tyre(0.3, 0.72),
          ...(fine ? ROLLERS.map((w) => ({ mesh: lathe([[w.r, 0.18], [w.r * 0.97, 0.21], [w.r * 0.72, 0.21], [w.r * 0.66, 0.14], [w.r * 0.4, 0.14], [w.r * 0.3, 0.2], [0.001, 0.2]], 18).translate(TRACK.x + 0.025, w.y, w.z), both: true })) : []),
          ...(fine ? [{ at: [0, 0.77, -1.83], size: [0.05, 0.14, 0.12], color: "coal" }, { mesh: tube([V3(-0.86, 2.5, 1.2), V3(-0.87, 2.9, 1.22), V3(-0.9, 3.25, 1.28)], 0.012, 4, 3), color: "dark" }] : []),
        ],
      },
      track: { x: TRACK.x, width: TRACK.width, loop: LOOP, thick: 0.03, pitch: fine ? 0.17 : 0.25 },
      axles: ROLLERS.map((w) => ({ x: TRACK.x, y: w.y, z: w.z, r: w.r })), lamps: LAMPS,
    };
  },
};
