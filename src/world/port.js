// PORT CITY (MAP 02): a harbour on the downtown frame (216 x 216 m, the same
// edge and gates), built from the same pieces so every shared system
// (driving, collision, camera, road navigation, police, target, boss, city
// life, destruction, CITY CHAOS) runs on it as on downtown.
//
//   land     (map redesign) a band across the middle, |z| < 52: a 5 x 2
//            lattice of blocks between the two quay roads (z = +-36) and
//            the middle avenue (z = 0, the stone viaduct), 10 m paved
//            aprons to the quay edges; blocks of historic houses, timber
//            warehouses (they collapse; a drive-through hall in some), the
//            harbour's own facilities (port-districts.js: a rum distillery,
//            a shipyard, a fountain square with a café; no fuel station,
//            no gas depot). Which block is which is shuffled every run (by
//            the seed), as are the houses, hills, sites, the waterfront
//            zones (fish market, boat yard, repair, cargo, café), the
//            lighthouse corner, the ships' berths and the viaduct, and the
//            third gate.
//   water    north of the north quay and south of the south quay: about
//            half the map
//   ships    ship 1 (A) off the north quay, ship 2 (B) off the south quay,
//            fixed; two gangways each (ramps from the apron up to the
//            deck, 4 m up); decks 80 x 32 m with a loop road; railings,
//            cargo and the explosive kit on deck break; hulls, bulwarks
//            and gangways do not
//   pier     the red lighthouse on a stone pier off the south quay's west
//            end
//   edges    the downtown edge wall and gates (with the NO ENTRY sign) on
//            the two land sides (west, east); the quay edges have a low
//            kerb, open only at the gangways and the pier
//
// Heights (decks, gangways) are mounds (game/jumps.js): every car (player,
// police, target, boss, traffic) rides them with the same physics as the
// hill streets; the road graph stays flat, so the navigation needs nothing
// new. Water: layout.water (rects); a car that ends up in it sinks and is
// brought back (simulation.js), loose pieces and containers that fall in
// sink (locations runtime).
import { ACCESS, EXPLOSIVE, accessAreas, inAccess, lighthouseArea } from "./port-access.js";
import { KIND, CITY_HALF, latticeBlocks, rasterFrame, mulberry32, randomSeed, rasterRoads, placeStreetProps, placeFlyers, kerbParking, MODULE, placeOverpasses, rampSolids, packZone, cutMiniPassages } from "./citygen.js";
import { composition as drawComposition } from "./composition.js";
import { playableProblems } from "./reach.js";
import { sitePlan } from "../preview/locations/sites.js";
import { yardPlan } from "../preview/locations/yard.js";
import { PASSAGE, makePassage, splitForPassage } from "./passages.js";
import { hillStreets } from "../preview/locations/dunes.js";
import { setLocations } from "../preview/locations/layout-consts.js";
import { portModule, waterfrontZones, MODULE_TYPES } from "./port-districts.js";
import { parkLayout, squareLayout } from "./port-gardens.js";
import { assignBrands } from "./brands.js";
import { styleTown, varyStoreys, placeLandmarks, placeSpecials } from "./port-style.js";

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

export const PORT = Object.freeze({
  // (Refinement: the land ends at z = -2, half the map is harbour; the
  // ships are the big playground: decks 80 x 32 m, twice the first ones,
  // with the same-size railings, containers and fittings.)
  // (Map redesign: the town is a band across the middle, |z| < 52, the
  // harbour on both sides; ship 1 moored off the north quay, ship 2 off
  // the south quay, so the cargo run crosses the town.)
  quay: 52, // quay edges at z = +-52: water beyond
  quayRoad: 36, // the quay roads' centre lines (z = +-36)
  deckH: 4, // ship deck height
  ships: Object.freeze([
    // centre, half length (along x), half beam, the two gangway x's; side:
    // -1 north of the town, +1 south
    Object.freeze({ id: "A", side: -1, x: -48, z: -84, len: 40, beam: 16, gangways: [-54, -14], stern: "west", color: 0xb8322a }),
    Object.freeze({ id: "B", side: 1, x: 54, z: 84, len: 40, beam: 16, gangways: [26, 62], stern: "east", color: 0x1f4f8c }),
  ]),
  lane: 7, // the deck loop's two lanes: ship centre line +- this
  gangwayW: 4.5, // half width of a gangway (9 m: wide boarding ramps)
});
const SIDEWALK = 2.4;
// V2.0 land expansion: the mainland reaches 150 m either side of the
// middle (it stopped at the downtown edge, 108 m): a new column of blocks
// each side and a wide outer ring road (x = +-130, 14 m) round the town
// with the two quay roads, the fast way round for the quick cars. The map
// frame grows to match (300 x 300 m, water north and south as before);
// the ships, the harbour and the lighthouse pier keep their size.
export const PORT_FRAME = Object.freeze({ half: 150, ring: 130, ringWidth: 14, gate: 182 });
const PH = PORT_FRAME.half, RING_X = PORT_FRAME.ring, GATE = PORT_FRAME.gate;
// (Final polish: each surface its own stone - the streets a darker,
// greyer cobble; the quayside apron and the pier warm sandstone flags; the
// squares a cream paving laid on the diagonal. Exact colours: the ground
// shader keys its textures on them, render/pbr.js.)
export const PORT_THEME = Object.freeze({ road: 0x5e5955, marking: 0xe8dcc0, dock: 0xcfb183, plaza: 0xdccaa0 });
const N = (PH * 2) | 0;
const cellOf = (v) => Math.floor(v + PH);
const worldOf = (c) => -PH + c + 0.5;
// (The middle columns 40 m: room for container yards and the facility
// modules; the ships' gangways come off the quay road at x = -54, -14, 26
// and 62.)
// (V2.0 expansion: the outer columns x = -130 and 130, the old ring
// x = -90 / 90 now a town street.)
// (Map diversity pass: the town's street lines are drawn per run - see
// portLattice - these are the first build's, the defaults.)
const XS0 = Object.freeze([-RING_X, -90, -54, -14, 26, 62, 90, RING_X]);
let XS = [...XS0];
let ZS = [-PORT.quayRoad, 0, PORT.quayRoad];
let AV_X = 4;
const AV_Z = 1;
// This run's street lines (map diversity pass): 5-7 streets across the
// town between the outer ring roads, 29-48 m apart (dense maps: more and
// closer; open maps: fewer, longer blocks), the middle avenue a few
// metres off the middle, one cross avenue (14 m) anywhere but the ends.
function portLattice(R, comp) {
  const k = comp.dense > 0.7 ? 7 : comp.open > 0.7 ? 5 : R() < 0.2 ? 5 : R() < 0.25 ? 7 : 6;
  for (let t = 0; t < 40; t++) {
    const x0 = -(84 + Math.round(R() * 12)), x1 = 84 + Math.round(R() * 12);
    const p = Array.from({ length: k - 1 }, () => 0.8 + R() * 0.4), sum = p.reduce((a, v) => a + v, 0);
    const lines = [x0];
    for (const v of p) lines.push(lines.at(-1) + ((x1 - x0) * v) / sum);
    const xs = lines.map((v) => Math.round(v));
    const gaps = xs.slice(1).map((v, i) => v - xs[i]);
    if (gaps.some((g) => g < 29 || g > 48)) continue;
    const zm = Math.round((R() - 0.5) * 12);
    return { xs: [-RING_X, ...xs, RING_X], zs: [-PORT.quayRoad, zm, PORT.quayRoad], avX: 2 + Math.floor(R() * (k - 2)) };
  }
  return { xs: [...XS0], zs: [-PORT.quayRoad, 0, PORT.quayRoad], avX: 4 };
}
// The lighthouse pier (off the west end of the quay, clear of ship A's
// stern): a 9 m stone pier out to a platform with a loop road round the
// red lighthouse. Ground level, walled both sides (a low parapet).
// (Map redesign: off the south quay's west end, the platform 14 m out.)
const PZ = 6; // (the platform's z shift from its first place)
// The pier as first built (south-west corner); pierAt(mx, mz) mirrors it to
// any corner of the waterfront (mx -1: east, mz -1: north quay).
// (V2.0 expansion: the whole pier moved 40 m west with the quay's end.)
const PX = -40;
const PIER0 = Object.freeze({
  x: -101 + PX, w: ACCESS.pierW, z0: 52, z1: 66, // the pier strip
  // (Detail pass: the platform reaches east into a waterfront plaza with
  // a terrace of small shops, cafe tables and cargo.)
  plat: Object.freeze({ x0: -107 + PX, x1: -45 + PX, z0: 66, z1: 104 }), // the platform
  loop: Object.freeze([[-101 + PX, 72], [-74 + PX, 72], [-74 + PX, 96], [-101 + PX, 96]]),
  light: Object.freeze({ x: -87.5 + PX, z: 84 }),
  side: 1,
});
// The lighthouse district drawn per run (map diversity pass), in the
// south-west frame with the loop east of the pier strip (side +1; side
// -1 mirrors it round the strip): where the strip leaves the quay (past
// the ring road's end as first built, or off the quay road between the
// first streets), how far out the platform lies (10-22 m of strip), its
// size (46-64 x 33-42 m), where the strip comes onto it (the entrance:
// near one end or further along), the loop round the tower (22-28 x
// 20-26 m) and the tower in its middle.
function pierShape(R, xs) {
  for (let t = 0; t < 60; t++) {
    const x = R() < 0.3 ? -141 : -126 + Math.round(R() * 34);
    if (xs.some((v) => Math.abs(v - x) < 11)) continue;
    const len = 10 + Math.round(R() * 12), W = 46 + Math.round(R() * 18), D = 33 + Math.round(R() * 9);
    const Lw = 22 + Math.round(R() * 6), Ld = Math.min(D - 14, 20 + Math.round(R() * 6));
    // (Room past the lighthouse loop for the row of three waterfront
    // shops and a plaza before them: the loop's kerb, a column of cafe
    // sets and stalls, a 7.2 m shop row.)
    const room = W - Lw - 20;
    if (room < 6) continue;
    const back = 6 + Math.round(R() * Math.min(room - 6, 16));
    const side = R() < 0.5 ? 1 : -1;
    const x0 = side > 0 ? x - back : x - (W - back), x1 = x0 + W;
    if (x0 < -(PH - 3) || x1 > -30) continue;
    const z0 = 52 + len, z1 = z0 + D;
    // (Local frame: side +1; pierAt mirrors round the strip for -1.)
    const lx0 = x - back, lx1 = lx0 + W, lz = z0 + 6;
    return {
      x, w: ACCESS.pierW, z0: 52, z1: z0, side, back,
      plat: { x0: lx0, x1: lx1, z0, z1 },
      loop: [[x, lz], [x + Lw, lz], [x + Lw, lz + Ld], [x, lz + Ld]],
      light: { x: x + Lw / 2, z: lz + Ld / 2 },
    };
  }
  return { ...PIER0, plat: { ...PIER0.plat }, loop: PIER0.loop.map((q) => [...q]), light: { ...PIER0.light } };
}
export function pierAt(mx = 1, mz = 1, P = PIER0) {
  // (Local -> south-west frame: mirrored round the strip for side -1;
  // then mirrored to this run's corner.)
  const side = P.side || 1;
  const S = (x) => (side > 0 ? x : 2 * P.x - x);
  const X = (x) => S(x) * mx, Z = (z) => z * mz;
  const plat = [X(P.plat.x0), X(P.plat.x1)];
  return {
    mx, mz, side, sx: mx * side, corner: `${mz > 0 ? "south" : "north"}-${mx > 0 ? "west" : "east"}`,
    x: X(P.x), w: P.w, z0: Math.min(Z(P.z0), Z(P.z1)), z1: Math.max(Z(P.z0), Z(P.z1)), quayZ: mz * PORT.quay,
    plat: { x0: Math.min(...plat), x1: Math.max(...plat), z0: Math.min(Z(P.plat.z0), Z(P.plat.z1)), z1: Math.max(Z(P.plat.z0), Z(P.plat.z1)) },
    loop: P.loop.map(([x, z]) => [X(x), Z(z)]),
    light: { x: X(P.light.x), z: Z(P.light.z) },
    shape: P,
    map: (x, z) => [X(x), Z(z)],
  };
}
export const PIER = pierAt(1, 1);
const segDist = (x, z, a, b) => {
  const dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz || 1;
  const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / L2));
  return Math.hypot(x - a.x - t * dx, z - a.z - t * dz);
};
function graphFor(R, st, merge = null, corr = "mid", avoidX = []) {
  const I = XS.length, J = ZS.length;
  const nodes = [];
  const at = (i, j) => nodes[i * J + j];
  for (let i = 0; i < I; i++) for (let j = 0; j < J; j++) nodes.push({ id: nodes.length, i, j, x: XS[i], z: ZS[j], ring: i === 0 || i === I - 1 || j === 0 || j === J - 1 });
  // (The outer ring: 14 m, room to overtake at speed; the cross avenue
  // 14 m; the town's streets 10-12 m by the map's composition, one or two
  // single-lane streets on denser maps.)
  const wx = XS.map((_, i) => (i === 0 || i === I - 1 ? PORT_FRAME.ringWidth : i === AV_X ? 14 : st.widths[Math.floor(R() * st.widths.length)]));
  for (const i of shuffle(XS.map((_, i) => i).filter((i) => i > 0 && i < I - 1 && i !== AV_X), R).slice(0, st.lanes)) wx[i] = 7.5;
  // (The middle avenue carries the stone viaduct: 14-18 m; 18 m under the
  // viaduct, a lane either side of its ramps and piers, as downtown's
  // elevated road.)
  // (Final polish: the viaduct's corridor - the north quay road, the
  // middle avenue or the south quay road, by the seed. A quay road that
  // carries it is 18 m too, widened inland: its outer kerb, the apron,
  // the cranes and the gangway mouths stay where they were.)
  const jv = corr === "north" ? 0 : corr === "south" ? J - 1 : AV_Z;
  const wz = ZS.map((_, j) => (j === jv && j !== AV_Z ? 18 : j === 0 || j === J - 1 ? 12 : j === AV_Z ? st.midW : 11));
  const edges = [];
  const add = (a, b, o) => edges.push({ id: edges.length, a: a.id, b: b.id, kind: "road", curve: 0, pts: [{ x: a.x, z: a.z }, { x: b.x, z: b.z }], ...o });
  for (let i = 0; i < I; i++)
    for (let j = 0; j < J; j++) {
      const n = at(i, j);
      if (i < I - 1) add(n, at(i + 1, j), { width: wz[j], ring: j === 0 || j === J - 1, avenue: j === AV_Z, quay: j === 0 || j === J - 1, cell: [i, j, "h"] });
      if (j < J - 1) add(n, at(i, j + 1), { width: wx[i], ring: i === 0 || i === I - 1, avenue: i === AV_X, cell: [i, j, "v"], ...(wx[i] < 8 ? { narrow: true } : {}) });
    }
  // The old town's stone viaducts: elevated roads on arches along the
  // middle avenue, over two or more crossings (the same road, ramps, piers
  // and two-level driving as downtown's elevated roads; citygen), one or
  // two by the map's composition, where and how high by the seed.
  // (Environment pass: a second section in about a third of the towns
  // whose composition asks for one - short, long end to end or two apart
  // along the avenue, as the seed falls.)
  const count = Math.min(2, st.viaducts + (merge && merge.vR() < 0.35 ? 1 : 0));
  // (On a quay road: no ramp near a pier's mouth - the road out to the
  // lighthouse - nor over a gangway's street; the lattice's junctions
  // keep the feet clear of the others.)
  const opts = { I, J, avX: [AV_X], avZ: [jv], at, count, opH: st.opH, straightOnly: true, minLen: 0 };
  if (jv !== AV_Z) {
    const piersX = avoidX.filter((q) => q.side === (jv === 0 ? -1 : 1)).map((q) => q.x);
    opts.accept = (c) => c.pts.every((p) => piersX.every((x) => Math.abs(p.x - x) > 26));
  }
  const overpasses = placeOverpasses(nodes, edges, R, opts);
  for (const op of overpasses) op.style = "stone";
  // (Environment pass: block merges. Now and then a cross street between
  // two blocks of a row is not built: the two make one big block - a
  // harbour park, a long market, a shipyard, a square, or a long terrace
  // with mini passages through it. Never the avenue, the ring, a street
  // a gangway or a pier comes down to, a viaduct's street or a narrow
  // lane; drawn from a stream of their own.)
  const removed = [];
  if (merge) {
    const RM = merge.R, want = RM() < 0.3 ? 0 : RM() < 0.7 ? 1 : 2;
    const cand = [];
    for (let i = 1; i < I - 1; i++)
      for (let j = 0; j < J - 1; j++) {
        // (A gangway's or a pier's street only on its own quay's row.)
        const row = j === 0 ? -1 : 1;
        if (i === AV_X || merge.keep.some((k) => k.side === row && Math.abs(k.x - XS[i]) < 1)) continue;
        // (Not the row a quay corridor's wide road runs along: its blocks
        // are 6 m shallower, too thin to make one big block of.)
        if (jv !== AV_Z && j === (jv === 0 ? 0 : J - 2)) continue;
        const e = edges.find((q) => q.cell?.[0] === i && q.cell[1] === j && q.cell[2] === "v");
        const near = (op) => [0.25, 0.5, 0.75].some((t) => {
          const z = ZS[j] + (ZS[j + 1] - ZS[j]) * t;
          return (op.pts || []).some((p, k, a) => k > 0 && segDist(XS[i], z, a[k - 1], p) < (op.W || 10) / 2 + 6);
        });
        if (!e || e.narrow || overpasses.some(near)) continue;
        cand.push({ i, j, e });
      }
    for (let k = cand.length - 1; k > 0; k--) {
      const m = Math.floor(RM() * (k + 1));
      [cand[k], cand[m]] = [cand[m], cand[k]];
    }
    for (const c of cand) {
      if (removed.length >= want) break;
      // (Not two merges sharing a block.)
      if (removed.some((r) => r.cells.some(([p, q]) => q === c.j && (p === c.i - 1 || p === c.i)))) continue;
      edges.splice(edges.indexOf(c.e), 1);
      removed.push({ cells: [[c.i - 1, c.j], [c.i, c.j]], merged: true, x: XS[c.i] });
    }
  }
  edges.forEach((e, k) => (e.id = k));
  return { nodes, edges, xs: XS, zs: ZS, removed, overpasses, overpass: overpasses[0] || null, at, corridor: corr };
}

// Mounds for a ship: the flat deck and its two gangways (eased at both
// ends, so a car rolls on and off without a hop). `cliff`: driving off the
// edge of a deck or gangway drops the car (jumps.js).
function shipMounds(s) {
  const H = PORT.deckH;
  const deck = { x: s.x, z: s.z, ux: 1, uz: 0, len: s.len, w: s.beam, h: H, deck: true, cliff: true, hill: true, ship: s.id, takeoff: 99 };
  const sd = s.side, len = (Math.abs(s.z) - s.beam - PORT.quay) / 2;
  const ramps = s.gangways.map((gx) => ({ x: gx, z: sd * (PORT.quay + len), ux: 0, uz: sd, len: len + 0.6, w: PORT.gangwayW, h: H, ramp: true, cliff: true, hill: true, ship: s.id, takeoff: 99 }));
  return [deck, ...ramps];
}

export function buildPort(seed, comp = null, plain = false, corr = "mid") {
  // (The shared raster helpers work on this map's frame while it is built.)
  rasterFrame(PH);
  try {
    return buildPortIn(seed, comp || drawComposition(seed, PORT_SALT), plain, corr);
  } finally {
    rasterFrame();
    XS = [...XS0];
    ZS = [-PORT.quayRoad, 0, PORT.quayRoad];
    AV_X = 4;
  }
}
const PORT_SALT = 0x51ed270b;
// The port's structural knobs from its composition weights.
function portStructure(c, R) {
  return {
    widths: c.dense > 0.65 ? [10, 10, 11] : c.open > 0.65 ? [11, 12, 12] : [10, 11, 11, 12],
    lanes: Math.min(2, Math.floor(R() * (1 + c.dense * 2.2))),
    midW: c.open > 0.6 ? 18 : [14, 16, 18][Math.floor(R() * 3)],
    viaducts: c.elevated > 0.6 ? 2 : 1,
    opH: () => Math.round((4.9 + c.elevated * 0.7 + R() * 0.4) * 10) / 10,
    hills: Math.max(1, Math.round(1 + c.hill * 5 + (R() - 0.5))),
    hScale: Math.round((0.85 + c.hill * 0.35) * 100) / 100,
  };
}
// Footprints (half extents) of the explosive breakables (hazards.js).
const HZ_HALF = { magazine: [3.4, 1.5], powder: [3.05, 1.25], keg: [0.9, 0.9], drums: [0.9, 0.9], barrels: [1.7, 0.9], tank: [3.4, 1.5], hazmat: [3.05, 1.25], still: [1.1, 1.1], pump: [0.8, 1.7], cart: [1.2, 0.8] };
function keepAccessClear(features, ships, piers) {
  const areas = accessAreas(ships, piers);
  const lh = piers.map((P) => lighthouseArea(P));
  const inLh = (h) => lh.some((rs) => rs.some((r) => h.x > r.x0 && h.x < r.x1 && h.z > r.z0 && h.z < r.z1));
  const kept = [], stats = { removed: 0, spaced: 0, overlap: 0 };
  for (const f of features) {
    if (!f.hazards?.length) continue;
    const drop = new Set();
    for (const h of f.hazards) {
      if (!EXPLOSIVE.has(h.type)) continue;
      const half = HZ_HALF[h.type] || [0.9, 0.9];
      if (inAccess(areas, h, half)) (drop.add(h), stats.removed++);
      else if (kept.some((k) => Math.hypot(k.x - h.x, k.z - h.z) < Math.max(half[0], half[1]) + 0.9)) (drop.add(h), stats.overlap++);
      else if (inLh(h) && kept.some((k) => inLh(k) && Math.hypot(k.x - h.x, k.z - h.z) < ACCESS.lighthouseSpacing)) (drop.add(h), stats.spaced++);
      else kept.push(h);
    }
    if (!drop.size) continue;
    // (Their solids go with them.)
    f.hazards = f.hazards.filter((h) => !drop.has(h)).map((h, i) => ({ ...h, id: i }));
    f.solids = f.solids.filter((q) => !(q.kind === "hazard" && [...drop].some((h) => Math.abs(h.x - q.x) < 0.01 && Math.abs(h.z - q.z) < 0.01)));
  }
  return stats;
}
const pierOut = (pier) => ({ ...pier, map: undefined, shape: undefined, len: pier.shape.plat.z0 - PORT.quay, entrance: pier.shape.back });
const lightOf = (pier, i) => ({ ...pier.light, idx: i, fall: { x: 0, z: pier.mz }, doorRy: Math.atan2(-(pier.loop[0][0] - pier.light.x), -(pier.loop[0][1] - pier.light.z)) });
function buildPortIn(seed, comp, plain = false, corr = "mid") {
  const R = mulberry32(seed);
  const st = portStructure(comp, R);
  {
    const lat = portLattice(R, comp);
    XS = lat.xs;
    ZS = lat.zs;
    AV_X = lat.avX;
    // (A quay road carrying the viaduct: its centre line 3 m inland.)
    if (corr === "north") ZS = [ZS[0] + 3, ...ZS.slice(1)];
    if (corr === "south") ZS = [...ZS.slice(0, -1), ZS.at(-1) - 3];
  }
  const quayZ = (sd) => (sd < 0 ? ZS[0] : ZS.at(-1));
  // ---- this run's waterfront (by seed): which corner the lighthouse pier
  // stands on, where each ship lies along its quay (which pair of streets
  // its gangways come down to, which way its stern points), where the
  // viaduct crosses the middle avenue.
  const pier = pierAt(R() < 0.5 ? 1 : -1, R() < 0.5 ? 1 : -1, pierShape(R, XS));
  // (Environment pass: some harbours have a second lighthouse on a pier
  // of its own at another corner of the waterfront - drawn from a stream
  // of its own, so the rest of the seed's layout is as before. It adds
  // no cargo: the run's cargo stays where it was.)
  const piers = [pier];
  {
    const R2 = mulberry32((seed ^ 0x2b1d7) >>> 0);
    if (R2() < 0.45) {
      const corners = [[-pier.mx, pier.mz], [pier.mx, -pier.mz], [-pier.mx, -pier.mz]];
      const c = corners[Math.floor(R2() * 3)];
      piers.push(pierAt(c[0], c[1], pierShape(R2, XS)));
    }
  }
  const shipFor = (base, R0) => {
    // (Gangway pairs: two neighbouring cross streets; the ship clear of
    // the map's edge and, on the pier's quay, of the pier's platform.)
    const options = [];
    for (const [g0, g1] of XS.slice(1, -2).map((v, i) => [v, XS[i + 2]]))
      for (const stern of ["west", "east"])
        for (let dx = -10; dx <= 10; dx += 2) {
          const x = (g0 + g1) / 2 + dx, sx = stern === "west" ? -1 : 1;
          const ends = [x - base.len - (sx < 0 ? 2 : 16), x + base.len + (sx < 0 ? 16 : 2)]; // (bowsprit side the longer)
          if (ends[0] < -(PH - 4) || ends[1] > PH - 4) continue;
          // (Gangways off the stern castle and quarterdeck, 14 m, and in from the bow.)
          if ([g0, g1].some((g) => (g - x) * sx > base.len - 24 || (g - x) * -sx > base.len - 6)) continue;
          if (piers.some((pier) => base.side === pier.mz && ends[0] < pier.plat.x1 + 4 && ends[1] > pier.plat.x0 - 4)) continue;
          if (piers.some((pier) => base.side === pier.mz && [g0, g1].some((g) => Math.abs(g - pier.x) < 14))) continue;
          options.push({ x, gangways: [g0, g1], stern });
        }
    if (!options.length) return null;
    const o = options[Math.floor(R0() * options.length)];
    return { ...base, ...o };
  };
  // (A second pier that leaves a ship no berth is not built.)
  if (piers.length > 1 && PORT.ships.some((base) => !shipFor(base, () => 0))) piers.length = 1;
  const ships = PORT.ships.map((base) => shipFor(base, R));
  // (plain: no merged blocks and no extra viaduct section - see
  // generatePort.)
  const avoidX = piers.map((p) => ({ x: p.x, side: p.mz }));
  const graph = graphFor(R, st, plain ? null : {
    R: mulberry32((seed ^ 0x3e7c1) >>> 0),
    vR: mulberry32((seed ^ 0x0ad1) >>> 0),
    keep: [...ships.flatMap((s) => s.gangways.map((x) => ({ x, side: s.side }))), ...piers.map((p) => ({ x: p.x, side: p.mz }))],
  }, corr, avoidX);
  const viaduct = graph.overpass ? [graph.overpass.a.x, graph.overpass.end.x].sort((a, b) => a - b) : null;
  const { at } = graph;
  // ---- exits: the town's two land sides (west, east), a gate on the
  // middle avenue each side and a third on a quay road's end (by seed;
  // never the south-west one, the road out to the lighthouse pier).
  const exits = [];
  const I = XS.length - 1;
  // (Never the quay road's end at the lighthouse pier: the road out to it.)
  const ends = [[0, 0, -1], [0, 2, -1], [I, 0, 1], [I, 2, 1]].filter(([i, j]) => !piers.some((pier) => (i === 0) === (pier.mx > 0) && (j === 2) === (pier.mz > 0)));
  const third = ends[Math.floor(R() * ends.length)];
  for (const s of [
    { name: "WEST GATE", id: "west", dx: -1, dz: 0, n: at(0, 1) },
    { name: "EAST GATE", id: "east", dx: 1, dz: 0, n: at(I, 1) },
    { name: third[2] < 0 ? "WEST GATE" : "EAST GATE", id: third[2] < 0 ? "west" : "east", dx: third[2], dz: 0, n: at(third[0], third[1]) },
  ]) {
    const n = s.n;
    exits.push({ id: `${s.id}-${Math.round(s.dx ? n.z : n.x)}`, name: s.name, dx: s.dx, dz: s.dz, x: s.dx ? s.dx * GATE : n.x, z: s.dz ? s.dz * GATE : n.z, anchor: { x: n.x, z: n.z }, gate: GATE });
  }
  const { kind, near } = rasterRoads(graph, exits);
  const ramps = graph.overpasses.flatMap((op) => rampSolids(op));
  for (const q of ramps)
    for (let r = cellOf(q.z - q.d / 2); r <= cellOf(q.z + q.d / 2 - 0.01); r++)
      for (let c = cellOf(q.x - q.w / 2); c <= cellOf(q.x + q.w / 2 - 0.01); c++) if (r >= 0 && c >= 0 && r < N && c < N) kind[r * N + c] = 11;
  // ---- ground: water past the quay, the apron and the outer strip paved.
  const KERB = RING_X + PORT_FRAME.ringWidth / 2, QUAY = PORT.quay;
  for (let r = 0; r < N; r++)
    for (let c = 0; c < N; c++) {
      const x = worldOf(c), z = worldOf(r), i = r * N + c;
      if (Math.abs(z) > QUAY) kind[i] = KIND.OUT; // water (drawn by the port renderer)
      else if (Math.max(Math.abs(x), Math.abs(z)) > PH - 0.5) kind[i] = KIND.OUT;
      else if ((Math.abs(x) > KERB || Math.abs(z) > PORT.quayRoad + 6 + SIDEWALK) && kind[i] !== KIND.ROAD) kind[i] = KIND.PARKING;
    }
  const cellsIn = (x0, x1, z0, z1, fn) => {
    const lo = (v) => Math.max(0, Math.ceil(v + PH - 0.5)), hi = (v) => Math.min(N - 1, Math.floor(v + PH - 0.5));
    for (let r = lo(z0 + 0.01); r <= hi(z1 - 0.01); r++) for (let c = lo(x0 + 0.01); c <= hi(x1 - 0.01); c++) fn(r * N + c, worldOf(c), worldOf(r));
  };
  // ---- blocks: the old town (rows of narrow historic houses, mini
  // passages between some), the fountain square, timber warehouses, the
  // harbour fuel depot and a fuel station. (Map redesign: shuffled every
  // run by the seed; the three facility modules only on blocks wide
  // enough for them, columns 0-3.)
  const blocks = latticeBlocks(graph);
  const shuffle = (a) => {
    for (let k = a.length - 1; k > 0; k--) {
      const m = Math.floor(R() * (k + 1));
      [a[k], a[m]] = [a[m], a[k]];
    }
    return a;
  };
  for (const b of blocks) b.type = "houses";
  // (Merged blocks first: what they are, from their own stream.)
  const RMB = mulberry32((seed ^ 0x51ce) >>> 0);
  const MERGED = ["park", "park", "market", "shipyard", "plaza", "houses"];
  const mergedTypes = [];
  for (const b of blocks.filter((q) => q.alley?.merged)) {
    let t = MERGED[Math.floor(RMB() * MERGED.length)];
    if (mergedTypes.includes(t)) t = MERGED.find((q) => !mergedTypes.includes(q));
    b.type = t;
    b.merged = true;
    mergedTypes.push(t);
  }
  const wide = shuffle(blocks.filter((q) => !q.merged));
  // (Not two modules side by side in one row: a town, not an estate.)
  const picks = [];
  const modTypes = MODULE_TYPES.filter((t) => !mergedTypes.includes(t));
  for (const b of wide) if (picks.length < modTypes.length && !picks.some((q) => q.j0 === b.j0 && Math.abs(q.i0 - b.i0) === 1)) picks.push(b);
  modTypes.forEach((t, k) => (picks[k].type = t));
  // (V2.0 expansion: a container cargo yard on one of the new outer
  // blocks: lanes through it both ways, the stacks pushable.)
  const outer = shuffle(blocks.filter((q) => q.type === "houses" && !q.merged && (q.i0 === 0 || q.i0 === XS.length - 2)));
  if (outer.length) outer[0].type = "containers";
  for (const b of shuffle(blocks.filter((q) => q.type === "houses" && !q.merged)).slice(0, 3)) b.type = "warehouse";
  // (A covered market: two arcades of stalls either side of a market lane.)
  for (const b of shuffle(blocks.filter((q) => q.type === "houses" && !q.merged)).slice(0, mergedTypes.includes("market") ? 0 : 1)) b.type = "market";
  // (The downtown fuel station, gas depot and park are not in the harbour
  // town: their shared modules are parked far off the map, flagged off.)
  const loc = { gas: { x: 1e4, z: 1e4, off: true }, park: { x: -1e4, z: 1e4, off: true }, gasDepot: { x: 1e4, z: -1e4, off: true } };
  setLocations(loc); // (no court in the harbour town)
  const buildings = [], specialFeatures = [], trees = [], narrowSpots = [];
  // Narrow passages for the mini (world/passages.js): cut through the
  // harbour's buildings below, between houses after the blocks.
  const cut = [];
  let shedAlley = false;
  // The harbour's own facilities (port-districts.js).
  const modFeature = { kind: "cargo", items: [], flyers: [], vehicles: [], solids: [], containers: [], portModules: true };
  const modHz = { kind: "hazards", items: [], flyers: [], vehicles: [], solids: [], hazards: [], deck: "M" };
  const modCranes = [];
  const HZ_FOOT = { fountain: [5.2, 5.2] };
  const hzOut = (f) => (type, x, z, ry = 0, extra = {}) => {
    f.hazards.push({ id: f.hazards.length, type, x, z, y: 0.05, ry, ship: f.deck, ...extra });
    const fp = HZ_FOOT[type];
    if (fp) f.solids.push({ x, z, w: fp[0], d: fp[1], kind: "hazard", hazard: type });
  };
  const modules = [];
  const RM2 = mulberry32((seed ^ 0x7a11) >>> 0);
  // (Parks' and squares' compositions: a stream of their own.)
  const RG = mulberry32((seed ^ 0x6a7de2) >>> 0), gardens = [];
  for (const b of blocks) {
    if (b.type === "containers") {
      cellsIn(b.kx0, b.kx1, b.kz0, b.kz1, (i) => kind[i] === KIND.LAND && (kind[i] = MODULE));
      const plan = yardPlan(b, R);
      specialFeatures.push(plan.feature);
      modules.push({ kind: "cargoYard", x: b.cx, z: b.cz, area: [b.kx0 + SIDEWALK, b.kx1 - SIDEWALK, b.kz0 + SIDEWALK, b.kz1 - SIDEWALK] });
      continue;
    }
    if (MODULE_TYPES.includes(b.type)) {
      const m = portModule(b.type, b, R, {
        buildings,
        FL: (k, x, z, ry = 0, extra = {}) => modFeature.flyers.push({ kind: k, x, z, y: 0.05, ry, ...extra }),
        IT: (k, x, z, ry = 0) => modFeature.items.push({ kind: k, x, z, y: 0.05, ry }),
        hz: hzOut(modHz),
        cranes: modCranes,
        plaza: (a0, a1, c0, c1) => cellsIn(a0, a1, c0, c1, (i) => kind[i] !== KIND.ROAD && kind[i] !== 11 && (kind[i] = KIND.PLAZA)),
      }, SIDEWALK);
      modules.push(m);
      if (m.square) {
        const g = squareLayout(m.square, m.square.fx, m.square.fz, RG);
        trees.push(...g.trees);
        modFeature.items.push(...g.items);
        gardens.push({ kind: "square", style: g.style, y: 0.4, decor: g.decor });
      }
      // (A passage through the distillery's stone hall, the quay street to
      // the barrel yard; one through the shipyard's workshop, the side
      // street to the slipway.)
      const hallB = buildings.find((q) => q.distillery && !q.cutDone);
      if (b.type === "distillery" && hallB) {
        const q = splitForPassage(buildings, hallB, "z", hallB.x, "distillery");
        if (q) cut.push(q);
      }
      const shop = buildings.find((q) => q.workshop && !q.cutDone);
      if (b.type === "shipyard" && shop) {
        const q = splitForPassage(buildings, shop, "x", shop.z, "shipyard");
        if (q) cut.push(q);
      }
      for (const q of buildings) if (q.distillery || q.workshop) q.cutDone = true;
      // (The pavement round it as round any block.)
      cellsIn(b.kx0, b.kx1, b.kz0, b.kz1, (i) => kind[i] === KIND.LAND && (kind[i] = KIND.PLAZA));
      continue;
    }
    const x0 = b.kx0 + SIDEWALK, x1 = b.kx1 - SIDEWALK, z0 = b.kz0 + SIDEWALK, z1 = b.kz1 - SIDEWALK;
    if (b.type === "park") {
      // A harbour park where two blocks were merged: a lawn (drivable, as
      // downtown's), a gravel walk across with a fountain in the middle,
      // trees, benches, lamps and flower tubs - all breakable - and a
      // bandstand-like kiosk at one end.
      cellsIn(b.kx0, b.kx1, b.kz0, b.kz1, (i) => kind[i] === KIND.LAND && (kind[i] = KIND.PLAZA));
      cellsIn(x0 + 1, x1 - 1, z0 + 1, z1 - 1, (i) => kind[i] === KIND.PLAZA && (kind[i] = KIND.PARK));
      const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
      // (Final polish: one of four compositions by the seed - walks, beds,
      // stone edging, tree groups, port-gardens.js.)
      const g = parkLayout({ x0, x1, z0, z1 }, RG);
      for (const [a0, a1, c0, c1] of g.paved) cellsIn(a0, a1, c0, c1, (i) => kind[i] === KIND.PARK && (kind[i] = KIND.PLAZA));
      hzOut(modHz)("fountain", cx, cz, 0);
      trees.push(...g.trees);
      modFeature.items.push(...g.items);
      gardens.push({ kind: "park", style: g.style, y: 0.38, decor: g.decor });
      const kx = RM2() < 0.5 ? x0 + 6 : x1 - 6;
      modFeature.flyers.push({ kind: "stall", x: kx, z: cz + 6, y: 0.05, ry: 0 }, { kind: "table", x: kx, z: cz - 6, y: 0.05, ry: 0 }, { kind: "parasol", x: kx, z: cz - 6, y: 0.05, ry: 0, color: 0x2f6b4f });
      modules.push({ kind: "harbourPark", x: cx, z: cz, area: [cx - 3.5, cx + 3.5, cz - 3.5, cz + 3.5] });
      continue;
    }
    if (b.type === "market") {
      // The covered market: two low arcades of stalls along the two
      // streets, a market lane through the middle of the block (open to
      // the side streets at both ends, stalls and crates along it), and
      // two mini passages through each arcade, street to lane.
      const W = x1 - x0, D = z1 - z0, LANE = 7.4, rowD = (D - LANE) / 2;
      for (const [r0, r1] of [[z0, z0 + rowD], [z1 - rowD, z1]]) {
        const row = { x: (x0 + x1) / 2, z: (r0 + r1) / 2, w: W, d: rowD, h: 4.6, color: Math.floor(R() * 6), district: "market", market: true, style: "historic" };
        buildings.push(row);
        const a = x0 + W * (0.3 + R() * 0.06), c = x0 + W * (0.64 + R() * 0.06);
        const q1 = splitForPassage(buildings, row, "z", c, "market");
        if (q1) cut.push(q1);
        const left = buildings.find((q) => q.market && Math.abs(q.z - row.z) < 0.01 && q.x - q.w / 2 <= x0 + 0.01);
        const q2 = left && splitForPassage(buildings, left, "z", a, "market");
        if (q2) cut.push(q2);
      }
      cellsIn(x0, x1, z0 + rowD, z1 - rowD, (i) => kind[i] !== KIND.ROAD && (kind[i] = KIND.PLAZA));
      // Stalls and crates along the lane's edges, clear of the passages'
      // mouths (they break and fly; the lane stays a lane).
      const mouth = (x) => cut.some((q) => q.kind === "market" && x > q.x0 - 1.8 && x < q.x1 + 1.8 && q.z0 < z1 && q.z1 > z0);
      for (const [zz, ry] of [[z0 + rowD + 1.2, 0], [z1 - rowD - 1.2, Math.PI]])
        for (let x = x0 + 2.2; x < x1 - 2; x += 3.4) {
          if (mouth(x)) continue;
          if (R() < 0.6) modFeature.flyers.push({ kind: "stall", x, z: zz, y: 0.05, ry });
          else modFeature.flyers.push({ kind: R() < 0.5 ? "woodCrate" : "barrel", x, z: zz, y: 0.05, ry: R() * 3 });
        }
      continue;
    }
    if (b.type === "houses") {
      // Terraces of 2-4 storey houses, 5.5-11 m wide, fronts in one line
      // along every street; a low hall across some blocks (breaks open).
      const zone = { x0, x1, z0, z1 };
      const from = buildings.length;
      const hall = packZone(zone, R, buildings, { district: "residential", shortcut: R() < 0.5 });
      const made = buildings.slice(from);
      for (const q of made) {
        q.style = "historic";
        if (!q.back && !q.destructible) q.h = Math.round((6.5 + R() * 5.5) * 2) / 2;
      }
      if (!hall && (z1 - z0 < 23 || b.merged)) narrowSpots.push({ z: zone, made });
      continue;
    }
    // Timber warehouses: two long sheds either side of a low drive-through
    // hall across the block (the hall breaks open, every shed can be
    // brought down by the building damage).
    const W = x1 - x0, D = z1 - z0;
    const hall = D <= 18 ? 9 : 0; // (a hall only where it reaches street to street)
    const side = (W - hall) / 2;
    const mk = (a0, a1, h, extra = {}) => buildings.push({ x: (a0 + a1) / 2, z: (z0 + z1) / 2, w: a1 - a0, d: D, h, color: Math.floor(R() * 6), district: "industrial", warehouse: true, style: "historic", ...extra });
    // (One warehouse block of the town is two long sheds with a mini
    // passage between them, street to street, instead of the hall: solid
    // walls both sides, so only the mini gets through. The others keep the
    // drive-through hall that breaks open.)
    if (!shedAlley) {
      shedAlley = true;
      const P = PASSAGE.width, mid = (x0 + x1) / 2 + (R() - 0.5) * 2;
      mk(x0, mid - P / 2, 7 + Math.round(R() * 3));
      mk(mid + P / 2, x1, 7 + Math.round(R() * 3));
      cut.push(makePassage({ axis: "z", x0: mid - P / 2, x1: mid + P / 2, z0, z1 }, "warehouse"));
      continue;
    }
    mk(x0, x0 + side, 7 + Math.round(R() * 3));
    if (hall) mk(x0 + side, x0 + side + hall, 4.5, { destructible: true });
    mk(x1 - side, x1, 7 + Math.round(R() * 3));
  }
  // Mini passages (1.9 m: the mini only) between houses, street to street,
  // and the ones cut through the harbour's buildings above.
  const passages = [...cutMiniPassages(narrowSpots, seed).map((q) => makePassage({ ...q, axis: "z" }, "houses")), ...cut];
  passages.forEach((q, i) => (q.id = i));
  for (const b of buildings) cellsIn(b.x - b.w / 2, b.x + b.w / 2, b.z - b.d / 2, b.z + b.d / 2, (i) => kind[i] !== KIND.ROAD && kind[i] !== KIND.ALLEY && (kind[i] = KIND.BUILT));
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
    const st = b.street;
    b.through = st[0] && st[1] && b.d <= 18 ? "z" : st[2] && st[3] && b.w <= 18 ? "x" : null;
    b.destructible = !!(b.destructible && b.through);
  }
  for (const q of passages) cellsIn(q.x0, q.x1, q.z0, q.z1, (i) => kind[i] !== KIND.ROAD && (kind[i] = KIND.ALLEY));
  // (Map redesign: no north strip, the harbour is there; the town's
  // market, café and square sites are on the west and east strips.)
  const off = Math.floor(R() * 3);
  const yards = [];
  // ---- ships, gangways, the quay.
  const mounds = ships.flatMap(shipMounds);
  const obstacles = [...ramps];
  const shipSolids = [], deckFeatures = [];
  for (const s of ships) {
    // (sd: the ship's side of the town; zN, the deck edge toward the quay
    // (the gangway side), zS the outer one: on ship 1 (north) zN > zS.)
    const sd = s.side, Q = sd * QUAY;
    const H = PORT.deckH, zN = s.z - sd * s.beam, zS = s.z + sd * s.beam, xW = s.x - s.len, xE = s.x + s.len;
    // Bulwarks (the hull's edge, solid, never breaks): along both long
    // sides (open where the gangways come on), the ends open (a car
    // driving off the bow or stern drops into the water).
    const gaps = s.gangways.map((g) => [g - PORT.gangwayW - 0.4, g + PORT.gangwayW + 0.4]).sort((a, b) => a[0] - b[0]);
    let from = xW;
    for (const [g0, g1] of [...gaps, [xE, xE]]) {
      if (g0 - from > 0.5) shipSolids.push({ x: (from + g0) / 2, z: zN - sd * 0.3, w: g0 - from, d: 0.6, kind: "bulwark", ship: s.id, top: H + 1.1 });
      from = g1;
    }
    shipSolids.push({ x: s.x, z: zS + sd * 0.3, w: 2 * s.len, d: 0.6, kind: "bulwark", ship: s.id, top: H + 1.1 });
    // The bow end: closed too (a car taking a lane corner wide near the
    // bow must not go in the water); railings on it, decoration.
    const bowEdge = s.stern === "west" ? xE + 0.3 : xW - 0.3;
    shipSolids.push({ x: bowEdge, z: s.z, w: 0.6, d: 2 * s.beam, kind: "bulwark", ship: s.id, top: H + 1.1, bow: true });
    // Gangway sides.
    for (const g of s.gangways)
      for (const sx of [-1, 1]) shipSolids.push({ x: g + sx * (PORT.gangwayW + 0.3), z: (Q + zN) / 2, w: 0.6, d: Math.abs(zN - Q), kind: "bulwark", ship: s.id, top: H / 2 + 1.1, gangSide: true });
    // The stern castle across the whole stern (west end of A, east end of
    // B), wall to wall: no pocket beside it to get wedged in; a raised
    // quarterdeck in front of it, bulwark to bulwark (its stairs inside
    // its footprint).
    const sternX = s.stern === "west" ? xW + 4 : xE - 4;
    const sternSide = s.stern === "west" ? -1 : 1; // the stern's direction along x
    shipSolids.push({ x: sternX, z: s.z, w: 8, d: 2 * s.beam, kind: "bridgeHouse", ship: s.id, top: H + 9 });
    const qdFront = sternX - sternSide * (4 + 3.5);
    shipSolids.push({ x: sternX - sternSide * (4 + 1.75), z: s.z, w: 3.5, d: 2 * s.beam - 0.6, kind: "quarterdeck", ship: s.id, top: H + 1.4 });
    // On deck (all breakable): wooden railings inside the bulwarks and
    // across the bow, barrels, crate stacks, rope and a capstan along the
    // sides; the explosive kit and the masts (hazards.js). Nothing on the
    // loop's lanes or the gangway mouths, so the ways on, round and off
    // stay open whatever blows up.
    const f = { kind: "cargo", items: [], flyers: [], vehicles: [], solids: [], containers: [], deck: s.id, baseY: H + 0.05 };
    const COLS = [0xd62f2a, 0x2457c5, 0x2fa36b, 0xf0781e, 0xf5c01a, 0x1f6e6a, 0x8a3ab8, 0xe8e4da];
    const [g0, g1] = [...s.gangways].sort((a, b) => a - b);
    const mid = (g0 + g1) / 2;
    const row = (k) => mid - sternSide * k; // (k > 0: toward the bow)
    const bowGang = sternSide < 0 ? g1 : g0;
    const Y = H + 0.05;
    for (let x = xW + 1.5; x < xE - 1.5; x += 2.4) {
      if (gaps.some(([a0, a1]) => x > a0 - 1 && x < a1 + 1)) continue;
      if (Math.abs(x - sternX) < 8) continue;
      f.flyers.push({ kind: "woodRail", x, z: zN + sd * 0.5, y: Y, ry: 0 });
      f.flyers.push({ kind: "woodRail", x, z: zS - sd * 0.5, y: Y, ry: 0 });
    }
    const bowEnd = s.stern === "west" ? xE - 0.6 : xW + 0.6;
    for (let z = s.z - s.beam + 1.5; z < s.z + s.beam - 1; z += 2.4) f.flyers.push({ kind: "woodRail", x: bowEnd - (s.stern === "west" ? 0.4 : -0.4), z, y: Y, ry: Math.PI / 2 });
    // Along both sides (outside the lanes): barrels, crate stacks (two and
    // one on top), rope coils, in a varied order; the north side leaves
    // the gangway routes clear.
    const keep = [[row(-12), s.z - sd * 13], [row(12), s.z + sd * 13], [row(1), s.z - sd * 13]];
    // (Upgrade: the two ships differ: one a merchantman, cargo stacked
    // along both rails, the other a privateer, guns along the rails; a
    // lifeboat on chocks each side, hatches on the centre line.)
    s.rig = s.id === "A" ? (R() < 0.5 ? "merchant" : "privateer") : ships[0].rig === "merchant" ? "privateer" : "merchant";
    const boats = [[row(-7), s.z + sd * 13.9], [row(7.6), s.z + sd * 13.9]];
    s.hatches = [{ x: row(0.3), z: s.z, w: 2.4, d: 3.0 }, { x: row(5.5), z: s.z, w: 2.4, d: 3.0 }];
    let n = 0;
    // (A privateer's gun deck closes up when its gangways stand close
    // together: four guns at least.)
    const step = s.rig === "merchant" ? 3.4 : Math.abs(g1 - g0) < 40 ? 3.6 : 4.6;
    for (const side of [-1, 1])
      for (let x = Math.min(g0, g1) - 2; x <= Math.max(g0, g1) + 2; x += step) {
        const z = s.z + side * 13.6;
        if (side === -sd && s.gangways.some((g) => Math.abs(g - x) < 7)) continue;
        if (keep.some(([kx, kz]) => Math.abs(kx - x) < 2.6 && Math.abs(kz - z) < 2)) continue;
        if (boats.some(([bx, bz]) => Math.abs(bx - x) < 4.4 && Math.abs(bz - z) < 2)) continue;
        if (s.rig === "privateer" && n % 2 === 0) {
          // A gun on its carriage, run out to the rail.
          f.flyers.push({ kind: "cannon", x, z: s.z + side * 14.1, y: Y, ry: side > 0 ? 0 : Math.PI });
          n++;
          continue;
        }
        if (s.rig === "merchant" && n % 3 === 1) {
          // A cargo stack: two crates and a third on top, a cargo crate.
          f.flyers.push({ kind: "woodCrate", x: x - 0.55, z, y: Y, ry: 0 });
          f.flyers.push({ kind: "woodCrate", x: x + 0.55, z, y: Y, ry: 0.1 });
          f.flyers.push({ kind: "woodCrate", x, z, y: Y + 1.0, ry: 0.3 });
          f.flyers.push({ kind: "cargo", x, z: z + side * 1.1, y: Y, ry: 0, color: COLS[Math.floor(R() * COLS.length)] });
          n++;
          continue;
        }
        const kind = (n++ + Math.floor(R() * 2)) % 4;
        if (kind === 0) for (const [dx, dz] of [[-0.5, 0], [0.4, -0.35], [0.4, 0.45]]) f.flyers.push({ kind: "barrel", x: x + dx, z: z + dz, y: Y, ry: R() * 3 });
        else if (kind === 1) {
          f.flyers.push({ kind: "woodCrate", x: x - 0.55, z, y: Y, ry: 0 });
          f.flyers.push({ kind: "woodCrate", x: x + 0.55, z, y: Y, ry: 0.1 });
          f.flyers.push({ kind: "woodCrate", x, z, y: Y + 1.0, ry: 0.3 });
        } else if (kind === 2) {
          f.flyers.push({ kind: "ropeCoil", x: x - 0.4, z, y: Y, ry: 0 });
          f.flyers.push({ kind: "barrel", x: x + 0.6, z, y: Y, ry: 0 });
        } else f.flyers.push({ kind: "cargo", x, z, y: Y, ry: R() * 3, color: COLS[Math.floor(R() * COLS.length)] });
      }
    const CR = ["crateRed", "crateOrange", "crateGreen"];
    for (let k = 0; k < 4; k++) f.flyers.push({ kind: CR[k % 3], x: row(12.5) + (k % 2) * 1.3 - 0.6, z: s.z + (k < 2 ? -0.7 : 0.7), y: Y, ry: R() });
    f.flyers.push({ kind: "capstan", x: row(-13.6), z: s.z, y: Y, ry: 0 });
    // Explosives and breakables. The stern end (between the quarterdeck and
    // the stern gangway): two powder magazines either side of a deckhouse,
    // set against the quarterdeck (no slot a car could jam in).
    const sx = qdFront - sternSide * (0.6 + 3.4);
    const hz = { kind: "hazards", items: [], flyers: [], vehicles: [], solids: [], hazards: [], deck: s.id };
    // (Magazines, powder crates, masts and the deckhouse are solid, whole
    // or wrecked; the kegs are loose.)
    const FOOT = { magazine: [6.8, 3.0], powder: [6.1, 2.5], mast: [2.1, 2.1], cabin: [3.4, 3.0] };
    const put = (type, x, z, ry = 0, extra = {}) => {
      hz.hazards.push({ id: hz.hazards.length, type, x, z, y: H + 0.05, ry, ship: s.id, ...extra });
      const fp = FOOT[type];
      if (fp) {
        const along = Math.abs(Math.sin(ry)) > 0.5;
        hz.solids.push({ x, z, w: along ? fp[1] : fp[0], d: along ? fp[0] : fp[1], kind: "hazard", hazard: type, ship: s.id });
      }
    };
    put("magazine", sx, s.z - 9.5);
    put("magazine", sx, s.z + 9.5);
    put("cabin", qdFront - sternSide * (0.6 + 1.7), s.z);
    // Masts (main and fore) and powder crates on the middle row; the
    // foremast carries the jib out to the bowsprit.
    const bowDir = -sternSide, bowTip = (sternSide < 0 ? xE : xW) + bowDir * 9.5;
    s.mastXs = [row(-11), row(3)];
    put("mast", row(-11), s.z, 0, { bow: bowDir, main: true });
    put("powder", row(-4.5), s.z);
    put("mast", row(3), s.z, 0, { bow: bowDir, jib: Math.abs(bowTip - row(3)) });
    put("keg", row(8), s.z);
    // Oak kegs along the sides (outside the lanes) and at the bow end.
    const bowX = (bowGang + (sternSide < 0 ? xE : xW)) / 2;
    for (const [x, z] of [...keep, [bowX, s.z + 12], [bowX, s.z - 12]]) put("keg", x, z);
    // The lifeboats (break when rammed), nets and rope by the rails.
    for (const [x, z] of boats) put("boat", x, z, 0, { color: Math.floor(R() * 6) });
    f.flyers.push({ kind: "netPile", x: row(-2.5), z: s.z + sd * 13.8, y: Y, ry: 0.4 });
    f.flyers.push({ kind: "ropeCoil", x: row(11), z: s.z + sd * 13.4, y: Y, ry: 0 });
    if (s.rig === "privateer") for (const dz of [-1.2, 1.2]) f.flyers.push({ kind: "barrel", x: row(-13.6) + 1.6, z: s.z + dz, y: Y, ry: 0 });
    deckFeatures.push(hz);
    deckFeatures.push(f);
  }
  // The quay kerbs (north and south): low and solid, open at the
  // gangways (and the south one at the pier).
  const quaySolids = [];
  const mouthsOf = (sd) => [...ships.filter((s) => s.side === sd).flatMap((s) => s.gangways).map((g) => [g - PORT.gangwayW - 0.4, g + PORT.gangwayW + 0.4]), ...piers.filter((pier) => sd === pier.mz).map((pier) => [pier.x - pier.w / 2 - 0.2, pier.x + pier.w / 2 + 0.2])].sort((a, b) => a[0] - b[0]);
  // The pier's parapets (low stone walls, solid) and the lighthouse.
  const pierSolids = [];
  for (const pier of piers) {
    // (Laid out as at the south-west corner, mirrored to this run's.)
    const B = pier.shape, P = B.plat, hw = B.w / 2, wall0 = (x0, x1, z0, z1) => {
      // (A strip flush with the platform's side leaves no wall there.)
      if (x1 - x0 < 0.05 || z1 - z0 < 0.05) return;
      const along = x1 - x0 > z1 - z0, L = along ? x1 - x0 : z1 - z0;
      for (let a = 0; a < L - 0.1; a += 30) {
        const b = Math.min(L, a + 30);
        pierSolids.push(along ? { x: x0 + (a + b) / 2, z: (z0 + z1) / 2, w: b - a, d: z1 - z0, kind: "pierWall" } : { x: (x0 + x1) / 2, z: z0 + (a + b) / 2, w: x1 - x0, d: b - a, kind: "pierWall" });
      }
    };
    const wall = (x0, x1, z0, z1) => {
      const [ax, az] = pier.map(x0, z0), [bx, bz] = pier.map(x1, z1);
      wall0(Math.min(ax, bx), Math.max(ax, bx), Math.min(az, bz), Math.max(az, bz));
    };
    wall(B.x - hw - 0.6, B.x - hw, QUAY + 0.2, P.z0);
    wall(B.x + hw, B.x + hw + 0.6, QUAY + 0.2, P.z0);
    wall(P.x0, P.x0 + 0.6, P.z0, P.z1);
    wall(P.x1 - 0.6, P.x1, P.z0, P.z1);
    wall(P.x0, P.x1, P.z1 - 0.6, P.z1);
    wall(B.x + hw, P.x1, P.z0, P.z0 + 0.6);
    wall(P.x0, B.x - hw, P.z0, P.z0 + 0.6);
    pierSolids.push({ x: pier.light.x, z: pier.light.z, w: 7.2, d: 7.2, kind: "lighthouse" });
  }
  for (const sd of [-1, 1]) {
    let qx = -PH;
    for (const [g0, g1] of [...mouthsOf(sd), [PH, PH]]) {
      // (In pieces under 40 m: a container shoved against it still stops.)
      for (let a = qx; a < g0 - 0.5; a += 36) {
        const b = Math.min(g0, a + 36);
        quaySolids.push({ x: (a + b) / 2, z: sd * (QUAY - 0.35), w: b - a, d: 0.7, kind: "quay" });
      }
      qx = g1;
    }
  }
  // Ship-to-shore cranes on the apron (their legs solid, the road under
  // them clear): one beside each ship's middle, the jib out over its water.
  const quayCranes = ships.map((s) => {
    const cx = (s.gangways[0] + s.gangways[1]) / 2, cz = s.side * (QUAY - 5);
    return { x: cx, z: cz, ry: s.side > 0 ? 0 : Math.PI, side: s.side, legs: [[-7, -4.5], [7, -4.5], [-7, 4.5], [7, 4.5]].map(([dx, dz]) => ({ x: cx + dx, z: cz + dz })) };
  });
  // (Detail pass: the timber harbour cranes come down: cranes.js, a hard
  // hit or a blast at a leg buckles them; their feet are their solids.)
  const craneFeatures = quayCranes.map((c) => ({ kind: "harborCrane", crane: { x: c.x, z: c.z, ry: c.ry, h: 11, footU: 7, footV: 4.5 }, block: { S: 9 }, items: [], flyers: [], vehicles: [], solids: c.legs.map((l) => ({ x: l.x, z: l.z, w: 1, d: 1, kind: "craneFoot" })) }));
  // A low edge wall on the two land sides (west, east), open at the gates.
  for (const s of [-1, 1]) {
    const cuts = exits.filter((e) => e.dx === s).map((e) => e.anchor.z).sort((a, b) => a - b);
    let lo = -QUAY;
    for (const hi of [...cuts.map((c) => c - 7), QUAY]) {
      if (hi - lo > 0.5) obstacles.push({ x: s * (PH - 0.4), z: (lo + hi) / 2, w: 0.8, d: hi - lo, kind: "edge-wall" });
      lo = hi + 14;
    }
  }
  // ---- the graph with the gangways and decks (flat: the mounds carry the
  // height), alleys none, exits as stubs.
  const nodes = graph.nodes.map(({ id, x, z, ring, foot }) => ({ id, x, z, ring, foot }));
  const edges = graph.edges.map((e) => ({ ...e }));
  const node = (x, z) => {
    const n = { id: nodes.length, x, z, ring: false, deck: true };
    nodes.push(n);
    return n;
  };
  const link = (a, b, width, o = {}) => edges.push({ id: edges.length, a: a.id, b: b.id, kind: "road", width, curve: 0, deck: true, pts: [{ x: a.x, z: a.z }, { x: b.x, z: b.z }], ...o });
  const decks = [];
  for (const s of ships) {
    const zN = s.z - s.side * s.beam;
    // Up each gangway onto a loop round the middle of the deck (two lanes
    // along the ship, one across at each gangway): round and round, a
    // chase never runs into a dead end on board.
    const [ga, gb] = [...s.gangways].sort((a, b) => a - b);
    const zA = s.z - s.side * PORT.lane, zB = s.z + s.side * PORT.lane;
    const corner = { [`${ga},${zA}`]: null };
    const loop = [[ga, zA], [gb, zA], [gb, zB], [ga, zB]].map(([x, z]) => (corner[`${x},${z}`] = node(x, z)));
    for (const gx of [ga, gb]) {
      const q = nodes.find((n) => n.x === gx && n.z === quayZ(s.side));
      const foot = node(gx, s.side * QUAY), top = node(gx, zN);
      link(q, foot, 2 * PORT.gangwayW, { apron: true });
      link(foot, top, 2 * PORT.gangwayW, { gangway: true, ship: s.id });
      link(top, corner[`${gx},${zA}`], 9, { ship: s.id });
    }
    for (let k = 0; k < 4; k++) link(loop[k], loop[(k + 1) % 4], 10, { ship: s.id, onDeck: true });
    decks.push({ ship: s.id, nodes: loop.map((n) => n.id) });
  }
  // The pier: from the quay road's west end, out along the pier, round
  // the loop and back (deck: drawn by the port renderer, no kerbs).
  for (const pier of piers) {
    const qz = quayZ(pier.mz);
    const a = node(pier.x, qz);
    a.deck = false;
    if (Math.abs(pier.x) > RING_X) {
      // (Past the ring road's end: a short road on from the corner.)
      const q = nodes.find((n) => n.x === (pier.mx > 0 ? XS[0] : XS[XS.length - 1]) && n.z === qz);
      link(q, a, 11, { pier: true, deck: false });
    } else {
      // (Off the quay road between two streets: the quay road's segment
      // there is split at the pier's mouth.)
      const e = edges.find((q) => q.kind === "road" && q.quay && Math.abs(q.pts[0].z - qz) < 0.01 && Math.min(q.pts[0].x, q.pts[1].x) < pier.x && Math.max(q.pts[0].x, q.pts[1].x) > pier.x);
      const [P, Q] = [nodes[e.a], nodes[e.b]];
      edges.splice(edges.indexOf(e), 1);
      for (const [u, v] of [[P, a], [a, Q]]) edges.push({ ...e, id: edges.length, a: u.id, b: v.id, pts: [{ x: u.x, z: u.z }, { x: v.x, z: v.z }] });
      edges.forEach((q, k) => (q.id = k));
    }
    const loop = pier.loop.map(([x, z]) => node(x, z));
    link(a, loop[0], pier.w, { pier: true });
    for (let k = 0; k < 4; k++) link(loop[k], loop[(k + 1) % 4], ACCESS.loopW, { pier: true, onDeck: true });
  }
  for (const e of exits) edges.push({ id: edges.length, kind: "exit", width: 11, pts: [{ ...e.anchor }, { x: e.anchor.x + e.dx * 18, z: e.anchor.z + e.dz * 18 }], a: null, b: null });
  // ---- street furniture, flyers, parked cars (as citygen), clear of the
  // modules, yards and every solid.
  for (const y of yards) obstacles.push(...y.solids);
  const allSolids = [...obstacles, ...shipSolids, ...quaySolids];
  const inYard = () => false; // (no north strip now)
  const offPier = (x, z, pad) => piers.every((pier) => offPier1(pier, x, z, pad));
  const offPier1 = (pier, x, z, pad) => {
    const P = pier.plat;
    if (x > P.x0 - pad && x < P.x1 + pad && z > P.z0 - pad && z < P.z1 + pad) return false;
    // (The strip and its mouth on the quay road; past the ring road's
    // end, the whole corner out to it.)
    const zq = z * pier.mz, past = Math.abs(pier.x) > RING_X;
    const inX = past ? x * pier.mx < pier.x * pier.mx + pier.w / 2 + pad + 2 : Math.abs(x - pier.x) < pier.w / 2 + pad + 2;
    return !(inX && zq > PORT.quayRoad - 8 - pad);
  };
  const clearOf = (x, z, pad) => Math.abs(z) < QUAY - 1 && offPier(x, z, pad) && !inYard(x, z) && !modules.some((m) => x > m.area[0] - pad && x < m.area[1] + pad && z > m.area[2] - pad && z < m.area[3] + pad) && !allSolids.some((q) => Math.abs(q.x - x) < q.w / 2 + pad && Math.abs(q.z - z) < q.d / 2 + pad);
  // Hill streets: some old-town streets roll up and down (dunes.js), the
  // houses along them on stone bases.
  const hs = hillStreets({ graph, kind, buildings, R, avoid: [...ramps, ...graph.overpasses.flatMap((op) => op.pillars)], cellOf, N, KIND, MODULE, SIDEWALK, want: st.hills, hScale: st.hScale });
  mounds.push(...hs.mounds);
  for (const e of edges) if (e.kind === "road" && graph.edges[e.id]?.hill) e.hill = true;
  const roadGraph = { nodes: graph.nodes, edges: graph.edges };
  // (Nothing at a mini passage's mouths: the mini drives straight in.)
  const offPassage = (x, z) => !passages.some((q) => (q.axis === "x" ? x > q.x0 - 4.5 && x < q.x1 + 4.5 && z > q.z0 - 1.6 && z < q.z1 + 1.6 : x > q.x0 - 1.6 && x < q.x1 + 1.6 && z > q.z0 - 4.5 && z < q.z1 + 4.5));
  const streetProps = placeStreetProps(roadGraph, kind, near, R, buildings).filter((p) => clearOf(p.x, p.z, 0.2) && offPassage(p.x, p.z));
  const flyers = placeFlyers({ graph: roadGraph, kind, near, R, buildings, streetProps, plazas: [], markets: [], lots: [], stations: [], parks: [] }).filter((f) => clearOf(f.x, f.z, 0.4) && offPassage(f.x, f.z));
  // (Nothing parked along the fast way round: the outer ring and the quay
  // roads stay clear kerb to kerb.)
  const onFastRoute = (x, z) => (Math.abs(Math.abs(x) - RING_X) < PORT_FRAME.ringWidth / 2 + 3.5 && Math.abs(z) < QUAY) || Math.abs(z - quayZ(Math.sign(z) || 1)) < (Math.abs(quayZ(Math.sign(z) || 1)) < PORT.quayRoad ? 9 : 6) + 3.5;
  const parking = kerbParking(roadGraph, kind, R).filter((p) => clearOf(p.x, p.z, 1.5) && !onFastRoute(p.x, p.z) && offPassage(p.x, p.z));
  // ---- detail pass: dressing. Small clusters of breakable harbour kit
  // (barrels, crate stacks, rope, cafe sets, fences, lamps, planters),
  // in a varied order, never on a road.
  const dress = { kind: "cargo", items: [], flyers: [], vehicles: [], solids: [], containers: [] };
  const FL = (kind, x, z, ry = 0, extra = {}) => dress.flyers.push({ kind, x, z, y: 0.05, ry, ...extra });
  const IT = (kind, x, z, ry = 0, extra = {}) => dress.items.push({ kind, x, z, y: 0.05, ry, ...extra });
  const AW = [0xd62f2a, 0x2f6b4f, 0x2f4f7a, 0xe0a020];
  const cluster = (x, z, ry, k) => {
    const c = Math.cos(ry), sn = Math.sin(ry), at = (u, v) => [x + u * c + v * sn, z - u * sn + v * c];
    switch (k % 6) {
      case 0: for (const [u, v] of [[-0.5, 0], [0.4, -0.4], [0.4, 0.45]]) FL("barrel", ...at(u, v), R() * 3); break;
      case 1: FL("woodCrate", ...at(-0.55, 0), ry); FL("woodCrate", ...at(0.55, 0), ry + 0.1); dress.flyers.push({ kind: "woodCrate", x: at(0, 0)[0], z: at(0, 0)[1], y: 1.05, ry: ry + 0.3 }); break;
      case 2: FL("table", ...at(0, 0)); FL("chair", ...at(-0.8, 0), Math.PI / 2, { color: AW[k % 4] }); FL("chair", ...at(0.8, 0), -Math.PI / 2, { color: AW[k % 4] }); FL("parasol", ...at(0, 0.1), 0, { color: AW[(k + 1) % 4] }); break;
      case 3: FL("ropeCoil", ...at(-0.6, 0)); FL("barrel", ...at(0.5, 0.2)); FL("woodCrate", ...at(0.4, -0.9), ry); break;
      case 4: IT("lamp", ...at(0, 0), ry); IT("planter", ...at(1.2, 0), ry); break;
      default: FL("woodRail", ...at(-1.2, 0), ry); FL("woodRail", ...at(1.2, 0), ry); IT("bench", ...at(0, 0.9), ry + Math.PI);
    }
  };
  // The waterfront: zones between the gangway mouths, the cranes and the
  // pier mouth (port-districts.js), driving room between them: a fish
  // market and a boat yard on each quay, repair, cargo, one café.
  const wfHz = { kind: "hazards", items: [], flyers: [], vehicles: [], solids: [], hazards: [], deck: "W" };
  const hzW = hzOut(wfHz);
  const free = [];
  for (const sd of [-1, 1]) {
    const busy = [...mouthsOf(sd).map(([a0, a1]) => [a0 - 2.5, a1 + 2.5]), ...quayCranes.filter((c) => c.side === sd).map((c) => [c.x - 8.2, c.x + 8.2])].sort((p, q) => p[0] - q[0]);
    const WF = RING_X + 5;
    let from = -WF;
    for (const [a0, a1] of [...busy, [WF, WF]]) {
      if (a0 - from > 4) free.push({ sd, a0: from, a1: Math.min(a0, WF) });
      from = Math.max(from, a1);
    }
  }
  const zones = waterfrontZones(free, R);
  zones.forEach((zn, zi) => {
    const sd = zn.sd, qz = (o) => sd * (QUAY - o), face = sd > 0 ? 0 : Math.PI;
    const L = zn.a1 - zn.a0, mid = (zn.a0 + zn.a1) / 2;
    if (zn.type === "fish") {
      // Stalls in a row facing the road, fish boxes and pots behind, nets.
      const n = Math.max(1, Math.floor(L / 4.6));
      for (let i = 0; i < n; i++) {
        const x = zn.a0 + 2.3 + i * 4.6 + (L - n * 4.6) / 2;
        FL("fishStall", x, qz(4.4), face);
        FL("fishCrate", x - 0.9, qz(1.7), R());
        FL("fishCrate", x + 0.7, qz(1.8), R());
        if (i % 2) FL("lobsterPot", x + 1.9, qz(2.2), R());
        else FL("barrel", x + 1.9, qz(2.0), R());
      }
      FL("netPile", zn.a0 + 1.2, qz(2.0), 0);
      IT("lamp", zn.a1 - 0.6, qz(7.2), 0);
    } else if (zn.type === "boats") {
      // 4-8 fishing boats on stands, bows to the water, nets and rope
      // between them; tar kegs (explosive) at the ends.
      const n = Math.max(4, Math.min(8, Math.floor((L - 3) / 3.3)));
      const step = (L - 3) / n;
      for (let i = 0; i < n; i++) {
        const x = zn.a0 + 1.5 + step * (i + 0.5);
        hzW("boat", x, qz(4.6), sd > 0 ? -Math.PI / 2 : Math.PI / 2, { color: Math.floor(R() * 6) });
        if (i < n - 1 && i % 2 === 0) FL(i % 4 ? "ropeCoil" : "netPile", x + step / 2, qz(1.6), R());
      }
      hzW("keg", zn.a0 + 0.9, qz(1.4), 0);
      hzW("keg", zn.a1 - 0.9, qz(1.4), 0);
      FL("barrel", zn.a0 + 0.8, qz(7.6), 0);
      FL("barrel", zn.a1 - 0.8, qz(7.6), 0);
      FL("lobsterPot", zn.a1 - 2.2, qz(1.2), 0.4);
    } else if (zn.type === "repair") {
      // A boat on stands being mended, planks, sawhorses, kegs.
      hzW("boat", mid, qz(4.6), sd > 0 ? -Math.PI / 2 : Math.PI / 2, { color: Math.floor(R() * 6) });
      if (L > 14) FL("lumber", mid - 4.6, qz(3.2), Math.PI / 2);
      FL("sawhorse", mid + 2.8, qz(3.6), 0.3);
      FL("sawhorse", mid + 2.8, qz(6.2), -0.2);
      hzW("keg", zn.a0 + 0.9, qz(1.4), 0);
      FL("ropeCoil", zn.a1 - 1.2, qz(1.6), 0);
      FL("woodCrate", zn.a1 - 1.3, qz(6.6), 0.2);
    } else {
      // Cargo (crate stacks, barrels, rope, a capstan) or the café.
      const n = Math.max(1, Math.floor(L / 4.6));
      for (let i = 0; i < n; i++) {
        const x = zn.a0 + 2.3 + i * 4.6 + (L - n * 4.6) / 2;
        cluster(x, qz(4.2), face, zn.type === "cafe" ? (i % 3 === 2 ? 4 : 2) : [0, 1, 3][(i + zi) % 3]);
      }
      if (zn.type === "cargo") FL("capstan", mid, qz(1.2), 0);
    }
  });
  // The lighthouse platform: a terrace of three small waterfront shops
  // against its east parapet (one block, no gaps), cafe tables, market
  // stalls and cargo on the plaza before them, explosive kegs by the
  // lighthouse's lawn and the shops; the loop round the tower stays open.
  const pierHz = { kind: "hazards", items: [], flyers: [], vehicles: [], solids: [], hazards: [], deck: "P" };
  for (const pier of piers) {
    // (Laid out as at the south-west corner, mirrored to this run's.)
    // (Laid out in the pier's own frame - loop east of the strip - and
    // mirrored to this run's: sx the overall mirror in x.)
    const mry = (ry) => {
      const r = pier.sx < 0 ? -ry : ry;
      return pier.mz < 0 ? Math.PI - r : r;
    };
    const FLm = (kind, x, z, ry = 0, extra) => FL(kind, ...pier.map(x, z), mry(ry), extra);
    const clusterM = (x, z, ry, k) => cluster(...pier.map(x, z), mry(ry), k);
    // (Everything placed clear of the loop road round the tower: 12 m
    // wide, room to turn at its corners.)
    const S = pier.shape, P = S.plat, loopX1 = S.loop[1][0] + ACCESS.loopW / 2 + 1;
    const sx0 = P.x1 - 0.6 - 7.2, sx1 = P.x1 - 0.6;
    // A terrace of small shops at the platform's far end (if the loop
    // leaves room for it).
    if (sx0 > loopX1 + 1) {
      const z0 = P.z0 + 4, step = Math.min(8.5, (P.z1 - P.z0 - 10) / 3);
      [0, 1, 2].forEach((i) => {
        const a = z0 + step * i, b = a + step;
        const [x, z] = pier.map((sx0 + sx1) / 2, (a + b) / 2);
        const st = [i === 2, i === 0, false, true];
        if (pier.mz < 0) [st[0], st[1]] = [st[1], st[0]];
        if (pier.sx < 0) [st[2], st[3]] = [st[3], st[2]];
        buildings.push({ x, z, w: sx1 - sx0, d: b - a, h: 6 + i * 0.8, color: i, district: "residential", style: "historic", street: st, pier: true });
      });
    }
    // Plaza between the loop and the shops: cafe sets and stalls in two
    // loose rows (where there is room).
    const px = [sx0 - 10.5, sx0 - 4.5].filter((x) => x > loopX1 + 2.5);
    if (!px.length) px.push((loopX1 + sx0) / 2);
    const rows = [0, 1, 7, 9, 15, 17, 23.5, 25].map((dz) => P.z0 + dz + (P.z1 - P.z0 - 38) / 2);
    if (px.length)
      rows.forEach((z, i) => {
        const x = px[i % px.length], k = [2, 0, 1, 2, 3, 2, 0, 5][i];
        if (k === 0) FLm("stall", x, z + 6, Math.PI / 2);
        else clusterM(x, z + 6, Math.PI / 2, k + i);
      });
    for (let x = P.x0 + 6; x <= P.x1 - 11; x += 4.5) clusterM(x, P.z1 - 1.6, 0, Math.round(x * 7) & 3 ? 0 : 1);
    // (A wide strip behind the loop, off the pier's own side: cargo along
    // its parapet, clear of the way in.)
    if (P.x0 + 2.2 + 2 < S.loop[0][0] - ACCESS.loopW / 2) for (let z = S.loop[0][1] + 3; z <= P.z1 - 5; z += 4.5) clusterM(P.x0 + 2.2, z, Math.PI / 2, Math.round(z * 5) & 3);
    // Explosive kegs round the tower's lawn and by the shops.
    const L0 = S.light, kegs = [[L0.x - 7, L0.z - 6], [L0.x + 7, L0.z - 6], [L0.x - 7, L0.z + 6], [L0.x + 7, L0.z + 6]];
    if (P.x1 - 9 > loopX1 + 1) kegs.push([P.x1 - 9, P.z1 - 6], [P.x1 - 9, P.z0 + 3]);
    if (P.x1 - 21 > loopX1 + 1) kegs.push([P.x1 - 21, P.z1 - 2.5]);
    for (const [x, z] of kegs.map(([x, z]) => pier.map(x, z))) pierHz.hazards.push({ id: pierHz.hazards.length, type: "keg", x, z, y: 0.05, ry: 0, ship: "P" });
  }
  // The town's outer strips (west and east of the ring road, between the
  // gates): market, cafe and square sites, and the same small clusters
  // between them. (A strip too short for a site gets clusters only.)
  const sideSegs = [];
  for (const sd of [-1, 1]) {
    const cuts = exits.filter((e) => e.dx === sd).map((e) => e.anchor.z);
    // (The pier's corner stops short of the road out to the pier.)
    const atPier = (mz) => piers.some((pier) => sd === -pier.mx && Math.abs(pier.x) > RING_X && pier.mz === mz);
    const top = atPier(1) ? PORT.quayRoad - 9 : QUAY - 3;
    const spans = [];
    let lo = atPier(-1) ? -(PORT.quayRoad - 9) : -QUAY + 3;
    for (const c of [...cuts].sort((a, b) => a - b)) {
      if (c - 8.5 > lo) spans.push([lo, c - 8.5]);
      lo = Math.max(lo, c + 8.5);
    }
    if (top > lo) spans.push([lo, top]);
    for (const [lo2, hi] of spans) {
      const n = Math.floor((hi - lo2 + 1) / 24.5);
      const gap = (hi - lo2 - 19 * n) / (n + 1);
      for (let k = 0; k < n; k++) sideSegs.push({ x: sd * (PH - 6.25), z: lo2 + gap * (k + 1) + 19 * k + 9.5, along: "z", out: [sd, 0] });
      for (let z = lo2 + 2; z < hi - 2; z += 5.5)
        if (!sideSegs.some((g) => Math.abs(g.z - z) < 11.5 && Math.sign(g.x) === sd)) cluster(sd * (PH - 6.5), z, Math.PI / 2, Math.floor(R() * 6));
    }
  }
  // (Always a market and a café among them.)
  const SITE_KINDS = off % 2 ? ["market", "cafe", "plaza"] : ["cafe", "market", "plaza"];
  const sideYards = sitePlan(sideSegs, sideSegs.map((_, i) => SITE_KINDS[i % 3]), false);
  yards.push(...sideYards);
  for (const y of sideYards) obstacles.push(...y.solids);
  // Trees along the outer strips (breakable, as in town), clear of the
  // sites and the gates.
  for (const sd of [-1, 1])
    for (const z of [-44, -26, 26, 44]) {
      if (piers.some((pier) => sd === -pier.mx && Math.abs(pier.x) > RING_X && z * pier.mz > PORT.quayRoad - 12)) continue; // (the road out to the pier)
      if (sideSegs.some((g) => Math.sign(g.x) === sd && Math.abs(g.z - z) < 12) || exits.some((e) => e.dx === sd && Math.abs(e.anchor.z - z) < 10)) continue;
      trees.push({ x: sd * (PH - 8.5), z });
    }
  for (const f of hs.features) f.road = PORT_THEME.road; // (cobbled hills)
  // (The shipyards' timber cranes: the same breakable harbour crane.)
  const yardCranes = modCranes.map((c) => ({ kind: "harborCrane", shipyard: true, crane: { x: c.x, z: c.z, ry: 0, h: c.h, footU: c.footU, footV: c.footV }, block: { S: c.S }, items: [], flyers: [], vehicles: [], solids: [-1, 1].flatMap((su) => [-1, 1].map((sv) => ({ x: c.x + su * c.footU, z: c.z + sv * c.footV, w: 0.8, d: 0.8, kind: "craneFoot" }))) }));
  const features = [...specialFeatures, ...hs.features, ...deckFeatures, dress, pierHz, modFeature, modHz, wfHz, ...craneFeatures, ...yardCranes];
  // Explosives off the ways every car must take (the gangways and their
  // mouths, the deck loops, the lighthouse strips, mouths and loops) and
  // the CARGO RUN delivery zones; round each lighthouse, none closer than
  // 12 m to another. (Facility, deck and town placements all pass here,
  // so overlapping placements from different passes are caught too.)
  const accessStats = keepAccessClear(features, ships, piers);
  features.push({ kind: "street", items: [], vehicles: [], flyers, solids: [] });
  for (const f of features) obstacles.push(...f.solids);
  obstacles.push(...shipSolids, ...quaySolids, ...pierSolids);
  // (Shop brands only on the non-warehouse frontage: none here but kept
  // for the fuel depot sign.)
  // (The café and the distillery keep their own signs.)
  for (const b of buildings) {
    if (b.cafe) b.brand = "cafe";
    if (b.distillery) b.brand = "rum";
  }
  const brandStats = assignBrands(buildings.filter((b) => !b.warehouse), seed, []);
  // (The old town keeps its shop names on the awnings, but no giant roof
  // sculptures or billboards.)
  for (const b of buildings) delete b.sculpture, delete b.billboard;
  // (The sculpture pass may have renamed them: their own signs again.)
  for (const b of buildings) {
    if (b.cafe) b.brand = "cafe";
    if (b.distillery) b.brand = "rum";
  }
  // Environment pass: the town's own landmark shops (maritime rooftop
  // sculptures), a little more spread in storeys, and the palette - all
  // from a stream of their own, so the layout of a seed is unchanged.
  const RS = mulberry32((seed ^ 0x5eaf00d) >>> 0);
  const specials = placeSpecials(buildings, RS);
  varyStoreys(buildings, RS);
  const landmarks = placeLandmarks(buildings, RS, { avoid: [{ x: loc.gas?.x ?? 1e9, z: loc.gas?.z ?? 1e9, r: 22 }] });
  const roofCount = styleTown(buildings, RS);
  const startEdge = { x: XS[AV_X], z: Math.round((ZS[0] + ZS[1]) / 2 + 2) };
  const start = { x: startEdge.x, z: startEdge.z, angle: 0, along: { x: 0, z: -1 } };
  return {
    id: "port",
    seed,
    brandStats,
    landmarks,
    specials,
    merges: blocks.filter((q) => q.merged).map(({ type, cx, cz, w, d }) => ({ type, cx, cz, w, d })),
    roofCount,
    procedural: true,
    modular: true,
    port: true,
    // The old town's look: cobbled streets, warm stone pavements.
    theme: PORT_THEME,
    buildings,
    parks: [],
    obstacles,
    lots: [],
    plazas: [],
    markets: [],
    flyers: [],
    stations: [],
    trees,
    gardens,
    alleys: [],
    miniPassages: passages,
    exits,
    overpasses: graph.overpasses,
    composition: comp,
    structure: { lines: XS.length, xs: [...XS], zs: [...ZS], avenue: XS[AV_X], viaducts: graph.overpasses.length, wantViaducts: st.viaducts, corridor: graph.overpasses.length ? graph.corridor : null, lanes: graph.edges.filter((e) => e.narrow).length, hills: st.hills },
    graph: { nodes, edges },
    streetProps,
    parking,
    start,
    counts: { warehouse: blocks.filter((b) => b.type === "warehouse").length, houses: buildings.filter((b) => b.style === "historic" && !b.warehouse).length, landmark: 3, hills: hs.mounds.length, minis: passages.length },
    blocks: blocks.map(({ type, cx, cz, w, d, kx0, kx1, kz0, kz1 }) => ({ type, cx, cz, w, d, kx0, kx1, kz0, kz1 })),
    locations: { gas: { ...loc.gas }, park: { ...loc.park }, gasDepot: { ...loc.gasDepot } },
    modules: modules.map(({ kind, x, z, area }) => ({ kind, x, z, area })),
    zones: zones.map(({ sd, a0, a1, type }) => ({ sd, a0, a1, type })),
    features,
    yards,
    arches: [],
    mounds,
    // Map-only data for the port renderer and the water handling.
    water: [{ x0: -PH - 60, x1: PH + 60, z0: -PH - 60, z1: -QUAY }, { x0: -PH - 60, x1: PH + 60, z0: QUAY, z1: PH + 60 }],
    ground: { x0: -PH, x1: PH, z0: -QUAY, z1: QUAY },
    // (zN: the gangway-side deck edge, zS: the outer one; zMin / zMax the
    // deck's span in z whichever side of the town.)
    ships: ships.map((s) => ({ ...s, deckH: PORT.deckH, zN: s.z - s.side * s.beam, zS: s.z + s.side * s.beam, zMin: s.z - s.beam, zMax: s.z + s.beam, xW: s.x - s.len, xE: s.x + s.len })),
    decks,
    pier: pierOut(pier),
    // (The second lighthouse's pier, where this harbour has one.)
    piers: piers.slice(1).map(pierOut),
    viaduct,
    // (The door faces the way in: the loop's corner at the strip.)
    lighthouse: lightOf(pier, 0),
    lighthouses: piers.map(lightOf),
    access: accessStats,
    dry: piers.flatMap((pier) => [{ x0: pier.x - pier.w / 2 - 0.6, x1: pier.x + pier.w / 2 + 0.6, z0: pier.mz > 0 ? QUAY - 1 : -(pier.shape.plat.z0 + 1), z1: pier.mz > 0 ? pier.shape.plat.z0 + 1 : -(QUAY - 1) }, { ...pier.plat }]),
    quays: [-QUAY, QUAY],
    quayCranes,
    raster: { kind, near, N, CELL: 1, half: PH },
    // The map's frame for the shared systems (bounds, gates, the ring).
    frame: { bound: PH - 2, gate: GATE, half: PH, ring: RING_X },
  };
}

// Checks that make the port playable (a failed one is regenerated).
export function validatePort(L) {
  const problems = [];
  // (Trees are solid too: none may stand on a road.)
  const solids = [...L.buildings, ...L.obstacles, ...(L.trees || []).map((t) => ({ x: t.x, z: t.z, w: 1.2, d: 1.2 }))];
  // Roads connected (gangways and decks included).
  const adj = new Map(L.graph.nodes.map((n) => [n.id, []]));
  for (const e of L.graph.edges) if (e.a != null) (adj.get(e.a).push(e.b), adj.get(e.b).push(e.a));
  const seen = new Set([0]), st = [0];
  while (st.length) for (const m of adj.get(st.pop())) if (!seen.has(m)) seen.add(m), st.push(m);
  if (seen.size !== L.graph.nodes.length) problems.push("roads not connected");
  // Clearance for a police car along every road, gangway and deck.
  const r = 1.45;
  for (const e of L.graph.edges) {
    if (e.a == null || e.kind === "overpass") continue;
    const a = e.pts[0], b = e.pts[1], len = Math.hypot(b.x - a.x, b.z - a.z);
    for (let s = 0; s <= len; s += 2) {
      const x = a.x + ((b.x - a.x) * s) / len, z = a.z + ((b.z - a.z) * s) / len;
      // (A wide road is clear along its middle or either side: beside a
      // viaduct ramp or pier in the median, as citygen.validateCity.)
      const nx = -(b.z - a.z) / len, nz = (b.x - a.x) / len;
      const offs = e.width >= 14 ? [0, e.width / 2 - r - 0.4, -(e.width / 2 - r - 0.4)] : [0];
      const blocked = (o) => solids.some((q) => Math.abs(q.x - (x + nx * o)) < q.w / 2 + r && Math.abs(q.z - (z + nz * o)) < q.d / 2 + r);
      if (offs.every(blocked)) {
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
  for (const k of ["distillery", "shipyard", "plaza"]) if (!L.modules?.some((m) => m.kind === k)) problems.push(`missing ${k}`);
  for (const sd of [-1, 1]) for (const t of ["fish", "boats"]) if (!L.zones?.some((z) => z.sd === sd && z.type === t)) problems.push(`no ${t} on quay ${sd}`);
  if (!L.overpasses?.length) problems.push("no viaduct");
  if (L.ships.length !== 2) problems.push("two ships");
  for (const s of L.ships) if (s.gangways.length < 2) problems.push(`ship ${s.id}: fewer than two ways on`);
  // Mainland: 65-70% of downtown's footprint (the 216 m square).
  const land = (L.ground.z1 - L.ground.z0) * (L.ground.x1 - L.ground.x0), share = land / (2 * CITY_HALF) ** 2;
  if (share < 0.62 || share > 0.72) problems.push(`mainland ${(share * 100).toFixed(0)}% of downtown`);
  return { ok: problems.length === 0, problems };
}

export function generatePort(seed = randomSeed()) {
  const tried = [];
  // (The shuffled town does not always leave a street for a hill: a
  // valid town with one is preferred, within a few tries.)
  let fallback = null;
  const comp = drawComposition(seed, PORT_SALT);
  const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
  // (Final polish: which road carries the viaduct - north quay road,
  // middle avenue, south quay road - in an order drawn from the seed; a
  // corridor that leaves the town invalid or unplayable gives way to the
  // next, the middle avenue (the original) always among them.)
  const RC = mulberry32((seed ^ 0xc0771d) >>> 0);
  const order = ["north", "mid", "south"];
  for (let k = order.length - 1; k > 0; k--) {
    const m = Math.floor(RC() * (k + 1));
    [order[k], order[m]] = [order[m], order[k]];
  }
  for (let attempt = 0; attempt < 16; attempt++) {
    const s = (seed + attempt * 7919) >>> 0;
    const check = (L) => {
      let v = validatePort(L);
      // (Before play: every vehicle class can reach the whole map.)
      if (v.ok) {
        const pp = playableProblems(L);
        if (pp.length) v = { ok: false, problems: pp };
      }
      return v;
    };
    let L = null, v = null;
    for (const corr of order) {
      L = buildPort(s, comp, false, corr);
      v = check(L);
      // (A quay corridor's shallower row must not cost the town its mini
      // shortcuts: as many passages as the middle avenue's town keeps.)
      if (v.ok && corr !== "mid" && (L.miniPassages || []).length < 8) v = { ok: false, problems: [`${corr} corridor: ${(L.miniPassages || []).length} mini passages`] };
      if (v.ok) break;
    }
    // (Environment pass: merged blocks and an extra viaduct section can
    // take the street a hill would climb. Then the same town without
    // them, before another try: the hill street matters more.)
    if (v.ok && !L.counts.hills && (L.merges.length || L.overpasses.length > L.structure.wantViaducts)) {
      const P = buildPort(s, comp, true, L.structure.corridor || "mid"), pv = check(P);
      if (pv.ok && P.counts.hills) (L = P), (v = pv);
    }
    if (v.ok) {
      L.seed = seed;
      L.mapSeed = s;
      L.attempts = attempt + 1;
      L.genMs = Math.round((typeof performance !== "undefined" ? performance.now() : Date.now()) - t0);
      if (L.counts.hills > 0) return L;
      fallback ||= L;
      if (attempt >= 5) return fallback;
      continue;
    }
    tried.push({ seed: s, problems: v.problems.slice(0, 4) });
  }
  if (fallback) return fallback;
  throw new Error(`No valid port for seed ${seed}: ${JSON.stringify(tried.slice(-2))}`);
}
