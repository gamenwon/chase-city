// DESERT MINE (MAP 03): a historic western mining settlement on two big
// drivable levels.
//
//   terrain   world/mine-terrain.js: the upper level (the town on its main
//             street, the headframe yard, the three gates) and the lower
//             level (excavation yards, warehouses, the powder depot), the
//             layered sandstone cliff between them, three natural dirt
//             ramps down it, two MONSTER chutes, the MINI's crack and adits
//   assets    world/mine-assets.js: the western buildings, the mining
//             facilities, the railways and everything that breaks
// Every car rides the height map (game/jumps.js `field`); ground ahead
// steeper than the car climbs stops it (the cliffs: every car; the
// chutes: all but the monster). No wooden road bridges.
import { KIND, CITY_HALF, randomSeed, rasterRoads } from "./citygen.js";
import { buildTerrain, G, GN, LEVEL, fieldAt, resample, fillTraps } from "./mine-terrain.js";
import { placeMineAssets } from "./mine-assets.js";

export const MINE = Object.freeze({ levels: Object.freeze([LEVEL.low, LEVEL.up]), low: LEVEL.low, up: LEVEL.up });
export const MINE_THEME = Object.freeze({ road: 0xa8794e, marking: 0xf3e2b8 });
const N = (CITY_HALF * 2) | 0;

export function buildMine(seed) {
  const T = buildTerrain(seed);
  const { grid, roadMask, kindMap, nodes, edges, exits, tunnels, steep, slots, areas, ramps, field } = T;
  const H = (x, z) => fieldAt(grid, x, z);
  const obstacles = [];
  // The crack's mouths (inside the rock at each end): only the MINI.
  for (const q of slots) {
    const L = Math.hypot(q.c.x - q.a.x, q.c.z - q.a.z), ux = (q.c.x - q.a.x) / L, uz = (q.c.z - q.a.z) / L;
    const rock = (s) => T.base[Math.floor(q.a.z + uz * s + G) * GN + Math.floor(q.a.x + ux * s + G)] > LEVEL.low + 3.5;
    let s0 = 0, s1 = L;
    while (s0 < L && !rock(s0)) s0 += 0.5;
    while (s1 > 0 && !rock(s1)) s1 -= 0.5;
    q.mouths = [s0 + 1.2, s1 - 1.2].map((s) => ({ x: q.a.x + ux * s, z: q.a.z + uz * s }));
    for (const m of q.mouths) obstacles.push({ x: m.x, z: m.z, w: Math.abs(uz) * 3.2 + 0.6, d: Math.abs(ux) * 3.2 + 0.6, kind: "minigap", slot: true });
  }
  // ---- the graph and raster the shared systems use (heights on the
  // junctions: the police route on the level they are on).
  const graphNodes = nodes.map(({ id, x, z, h, lvl }) => ({ id, x, z, y: h, lvl, ring: false }));
  const graphEdges = edges.map(({ prof, names, ...e }) => ({ ...e }));
  for (const e of exits) graphEdges.push({ id: graphEdges.length, kind: "exit", width: 11, pts: [{ ...e.anchor }, { x: e.anchor.x + e.dx * 18, z: e.anchor.z + e.dz * 18 }], a: null, b: null });
  const graph = { nodes: graphNodes, edges: graphEdges };
  const { kind, near } = rasterRoads(graph, exits);
  // ---- buildings, facilities, railways, props (they flatten their own
  // pads into the ground first).
  const assets = placeMineAssets(T, { seed, kind, near, graph, obstacles });
  // (Pads and knolls can leave a hollow: no traps.)
  fillTraps(grid, roadMask);
  const surf = new Uint8Array(N * N);
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) surf[r * N + c] = kindMap[(r + (G - CITY_HALF)) * GN + c + (G - CITY_HALF)];
  const S = T.byName.S;
  const start = { x: S.x, z: S.z + 2, angle: 0, along: { x: 0, z: -1 } };
  return {
    id: "mine",
    seed,
    procedural: true,
    modular: true,
    mine: true,
    theme: MINE_THEME,
    buildings: assets.buildings,
    parks: [],
    obstacles: [...obstacles, ...assets.obstacles],
    lots: [],
    plazas: [],
    markets: [],
    flyers: [],
    stations: [],
    trees: assets.trees,
    alleys: [],
    miniPassages: [],
    exits,
    overpasses: [],
    graph,
    streetProps: assets.streetProps,
    parking: [],
    start,
    counts: { roads: edges.length, ramps: ramps.length, areas: areas.length, steep: steep.length, slots: slots.length, adits: tunnels.length, ...assets.counts },
    areas,
    ramps: ramps.map((r) => ({ name: r.name, top: { x: r.top.x, z: r.top.z, y: r.top.h }, foot: { x: r.foot.x, z: r.foot.z, y: r.foot.h }, length: r.length, grade: r.grade })),
    locations: assets.locations,
    features: assets.features,
    yards: [],
    arches: [],
    mounds: [field],
    steepRamps: steep,
    slots,
    tunnels: tunnels.map((t) => ({ id: t.id, a: { ...t.a }, b: { ...t.b }, length: t.length })),
    railways: assets.railways,
    conveyor: assets.conveyor,
    roughMap: { grid: roadMask, n: GN, half: G },
    terrain: { surf, N, field: true, mesh: true, kind: kindMap, n: GN, half: G },
    ground: { x0: -CITY_HALF, x1: CITY_HALF, z0: -CITY_HALF, z1: CITY_HALF },
    raster: { kind, near, N, CELL: 1, half: CITY_HALF },
  };
}

// Checks that make the mine drivable (a failed one is regenerated).
export function validateMine(L) {
  const problems = [];
  const adj = new Map(L.graph.nodes.map((n) => [n.id, []]));
  for (const e of L.graph.edges) if (e.a != null && e.kind === "road") (adj.get(e.a).push(e.b), adj.get(e.b).push(e.a));
  const seen = new Set([0]), st = [0];
  while (st.length) for (const m of adj.get(st.pop())) if (!seen.has(m)) seen.add(m), st.push(m);
  if (seen.size !== L.graph.nodes.length) problems.push(`roads not connected (${seen.size}/${L.graph.nodes.length})`);
  const g = L.mounds[0].grid, hAt = (x, z) => fieldAt(g, x, z);
  for (const e of L.graph.edges) {
    if (e.kind !== "road") continue;
    const pts = resample(e.pts, 1);
    for (let k = 1; k < pts.length; k++) {
      const d = Math.hypot(pts[k].x - pts[k - 1].x, pts[k].z - pts[k - 1].z) || 1;
      const gr = Math.abs(hAt(pts[k].x, pts[k].z) - hAt(pts[k - 1].x, pts[k - 1].z)) / d;
      if (gr > 0.26) {
        problems.push(`road ${e.id} too steep at ${pts[k].x.toFixed(0)},${pts[k].z.toFixed(0)} (${gr.toFixed(2)})`);
        break;
      }
    }
  }
  if (hAt(L.start.x, L.start.z) > LEVEL.low + 2.5) problems.push("start not on the lower level");
  if (L.exits.length < 3) problems.push("exits");
  for (const e of L.exits) if (hAt(e.anchor.x, e.anchor.z) < LEVEL.up - 2) problems.push(`gate ${e.id} not up top`);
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
