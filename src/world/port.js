// PORT CITY (MAP 02): a harbour on the downtown frame (216 x 216 m, the same
// edge, ring and gates), built from the same pieces so every shared system
// (driving, collision, camera, road navigation, police, target, boss, city
// life, destruction, CITY CHAOS) runs on it as on downtown.
//
//   land     the north two thirds (z < 36): a 5 x 3 lattice of streets, the
//            quay road along the water (z = 20) and a 10 m paved apron to
//            the quay edge; blocks of warehouses (long, low, they collapse
//            under enough hits; a drive-through shed in some), container
//            yards with gantry cranes, the fuel depot by the water, a fuel
//            station, a court and a small park (the facility modules the
//            game's locations expect)
//   water    the south third (z > 36): about 33 % of the map
//   ships    two moored cargo ships along the quay, each with two gangways
//            (ramps from the apron up to the deck, 4 m up); the decks are
//            wide (20 m) and open at both ends of the road across them;
//            container stacks, railings and cargo on deck all break; hulls,
//            bulwarks and gangways do not
//   edges    the downtown edge wall and gates (with the NO ENTRY sign) on
//            the three land sides; the quay edge has a low kerb, open only
//            at the gangways
//
// Heights (decks, gangways) are mounds (game/jumps.js): every car (player,
// police, target, boss, traffic) rides them with the same physics as the
// hill streets; the road graph stays flat, so the navigation needs nothing
// new. Water: layout.water (rects); a car that ends up in it sinks and is
// brought back (simulation.js), loose pieces and containers that fall in
// sink (locations runtime).
import { KIND, CITY_HALF, RING, latticeBlocks, mulberry32, randomSeed, rasterRoads, placeStreetProps, placeFlyers, kerbParking, MODULE } from "./citygen.js";
import { setLocations } from "../preview/locations/layout-consts.js";
import { locationSolids, locationTrees } from "../preview/locations/layout.js";
import { depotFlyers } from "../preview/locations/gasdepot.js";
import { parkPlan } from "../preview/locations/plan.js";
import { yardPlan, CONTAINER } from "../preview/locations/yard.js";
import { assignBrands } from "./brands.js";

export const PORT = Object.freeze({
  quay: 36, // quay edge (z): water beyond
  quayRoad: 20, // the quay road's centre line
  deckH: 4, // ship deck height
  ships: Object.freeze([
    // centre, half length (along x), half beam, the two gangway x's
    Object.freeze({ id: "A", x: -34, z: 66, len: 32, beam: 10, gangways: [-54, -14], stern: "west", color: 0xb8322a }),
    Object.freeze({ id: "B", x: 44, z: 66, len: 32, beam: 10, gangways: [26, 62], stern: "west", color: 0x1f4f8c }),
  ]),
  gangwayW: 4.5, // half width of a gangway (9 m)
});
const SIDEWALK = 2.4;
const N = (CITY_HALF * 2) | 0;
const cellOf = (v) => Math.floor(v + CITY_HALF);
const worldOf = (c) => -CITY_HALF + c + 0.5;
// (The middle columns 40 m: room for container yards and the facility
// modules; the ships' gangways come off the quay road at x = -54, -14, 26
// and 62.)
const XS = [-90, -54, -14, 26, 62, 90];
const ZS = [-90, -52, -14, PORT.quayRoad];

function graphFor() {
  const I = XS.length, J = ZS.length;
  const nodes = [];
  const at = (i, j) => nodes[i * J + j];
  for (let i = 0; i < I; i++) for (let j = 0; j < J; j++) nodes.push({ id: nodes.length, i, j, x: XS[i], z: ZS[j], ring: i === 0 || i === I - 1 || j === 0 || j === J - 1 });
  const AV_X = 3, AV_Z = 2; // avenues: x = 26, z = -14
  const wx = XS.map((_, i) => (i === 0 || i === I - 1 ? 11 : i === AV_X ? 14 : 11));
  const wz = ZS.map((_, j) => (j === 0 ? 11 : j === J - 1 ? 12 : j === AV_Z ? 14 : 11));
  const edges = [];
  const add = (a, b, o) => edges.push({ id: edges.length, a: a.id, b: b.id, kind: "road", curve: 0, pts: [{ x: a.x, z: a.z }, { x: b.x, z: b.z }], ...o });
  for (let i = 0; i < I; i++)
    for (let j = 0; j < J; j++) {
      const n = at(i, j);
      if (i < I - 1) add(n, at(i + 1, j), { width: wz[j], ring: j === 0 || j === J - 1, avenue: j === AV_Z, quay: j === J - 1, cell: [i, j, "h"] });
      if (j < J - 1) add(n, at(i, j + 1), { width: wx[i], ring: i === 0 || i === I - 1, avenue: i === AV_X, cell: [i, j, "v"] });
    }
  return { nodes, edges, xs: XS, zs: ZS, removed: [], overpass: null, at };
}

// Mounds for a ship: the flat deck and its two gangways (eased at both
// ends, so a car rolls on and off without a hop). `cliff`: driving off the
// edge of a deck or gangway drops the car (jumps.js).
function shipMounds(s) {
  const H = PORT.deckH;
  const deck = { x: s.x, z: s.z, ux: 1, uz: 0, len: s.len, w: s.beam, h: H, deck: true, cliff: true, hill: true, ship: s.id, takeoff: 99 };
  const len = (s.z - s.beam - PORT.quay) / 2;
  const ramps = s.gangways.map((gx) => ({ x: gx, z: PORT.quay + len, ux: 0, uz: 1, len: len + 0.6, w: PORT.gangwayW, h: H, ramp: true, cliff: true, hill: true, ship: s.id, takeoff: 99 }));
  return [deck, ...ramps];
}

export function buildPort(seed) {
  const R = mulberry32(seed);
  const graph = graphFor();
  const { at } = graph;
  // ---- exits: one gate in each land side (north, west, east).
  const exits = [];
  for (const s of [
    { name: "NORTH GATE", id: "north", dx: 0, dz: -1, n: at(2 + Math.floor(R() * 2), 0) },
    { name: "WEST GATE", id: "west", dx: -1, dz: 0, n: at(0, 1 + Math.floor(R() * 2)) },
    { name: "EAST GATE", id: "east", dx: 1, dz: 0, n: at(XS.length - 1, 1 + Math.floor(R() * 2)) },
  ]) {
    const n = s.n;
    exits.push({ id: `${s.id}-${Math.round(s.dx ? n.z : n.x)}`, name: s.name, dx: s.dx, dz: s.dz, x: s.dx ? s.dx * 140 : n.x, z: s.dz ? s.dz * 140 : n.z, anchor: { x: n.x, z: n.z } });
  }
  const { kind, near } = rasterRoads(graph, exits);
  // ---- ground: water past the quay, the apron and the outer strip paved.
  const KERB = RING + 5.5, QUAY = PORT.quay;
  for (let r = 0; r < N; r++)
    for (let c = 0; c < N; c++) {
      const x = worldOf(c), z = worldOf(r), i = r * N + c;
      if (z > QUAY) kind[i] = KIND.OUT; // water (drawn by the port renderer)
      else if (Math.max(Math.abs(x), Math.abs(z)) > CITY_HALF - 0.5) kind[i] = KIND.OUT;
      else if ((Math.abs(x) > KERB || z < -KERB || z > PORT.quayRoad + 6 + SIDEWALK) && kind[i] !== KIND.ROAD) kind[i] = KIND.PARKING;
    }
  const cellsIn = (x0, x1, z0, z1, fn) => {
    const lo = (v) => Math.max(0, Math.ceil(v + CITY_HALF - 0.5)), hi = (v) => Math.min(N - 1, Math.floor(v + CITY_HALF - 0.5));
    for (let r = lo(z0 + 0.01); r <= hi(z1 - 0.01); r++) for (let c = lo(x0 + 0.01); c <= hi(x1 - 0.01); c++) fn(r * N + c, worldOf(c), worldOf(r));
  };
  // ---- blocks: facility modules, container yards, warehouses.
  const blocks = latticeBlocks(graph);
  const blockAt = (i, j) => blocks.find((b) => b.i0 === i && b.j0 === j);
  const TYPES = {
    "1,0": "court", "3,0": "park", "3,1": "gas", "0,2": "gasDepot",
    "1,2": "containers", "2,2": "containers", "2,1": "containers",
  };
  for (const b of blocks) b.type = TYPES[`${b.i0},${b.j0}`] || "warehouse";
  const loc = {};
  for (const name of ["gas", "court", "park", "gasDepot"]) {
    const b = blocks.find((q) => q.type === name);
    loc[name] = { x: b.cx, z: b.cz };
  }
  setLocations(loc);
  const buildings = [], specialFeatures = [], trees = [];
  for (const b of blocks) {
    if (["gas", "court", "park", "gasDepot"].includes(b.type)) {
      cellsIn(b.kx0, b.kx1, b.kz0, b.kz1, (i, x, z) => {
        if (kind[i] === KIND.ROAD) return;
        if (Math.abs(x - b.cx) < 10 && Math.abs(z - b.cz) < 10) kind[i] = MODULE;
        else if (kind[i] === KIND.LAND) kind[i] = KIND.PLAZA;
      });
      continue;
    }
    if (b.type === "containers") {
      cellsIn(b.kx0, b.kx1, b.kz0, b.kz1, (i) => kind[i] === KIND.LAND && (kind[i] = MODULE));
      specialFeatures.push(yardPlan(b, R).feature);
      continue;
    }
    // Warehouses: two long sheds either side of a low drive-through hall
    // across the block (the hall breaks open, every shed can be brought
    // down by the building damage). Industrial colours, low.
    const x0 = b.kx0 + SIDEWALK, x1 = b.kx1 - SIDEWALK, z0 = b.kz0 + SIDEWALK, z1 = b.kz1 - SIDEWALK;
    const W = x1 - x0, D = z1 - z0;
    const hall = D <= 18 ? 9 : 0; // (a hall only where it reaches street to street)
    const side = (W - hall) / 2;
    const mk = (a0, a1, h, extra = {}) => buildings.push({ x: (a0 + a1) / 2, z: (z0 + z1) / 2, w: a1 - a0, d: D, h, color: Math.floor(R() * 6), district: "industrial", warehouse: true, ...extra });
    mk(x0, x0 + side, 7 + Math.round(R() * 4));
    if (hall) mk(x0 + side, x0 + side + hall, 4.5, { destructible: true });
    mk(x1 - side, x1, 7 + Math.round(R() * 4));
  }
  for (const b of buildings) cellsIn(b.x - b.w / 2, b.x + b.w / 2, b.z - b.d / 2, b.z + b.d / 2, (i) => kind[i] !== KIND.ROAD && (kind[i] = KIND.BUILT));
  // Street faces (as citygen): a destructible hall needs both ends open.
  const open = (x, z) => {
    const c = cellOf(x), r = cellOf(z);
    if (c < 0 || r < 0 || c >= N || r >= N) return false;
    const k = kind[r * N + c];
    return k === KIND.ROAD || k === KIND.WALK || k === KIND.ALLEY || k === KIND.LOT || k >= 7;
  };
  for (const b of buildings) {
    const probe = (fx, fz) => {
      let hit = 0, n = 0;
      const span = fx ? b.d : b.w;
      for (let s = -span / 2 + 0.5; s <= span / 2 - 0.5; s += 1) {
        n++;
        if (open(b.x + (fx ? fx * (b.w / 2 + 0.6) : s), b.z + (fz ? fz * (b.d / 2 + 0.6) : s))) hit++;
      }
      return n > 0 && hit / n > 0.5;
    };
    b.street = [probe(0, 1), probe(0, -1), probe(1, 0), probe(-1, 0)];
    b.through = b.street[0] && b.street[1] && b.d <= 18 ? "z" : null;
    b.destructible = !!(b.destructible && b.through);
  }
  // ---- ships, gangways, the quay.
  const mounds = PORT.ships.flatMap(shipMounds);
  const obstacles = [...locationSolids()];
  trees.push(...locationTrees());
  const shipSolids = [], deckFeatures = [];
  for (const s of PORT.ships) {
    const H = PORT.deckH, zN = s.z - s.beam, zS = s.z + s.beam, xW = s.x - s.len, xE = s.x + s.len;
    // Bulwarks (the hull's edge, solid, never breaks): along both long
    // sides (open where the gangways come on), the ends open (a car
    // driving off the bow or stern drops into the water).
    const gaps = s.gangways.map((g) => [g - PORT.gangwayW - 0.4, g + PORT.gangwayW + 0.4]).sort((a, b) => a[0] - b[0]);
    let from = xW;
    for (const [g0, g1] of [...gaps, [xE, xE]]) {
      if (g0 - from > 0.5) shipSolids.push({ x: (from + g0) / 2, z: zN - 0.3, w: g0 - from, d: 0.6, kind: "bulwark", ship: s.id, top: H + 1.1 });
      from = g1;
    }
    shipSolids.push({ x: s.x, z: zS + 0.3, w: 2 * s.len, d: 0.6, kind: "bulwark", ship: s.id, top: H + 1.1 });
    // Gangway sides.
    for (const g of s.gangways)
      for (const sd of [-1, 1]) shipSolids.push({ x: g + sd * (PORT.gangwayW + 0.3), z: (QUAY + zN) / 2, w: 0.6, d: zN - QUAY, kind: "bulwark", ship: s.id, top: H / 2 + 1.1 });
    // The bridge house across the whole stern (west end of A, east end of
    // B), wall to wall: no pocket beside it to get wedged in.
    const sternX = s.stern === "west" ? xW + 4 : xE - 4;
    shipSolids.push({ x: sternX, z: s.z, w: 8, d: 2 * s.beam, kind: "bridgeHouse", ship: s.id, top: H + 9 });
    // On deck (all breakable): container stacks between the gangways and
    // the bow, railings inside the bulwarks, cargo, a light tower.
    const f = { kind: "cargo", items: [], flyers: [], vehicles: [], solids: [], containers: [], deck: s.id, baseY: H + 0.05 };
    const COLS = [0xd62f2a, 0x2457c5, 0x2fa36b, 0xf0781e, 0xf5c01a, 0x1f6e6a, 0x8a3ab8, 0xe8e4da];
    const bowX = s.stern === "west" ? xE - 10 : xW + 10;
    let stack = 0;
    for (const [cx, cz] of [[bowX, s.z - 4.5], [bowX, s.z + 5.5], [s.x, s.z + 6.5]]) {
      const n = 2 + (R() < 0.5 ? 1 : 0);
      for (let lv = 0; lv < n; lv++) f.containers.push({ x: cx, z: cz, y: H + 0.05 + lv * CONTAINER.h, ry: 0, level: lv, stack, color: COLS[Math.floor(R() * COLS.length)], base: H + 0.05 });
      stack++;
    }
    for (let x = xW + 1.5; x < xE - 1.5; x += 2.4) {
      if (gaps.some(([g0, g1]) => x > g0 - 1 && x < g1 + 1)) continue;
      if (Math.abs(x - sternX) < 5) continue;
      f.flyers.push({ kind: "depotFence", x, z: zN + 0.5, y: H + 0.05, ry: 0 });
      f.flyers.push({ kind: "depotFence", x, z: zS - 0.5, y: H + 0.05, ry: 0 });
    }
    // Railings across the open bow (they break: past them, the water).
    const bowEnd = s.stern === "west" ? xE - 0.6 : xW + 0.6;
    for (let z = zN + 1.5; z < zS - 1; z += 2.4) f.flyers.push({ kind: "depotFence", x: bowEnd, z, y: H + 0.05, ry: Math.PI / 2 });
    for (const [dx, dz] of [[-12, -6], [8, -6], [-4, 7]]) f.flyers.push({ kind: "cargo", x: s.x + dx, z: s.z + dz, y: H + 0.05, ry: R() * 3, color: COLS[Math.floor(R() * COLS.length)] });
    f.flyers.push({ kind: "pipe", x: s.x + 14, z: s.z + 7, y: H + 0.05, ry: 0 });
    f.flyers.push({ kind: "lightTower", x: s.x - 4, z: s.z - 7.5, y: H + 0.05, ry: 0 });
    deckFeatures.push(f);
  }
  // The quay kerb: low and solid, open at the gangways.
  const quaySolids = [];
  const mouths = PORT.ships.flatMap((s) => s.gangways).map((g) => [g - PORT.gangwayW - 0.4, g + PORT.gangwayW + 0.4]).sort((a, b) => a[0] - b[0]);
  let qx = -CITY_HALF;
  for (const [g0, g1] of [...mouths, [CITY_HALF, CITY_HALF]]) {
    // (In pieces under 40 m: a container shoved against it still stops.)
    for (let a = qx; a < g0 - 0.5; a += 36) {
      const b = Math.min(g0, a + 36);
      quaySolids.push({ x: (a + b) / 2, z: QUAY - 0.35, w: b - a, d: 0.7, kind: "quay" });
    }
    qx = g1;
  }
  // Ship-to-shore cranes on the apron (their legs solid, the road under
  // them clear): one beside each ship's middle.
  const quayCranes = PORT.ships.map((s) => ({ x: s.x, z: 31, ry: 0, legs: [[-7, -4.5], [7, -4.5], [-7, 4.5], [7, 4.5]].map(([dx, dz]) => ({ x: s.x + dx, z: 31 + dz })) }));
  for (const c of quayCranes) for (const l of c.legs) if (l.z < QUAY - 1) obstacles.push({ x: l.x, z: l.z, w: 1, d: 1, kind: "craneFoot" });
  // A low edge wall on the three land sides, open at the gates.
  for (const [axis, s] of [["x", -1], ["z", -1], ["z", 1]]) {
    const ex = exits.find((e) => (axis === "x" ? e.dz === s : e.dx === s));
    const cut = ex ? (axis === "x" ? ex.anchor.x : ex.anchor.z) : null;
    const lo0 = -CITY_HALF, hi0 = axis === "z" ? QUAY : CITY_HALF;
    const spans = cut == null ? [[lo0, hi0]] : [[lo0, cut - 7], [cut + 7, hi0]];
    for (const [lo, hi] of spans) {
      const c = (lo + hi) / 2, L = hi - lo, o = s * 107.6;
      obstacles.push(axis === "x" ? { x: c, z: o, w: L, d: 0.8, kind: "edge-wall" } : { x: o, z: c, w: 0.8, d: L, kind: "edge-wall" });
    }
  }
  // ---- the graph with the gangways and decks (flat: the mounds carry the
  // height), alleys none, exits as stubs.
  const nodes = graph.nodes.map(({ id, x, z, ring }) => ({ id, x, z, ring }));
  const edges = graph.edges.map((e) => ({ ...e }));
  const node = (x, z) => {
    const n = { id: nodes.length, x, z, ring: false, deck: true };
    nodes.push(n);
    return n;
  };
  const link = (a, b, width, o = {}) => edges.push({ id: edges.length, a: a.id, b: b.id, kind: "road", width, curve: 0, deck: true, pts: [{ x: a.x, z: a.z }, { x: b.x, z: b.z }], ...o });
  const decks = [];
  for (const s of PORT.ships) {
    const zN = s.z - s.beam;
    const ends = s.gangways.map((gx) => {
      const q = nodes.find((n) => n.x === gx && n.z === PORT.quayRoad);
      const foot = node(gx, QUAY), top = node(gx, zN), d = node(gx, s.z);
      link(q, foot, 9, { apron: true });
      link(foot, top, 9, { gangway: true, ship: s.id });
      link(top, d, 9, { ship: s.id });
      return d;
    });
    link(ends[0], ends[1], 12, { ship: s.id, onDeck: true });
    decks.push({ ship: s.id, nodes: ends.map((n) => n.id) });
  }
  for (const e of exits) edges.push({ id: edges.length, kind: "exit", width: 11, pts: [{ ...e.anchor }, { x: e.anchor.x + e.dx * 18, z: e.anchor.z + e.dz * 18 }], a: null, b: null });
  // ---- street furniture, flyers, parked cars (as citygen), clear of the
  // modules, yards and every solid.
  const allSolids = [...obstacles, ...shipSolids, ...quaySolids];
  const modules = Object.values(loc);
  const inYard = (x, z) => blocks.some((b) => b.type === "containers" && x > b.kx0 + SIDEWALK - 0.3 && x < b.kx1 - SIDEWALK + 0.3 && z > b.kz0 + SIDEWALK - 0.3 && z < b.kz1 - SIDEWALK + 0.3);
  const clearOf = (x, z, pad) => z < QUAY - 1 && !inYard(x, z) && !modules.some((m) => Math.abs(m.x - x) < 10 + pad && Math.abs(m.z - z) < 10 + pad) && !allSolids.some((q) => Math.abs(q.x - x) < q.w / 2 + pad && Math.abs(q.z - z) < q.d / 2 + pad);
  const roadGraph = { nodes: graph.nodes, edges: graph.edges };
  const streetProps = placeStreetProps(roadGraph, kind, near, R, buildings).filter((p) => clearOf(p.x, p.z, 0.2));
  const flyers = placeFlyers({ graph: roadGraph, kind, near, R, buildings, streetProps, plazas: [], markets: [], lots: [], stations: [], parks: [] }).filter((f) => clearOf(f.x, f.z, 0.4));
  const parking = kerbParking(roadGraph, kind, R).filter((p) => clearOf(p.x, p.z, 1.5));
  // Apron cargo (breakable): pallets and crates between the cranes.
  const apron = { kind: "cargo", items: [], flyers: [], vehicles: [], solids: [], containers: [] };
  for (const s of PORT.ships)
    for (const dx of [-22, -12, 12, 22]) {
      const x = s.x + dx;
      if (s.gangways.some((g) => Math.abs(g - x) < 7)) continue;
      apron.flyers.push({ kind: "cargo", x, z: 33, y: 0.05, ry: R() * 3, color: [0xd62f2a, 0x2457c5, 0xf0781e][Math.floor(R() * 3)] });
      apron.flyers.push({ kind: "pipe", x: x + 2.5, z: 33.6, y: 0.05, ry: Math.PI / 2 });
    }
  const features = [...parkPlan([], 0.4), ...specialFeatures, ...deckFeatures, apron];
  features.push({ kind: "gasdepot", items: [], vehicles: [], flyers: depotFlyers(), solids: [] });
  features.push({ kind: "street", items: [], vehicles: [], flyers, solids: [] });
  for (const f of features) obstacles.push(...f.solids);
  obstacles.push(...shipSolids, ...quaySolids);
  // (Shop brands only on the non-warehouse frontage: none here but kept
  // for the fuel depot sign.)
  const brandStats = assignBrands(buildings.filter((b) => !b.warehouse), seed, [loc.gasDepot]);
  const startEdge = { x: 26, z: -33 };
  const start = { x: startEdge.x, z: startEdge.z, angle: 0, along: { x: 0, z: -1 } };
  return {
    id: "port",
    seed,
    brandStats,
    procedural: true,
    modular: true,
    port: true,
    buildings,
    parks: [],
    obstacles,
    lots: [],
    plazas: [],
    markets: [],
    flyers: [],
    stations: [],
    trees,
    alleys: [],
    miniPassages: [],
    exits,
    overpasses: [],
    graph: { nodes, edges },
    streetProps,
    parking,
    start,
    counts: { warehouse: blocks.filter((b) => b.type === "warehouse").length, containers: 3, landmark: 4 },
    blocks: blocks.map(({ type, cx, cz, w, d, kx0, kx1, kz0, kz1 }) => ({ type, cx, cz, w, d, kx0, kx1, kz0, kz1 })),
    locations: { gas: { ...loc.gas }, court: { ...loc.court }, park: { ...loc.park }, gasDepot: { ...loc.gasDepot } },
    features,
    yards: [],
    arches: [],
    mounds,
    // Map-only data for the port renderer and the water handling.
    water: [{ x0: -CITY_HALF - 60, x1: CITY_HALF + 60, z0: QUAY, z1: CITY_HALF + 60 }],
    ground: { x0: -CITY_HALF, x1: CITY_HALF, z0: -CITY_HALF, z1: QUAY },
    ships: PORT.ships.map((s) => ({ ...s, deckH: PORT.deckH, zN: s.z - s.beam, zS: s.z + s.beam, xW: s.x - s.len, xE: s.x + s.len })),
    decks,
    quayCranes,
    raster: { kind, near, N, CELL: 1, half: CITY_HALF },
  };
}

// Checks that make the port playable (a failed one is regenerated).
export function validatePort(L) {
  const problems = [];
  const solids = [...L.buildings, ...L.obstacles];
  // Roads connected (gangways and decks included).
  const adj = new Map(L.graph.nodes.map((n) => [n.id, []]));
  for (const e of L.graph.edges) if (e.a != null) (adj.get(e.a).push(e.b), adj.get(e.b).push(e.a));
  const seen = new Set([0]), st = [0];
  while (st.length) for (const m of adj.get(st.pop())) if (!seen.has(m)) seen.add(m), st.push(m);
  if (seen.size !== L.graph.nodes.length) problems.push("roads not connected");
  // Clearance for a police car along every road, gangway and deck.
  const r = 1.45;
  for (const e of L.graph.edges) {
    if (e.a == null) continue;
    const a = e.pts[0], b = e.pts[1], len = Math.hypot(b.x - a.x, b.z - a.z);
    for (let s = 0; s <= len; s += 2) {
      const x = a.x + ((b.x - a.x) * s) / len, z = a.z + ((b.z - a.z) * s) / len;
      if (solids.some((q) => Math.abs(q.x - x) < q.w / 2 + r && Math.abs(q.z - z) < q.d / 2 + r)) {
        problems.push(`${e.deck ? "deck" : "road"} ${e.id} blocked at ${x.toFixed(1)},${z.toFixed(1)}`);
        break;
      }
    }
  }
  const clearAt = (x, z, rad) => !solids.some((q) => Math.abs(q.x - x) < q.w / 2 + rad && Math.abs(q.z - z) < q.d / 2 + rad);
  if (!clearAt(L.start.x, L.start.z, 3)) problems.push("start blocked");
  for (const d of [6, 12]) if (!clearAt(L.start.x - L.start.along.x * d, L.start.z - L.start.along.z * d, 2)) problems.push("police start blocked");
  if (L.exits.length < 3) problems.push("too few exits");
  for (const e of L.exits) if (!clearAt(e.anchor.x + e.dx * 10, e.anchor.z + e.dz * 10, 2)) problems.push(`exit ${e.id} blocked`);
  for (const k of ["gas", "court", "park", "gasDepot"]) if (!L.locations?.[k]) problems.push(`missing ${k}`);
  if (L.ships.length !== 2) problems.push("two ships");
  for (const s of L.ships) if (s.gangways.length < 2) problems.push(`ship ${s.id}: fewer than two ways on`);
  // Water share (of the 216 m square).
  const land = (L.ground.z1 - L.ground.z0) * (L.ground.x1 - L.ground.x0), all = (2 * CITY_HALF) ** 2;
  const water = 1 - land / all;
  if (water < 0.3 || water > 0.36) problems.push(`water ${(water * 100).toFixed(0)}%`);
  return { ok: problems.length === 0, problems };
}

export function generatePort(seed = randomSeed()) {
  const tried = [];
  for (let attempt = 0; attempt < 12; attempt++) {
    const s = (seed + attempt * 7919) >>> 0;
    const L = buildPort(s);
    const v = validatePort(L);
    if (v.ok) {
      L.seed = seed;
      L.mapSeed = s;
      L.attempts = attempt + 1;
      return L;
    }
    tried.push({ seed: s, problems: v.problems.slice(0, 4) });
  }
  throw new Error(`No valid port for seed ${seed}: ${JSON.stringify(tried.slice(-2))}`);
}
