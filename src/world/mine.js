// DESERT MINE (MAP 03), terrain phase 2: a natural desert mining canyon.
//
// The ground is one height map (1 m cells, game/jumps.js `field`): a mass
// of layered sandstone (mesas and buttes, in rough terraces) out of which
// the mine is carved: separate mining areas joined by dirt roads that wind
// along valley floors and up the canyon sides.
//
//   areas      the lower pit (the start, 0 m), the ore yard (east, 6 m),
//              the plateau yard in the middle (12 m), the north yard up on
//              the rim (17 m), smaller yards at junctions: wide open, a
//              little uneven, room for chases
//   roads      dirt haul roads between junctions (never a grid), of widths
//              by use; each rises and falls along its length (its own
//              profile), several ways between areas, loops, three gates
//   walls      the cut sides of the valleys: steep, their slope varying
//              along them (natural silhouettes), sandstone layers by height
//   trestles   wooden road bridges at different heights across valleys,
//              with roads underneath (real two-level crossings); their weak
//              bents knocked out bring a span down (game/overpass.js)
//   MONSTER    rocky chutes straight up between levels (about 1 in 2): only
//              the monster truck's `climb` takes them (game/jumps.js)
//   MINI       narrow cracks through the rock between two roads (2.4 m, the
//              mouths "minigap": only the mini fits); old adits reserved at
//              cliff feet for the underground passage (game/mine.js)
//   railways   mining railway lines reserved (on their own trestles over
//              the valleys, apart from the roads), drawn as placeholders
// Every car rides the height map; ground ahead steeper than the car climbs
// stops it (the cliffs: every car; the chutes: all but the monster).
import { KIND, CITY_HALF, mulberry32, randomSeed, rasterRoads, OVERPASS } from "./citygen.js";

export const MINE = Object.freeze({
  levels: Object.freeze([0, 6, 12, 17]), // the main areas' floors
  rock: 27, // the sandstone mass's mean height
  layer: 2.6, // sandstone layer thickness (terraced rock)
  wall: 1.6, // a valley side's mean slope (rise per metre)
  chute: 0.5, // a monster chute's slope
});
export const MINE_THEME = Object.freeze({ road: 0xa8794e, marking: 0xf3e2b8 });
const N = (CITY_HALF * 2) | 0;
const G = 150; // the height map reaches well past the map's edge
const GN = 2 * G;

// Smooth value noise (seeded), a few octaves, 0..1.
function noise2(R) {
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

// The layout: junctions (x, z, height), roads (with height bumps along
// them), areas, trestles. Hand-shaped (an asymmetric canyon); each run
// moves the junctions a little and changes the rock (seeded).
const NODES = {
  P: [0, 62, 0], PW: [-28, 74, 0], PE: [26, 76, 0.5], PN: [-6, 38, 1.5],
  WV1: [-58, 52, 4], BW: [-42, 22, 6], WV2: [-74, 8, 6], WG: [-96, 2, 6],
  WV3: [-66, -40, 11], TW: [-50, -14, 10], D: [-12, -8, 12], DE: [24, -16, 13],
  TE: [-6, -44, 15], NW: [-34, -66, 16], N: [6, -70, 17], NG: [6, -96, 17], NE: [46, -62, 17],
  BE: [30, 24, 5], OY: [58, 26, 6], E1: [52, -8, 10], E2: [80, -30, 13], EG: [96, -36, 14],
  SE1: [62, 74, 3], SE2: [90, 52, 5], MS: [-40, 92, 2],
};
// [a, b, width, bumps [t, dh] on the straight profile, bow (m): winding]
const ROADS = [
  ["P", "PW", 14], ["P", "PE", 14], ["P", "PN", 12],
  ["PW", "WV1", 12, [[0.5, 1.2]], 6], ["WV1", "BW", 10, [], -5], ["WV1", "WV2", 14, [[0.5, -2]], 8], ["BW", "WV2", 10, [[0.5, 2.5]], 4],
  ["WV2", "WG", 12, [[0.5, -1.5]]], ["WV2", "WV3", 13, [[0.35, -0.6], [0.7, 0.7]], -9], ["WV3", "TW", 10], ["WV3", "NW", 11, [[0.5, 0.8]], 6],
  ["PN", "D", 11, [], -4], ["D", "TE", 10, [], 4], ["TE", "N", 11], ["D", "DE", 11, [[0.5, -2.5]], 5],
  ["NW", "N", 14, [[0.5, 1]], -5], ["N", "NG", 12], ["N", "NE", 14, [[0.5, -1]], 4], ["DE", "NE", 10, [[0.5, 0.8]], -6],
  ["PE", "BE", 11, [[0.5, -1]], 5], ["PN", "BE", 10, [[0.5, 1.5]], -4], ["BE", "OY", 12], ["OY", "E1", 11, [[0.5, 0.5]], 6], ["E1", "DE", 10, [], -4],
  ["E1", "E2", 11, [[0.5, -1]], -5], ["E2", "EG", 12], ["E2", "NE", 10, [[0.5, 1]], 5],
  ["PE", "SE1", 13, [[0.5, 1.5]], -5], ["SE1", "SE2", 12, [[0.5, 2]], 6], ["SE2", "OY", 12, [[0.5, -1]], -5],
  ["PW", "MS", 10, [[0.5, 1]], 4], ["MS", "WV1", 9, [[0.5, 3]], -6], ["TW", "D", 10, [[0.5, 1.5]], 5],
];
// Areas: [node, radius, floor height] (irregular open yards).
const AREAS = [["P", 25, 0], ["OY", 19, 6], ["D", 15, 12], ["N", 22, 17], ["WV2", 12, 6], ["SE1", 11, 3], ["NE", 11, 17], ["WV3", 10, 11]];
// Trestles: [from, to, hump] (the deck rises this far over the line
// between its heads; roads pass underneath).
const TRESTLES = [["BW", "BE", 5.5], ["TW", "TE", 5], ["PN", "OY", 6.5]];
const GATES = [["NG", 0, -1, "NORTH GATE", "north"], ["WG", -1, 0, "WEST GATE", "west"], ["EG", 1, 0, "EAST GATE", "east"]];

export function buildMine(seed) {
  const R = mulberry32(seed);
  const fbm = noise2(R);
  // ---- junctions (a few metres of seeded jitter; gates on the edge).
  const nodes = [], byName = {};
  for (const [name, [x, z, h]] of Object.entries(NODES)) {
    const fixed = GATES.some((g) => g[0] === name);
    const n = { id: nodes.length, name, x: x + (fixed ? 0 : (R() - 0.5) * 5), z: z + (fixed ? 0 : (R() - 0.5) * 5), h };
    if (name === "WG") n.x = -96;
    if (name === "EG") n.x = 96;
    if (name === "NG") n.z = -96;
    nodes.push(n);
    byName[name] = n;
  }
  const edges = [];
  for (const [a, b, width, bumps = [], bend = 0] of ROADS) {
    const A = byName[a], B = byName[b];
    const L = Math.hypot(B.x - A.x, B.z - A.z), nx = -(B.z - A.z) / L, nz = (B.x - A.x) / L;
    const k = Math.max(4, Math.round(L / 5));
    const bow = bend * (0.8 + R() * 0.4);
    const pts = [];
    for (let i = 0; i <= k; i++) {
      const t = i / k, sw = Math.sin(Math.PI * t) * bow + Math.sin(2 * Math.PI * t) * bow * 0.25;
      pts.push({ x: A.x + (B.x - A.x) * t + nx * sw, z: A.z + (B.z - A.z) * t + nz * sw });
    }
    pts[0] = { x: A.x, z: A.z };
    pts[k] = { x: B.x, z: B.z };
    const bs = bumps.map(([tc, dh]) => [tc, dh * (0.8 + R() * 0.4)]);
    const prof = (t) => {
      let h = A.h + (B.h - A.h) * t;
      for (const [tc, dh] of bs) {
        const w = Math.max(0, 1 - Math.abs(t - tc) / Math.min(tc, 1 - tc));
        h += dh * w * w * (3 - 2 * w);
      }
      return h;
    };
    edges.push({ id: edges.length, a: A.id, b: B.id, kind: "road", curve: 0, width, pts, prof, ha: A.h, hb: B.h, names: [a, b] });
  }
  // ---- trestles: straight decks between two heads, a short straight
  // approach at each end along the deck's line.
  const trestles = [];
  for (const [a, b, hump] of TRESTLES) {
    const A = byName[a], B = byName[b];
    const L0 = Math.hypot(B.x - A.x, B.z - A.z), u = { x: (B.x - A.x) / L0, z: (B.z - A.z) / L0 };
    const F0 = { id: nodes.length, name: `${a}>`, x: A.x + u.x * 8, z: A.z + u.z * 8, h: A.h, foot: true };
    nodes.push(F0);
    const F1 = { id: nodes.length, name: `>${b}`, x: B.x - u.x * 8, z: B.z - u.z * 8, h: B.h, foot: true };
    nodes.push(F1);
    for (const [J, F] of [[A, F0], [F1, B]]) edges.push({ id: edges.length, a: J.id, b: F.id, kind: "road", curve: 0, width: 10, pts: [{ x: J.x, z: J.z }, { x: F.x, z: F.z }], prof: (t) => J.h + (F.h - J.h) * t, ha: J.h, hb: F.h, spur: true });
    const L = L0 - 16;
    const op = { pts: [{ x: F0.x, z: F0.z }, { x: F1.x, z: F1.z }], L, W: OVERPASS.W, H: hump, R: 11, a: { x: F0.x, z: F0.z }, u, n: { x: -u.z, z: u.x }, end: { x: F1.x, z: F1.z }, uEnd: u, groundWidth: 10, curved: false, destructible: true, style: "wood", base0: A.h, base1: B.h, junction: { x: (F0.x + F1.x) / 2, z: (F0.z + F1.z) / 2 }, pillars: [] };
    edges.push({ id: edges.length, a: F0.id, b: F1.id, kind: "overpass", curve: 0, width: OVERPASS.W, pts: op.pts.map((p) => ({ ...p })), op });
    trestles.push(op);
  }
  // ---- the height map: the sandstone mass, then every area, road and
  // trestle head carved down into it (the ground: the lowest of them).
  const grid = new Float32Array(GN * GN);
  const roadMask = new Uint8Array(GN * GN); // 1 road, 2 shoulder, 3 yard
  const kindMap = new Uint8Array(GN * GN); // 0 rock, 1 road, 2 shoulder, 3 yard, 7 chute, 8 crack
  const roadDist = new Float32Array(GN * GN).fill(Infinity); // to the nearest road's centre line
  const gi = (c, r) => r * GN + c;
  const cw = (c) => -G + c + 0.5;
  for (let r = 0; r < GN; r++)
    for (let c = 0; c < GN; c++) {
      const x = cw(c), z = cw(r);
      // Mesas and buttes: broad shapes in sandstone layers (flat-topped,
      // a steep step up to the next).
      const big = fbm(x / 70, z / 70, 3), mid = fbm(x / 26 + 40, z / 26 - 11, 2);
      let h = MINE.rock - 6 + big * 16 + mid * 6;
      const Ly = MINE.layer, q = Math.floor(h / Ly), f = h / Ly - q;
      h = (q + Math.min(1, f * 2.6) * 0.92) * Ly;
      grid[gi(c, r)] = h;
    }
  // The valley sides' slope, varying along them (silhouettes).
  const wallK = (x, z) => MINE.wall * (0.65 + 0.9 * fbm(x / 18 + 7, z / 18 + 3, 2));
  // Open yards first: an irregular blob each, a gently uneven floor.
  const areas = [];
  for (const [name, rad, h] of AREAS) {
    const n = byName[name];
    const ph = R() * 6.28, rr = rad * (0.9 + R() * 0.2);
    areas.push({ name, x: n.x, z: n.z, r: rr, h, ph });
    const reach = rr * 1.35 + 24;
    for (let r = Math.max(0, Math.floor(n.z - reach + G)); r <= Math.min(GN - 1, Math.floor(n.z + reach + G)); r++)
      for (let c = Math.max(0, Math.floor(n.x - reach + G)); c <= Math.min(GN - 1, Math.floor(n.x + reach + G)); c++) {
        const x = cw(c), z = cw(r), a = Math.atan2(z - n.z, x - n.x);
        const edge = rr * (1 + 0.18 * Math.sin(2 * a + ph) + 0.1 * Math.sin(3 * a + ph * 1.7) + 0.06 * Math.sin(5 * a + ph * 0.3));
        const d = Math.hypot(x - n.x, z - n.z), i = gi(c, r);
        const floor = h + (fbm(x / 11 + 3, z / 11 - 5, 2) - 0.5) * (name === "P" || name === "OY" ? 1.8 : 1.0) * Math.min(1, Math.max(0, d - 7) / 8);
        const g = d <= edge ? floor : floor + (d - edge) * wallK(x, z);
        if (g < grid[i]) {
          grid[i] = g;
          if (d <= edge) (roadMask[i] = 3), (kindMap[i] = 3);
        }
      }
  }
  // Roads: their surface at their own profile; their sides rising.
  const carvePoly = (pts, hAt, half, shoulder = 1.6, gully = false) => {
    const path = withLengths(pts);
    const reach = half + shoulder + 24;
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
        if (gully) {
          // (Only cutting rock that would stand up into the deck's way:
          // never deeper than needed, so no trench beside the roads.)
          const g = bd <= half ? h : h + (bd - half) * wallK(x, z);
          if (g < grid[i] && grid[i] > h + 1) grid[i] = Math.max(g, Math.min(grid[i], h + 1));
          continue;
        }
        if (bd <= half) {
          // (The road surface: where two roads overlap, the nearer one's.)
          if (bd >= roadDist[i]) continue;
          roadDist[i] = bd;
          grid[i] = h;
          roadMask[i] = 1;
          kindMap[i] = 1;
          continue;
        }
        if (roadMask[i] === 1) continue; // (another road's surface stays)
        const over = Math.max(0, bd - half - shoulder);
        const g = h + Math.min(shoulder, bd - half) * 0.15 + over * wallK(x, z);
        if (g < grid[i]) {
          grid[i] = g;
          if (!roadMask[i] && bd <= half + shoulder) (roadMask[i] = 2), (kindMap[i] = 2);
        }
      }
  };
  // Each trestle spans a valley: a gully along its line, dipping under the
  // deck and rising to its heads (never steeper than a road: a car that
  // drops in drives out), the roads crossing it on their own level.
  for (const op of trestles) {
    // (The gully's floor: the deck less 5 m of clearance in the middle,
    // the heads' level at the ends.)
    const floor = (t) => op.base0 + (op.base1 - op.base0) * t + Math.min(op.H - 5, 0) * Math.sin(Math.PI * t) - 0.5 * Math.sin(Math.PI * t);
    carvePoly([{ x: op.a.x - op.u.x * 4, z: op.a.z - op.u.z * 4 }, { x: op.end.x + op.u.x * 4, z: op.end.z + op.u.z * 4 }], floor, 7, 2, true);
  }
  for (const e of edges) if (e.kind === "road") carvePoly(e.pts, e.prof, e.width / 2);
  // Gates: their roads out past the map's edge through a canyon cut.
  const exits = [];
  for (const [name, dx, dz, label, id] of GATES) {
    const n = byName[name];
    carvePoly([{ x: n.x, z: n.z }, { x: n.x + dx * 60, z: n.z + dz * 60 }], () => n.h, 6, 1);
    exits.push({ id: `${id}-${Math.round(dx ? n.z : n.x)}`, name: label, dx, dz, x: dx ? dx * 140 : n.x, z: dz ? dz * 140 : n.z, anchor: { x: n.x, z: n.z }, level: n.h });
  }
  // Trestle heads: a level ledge round each foot.
  for (const op of trestles)
    for (const [p, h] of [[op.a, op.base0], [op.end, op.base1]]) carvePoly([{ x: p.x - op.u.x * 3, z: p.z - op.u.z * 3 }, { x: p.x + op.u.x * 3, z: p.z + op.u.z * 3 }], () => h, 6, 1);
  smoothRoads(grid, roadMask, 4);
  const field = { field: true, over: true, x: 0, z: 0, ux: 1, uz: 0, len: G, w: G, h: 60, grid, n: GN, half: G, hill: true, cliff: true, takeoff: 99 };
  const H = (x, z) => fieldAt(field, x, z);
  const isOpen = (x, z) => {
    const c = Math.floor(x + G), r = Math.floor(z + G);
    return c >= 0 && r >= 0 && c < GN && r < GN && roadMask[gi(c, r)] > 0;
  };
  // ---- trestle bents: every ~9 m along the high part, never on a road
  // or a yard below (roads run on under the deck).
  for (const op of trestles)
    for (let s = op.R + 3; s < op.L - op.R - 2; s += 1.5) {
      const x = op.a.x + op.u.x * s, z = op.a.z + op.u.z * s;
      if (op.pillars.length && s - op.pillars.at(-1).s < 8.5) continue;
      // (On a road below: no; on an open yard: yes, a bent stands there.)
      const onRd = (px, pz) => {
        const c = Math.floor(px + G), r = Math.floor(pz + G);
        return c >= 0 && r >= 0 && c < GN && r < GN && (roadMask[gi(c, r)] === 1 || roadMask[gi(c, r)] === 2);
      };
      if ([-3.5, 0, 3.5].some((o) => onRd(x + op.n.x * o, z + op.n.z * o))) continue;
      op.pillars.push({ x, z, w: 1.3, d: 1.3, s });
    }
  // ---- MONSTER chutes: straight rocky ramps up between two road / yard
  // points 4-9 m apart in height, about 1 in 2, over rock.
  const samples = [];
  for (const e of edges) if (!e.spur) for (const p of resample(e.pts, 3)) samples.push({ x: p.x, z: p.z, h: H(p.x, p.z), w: e.width / 2 + 1.6 });
  for (const a of areas)
    for (let k = 0; k < 10; k++) {
      const t = (k / 10) * 6.28;
      samples.push({ x: a.x + Math.cos(t) * a.r * 0.6, z: a.z + Math.sin(t) * a.r * 0.6, h: H(a.x + Math.cos(t) * a.r * 0.6, a.z + Math.sin(t) * a.r * 0.6), w: a.r * 0.4 });
    }
  const steep = [], slots = [];
  const segClear = (a, b, pad, fn) => {
    const L = Math.hypot(b.x - a.x, b.z - a.z);
    for (let s = pad; s <= L - pad; s += 1) {
      const x = a.x + ((b.x - a.x) * s) / L, z = a.z + ((b.z - a.z) * s) / L;
      if (!fn(x, z, s / L)) return false;
    }
    return true;
  };
  const order = samples.map((p, i) => ({ i, r: R() })).sort((p, q) => p.r - q.r).map((q) => samples[q.i]);
  for (const a of order) {
    if (steep.length >= 6) break;
    for (const b of samples) {
      const dh = b.h - a.h, L = Math.hypot(b.x - a.x, b.z - a.z), run = L - a.w - b.w;
      // (The rise between the two roads' edges: about 1 in 2.)
      if (dh < 3.5 || dh > 11 || run < 6 || dh / run < 0.42 || dh / run > 0.7) continue;
      if (steep.some((q) => Math.hypot(q.a.x - a.x, q.a.z - a.z) < 25)) continue;
      const ux = (b.x - a.x) / L, uz = (b.z - a.z) / L;
      const e0 = { x: a.x + ux * a.w, z: a.z + uz * a.w }, e1 = { x: b.x - ux * b.w, z: b.z - uz * b.w };
      if (!segClear(e0, e1, 1, (x, z, t) => H(x, z) > a.h + dh * t - 0.2)) continue;
      steep.push({ a: e0, b: e1, from: a.h, to: b.h, slope: dh / run, ux, uz });
      break;
    }
  }
  for (const q of steep)
    forCellsSeg({ x: q.a.x - q.ux * 1.5, z: q.a.z - q.uz * 1.5 }, { x: q.b.x + q.ux * 1.5, z: q.b.z + q.uz * 1.5 }, 3.4, (i, t0, d) => {
      const L2 = Math.hypot(q.b.x - q.a.x, q.b.z - q.a.z), t = Math.max(0, Math.min(1, (t0 * (L2 + 3) - 1.5) / L2));
      const h = q.from + (q.to - q.from) * t + (d > 2.5 ? (d - 2.5) * 2 : 0);
      if (roadMask[i] === 1 || roadMask[i] === 3) return;
      if (h < grid[i]) {
        grid[i] = h;
        if (d <= 2.5 && !roadMask[i]) kindMap[i] = 7;
      }
    });
  // ---- MINI cracks: 2.4 m through the rock between two road / yard
  // points about level with each other, 16-34 m apart.
  for (const a of order) {
    if (slots.length >= 3) break;
    for (const b of samples) {
      const dh = Math.abs(b.h - a.h), L = Math.hypot(b.x - a.x, b.z - a.z);
      if (dh > 4 || dh / L > 0.16 || L < 22 || L > 52) continue;
      if (slots.some((q) => Math.hypot(q.a.x - a.x, q.a.z - a.z) < 30) || steep.some((q) => Math.hypot(q.a.x - a.x, q.a.z - a.z) < 14)) continue;
      if (!segClear(a, b, 9, (x, z) => !isOpen(x, z) && H(x, z) > Math.max(a.h, b.h) + 3)) continue;
      slots.push({ a: { x: a.x, z: a.z }, c: { x: b.x, z: b.z }, w: 1.2, ha: a.h, hc: b.h });
      break;
    }
  }
  // ---- no traps: ground an ordinary car can get to (driving, or dropping
  // off an edge) but not drive out of again is filled up until it can.
  fillTraps(grid, roadMask);
  const obstacles = [];
  const roadCentre = [];
  for (const e of edges) if (e.kind === "road") for (const p of resample(e.pts, 1.5)) roadCentre.push({ x: p.x, z: p.z, w: e.width / 2 });
  const onRoad = (x, z, pad) => roadCentre.some((p) => Math.abs(p.x - x) < p.w + pad && Math.abs(p.z - z) < p.w + pad && Math.hypot(p.x - x, p.z - z) < p.w + pad);
  for (const q of slots.slice()) {
    forCellsSeg(q.a, q.c, 1.25, (i, t) => {
      const h = q.ha + (q.hc - q.ha) * t;
      if (roadMask[i] === 1 || roadMask[i] === 3) return;
      if (h < grid[i]) {
        grid[i] = h;
        if (!roadMask[i]) kindMap[i] = 8;
      }
    });
    // The mouths (where the crack leaves the open ground): only the MINI.
    const L = Math.hypot(q.c.x - q.a.x, q.c.z - q.a.z), ux = (q.c.x - q.a.x) / L, uz = (q.c.z - q.a.z) / L;
    let s0 = 0, s1 = L;
    for (let s = 0; s < L; s += 0.5) {
      if (!isOpen(q.a.x + ux * s, q.a.z + uz * s)) break;
      s0 = s;
    }
    for (let s = L; s > 0; s -= 0.5) {
      if (!isOpen(q.a.x + ux * s, q.a.z + uz * s)) break;
      s1 = s;
    }
    const mouths = [s0 + 2.2, s1 - 2.2].map((s) => ({ x: q.a.x + ux * s, z: q.a.z + uz * s, w: Math.abs(uz) * 3 + 0.6, d: Math.abs(ux) * 3 + 0.6, kind: "minigap", slot: true }));
    // (A mouth on a road would close it to the police: no such crack.)
    if (s1 - s0 < 6 || mouths.some((m) => onRoad(m.x, m.z, 0.6))) {
      slots.splice(slots.indexOf(q), 1);
      continue;
    }
    obstacles.push(...mouths);
  }
  // ---- adits (reserved for the MINI's underground passage): pairs of
  // cliff feet beside roads on different levels.
  const adits = [];
  {
    const feet = [];
    for (const e of edges) {
      if (e.spur) continue;
      const pts = resample(e.pts, 7);
      for (let k = 1; k < pts.length - 1; k++) {
        const p = pts[k], q = pts[k + 1];
        const L = Math.hypot(q.x - p.x, q.z - p.z) || 1, nx = -(q.z - p.z) / L, nz = (q.x - p.x) / L;
        for (const sd of [-1, 1]) {
          const o = e.width / 2 + 2.2, x = p.x + nx * sd * o, z = p.z + nz * sd * o, h = H(p.x, p.z);
          if (H(x + nx * sd * 2, z + nz * sd * 2) - h > 5 && !isOpen(x + nx * sd * 2, z + nz * sd * 2)) feet.push({ x, z, nx: -nx * sd, nz: -nz * sd, y: h, e: e.id });
        }
      }
    }
    const shuffled = feet.map((f) => ({ f, r: R() })).sort((p, q) => p.r - q.r).map((q) => q.f);
    for (const p of shuffled) {
      if (adits.length >= 3) break;
      const q = shuffled.find((f) => f.e !== p.e && Math.abs(f.y - p.y) >= 5 && Math.hypot(f.x - p.x, f.z - p.z) > 30 && Math.hypot(f.x - p.x, f.z - p.z) < 75);
      if (!q || adits.some((t) => Math.hypot(t.a.x - p.x, t.a.z - p.z) < 25 || Math.hypot(t.b.x - q.x, t.b.z - q.z) < 25)) continue;
      adits.push({ id: adits.length, a: p, b: q, length: Math.hypot(q.x - p.x, q.z - p.z), reserved: true });
    }
  }
  // ---- railways (reserved): mining lines high across the valleys between
  // rock shoulders, apart from the roads.
  const railways = [];
  for (const [ax, az, bx, bz] of [[-84, 88, 78, 94], [-98, -62, -24, -100], [92, 6, 70, -92]]) {
    const L = Math.hypot(bx - ax, bz - az), n = Math.ceil(L / 4);
    const hA = H(ax, az), hB = H(bx, bz), pts = [];
    for (let k = 0; k <= n; k++) {
      const t = k / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t;
      pts.push({ x, z, y: Math.max(H(x, z) + 0.3, hA + (hB - hA) * t) });
    }
    railways.push({ pts, reserved: true });
  }
  // Abutments: the trestle ramp ends (ground cars cannot drive into them).
  for (const op of trestles)
    for (const end of [0, 1]) {
      const sg = end ? -1 : 1, o = end ? op.end : op.a;
      for (let s = 5; s <= op.R; s += 2)
        for (let lat = -op.W / 2 + 1; lat <= op.W / 2 - 1; lat += 2) {
          const x = o.x + op.u.x * s * sg + op.n.x * lat, z = o.z + op.u.z * s * sg + op.n.z * lat;
          // (Never on a road that runs by: it stays open.)
          if (onRoad(x, z, 4) || nodes.some((nd) => !nd.foot && Math.hypot(nd.x - x, nd.z - z) < 12)) continue;
          obstacles.push({ x, z, w: 2, d: 2, kind: "abutment", yMax: (end ? op.base1 : op.base0) + 2.5 });
        }
    }
  // ---- the graph and raster the shared systems use.
  const graphNodes = nodes.map(({ id, x, z, foot }) => ({ id, x, z, foot, ring: false }));
  const graphEdges = edges.map(({ prof, names, ...e }) => ({ ...e }));
  for (const e of exits) graphEdges.push({ id: graphEdges.length, kind: "exit", width: 11, pts: [{ ...e.anchor }, { x: e.anchor.x + e.dx * 18, z: e.anchor.z + e.dz * 18 }], a: null, b: null });
  const graph = { nodes: graphNodes, edges: graphEdges };
  const { kind, near } = rasterRoads(graph, exits);
  const surf = new Uint8Array(N * N);
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) surf[r * N + c] = kindMap[gi(c + (G - CITY_HALF), r + (G - CITY_HALF))];
  const start = { x: byName.P.x, z: byName.P.z + 4, angle: 0, along: { x: 0, z: -1 } };
  return {
    id: "mine",
    seed,
    procedural: true,
    modular: true,
    mine: true,
    theme: MINE_THEME,
    buildings: [],
    parks: [],
    obstacles,
    lots: [],
    plazas: [],
    markets: [],
    flyers: [],
    stations: [],
    trees: [],
    alleys: [],
    miniPassages: [],
    exits,
    overpasses: trestles,
    graph,
    streetProps: [],
    parking: [],
    start,
    counts: { roads: edges.filter((e) => !e.spur).length, areas: areas.length, trestles: trestles.length, steep: steep.length, slots: slots.length, adits: adits.length, railways: railways.length, bents: trestles.map((o) => o.pillars.length) },
    areas,
    locations: {},
    features: [],
    yards: [],
    arches: [],
    mounds: [field],
    steepRamps: steep,
    slots,
    // (The adits work already: the automatic passage, game/mine.js.)
    tunnels: adits.map((t) => ({ id: t.id, a: { x: t.a.x, z: t.a.z, nx: t.a.nx, nz: t.a.nz, y: t.a.y }, b: { x: t.b.x, z: t.b.z, nx: t.b.nx, nz: t.b.nz, y: t.b.y }, length: t.length })),
    adits,
    railways,
    rocks: [],
    roughMap: { grid: roadMask, n: GN, half: G },
    terrain: { surf, N, field: true, mesh: true, kind: kindMap, n: GN, half: G },
    ground: { x0: -CITY_HALF, x1: CITY_HALF, z0: -CITY_HALF, z1: CITY_HALF },
    raster: { kind, near, N, CELL: 1, half: CITY_HALF },
  };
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
function fillTraps(grid, mask) {
  const climb = 0.33, n = GN, total = n * n;
  for (let round = 0; round < 12; round++) {
    // Forward: reachable from the roads.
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
    // Backward: can drive (or drop) back to a road.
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
      // A hollow: up towards its neighbours that lead out.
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
            if (mask[j] && Math.abs(grid[j] - grid[i]) < 2.5) (sum += grid[j]), n++;
          }
        next[i] = sum / n;
      }
    grid.set(next);
  }
}
function withLengths(pts) {
  const out = [{ ...pts[0], s: 0 }];
  for (let k = 1; k < pts.length; k++) out.push({ ...pts[k], s: out[k - 1].s + Math.hypot(pts[k].x - pts[k - 1].x, pts[k].z - pts[k - 1].z) });
  out.total = out.at(-1).s || 1;
  return out;
}
function resample(pts, step) {
  const out = [];
  for (let k = 1; k < pts.length; k++) {
    const a = pts[k - 1], b = pts[k], L = Math.hypot(b.x - a.x, b.z - a.z), n = Math.max(1, Math.ceil(L / step));
    for (let i = k === 1 ? 0 : 1; i <= n; i++) out.push({ x: a.x + ((b.x - a.x) * i) / n, z: a.z + ((b.z - a.z) * i) / n });
  }
  return out;
}
function fieldAt(m, x, z) {
  const g = m.grid, n = m.n, fx = x + m.half - 0.5, fz = z + m.half - 0.5;
  const c = Math.max(0, Math.min(n - 2, Math.floor(fx))), r = Math.max(0, Math.min(n - 2, Math.floor(fz)));
  const u = Math.max(0, Math.min(1, fx - c)), v = Math.max(0, Math.min(1, fz - r)), i = r * n + c;
  return (g[i] * (1 - u) + g[i + 1] * u) * (1 - v) + (g[i + n] * (1 - u) + g[i + n + 1] * u) * v;
}

// Checks that make the mine drivable (a failed one is regenerated).
export function validateMine(L) {
  const problems = [];
  const adj = new Map(L.graph.nodes.map((n) => [n.id, []]));
  for (const e of L.graph.edges) if (e.a != null && e.kind === "road") (adj.get(e.a).push(e.b), adj.get(e.b).push(e.a));
  const seen = new Set([0]), st = [0];
  while (st.length) for (const m of adj.get(st.pop())) if (!seen.has(m)) seen.add(m), st.push(m);
  if (seen.size !== L.graph.nodes.length) problems.push(`roads not connected (${seen.size}/${L.graph.nodes.length})`);
  const f = L.mounds[0], hAt = (x, z) => fieldAt(f, x, z);
  for (const e of L.graph.edges) {
    if (e.kind !== "road") continue;
    const pts = resample(e.pts, 1);
    for (let k = 1; k < pts.length; k++) {
      const d = Math.hypot(pts[k].x - pts[k - 1].x, pts[k].z - pts[k - 1].z) || 1;
      const g = Math.abs(hAt(pts[k].x, pts[k].z) - hAt(pts[k - 1].x, pts[k - 1].z)) / d;
      if (g > 0.3) {
        problems.push(`road ${e.id} too steep at ${pts[k].x.toFixed(0)},${pts[k].z.toFixed(0)} (${g.toFixed(2)})`);
        break;
      }
    }
  }
  // Trestles: clear over the ground under the deck (4.2 m at least where
  // it is not on its own ramp).
  for (const op of L.overpasses)
    for (let s = op.R; s <= op.L - op.R; s += 1) {
      const x = op.a.x + op.u.x * s, z = op.a.z + op.u.z * s;
      const deck = op.base0 + (op.base1 - op.base0) * (s / op.L) + op.H;
      const gap = deck - hAt(x, z);
      if (gap < 4.2) {
        problems.push(`trestle low over ground at ${x.toFixed(0)},${z.toFixed(0)} (${gap.toFixed(1)})`);
        break;
      }
    }
  if (hAt(L.start.x, L.start.z) > 1.2) problems.push("start not in the pit");
  if (L.exits.length < 3) problems.push("exits");
  return { ok: problems.length === 0, problems };
}

export function generateMine(seed = randomSeed()) {
  const tried = [];
  for (let attempt = 0; attempt < 10; attempt++) {
    const s = (seed + attempt * 7919) >>> 0;
    const L = buildMine(s);
    const v = validateMine(L);
    if (v.ok) {
      L.seed = seed;
      L.mapSeed = s;
      L.attempts = attempt + 1;
      return L;
    }
    tried.push({ seed: s, problems: v.problems.slice(0, 4) });
  }
  throw new Error(`No valid mine for seed ${seed}: ${JSON.stringify(tried.slice(-2))}`);
}
void KIND;
