// DESERT MINE (MAP 03): the terrain reset (the user's sketch): a mesa
// island with two big playable levels, each about half of the usable area.
//
//   upper   (UP, about 32 m) the north half: room for the town and the
//           headframe yard; a ring road round it
//   lower   (LOW, about 14 m) the south half, 18 m below: room for the
//           excavation yards, warehouses and the powder depot; a ring road
// The cliff between them runs across the middle, irregular, layered
// sandstone, too steep for any car. Round the outside the island drops
// away behind a low rock lip (no wall of cliffs round a basin).
//
//   roads    one dirt colour everywhere (level roads and slopes alike)
//   (1)(2)(3) three long winding slopes from the lower level up into the
//           upper one: west and east along the island's edges, and up a
//           notch cut into the middle (all cut into the ground, no
//           embankments across the lower level, no bridges)
//   M1 M2   two straight rocky chutes up the cliff: only the monster
//           truck's `climb` takes them; drawn dark and rocky
// Reserved, not built (this phase): building zones on both levels, mining
// railway routes (with short gaps for trestles), MINI passages and adit
// pairs, and candidate spots for randomised content (world/mine-plan.js).
import { mulberry32 } from "./citygen.js";

export const LEVEL = Object.freeze({ low: 14, up: 32 });
export const G = 150; // the height map reaches past the map's edge
export const GN = 2 * G;
const EDGE = 97; // the island's playable edge (mean)

// Smooth value noise (seeded), a few octaves, 0..1.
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

// The cliff line between the levels, west to east (lower to the south).
export const CLIFF = [
  [-130, 6], [-72, 4], [-56, -6], [-40, -2], [-24, 10], [-8, 8], [8, -6], [24, -4], [40, 6], [58, 2], [74, -6], [130, -2],
].map(([x, z]) => ({ x, z }));

// Junctions: u upper, l lower.
const NODES = {
  // lower ring and the slopes' feet
  W3: [-68, 32, "l"], SW: [-60, 78, "l"], S: [0, 84, "l"], SE: [60, 76, "l"], E1: [70, 30, "l"], F2: [-2, 32, "l"],
  // upper ring, the cliff-top roads and the slopes' tops
  T3: [-60, -80, "u"], NW: [-30, -86, "u"], T2: [0, -78, "u"], NE: [30, -86, "u"], T1: [60, -80, "u"],
  GN: [0, -104, "u"], GW: [-104, -62, "u"], GE: [104, -62, "u"],
};
// The slopes: their winding lines, foot (lower) to top (upper).
const SLOPES = [
  { name: "west", label: "3", from: "W3", to: "T3", via: [[-84, 16], [-88, -12], [-86, -38], [-76, -60]] },
  { name: "centre", label: "2", from: "F2", to: "T2", via: [[-12, 10], [8, -12], [-8, -38], [6, -60]] },
  { name: "east", label: "1", from: "E1", to: "T1", via: [[86, 14], [90, -14], [88, -40], [76, -62]] },
];
// Level roads: [a, b, width, bow].
const ROADS = [
  ["W3", "SW", 11, 4], ["SW", "S", 11, -5], ["S", "SE", 11, 5], ["SE", "E1", 11, -4],
  ["W3", "F2", 10, -5], ["F2", "E1", 10, 5],
  ["T3", "NW", 11, 3], ["NW", "T2", 11, -3], ["T2", "NE", 11, 3], ["NE", "T1", 11, -3],
  ["T2", "GN", 11, 0], ["T3", "GW", 11, 0], ["T1", "GE", 11, 0],
];
// MONSTER chutes: [cliff segment, t].
const CHUTES = [[2, 0.5], [9, 0.5]];
const GATES = [["GN", 0, -1, "NORTH GATE", "north"], ["GW", -1, 0, "WEST GATE", "west"], ["GE", 1, 0, "EAST GATE", "east"]];
// Rock outcrops on the levels (terrain, a few metres high; some later a
// MINI passage between two of them).
const OUTCROPS = [
  { x: 30, z: 64, r: 4.5, h: 6 }, { x: 40, z: 70, r: 4.5, h: 5 }, { x: -12, z: 62, r: 5, h: 5 },
  { x: -78, z: -88, r: 4, h: 4 }, { x: 80, z: -86, r: 5, h: 6 }, { x: 78, z: 86, r: 4.5, h: 4 },
];
// Dry washes on the reserved railway routes (short gaps for trestles).
export const WASHES = [
  { pts: [[-45, -62], [-44, -48]], depth: 2.8, half: 3 },
  { pts: [[45, -62], [44, -48]], depth: 2.8, half: 3 },
  { pts: [[-30, 66], [-29, 50]], depth: 2.8, half: 3 },
].map((w) => ({ ...w, pts: w.pts.map(([x, z]) => ({ x, z })) }));

const gi = (c, r) => r * GN + c;
const cw = (c) => -G + c + 0.5;

export function buildTerrain(seed) {
  const R = mulberry32(seed ^ 0x5eed);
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
  // The island's edge: a rounded square, a little irregular.
  const edgeDist = (x, z) => {
    const p = 6, d = Math.pow(Math.pow(Math.abs(x), p) + Math.pow(Math.abs(z), p), 1 / p);
    return d - EDGE + (fbm(x / 14 + 9, z / 14 - 3, 2) - 0.5) * 7;
  };
  const rollUp = (x, z) => (fbm(x / 34 + 11, z / 34 - 4, 2) - 0.5) * 3;
  const rollLow = (x, z) => (fbm(x / 30 - 6, z / 30 + 9, 2) - 0.5) * 2.6;
  // The cliff: big layered steps (two, with a narrow ledge), steep.
  const cliffW = (x, z) => 7 + 5 * fbm(x / 22 + 3, z / 22 + 8, 2);
  const steps = (t) => (t <= 0 ? 0 : t < 0.4 ? (t / 0.4) * 0.46 : t < 0.55 ? 0.46 + ((t - 0.4) / 0.15) * 0.06 : t < 1 ? 0.52 + ((t - 0.55) / 0.45) * 0.48 : 1);
  for (let r = 0; r < GN; r++)
    for (let c = 0; c < GN; c++) {
      const x = cw(c), z = cw(r), i = gi(c, r);
      const sd = cliffDist(x, z) + (fbm(x / 10 + 1, z / 10 + 2, 2) - 0.5) * 7;
      const low = LEVEL.low + rollLow(x, z), up = LEVEL.up + rollUp(x, z);
      let h = low + (up - low) * steps(sd / cliffW(x, z));
      sideOf[i] = sd > 0 ? 1 : -1;
      // The edge: a low rock lip, then the drop away to the plain below.
      const e = edgeDist(x, z);
      if (e > -2) {
        const lip = e < 2 ? 2.4 * Math.sin(((e + 2) / 4) * Math.PI * 0.5) : e < 5 ? 2.4 : 2.4 - (e - 5) * 2.2;
        h = Math.max(1.5, h + lip + (e > 5 ? 0 : (fbm(x / 3, z / 3) - 0.5) * 1.2));
        if (e > 0) sideOf[i] = 0;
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
    const x = x0 + (gate ? 0 : (R() - 0.5) * 3), z = z0 + (gate ? 0 : (R() - 0.5) * 3);
    const hx = gate ? x - gate[1] * 18 : x, hz = gate ? z - gate[2] * 18 : z;
    const h = avgH(hx, hz);
    addNode(name, x, z, lvl, lvl === "u" ? Math.min(LEVEL.up + 1.5, Math.max(LEVEL.up - 1.5, h)) : Math.min(LEVEL.low + 1.3, Math.max(LEVEL.low - 1.3, h)));
  }
  const edges = [];
  const bowPath = (A, B, bend, step = 5) => {
    const L = Math.hypot(B.x - A.x, B.z - A.z), nx = -(B.z - A.z) / L, nz = (B.x - A.x) / L;
    const k = Math.max(4, Math.round(L / step)), bow = bend * (0.8 + R() * 0.4), pts = [];
    for (let i = 0; i <= k; i++) {
      const t = i / k, sw = Math.sin(Math.PI * t) * bow + Math.sin(2 * Math.PI * t) * bow * 0.2;
      pts.push({ x: A.x + (B.x - A.x) * t + nx * sw, z: A.z + (B.z - A.z) * t + nz * sw });
    }
    pts[0] = { x: A.x, z: A.z };
    pts[k] = { x: B.x, z: B.z };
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
  for (const [a, b, width, bend] of ROADS) {
    const A = byName[a], B = byName[b], pts = bowPath(A, B, bend);
    const gate = GATES.some((g) => g[0] === a || g[0] === b);
    edges.push({ id: edges.length, a: A.id, b: B.id, kind: "road", curve: 0, width, pts, prof: gate ? (t) => A.h + (B.h - A.h) * t : levelProfile(pts, A.h, B.h), names: [a, b] });
  }
  // The slopes: a smooth winding line through their points, foot to top,
  // rising evenly (cut into the ground: never banked out over the level
  // below).
  const slopes = [];
  for (const sl of SLOPES) {
    const A = byName[sl.from], B = byName[sl.to];
    let pts = [{ x: A.x, z: A.z }, ...sl.via.map(([x, z]) => ({ x, z })), { x: B.x, z: B.z }];
    pts = resample(pts, 3);
    for (let pass = 0; pass < 16; pass++) for (let k = 1; k < pts.length - 1; k++) pts[k] = { x: (pts[k - 1].x + 2 * pts[k].x + pts[k + 1].x) / 4, z: (pts[k - 1].z + 2 * pts[k].z + pts[k + 1].z) / 4 };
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
  const carvePoly = (pts, hAt, half, shoulder = 1.6) => {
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
          const g = h - sh * 0.12 - over * 0.5;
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
    carvePoly([{ x: n.x, z: n.z }, { x: n.x + dx * 60, z: n.z + dz * 60 }], () => n.h, 6.5, 1);
    exits.push({ id: `${id}-${Math.round(dx ? n.z : n.x)}`, name: label, dx, dz, x: dx ? dx * 140 : n.x, z: dz ? dz * 140 : n.z, anchor: { x: n.x, z: n.z }, level: n.h });
  }
  smoothRoads(grid, roadMask, 4);
  const field = { field: true, over: true, x: 0, z: 0, ux: 1, uz: 0, len: G, w: G, h: 60, grid, n: GN, half: G, hill: true, cliff: true, takeoff: 99 };
  const H = (x, z) => fieldAt(grid, x, z);
  // ---- MONSTER chutes: straight up the cliff, a rocky pitch (about 1 in
  // 1.8) between short level runs; dark rock.
  const steep = [];
  for (const [k, t] of CHUTES) {
    const { a, b } = segs[k];
    const px = a.x + (b.x - a.x) * t, pz = a.z + (b.z - a.z) * t, L = Math.hypot(b.x - a.x, b.z - a.z);
    let nx = -(b.z - a.z) / L, nz = (b.x - a.x) / L;
    if (H0(px + nx * 16, pz + nz * 16) < H0(px - nx * 16, pz - nz * 16)) (nx = -nx), (nz = -nz);
    const lo = { x: px - nx * 24, z: pz - nz * 24 }, hi = { x: px + nx * 24, z: pz + nz * 24 };
    const hLo = H(lo.x, lo.z), hHi = H(hi.x, hi.z);
    const run = 48, pitch = (hHi - hLo) / 0.55, a0 = (run - pitch) / 2;
    const prof = (s) => hLo + (hHi - hLo) * Math.max(0, Math.min(1, (s - a0) / pitch));
    forCellsSeg(lo, hi, 4.6, (i, tt, d) => {
      if (roadMask[i] === 1) return;
      const h = prof(tt * run) + (d > 2.8 ? (d - 2.8) * 2.4 : 0);
      if (d <= 2.8) {
        grid[i] = h;
        kindMap[i] = 7;
      } else if (h < grid[i]) grid[i] = h;
    });
    steep.push({ a: lo, b: hi, from: hLo, to: hHi, slope: 0.55, pitch, ux: nx, uz: nz, w: 2.8, label: `M${steep.length + 1}` });
  }
  fillTraps(grid, roadMask);
  return { grid, field, roadMask, kindMap, roadDist, sideOf, base, nodes, byName, edges, slopes, steep, exits, segs, cliffDist, edgeDist, H, fbm, R, outcrops: OUTCROPS, washes: WASHES, cliff: CLIFF };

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
export function fillTraps(grid, mask, climb = 0.33) {
  const n = GN, total = n * n;
  for (let round = 0; round < 14; round++) {
    const fwd = new Uint8Array(total), q = new Int32Array(total);
    let h = 0, t = 0;
    for (let i = 0; i < total; i++) if (mask[i] === 1 || mask[i] === 3) (fwd[i] = 1), (q[t++] = i);
    while (h < t) {
      const u = q[h++], c = u % n;
      for (const v of [u - 1, u + 1, u - n, u + n]) {
        if (v < 0 || v >= total || fwd[v] || (v === u - 1 && c === 0) || (v === u + 1 && c === n - 1)) continue;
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
