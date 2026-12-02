// DESERT MINE (MAP 03): the terrain reset (the user's sketch).
//
//   terrain   world/mine-terrain.js: two big playable levels (upper and
//             lower, about half the island each, 18 m apart), the slopes
//             (1)(2)(3) between them, the MONSTER chutes M1 M2, one dirt
//             road colour, rock outcrops, dry washes
//   plan      world/mine-plan.js: what is kept free for the content after
//             the terrain is approved (building zones, railway routes, MINI
//             passage and adits, candidate spots for randomised content,
//             the playable area of each level); not built, not shown
//             unless `?plan`
//   assets    world/mine-assets.js (western buildings, mining kit,
//             railways): kept, not placed this phase
// Every car rides the height map (game/jumps.js `field`); ground ahead
// steeper than the car climbs stops it (the cliffs: every car; the
// chutes: all but the monster). No wooden road bridges.
import { KIND, CITY_HALF, randomSeed, rasterRoads } from "./citygen.js";
import { buildTerrain, G, GN, LEVEL, fieldAt, resample } from "./mine-terrain.js";
import { planMine } from "./mine-plan.js";

export const MINE = Object.freeze({ levels: Object.freeze([LEVEL.low, LEVEL.up]), low: LEVEL.low, up: LEVEL.up });
export const MINE_THEME = Object.freeze({ road: 0x9a6a42, marking: 0xf3e2b8 });
const N = (CITY_HALF * 2) | 0;

export function buildMine(seed) {
  const T = buildTerrain(seed);
  const { grid, roadMask, kindMap, nodes, edges, exits, steep, slopes, field } = T;
  const graphNodes = nodes.map(({ id, x, z, h, lvl }) => ({ id, x, z, y: h, lvl, ring: false }));
  const graphEdges = edges.map(({ prof, names, ...e }) => ({ ...e }));
  for (const e of exits) graphEdges.push({ id: graphEdges.length, kind: "exit", width: 11, pts: [{ ...e.anchor }, { x: e.anchor.x + e.dx * 18, z: e.anchor.z + e.dz * 18 }], a: null, b: null });
  const graph = { nodes: graphNodes, edges: graphEdges };
  const { kind, near } = rasterRoads(graph, exits);
  const plan = planMine(T, graph);
  const surf = new Uint8Array(N * N);
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) surf[r * N + c] = kindMap[(r + (G - CITY_HALF)) * GN + c + (G - CITY_HALF)];
  const S = T.byName.S;
  const start = { x: S.x, z: S.z, angle: 0, along: { x: 0, z: -1 } };
  return {
    id: "mine",
    seed,
    procedural: true,
    modular: true,
    mine: true,
    theme: MINE_THEME,
    buildings: [],
    parks: [],
    obstacles: [],
    lots: [],
    plazas: [],
    markets: [],
    flyers: [],
    stations: [],
    trees: [],
    alleys: [],
    miniPassages: [],
    exits,
    overpasses: [],
    graph,
    streetProps: [],
    parking: [],
    start,
    counts: { roads: edges.length, slopes: slopes.length, steep: steep.length, zones: plan.zones.length, rails: plan.railways.length },
    areas: [],
    ramps: slopes.map((r) => ({ name: r.name, label: r.label, top: { x: r.top.x, z: r.top.z, y: r.top.h }, foot: { x: r.foot.x, z: r.foot.z, y: r.foot.h }, length: r.length, grade: r.grade })),
    locations: {},
    features: [],
    yards: [],
    arches: [],
    mounds: [field],
    steepRamps: steep,
    slots: [],
    tunnels: [], // (reserved: plan.mini.adits; built after approval)
    railways: [], // (reserved: plan.railways)
    plan,
    outcrops: T.outcrops,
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
  for (const e of L.exits) if (hAt(e.anchor.x, e.anchor.z) < LEVEL.up - 2.5) problems.push(`gate ${e.id} not up top`);
  const sh = L.plan.area.share;
  if (sh < 0.4 || sh > 0.6) problems.push(`levels uneven (${(sh * 100).toFixed(0)}% upper)`);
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
