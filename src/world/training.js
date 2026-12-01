// Training ground (Training Mode, phase 1): a compact driving practice
// ground of its own, not a downtown layout. About a quarter of the
// downtown area (108 x 108 m against 216 x 216 m), built from the same
// pieces so every shared system (driving, collision, camera, road
// navigation, police, the target car, the renderer) runs on it unchanged:
//
//   roads      a 3 x 3 lattice of 14 m roads (downtown: 10-14 m): an outer
//              ring at +-36 m and a cross through the middle; one 4-way
//              crossing, four T-junctions, four corners: every turn, left
//              and right, facing every screen direction
//   blocks     NW an open practice pad (asphalt, bay lines), NE and SE low
//              buildings (corners you cannot see round), SW a park
//   outskirts  asphalt run-off between the ring and the edge wall (room to
//              turn round), the downtown edge wall and gates: one exit
//              road per side, a boom closed until the escape opens it
//
// Everything training-only lives here: the layout, and where each
// training mission puts its things (TRAINING_PLACEMENTS). The mission
// logic itself is shared (game/missions.js).
import { KIND } from "./citygen.js";
import { assignBrands } from "./brands.js";

export const TRAINING = Object.freeze({
  half: 54, // ground edge (|x|, |z|)
  ring: 36, // ring road centre line
  road: 14, // every road's width
  wall: 53.6, // edge wall centre line (downtown: ring + 17.6 as well)
  bound: 52, // the car is kept inside this (downtown 106)
  gate: 86, // escape: crossing this far out along an exit road wins (downtown 140)
});
const CELL = 1;
const SIDEWALK = 2.4;
const LINES = [-TRAINING.ring, 0, TRAINING.ring];

function segDist(px, pz, ax, az, bx, bz) {
  const vx = bx - ax, vz = bz - az, l2 = vx * vx + vz * vz || 1;
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / l2));
  return Math.hypot(ax + vx * t - px, az + vz * t - pz);
}

// Where each training mission puts its things (map data, not mission
// logic). Routes are lists of road points the player follows; the start
// faces north (-z) on the south arm of the cross.
export const TRAINING_PLACEMENTS = Object.freeze({
  start: Object.freeze({ x: 0, z: 22, angle: 0 }),
  // Driving practice (the very first lesson): checkpoints with an arrow
  // each (dir: the way to drive through, as heading N/E/S/W or between),
  // straight up the cross (north), three right turns (east, south, west),
  // straight over the crossing, two left turns (south, east), then a
  // U-turn out on the paved run-off by the south gate (east to west).
  drive: Object.freeze([
    { x: 0, z: 4, dir: "N" },
    { x: 0, z: -22, dir: "N" },
    { x: 18, z: -36, dir: "E" }, // right
    { x: 36, z: -18, dir: "S" }, // right
    { x: 18, z: 0, dir: "W" }, // right
    { x: -18, z: 0, dir: "W" }, // straight over the crossing
    { x: -36, z: 18, dir: "S" }, // left
    { x: -18, z: 36, dir: "E" }, // left
    { x: -6, z: 36, dir: "E" },
    { x: 4, z: 42, dir: "S" }, // U-turn: round to the right...
    { x: -6, z: 48, dir: "W" }, // ...and back the other way
    { x: -22, z: 48, dir: "W" },
  ]),
  // Package collection (the first lesson): seven parcels, one at a time
  // (the next one shows when one is picked up): straight up the cross,
  // three left turns round the west half, straight over the crossing, two
  // right turns round the south-east corner.
  parcels: Object.freeze([
    { x: 0, z: -16 }, // straight ahead
    { x: -18, z: -36 }, // left at the north T
    { x: -36, z: -18 }, // left at the north-west corner
    { x: -18, z: 0 }, // left at the west T
    { x: 18, z: 0 }, // straight over the crossing
    { x: 36, z: 18 }, // right at the east T
    { x: 18, z: 36 }, // right at the south-east corner
  ]),
  // Coin collection: a figure of eight of coins on the road, both ways
  // round (right and left turns), every 6 m.
  coinRoute: Object.freeze([
    { x: 0, z: 18 },
    { x: 0, z: 0 },
    { x: 36, z: 0 },
    { x: 36, z: -36 },
    { x: 0, z: -36 },
    { x: 0, z: 0 },
    { x: 0, z: 36 },
    { x: -36, z: 36 },
    { x: -36, z: 0 },
    { x: -14, z: 0 },
  ]),
  coinStep: 6,
  // Target chase: the target starts 28-48 m away, down the roads.
  target: Object.freeze({ min: 28, max: 48 }),
});

export function buildTraining() {
  const H = TRAINING.half, N = Math.round((2 * H) / CELL);
  const cellOf = (v) => Math.floor((v + H) / CELL);
  const worldOf = (c) => -H + (c + 0.5) * CELL;
  // ---- road graph: 3 x 3 junctions, 12 straight roads.
  const nodes = [];
  for (const x of LINES) for (const z of LINES) nodes.push({ id: nodes.length, x, z, ring: Math.abs(x) === TRAINING.ring || Math.abs(z) === TRAINING.ring });
  const at = (x, z) => nodes.find((n) => n.x === x && n.z === z);
  const edges = [];
  for (const n of nodes) {
    const e = at(n.x + TRAINING.ring, n.z), s = at(n.x, n.z + TRAINING.ring);
    for (const m of [e, s])
      if (m) {
        const ring = (n.x === m.x && Math.abs(n.x) === TRAINING.ring) || (n.z === m.z && Math.abs(n.z) === TRAINING.ring);
        edges.push({ id: edges.length, a: n.id, b: m.id, kind: "road", width: TRAINING.road, curve: 0, ring, avenue: !ring, pts: [{ x: n.x, z: n.z }, { x: m.x, z: m.z }] });
      }
  }
  // ---- exits: the middle of each side of the ring, out through the wall.
  const exits = [
    { id: "north-0", name: "NORTH GATE", dx: 0, dz: -1 },
    { id: "south-0", name: "SOUTH GATE", dx: 0, dz: 1 },
    { id: "west-0", name: "WEST GATE", dx: -1, dz: 0 },
    { id: "east-0", name: "EAST GATE", dx: 1, dz: 0 },
  ].map((e) => {
    const anchor = { x: e.dx * TRAINING.ring, z: e.dz * TRAINING.ring };
    return { ...e, x: e.dx ? e.dx * TRAINING.gate : 0, z: e.dz ? e.dz * TRAINING.gate : 0, anchor, gate: TRAINING.gate };
  });
  // ---- raster (1 m cells): road, pavement, open ground.
  const kind = new Uint8Array(N * N);
  const near = new Float32Array(N * N).fill(Infinity);
  const stamp = (a, b, width) => {
    const pad = width / 2 + SIDEWALK + 1;
    const c0 = Math.max(0, cellOf(Math.min(a.x, b.x) - pad)), c1 = Math.min(N - 1, cellOf(Math.max(a.x, b.x) + pad));
    const r0 = Math.max(0, cellOf(Math.min(a.z, b.z) - pad)), r1 = Math.min(N - 1, cellOf(Math.max(a.z, b.z) + pad));
    for (let r = r0; r <= r1; r++)
      for (let c = c0; c <= c1; c++) {
        const d = segDist(worldOf(c), worldOf(r), a.x, a.z, b.x, b.z) - width / 2;
        if (d < near[r * N + c]) near[r * N + c] = d;
      }
  };
  for (const e of edges) stamp(e.pts[0], e.pts[1], e.width);
  for (const n of nodes) stamp(n, { x: n.x + 0.01, z: n.z }, TRAINING.road + 2);
  for (const e of exits) stamp(e.anchor, { x: e.anchor.x + e.dx * 30, z: e.anchor.z + e.dz * 30 }, 11);
  for (let i = 0; i < N * N; i++) kind[i] = near[i] <= 0 ? KIND.ROAD : near[i] <= SIDEWALK ? KIND.WALK : KIND.LAND;
  // Run-off past the ring's kerb: asphalt at road level, up to the wall.
  const KERB = TRAINING.ring + TRAINING.road / 2 + SIDEWALK;
  for (let r = 0; r < N; r++)
    for (let c = 0; c < N; c++) {
      const m = Math.max(Math.abs(worldOf(c)), Math.abs(worldOf(r))), i = r * N + c;
      if (m > H - 0.5) kind[i] = KIND.OUT;
      else if (m > KERB && kind[i] !== KIND.ROAD) kind[i] = KIND.PARKING;
    }
  const cellsIn = (x0, x1, z0, z1, fn) => {
    for (let r = Math.max(0, cellOf(z0 + 0.01)); r <= Math.min(N - 1, cellOf(z1 - 0.01)); r++)
      for (let c = Math.max(0, cellOf(x0 + 0.01)); c <= Math.min(N - 1, cellOf(x1 - 0.01)); c++) {
        const x = worldOf(c), z = worldOf(r);
        if (x > x0 && x < x1 && z > z0 && z < z1) fn(r * N + c, x, z);
      }
  };
  // ---- the four blocks (kerb rectangles).
  const k0 = TRAINING.road / 2, k1 = TRAINING.ring - TRAINING.road / 2;
  const blocks = [
    { type: "pad", sx: -1, sz: -1 },
    { type: "built", sx: 1, sz: -1, district: "commercial" },
    { type: "green", sx: -1, sz: 1 },
    { type: "built", sx: 1, sz: 1, district: "residential" },
  ].map((b) => {
    const xa = b.sx * k0, xb = b.sx * k1, za = b.sz * k0, zb = b.sz * k1;
    const kx0 = Math.min(xa, xb), kx1 = Math.max(xa, xb), kz0 = Math.min(za, zb), kz1 = Math.max(za, zb);
    return { ...b, kx0, kx1, kz0, kz1, cx: (kx0 + kx1) / 2, cz: (kz0 + kz1) / 2, w: kx1 - kx0, d: kz1 - kz0 };
  });
  const buildings = [], parks = [], trees = [], lots = [];
  const S = SIDEWALK;
  for (const b of blocks) {
    const x0 = b.kx0 + S, x1 = b.kx1 - S, z0 = b.kz0 + S, z1 = b.kz1 - S;
    if (b.type === "pad") {
      // Open practice pad: asphalt at road level with bay lines along two
      // sides; the middle stays clear for turning round.
      cellsIn(x0, x1, z0, z1, (i) => kind[i] === KIND.LAND && (kind[i] = KIND.PARKING));
      const bays = [];
      for (let k = 0; k < 4; k++) bays.push({ x: x0 + 2.2 + k * 3.1 + 1.5, z: z0 + 2.6, angle: 0 });
      lots.push({ x: b.cx, z: b.cz, w: x1 - x0, d: z1 - z0, bays });
      continue;
    }
    if (b.type === "green") {
      cellsIn(x0, x1, z0, z1, (i) => kind[i] === KIND.LAND && (kind[i] = KIND.PARK));
      parks.push({ x: b.cx, z: b.cz, w: x1 - x0, d: z1 - z0, area: (x1 - x0) * (z1 - z0), rects: [{ x: b.cx, z: b.cz, w: x1 - x0, d: z1 - z0 }] });
      for (const [u, v] of [[-4.5, -4.5], [4.5, 4.5], [-4.5, 4.5]]) trees.push({ x: b.cx + u, z: b.cz + v });
      continue;
    }
    // Low buildings, two by two, edge to edge (no slot to nose into);
    // low enough that the chase camera sees over the next street.
    const hs = b.district === "commercial" ? [8, 6.5, 7, 9] : [5.5, 6, 5, 6.5];
    const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
    let k = 0;
    for (const [a0, a1] of [[x0, mx], [mx, x1]])
      for (const [c0, c1] of [[z0, mz], [mz, z1]])
        buildings.push({ x: (a0 + a1) / 2, z: (c0 + c1) / 2, w: a1 - a0, d: c1 - c0, h: hs[k], color: (k++ * 2 + (b.sx > 0 ? 1 : 0)) % 6, district: b.district });
  }
  for (const b of buildings) cellsIn(b.x - b.w / 2, b.x + b.w / 2, b.z - b.d / 2, b.z + b.d / 2, (i) => kind[i] !== KIND.ROAD && (kind[i] = KIND.BUILT));
  // Street faces (a shopfront on every face next to the pavement).
  const open = (x, z) => {
    const c = cellOf(x), r = cellOf(z);
    if (c < 0 || r < 0 || c >= N || r >= N) return false;
    const k = kind[r * N + c];
    return k === KIND.ROAD || k === KIND.WALK || k >= 7;
  };
  for (const b of buildings) {
    const probe = (fx, fz) => open(b.x + fx * (b.w / 2 + 0.6), b.z + fz * (b.d / 2 + 0.6));
    b.street = [probe(0, 1), probe(0, -1), probe(1, 0), probe(-1, 0)];
    b.through = null;
  }
  assignBrands(buildings, 4242);
  // ---- solids: the edge wall, open at the four exits.
  const obstacles = [];
  for (const [axis, s] of [["x", -1], ["x", 1], ["z", -1], ["z", 1]]) {
    const ex = exits.find((e) => (axis === "x" ? e.dz === s : e.dx === s));
    const cut = axis === "x" ? ex.anchor.x : ex.anchor.z;
    for (const [lo, hi] of [[-H, cut - 7], [cut + 7, H]]) {
      const c = (lo + hi) / 2, L = hi - lo, o = s * TRAINING.wall;
      obstacles.push(axis === "x" ? { x: c, z: o, w: L, d: 0.8, kind: "edge-wall" } : { x: o, z: c, w: 0.8, d: L, kind: "edge-wall" });
    }
  }
  // ---- street furniture (breakable, as downtown): a lamp on each corner
  // of the cross, bins and signs along the roads; nothing on the pad or on
  // the outer run-off (open driving room).
  const streetProps = [];
  const put = (kind, x, z, angle = 0) => streetProps.push({ kind, x, z, angle });
  const off = TRAINING.road / 2 + 1.25;
  for (const v of [-18, 18])
    for (const side of [-1, 1]) {
      // Along the cross (both arms), mid-block.
      put(v < 0 ? "lamp" : "tree", side * off, v - 4, 0);
      put("trash", side * off, v + 4, 0);
      put(v < 0 ? "tree" : "lamp", v - 4, side * off, Math.PI / 2);
      put("sign", v + 4, side * off, Math.PI / 2);
    }
  // Ring road, inner kerb only: lamps every block.
  for (const v of [-22, -14, 14, 22])
    for (const s of [-1, 1]) {
      put("lamp", v, s * (TRAINING.ring - off), Math.PI / 2);
      put("lamp", s * (TRAINING.ring - off), v, 0);
    }
  // A hydrant by the park.
  put("hydrant", -off, 30, 0);
  // (Nothing inside a building or the pad.)
  const clearProps = streetProps.filter((p) => !buildings.some((b) => Math.abs(b.x - p.x) < b.w / 2 + 0.6 && Math.abs(b.z - p.z) < b.d / 2 + 0.6));
  const start = { ...TRAINING_PLACEMENTS.start, along: { x: 0, z: -1 } };
  return {
    id: "training",
    seed: 4242,
    procedural: true,
    modular: true,
    training: true,
    buildings,
    parks,
    obstacles,
    lots,
    plazas: [],
    markets: [],
    flyers: [],
    stations: [],
    trees,
    alleys: [],
    miniPassages: [],
    exits,
    overpasses: [],
    graph: {
      nodes: nodes.map(({ id, x, z, ring }) => ({ id, x, z, ring })),
      edges: [...edges, ...exits.map((e, k) => ({ id: edges.length + k, kind: "exit", width: 11, pts: [{ ...e.anchor }, { x: e.anchor.x + e.dx * 18, z: e.anchor.z + e.dz * 18 }], a: null, b: null }))],
    },
    streetProps: clearProps,
    parking: [],
    start,
    counts: { built: 2, park: 1, pad: 1 },
    blocks: blocks.map(({ type, cx, cz, w, d, kx0, kx1, kz0, kz1 }) => ({ type, cx, cz, w, d, kx0, kx1, kz0, kz1 })),
    features: [],
    yards: [],
    arches: [],
    mounds: [],
    raster: { kind, near, N, CELL, half: H },
    // Map frame for the shared systems (downtown keeps its defaults).
    frame: { bound: TRAINING.bound, gate: TRAINING.gate, half: H, ring: TRAINING.ring },
    // No random coins or repair kits lying about (the missions place
    // their own), no traffic or pedestrians: a quiet practice ground.
    coins: false,
    repairs: false,
    life: { peds: 0, traffic: 0, parked: 0 },
  };
}

// The layout is fixed (the same ground every time): built once.
let cached = null;
export function generateTraining() {
  return (cached ||= buildTraining());
}
