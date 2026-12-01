// Preview-only city layout: the downtown layout with three blocks turned
// into locations. The game's own layout (world/layout.js) is not changed.
//
// Spread over the city, each at least one block from the others:
//   fountain park      block (15, -45)   north of the start (a park block)
//   gas station        block (-45, -45)  north-west
//   basketball court   block (45, 45)    south-east
//
// Solid boxes added here use the game's normal collision (axis-aligned
// boxes). Breakable things (fence panels, hoops, benches, lamps, bins) are
// not solid: cars break them and drive on, so no escape route is ever
// closed by debris.
import { createLayout } from "../../world/layout.js";

import { GAS, COURT, PARK, setLocations } from "./layout-consts.js";
import { GASDEPOT, depotSolids, depotFlyers } from "./gasdepot.js";
import { parkPlan } from "./plan.js";
import { sitePlan } from "./sites.js";
import { streetFlyers } from "./street.js";
export { GAS, COURT, PARK };

// Gas station plan (block-local metres; x east, z south).
export const GAS_PLAN = {
  mart: { x: 1.5, z: -5.8, w: 13, d: 5.5, h: 4.0 },
  canopy: { x: -1.5, z: 3.6, w: 11.4, d: 8.6, h: 4.8 },
  // Pump islands (solid kerbs, 6.4 x 1.2) with two pumps each.
  islands: [
    { x: -1.5, z: 1.2 },
    { x: -1.5, z: 6.0 },
  ],
  pylon: { x: -8.0, z: 8.0 },
};
// Fountain: an octagon approximated by two crossed boxes.
export const FOUNTAIN_R = 2.6;

const inBlock = (b, c) => Math.abs(b.x - c.x) < 10 && Math.abs(b.z - c.z) < 10;

// Solid boxes of the four landmark locations at their current centres
// (setLocations): gas station shop, pump islands and pylon, court and park
// trees, the fountain, the gas depot's tanks, cage, hut and pipe rack.
export function locationSolids() {
  const out = [];
  const solid = (c, x, z, w, d, kind) => out.push({ x: c.x + x, z: c.z + z, w, d, kind });
  const m = GAS_PLAN.mart;
  // The shop, with its front kit (ice chest, vending machine) inside the box.
  solid(GAS, m.x, m.z + 0.45, m.w, m.d + 0.9, "gas-mart");
  for (const i of GAS_PLAN.islands) solid(GAS, i.x, i.z, 6.4, 1.2, "gas-island");
  solid(GAS, GAS_PLAN.pylon.x, GAS_PLAN.pylon.z, 2.6, 0.9, "gas-pylon");
  // Fountain. (The court and park trees are breakable trees now:
  // locationTrees, city props.)
  const f = FOUNTAIN_R;
  solid(PARK, 0, 0, 2 * f, f * 0.9, "fountain");
  solid(PARK, 0, 0, f * 0.9, 2 * f, "fountain");
  out.push(...depotSolids());
  return out;
}

// The court's and the park's trees, at their current centres: big trees
// in the city (game/city.js), knocked down by a hard hit like any other.
export function locationTrees() {
  const out = [];
  if (!COURT.off) for (const x of [-7.0, 4.3]) for (const z of [-7.5, 7.5]) out.push({ x: COURT.x + x, z: COURT.z + z });
  for (const x of [-6.8, 6.8]) for (const z of [-6.8, 6.8]) out.push({ x: PARK.x + x, z: PARK.z + z });
  return out;
}

export function previewLayout() {
  setLocations();
  const base = createLayout();
  const buildings = base.buildings.filter((b) => !inBlock(b, GAS) && !inBlock(b, COURT) && !inBlock(b, GASDEPOT));
  const parks = base.parks.filter((p) => !(p.x === PARK.x && p.z === PARK.z));
  const obstacles = base.obstacles.filter((o) => !inBlock(o, PARK));
  obstacles.push(...locationSolids());
  // Park features and outer-ring yards: only their small solid pieces
  // (statue plinths, site cabins, containers) are added to the layout.
  const features = parkPlan(parks);
  // Gas storage depot (gasdepot.js): its loose fence panels and gas
  // cylinders as a group of flyers (its solids are in locationSolids).
  features.push({ kind: "gasdepot", items: [], vehicles: [], flyers: depotFlyers(), solids: [] });
  // Shop-front clutter on the shopping streets (sandwich boards, racks,
  // pots, newspaper boxes): loose flyers, never solid.
  features.push({ kind: "street", items: [], vehicles: [], flyers: streetFlyers(buildings, { parks }), solids: [] });
  const yards = sitePlan();
  for (const f of [...features, ...yards]) obstacles.push(...f.solids);
  return { buildings, parks, obstacles, features, yards, locations: { gas: GAS, court: COURT, park: PARK, gasDepot: GASDEPOT } };
}
