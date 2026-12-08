// Procedural city (core recovery pass: a module city). A new, playable
// layout for every run, from a seed (the same seed always gives the same
// city, so a bad map can be replayed: ?seed=1234). The result has the
// shape of world/layout.js plus a road graph, so physics (axis-aligned
// boxes), the renderer, the police and the facility locations all work:
//
//   road graph   a straight lattice (5 x 5 blocks of 33-40 m, a ring road,
//                one wide avenue each way); one to three pairs of blocks
//                merged into long blocks (T-junctions, a straight alley
//                where the street was); an elevated road along an avenue,
//                straight over two junctions or curving onto the other
//                avenue
//   modules      the facility modules of the last stable build, placed
//                whole: the gas station, the basketball court, the
//                fountain park and the gas depot each take a block (spread
//                over the city); two themed parks; the rest are building
//                blocks: continuous rows edge to edge along every street
//                (no recesses or slots), shopfronts on every street face,
//                a low drive-through hall in some (a shortcut)
//   edge         the strip past the ring road holds the yard sites
//                (parking, car wash, construction, market, café, depot,
//                plaza, billboard corners) with buildings past the edge
//                behind some; a visible wall along the edge, open only at
//                the four exit gates (a boom, down until the escape)
//
// Every generated city is checked (validateCity) and regenerated from the
// next derived seed if it fails: connected roads, clearance, alleys open
// at both ends, every facility placed, spawns and exits on the road, no
// closed pockets.
import { CONFIG } from "../game/config.js";
import { setLocations } from "../preview/locations/layout-consts.js";
import { locationSolids, locationTrees } from "../preview/locations/layout.js";
import { depotFlyers } from "../preview/locations/gasdepot.js";
import { parkPlan } from "../preview/locations/plan.js";
import { sitePlan } from "../preview/locations/sites.js";
import { assignBrands } from "./brands.js";
import { dinerPlan } from "../preview/locations/diner.js";
import { bigsitePlan } from "../preview/locations/bigsite.js";
import { hillStreets } from "../preview/locations/dunes.js";
import { yardPlan } from "../preview/locations/yard.js";
import { funparkPlan } from "../preview/locations/funpark.js";
import { composition as drawComposition, RANGES } from "./composition.js";
import { playableProblems } from "./reach.js";

// (A seeded Fisher-Yates shuffle, in place: the same order on every JS
// engine - a sort with a random comparator is engine-dependent, so the
// same seed gave a different map in the browser and in Node.)
function shuffle(a, R) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(R() * (i + 1));
    const t = a[i];
    a[i] = a[j];
    a[j] = t;
  }
  return a;
}

export const CITY_HALF = 108; // city edge (|x|, |z|)
export const RING = 90; // ring road centre line
const CELL = 1; // raster cell, m
// The raster frame (half size): downtown's 108 m unless a map's generator
// sets its own for the duration of its build (rasterFrame; PORT CITY).
let HALF = CITY_HALF;
let N = (CITY_HALF * 2) / CELL;
export function rasterFrame(half = CITY_HALF) {
  HALF = half;
  N = Math.round((half * 2) / CELL);
}
const SIDEWALK = 2.4;
export const ALLEY_WIDTH = 6;

export function mulberry32(a) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const randomSeed = () => (Math.random() * 2 ** 31) >>> 0;

// Distance from point to segment, and the parameter along it.
function segDist(px, pz, ax, az, bx, bz) {
  const vx = bx - ax, vz = bz - az, l2 = vx * vx + vz * vz || 1;
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / l2));
  return Math.hypot(ax + vx * t - px, az + vz * t - pz);
}
export function polyDist(px, pz, pts) {
  let d = Infinity;
  for (let i = 1; i < pts.length; i++) d = Math.min(d, segDist(px, pz, pts[i - 1].x, pts[i - 1].z, pts[i].x, pts[i].z));
  return d;
}

// ------------------------------------------------------------ road graph --
// Lines of the lattice (core recovery pass): 4 or 5 blocks across, each
// 33-47 m centre to centre, so every block is a clean rectangle 21-36 m
// kerb to kerb: big enough for a whole facility module (20 x 20 m, the
// downtown block the gas station, court, fountain park and depot were
// built and tuned for) or two continuous rows of buildings. At least one
// inner line has 39 m+ either side (room for an elevated road's ramps).
// (Map diversity pass) The steps vary per map: `roomy` long steps of
// 39-41 m (elevated-road room; 1-3), a `split` step of 44-49 m cut in two
// by a narrow lane (dense maps: two small blocks), `count` 4 steps instead
// of 5 (open maps: long blocks), the rest 31.5-46 m with a per-map spread.
// Returns the lines and the indexes of the narrow lane lines.
function moduleLines(R, { roomy = 2, split = false, count = 5, spread = 0.07 } = {}) {
  const span = 2 * RING;
  for (let tries = 0; tries < 30; tries++) {
    const steps = Array(count).fill(0);
    const gap = R() < 0.5 ? 1 : 2;
    const r = Math.floor(R() * (count - gap));
    const roomyAt = new Set([r, r + gap]);
    const order = shuffle(steps.map((_, k) => k), R);
    if (roomy >= 3) roomyAt.add(order.find((k) => !roomyAt.has(k)));
    if (roomy <= 1) roomyAt.delete(r + gap);
    for (const k of roomyAt) steps[k] = 39 + R() * 2;
    let splitAt = -1;
    if (split) {
      const c = order.filter((k) => !roomyAt.has(k));
      splitAt = c[Math.floor(R() * c.length)];
      steps[splitAt] = 42 + R() * 4;
    }
    const free = steps.map((v, k) => (v ? -1 : k)).filter((k) => k >= 0);
    const rest = span - steps.reduce((a, v) => a + v, 0);
    const p = free.map(() => 1 - spread + R() * 2 * spread), sum = p.reduce((a, v) => a + v, 0);
    free.forEach((k, i) => (steps[k] = (p[i] / sum) * rest));
    if (free.some((k) => steps[k] < 31 || steps[k] > (count === 4 ? 56 : 46))) continue;
    const out = [-RING], narrow = [];
    steps.forEach((v, k) => {
      if (k === splitAt) {
        out.push(Math.round((out.at(-1) + v / 2) * 2) / 2);
        narrow.push(out.length - 1);
      }
      out.push(Math.round((out.at(-1) + (k === splitAt ? v / 2 : v)) * 2) / 2);
    });
    out[out.length - 1] = RING;
    return { lines: out, narrow };
  }
  return moduleLines(R, {});
}
// The map's structural knobs from its composition weights.
export function structureOf(comp, R) {
  const c = comp || { elevated: 0.5, hill: 0.5, dense: 0.4, open: 0.4 };
  const axes = [{}, {}];
  const both = R() < 0.5;
  // Elevated: room for more ramps (a third long step on one axis).
  if (c.elevated > 0.7) axes[both ? 0 : 1].roomy = 3;
  // Dense: a narrow lane splits a block row (one axis, sometimes both;
  // that axis keeps one long step).
  const splitP = c.dense > 0.75 ? 1 : c.dense > 0.5 ? 0.65 : 0.15;
  const splitOn = (k) => Object.assign(axes[k], { split: true, roomy: 1 });
  if (R() < splitP) splitOn(both ? 1 : 0);
  if (c.dense > 0.75 && R() < 0.5) splitOn(both ? 0 : 1);
  // Open: one axis of four long steps (no split there).
  if (c.open > 0.72 && R() < 0.7) {
    const k = axes[0].split ? 1 : axes[1].split ? 0 : Math.floor(R() * 2);
    if (!axes[k].split) Object.assign(axes[k], { count: 4, roomy: Math.min(axes[k].roomy || 2, 2) });
  }
  for (const a of axes) a.spread = 0.04 + R() * 0.12 + c.open * 0.06;
  const opsTarget = c.elevated < 0.3 ? (R() < 0.5 ? 0 : 1) : c.elevated < 0.55 ? 1 : c.elevated < 0.75 ? 1 + (R() < 0.55 ? 1 : 0) : 2 + (R() < 0.4 ? 1 : 0);
  return {
    axes,
    avenues: [1 + (c.elevated > 0.6 || (c.open > 0.7 && R() < 0.5) ? 1 : 0), 1 + (c.elevated > 0.8 && R() < 0.6 ? 1 : 0)],
    widths: c.dense > 0.65 ? [9.5, 10, 10, 11] : c.open > 0.65 ? [11, 12, 12, 13] : [10, 11, 11, 12],
    avenueW: c.open > 0.7 ? pick(R, [14, 15, 16]) : 14,
    lanes: Math.min(2, Math.floor(R() * (1 + c.dense * 2.2))), // single-lane streets (7.5 m)
    // (c.relaxed: the generator's last retries - a merged block and a
    // plaza fewer, so every facility finds a block.)
    merges: Math.max(0, Math.min(5, Math.round(0.4 + R() * 2 + c.open * 2.6 - c.dense * 0.8)) - (c.relaxed ? 2 : 0)),
    overpasses: opsTarget,
    opH: () => Math.round((4.8 + c.elevated * 0.8 + R() * 0.5) * 10) / 10,
    greens: c.open > 0.7 && !c.relaxed ? 3 : c.dense > 0.75 ? 1 : 2,
    plazas: Math.max(0, Math.min(3, Math.floor((c.open - 0.35) * 6 * (0.6 + R() * 0.4))) - (c.relaxed ? 1 : 0)),
    hMul: Math.round((0.9 + c.dense * 0.35 - c.open * 0.15) * 100) / 100,
    minis: 4 + Math.round(c.dense * 3),
    hills: Math.max(1, Math.round(1 + c.hill * 5.5 + (R() - 0.5))),
    hScale: Math.round((0.85 + c.hill * 0.35) * 100) / 100,
  };
}
export function roadGraph(R, st = structureOf(null, R)) {
  const mx = moduleLines(R, st.axes[0]), mz = moduleLines(R, st.axes[1]);
  const xs = mx.lines, zs = mz.lines;
  const I = xs.length, J = zs.length;
  const roomy = (l) => {
    for (let i = 1; i < l.length - 1; i++) if (l[i] - l[i - 1] >= 39 && l[i + 1] - l[i] >= 39) return i;
    return -1;
  };
  const rx = roomy(xs), rz = roomy(zs);
  // Avenues (straight, wide), not on the roomy lines themselves, so a
  // roomy junction lies on an avenue (overpass room).
  const pickLine = (n, avoid) => {
    for (let k = 0; k < 10; k++) {
      const i = 1 + Math.floor(R() * (n - 2));
      if (i !== avoid) return i;
    }
    return 1 + Math.floor(R() * (n - 2));
  };
  // One or two avenues per axis (never a narrow lane line, not side by
  // side).
  const avenuesOn = (n, avoid, narrow, want) => {
    const out = [];
    for (let k = 0; k < 40 && out.length < want; k++) {
      const i = out.length ? 1 + Math.floor(R() * (n - 2)) : pickLine(n, avoid);
      if (narrow.includes(i) || out.some((q) => Math.abs(q - i) < 2)) continue;
      out.push(i);
    }
    if (!out.length) for (let i = 1; i < n - 1; i++) if (!narrow.includes(i)) { out.push(i); break; }
    return out;
  };
  const avX = avenuesOn(I, rx, mx.narrow, st.avenues[0]), avZ = avenuesOn(J, rz, mz.narrow, st.avenues[1]);
  const ia = avX[0], ja = avZ[0];
  // One width per line (a block side is one straight kerb): wide avenues,
  // standard streets, single-lane streets (7.5 m) and the narrow lanes of
  // a split block row (7 m).
  const lineW = (n, avs, narrow) => Array.from({ length: n }, (_, i) => (i === 0 || i === n - 1 ? 11 : avs.includes(i) ? st.avenueW : narrow.includes(i) ? 7 : pick(R, st.widths)));
  const wx = lineW(I, avX, mx.narrow), wz = lineW(J, avZ, mz.narrow);
  {
    const inner = shuffle([...wx.map((w, i) => ["x", i, w]), ...wz.map((w, j) => ["z", j, w])].filter(([ax, i, w]) => i > 0 && i < (ax === "x" ? I : J) - 1 && w < 14 && w > 7), R);
    for (const [ax, i] of inner.slice(0, st.lanes)) (ax === "x" ? wx : wz)[i] = 7.5;
  }
  const nodes = [];
  const at = (i, j) => nodes[i * J + j];
  for (let i = 0; i < I; i++)
    for (let j = 0; j < J; j++) nodes.push({ id: nodes.length, i, j, x: xs[i], z: zs[j], ring: i === 0 || i === I - 1 || j === 0 || j === J - 1 });
  const edges = [];
  const addEdge = (a, b, o) => edges.push({ id: edges.length, a: a.id, b: b.id, kind: "road", curve: 0, ...o });
  for (let i = 0; i < I; i++)
    for (let j = 0; j < J; j++) {
      const n = at(i, j);
      if (i < I - 1) addEdge(n, at(i + 1, j), { width: wz[j], ring: j === 0 || j === J - 1, avenue: avZ.includes(j), cell: [i, j, "h"], ...(wz[j] < 8 ? { narrow: true } : {}) });
      if (j < J - 1) addEdge(n, at(i, j + 1), { width: wx[i], ring: i === 0 || i === I - 1, avenue: avX.includes(i), cell: [i, j, "v"], ...(wx[i] < 8 ? { narrow: true } : {}) });
    }
  // Merge a few pairs of blocks (one inner street segment removed: two
  // T-junctions and a long block, which gets a straight alley where the
  // street was). A block merges once at most; the network stays one.
  const alive = new Set(edges.map((e) => e.id));
  const keep = new Set();
  const keepAt = [...avX.map((i) => [i, rz]), ...avZ.map((j) => [rx, j]), ...avX.flatMap((i) => avZ.map((j) => [i, j]))];
  for (const [i, j] of keepAt) if (i > 0 && j > 0 && i < I - 1 && j < J - 1) for (const e of edges) if (e.a === at(i, j).id || e.b === at(i, j).id) keep.add(e.id);
  const merged = new Set(), removed = [];
  const target = st.merges;
  // (Every map needs eight facility blocks, 20.5-31 m kerb to kerb: a
  // merge never takes the count of such blocks below twelve.)
  const cellFits = (i, j) => {
    const w = xs[i + 1] - xs[i] - (wx[i] + wx[i + 1]) / 2, d = zs[j + 1] - zs[j] - (wz[j] + wz[j + 1]) / 2;
    return w >= 20.5 && d >= 20.5 && w <= 31 && d <= 31;
  };
  let fitting = 0;
  for (let i = 0; i < I - 1; i++) for (let j = 0; j < J - 1; j++) if (cellFits(i, j)) fitting++;
  for (const e of shuffle(edges.filter((e) => !e.ring && !e.avenue && !keep.has(e.id)), R)) {
    if (removed.length >= target) break;
    const [i, j, dir] = e.cell;
    // The two blocks either side of the segment.
    const cells = dir === "h" ? [[i, j - 1], [i, j]] : [[i - 1, j], [i, j]];
    if (cells.some(([p, q]) => merged.has(`${p},${q}`))) continue;
    const lose = cells.filter(([p, q]) => cellFits(p, q)).length;
    if (fitting - lose < 12) continue;
    alive.delete(e.id);
    if (!connected(nodes, edges.filter((x) => alive.has(x.id)))) {
      alive.add(e.id);
      continue;
    }
    for (const [p, q] of cells) merged.add(`${p},${q}`);
    fitting -= lose;
    removed.push({ cells, dir, line: dir === "h" ? zs[j] : xs[i], width: dir === "h" ? wz[j] : wx[i] });
  }
  const list = edges.filter((e) => alive.has(e.id));
  list.forEach((e, k) => (e.id = k));
  for (const e of list) e.pts = polyline(nodes[e.a], nodes[e.b], 0);
  const overpasses = placeOverpasses(nodes, list, R, { I, J, avX, avZ, at, count: st.overpasses, opH: st.opH });
  list.forEach((e, k) => (e.id = k));
  return { nodes, edges: list, xs, zs, removed, overpasses, overpass: overpasses[0] || null, avenues: { x: avX, z: avZ }, narrow: { x: mx.narrow, z: mz.narrow } };
}

// The blocks of the lattice: rectangles (two cells for a merged pair),
// each with its kerb rectangle (inside the widest road on every side).
export function latticeBlocks(graph) {
  const { xs, zs, removed, edges } = graph;
  const I = xs.length - 1, J = zs.length - 1;
  const owner = new Map();
  const blocks = [];
  for (const r of removed) {
    const [[i0, j0], [i1, j1]] = r.cells;
    const b = { i0: Math.min(i0, i1), i1: Math.max(i0, i1), j0: Math.min(j0, j1), j1: Math.max(j0, j1), alley: r };
    blocks.push(b);
    for (const [p, q] of r.cells) owner.set(`${p},${q}`, b);
  }
  for (let i = 0; i < I; i++) for (let j = 0; j < J; j++) if (!owner.has(`${i},${j}`)) blocks.push({ i0: i, i1: i, j0: j, j1: j, alley: null });
  // Widest road along a side (x = const or z = const) over a span.
  const sideW = (axis, v, lo, hi) => {
    let w = 0;
    for (const e of edges) {
      if (e.kind !== "road") continue;
      const a = e.pts[0], b = e.pts.at(-1);
      if (axis === "x" ? Math.abs(a.x - v) > 0.01 || Math.abs(b.x - v) > 0.01 : Math.abs(a.z - v) > 0.01 || Math.abs(b.z - v) > 0.01) continue;
      const s0 = Math.min(axis === "x" ? a.z : a.x, axis === "x" ? b.z : b.x), s1 = Math.max(axis === "x" ? a.z : a.x, axis === "x" ? b.z : b.x);
      if (s1 <= lo + 0.5 || s0 >= hi - 0.5) continue;
      w = Math.max(w, e.width);
    }
    return w || 10;
  };
  for (const b of blocks) {
    const x0 = xs[b.i0], x1 = xs[b.i1 + 1], z0 = zs[b.j0], z1 = zs[b.j1 + 1];
    b.kx0 = x0 + sideW("x", x0, z0, z1) / 2;
    b.kx1 = x1 - sideW("x", x1, z0, z1) / 2;
    b.kz0 = z0 + sideW("z", z0, x0, x1) / 2;
    b.kz1 = z1 - sideW("z", z1, x0, x1) / 2;
    b.cx = (b.kx0 + b.kx1) / 2;
    b.cz = (b.kz0 + b.kz1) / 2;
    b.w = b.kx1 - b.kx0;
    b.d = b.kz1 - b.kz0;
  }
  return blocks;
}

// Elevated road (map quality pass): a real elevated roadway above an
// avenue, 2-3 blocks long. Ramps (28 m, eased at both ends) rise from the
// middle of the avenue, which is 18 m wide so ground traffic keeps a lane
// each side of a ramp; the deck (5.2 m up) crosses two or more junctions,
// or turns on a 16 m curve at the avenue crossing onto the other avenue.
// The streets underneath keep running (the avenue under the deck too).
// Pillars stand in the avenue's median, never in a crossing street.
export const OVERPASS = Object.freeze({ H: 5.2, R: 28, W: 8.6, solidFrom: 0.7, clear: 3.6, rc: 16, pillarStep: 12 });
const ease = (t) => t * t * (3 - 2 * t);
// s at which an eased ramp reaches height h.
function rampAt(h, H = OVERPASS.H, Rr = OVERPASS.R) {
  let lo = 0, hi = 1;
  for (let k = 0; k < 30; k++) {
    const m = (lo + hi) / 2;
    if (ease(m) * H < h) lo = m;
    else hi = m;
  }
  return lo * Rr;
}
// Ramp length for a deck height (the same steepness as the 5.2 m deck,
// give or take).
export const rampLength = (H) => Math.round(OVERPASS.R + (H - OVERPASS.H) * 4);
// Elevated roads (map diversity pass): `count` of them (0-3), each its own
// deck height, on any avenue or round any avenue crossing, never touching
// another (decks and ramps apart).
export function placeOverpasses(nodes, edges, R, { I, J, avX, avZ, at, count, opH, straightOnly = false, minLen = 80, accept = null }) {
  const made = [];
  const dist = (p, q) => Math.hypot(p.x - q.x, p.z - q.z);
  const apart = (c) => made.every((op) => c.pts.every((p) => polyDist(p.x, p.z, op.pts) > op.W + 8) && op.pts.every((p) => polyDist(p.x, p.z, c.pts) > op.W + 8));
  const hasSeg = (seg) => edges.some((q) => q.kind === "road" && ((q.a === seg.a.id && q.b === seg.b.id) || (q.a === seg.b.id && q.b === seg.a.id)));
  for (let k = 0; k < count; k++) {
    const H = opH ? opH() : OVERPASS.H;
    let cands = [];
    for (const ia of avX) for (const ja of avZ) cands.push(...overpassCands(nodes, edges, { I, J, ia, ja, at, H }));
    // (Straight ones along each avenue are listed once per crossing.)
    const seen = new Set();
    cands = cands.filter((c) => {
      const key = c.pts.map((p) => `${p.x.toFixed(1)},${p.z.toFixed(1)}`).join("|");
      if (seen.has(key)) return false;
      seen.add(key);
      // (80 m at least, deck and both ramps.)
      const len = c.pts.reduce((a, p, k) => (k ? a + dist(c.pts[k - 1], p) : 0), 0);
      return apart(c) && c.feet.every(([, seg]) => hasSeg(seg)) && dist(c.pts[0], c.pts.at(-1)) > 8 && len >= minLen && (!accept || accept(c));
    });
    if (!cands.length) break;
    const curved = straightOnly ? [] : cands.filter((c) => c.curved), straight = cands.filter((c) => !c.curved);
    const pool = curved.length && (R() < 0.5 || !straight.length) ? curved : straight;
    if (!pool.length) break;
    const c = pool[Math.floor(R() * pool.length)];
    made.push(makeOverpass(nodes, edges, c, null, H));
  }
  return made;
}
function overpassCands(nodes, edges, { I, J, ia, ja, at, H }) {
  const RL = rampLength(H);
  const inc = (n) => edges.filter((e) => e.a === n.id || e.b === n.id);
  const crossW = (n) => Math.max(8, ...inc(n).filter((e) => !e.avenue).map((e) => e.width), ...(inc(n).filter((e) => e.avenue).length > 2 ? [18] : []));
  const lineV = Array.from({ length: J }, (_, j) => at(ia, j)), lineH = Array.from({ length: I }, (_, i) => at(i, ja));
  const clearH = rampAt(OVERPASS.clear, H, RL);
  const need = (n) => clearH + crossW(n) / 2 + 1.2; // foot -> first junction centre (3.6 m up at the crossing street's kerb, and a little)
  const dist = (p, q) => Math.hypot(p.x - q.x, p.z - q.z);
  const dir = (p, q) => ({ x: (q.x - p.x) / dist(p, q), z: (q.z - p.z) / dist(p, q) });
  // The segment of an avenue line a point lies in, if it keeps clear of
  // the junctions at its ends.
  const segOf = (line, p) => {
    for (let k = 0; k < line.length - 1; k++) {
      const a = line[k], b = line[k + 1], L = dist(a, b), u = dir(a, b);
      const t = (p.x - a.x) * u.x + (p.z - a.z) * u.z;
      const off = Math.abs((p.x - a.x) * u.z - (p.z - a.z) * u.x);
      if (off < 0.5 && t >= 0 && t <= L) return dist(p, a) >= 9.5 && dist(p, b) >= 9.5 ? { k, a, b } : null;
    }
    return null;
  };
  const cands = [];
  // Straight, across 2-3 junctions.
  for (const line of [lineV, lineH])
    for (let t1 = 0; t1 < line.length - 1; t1++)
      for (let t2 = t1 + 2; t2 < Math.min(line.length - 1, t1 + 5); t2++) {
        const J1 = line[t1 + 1], J2 = line[t2], u = dir(line[t1], line[t1 + 1]);
        const F1 = { x: J1.x - u.x * need(J1), z: J1.z - u.z * need(J1) }, F2 = { x: J2.x + u.x * need(J2), z: J2.z + u.z * need(J2) };
        const s1 = segOf(line, F1), s2 = segOf(line, F2);
        if (s1 && s2 && s1.k === t1 && s2.k === t2) cands.push({ pts: [F1, F2], feet: [[line, s1], [line, s2]], curved: false });
      }
  // Curved: along one avenue, round the avenue crossing, along the other.
  const C = at(ia, ja), iC = ja, jC = ia;
  for (const da of [-1, 1])
    for (const db of [-1, 1]) {
      const A = lineV, B = lineH;
      const aPrev = A[iC - da], bNext = B[jC + db];
      if (!aPrev || !bNext) continue;
      const uA = dir(aPrev, C), uB = dir(C, bNext);
      let F1 = null, F2 = null, s1 = null, s2 = null;
      for (let d = RL + OVERPASS.rc + 4; d < RL + OVERPASS.rc + 40 && !s1; d += 2) {
        const p = { x: C.x - uA.x * d, z: C.z - uA.z * d };
        const seg = segOf(A, p);
        // Junctions between the foot and the crossing are passed high.
        const ok = seg && A.every((n) => {
          const t = (n.x - p.x) * uA.x + (n.z - p.z) * uA.z;
          return t <= 0 || t >= d - 0.1 || t >= need(n);
        });
        if (ok) (F1 = p), (s1 = seg);
      }
      for (let d = RL + OVERPASS.rc + 4; d < RL + OVERPASS.rc + 40 && !s2; d += 2) {
        const p = { x: C.x + uB.x * d, z: C.z + uB.z * d };
        const seg = segOf(B, p);
        const ok = seg && B.every((n) => {
          const t = (p.x - n.x) * uB.x + (p.z - n.z) * uB.z;
          return t <= 0 || t >= d - 0.1 || t >= need(n);
        });
        if (ok) (F2 = p), (s2 = seg);
      }
      if (!F1 || !F2) continue;
      // Quarter circle from the first avenue onto the second.
      const rc = OVERPASS.rc, O = { x: C.x - uA.x * rc + uB.x * rc, z: C.z - uA.z * rc + uB.z * rc };
      const arc = [];
      for (let k = 0; k <= 10; k++) {
        const ph = (k / 10) * (Math.PI / 2);
        arc.push({ x: O.x + (-uB.x * Math.cos(ph) + uA.x * Math.sin(ph)) * rc, z: O.z + (-uB.z * Math.cos(ph) + uA.z * Math.sin(ph)) * rc });
      }
      cands.push({ pts: [F1, ...arc, F2], feet: [[A, s1], [B, s2]], curved: true });
    }
  // (A ramp's length plus a flat top: the deck needs both ramps.)
  return cands.filter((c) => {
    let L = 0;
    for (let k = 1; k < c.pts.length; k++) L += Math.hypot(c.pts[k].x - c.pts[k - 1].x, c.pts[k].z - c.pts[k - 1].z);
    return L >= 2 * RL + 6;
  });
}
// Build the elevated road along candidate c ({ pts, feet: [[line, seg],
// [line, seg]], curved }) into the graph: its feet split the avenue
// segments they stand in, avenues under it widen to 18 m, pillars go in
// the median. (Exported: PORT CITY lays its stone viaduct with it.)
export function makeOverpass(nodes, edges, c, style = null, H = OVERPASS.H) {
  const RL = H === OVERPASS.H ? OVERPASS.R : rampLength(H);
  const inc = (n) => edges.filter((e) => e.a === n.id || e.b === n.id);
  const crossW = (n) => Math.max(8, ...inc(n).filter((e) => !e.avenue).map((e) => e.width), ...(inc(n).filter((e) => e.avenue).length > 2 ? [18] : []));
  const clearH = rampAt(OVERPASS.clear, H, RL);
  const dist = (p, q) => Math.hypot(p.x - q.x, p.z - q.z);
  const dir = (p, q) => ({ x: (q.x - p.x) / dist(p, q), z: (q.z - p.z) / dist(p, q) });
  // Ramp feet become junctions on the avenue (the ground street carries
  // on through; traffic can take the ramp).
  const feet = c.pts.length ? [c.pts[0], c.pts.at(-1)] : [];
  const footNodes = feet.map((p, k) => {
    const [line, seg] = c.feet[k];
    const F = { id: nodes.length, x: p.x, z: p.z, foot: true };
    nodes.push(F);
    const e = edges.find((q) => (q.a === seg.a.id && q.b === seg.b.id) || (q.a === seg.b.id && q.b === seg.a.id));
    const [P, Q] = e.a === seg.a.id ? [seg.a, seg.b] : [seg.b, seg.a];
    edges.splice(edges.indexOf(e), 1);
    const mk = (u, v) => ({ ...e, id: -1, a: u.id, b: v.id, pts: [{ x: u.x, z: u.z }, { x: v.x, z: v.z }] });
    edges.push(mk(P, F), mk(F, Q));
    return F;
  });
  // Under the elevated road the avenue is 18 m wide (a lane each side of
  // a ramp or a pillar); elsewhere avenues stay 14 m.
  for (const e of edges)
    if (e.avenue && e.kind === "road") {
      const m = { x: (e.pts[0].x + e.pts.at(-1).x) / 2, z: (e.pts[0].z + e.pts.at(-1).z) / 2 };
      if (polyDist(m.x, m.z, c.pts) < 1 || footNodes.some((f) => f.id === e.a || f.id === e.b)) e.width = 18;
    }
  // The polyline, its length and directions at the ends.
  let L = 0;
  for (let k = 1; k < c.pts.length; k++) L += dist(c.pts[k - 1], c.pts[k]);
  const u = dir(c.pts[0], c.pts[1]), uEnd = dir(c.pts.at(-2), c.pts.at(-1));
  const op = { pts: c.pts, L, W: OVERPASS.W, H, R: RL, a: { ...c.pts[0] }, u, n: { x: -u.z, z: u.x }, end: { ...c.pts.at(-1) }, uEnd, groundWidth: 18, curved: c.curved, destructible: false, ...(style ? { style } : {}) };
  {
    // Middle point (where a collapse would centre; collapse is off).
    let acc = 0;
    for (let k = 1; k < c.pts.length; k++) {
      const d = dist(c.pts[k - 1], c.pts[k]);
      if (acc + d >= L / 2) {
        const t = (L / 2 - acc) / d;
        op.junction = { x: c.pts[k - 1].x + (c.pts[k].x - c.pts[k - 1].x) * t, z: c.pts[k - 1].z + (c.pts[k].z - c.pts[k - 1].z) * t };
        break;
      }
      acc += d;
    }
  }
  // Pillars in the median every ~12 m under the high part, never inside a
  // junction or a crossing street.
  op.pillars = [];
  const cum = [0];
  for (let k = 1; k < c.pts.length; k++) cum.push(cum[k - 1] + dist(c.pts[k - 1], c.pts[k]));
  const at2 = (s) => {
    let k = 1;
    while (k < c.pts.length - 1 && cum[k] < s) k++;
    const t = (s - cum[k - 1]) / (cum[k] - cum[k - 1] || 1);
    return { x: c.pts[k - 1].x + (c.pts[k].x - c.pts[k - 1].x) * t, z: c.pts[k - 1].z + (c.pts[k].z - c.pts[k - 1].z) * t };
  };
  const roads = edges.filter((e) => e.kind === "road");
  for (let s = clearH + 3; s < L - clearH - 3; s += 2) {
    if (op.pillars.length && s - op.pillars.at(-1).s < 9) continue;
    const p = at2(s);
    if (nodes.some((n) => !n.foot && dist(n, p) < crossW(n) / 2 + 3)) continue;
    if (roads.some((e) => !e.avenue && polyDist(p.x, p.z, e.pts) < e.width / 2 + 1.5)) continue;
    // Only in an avenue's median (not on the curve over a junction).
    if (!roads.some((e) => e.avenue && polyDist(p.x, p.z, e.pts) < 0.8)) continue;
    op.pillars.push({ x: p.x, z: p.z, w: 1.3, d: 1.3, s });
  }
  edges.push({ id: -1, a: footNodes[0].id, b: footNodes[1].id, kind: "overpass", curve: 0, width: OVERPASS.W, pts: c.pts.map((p) => ({ ...p })), op });
  return op;
}
// Height of the elevated road `s` metres along it (eased ramps).
// (DESERT MINE's trestles stand on terraces: base0 at the start, base1 at
// the end, the deck rising evenly between; other maps: 0.)
export function overpassBase(op, s) {
  const b0 = op.base0 || 0, b1 = op.base1 ?? b0;
  return b0 + (b1 - b0) * Math.max(0, Math.min(1, s / op.L));
}
export function overpassHeight(op, s) {
  const b = overpassBase(op, s);
  if (s <= 0 || s >= op.L) return b;
  if (s < op.R) return b + op.H * ease(s / op.R);
  if (s > op.L - op.R) return b + op.H * ease((op.L - s) / op.R);
  return b + op.H;
}
// The part of each ramp a ground car cannot drive under (from 0.7 m up to
// 3.6 m), as axis-aligned boxes (ramps rise along an avenue). Only the
// ramp's own width: the avenue's lanes either side stay open.
export function rampSolids(op) {
  const s0 = rampAt(OVERPASS.solidFrom, op.H, op.R), s1 = rampAt(OVERPASS.clear, op.H, op.R);
  const out = [];
  for (const [p, u] of [[op.a, op.u], [op.end, { x: -op.uEnd.x, z: -op.uEnd.z }]]) {
    const cx = p.x + u.x * (s0 + s1) / 2, cz = p.z + u.z * (s0 + s1) / 2;
    const along = s1 - s0, across = op.W + 0.4;
    const alongX = Math.abs(u.x) > 0.5;
    out.push({ x: cx, z: cz, w: alongX ? along : across, d: alongX ? across : along, kind: "ramp" });
  }
  return out;
}
function pick(R, arr) {
  return arr[Math.floor(R() * arr.length)];
}
function connected(nodes, edges) {
  const adj = new Map(nodes.map((n) => [n.id, []]));
  for (const e of edges) {
    adj.get(e.a).push(e.b);
    adj.get(e.b).push(e.a);
  }
  const seen = new Set([nodes[0].id]), stack = [nodes[0].id];
  while (stack.length) for (const m of adj.get(stack.pop())) if (!seen.has(m)) seen.add(m), stack.push(m);
  return seen.size === nodes.length;
}
// A straight edge, or a quadratic bend with its control point pushed
// sideways by `curve` metres.
function polyline(a, b, curve) {
  if (!curve) return [{ x: a.x, z: a.z }, { x: b.x, z: b.z }];
  const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2, len = Math.hypot(b.x - a.x, b.z - a.z);
  const nx = -(b.z - a.z) / len, nz = (b.x - a.x) / len;
  const cx = mx + nx * curve * 2, cz = mz + nz * curve * 2; // control point (peak = curve)
  const pts = [];
  const n = Math.max(6, Math.ceil(len / 4));
  for (let k = 0; k <= n; k++) {
    const t = k / n, u = 1 - t;
    pts.push({ x: u * u * a.x + 2 * u * t * cx + t * t * b.x, z: u * u * a.z + 2 * u * t * cz + t * t * b.z });
  }
  return pts;
}

// ---------------------------------------------------------------- raster --
// kind: 0 land, 1 road, 2 sidewalk, 3 alley, 4 open lot (park, car park,
// plaza, petrol station), 5 building, 6 outside the city
const LAND = 0, ROAD = 1, WALK = 2, ALLEY = 3, LOT = 4, BUILT = 5;
// Open lots by type (all count as open ground).
export const KIND = Object.freeze({ LAND, ROAD, WALK, ALLEY, LOT, BUILT, OUT: 6, PARK: 7, PARKING: 8, PLAZA: 9, GAS: 10 });
const isOpen = (k) => k === ROAD || k === WALK || k === ALLEY || k === LOT || k >= 7;
const cellOf = (v) => Math.floor((v + HALF) / CELL);
const worldOf = (c) => -HALF + (c + 0.5) * CELL;

export function rasterRoads(graph, exits) {
  const kind = new Uint8Array(N * N);
  const near = new Float32Array(N * N).fill(Infinity); // to the nearest road centre minus half width
  const stamp = (pts, width) => {
    for (let k = 1; k < pts.length; k++) {
      const a = pts[k - 1], b = pts[k], pad = width / 2 + SIDEWALK + 1;
      const c0 = Math.max(0, cellOf(Math.min(a.x, b.x) - pad)), c1 = Math.min(N - 1, cellOf(Math.max(a.x, b.x) + pad));
      const r0 = Math.max(0, cellOf(Math.min(a.z, b.z) - pad)), r1 = Math.min(N - 1, cellOf(Math.max(a.z, b.z) + pad));
      for (let r = r0; r <= r1; r++)
        for (let c = c0; c <= c1; c++) {
          const d = segDist(worldOf(c), worldOf(r), a.x, a.z, b.x, b.z) - width / 2;
          const i = r * N + c;
          if (d < near[i]) near[i] = d;
        }
    }
  };
  for (const e of graph.edges) stamp(e.pts, e.width);
  // Junctions: a disc as wide as the widest road there (rounded corners).
  for (const n of graph.nodes) {
    const w = Math.max(0, ...graph.edges.filter((e) => e.a === n.id || e.b === n.id).map((e) => e.width));
    if (w) stamp([{ x: n.x, z: n.z }, { x: n.x + 0.01, z: n.z }], w + 2);
  }
  for (const e of exits) stamp([e.anchor, { x: e.anchor.x + e.dx * 30, z: e.anchor.z + e.dz * 30 }], 11);
  for (let i = 0; i < N * N; i++) kind[i] = near[i] <= 0 ? ROAD : near[i] <= SIDEWALK ? WALK : LAND;
  return { kind, near };
}

function components(kind, value) {
  const comp = new Int32Array(N * N).fill(-1);
  const out = [];
  for (let s = 0; s < N * N; s++) {
    if (kind[s] !== value || comp[s] >= 0) continue;
    const id = out.length, cells = [s];
    comp[s] = id;
    for (let k = 0; k < cells.length; k++) {
      const i = cells[k], r = (i / N) | 0, c = i % N;
      for (const j of [c > 0 ? i - 1 : -1, c < N - 1 ? i + 1 : -1, r > 0 ? i - N : -1, r < N - 1 ? i + N : -1])
        if (j >= 0 && kind[j] === value && comp[j] < 0) {
          comp[j] = id;
          cells.push(j);
        }
    }
    let c0 = N, c1 = 0, r0 = N, r1 = 0, sx = 0, sz = 0;
    for (const i of cells) {
      const r = (i / N) | 0, c = i % N;
      c0 = Math.min(c0, c); c1 = Math.max(c1, c); r0 = Math.min(r0, r); r1 = Math.max(r1, r);
      sx += worldOf(c); sz += worldOf(r);
    }
    out.push({ id, cells, area: cells.length * CELL * CELL, c0, c1, r0, r1, cx: sx / cells.length, cz: sz / cells.length });
  }
  return { comp, list: out };
}

// Largest axis-aligned rectangle of cells in a set (maximal rectangle in
// a histogram), within the component's bounding box.
function largestRect(inSet, c0, c1, r0, r1) {
  const w = c1 - c0 + 1, h = new Int32Array(w);
  let best = { area: 0 };
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) h[c - c0] = inSet(r, c) ? h[c - c0] + 1 : 0;
    const stack = [];
    for (let k = 0; k <= w; k++) {
      const v = k < w ? h[k] : 0;
      let start = k;
      while (stack.length && stack.at(-1)[1] >= v) {
        const [s, hv] = stack.pop();
        if (hv * (k - s) > best.area) best = { area: hv * (k - s), c0: c0 + s, c1: c0 + k - 1, r0: r - hv + 1, r1: r };
        start = s;
      }
      stack.push([start, v]);
    }
  }
  return best;
}
const rectWorld = (q) => ({
  x: (worldOf(q.c0) + worldOf(q.c1)) / 2,
  z: (worldOf(q.r0) + worldOf(q.r1)) / 2,
  w: (q.c1 - q.c0 + 1) * CELL,
  d: (q.r1 - q.r0 + 1) * CELL,
});

// --------------------------------------------------------------- the city --
// The facility modules of the last stable build (the locations), placed
// whole into the lattice: four landmark blocks, themed parks, building
// blocks; the outer strip between the ring road and the city edge holds
// the yard sites (parking, car wash, construction, market, café, depot,
// plaza), with buildings past the edge behind some of them.
export const MODULE = 12; // raster: a facility module draws its own ground
const LANDMARKS = ["gas", "court", "park", "gasDepot"];
const YARD_BASE = ["parking", "carwash", "construction", "market", "cafe", "depot", "plaza"];
// The rest, weighted to the sites with vehicles (car parks, building
// sites, depots: more to wreck and blow up).
const YARD_MORE = ["parking", "parking", "construction", "depot", "parking", "market", "construction", "cafe", "depot", "parking", "carwash", "construction", "market", "depot", "cafe", "carwash", "plaza"];
const EDGE_MID = 101.75; // middle of the 95.5..108 strip
export function buildCity(seed, comp = null) {
  const R = mulberry32(seed);
  const st = structureOf(comp, R);
  const graph = roadGraph(R, st);
  // Exits: one gate per side, on a ring junction where a street meets the
  // ring, away from the corners.
  const exits = [];
  const sides = [
    { name: "NORTH GATE", id: "north", dx: 0, dz: -1, test: (n) => n.z === -RING },
    { name: "SOUTH GATE", id: "south", dx: 0, dz: 1, test: (n) => n.z === RING },
    { name: "WEST GATE", id: "west", dx: -1, dz: 0, test: (n) => n.x === -RING },
    { name: "EAST GATE", id: "east", dx: 1, dz: 0, test: (n) => n.x === RING },
  ];
  for (const s of sides) {
    const cands = graph.nodes.filter((n) => s.test(n) && Math.abs(s.dx ? n.z : n.x) < RING - 20 && graph.edges.filter((e) => e.a === n.id || e.b === n.id).length >= 3);
    if (!cands.length) continue;
    const n = cands[Math.floor(R() * cands.length)];
    exits.push({ id: `${s.id}-${Math.round(s.dx ? n.z : n.x)}`, name: s.name, dx: s.dx, dz: s.dz, x: s.dx ? s.dx * 140 : n.x, z: s.dz ? s.dz * 140 : n.z, anchor: { x: n.x, z: n.z } });
  }
  const { kind, near } = rasterRoads(graph, exits);
  const ramps = graph.overpasses.flatMap((op) => rampSolids(op));
  for (const q of ramps)
    for (let r = cellOf(q.z - q.d / 2); r <= cellOf(q.z + q.d / 2 - 0.01); r++)
      for (let c = cellOf(q.x - q.w / 2); c <= cellOf(q.x + q.w / 2 - 0.01); c++) if (r >= 0 && c >= 0 && r < N && c < N) kind[r * N + c] = 11;
  // Outside the city; the outer strip (past the ring road's kerb) is yard
  // ground at road level.
  const KERB = RING + 5.5;
  for (let r = 0; r < N; r++)
    for (let c = 0; c < N; c++) {
      const x = worldOf(c), z = worldOf(r), m = Math.max(Math.abs(x), Math.abs(z)), i = r * N + c;
      if (m > CITY_HALF - 0.5) kind[i] = 6;
      else if (m > KERB && kind[i] !== ROAD) kind[i] = KIND.PARKING;
    }
  const blocks = latticeBlocks(graph);
  const cellsIn = (x0, x1, z0, z1, fn) => {
    // Cells whose centre lies inside the rectangle.
    const lo = (v) => Math.max(0, Math.ceil((v + CITY_HALF) / CELL - 0.5)), hi = (v) => Math.min(N - 1, Math.floor((v + CITY_HALF) / CELL - 0.5));
    for (let r = lo(z0 + 0.01); r <= hi(z1 - 0.01); r++) for (let c = lo(x0 + 0.01); c <= hi(x1 - 0.01); c++) fn(r * N + c, worldOf(c), worldOf(r));
  };
  // ---- block types: four landmark modules, spread out; themed parks.
  const fits = (b, lo = 20.5, hi = 31) => !b.alley && b.w >= lo && b.d >= lo && b.w <= hi && b.d <= hi;
  const free = shuffle(blocks.slice(), R);
  const taken = [];
  const spreadPick = (ok) => {
    const c = free.filter(ok);
    if (!c.length) return null;
    // The candidate farthest from the blocks already chosen (a little
    // randomness so the same lattice does not always give the same map).
    // Any block at least ~55 m from the others will do (not always the
    // corners): spacing capped, plus a random share.
    const score = (b) => (taken.length ? Math.min(55, ...taken.map((t) => Math.hypot(t.cx - b.cx, t.cz - b.cz))) : 0) + R() * 30;
    const best = c.reduce((a, b) => (score(b) > score(a) ? b : a));
    free.splice(free.indexOf(best), 1);
    taken.push(best);
    return best;
  };
  const loc = {};
  for (const name of LANDMARKS) {
    const b = spreadPick((x) => fits(x));
    if (!b) return { failed: `no block for the ${name}` };
    b.type = name;
    loc[name] = { x: b.cx, z: b.cz };
  }
  setLocations(loc);
  // Destruction pass: a restaurant plaza block in every city.
  const specials = [];
  {
    const b = spreadPick((x) => fits(x));
    if (!b) return { failed: "no block for the restaurant plaza" };
    b.type = "diner";
    specials.push(b);
  }
  // ...and a large construction site with jump ramps (a long block if
  // there is one free: longer run-up and landing).
  {
    const b = spreadPick((x) => fits(x, 20.5, 31) && Math.max(x.w, x.d) >= 24) || spreadPick((x) => fits(x));
    if (!b) return { failed: "no block for the construction site" };
    b.type = "bigsite";
    specials.push(b);
  }
  // Casual pass: a container logistics yard (a long block if there is one)
  // and a small amusement park in every city.
  for (const kind of ["containers", "funpark"]) {
    const b = (kind === "containers" && spreadPick((x) => fits(x) && Math.max(x.w, x.d) >= 24)) || spreadPick((x) => fits(x));
    if (!b) return { failed: `no block for the ${kind}` };
    b.type = kind;
    specials.push(b);
  }
  const parks = [], trees = [];
  for (let k = 0; k < st.greens; k++) {
    const b = spreadPick((x) => fits(x, 20.5, 40));
    if (!b) break;
    b.type = "green";
  }
  // Open maps: a few blocks left as open paved squares (trees, no
  // buildings): wide sight lines, room to swerve.
  for (let k = 0; k < st.plazas; k++) {
    const b = spreadPick((x) => !x.alley && x.w >= 18 && x.d >= 18);
    if (!b) break;
    b.type = "square";
  }
  for (const b of free) b.type = "built";
  // ---- raster and contents per block.
  const buildings = [], alleys = [], arches = [], specialFeatures = [], mounds = [];
  const counts = { landmark: 0, park: 0, built: 0, alley: 0, shortcut: 0, diner: 0 };
  const narrowSpots = [];
  for (const b of blocks) {
    const S = SIDEWALK;
    if (b.type === "bigsite") {
      counts.bigsite = (counts.bigsite || 0) + 1;
      cellsIn(b.kx0, b.kx1, b.kz0, b.kz1, (i) => kind[i] === LAND && (kind[i] = MODULE));
      const plan = bigsitePlan(b, R);
      mounds.push(...plan.mounds);
      specialFeatures.push(plan.feature);
      continue;
    }
    if (b.type === "containers" || b.type === "funpark") {
      counts[b.type] = (counts[b.type] || 0) + 1;
      cellsIn(b.kx0, b.kx1, b.kz0, b.kz1, (i) => kind[i] === LAND && (kind[i] = MODULE));
      const plan = b.type === "containers" ? yardPlan(b, R) : funparkPlan(b, R);
      specialFeatures.push(plan.feature);
      continue;
    }
    if (b.type === "diner") {
      counts.diner++;
      cellsIn(b.kx0, b.kx1, b.kz0, b.kz1, (i) => kind[i] === LAND && (kind[i] = MODULE));
      const plan = dinerPlan(b, R);
      buildings.push(...plan.buildings);
      arches.push(...plan.arches);
      specialFeatures.push(plan.feature);
      continue;
    }
    if (LANDMARKS.includes(b.type)) {
      counts.landmark++;
      // The module's own 20 x 20 m ground; any margin round it is paving.
      cellsIn(b.kx0, b.kx1, b.kz0, b.kz1, (i, x, z) => {
        if (kind[i] === ROAD || kind[i] === 11) return;
        if (Math.abs(x - b.cx) < 10 && Math.abs(z - b.cz) < 10) kind[i] = MODULE;
        else if (kind[i] === LAND) kind[i] = KIND.PLAZA;
      });
      continue;
    }
    if (b.type === "square") {
      counts.square = (counts.square || 0) + 1;
      cellsIn(b.kx0 + S, b.kx1 - S, b.kz0 + S, b.kz1 - S, (i) => kind[i] === LAND && (kind[i] = KIND.PLAZA));
      for (let x = b.kx0 + S + 4; x <= b.kx1 - S - 4; x += 9) for (let z = b.kz0 + S + 4; z <= b.kz1 - S - 4; z += 9) if (Math.abs(x - b.cx) > 3 || Math.abs(z - b.cz) > 3) trees.push({ x, z });
      continue;
    }
    if (b.type === "green") {
      counts.park++;
      cellsIn(b.kx0 + S, b.kx1 - S, b.kz0 + S, b.kz1 - S, (i) => kind[i] === LAND && (kind[i] = KIND.PARK));
      parks.push({ x: b.cx, z: b.cz, w: b.w - 2 * S, d: b.d - 2 * S, area: (b.w - 2 * S) * (b.d - 2 * S), rects: [{ x: b.cx, z: b.cz, w: b.w - 2 * S, d: b.d - 2 * S }] });
      for (const sx of [-6, 6]) for (const sz of [-6, 6]) trees.push({ x: b.cx + sx, z: b.cz + sz });
      continue;
    }
    counts.built++;
    const commercial = Math.hypot(b.cx, b.cz) < 52 || R() < 0.3;
    const district = commercial ? "commercial" : "residential";
    const zone = { x0: b.kx0 + S, x1: b.kx1 - S, z0: b.kz0 + S, z1: b.kz1 - S };
    const zones = [];
    if (b.alley) {
      // A straight 6 m alley where the removed street ran, open at both
      // ends onto the pavement; a row of buildings either side.
      counts.alley++;
      const h = b.alley.dir === "h", v = b.alley.line, A = ALLEY_WIDTH / 2;
      const pts = h ? [{ x: b.kx0, z: v }, { x: b.kx1, z: v }] : [{ x: v, z: b.kz0 }, { x: v, z: b.kz1 }];
      alleys.push({ pts });
      cellsIn(h ? b.kx0 : v - A, h ? b.kx1 : v + A, h ? v - A : b.kz0, h ? v + A : b.kz1, (i) => kind[i] !== ROAD && (kind[i] = ALLEY));
      if (h) zones.push({ ...zone, z1: v - A }, { ...zone, z0: v + A });
      else zones.push({ ...zone, x1: v - A }, { ...zone, x0: v + A });
    } else zones.push(zone);
    const shortcut = !b.alley && R() < 0.85;
    for (const z of zones) {
      const from = buildings.length;
      if (packZone(z, R, buildings, { district, shortcut, hMul: st.hMul })) counts.shortcut++;
      // (Two rows back to back, street to street: a mini passage could go
      // between two of its columns.)
      else if (z.z1 - z.z0 < 23) narrowSpots.push({ z, made: buildings.slice(from) });
      // (The same across a thin zone the other way: a passage running
      // east-west. Open maps have few thin zones either way.)
      else if (z.x1 - z.x0 < 23) narrowSpots.push({ z, made: buildings.slice(from), t: true });
    }
  }
  const passages = cutMiniPassages(narrowSpots, seed, st.minis);
  for (const b of buildings) cellsIn(b.x - b.w / 2, b.x + b.w / 2, b.z - b.d / 2, b.z + b.d / 2, (i) => kind[i] !== ROAD && kind[i] !== ALLEY && (kind[i] = BUILT));
  // Street faces of each building (next to pavement, road, alley or lot).
  const open = (x, z) => {
    const c = cellOf(x), r = cellOf(z);
    if (c < 0 || r < 0 || c >= N || r >= N) return false;
    return isOpen(kind[r * N + c]);
  };
  for (const b of buildings) {
    const probe = (fx, fz) => {
      let hit = 0, n = 0;
      const span = fx ? b.d : b.w;
      for (let s = -span / 2 + 0.5; s <= span / 2 - 0.5; s += 1) {
        n++;
        const x = b.x + (fx ? fx * (b.w / 2 + 0.6) : s), z = b.z + (fz ? fz * (b.d / 2 + 0.6) : s);
        if (open(x, z)) hit++;
      }
      return n > 0 && hit / n > 0.5;
    };
    b.street = [probe(0, 1), probe(0, -1), probe(1, 0), probe(-1, 0)]; // +z, -z, +x, -x
    const st = b.street;
    b.through = st[0] && st[1] && b.d <= 18 ? "z" : st[2] && st[3] && b.w <= 18 ? "x" : null;
    b.destructible = !!(b.destructible && b.through);
  }
  // (The mini passages paved as alleys, after the street faces: a 1.9 m
  // gap is no shopping street.)
  for (const q of passages) cellsIn(q.x0, q.x1, q.z0, q.z1, (i) => kind[i] !== ROAD && (kind[i] = ALLEY));
  // ---- the outer strip: yard sites between the corners and the exits.
  const segs = [], stripItems = [], stripFlyers = [];
  for (const [axis, s] of [["x", -1], ["x", 1], ["z", -1], ["z", 1]]) {
    const ex = exits.find((e) => (axis === "x" ? e.dz === s : e.dx === s));
    const cut = ex ? (axis === "x" ? ex.anchor.x : ex.anchor.z) : null;
    const spans = cut == null ? [[-KERB, KERB]] : [[-KERB, cut - 8.5], [cut + 8.5, KERB]];
    for (const [lo, hi] of spans) {
      const n = Math.floor((hi - lo + 1) / 24.5);
      if (n < 1) continue;
      const gap = (hi - lo - 19 * n) / (n + 1);
      for (let k = 0; k < n; k++) {
        const c = lo + gap * (k + 1) + 19 * k + 9.5;
        segs.push(axis === "x" ? { x: c, z: s * EDGE_MID, along: "x", out: [0, s] } : { x: s * EDGE_MID, z: c, along: "z", out: [s, 0] });
      }
      // Between the sites: a lamp, a bench, a bin and a planter (all
      // breakable, none solid), a news stand now and then.
      if (gap >= 3.5)
        for (let k = 0; k <= n; k++) {
          const c = lo + gap * k + 19 * k + gap / 2;
          const at = (u, v) => (axis === "x" ? { x: c + u, z: s * (EDGE_MID + v) } : { x: s * (EDGE_MID + v), z: c + u });
          const ry = axis === "x" ? (s > 0 ? Math.PI : 0) : s > 0 ? -Math.PI / 2 : Math.PI / 2;
          const it = (kind, u, v, r = 0) => stripItems.push({ kind, ...at(u, v), y: 0.05, ry: ry + r });
          it("lampPole", 0, 4.6);
          it("bench", 0, 1.6);
          it("bin", gap > 5 ? 1.6 : 0.9, 0.4);
          it("planter", 0, -1.4, Math.PI / 2);
          if (R() < 0.5) stripFlyers.push({ kind: "newsStand", ...at(-1.2, -0.2), y: 0.05, ry });
        }
    }
  }
  const more = shuffle(YARD_MORE.slice(), R);
  const kinds = [...YARD_BASE, ...more, ...more].slice(0, segs.length);
  shuffle(kinds, R);
  segs.forEach((g, i) => (g.kind = kinds[i]));
  const yards = sitePlan(segs, kinds, true);
  // Buildings just past the edge behind some of the sites (scenery: the
  // rim reads as more city, not a wall of grass).
  const PER = { parking: "garage", carwash: "wash", construction: "frame" };
  for (const y of yards) if (y.kind !== "corner" && R() < 0.45) y.perimeter = PER[y.kind] || "shops";
  // ---- solids: the landmarks, park features, yards, the edge wall.
  const obstacles = [...ramps, ...locationSolids()];
  trees.push(...locationTrees());
  const features = [...parkPlan(parks, 0.4), ...specialFeatures];
  features.push({ kind: "gasdepot", items: [], vehicles: [], flyers: depotFlyers(), solids: [] });
  features.push({ kind: "strip", items: stripItems, vehicles: [], flyers: stripFlyers, solids: [] });
  for (const f of [...features, ...yards]) obstacles.push(...f.solids);
  // A low wall along the city edge (visible, solid), open only at the
  // exit roads, which a gate closes until the escape opens it.
  for (const [axis, s] of [["x", -1], ["x", 1], ["z", -1], ["z", 1]]) {
    const ex = exits.find((e) => (axis === "x" ? e.dz === s : e.dx === s));
    const cut = ex ? (axis === "x" ? ex.anchor.x : ex.anchor.z) : null;
    const spans = cut == null ? [[-CITY_HALF, CITY_HALF]] : [[-CITY_HALF, cut - 7], [cut + 7, CITY_HALF]];
    for (const [lo, hi] of spans) {
      const c = (lo + hi) / 2, L = hi - lo, o = s * 107.6;
      obstacles.push(axis === "x" ? { x: c, z: o, w: L, d: 0.8, kind: "edge-wall" } : { x: o, z: c, w: 0.8, d: L, kind: "edge-wall" });
    }
  }
  // Graph with alleys added (for navigation and drawing).
  const allEdges = graph.edges.map((e) => ({ ...e }));
  for (const a of alleys) allEdges.push({ id: allEdges.length, kind: "alley", width: ALLEY_WIDTH, pts: a.pts, a: null, b: null });
  for (const e of exits) allEdges.push({ id: allEdges.length, kind: "exit", width: 11, pts: [{ ...e.anchor }, { x: e.anchor.x + e.dx * 18, z: e.anchor.z + e.dz * 18 }], a: null, b: null });
  // Street furniture, clear of the modules and of every solid.
  const modules = LANDMARKS.map((k) => loc[k]);
  const inSpecial = (x, z) => specials.some((b) => x > b.kx0 + SIDEWALK - 0.3 && x < b.kx1 - SIDEWALK + 0.3 && z > b.kz0 + SIDEWALK - 0.3 && z < b.kz1 - SIDEWALK + 0.3);
  const clearOf = (x, z, pad) => !inSpecial(x, z) && !modules.some((m) => Math.abs(m.x - x) < 10 + pad && Math.abs(m.z - z) < 10 + pad) && !obstacles.some((q) => Math.abs(q.x - x) < q.w / 2 + pad && Math.abs(q.z - z) < q.d / 2 + pad);
  // Hill streets: a few ordinary streets roll up and down (dunes.js).
  {
    const hs = hillStreets({ graph, kind, buildings, R, avoid: [...ramps, ...graph.overpasses.flatMap((op) => op.pillars)], cellOf, N, KIND, MODULE, SIDEWALK, want: st.hills, hScale: st.hScale });
    mounds.push(...hs.mounds);
    features.push(...hs.features);
    for (const e of allEdges) if (e.kind === "road" && graph.edges[e.id]?.hill) e.hill = true;
  }
  const streetProps = placeStreetProps(graph, kind, near, R, buildings).filter((p) => clearOf(p.x, p.z, 0.2));
  const flyers = placeFlyers({ graph, kind, near, R, buildings, streetProps, plazas: [], markets: [], lots: [], stations: [], parks: [] }).filter((f) => clearOf(f.x, f.z, 0.4));
  // The shop-front clutter joins the locations' loose pieces (one system).
  features.push({ kind: "street", items: [], vehicles: [], flyers, solids: [] });
  const parking = kerbParking(graph, kind, R).filter((p) => clearOf(p.x, p.z, 1.5));
  const start = startPose(graph);
  // Casual visual pass: shop brands, rooftop sculptures and billboards.
  const brandStats = assignBrands(buildings, seed, [loc.gasDepot].filter(Boolean));
  return {
    seed,
    brandStats,
    procedural: true,
    modular: true,
    buildings,
    parks,
    obstacles,
    lots: [],
    plazas: [],
    markets: [],
    flyers: [],
    stations: [],
    trees,
    alleys,
    miniPassages: passages,
    exits,
    overpasses: graph.overpasses,
    structure: {
      lines: { x: graph.xs.length, z: graph.zs.length },
      avenues: graph.avenues,
      narrowLanes: graph.narrow.x.length + graph.narrow.z.length,
      merges: graph.removed.length,
      squares: counts.square || 0,
      hMul: st.hMul,
      hills: st.hills,
      minis: st.minis,
    },
    graph: { nodes: graph.nodes.map(({ id, x, z, ring, foot }) => ({ id, x, z, ring, foot })), edges: allEdges },
    streetProps,
    parking,
    start,
    counts,
    blocks: blocks.map(({ type, cx, cz, w, d, kx0, kx1, kz0, kz1 }) => ({ type, cx, cz, w, d, kx0, kx1, kz0, kz1 })),
    locations: { gas: { ...loc.gas }, court: { ...loc.court }, park: { ...loc.park }, gasDepot: { ...loc.gasDepot } },
    features,
    yards,
    arches,
    mounds,
    raster: { kind, near, N, CELL, half: CITY_HALF },
  };
}

// Building rows filling a zone edge to edge: two rows back to back, or a
// ring of buildings round a closed courtyard on a big block. Fronts run in
// one straight line along each street (no recesses, no gaps a car could
// nose into); widths 6.5-10 m, heights vary (taller on the corners and in
// the commercial middle). Returns true if it made a drive-through
// shortcut: one low building across the whole block (it breaks open).
function splitLen(len, R) {
  const n = Math.max(1, Math.round(len / 8));
  for (let k = 0; k < 30; k++) {
    const p = Array.from({ length: n }, () => 0.8 + R() * 0.4);
    const s = p.reduce((a, v) => a + v, 0);
    const w = p.map((v) => (v / s) * len);
    if (w.every((v) => v >= 5.5 && v <= 11)) return w;
  }
  return Array(n).fill(len / n);
}
function bands(len, R) {
  if (len < 23) return { a: len / 2, b: len / 2, mid: 0 };
  const a = 7.5 + R() * 2, b = 7.5 + R() * 2;
  return { a, b, mid: len - a - b };
}
export function packZone(z, R, out, { district, shortcut, hMul = 1 }) {
  const W = z.x1 - z.x0, D = z.z1 - z.z0;
  if (W < 5 || D < 5) return false;
  const com = district === "commercial";
  // (A thin zone - a block row split by a narrow lane - holds one row of
  // buildings, each from street to lane.)
  if (Math.min(W, D) < 11) {
    const alongX = W >= D, len = alongX ? W : D;
    let a = alongX ? z.x0 : z.z0;
    const ws = splitLen(len, R);
    ws.forEach((w, k) => {
      const b0 = a, b1 = k === ws.length - 1 ? (alongX ? z.x1 : z.z1) : a + w;
      const corner = k === 0 || k === ws.length - 1;
      const h = (com ? 6.5 + R() * 6 + (corner ? 1.5 : 0) : 5 + R() * 4 + (corner ? 1 : 0)) * hMul;
      out.push(alongX ? { x: (b0 + b1) / 2, z: (z.z0 + z.z1) / 2, w: b1 - b0, d: D, h: Math.round(h * 2) / 2, color: Math.floor(R() * 6), district } : { x: (z.x0 + z.x1) / 2, z: (b0 + b1) / 2, w: W, d: b1 - b0, h: Math.round(h * 2) / 2, color: Math.floor(R() * 6), district });
      a = b1;
    });
    return false;
  }
  // (A block deep along z and short along x takes its drive-through hall
  // across the other way: packed turned a quarter, then turned back.)
  if (shortcut && !(D <= 18 && W >= 23) && W <= 18 && D >= 23 && !z.turned) {
    const tmp = [];
    const cut = packZone({ x0: z.z0, x1: z.z1, z0: z.x0, z1: z.x1, turned: true }, R, tmp, { district, shortcut, hMul });
    for (const b of tmp) out.push({ ...b, x: b.z, z: b.x, w: b.d, d: b.w });
    return cut;
  }
  const row = bands(D, R);
  // A block that gets a drive-through hall keeps one wide middle bay for
  // it (narrow corners); otherwise corners and middle bays as usual.
  const hall = shortcut && row.mid === 0 && D <= 18 && W >= 23;
  const col = hall ? { a: 6.5, b: 6.5, mid: W - 13 } : bands(W, R);
  const made = [];
  const add = (x0, x1, z0, z1, corner) => {
    // Heights as downtown (5-17 m): taller in the commercial middle and on
    // corners, low-rise further out.
    const h = (com ? 7 + R() * 8 + (corner ? 2 : 0) : 5 + R() * 5 + (corner ? 1.5 : 0)) * hMul;
    const b = { x: (x0 + x1) / 2, z: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0, h: Math.round(h * 2) / 2, color: Math.floor(R() * 6), district };
    made.push(b);
    return b;
  };
  // Column edges along a full-width row: corner, middle pieces, corner.
  const xs = [z.x0, z.x0 + col.a];
  if (col.mid > 0) {
    for (const w of hall ? [col.mid] : splitLen(col.mid, R)) xs.push(xs.at(-1) + w);
    xs[xs.length - 1] = z.x1 - col.b;
    xs.push(z.x1);
  } else xs[1] = z.x1 - col.b === z.x0 + col.a ? z.x0 + col.a : z.x0 + W / 2, xs.push(z.x1);
  const rowsAt = row.mid > 0 ? [[z.z0, z.z0 + row.a], [z.z1 - row.b, z.z1]] : [[z.z0, z.z0 + D / 2], [z.z0 + D / 2, z.z1]];
  const grid = rowsAt.map(([r0, r1]) => xs.slice(0, -1).map((x, k) => add(x, xs[k + 1], r0, r1, k === 0 || k === xs.length - 2)));
  if (row.mid > 0)
    for (const [c0, c1] of [[z.x0, z.x0 + col.a], [z.x1 - col.b, z.x1]]) {
      let zz = z.z0 + row.a;
      const ds = splitLen(row.mid, R);
      ds.forEach((d, k) => {
        const z1 = k === ds.length - 1 ? z.z1 - row.b : zz + d;
        add(c0, c1, zz, z1, false);
        zz = z1;
      });
    }
  // A big block's courtyard is filled by a lower back building (no closed
  // pocket anywhere: nothing to get pushed into, nothing to see into).
  if (row.mid > 0 && col.mid > 0) made.push({ x: z.x0 + col.a + col.mid / 2, z: z.z0 + row.a + row.mid / 2, w: col.mid, d: row.mid, h: 4 + R() * 2, color: Math.floor(R() * 6), district, back: true });
  // Drive-through shortcut: a middle pair of a two-row block becomes one
  // low building across the block (both its faces on a street).
  let cut = false;
  if (hall) {
    // The wide middle bay becomes one low hall across the block: a ram
    // punches a corridor through it, the rest stands.
    const n = 1, k = 1;
    const gone = [...grid[0].slice(k, k + n), ...grid[1].slice(k, k + n)];
    for (const q of gone) made.splice(made.indexOf(q), 1);
    made.push({ x: (xs[k] + xs[k + n]) / 2, z: (z.z0 + z.z1) / 2, w: xs[k + n] - xs[k], d: D, h: 4.5, color: Math.floor(R() * 6), district, destructible: true });
    cut = true;
  }
  out.push(...made);
  return cut;
}

// Mini passages: about five narrow gaps between two buildings, straight
// across a two-row block from one street to the other, 1.9 m wide: the
// mini (1.4 m) gets through, every other car (2.3 m) and the police are
// too wide. Drawn as alley paving; no street furniture in them. (A random
// stream of its own, so the rest of the city is as it was.)
export const MINI_PASSAGE = 1.9;
export function cutMiniPassages(spots, seed, max = 5) {
  const R = mulberry32((seed ^ 0x5bd1e995) >>> 0);
  const order = spots.map((s) => ({ s, k: R() })).sort((a, b) => a.k - b.k).map((o) => o.s);
  const out = [];
  // (A spot across a zone thin in x (t) is worked in swapped axes: x and
  // z, w and d trade places, so the same rows-and-columns test holds.)
  const SW = { x: "z", z: "x", w: "d", d: "w" };
  const swapped = (b) => new Proxy(b, { get: (o, k) => o[SW[k] ?? k], set: (o, k, v) => ((o[SW[k] ?? k] = v), true) });
  for (const spot of order) {
    if (out.length >= max) break;
    const t = !!spot.t;
    const z = t ? { x0: spot.z.z0, x1: spot.z.z1, z0: spot.z.x0, z1: spot.z.x1 } : spot.z;
    const made = t ? spot.made.map(swapped) : spot.made;
    const row0 = made.filter((b) => !b.back && !b.destructible && Math.abs(b.z - b.d / 2 - z.z0) < 0.01);
    const row1 = made.filter((b) => !b.back && !b.destructible && Math.abs(b.z + b.d / 2 - z.z1) < 0.01);
    // Column edges shared by both rows, not the corners.
    const edges = row0
      .map((b) => b.x + b.w / 2)
      .filter((x) => x > z.x0 + 5 && x < z.x1 - 5 && row1.some((q) => Math.abs(q.x + q.w / 2 - x) < 0.01));
    if (!edges.length) continue;
    const X = edges[Math.floor(R() * edges.length)];
    const cx = (z.z0 + z.z1) / 2;
    const wx = t ? cx : X, wz = t ? X : cx;
    if (out.some((q) => Math.hypot(q.x - wx, q.z - wz) < 30)) continue;
    // (A thin zone's single row: one building spans both rows - once each
    // side, not twice.)
    const left = [...new Set([...row0, ...row1])].filter((b) => Math.abs(b.x + b.w / 2 - X) < 0.01);
    const right = [...new Set([...row0, ...row1])].filter((b) => Math.abs(b.x - b.w / 2 - X) < 0.01);
    const sides = (q) => q.length === 2 || (q.length === 1 && q[0].d >= z.z1 - z.z0 - 0.01);
    if (!sides(left) || !sides(right) || [...left, ...right].some((b) => b.w < MINI_PASSAGE / 2 + 4.6)) continue;
    const g = MINI_PASSAGE / 2;
    for (const b of left) (b.w -= g), (b.x -= g / 2);
    for (const b of right) (b.w -= g), (b.x += g / 2);
    out.push(t ? { x: wx, z: wz, x0: z.z0, x1: z.z1, z0: X - g, z1: X + g, axis: "x" } : { x: wx, z: wz, x0: X - g, x1: X + g, z0: z.z0, z1: z.z1, axis: "z" });
  }
  return out;
}

// Cover a block's cells with a few rectangles (for drawing lawns etc.).
function coverRects(b, inSet) {
  const used = new Set(), out = [];
  const free = (r, c) => inSet(r, c) && !used.has(r * N + c);
  for (let k = 0; k < 6; k++) {
    const q = largestRect(free, b.c0, b.c1, b.r0, b.r1);
    if (q.area < 12) break;
    for (let r = q.r0; r <= q.r1; r++) for (let c = q.c0; c <= q.c1; c++) used.add(r * N + c);
    out.push(rectWorld(q));
  }
  return out;
}

// Street furniture along the pavements (the same kinds as downtown):
// lamps, trees, bins, signs and hydrants, clear of junctions, alleys and
// each other.
export function placeStreetProps(graph, kind, near, R, buildings) {
  // As dense as the old downtown (about four pieces per 30 m of kerb, both
  // sides): lamps, bins, trees, signs, a hydrant now and then; clear of
  // the junction corners, alleys and each other.
  const out = [];
  const kindsAt = ["lamp", "trash", "tree", "sign", "lamp", "tree", "trash", "hydrant"];
  const nodeW = new Map();
  for (const e of graph.edges) if (e.kind === "road") for (const id of [e.a, e.b]) nodeW.set(id, Math.max(nodeW.get(id) || 0, e.width));
  let k = 0;
  for (const e of graph.edges) {
    if (e.kind !== "road") continue;
    const pts = e.pts;
    let total = 0;
    const segs = [];
    for (let i = 1; i < pts.length; i++) {
      const L = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
      segs.push({ a: pts[i - 1], b: pts[i], L, s: total });
      total += L;
    }
    for (const side of [-1, 1])
      for (let s = 2.5 + R() * 1.5; s < total - 2.5; s += 2.7 + R() * 0.7) {
        const g = segs.find((q) => s >= q.s && s <= q.s + q.L) || segs.at(-1);
        const t = (s - g.s) / g.L, ux = (g.b.x - g.a.x) / g.L, uz = (g.b.z - g.a.z) / g.L;
        const off = e.width / 2 + 1.25;
        const x = g.a.x + (g.b.x - g.a.x) * t - uz * off * side, z = g.a.z + (g.b.z - g.a.z) * t + ux * off * side;
        const c = cellOf(x), r = cellOf(z);
        if (c < 1 || r < 1 || c >= N - 1 || r >= N - 1) continue;
        const kk = kind[r * N + c];
        if (kk !== WALK && kk !== LAND) continue;
        if (near[r * N + c] < 0.6) continue; // too close to another road's kerb
        if (graph.nodes.some((n) => nodeW.has(n.id) && Math.hypot(n.x - x, n.z - z) < nodeW.get(n.id) / 2 + 4)) continue;
        if (out.some((q) => Math.hypot(q.x - x, q.z - z) < 2.4)) continue;
        if (buildings.some((b) => Math.abs(b.x - x) < b.w / 2 + 0.6 && Math.abs(b.z - z) < b.d / 2 + 0.6)) continue;
        out.push({ kind: kindsAt[k++ % kindsAt.length], x, z, angle: Math.atan2(ux, uz) });
      }
  }
  return out;
}

// Loose breakable furniture (locations FlyerSystem): shop fronts, café sets,
// a street market, car park and petrol station kit, junction corners and
// a small roadworks site. Placed on open pavement, never on a road, clear
// of the street props and of each other.
const FCOL = [0xd62f2a, 0x2457c5, 0x2fa36b, 0xf5c01a, 0xf0781e, 0xe0367a, 0x1f6e6a, 0x7a3fb8];
export const SIDEWALK_Y = 0.4;
export function placeFlyers({ graph, kind, near, R, buildings, streetProps, plazas, markets, lots, stations, parks }) {
  const out = [];
  const surface = (x, z) => {
    const c = cellOf(x), r = cellOf(z);
    if (c < 1 || r < 1 || c >= N - 1 || r >= N - 1) return null;
    const k = kind[r * N + c];
    if (k === ROAD || k === ALLEY || k === BUILT || k === 6 || k === 11) return null;
    if (near[r * N + c] < 0.5) return null;
    return k === 8 || k === 10 ? 0.07 : k === 7 ? 0.38 : SIDEWALK_Y;
  };
  const free = (x, z, r = 1.1) =>
    !out.some((q) => Math.hypot(q.x - x, q.z - z) < r) &&
    !streetProps.some((q) => Math.hypot(q.x - x, q.z - z) < 1.3) &&
    !buildings.some((b) => Math.abs(b.x - x) < b.w / 2 + 0.35 && Math.abs(b.z - z) < b.d / 2 + 0.35);
  const put = (kind, x, z, ry = 0, extra = {}, r = 1.1) => {
    const y = surface(x, z);
    if (y == null || !free(x, z, r)) return false;
    out.push({ kind, x, z, y, ry, ...extra });
    return true;
  };
  const cafe = (x, z, seed) => {
    if (!put("table", x, z, R() * 6.28, {}, 1.6)) return;
    const n = 2 + Math.floor(R() * 3);
    for (let j = 0; j < n; j++) {
      const a = (j / n) * Math.PI * 2 + R() * 0.6, d = 0.82;
      const cx = x + Math.sin(a) * d, cz = z + Math.cos(a) * d, y = surface(cx, cz);
      if (y != null) out.push({ kind: "chair", x: cx, z: cz, y, ry: a + Math.PI, color: FCOL[(seed + j) % 8] });
    }
    if (R() < 0.7) out.push({ kind: "parasol", x: x + 0.05, z: z + 0.05, y: surface(x, z), ry: R() * 6.28, color: FCOL[(seed * 3) % 8] });
  };
  // Shop fronts: commercial faces mostly, a few residential ones.
  const faces = [[0, 1], [0, -1], [1, 0], [-1, 0]];
  for (const b of buildings) {
    if (!b.street || b.district === "edge") continue;
    b.street.forEach((on, k) => {
      if (!on || R() > (b.district === "commercial" ? 0.85 : 0.35)) return;
      const [fx, fz] = faces[k], span = fx ? b.d : b.w;
      const along = (R() - 0.5) * Math.max(0, span - 2.4);
      const x = b.x + fx * (b.w / 2 + 0.75) + (fx ? 0 : along), z = b.z + fz * (b.d / 2 + 0.75) + (fz ? 0 : along);
      const ry = Math.atan2(fx, fz);
      const pick = b.district === "commercial" ? ["sandwichBoard", "displayRack", "newsStand", "flowerPot", "sandwichBoard", "displayRack"][Math.floor(R() * 6)] : ["flowerPot", "bucket", "flowerPot"][Math.floor(R() * 3)];
      if (put(pick, x, z, ry, pick === "sandwichBoard" ? { color: FCOL[Math.floor(R() * 8)] } : {}) && pick === "flowerPot") {
        const ox = fx ? 0 : 0.9, oz = fz ? 0 : 0.9;
        put("flowerPot", x + ox, z + oz, 1, {}, 0.8);
      }
    });
  }
  // Junction corners: news boxes, pots, boards.
  for (const n of graph.nodes) {
    const inc = graph.edges.filter((e) => e.kind === "road" && (e.a === n.id || e.b === n.id));
    if (inc.length < 3 || n.foot) continue;
    const dirs = inc.map((e) => {
      const p = e.a === n.id ? e.pts[1] : e.pts.at(-2), L = Math.hypot(p.x - n.x, p.z - n.z);
      return { x: (p.x - n.x) / L, z: (p.z - n.z) / L, w: e.width };
    });
    for (let i = 0; i < dirs.length; i++)
      for (let j = i + 1; j < dirs.length; j++) {
        const a = dirs[i], c = dirs[j], dot = a.x * c.x + a.z * c.z;
        if (dot < -0.5 || R() > 0.4) continue;
        const bx = a.x + c.x, bz = a.z + c.z, bl = Math.hypot(bx, bz) || 1;
        const half = Math.acos(Math.max(-1, Math.min(1, dot))) / 2;
        const d = Math.min(20, (Math.max(a.w, c.w) / 2 + 2.2) / Math.max(0.3, Math.sin(half)));
        put(["newsStand", "flowerPot", "sandwichBoard", "displayRack"][Math.floor(R() * 4)], n.x + (bx / bl) * d, n.z + (bz / bl) * d, Math.atan2(bx, bz), { color: FCOL[Math.floor(R() * 8)] });
      }
  }
  // Street market: two rows of stalls facing an aisle, crates in front,
  // parasols and tables, a vendor cart, goods racks.
  for (const m of markets) {
    const alongX = m.w >= m.d, len = alongX ? m.w : m.d, wid = alongX ? m.d : m.w;
    const rows = wid >= 13 ? [-wid / 2 + 2.2, wid / 2 - 2.2] : [-wid / 2 + 2.2];
    const at = (s, o) => (alongX ? { x: m.x + s, z: m.z + o } : { x: m.x + o, z: m.z + s });
    for (const o of rows) {
      const ry = (alongX ? 0 : Math.PI / 2) + (o < 0 ? Math.PI : 0);
      for (let s2 = -len / 2 + 2.4; s2 <= len / 2 - 2.4; s2 += 4.2) {
        const p = at(s2, o);
        put("stall", p.x, p.z, ry, {}, 1.9);
        const q = at(s2 + (R() - 0.5), o - Math.sign(o) * 2.0);
        put(["crateRed", "crateOrange", "crateGreen"][Math.floor(R() * 3)], q.x, q.z, R() * 0.6, {}, 0.8);
      }
    }
    for (let k = 0; k < 2; k++) {
      const p = at((R() - 0.5) * (len - 6), 0);
      cafe(p.x, p.z, k + 3);
    }
    const v = at(len / 2 - 2, 0);
    put("vendorCart", v.x, v.z, R() * 6.28, {}, 1.6);
    const d = at(-len / 2 + 1.6, 0);
    put("displayRack", d.x, d.z, 0);
  }
  // Plazas and parks: café sets, a vendor cart now and then.
  for (const pz of plazas) if (pz.area > 30) cafe(pz.x, pz.z, Math.floor(pz.x));
  for (const pk of parks) {
    const r = pk.rects[0];
    if (!r) continue;
    cafe(r.x + r.w * 0.3, r.z - r.d * 0.3, 5);
    if (R() < 0.6) put("vendorCart", r.x - r.w * 0.3, r.z + r.d * 0.3, R() * 6.28, {}, 1.6);
  }
  // Car parks: trolleys, P signs, a pay station.
  for (const lot of lots) {
    for (let k = 0; k < 3; k++) put("shoppingCart", lot.x + (R() - 0.5) * (lot.w - 4), lot.z + (R() - 0.5) * (lot.d - 4), R() * 6.28);
    put("parkingSign", lot.x - lot.w / 2 + 1.2, lot.z - lot.d / 2 + 1.2, 0);
    put("parkingSign", lot.x + lot.w / 2 - 1.2, lot.z + lot.d / 2 - 1.2, Math.PI);
    put("ticketMachine", lot.x + lot.w / 2 - 1.2, lot.z - lot.d / 2 + 1.2, Math.PI);
  }
  // Petrol stations: gas bottles and buckets by the shop.
  for (const st of stations) {
    const sh = st.shop, fx = st.alongX ? 0 : -1, fz = st.alongX ? -1 : 0;
    for (let k = 0; k < 3; k++) put("gasBottle", sh.x + fx * (sh.w / 2 + 0.8) + (fz ? (k - 1) * 0.7 : 0), sh.z + fz * (sh.d / 2 + 0.8) + (fx ? (k - 1) * 0.7 : 0), 0, { color: 0xd62f2a }, 0.5);
    put("bucket", sh.x + fx * (sh.w / 2 + 1.2) + (fz ? 2.2 : 0), sh.z + fz * (sh.d / 2 + 1.2) + (fx ? 2.2 : 0), 0, { color: 0x2457c5 }, 0.5);
  }
  // One small roadworks site on a pavement: fence panels, a work bench,
  // planks, a generator.
  const quiet = buildings.filter((b) => b.district === "residential" && b.street?.some(Boolean));
  if (quiet.length) {
    const b = quiet[Math.floor(R() * quiet.length)], k = b.street.findIndex(Boolean), [fx, fz] = faces[k];
    const x = b.x + fx * (b.w / 2 + 1.2), z = b.z + fz * (b.d / 2 + 1.2), ry = Math.atan2(fx, fz) + Math.PI / 2;
    put("toolTable", x, z, ry, {}, 1.2);
    put("plankStack", x + (fz ? 2.6 : 0), z + (fx ? 2.6 : 0), ry, {}, 1.4);
    put("generator", x - (fz ? 2.4 : 0), z - (fx ? 2.4 : 0), ry, {}, 1.0);
  }
  return out;
}

// Cars parked along the kerb of wider straight streets.
export function kerbParking(graph, kind, R) {
  const out = [];
  for (const e of graph.edges) {
    if (e.curve || e.width < 11 || e.ring) continue;
    const a = e.pts[0], b = e.pts.at(-1), L = Math.hypot(b.x - a.x, b.z - a.z);
    const ux = (b.x - a.x) / L, uz = (b.z - a.z) / L;
    for (let s = 12; s < L - 12; s += 9) {
      if (R() > 0.35) continue;
      const side = R() < 0.5 ? -1 : 1, off = e.width / 2 - 1.05;
      out.push({ x: a.x + ux * s - uz * off * side, z: a.z + uz * s + ux * off * side, angle: Math.atan2(ux, uz) });
    }
  }
  return out;
}

function startPose(graph) {
  let best = null;
  const feet = new Set(graph.nodes.filter((n) => n.foot).map((n) => n.id));
  for (const e of graph.edges) {
    if (e.curve || e.ring || e.kind !== "road" || feet.has(e.a) || feet.has(e.b)) continue;
    const a = e.pts[0], b = e.pts.at(-1), L = Math.hypot(b.x - a.x, b.z - a.z);
    if (L < 28) continue;
    const m = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
    const score = Math.hypot(m.x, m.z) - (e.width >= 11 ? 6 : 0);
    if (!best || score < best.score) best = { score, e, a, b, L, m };
  }
  const { a, b, L, m } = best;
  const ux = (b.x - a.x) / L, uz = (b.z - a.z) / L;
  return { x: m.x, z: m.z, angle: Math.atan2(-ux, -uz), along: { x: ux, z: uz } };
}

// ------------------------------------------------------------ validation --
// Checks that make a map playable; a failed map is regenerated.
export function validateCity(L) {
  const problems = [];
  const { kind, N: n } = L.raster;
  const solids = [...L.buildings, ...L.obstacles, ...(L.overpasses || []).flatMap((o) => o.pillars)];
  // 1. Road graph connected (alleys and exits attach to roads).
  const nodes = L.graph.nodes, roads = L.graph.edges.filter((e) => e.kind === "road" || e.kind === "overpass");
  if (!connected(nodes, roads)) problems.push("roads not connected");
  // ...and still connected if the overpass comes down.
  if (!connected(nodes, roads.filter((e) => e.kind !== "overpass"))) problems.push("depends on the overpass");
  // 2. Every road and alley keeps clearance for a police car along it.
  const r = CONFIG.policeRadius + 0.3;
  for (const e of L.graph.edges)
    for (let k = e.kind === "overpass" ? e.pts.length : 1; k < e.pts.length; k++) {
      const a = e.pts[k - 1], b = e.pts[k], len = Math.hypot(b.x - a.x, b.z - a.z);
      for (let s = 0; s <= len; s += 2) {
        const x = a.x + ((b.x - a.x) * s) / (len || 1), z = a.z + ((b.z - a.z) * s) / (len || 1);
        if (Math.max(Math.abs(x), Math.abs(z)) > CITY_HALF - 2) continue;
        // A wide road is clear if a car can pass along its middle or along
        // either side (beside a ramp or a pillar in the median).
        const nx = -(b.z - a.z) / (len || 1), nz = (b.x - a.x) / (len || 1);
        const offs = e.width >= 14 ? [0, e.width / 2 - r - 0.4, -(e.width / 2 - r - 0.4)] : [0];
        const blocked = (ox) => solids.some((q) => Math.abs(q.x - (x + nx * ox)) < q.w / 2 + r && Math.abs(q.z - (z + nz * ox)) < q.d / 2 + r);
        if (offs.every(blocked)) {
          problems.push(`${e.kind} ${e.id} blocked at ${x.toFixed(1)},${z.toFixed(1)}`);
          s = len + 1;
          k = e.pts.length;
        }
      }
    }
  // 3. No building overlaps another or a road.
  for (const b of L.buildings) {
    const c0 = cellOf(b.x - b.w / 2 + 0.5), c1 = cellOf(b.x + b.w / 2 - 0.5), r0 = cellOf(b.z - b.d / 2 + 0.5), r1 = cellOf(b.z + b.d / 2 - 0.5);
    for (let rr = r0; rr <= r1; rr += 2) for (let cc = c0; cc <= c1; cc += 2) {
      const k = kind[rr * n + cc];
      if (k === ROAD || k === ALLEY) { problems.push(`building on road at ${b.x},${b.z}`); rr = r1 + 1; break; }
    }
  }
  // 4. Open ground (road, pavement, alley, lots) is one connected area:
  //    no closed courtyard or pocket cut off from the streets.
  const openKinds = new Uint8Array(n * n);
  for (let i = 0; i < n * n; i++) openKinds[i] = isOpen(kind[i]) ? 1 : 0;
  const { list } = components(openKinds, 1);
  const big = list.filter((c) => c.area >= 6);
  if (big.length > 1) problems.push(`open ground split in ${big.length}`);
  // 5. Alleys: open at both ends onto pavement or road.
  for (const a of L.alleys) {
    for (const p of [a.pts[0], a.pts[1]]) {
      const c = cellOf(p.x), rr = cellOf(p.z);
      const k = c >= 0 && rr >= 0 && c < n && rr < n ? kind[rr * n + c] : 6;
      if (!isOpen(k)) problems.push(`alley end closed at ${p.x.toFixed(1)},${p.z.toFixed(1)}`);
    }
  }
  // 6. Start and exits on clear road.
  const clearAt = (x, z, rad) => !solids.some((q) => Math.abs(q.x - x) < q.w / 2 + rad && Math.abs(q.z - z) < q.d / 2 + rad);
  if (!clearAt(L.start.x, L.start.z, 3)) problems.push("start blocked");
  // Police start behind on the road network (placed along the roads by
  // the game): the start street itself must be clear behind the car.
  for (const d of [6, 12]) if (!clearAt(L.start.x - L.start.along.x * d, L.start.z - L.start.along.z * d, 2)) problems.push("police start blocked");
  if (L.exits.length < 3) problems.push("too few exits");
  for (const e of L.exits) if (!clearAt(e.anchor.x + e.dx * 10, e.anchor.z + e.dz * 10, 2)) problems.push(`exit ${e.id} blocked`);
  // 7. Module city: every facility of the stable build is placed; enough
  //    to break; no slot between buildings a car could nose into; no road
  //    running out to the edge except the gated exits.
  if (L.modular) {
    for (const k of ["gas", "court", "park", "gasDepot"]) if (!L.locations?.[k]) problems.push(`missing ${k}`);
    if (!L.features.some((f) => f.kind === "diner")) problems.push("missing restaurant plaza");
    if (!L.features.some((f) => f.kind === "bigsite") || !L.mounds?.length) problems.push("missing construction site");
    if (!L.features.some((f) => f.kind === "containers" && f.containers.length >= 4)) problems.push("missing container yard");
    if (!L.features.some((f) => f.kind === "funpark")) problems.push("missing amusement park");
    const kinds = new Set((L.yards || []).map((y) => y.kind));
    for (const k of ["parking", "carwash", "construction", "market", "cafe", "depot", "plaza", "corner"]) if (!kinds.has(k)) problems.push(`missing yard ${k}`);
    const content = L.streetProps.length + [...L.features, ...L.yards].reduce((a, f) => a + f.items.length + f.flyers.length + (f.vehicles?.length || 0), 0);
    if (content < 1000) problems.push(`too little to break (${content})`);
    // (An open map is still a city: plenty of shops along its streets.)
    const shops = L.buildings.filter((b) => !b.destructible && b.street?.some(Boolean)).length;
    if (shops < 42) problems.push(`too few shops (${shops})`);
    // (Every map gives the MINI its short cuts: three passages at least.)
    if ((L.miniPassages || []).length < 3) problems.push(`mini passages ${(L.miniPassages || []).length}`);
    const B = L.buildings, filled = (x, z) => B.some((q) => Math.abs(q.x - x) < q.w / 2 && Math.abs(q.z - z) < q.d / 2);
    for (let i = 0; i < B.length; i++)
      for (let j = i + 1; j < B.length; j++) {
        const a = B[i], b = B[j];
        const gx = Math.abs(a.x - b.x) - (a.w + b.w) / 2, gz = Math.abs(a.z - b.z) - (a.d + b.d) / 2;
        const slot = (gz < -0.5 && gx > 0.05 && gx < 5.9) || (gx < -0.5 && gz > 0.05 && gz < 5.9);
        // (The mini passages are meant: straight through, street to street.)
        const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2;
        const passage = (L.miniPassages || []).some((q) => mx > q.x0 - 0.1 && mx < q.x1 + 0.1 && mz > q.z0 - 0.1 && mz < q.z1 + 0.1);
        if (slot && !passage && !filled(mx, mz)) problems.push(`slot between buildings at ${a.x.toFixed(1)},${a.z.toFixed(1)}`);
        if (gx < -0.05 && gz < -0.05) problems.push(`buildings overlap at ${a.x.toFixed(1)},${a.z.toFixed(1)}`);
      }
    for (const e of L.graph.edges) if (e.kind === "road" && e.pts.some((p) => Math.max(Math.abs(p.x), Math.abs(p.z)) > RING + 0.01)) problems.push(`road ${e.id} past the ring`);
  }
  return { ok: problems.length === 0, problems };
}

// A validated city for this seed (deterministic: the same seed gives the
// same city, retries included).
export function generateCity(seed = randomSeed()) {
  const tried = [];
  // The session's composition comes from the session seed (a retry keeps
  // the tendency; only the derived layout seed changes).
  const drawn = drawComposition(seed);
  // (Rarely a tendency drawn at the very top of its range leaves no block
  // for every facility (an Open Road at 0.95: long merged blocks, wide
  // streets). After 24 tries the same tendency is eased to the bottom of
  // its validated lead range - still that map, still deterministic; the
  // last 12 also with a merged block and a plaza fewer.)
  const eased = { ...drawn };
  for (const k of ["elevated", "hill", "dense", "open"]) if (eased[k] > RANGES.lead[0]) eased[k] = RANGES.lead[0];
  let comp = drawn;
  const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
  for (let attempt = 0; attempt < 48; attempt++) {
    if (attempt === 24) comp = eased;
    if (attempt === 36) comp = { ...eased, relaxed: true };
    const s = (seed + attempt * 7919) >>> 0;
    const L = buildCity(s, comp);
    let v = L.failed ? { ok: false, problems: [L.failed] } : validateCity(L);
    // (Before play: every vehicle class can reach the whole map.)
    // (And it is the map its composition asked for: the tall hill, and
    // about as many hill streets as the hill weight wants.)
    if (v.ok) {
      const hs = L.features.filter((q) => q.kind === "hillstreet");
      const want = L.structure?.hills ?? 0;
      // (In the last, relaxed retries the tall hill may be missing.)
      const talls = hs.filter((q) => q.tall).length;
      if (want > 0 && ((comp.relaxed ? talls > 1 : talls !== 1) || hs.length < want - 2)) v = { ok: false, problems: [`hill streets ${hs.length}/${want}`] };
      // (And an Elevated-Road Dominant map has its elevated roads: two at
      // least - but for the last, relaxed retries.)
      else if (comp.elevated >= RANGES.lead[0] && !comp.relaxed && (L.overpasses || []).length < 2) v = { ok: false, problems: [`elevated roads ${(L.overpasses || []).length}`] };
    }
    if (v.ok) {
      const pp = playableProblems(L);
      if (pp.length) v = { ok: false, problems: pp };
    }
    if (v.ok) {
      L.seed = seed;
      L.mapSeed = s;
      L.attempts = attempt + 1;
      L.rejected = tried;
      L.composition = comp;
      L.genMs = Math.round((typeof performance !== "undefined" ? performance.now() : Date.now()) - t0);
      return L;
    }
    tried.push({ seed: s, problems: v.problems.slice(0, 4) });
  }
  throw new Error(`No valid city for seed ${seed}: ${JSON.stringify(tried.slice(-2))}`);
}
