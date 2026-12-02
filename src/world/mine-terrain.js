// DESERT MINE (MAP 03): the terrain blueprint (the user's reference image),
// reconstructed with hand-placed geometry. Fixed: the same island, roads
// and slopes every run (the run's seed does not change the terrain).
//
//   island  an irregular rounded mesa, walled all round by big blocky
//           sandstone formations (the rim: no car climbs it, none can
//           leave the island except through a gate cut)
//   upper   (UP, about 32 m) the north half: an outer road along the rim
//           (north) and an inner road along the cliff top, joined at both
//           ends: the plateau between them is the space for the town
//   lower   (LOW, about 14 m) the south half: the front road along the rim
//   (3)     the west slope, down along the island's west rim
//   (1)     the east slope, down along the east rim
//   (2)     the centre slope, an S down a broad stepped band of rock in the
//           middle, then a short road on to the front road
//   M1 M2   rocky chutes up the cliff, slanting up to the north-east,
//           dark: only the monster truck's `climb` takes them
//   T1 T2   reserved adit openings: T1 in a rock knoll up top (north-east),
//           T2 at the cliff foot just east of M1
// One dirt road colour, light sand, red sandstone cliffs and rim.
import { mulberry32 } from "./citygen.js";

export const LEVEL = Object.freeze({ low: 14, up: 32 });
export const G = 150;
export const GN = 2 * G;

export function noise2(R) {
  const P = new Float32Array(1024);
  for (let i = 0; i < 1024; i++) P[i] = R();
  const h = (x, z) => P[(((x * 73856093) ^ (z * 19349663)) >>> 0) & 1023];
  const s = (t) => t * t * (3 - 2 * t);
  const n = (x, z) => {
    const xi = Math.floor(x), zi = Math.floor(z), u = s(x - xi), v = s(z - zi);
    return (h(xi, zi) * (1 - u) + h(xi + 1, zi) * u) * (1 - v) + (h(xi, zi + 1) * (1 - u) + h(xi + 1, zi + 1) * u) * v;
  };
  return (x, z, oct = 3) => {
    let a = 0, f = 1, w = 0.5, t = 0;
    for (let k = 0; k < oct; k++) (a += n(x * f + k * 17.3, z * f - k * 9.1) * w), (t += w), (f *= 2.03), (w *= 0.5);
    return a / t;
  };
}

// The island's inner edge (where the rim formations start), clockwise from
// the north-west.
const OUTLINE = [
  [-78, -94], [-40, -99], [0, -96], [40, -100], [76, -94], [97, -72], [100, -36], [98, 8], [101, 48], [92, 86], [62, 99],
  [22, 96], [-20, 100], [-60, 97], [-92, 84], [-100, 46], [-97, 6], [-100, -38], [-96, -74],
].map(([x, z]) => ({ x, z }));
// The cliff line between the levels (lower to the south). In the middle
// it bends south round the broad stepped band the centre slope winds
// down.
export const CLIFF = [
  [-130, -3], [-80, -5], [-62, -9], [-44, -5], [-28, -1], [-18, 21], [0, 27], [18, 21], [28, -1], [44, -5], [62, -9], [80, -5], [130, -3],
].map(([x, z]) => ({ x, z }));
// Junctions (u upper, l lower) and gates.
const NODES = {
  U3: [-74, -56, "u"], NW: [-50, -84, "u"], N: [0, -86, "u"], NE: [50, -84, "u"], U1: [74, -56, "u"],
  IW: [-60, -28, "u"], I2: [0, -34, "u"], IE: [60, -28, "u"],
  L3: [-66, 64, "l"], SW: [-44, 86, "l"], S: [0, 88, "l"], SE: [44, 86, "l"], L1: [66, 64, "l"], L2: [0, 58, "l"],
  GN: [0, -108, "u"], GW: [-108, -64, "u"], GE: [108, -64, "u"],
};
// Roads: [a, b, width, via points] (curves through them, smoothed).
const ROADS = [
  ["U3", "NW", 11, [[-66, -74]]], ["NW", "N", 11, [[-26, -88]]], ["N", "NE", 11, [[26, -88]]], ["NE", "U1", 11, [[66, -74]]],
  ["U3", "IW", 10, [[-70, -40]]], ["IW", "I2", 10, [[-40, -20], [-18, -28]]], ["I2", "IE", 10, [[18, -28], [40, -20]]], ["IE", "U1", 10, [[70, -40]]],
  ["L3", "SW", 11, [[-58, 78]]], ["SW", "S", 11, [[-22, 90]]], ["S", "SE", 11, [[22, 90]]], ["SE", "L1", 11, [[58, 78]]],
  ["L2", "S", 10, [[5, 72]]],
  ["N", "GN", 11, []], ["U3", "GW", 11, [[-92, -62]]], ["U1", "GE", 11, [[92, -62]]],
];
// The slopes, foot (lower) to top (upper).
const SLOPES = [
  { name: "west", label: "3", from: "L3", to: "U3", via: [[-80, 46], [-88, 20], [-90, -6], [-87, -32]] },
  { name: "centre", label: "2", from: "L2", to: "I2", via: [[10, 46], [-9, 28], [9, 8], [-7, -12]] },
  { name: "east", label: "1", from: "L1", to: "U1", via: [[80, 46], [88, 20], [90, -6], [87, -32]] },
];
// MONSTER chutes: foot (lower) and top (upper) points, slanting NE.
const CHUTES = [
  { label: "M1", a: [-52, 18], b: [-38, -24] },
  { label: "M2", a: [36, 18], b: [50, -24] },
];
const GATES = [["GN", 0, -1, "NORTH GATE", "north"], ["GW", -1, 0, "WEST GATE", "west"], ["GE", 1, 0, "EAST GATE", "east"]];
// Sandstone formations on the levels (big blocky rocks), T1's knoll first.
const OUTCROPS = [
  { x: 80, z: -80, r: 6, h: 7, knoll: true },
  { x: 30, z: 66, r: 4.5, h: 6 }, { x: 39, z: 72, r: 4.5, h: 5 }, { x: -24, z: 70, r: 4.5, h: 5 }, { x: -70, z: 84, r: 4, h: 4 },
  { x: -84, z: -84, r: 4.5, h: 5 }, { x: -66, z: -50, r: 3.5, h: 4 }, { x: 66, z: -50, r: 3.5, h: 4 }, { x: 80, z: 84, r: 4, h: 4 },
];
// Dry washes on the reserved railway routes (short gaps for trestles).
export const WASHES = [
  { pts: [[-22, -54], [-21, -40]], depth: 2.6, half: 3 },
  { pts: [[30, -54], [29, -40]], depth: 2.6, half: 3 },
  { pts: [[-40, 78], [-40, 60]], depth: 2.8, half: 3 },
].map((w) => ({ ...w, pts: w.pts.map(([x, z]) => ({ x, z })) }));

const gi = (c, r) => r * GN + c;
const cw = (c) => -G + c + 0.5;
export function buildTerrain(seed) {
  void seed; // (fixed terrain: the same every run)
  const R = mulberry32(0x5eed);
  const fbm = noise2(R);
  const grid = new Float32Array(GN * GN);
  const roadMask = new Uint8Array(GN * GN); // 1 road, 2 shoulder
  const kindMap = new Uint8Array(GN * GN); // 0 ground, 1 road, 2 shoulder, 7 chute, 9 rock
  const roadDist = new Float32Array(GN * GN).fill(Infinity);
  const sideOf = new Int8Array(GN * GN); // -1 lower, +1 upper, 0 off the island
  const segs = [];
  for (let k = 1; k < CLIFF.length; k++) segs.push({ a: CLIFF[k - 1], b: CLIFF[k] });
  const poly = [...CLIFF, { x: 130, z: 400 }, { x: -130, z: 400 }];
  const inside = (x, z) => {
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[i], b = poly[j];
      if (a.z > z !== b.z > z && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) c = !c;
    }
    return c;
  };
  const cliffDist = (x, z) => {
    let best = Infinity;
    for (const { a, b } of segs) {
      const L2 = (b.x - a.x) ** 2 + (b.z - a.z) ** 2;
      const t = Math.max(0, Math.min(1, ((x - a.x) * (b.x - a.x) + (z - a.z) * (b.z - a.z)) / L2));
      best = Math.min(best, Math.hypot(x - a.x - (b.x - a.x) * t, z - a.z - (b.z - a.z) * t));
    }
    return inside(x, z) ? -best : best;
  };
  // The island's edge: signed distance to the outline (+ outside).
  const inOutline = (x, z) => {
    let c = false;
    for (let i = 0, j = OUTLINE.length - 1; i < OUTLINE.length; j = i++) {
      const a = OUTLINE[i], b = OUTLINE[j];
      if (a.z > z !== b.z > z && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) c = !c;
    }
    return c;
  };
  const edgeDist = (x, z) => {
    let best = Infinity;
    for (let i = 0, j = OUTLINE.length - 1; i < OUTLINE.length; j = i++) {
      const a = OUTLINE[j], b = OUTLINE[i], L2 = (b.x - a.x) ** 2 + (b.z - a.z) ** 2;
      const t = Math.max(0, Math.min(1, ((x - a.x) * (b.x - a.x) + (z - a.z) * (b.z - a.z)) / L2));
      best = Math.min(best, Math.hypot(x - a.x - (b.x - a.x) * t, z - a.z - (b.z - a.z) * t));
    }
    return (inOutline(x, z) ? -best : best) + (fbm(x / 9 + 9, z / 9 - 3, 2) - 0.5) * 4;
  };
  const rollUp = (x, z) => (fbm(x / 34 + 11, z / 34 - 4, 2) - 0.5) * 3;
  const rollLow = (x, z) => (fbm(x / 30 - 6, z / 30 + 9, 2) - 0.5) * 2.6;
  // The cliff: big layered steps (two, with a narrow ledge), steep.
  const centre = (x) => Math.max(0, Math.min(1, (30 - Math.abs(x)) / 10)); // (the stepped band in the middle)
  const cliffW = (x, z) => 7 + 5 * fbm(x / 22 + 3, z / 22 + 8, 2) + 26 * centre(x);
  // (The band: three steep steps with level ledges between.)
  const band = (t) => (t <= 0 ? 0 : t < 0.1 ? (t / 0.1) * 0.34 : t < 0.33 ? 0.34 : t < 0.43 ? 0.34 + ((t - 0.33) / 0.1) * 0.33 : t < 0.66 ? 0.67 : t < 0.76 ? 0.67 + ((t - 0.66) / 0.1) * 0.33 : 1);
  const steps = (t) => (t <= 0 ? 0 : t < 0.4 ? (t / 0.4) * 0.46 : t < 0.55 ? 0.46 + ((t - 0.4) / 0.15) * 0.06 : t < 1 ? 0.52 + ((t - 0.55) / 0.45) * 0.48 : 1);
  for (let r = 0; r < GN; r++)
    for (let c = 0; c < GN; c++) {
      const x = cw(c), z = cw(r), i = gi(c, r);
      const sd = cliffDist(x, z) + (fbm(x / 10 + 1, z / 10 + 2, 2) - 0.5) * 7;
      const low = LEVEL.low + rollLow(x, z), up = LEVEL.up + rollUp(x, z);
      const cw2 = cliffW(x, z), kc = centre(x);
      let h = low + (up - low) * (steps(sd / cw2) * (1 - kc) + band(sd / cw2) * kc);
      if (sd > 0.5 && sd < cw2 - 0.5) kindMap[i] = 9; // (the cliff and the stepped band: rock)
      sideOf[i] = sd > 0 ? 1 : -1;
      // The rim: big blocky sandstone formations round the island (steep
      // inside, a layered drop outside to the plain far below).
      const e = edgeDist(x, z);
      if (e > -1) {
        // (Block by block: big formations of different heights.)
        const bx = Math.floor((x + 3 * Math.sin(z / 7)) / 9), bz = Math.floor((z + 3 * Math.sin(x / 7)) / 9);
        const hb = (((bx * 73856093) ^ (bz * 19349663)) >>> 0) % 1000 / 1000;
        const rimH = 8 + Math.round(hb * 4) * 2;
        const up2 = e < 2.5 ? Math.max(0, (e + 1) / 3.5) : 1;
        let rim = h + rimH * up2 * up2 * (3 - 2 * up2);
        if (e > 10) rim = Math.max(1, rim - (e - 10) * 3 - (e > 16 ? (e - 16) * 4 : 0));
        h = e > 10 ? rim : Math.max(h, rim);
        if (e > -0.5) sideOf[i] = 0;
        if (e > 0.5) kindMap[i] = 9;
      }
      grid[i] = h;
    }
  for (const o of OUTCROPS)
    for (let r = Math.floor(o.z - o.r * 2 + G); r <= Math.floor(o.z + o.r * 2 + G); r++)
      for (let c = Math.floor(o.x - o.r * 2 + G); c <= Math.floor(o.x + o.r * 2 + G); c++) {
        const x = cw(c), z = cw(r), a = Math.atan2(z - o.z, x - o.x);
        const d = Math.hypot(x - o.x, z - o.z) / (o.r * (1 + 0.18 * Math.sin(3 * a + o.x)));
        if (d >= 1.3) continue;
        const t = Math.min(1, (1.3 - d) / 0.35);
        grid[gi(c, r)] += o.h * (t < 0.6 ? t / 0.6 : 1) + (t >= 1 ? (fbm(x / 3, z / 3) - 0.5) * 1.5 : 0);
        kindMap[gi(c, r)] = 9;
      }
  for (const w of WASHES) {
    const bank = 0.29, reach = w.half + w.depth / bank;
    for (let r = 0; r < GN; r++)
      for (let c = 0; c < GN; c++) {
        const x = cw(c), z = cw(r);
        let d = Infinity;
        for (let k = 1; k < w.pts.length; k++) {
          const a = w.pts[k - 1], b = w.pts[k], L2 = (b.x - a.x) ** 2 + (b.z - a.z) ** 2;
          const t = Math.max(0, Math.min(1, ((x - a.x) * (b.x - a.x) + (z - a.z) * (b.z - a.z)) / L2));
          d = Math.min(d, Math.hypot(x - a.x - (b.x - a.x) * t, z - a.z - (b.z - a.z) * t));
        }
        if (d >= reach) continue;
        grid[gi(c, r)] -= w.depth * (1 - Math.min(1, Math.max(0, (d - w.half) / (reach - w.half))));
      }
  }
  const base = grid.slice();
  const H0 = (x, z) => fieldAt(base, x, z);
  // ---- junctions at their level's height (the ground there, averaged;
  // gates: the level just inside them).
  const nodes = [], byName = {};
  const addNode = (name, x, z, lvl, h) => {
    const n = { id: nodes.length, name, x, z, lvl, h };
    nodes.push(n);
    byName[name] = n;
    return n;
  };
  const avgH = (x, z, rad = 5) => {
    let s = 0, n = 0;
    for (let dz = -rad; dz <= rad; dz += 2.5) for (let dx = -rad; dx <= rad; dx += 2.5) (s += H0(x + dx, z + dz)), n++;
    return s / n;
  };
  for (const [name, [x0, z0, lvl]] of Object.entries(NODES)) {
    const gate = GATES.find((g) => g[0] === name);
    const x = x0, z = z0;
    const hx = gate ? x - gate[1] * 18 : x, hz = gate ? z - gate[2] * 18 : z;
    const h = avgH(hx, hz);
    addNode(name, x, z, lvl, lvl === "u" ? Math.min(LEVEL.up + 1.5, Math.max(LEVEL.up - 1.5, h)) : Math.min(LEVEL.low + 1.3, Math.max(LEVEL.low - 1.3, h)));
  }
  const edges = [];
  // A smooth curve through a road's points (fixed, hand placed).
  const curve = (A, B, via) => {
    let pts = [{ x: A.x, z: A.z }, ...via.map(([x, z]) => ({ x, z })), { x: B.x, z: B.z }];
    pts = resample(pts, 3);
    for (let pass = 0; pass < 10; pass++) for (let k = 1; k < pts.length - 1; k++) pts[k] = { x: (pts[k - 1].x + 2 * pts[k].x + pts[k + 1].x) / 4, z: (pts[k - 1].z + 2 * pts[k].z + pts[k + 1].z) / 4 };
    return pts;
  };
  // A level road rolls with the ground (smoothed), held to its junctions'
  // heights at the ends and within a couple of metres of its level.
  const levelProfile = (pts, ha, hb) => {
    const P = withLengths(pts), S = [];
    for (let s = 0; s <= P.total; s += 2) {
      const q = at(P, s);
      S.push(H0(q.x, q.z));
    }
    const sm = S.map((_, k) => {
      let a = 0, n = 0;
      for (let j = Math.max(0, k - 6); j <= Math.min(S.length - 1, k + 6); j++) (a += S[j]), n++;
      return a / n;
    });
    return (t) => {
      const s = t * P.total, k = Math.min(S.length - 1, Math.round(s / 2));
      const e0 = Math.max(0, 1 - s / 16), e1 = Math.max(0, 1 - (P.total - s) / 16);
      const w = Math.max(e0 * e0 * (3 - 2 * e0), e1 * e1 * (3 - 2 * e1));
      const lin = ha + (hb - ha) * t;
      const mid = Math.max(Math.min(ha, hb) - 1.8, Math.min(Math.max(ha, hb) + 1.8, sm[k]));
      return mid + (lin - mid) * w;
    };
  };
  for (const [a, b, width, via] of ROADS) {
    const A = byName[a], B = byName[b], pts = curve(A, B, via);
    const gate = GATES.some((g) => g[0] === a || g[0] === b);
    edges.push({ id: edges.length, a: A.id, b: B.id, kind: "road", curve: 0, width, pts, prof: gate ? (t) => A.h + (B.h - A.h) * t : levelProfile(pts, A.h, B.h), names: [a, b] });
  }
  // The slopes: a smooth winding line through their points, foot to top,
  // rising evenly (cut into the ground: never banked out over the level
  // below).
  const slopes = [];
  for (const sl of SLOPES) {
    const A = byName[sl.from], B = byName[sl.to];
    const pts = curve(A, B, sl.via);
    const L = withLengths(pts).total;
    // (Level for the first and last 10 m: room to turn in at both ends.)
    const flat = 7 / L;
    const prof = (t) => A.h + (B.h - A.h) * Math.max(0, Math.min(1, (t - flat) / (1 - 2 * flat)));
    edges.push({ id: edges.length, a: A.id, b: B.id, kind: "road", curve: 0, width: 11, pts, prof, names: [sl.from, sl.to], ramp: sl.name, label: sl.label });
    slopes.push({ name: sl.name, label: sl.label, foot: A, top: B, length: L, grade: (B.h - A.h) / (L * (1 - 2 * flat)) });
  }
  // ---- carving: every road cut into what stands above it, built up over
  // what lies below (level roads only: a little), gate cuts.
  const wallK = (x, z) => 1.3 + 0.9 * fbm(x / 16 + 7, z / 16 + 3, 2);
  const carvePoly = (pts, hAt, half, shoulder = 1.6, fillK = 0.5) => {
    const path = withLengths(pts);
    const reach = half + shoulder + 22;
    const minx = Math.min(...pts.map((p) => p.x)) - reach, maxx = Math.max(...pts.map((p) => p.x)) + reach;
    const minz = Math.min(...pts.map((p) => p.z)) - reach, maxz = Math.max(...pts.map((p) => p.z)) + reach;
    for (let r = Math.max(0, Math.floor(minz + G)); r <= Math.min(GN - 1, Math.floor(maxz + G)); r++)
      for (let c = Math.max(0, Math.floor(minx + G)); c <= Math.min(GN - 1, Math.floor(maxx + G)); c++) {
        const x = cw(c), z = cw(r);
        let bd = Infinity, bs = 0;
        for (let k = 1; k < path.length; k++) {
          const a = path[k - 1], b = path[k], L = b.s - a.s || 1;
          const t = Math.max(0, Math.min(1, ((x - a.x) * (b.x - a.x) + (z - a.z) * (b.z - a.z)) / (L * L)));
          const d = Math.hypot(x - (a.x + (b.x - a.x) * t), z - (a.z + (b.z - a.z) * t));
          if (d < bd) (bd = d), (bs = a.s + L * t);
        }
        if (bd > reach) continue;
        const h = hAt(bs / path.total), i = gi(c, r);
        if (bd <= half) {
          if (bd >= roadDist[i]) continue;
          roadDist[i] = bd;
          grid[i] = h;
          roadMask[i] = 1;
          kindMap[i] = 1;
          continue;
        }
        if (roadMask[i] === 1) continue;
        const sh = Math.min(shoulder, bd - half), over = Math.max(0, bd - half - shoulder);
        if (grid[i] > h) {
          const g = h + sh * 0.12 + over * wallK(x, z);
          if (g < grid[i]) {
            grid[i] = g;
            if (!roadMask[i] && bd <= half + shoulder) (roadMask[i] = 2), kindMap[i] !== 9 && (kindMap[i] = 2);
          }
        } else {
          const g = h - sh * 0.12 - over * fillK;
          if (g > grid[i]) {
            grid[i] = g;
            if (!roadMask[i] && bd <= half + shoulder) roadMask[i] = 2;
          }
        }
      }
  };
  for (const e of [...edges].sort((p, q) => (q.ramp ? 1 : 0) - (p.ramp ? 1 : 0))) carvePoly(e.pts, e.prof, e.width / 2);
  const exits = [];
  for (const [name, dx, dz, label, id] of GATES) {
    const n = byName[name];
    // (Out over the edge on a natural causeway to the plain.)
    // (A short causeway: the gate line 124 m out, the road a little past.)
    carvePoly([{ x: n.x, z: n.z }, { x: n.x + dx * 24, z: n.z + dz * 24 }], () => n.h, 6.5, 1, 2.5);
    exits.push({ id: `${id}-${Math.round(dx ? n.z : n.x)}`, name: label, dx, dz, x: dx ? dx * 124 : n.x, z: dz ? dz * 124 : n.z, gate: 124, anchor: { x: n.x, z: n.z }, level: n.h });
  }
  smoothRoads(grid, roadMask, 4);
  const field = { field: true, over: true, x: 0, z: 0, ux: 1, uz: 0, len: G, w: G, h: 60, grid, n: GN, half: G, hill: true, cliff: true, takeoff: 99 };
  const H = (x, z) => fieldAt(grid, x, z);
  // ---- MONSTER chutes: straight up the cliff, a rocky pitch (about 1 in
  // 1.8) between short level runs; dark rock.
  const steep = [];
  for (const ch of CHUTES) {
    const lo = { x: ch.a[0], z: ch.a[1] }, hi = { x: ch.b[0], z: ch.b[1] };
    const Lc = Math.hypot(hi.x - lo.x, hi.z - lo.z), nx = (hi.x - lo.x) / Lc, nz = (hi.z - lo.z) / Lc;
    const hLo = H(lo.x, lo.z), hHi = H(hi.x, hi.z);
    const run = Lc, pitch = (hHi - hLo) / 0.55, a0 = (run - pitch) / 2;
    const prof = (s) => hLo + (hHi - hLo) * Math.max(0, Math.min(1, (s - a0) / pitch));
    forCellsSeg(lo, hi, 4.6, (i, tt, d) => {
      if (roadMask[i] === 1) return;
      const h = prof(tt * run) + (d > 2.8 ? (d - 2.8) * 2.4 : 0);
      if (d <= 2.8) {
        grid[i] = h;
        kindMap[i] = 7;
      } else if (h < grid[i]) grid[i] = h;
    });
    steep.push({ a: lo, b: hi, from: hLo, to: hHi, slope: 0.55, pitch, ux: nx, uz: nz, w: 2.8, label: ch.label });
  }
  fillTraps(grid, roadMask, 0.33, sideOf.map((v) => (v === 0 ? 1 : 0)));
  return { grid, field, roadMask, kindMap, roadDist, sideOf, base, nodes, byName, edges, slopes, steep, exits, segs, cliffDist, edgeDist, H, fbm, R, outcrops: OUTCROPS, washes: WASHES, cliff: CLIFF, outline: OUTLINE };

  function forCellsSeg(a, b, rad, fn) {
    const L = Math.hypot(b.x - a.x, b.z - a.z);
    const minx = Math.min(a.x, b.x) - rad, maxx = Math.max(a.x, b.x) + rad, minz = Math.min(a.z, b.z) - rad, maxz = Math.max(a.z, b.z) + rad;
    for (let r = Math.max(0, Math.floor(minz + G)); r <= Math.min(GN - 1, Math.floor(maxz + G)); r++)
      for (let c = Math.max(0, Math.floor(minx + G)); c <= Math.min(GN - 1, Math.floor(maxx + G)); c++) {
        const x = cw(c), z = cw(r);
        const t = Math.max(0, Math.min(1, ((x - a.x) * (b.x - a.x) + (z - a.z) * (b.z - a.z)) / (L * L)));
        const d = Math.hypot(x - (a.x + (b.x - a.x) * t), z - (a.z + (b.z - a.z) * t));
        if (d <= rad) fn(gi(c, r), t, d);
      }
  }
}

// Every cell an ordinary car can reach from the roads (up a slope it can
// climb, or down anything) must lead back to a road the same way; cells
// that do not (hollows) are raised just enough, repeatedly.
export function fillTraps(grid, mask, climb = 0.33, off = null) {
  const n = GN, total = n * n;
  for (let round = 0; round < 14; round++) {
    const fwd = new Uint8Array(total), q = new Int32Array(total);
    let h = 0, t = 0;
    for (let i = 0; i < total; i++) if (mask[i] === 1 || mask[i] === 3) (fwd[i] = 1), (q[t++] = i);
    while (h < t) {
      const u = q[h++], c = u % n;
      for (const v of [u - 1, u + 1, u - n, u + n]) {
        if (v < 0 || v >= total || fwd[v] || (v === u - 1 && c === 0) || (v === u + 1 && c === n - 1)) continue;
        // (Off the island: out of play, never filled.)
        if (off && off[v] && mask[v] !== 1) continue;
        if (grid[v] - grid[u] <= climb) (fwd[v] = 1), (q[t++] = v);
      }
    }
    const back = new Uint8Array(total);
    h = 0;
    t = 0;
    for (let i = 0; i < total; i++) if (mask[i] === 1 || mask[i] === 3) (back[i] = 1), (q[t++] = i);
    while (h < t) {
      const v = q[h++], c = v % n;
      for (const u of [v - 1, v + 1, v - n, v + n]) {
        if (u < 0 || u >= total || back[u] || (u === v - 1 && c === 0) || (u === v + 1 && c === n - 1)) continue;
        if (grid[v] - grid[u] <= climb) (back[u] = 1), (q[t++] = u);
      }
    }
    let fixed = 0;
    for (let i = 0; i < total; i++) {
      if (!fwd[i] || back[i]) continue;
      const c = i % n;
      let best = Infinity;
      for (const j of [i - 1, i + 1, i - n, i + n]) {
        if (j < 0 || j >= total || (j === i - 1 && c === 0) || (j === i + 1 && c === n - 1)) continue;
        if (back[j]) best = Math.min(best, grid[j]);
      }
      const target = best < Infinity ? best - climb * 0.9 : grid[i] + 0.6;
      if (target > grid[i]) (grid[i] = target), fixed++;
    }
    if (!fixed) break;
  }
}
function smoothRoads(grid, mask, passes) {
  for (let pass = 0; pass < passes; pass++) {
    const next = grid.slice();
    for (let r = 1; r < GN - 1; r++)
      for (let c = 1; c < GN - 1; c++) {
        const i = r * GN + c;
        if (!mask[i]) continue;
        let sum = 0, n = 0;
        for (let dr = -1; dr <= 1; dr++)
          for (let dc = -1; dc <= 1; dc++) {
            const j = i + dr * GN + dc;
            // (Road cells from road cells only: a cut bank beside it does
            // not pull the surface up.)
            if (mask[j] && (mask[i] === 2 || mask[j] !== 2) && Math.abs(grid[j] - grid[i]) < 2.5) (sum += grid[j]), n++;
          }
        next[i] = sum / n;
      }
    grid.set(next);
  }
}
export function withLengths(pts) {
  const out = [{ ...pts[0], s: 0 }];
  for (let k = 1; k < pts.length; k++) out.push({ ...pts[k], s: out[k - 1].s + Math.hypot(pts[k].x - pts[k - 1].x, pts[k].z - pts[k - 1].z) });
  out.total = out.at(-1).s || 1;
  return out;
}
export function at(P, s) {
  let k = 1;
  while (k < P.length - 1 && P[k].s < s) k++;
  const a = P[k - 1], b = P[k], L = b.s - a.s || 1, u = Math.max(0, Math.min(1, (s - a.s) / L));
  return { x: a.x + (b.x - a.x) * u, z: a.z + (b.z - a.z) * u, dx: (b.x - a.x) / L, dz: (b.z - a.z) / L };
}
export function resample(pts, step) {
  const out = [];
  for (let k = 1; k < pts.length; k++) {
    const a = pts[k - 1], b = pts[k], L = Math.hypot(b.x - a.x, b.z - a.z), n = Math.max(1, Math.ceil(L / step));
    for (let i = k === 1 ? 0 : 1; i <= n; i++) out.push({ x: a.x + ((b.x - a.x) * i) / n, z: a.z + ((b.z - a.z) * i) / n });
  }
  return out;
}
export function fieldAt(g, x, z) {
  const n = GN, fx = x + G - 0.5, fz = z + G - 0.5;
  const c = Math.max(0, Math.min(n - 2, Math.floor(fx))), r = Math.max(0, Math.min(n - 2, Math.floor(fz)));
  const u = Math.max(0, Math.min(1, fx - c)), v = Math.max(0, Math.min(1, fz - r)), i = r * n + c;
  return (g[i] * (1 - u) + g[i + 1] * u) * (1 - v) + (g[i + n] * (1 - u) + g[i + n + 1] * u) * v;
}
