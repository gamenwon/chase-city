// DESERT MINE (MAP 03), final layout: the terrain and the road network.
//
// Two big drivable levels, one height map (1 m cells, game/jumps.js
// `field`):
//   upper   (UP, about 10 m) the north band, a strip down the west side
//           and one down the east side: the old western mining town on its
//           main street, the headframe yard, the gates out
//   lower   (LOW, about 1 m) everything south of an irregular sandstone
//           cliff line: the excavation yards, warehouses and the powder
//           depot, a dry wash, a butte standing in the middle
// Each level rolls a little (never flat), the cliff between them is
// layered sandstone (a step and a ledge), too steep for any car.
//
//   ramps    three natural dirt roads down the cliff face (shelf roads:
//            cut into the cliff above, banked out below), gentle enough for
//            every car: west (a hairpin off the west strip), centre and
//            east. With the level roads they make loops on both levels,
//            no dead ends.
//   MONSTER  two straight rocky chutes up the cliff, too steep for anything
//            but the monster truck's `climb`
//   MINI     a crack through the butte (its mouths "minigap"), and two
//            adits: an old mine entrance at the cliff foot below joined
//            underground to one in a rock knoll up top (game/mine.js)
// No wooden road bridges: every road is the ground itself.
import { CITY_HALF, mulberry32 } from "./citygen.js";

export const LEVEL = Object.freeze({ low: 3.5, up: 12.5 });
export const G = 150; // the height map reaches well past the map's edge
export const GN = 2 * G;
const RIM = 99; // where the outer rim cliffs start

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

// The cliff line between the levels, west to east (the lower level south
// of it).
const CLIFF = [
  [-118, 72], [-82, 70], [-76, 48], [-72, 22], [-64, 4], [-46, -6], [-30, -4], [-16, -14], [4, -18], [18, -10],
  [34, -16], [48, -26], [64, -24], [74, -8], [78, 16], [88, 34], [118, 38],
].map(([x, z]) => ({ x, z }));

// Junctions. Upper level (u) and lower level (l).
const NODES = {
  // upper: the town's main street, west to east, and the cliff-top roads
  GW: [-104, -48, "u"], T1: [-66, -52, "u"], T2: [-26, -60, "u"], T3: [14, -56, "u"], T4: [52, -50, "u"], GE: [104, -40, "u"],
  GN: [-26, -104, "u"], RW: [-50, -27, "u"], RC: [14, -30, "u"], WS1: [-92, -22, "u"], WS2: [-88, 6, "u"], RE: [72, -30, "u"],
  // lower
  W: [-48, 44, "l"], SW: [-50, 80, "l"], S: [0, 82, "l"], SE: [52, 84, "l"], E: [44, 48, "l"], C: [-12, 34, "l"], NE: [46, 4, "l"],
};
// Ramps down the cliff: [from, to] along the cliff line (vertex indices),
// which end is up, the junction at each end.
const RAMPS = [
  // (Each ramp leads on in the way it runs at both ends: no hairpins.)
  { name: "west", from: 1, to: 3, top: "to", topNode: "WS2", bottomNode: "SW" },
  { name: "centre", from: 6, to: 9, top: "from", topNode: "RW", bottomNode: "NE" },
  { name: "east", from: 13, to: 15, top: "from", topNode: "RE", bottomNode: "SE" },
];
// Level roads: [a, b, width, bow (m)].
const ROADS = [
  ["GW", "T1", 12, 3], ["T1", "T2", 13, -1.2], ["T2", "T3", 13, 0.8], ["T3", "T4", 13, -1], ["T4", "GE", 12, 4], ["T2", "GN", 12, 1],
  ["T1", "RW", 11, 4], ["RW", "RC", 11, -2], ["RC", "T3", 11, 0], ["T1", "WS1", 11, -5], ["WS1", "WS2", 11, 4], ["T4", "RE", 11, -3],
  ["W", "SW", 12, -4], ["SW", "S", 13, 5], ["S", "SE", 13, -4], ["SE", "E", 12, 5], ["W", "C", 12, -3], ["C", "E", 13, 4],
  ["C", "NE", 11, -5], ["NE", "E", 11, 4],
];
// Open yards: [node, radius] (irregular, a little uneven).
const AREAS = [["S", 21], ["W", 15], ["E", 17], ["NE", 11], ["T2", 13], ["T4", 13]];
// MONSTER chutes: [cliff segment index, t along it].
const CHUTES = [[4, 0.5], [11, 0.5]];
const GATES = [["GN", 0, -1, "NORTH GATE", "north"], ["GW", -1, 0, "WEST GATE", "west"], ["GE", 1, 0, "EAST GATE", "east"]];
// The butte on the lower level (the MINI's crack through it, north-south).
const BUTTE = { x: -16, z: 60, rx: 15, rz: 9, h: 9.5 };
// Adits: [lower cliff segment, t] joined to an upper knoll at [x, z]
// (the opening on the knoll's face toward `face`).
const ADITS = [
  { seg: 10, t: 0.45, up: { x: 24, z: -30 }, face: { x: -1, z: 0 } },
  { seg: 5, t: 0.3, up: { x: -34, z: -21 }, face: { x: 0, z: -1 } },
];

// Dry washes: shallow gullies with gentle banks (every car drives in and
// out; the railways cross them on short trestles).
export const WASHES = [
  { pts: [[-70, 104], [-66, 88], [-64, 72], [-66, 56]], depth: 3.4, half: 3 },
  { pts: [[32, -114], [29, -100], [25, -84]], depth: 3.4, half: 3 },
].map((w) => ({ ...w, pts: w.pts.map(([x, z]) => ({ x, z })) }));
const gi = (c, r) => r * GN + c;
const cw = (c) => -G + c + 0.5;

export function buildTerrain(seed) {
  const R = mulberry32(seed ^ 0x5eed);
  const fbm = noise2(R);
  const grid = new Float32Array(GN * GN);
  const roadMask = new Uint8Array(GN * GN); // 1 road, 2 shoulder, 3 yard
  const kindMap = new Uint8Array(GN * GN); // 0 ground, 1 road, 2 shoulder, 3 yard, 7 chute, 8 crack, 9 rock
  const roadDist = new Float32Array(GN * GN).fill(Infinity);
  const sideOf = new Int8Array(GN * GN); // -1 lower, +1 upper (before the roads)
  // ---- the cliff line: signed distance (+ on the upper side), a little
  // irregular (noise), and where along it.
  const segs = [];
  for (let k = 1; k < CLIFF.length; k++) segs.push({ a: CLIFF[k - 1], b: CLIFF[k] });
  const poly = [...CLIFF, { x: 118, z: 400 }, { x: -118, z: 400 }];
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
  // The levels' gentle roll (a few metres over tens of metres).
  // (The town's ground is nearly level: the main street and its lots.)
  const townK = (x, z) => Math.min(1, Math.max(0.2, Math.hypot((x + 5) / 80, (z + 62) / 24) - 0.2));
  const rollUp = (x, z) => (fbm(x / 34 + 11, z / 34 - 4, 2) - 0.5) * 2.4 * townK(x, z);
  const rollLow = (x, z) => (fbm(x / 30 - 6, z / 30 + 9, 2) - 0.5) * 1.6;
  // The cliff's profile: a step, a narrow ledge, a step (layered).
  const cliffW = (x, z) => 4.5 + 4 * fbm(x / 22 + 3, z / 22 + 8, 2);
  const steps = (t) => (t <= 0 ? 0 : t < 0.42 ? (t / 0.42) * 0.47 : t < 0.6 ? 0.47 + ((t - 0.42) / 0.18) * 0.06 : t < 1 ? 0.53 + ((t - 0.6) / 0.4) * 0.47 : 1);
  for (let r = 0; r < GN; r++)
    for (let c = 0; c < GN; c++) {
      const x = cw(c), z = cw(r), i = gi(c, r);
      const sd = cliffDist(x, z) + (fbm(x / 9 + 1, z / 9 + 2, 2) - 0.5) * 6;
      sideOf[i] = sd > 0 ? 1 : -1;
      const low = LEVEL.low + 0.8 + rollLow(x, z), up = LEVEL.up + 0.6 + rollUp(x, z);
      let h = low + (up - low) * steps(sd / cliffW(x, z));
      // The outer rim: mesas round the map (layered, of varying height).
      const e = Math.max(Math.abs(x), Math.abs(z)) - RIM + (fbm(x / 12 - 5, z / 12 + 5, 2) - 0.5) * 8;
      if (e > 0) {
        const top = 13 + 14 * fbm(x / 40 + 20, z / 40 - 20, 2);
        const lay = (t) => (t < 0.35 ? (t / 0.35) * 0.45 : t < 0.5 ? 0.45 + ((t - 0.35) / 0.15) * 0.05 : t < 1 ? 0.5 + ((t - 0.5) / 0.5) * 0.5 : 1);
        h = Math.max(h, h + top * lay(e / 9));
      }
      grid[i] = h;
    }
  // The butte: a sandstone island in the lower level.
  for (let r = 0; r < GN; r++)
    for (let c = 0; c < GN; c++) {
      const x = cw(c), z = cw(r), a = Math.atan2(z - BUTTE.z, x - BUTTE.x);
      const d = Math.hypot((x - BUTTE.x) / BUTTE.rx, (z - BUTTE.z) / BUTTE.rz) * (1 + 0.12 * Math.sin(3 * a + 1) + 0.08 * Math.sin(5 * a));
      if (d < 1.35) {
        const t = Math.max(0, Math.min(1, (1.35 - d) / 0.45));
        grid[gi(c, r)] = Math.max(grid[gi(c, r)], LEVEL.low + 1 + BUTTE.h * (t < 0.5 ? t * 0.9 : 0.45 + (t - 0.5) * 1.1) + (t > 0.9 ? fbm(x / 5, z / 5) * 1.2 : 0));
      }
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
        const k = Math.min(1, Math.max(0, (d - w.half) / (reach - w.half)));
        grid[gi(c, r)] -= w.depth * (1 - k);
      }
  }
  const base = grid.slice(); // (the ground before the roads)
  const H0 = (x, z) => fieldAt(base, x, z);
  // ---- junctions: their height the ground's there (averaged).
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
    const fixed = GATES.some((g) => g[0] === name);
    const x = x0 + (fixed ? 0 : (R() - 0.5) * 4), z = z0 + (fixed ? 0 : (R() - 0.5) * 4);
    addNode(name, x, z, lvl, lvl === "u" ? Math.max(LEVEL.up - 0.5, avgH(x, z)) : Math.min(LEVEL.low + 1.8, avgH(x, z)));
  }
  // (Gates: the level just inside them, not the rim they cut through.)
  for (const [name, dx, dz] of GATES) {
    const n = byName[name];
    n.h = Math.max(LEVEL.up - 0.5, avgH(n.x - dx * 16, n.z - dz * 16));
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
  // A level road's height: the ground along it, smoothed (it rolls with
  // the land), held to its two junctions' heights at the ends.
  const levelProfile = (pts, ha, hb) => {
    const P = withLengths(pts), S = [];
    for (let s = 0; s <= P.total; s += 2) {
      const q = at(P, s);
      S.push({ s, h: H0(q.x, q.z) });
    }
    const sm = S.map((p, k) => {
      let a = 0, n = 0;
      for (let j = Math.max(0, k - 5); j <= Math.min(S.length - 1, k + 5); j++) (a += S[j].h), n++;
      return a / n;
    });
    return (t) => {
      const s = t * P.total, k = Math.min(S.length - 1, Math.round(s / 2));
      const e0 = Math.max(0, 1 - s / 14), e1 = Math.max(0, 1 - (P.total - s) / 14);
      const w0 = e0 * e0 * (3 - 2 * e0), w1 = e1 * e1 * (3 - 2 * e1);
      const lin = ha + (hb - ha) * t;
      // (Clamped near the level's own height: never down the cliff.)
      const mid = Math.max(Math.min(ha, hb) - 1.6, Math.min(Math.max(ha, hb) + 1.6, sm[k]));
      return mid + (lin - mid) * Math.max(w0, w1);
    };
  };
  for (const [a, b, width, bend] of ROADS) {
    const A = byName[a], B = byName[b], pts = bowPath(A, B, bend);
    // (Into a gate: straight to its level, the rim's rock beside it.)
    const gate = GATES.some((g) => g[0] === a || g[0] === b);
    edges.push({ id: edges.length, a: A.id, b: B.id, kind: "road", curve: 0, width, pts, prof: gate ? (t) => A.h + (B.h - A.h) * t : levelProfile(pts, A.h, B.h), names: [a, b] });
  }
  // Ramps: along the cliff line between two of its vertices, the road's
  // centre shifted into the upper side near the top (a cut shelf) and out
  // over the lower side near the bottom (banked out).
  const ramps = [];
  for (const rp of RAMPS) {
    let line = CLIFF.slice(rp.from, rp.to + 1);
    if (rp.top === "to") line = line.reverse();
    const P = withLengths(line);
    const pts = [];
    for (let s = 0; s <= P.total + 0.01; s += 4) {
      const q = at(P, Math.min(s, P.total)), t = s / P.total;
      // (The upper side's normal: the side the ground is high.)
      const nx = -q.dz, nz = q.dx;
      const sgn = H0(q.x + nx * 10, q.z + nz * 10) > H0(q.x - nx * 10, q.z - nz * 10) ? 1 : -1;
      const off = sgn * (3.2 - 6.4 * t);
      pts.push({ x: q.x + nx * off, z: q.z + nz * off });
    }
    // (Smoothed: no kink where the cliff line turns.)
    for (let pass = 0; pass < 6; pass++)
      for (let k = 1; k < pts.length - 1; k++) pts[k] = { x: (pts[k - 1].x + 2 * pts[k].x + pts[k + 1].x) / 4, z: (pts[k - 1].z + 2 * pts[k].z + pts[k + 1].z) / 4 };
    // Lead-ins to the junctions at both ends (level).
    const top = byName[rp.topNode], bottom = byName[rp.bottomNode];
    const p0 = pts[0], p1 = pts.at(-1);
    const T = addNode(`${rp.name}-top`, p0.x, p0.z, "u", top.h), Bn = addNode(`${rp.name}-foot`, p1.x, p1.z, "l", bottom.h);
    const rampPts = pts;
    const L = withLengths(rampPts).total;
    edges.push({ id: edges.length, a: T.id, b: Bn.id, kind: "road", curve: 0, width: 11, pts: rampPts, prof: (t) => T.h + (Bn.h - T.h) * t, names: [T.name, Bn.name], ramp: rp.name });
    ramps.push({ name: rp.name, top: T, foot: Bn, length: L, grade: (T.h - Bn.h) / L });
    for (const [J, K] of [[top, T], [Bn, bottom]]) {
      const pp = bowPath(J, K, 0, 4);
      edges.push({ id: edges.length, a: J.id, b: K.id, kind: "road", curve: 0, width: 11, pts: pp, prof: (t) => J.h + (K.h - J.h) * t, names: [J.name, K.name] });
    }
  }
  // ---- carving: the yards, then every road (cut into what stands above
  // it, banked out over what lies below), the gate cuts.
  const wallK = (x, z) => 1.15 + 0.9 * fbm(x / 16 + 7, z / 16 + 3, 2);
  const areas = [];
  for (const [name, rad] of AREAS) {
    const n = byName[name], ph = R() * 6.28, rr = rad * (0.9 + R() * 0.2);
    areas.push({ name, x: n.x, z: n.z, r: rr, h: n.h, lvl: n.lvl, ph });
    const reach = rr * 1.4 + 14;
    for (let r = Math.max(0, Math.floor(n.z - reach + G)); r <= Math.min(GN - 1, Math.floor(n.z + reach + G)); r++)
      for (let c = Math.max(0, Math.floor(n.x - reach + G)); c <= Math.min(GN - 1, Math.floor(n.x + reach + G)); c++) {
        const x = cw(c), z = cw(r), a = Math.atan2(z - n.z, x - n.x);
        const edge = rr * (1 + 0.16 * Math.sin(2 * a + ph) + 0.1 * Math.sin(3 * a + ph * 1.7));
        const d = Math.hypot(x - n.x, z - n.z), i = gi(c, r);
        if (sideOf[i] !== (n.lvl === "u" ? 1 : -1) && d > edge) continue;
        const floor = n.h + (fbm(x / 9 + 3, z / 9 - 5, 2) - 0.5) * 0.9 * Math.min(1, Math.max(0, d - 6) / 6);
        if (d <= edge) {
          grid[i] = floor;
          roadMask[i] = 3;
          kindMap[i] = 3;
        } else {
          const over = d - edge;
          if (grid[i] > floor) grid[i] = Math.min(grid[i], floor + over * wallK(x, z));
          else grid[i] = Math.max(grid[i], floor - over * 1.3);
        }
      }
  }
  const carvePoly = (pts, hAt, half, shoulder = 1.6) => {
    const path = withLengths(pts);
    const reach = half + shoulder + 14;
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
        if (roadMask[i] === 1 || roadMask[i] === 3) continue;
        const sh = Math.min(shoulder, bd - half), over = Math.max(0, bd - half - shoulder);
        if (grid[i] > h) {
          const g = h + sh * 0.15 + over * wallK(x, z);
          if (g < grid[i]) {
            grid[i] = g;
            if (!roadMask[i] && bd <= half + shoulder) (roadMask[i] = 2), (kindMap[i] = 2);
          }
        } else {
          const g = h - sh * 0.15 - over * 1.25;
          if (g > grid[i]) {
            grid[i] = g;
            if (!roadMask[i] && bd <= half + shoulder) (roadMask[i] = 2), (kindMap[i] = 2);
          }
        }
      }
  };
  // (Ramps first: the level roads meeting them keep their surface.)
  for (const e of [...edges].sort((p, q) => (q.ramp ? 1 : 0) - (p.ramp ? 1 : 0))) carvePoly(e.pts, e.prof, e.width / 2);
  const exits = [];
  for (const [name, dx, dz, label, id] of GATES) {
    const n = byName[name];
    carvePoly([{ x: n.x, z: n.z }, { x: n.x + dx * 60, z: n.z + dz * 60 }], () => n.h, 6.5, 1);
    exits.push({ id: `${id}-${Math.round(dx ? n.z : n.x)}`, name: label, dx, dz, x: dx ? dx * 140 : n.x, z: dz ? dz * 140 : n.z, anchor: { x: n.x, z: n.z }, level: n.h });
  }
  smoothRoads(grid, roadMask, 4);
  const field = { field: true, over: true, x: 0, z: 0, ux: 1, uz: 0, len: G, w: G, h: 60, grid, n: GN, half: G, hill: true, cliff: true, takeoff: 99 };
  const H = (x, z) => fieldAt(grid, x, z);
  const onRoadMask = (x, z) => {
    const c = Math.floor(x + G), r = Math.floor(z + G);
    return c >= 0 && r >= 0 && c < GN && r < GN ? roadMask[gi(c, r)] : 0;
  };
  // ---- MONSTER chutes: straight up the cliff face, a 16 m rocky pitch
  // (about 1 in 1.8) between short level runs.
  const steep = [];
  for (const [k, t] of CHUTES) {
    const { a, b } = segs[k];
    const px = a.x + (b.x - a.x) * t, pz = a.z + (b.z - a.z) * t, L = Math.hypot(b.x - a.x, b.z - a.z);
    let nx = -(b.z - a.z) / L, nz = (b.x - a.x) / L;
    if (H0(px + nx * 12, pz + nz * 12) < H0(px - nx * 12, pz - nz * 12)) (nx = -nx), (nz = -nz);
    const lo = { x: px - nx * 13, z: pz - nz * 13 }, hi = { x: px + nx * 13, z: pz + nz * 13 };
    const hLo = H(lo.x, lo.z), hHi = H(hi.x, hi.z);
    const run = 26, pitch = 16, a0 = (run - pitch) / 2;
    const prof = (s) => hLo + (hHi - hLo) * Math.max(0, Math.min(1, (s - a0) / pitch));
    forCellsSeg(lo, hi, 4.2, (i, tt, d) => {
      if (roadMask[i] === 1 || roadMask[i] === 3) return;
      // (The pitch itself: its own surface, cut or built up; its sides
      // only cut.)
      const h = prof(tt * run) + (d > 2.6 ? (d - 2.6) * 2.2 : 0);
      if (d <= 2.6) {
        grid[i] = h;
        kindMap[i] = 7;
      } else if (h < grid[i]) grid[i] = h;
    });
    steep.push({ a: lo, b: hi, from: hLo, to: hHi, slope: (hHi - hLo) / pitch, ux: nx, uz: nz, w: 2.6 });
  }
  // ---- MINI: the crack through the butte (north-south, 2.4 m).
  const slots = [];
  {
    const a = { x: BUTTE.x + 1.5, z: BUTTE.z - BUTTE.rz * 1.55 }, b = { x: BUTTE.x - 1.5, z: BUTTE.z + BUTTE.rz * 1.55 };
    const ha = H(a.x, a.z), hb = H(b.x, b.z);
    forCellsSeg(a, b, 1.25, (i, t) => {
      if (roadMask[i] === 1 || roadMask[i] === 3) return;
      const h = ha + (hb - ha) * t;
      if (h < grid[i]) (grid[i] = h), (kindMap[i] = 8);
    });
    slots.push({ a, c: b, w: 1.2, ha, hc: hb });
  }
  // ---- adits: an opening at the cliff foot below, one in a rock knoll up
  // top, joined underground.
  const tunnels = [];
  for (const ad of ADITS) {
    const { a, b } = segs[ad.seg];
    const px = a.x + (b.x - a.x) * ad.t, pz = a.z + (b.z - a.z) * ad.t, L = Math.hypot(b.x - a.x, b.z - a.z);
    let nx = -(b.z - a.z) / L, nz = (b.x - a.x) / L;
    if (H0(px + nx * 12, pz + nz * 12) > H0(px - nx * 12, pz - nz * 12)) (nx = -nx), (nz = -nz); // (n: out toward the lower side)
    // The foot of the cliff: walk out from the line until the ground is low.
    let s = 0;
    while (s < 14 && H(px + nx * s, pz + nz * s) > LEVEL.low + 2.6) s += 0.5;
    const lowP = { x: px + nx * (s + 1.4), z: pz + nz * (s + 1.4), nx, nz };
    lowP.y = H(lowP.x + nx * 1.5, lowP.z + nz * 1.5);
    // The knoll: a rock mound behind the upper opening.
    const k = { x: ad.up.x - ad.face.x * 5, z: ad.up.z - ad.face.z * 5 };
    const yUp = H(ad.up.x, ad.up.z);
    for (let r = Math.floor(k.z - 12 + G); r <= Math.floor(k.z + 12 + G); r++)
      for (let c = Math.floor(k.x - 12 + G); c <= Math.floor(k.x + 12 + G); c++) {
        const x = cw(c), z = cw(r), d = Math.hypot((x - k.x) / 7.5, (z - k.z) / 6), i = gi(c, r);
        if (d > 1.15 || roadMask[i]) continue;
        const t = Math.min(1, (1.15 - d) / 0.35);
        grid[i] = Math.max(grid[i], yUp + 5.2 * (t < 0.6 ? t / 0.6 : 1) + (t >= 1 ? fbm(x / 4, z / 4) * 0.8 : 0));
        kindMap[i] = 9;
      }
    const upP = { x: ad.up.x + ad.face.x * 0.6, z: ad.up.z + ad.face.z * 0.6, nx: ad.face.x, nz: ad.face.z, y: yUp };
    tunnels.push({ id: tunnels.length, a: lowP, b: upP, length: Math.hypot(upP.x - lowP.x, upP.z - lowP.z) });
  }
  // ---- no traps (ground a car can reach but not drive out of is raised).
  fillTraps(grid, roadMask);
  return { grid, field, roadMask, kindMap, roadDist, sideOf, base, nodes, byName, edges, ramps, areas, steep, slots, tunnels, exits, segs, cliffDist, H, fbm, R, onRoadMask, wallK };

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
void CITY_HALF;
