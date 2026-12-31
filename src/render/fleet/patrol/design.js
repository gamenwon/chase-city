// PATROL (proposal): the ordinary police car, the city's square saloon in
// black and white. CHASE CITY's own design, force and emblem.
import { saloon, DOORS, ROOF } from "../saloon.js";
import { KIT, BLACK, S } from "../../vehicles/planes.js";
import { FORCE, lampBar, barBoxes, barBounds, beacons, livery } from "../police.js";

const BAR = { y: 2.26, z: 0.02, w: 1.36, t: 0.15, d: 0.3 };
const slash = (x, y, z) => Math.max(Math.abs(z + 0.33 + (y - 0.6) * 0.45) - 0.05, DOORS()(x, y, z)), slash2 = (x, y, z) => Math.max(Math.abs(z + 0.2 + (y - 0.6) * 0.45) - 0.022, DOORS()(x, y, z));
export default saloon({
  id: "patrol", chrome: false, palette: FORCE, rims: { face: "slots" },
  zones: [["accent", (x, y, z) => Math.min(slash(x, y, z), slash2(x, y, z))], ["cap", DOORS()], ["cap", ROOF]],
  handles: [[-0.02, 0.89]], seams: [["top", [[-0.8, -1.31], [0.8, -1.31]]]],
  beacons: beacons(BAR), bounds: { x: 1.0, y: [0, 2.48], z: [-1.72, 1.6], skip: [0.965, 1.0], ...barBounds(BAR) },
  kit(s, h) {
    lampBar(s, h, BAR);
    livery(s, h, { word: { at: [0.14, 0.4], h: 0.11, t: 0.025 }, shield: { at: [0.2, 0.69], r: 0.17 }, roof: { text: "23", at: [0, 0.55], h: 0.4, t: 0.085 }, tail: { at: [0, 0.865], h: 0.075, t: 0.017 } });
    // A push bar: two uprights, two rails.
    for (const x of [-0.34, 0.34]) s.add(h.box(0.075, 0.52, 0.09, x, 0.5, -1.59, 0.024), BLACK, S.satin);
    for (const y of [0.42, 0.7]) h.pipe(s, [[-0.62, y, -1.53], [-0.5, y, -1.61], [0.5, y, -1.61], [0.62, y, -1.53]], 0.03, KIT, S.satin);
    // A search lamp on the pillar.
    h.round(s, 0.9, 1.16, -0.78, 0.07, {}, KIT), h.pipe(s, [[0.83, 1.1, -0.68], [0.9, 1.14, -0.75]], 0.016, BLACK, S.satin);
    h.pipe(s, [[-0.55, 2.18, 0.72], [-0.56, 2.45, 0.76], [-0.58, 2.7, 0.82]], 0.007, BLACK, S.kit);
  },
  low: (fine) => [...barBoxes(BAR), { at: [0.34, 0.5, -1.59], size: [0.08, 0.52, 0.09] }, ...[0.42, 0.7].map((y) => ({ at: [0, y, -1.6], size: [1.2, 0.06, 0.06] })), ...(fine ? [{ at: [0.55, 2.4, 0.76], size: [0.012, 0.5, 0.012], color: "dark" }] : [])],
});
