// STARTER redesign, one car: a deformed retro box coupe in the manner of a
// custom die-cast model. CHASE CITY's own design, no real car or brand.
// A low, short body made of flat planes with crisp, evenly rounded edges;
// a tall greenhouse with real openings, thick pillars and an interior;
// small wheels in angular arches chamfered out of the body side.
// Metres, front is -z, wheels on y = 0. Visual only: the collision shapes,
// handling and every gameplay number are untouched.
import * as THREE from "three";
import { Sculpture, meshField, rmax, rmin, sdBox, mix, outline, projector, strip, cut, softBox, plate, lathe, tube, at } from "../sculpt.js";

const BLACK = 0x17161a, KIT = 0x222126, WELL = 0x0a0a0c, TYRE = 0x18171a, CHROME = 0xd2d0c8, STEEL = 0x9a9ea6, HIDE = 0x6e2f1c;
// [roughness, metalness, clear coat, glow]
const S = {
  paint: [0.5, 0, 0.6, 0], satin: [0.46, 0, 0.3, 0], kit: [0.6, 0, 0.1, 0], well: [1, 0, 0, 0], rubber: [0.86, 0, 0, 0], hide: [0.65, 0, 0.1, 0],
  chrome: [0.24, 1, 0, 0], rim: [0.3, 0.45, 0.6, 0], steel: [0.32, 0.9, 0.2, 0], lens: [0.08, 0.1, 1, 0.3], amber: [0.2, 0, 1, 0.25], tail: [0.2, 0, 1, 0.3], glass: [0.04, 0, 1, 0],
};
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

// ------------------------------------------------------------------ planes
const plane = (n, p) => {
  const l = Math.hypot(...n), [a, b, c] = n.map((v) => v / l), d = a * p[0] + b * p[1] + c * p[2];
  return (x, y, z) => a * x + b * y + c * z - d;
};
// Through a line of the side profile (z, y), walked nose up, over the car
// and down the tail; of a cross section (x, y), walked upward; of the plan
// (z, x), walked front to back. The outside is on the left.
const prof = (z0, y0, z1, y1) => plane([0, z1 - z0, y0 - y1], [0, y0, z0]);
const sect = (x0, y0, x1, y1) => plane([y1 - y0, x0 - x1, 0], [x0, y0, 0]);
const plan = (z0, x0, z1, x1) => plane([z1 - z0, 0, x0 - x1], [x0, 0, z0]);
const solid = (k, ...planes) => (x, y, z) => {
  let d = planes[0](x, y, z);
  for (let i = 1; i < planes.length; i++) d = rmax(d, planes[i](x, y, z), k);
  return d;
};
// Convex 2D polygon (any winding), as a distance.
function poly2(pts, k = 0.03) {
  let area = 0;
  pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; area += p[0] * q[1] - q[0] * p[1]; });
  const s = Math.sign(area), e = pts.map((p, i) => {
    const q = pts[(i + 1) % pts.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const a = (s * (q[1] - p[1])) / l, b = (-s * (q[0] - p[0])) / l;
    return [a, b, a * p[0] + b * p[1]];
  });
  return (u, v) => {
    let d = -9;
    for (const [a, b, c] of e) d = rmax(d, a * u + b * v - c, k);
    return d;
  };
}

// -------------------------------------------------------------------- body
// How far nose and tail are pushed in (they were drawn at full length).
const NOSE = 0.15, TAIL = -0.13;
const WHEELS = [{ z: -0.9, r: 0.295, width: 0.2, x: 0.765 }, { z: 0.86, r: 0.295, width: 0.22, x: 0.765 }];
const arch = (w, g = 0) => [[-0.36 - g, -0.3], [-0.345 - g, 0.12 + g * 0.4], [-0.2 - g * 0.4, 0.335 + g], [0.2 + g * 0.4, 0.335 + g], [0.345 + g, 0.12 + g * 0.4], [0.36 + g, -0.3]].map(([a, b]) => [w.z + a, w.r + b]);
// Openings of the greenhouse: side windows (z, y), screens (x, y).
const WIN = {
  door: [[-0.77, 0.94], [-0.475, 2.035], [0.205, 2.035], [0.23, 0.94]],
  quarter: [[0.32, 0.94], [0.295, 2.035], [0.64, 2.035], [0.79, 1.12], [0.7, 0.94]],
  screen: [[-0.665, 0.955], [-0.53, 2.05], [0.53, 2.05], [0.665, 0.955]],
  rear: [[-0.605, 0.98], [-0.49, 2.05], [0.49, 2.05], [0.605, 0.98]],
};
const SIDE = [0.805, 0.86, 0.64, 2.09], SCREEN = [-0.98, 0.86, -0.6, 2.115], REAR = [0.9, 2.13, 1.12, 0.9];
const sideX = (y) => mix(SIDE[0], SIDE[2], (y - SIDE[1]) / (SIDE[3] - SIDE[1]));
const screenZ = (y) => mix(SCREEN[0], SCREEN[2], (y - SCREEN[1]) / (SCREEN[3] - SCREEN[1]));
const rearZ = (y) => mix(REAR[0], REAR[2], (REAR[1] - y) / (REAR[1] - REAR[3]));
const hoodY = (z) => 0.775 + 0.11 * (z + 1.6 - NOSE);

const front = (f) => (x, y, z) => f(x, y, z - NOSE), back = (f) => (x, y, z) => f(x, y, z - TAIL);
const lower = solid(0.007,
  ...[prof(-1.5, 0.18, -1.595, 0.42), prof(-1.595, 0.42, -1.665, 0.735), prof(-1.665, 0.735, -1.61, 0.774), prof(-1.6, 0.775, -0.6, 0.885),
    // The bonnet's outer facets, the nose's corners.
    plane([0.2, 1, -0.11], [0.5, 0.775, -1.6]), plan(-1.66, 0.785, -1.05, 0.9), plan(-1.625, 0.68, -1.5, 0.825)].map(front),
  ...[prof(0, 0.9, 1.62, 0.93), prof(1.608, 0.842, 1.555, 0.46),
    // The boot lid falls away like the bonnet, then folds over the lamps.
    prof(1.24, 0.922, 1.562, 0.87), prof(1.562, 0.87, 1.608, 0.842), plane([0.16, 1, 0.16], [0.62, 0.87, 1.562]), prof(1.555, 0.46, 1.42, 0.2),
    plan(0.95, 0.905, 1.6, 0.83), plan(1.47, 0.845, 1.6, 0.7)].map(back),
  plane([0, -1, 0], [0, 0.19, 0]),
  sect(0.755, 0.19, 0.81, 0.385), sect(0.81, 0.385, 0.888, 0.675),
  // The shoulder: its crease climbs toward the tail.
  plane([0.24, 0.092, -0.0035], [0.888, 0.675, 0]));
const cabin = solid(0.01,
  prof(...SCREEN), prof(-0.6, 2.115, -0.51, 2.165), prof(-0.51, 2.165, 0.36, 2.19), prof(0.36, 2.19, 0.9, 2.13), prof(...REAR),
  sect(...SIDE), sect(0.64, 2.09, 0.555, 2.175),
  plane([0.72, 0.207, 0.62], [0.707, 1.2, 0.988]), plane([0.7, 0.28, -0.62], [0.734, 1.2, -0.835]),
  plane([0, -1, 0], [0, 0.7, 0]));
const arches = WHEELS.map((w) => ({ hole: poly2(arch(w), 0.05), lip: poly2(arch(w, 0.05), 0.06) }));
// Arch lips: flat faced, chamfered back into the side.
const flares = (x, y, z) => {
  let d = 9;
  for (const a of arches) {
    const p = a.lip(z, y);
    d = Math.min(d, rmax(rmax((p + (x - 0.878)) * 0.7071, x - 0.915, 0.008), rmax(p, 0.5 - x, 0.01), 0.01));
  }
  return rmax(d, 0.2 - y, 0.01);
};
const skin = (x, y, z) => rmin(rmin(lower(x, y, z), flares(x, y, z), 0.008), cabin(x, y, z), 0.012);
const well = (x, y, z) => Math.min(...arches.map((a) => rmax(a.hole(z, y), 0.56 - x, 0.02)));
const WINF = Object.fromEntries(Object.entries(WIN).map(([k, v]) => [k, poly2(v, 0.035)]));
const holes = (x, y, z) => {
  let d = Math.max(Math.min(WINF.door(z, y), WINF.quarter(z, y)), 0.4 - x);
  d = Math.min(d, Math.max(WINF.screen(x, y), z), Math.max(WINF.rear(x, y), 0.7 - z));
  // The cabin's inside.
  const room = Math.max(cabin(x, y, z) + 0.05, 0.86 - y);
  return Math.min(d, room, sdBox(x, y, z, 0, 0.8, 0.09, 0.7, 0.15, 0.89, 0.03));
};
const CARVE = [
  [0, 0.6, -1.66 + NOSE, 0.7, 0.098, 0.13, 0.012], // face
  [0, 0.29, -1.56 + NOSE, 0.36, 0.055, 0.12, 0.012], // duct
  [0.55, 0.3, -1.54 + NOSE, 0.1, 0.042, 0.07, 0.012],
  [0, 0.735, 1.64 + TAIL, 0.7, 0.092, 0.11, 0.012], // tail panel
  [0, 0.3, 1.6 + TAIL, 0.42, 0.075, 0.16, 0.012],
];
const full = (x, y, z) => {
  let d = rmax(skin(x, y, z), -well(x, y, z), 0.01);
  d = rmax(d, -holes(x, y, z), 0.008);
  for (const b of CARVE) d = Math.max(d, -sdBox(x, y, z, ...b));
  return d;
};
const lips = (y, z) => Math.min(...arches.map((a) => a.lip(z, y)));
const inSill = (x, y, z) => Math.max(Math.abs(z + 0.015) - 0.7, y - 0.385, -lips(y, z));

// Sill skirt between the arches; bumpers: blades folded round the corners.
const sill = (x, y, z) => rmax(lower(x, y, z) - 0.014 - (y < 0.285 ? 0.018 : 0), inSill(x, y, z) - 0.002, 0.008);
const blade = (g, y0, h, end, k) => (x, y, z) => rmax(rmax(rmax(lower(x, y0, z) - g, Math.abs(y - y0) - h, k), end(z), k), -lips(y, z) + 0.012, 0.006);
const bumperF = blade(0.062, 0.435, 0.052, (z) => z + 1.2, 0.014), bumperR = blade(0.058, 0.545, 0.056, (z) => 1.16 - z, 0.014);

// ----------------------------------------------------------------- helpers
const D = projector(skin, [2.4, 0, 0], [0, 0, 1], [0, 1, 0], [-1, 0, 0]);
const F = projector(skin, [0, 0, -3], [1, 0, 0], [0, 1, 0], [0, 0, 1]);
const R = projector(skin, [0, 0, 3], [1, 0, 0], [0, 1, 0], [0, 0, -1]);
const A = projector(skin, [0, 3, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0]);
// Straight runs through the given points, sampled finely.
function run(pts, step = 0.12) {
  const out = [];
  pts.slice(1).forEach((q, i) => {
    const p = pts[i], n = Math.max(1, Math.round(Math.hypot(q[0] - p[0], q[1] - p[1]) / step));
    for (let k = 0; k < n; k++) out.push([mix(p[0], q[0], k / n), mix(p[1], q[1], k / n)]);
  });
  return [...out, pts.at(-1)];
}
const swell = (pts, d) => { // convex polygon moved outward
  const c = pts.reduce((a, p) => [a[0] + p[0] / pts.length, a[1] + p[1] / pts.length], [0, 0]);
  return pts.map((p, i) => {
    const a = pts[(i + pts.length - 1) % pts.length], b = pts[(i + 1) % pts.length];
    const nrm = (u, v) => { const l = Math.hypot(v[0] - u[0], v[1] - u[1]); let n = [(v[1] - u[1]) / l, (u[0] - v[0]) / l]; if (n[0] * (u[0] - c[0]) + n[1] * (u[1] - c[1]) < 0) n = [-n[0], -n[1]]; return n; };
    const m = nrm(a, p), n = nrm(p, b), k = d / (1 + m[0] * n[0] + m[1] * n[1]);
    return [p[0] + (m[0] + n[0]) * k, p[1] + (m[1] + n[1]) * k];
  });
}
const swellRound = (pts, d) => outline(swell(pts, d), 0.045, 3);
// Flat polygon through a mapping (glass, panels).
function flat(pts, map, normal) {
  const g = new THREE.ShapeGeometry(new THREE.Shape(pts.map((p) => new THREE.Vector2(...p)))), p = g.attributes.position, n = g.attributes.normal, q = V3(...normal).normalize();
  for (let i = 0; i < p.count; i++) p.setXYZ(i, ...map(p.getX(i), p.getY(i))), n.setXYZ(i, q.x, q.y, q.z);
  g.deleteAttribute("uv");
  const [a, b, c] = [0, 1, 2].map((i) => V3().fromBufferAttribute(p, g.index.getX(i)));
  if (b.sub(a).cross(c.sub(a)).dot(q) < 0) for (let i = 0, x = g.index.array; i < x.length; i += 3) [x[i], x[i + 1]] = [x[i + 1], x[i]];
  return g;
}
const box = (w, h, d, x, y, z, r = 0.008, rx = 0, ry = 0, rz = 0) => at(softBox(w, h, d, r), x, y, z, rx, ry, rz);
const M = { mirror: true };

function wheel(w) {
  const s = new Sculpture(), { r, width } = w, h = width / 2;
  s.add(lathe([[0.64, -0.9], [0.9, -1], [0.975, -0.9], [1, -0.78], [1, -0.36], [0.968, -0.34], [0.968, -0.26], [1, -0.24], [1, 0.24], [0.968, 0.26], [0.968, 0.34], [1, 0.36], [1, 0.78], [0.975, 0.9], [0.9, 1], [0.8, 1], [0.76, 0.96], [0.72, 0.9]].map(([a, b]) => [a * r, b * h]), 36), TYRE, S.rubber);
  // Polished stepped lip, dark barrel, brake disc.
  s.add(lathe([[0.72, 0.86], [0.735, 1.02], [0.7, 1.03], [0.69, 0.92], [0.64, 0.9], [0.63, 0.55], [0.6, 0.5]].map(([a, b]) => [a * r, b * h]), 36), CHROME, S.chrome);
  s.add(lathe([[0.62, 0.55], [0.6, -0.1], [0.001, -0.1]].map(([a, b]) => [a * r, b * h]), 24), BLACK, S.kit);
  s.add(lathe([[0.48, -0.08], [0.48, 0.08], [0.2, 0.08]].map(([a, b]) => [a * r, b * h]), 24), STEEL, S.steel);
  // Eight flat blades with folded edges, and a drilled hub.
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2, g = plate([[-0.1, 0.2], [0.1, 0.2], [0.085, 0.5], [0.12, 0.665], [-0.12, 0.665], [-0.085, 0.5]].map(([z, y]) => [z * r, y * r]), 0.045, "x", 0.008);
    s.add(at(g, h * 0.6, 0, 0, a), "rim", S.rim);
  }
  s.add(lathe([[0.27, 0.3], [0.27, 0.68], [0.24, 0.74], [0.13, 0.74], [0.12, 0.95], [0.1, 1], [0.001, 1]].map(([a, b]) => [a * r, b * h]), 24), "rim", S.steel);
  for (let i = 0; i < 4; i++) {
    const a = ((i + 0.5) / 4) * Math.PI * 2;
    s.add(at(lathe([[0.034, 0.7], [0.034, 0.84], [0.001, 0.84]].map(([p, q]) => [p * r, q * h]), 6), 0, Math.cos(a) * 0.19 * r, Math.sin(a) * 0.19 * r), BLACK, S.kit);
  }
  return s.geometry();
}

// ---------------------------------------------------------------- the car
const CELL = [0.0125, 0.0125, 0.0125];
// Below 0 where the painted shell turns dark: openings and their edges,
// the cabin's inside, wheel wells, recesses.
const dark = (sx, y, z) => {
  const x = Math.abs(sx);
  let d = Math.min(holes(x, y, z) - 0.014, well(x, y, z) - 0.006, Math.max(cabin(x, y, z) + 0.03, 0.88 - y), sdBox(x, y, z, 0, 0.8, 0.09, 0.715, 0.165, 0.905, 0.01));
  CARVE.forEach((b, i) => { if (i !== 1 && i !== 2) d = Math.min(d, sdBox(x, y, z, ...b) - 0.011); });
  return d;
};
function shell(s, f, box, color, surf) {
  const g = meshField(f, { ...box, cell: CELL });
  if (color) return s.add(g, color, surf);
  // (Cut exactly along the colour's edge.)
  const [inside, outside] = cut(g, dark), half = new Sculpture().add(inside, WELL, S.well).add(outside, "paint", S.paint);
  s.parts.push(half.geometry());
}
function dense() {
  const s = new Sculpture();
  shell(s, (x, y, z) => Math.max(full(x, y, z), -inSill(x, y, z)), { x1: 0.92, y0: 0.17, y1: 2.24, z0: -1.56, z1: 1.53 }, null);
  // Sill skirt between the arches.
  shell(s, sill, { x1: 0.92, y0: 0.15, y1: 0.42, z0: -0.75, z1: 0.75 }, KIT, S.kit);
  shell(s, bumperF, { x1: 0.98, y0: 0.36, y1: 0.51, z0: -1.6, z1: -1.14 }, KIT, S.satin);
  shell(s, bumperR, { x1: 0.98, y0: 0.46, y1: 0.63, z0: 1.1, z1: 1.56 }, KIT, S.satin);
  return s;
}
function details() {
  const s = new Sculpture();
  // Weather strips round every opening, bright trim on the side glass.
  const ring = (proj, pts, opt) => {
    s.add(strip(proj, swellRound(pts, 0.008), 0.032, { closed: true, lift: 0.006, round: 0.003 }), BLACK, S.kit, opt);
  };
  ring(D, WIN.door, M), ring(D, WIN.quarter, M), ring(F, WIN.screen), ring(R, WIN.rear);
  const line = (proj, pts, w, color, surf, lift = 0.008, opt = M) => s.add(strip(proj, run(pts), w, { lift, round: lift * 0.4 }), color, surf, opt);
  line(D, [[-0.74, 0.905], [0.78, 0.905]], 0.018, CHROME, S.chrome); // belt moulding
  line(D, [[-0.53, 2.076], [0.72, 2.076]], 0.016, CHROME, S.chrome, 0.012); // drip rail
  // Shut lines.
  const seam = (proj, pts, opt = M) => s.add(strip(proj, run(pts, 0.03), 0.011, { lift: 0.0035 }), WELL, S.well, opt);
  seam(D, [[-0.455, 0.9], [-0.455, 0.66], [-0.455, 0.39]]);
  seam(D, [[0.25, 2.06], [0.275, 0.9], [0.275, 0.66], [0.265, 0.39]]);
  seam(A, [[0.62, -1.44], [0.62, -1.05]]);
  seam(A, [[0, -1.045], [0.62, -1.045]]);
  // Black edging of the arches.
  for (const w of WHEELS) {
    const line = swellRound(arch(w), 0.01), low = line.findIndex((p, i) => p[1] < 0.215 && line[(i + 1) % line.length][1] >= 0.215);
    const open = [...line.slice(low + 1), ...line.slice(0, low + 1)].filter((p) => p[1] >= 0.215);
    s.add(strip(D, open, 0.034, { lift: 0.007, round: 0.004 }), BLACK, S.kit, M);
  }
  seam(A, [[0.62, 1.165], [0.62, 1.42]]);
  seam(A, [[0, 1.165], [0.62, 1.165]]);
  // Side: rub strip with a bright insert, handle, filler cap, vents.
  line(D, [[-0.49, 0.535], [0.45, 0.535]], 0.05, KIT, S.kit, 0.016);
  line(D, [[-0.475, 0.535], [0.435, 0.535]], 0.012, CHROME, S.chrome, 0.026);
  const tilt = Math.atan2(SIDE[0] - SIDE[2], SIDE[3] - SIDE[1]), sh = Math.atan2(0.092, 0.24), up = (y) => 0.888 - ((y - 0.675) * 0.092) / 0.24;
  s.add(box(0.012, 0.055, 0.17, up(0.785), 0.785, 0.13, 0.004, 0, 0, sh), BLACK, S.kit, M);
  s.add(box(0.022, 0.024, 0.14, up(0.79) + 0.012, 0.79, 0.13, 0.006, 0, 0, sh), CHROME, S.chrome, M);
  for (let i = 0; i < 5; i++) { const y = 1.03 + i * 0.055, z = 0.915 - i * 0.011; s.add(box(0.02, 0.024, 0.085, sideX(y) - 0.002, y, z - 0.03, 0.005, 0, 0, tilt + 0.35), BLACK, S.satin, M); }
  s.add(at(lathe([[0.058, -0.01], [0.058, 0.012], [0.048, 0.018], [0.03, 0.018], [0.026, 0.026], [0.001, 0.026]], 20), up(0.8), 0.8, 1.08, 0, 0, sh), STEEL, S.steel);
  // Roof: four pressed ribs, front to back.
  for (const x of [0.13, 0.39]) {
    s.add(box(0.05, 0.022, 0.78, x, 2.178, -0.075, 0.009, -0.029), "paint", S.paint, M);
    s.add(box(0.05, 0.022, 0.46, x, 2.161, 0.63, 0.009, 0.111), "paint", S.paint, M);
  }
  // The quarter light's bar, over the door's front edge.
  s.add(at(softBox(0.022, 1.02, 0.03, 0.006), sideX(1.45) - 0.014, 1.45, -0.455, 0, 0, tilt), BLACK, S.kit, M);
  // Mirrors.
  s.add(at(plate([[-0.06, -0.05], [0.055, -0.062], [0.055, 0.062], [-0.035, 0.05]], 0.15, "x", 0.012), 0.93, 1.02, -0.66), "paint", S.paint, M);
  s.add(box(0.125, 0.092, 0.006, 0.93, 1.02, -0.603, 0.002), CHROME, S.chrome, M);
  s.add(box(0.13, 0.03, 0.05, 0.82, 0.975, -0.66, 0.008), BLACK, S.kit, M);

  const n0 = s.parts.length;
  // ---- face: four lamps in square cells, a barred grille between them
  const ft = -0.225, fz = (y) => -1.64 - (y - 0.6) * 0.222;
  s.add(box(1.38, 0.19, 0.03, 0, 0.6, -1.555, 0.004, ft), WELL, S.well);
  for (const y of [0.505, 0.695]) s.add(box(1.4, 0.016, 0.03, 0, y, fz(y) + 0.008, 0.005, ft), CHROME, S.chrome);
  s.add(box(0.016, 0.2, 0.03, 0.695, 0.6, -1.625, 0.005, ft), CHROME, S.chrome, M);
  for (const x of [0.597, 0.41]) {
    s.add(box(0.178, 0.172, 0.03, x, 0.6, -1.592, 0.006, ft), KIT, S.satin, M);
    const cup = at(lathe([[0.082, 0.052], [0.08, 0.062], [0.073, 0.06], [0.07, 0.03], [0.045, 0.01], [0.001, 0.008]].map(([a, b]) => [a, b]), 28, "z"), 0, 0, 0, Math.PI);
    s.add(at(cup, x, 0.6, -1.59, ft), CHROME, S.chrome, M);
    const lens = at(lathe([[0.071, 0.05], [0.05, 0.062], [0.025, 0.068], [0.001, 0.07]], 24, "z"), 0, 0, 0, Math.PI);
    s.add(at(lens, x, 0.6, -1.588, ft), x > 0.5 ? 0xf4f6ff : 0xffe9a8, S.lens, M);
    for (const k of [-1, 0, 1]) s.add(box(0.004, 0.11 - Math.abs(k) * 0.02, 0.008, x + k * 0.032, 0.6, -1.655, 0.0015, ft), 0xb9c0cc, S.lens, M);
  }
  s.add(box(0.014, 0.18, 0.05, 0.306, 0.6, -1.61, 0.004, ft), CHROME, S.chrome, M);
  for (let i = 0; i < 6; i++) { const y = 0.53 + i * 0.028; s.add(box(0.6, 0.009, 0.034, 0, y, fz(y) + 0.022, 0.003, ft), i % 2 ? KIT : STEEL, i % 2 ? S.satin : S.steel); }
  // Badge: our own cut hexagon.
  s.add(at(plate([[-0.05, 0], [-0.028, 0.036], [0.028, 0.036], [0.05, 0], [0.028, -0.036], [-0.028, -0.036]], 0.02, "z", 0.004), 0, 0.6, -1.65, ft), CHROME, S.chrome);
  s.add(at(plate([[-0.036, 0], [-0.02, 0.025], [0.02, 0.025], [0.036, 0], [0.02, -0.025], [-0.02, -0.025]], 0.02, "z", 0.003), 0, 0.6, -1.655, ft), "paint", S.paint);
  // Corner indicators on the nose's corner facets.
  const ca = Math.atan2(0.135, 0.125);
  s.add(box(0.1, 0.11, 0.024, 0.762, 0.6, -1.557, 0.006, 0, -Math.PI / 2 + ca, 0), KIT, S.satin, M);
  s.add(box(0.08, 0.088, 0.024, 0.768, 0.6, -1.563, 0.006, 0, -Math.PI / 2 + ca, 0), 0xff8a12, S.amber, M);
  // Bumper furniture, duct, fog lamps, splitter.
  s.add(box(1.36, 0.014, 0.02, 0, 0.45, -1.665, 0.004), CHROME, S.chrome);
  s.add(box(0.055, 0.15, 0.05, 0.29, 0.44, -1.665, 0.012), KIT, S.satin, M);
  s.add(box(0.74, 0.12, 0.02, 0, 0.29, -1.45, 0.004), WELL, S.well);
  for (let i = 0; i < 3; i++) s.add(box(0.72, 0.01, 0.02, 0, 0.26 + i * 0.03, -1.5, 0.003), STEEL, S.steel);
  for (let i = 0; i < 5; i++) s.add(box(0.01, 0.11, 0.02, -0.24 + i * 0.12, 0.29, -1.505, 0.003), KIT, S.satin);
  s.add(box(0.19, 0.075, 0.03, 0.55, 0.3, -1.5, 0.006), KIT, S.satin, M), s.add(box(0.165, 0.055, 0.03, 0.55, 0.3, -1.513, 0.01), 0xffd76a, S.lens, M);
  const sp = [[0, -1.61], [0.64, -1.61], [0.82, -1.45], [0.86, -1.32], [0, -1.32]];
  s.add(at(plate([...sp, ...sp.slice(1, 4).reverse().map(([x, z]) => [-x, z])].filter((_, i) => i !== 0 && i !== 4), 0.028, "y", 0.008), 0, 0.185, 0), BLACK, S.kit);
  for (const g of s.parts.slice(n0)) g.translate(0, 0, NOSE);
  // Bonnet: pins, wipers.
  s.add(at(lathe([[0.022, 0], [0.022, 0.008], [0.008, 0.01], [0.008, 0.024], [0.001, 0.024]], 12, "y"), 0.46, hoodY(-1.36), -1.36), CHROME, S.chrome, M);
  for (const x of [-0.06, 0.5]) {
    const p = (dx, y, up) => V3(x + dx, y, screenZ(y) - up);
    s.add(tube([p(0, 0.895, 0.02), p(-0.1, 0.93, 0.03), p(-0.24, 0.965, 0.026)], 0.0055, 5, 8), BLACK, S.kit);
    s.add(tube([p(-0.46, 0.955, 0.014), p(-0.05, 0.972, 0.014)], 0.006, 5, 4), BLACK, S.kit);
  }

  const n1 = s.parts.length;
  // ---- tail: square lamps in cells, twin pipes
  const rt = -0.138, bz = 1.585;
  s.add(box(1.3, 0.014, 0.02, 0, 0.56, 1.63, 0.004), CHROME, S.chrome);
  s.add(box(0.055, 0.15, 0.05, 0.34, 0.55, 1.635, 0.012), KIT, S.satin, M);
  s.add(box(1.38, 0.18, 0.03, 0, 0.735, 1.54, 0.004, rt), BLACK, S.satin);
  for (const y of [0.646, 0.824]) s.add(box(1.4, 0.014, 0.026, 0, y, bz + (y - 0.735) * 0.139, 0.004, rt), CHROME, S.chrome);
  s.add(box(0.014, 0.18, 0.026, 0.695, 0.735, bz, 0.004, rt), CHROME, S.chrome, M);
  [[0.61, 0xff7a10, S.amber], [0.468, 0xe5101c, S.tail], [0.326, 0xe5101c, S.tail]].forEach(([x, c, m], i) => {
    s.add(box(0.134, 0.15, 0.03, x, 0.735, 1.555, 0.006, rt), KIT, S.satin, M);
    s.add(box(0.118, i === 2 ? 0.075 : 0.134, 0.034, x, i === 2 ? 0.765 : 0.735, 1.565 + (i === 2 ? 0.004 : 0), 0.01, rt), c, m, M);
    if (i === 2) s.add(box(0.118, 0.05, 0.034, x, 0.694, 1.56, 0.008, rt), 0xf2f4f8, S.lens, M);
    for (const k of [-1, 0, 1]) if (i < 2) s.add(box(0.112, 0.006, 0.01, x, 0.735 + k * 0.034, 1.584 + k * 0.0045, 0.002, rt), c, m, M);
  });
  s.add(box(0.84, 0.13, 0.02, 0, 0.3, 1.45, 0.004), WELL, S.well);
  for (const x of [0.08, 0.24]) s.add(box(0.016, 0.13, 0.16, x, 0.27, 1.47, 0.005), KIT, S.kit, M);
  for (const x of [0.5, 0.6]) s.add(at(lathe([[0.03, -0.18], [0.043, -0.18], [0.045, 0.06], [0.04, 0.066], [0.035, 0.06], [0.034, -0.05], [0.001, -0.05]], 18, "z"), x, 0.215, 1.5), CHROME, S.chrome);

  for (const g of s.parts.slice(n1)) g.translate(0, 0, TAIL);

  // ---- inside
  for (const x of [-0.34, 0.34]) {
    s.add(box(0.42, 0.13, 0.44, x, 0.6, -0.13, 0.03, -0.08), HIDE, S.hide), s.add(box(0.42, 0.74, 0.12, x, 0.97, 0.135, 0.035, 0.2), HIDE, S.hide);
    for (const k of [-1, 1]) s.add(box(0.07, 0.42, 0.16, x + k * 0.19, 0.84, 0.08, 0.02, 0.2), BLACK, S.kit);
    s.add(box(0.24, 0.15, 0.08, x, 1.4, 0.225, 0.025, 0.2), HIDE, S.hide);
  }
  s.add(box(1.18, 0.14, 0.4, 0, 0.6, 0.5, 0.03, -0.06), HIDE, S.hide), s.add(box(1.18, 0.46, 0.12, 0, 0.88, 0.73, 0.035, 0.16), HIDE, S.hide);
  for (const x of [-0.2, 0.2]) s.add(box(0.012, 0.44, 0.125, x, 0.88, 0.727, 0.004, 0.16), BLACK, S.kit);
  s.add(box(1.36, 0.2, 0.22, 0, 0.83, -0.72, 0.03, 0.1), BLACK, S.kit), s.add(box(0.34, 0.07, 0.16, -0.34, 0.95, -0.67, 0.02), KIT, S.kit);
  const rimW = new THREE.TorusGeometry(0.125, 0.013, 6, 22);
  rimW.deleteAttribute("uv");
  s.add(at(rimW, -0.34, 0.95, -0.47, -0.45), BLACK, S.satin), s.add(box(0.23, 0.02, 0.012, -0.34, 0.95, -0.47, 0.004, -0.45), STEEL, S.steel), s.add(box(0.02, 0.12, 0.012, -0.34, 0.9, -0.448, 0.004, -0.45), STEEL, S.steel);
  s.add(box(1.2, 0.05, 0.4, 0, 0.9, 0.82, 0.02), BLACK, S.kit);
  s.add(box(0.2, 0.05, 0.02, 0, 2.0, -0.56, 0.008), BLACK, S.kit);
  return s;
}
// See-through glass, a little inside the openings.
function glass() {
  const s = new Sculpture(), c = 0xffffff, g = 0.018, in_ = 0.02;
  const sn = [SIDE[3] - SIDE[1], SIDE[0] - SIDE[2], 0], fn = [0, SCREEN[2] - SCREEN[0], SCREEN[1] - SCREEN[3]], rn = [0, REAR[2] - REAR[0], REAR[1] - REAR[3]];
  for (const k of ["door", "quarter"]) s.add(flat(swell(WIN[k], g), (z, y) => [sideX(y) - in_, y, z], sn), c, S.glass, M);
  s.add(flat(swell(WIN.screen, g), (x, y) => [x, y, screenZ(y) + in_], fn), c, S.glass);
  s.add(flat(swell(WIN.rear, g), (x, y) => [x, y, rearZ(y) - in_], rn), c, S.glass);
  return s.geometry();
}

// ------------------------------------------------------------------ public
const LAMPS = { head: [0.5, 0.6, -1.66 + NOSE], tail: [0.5, 0.735, 1.6 + TAIL] };
export default {
  id: "starter",
  // The box the car fits in, wheels included (m): frames the LOW model's texture.
  // (skip: what stands off the sides above this height, the mirrors, is not
  // drawn into it: [x, y].)
  bounds: { x: 1.02, y: [0, 2.24], z: [-1.62, 1.62], skip: [0.8, 0.935] },
  // HIGH: the raw parts; `dense` is to be thinned out, `exact` kept.
  high() {
    const wheels = WHEELS.map((w) => ({ x: w.x, y: w.r, z: w.z, geometry: wheel(w) }));
    return { dense: dense().occlude(full).parts, exact: details().occlude(full).geometry(), glass: glass(), wheels, lamps: LAMPS, plate: { rear: [0, 0.735, 1.572 + TAIL] } };
  },
  // LOW: one closed shell in the same planes (no openings, no inside: what
  // was there is in its texture), the few parts that stand off it, and
  // where the texture's views cannot see (drawn dark).
  low() {
    const field = (x, y, z) => Math.min(rmax(skin(x, y, z), -well(x, y, z), 0.004), sill(x, y, z), bumperF(x, y, z), bumperR(x, y, z));
    return {
      shell: meshField(field, { x1: 0.98, y0: 0.1, y1: 2.26, z0: -1.62, z1: 1.58, cell: [0.02, 0.02, 0.02] }),
      parts: [
        { at: [0.93, 1.02, -0.66], size: [0.15, 0.11, 0.11], color: "paint" },
        { at: [0.82, 0.975, -0.66], size: [0.1, 0.03, 0.05], color: "dark" },
      ],
      hidden: (x, y, z) => well(Math.abs(x), y, z) < 0.012 && Math.abs(x) < 0.86,
      wheel: { r: WHEELS[0].r, width: 0.21, front: 0.74 },
      axles: WHEELS.map((w) => ({ x: w.x, y: w.r, z: w.z })),
      lamps: LAMPS,
    };
  },
};
