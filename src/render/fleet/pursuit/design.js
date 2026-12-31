// PURSUIT (proposal): the fast one. Low and wide, a wedge with a raked
// screen, fat wheels under flares, a wing and a thin lamp bar.
// CHASE CITY's own design: no real car, brand or force.
import { coach } from "../coach.js";
import { KIT, BLACK, WELL, CHROME, S } from "../../vehicles/planes.js";
import { FORCE, lampBar, barBoxes, barBounds, beacons, livery } from "../police.js";

const BAR = { y: 1.745, z: 0.12, w: 1.16, t: 0.085, d: 0.2 };
const door = (x, y, z) => Math.max(z - 0.44, -0.5 - z + (y - 0.5) * 0.25, y - 0.872, 0.25 - y);
const bars = [[0.0, 0.06], [0.135, 0.028]].map(([o, w]) => (x, y, z) => Math.max(Math.abs(z + 0.34 - o + (y - 0.5) * 0.5) - w, y - 0.872, 0.25 - y, 0.8 - Math.abs(x)));
export default coach({
  id: "pursuit", palette: { ...FORCE, rim: 0x3a3c42 },
  body: { bottom: 0.13, prof: [[-1.42, 0.13], [-1.58, 0.27], [-1.56, 0.5], [-1.4, 0.62], [-0.86, 0.8], [0.9, 0.87], [1.38, 0.875], [1.48, 0.8], [1.45, 0.4], [1.34, 0.13]], plan: [[-1.58, 0.82], [-1.4, 0.95], [-0.9, 0.99], [0.9, 1.0], [1.48, 0.93]], sect: [[0.92, 0.13], [0.99, 0.3], [1.0, 0.52], [0.93, 0.87]] },
  cabin: { bottom: 0.7, prof: [[-1.0, 0.74], [-0.38, 1.58], [-0.24, 1.68], [0.46, 1.7], [0.64, 1.62], [1.34, 0.86]], sect: [[0.915, 0.84], [0.74, 1.58], [0.58, 1.7]] },
  side: [0.915, 0.84, 0.74, 1.58], screen: [-1.0, 0.74, -0.38, 1.58], rear: [0.64, 1.62, 1.34, 0.86],
  windows: { side: [[[-0.7, 0.93], [-0.27, 1.53], [0.27, 1.53], [0.31, 0.93]], [[0.42, 0.93], [0.38, 1.53], [0.58, 1.53], [1.08, 0.93]]], screen: [[[-0.79, 0.9], [-0.62, 1.54], [0.62, 1.54], [0.79, 0.9]]], rear: [[[-0.74, 1.0], [-0.6, 1.55], [0.6, 1.55], [0.74, 1.0]]] },
  wheels: [-0.97, 0.95].map((z) => ({ z, x: 0.87, r: 0.35, width: 0.33, face: "five", rim: 0x54575f, cap: 0x1f5bff })),
  flare: { x: 1.06, wide: 0.07, y: 0.2 }, zones: [["accent", (x, y, z) => Math.min(...bars.map((f) => f(x, y, z)))], ["cap", door], ["cap", (x, y) => 1.6 - y]],
  carve: [[0, 0.36, -1.58, 0.5, 0.085, 0.08, 0.03]], grille: [0.36, 0.49, 0.16, 4, -1.555, "black"], mirror: [0.99, 1.02, -0.66, 0.14, 0.11], handles: [[0.2, 0.79]], floor: 0.74,
  seams: [["right", [[-0.52, 0.86], [-0.54, 0.5], [-0.47, 0.22], [0.44, 0.22], [0.44, 0.24], [0.44, 0.87]]], ["top", [[0.62, -1.42], [0.76, -0.94]]], ["top", [[-0.62, -1.42], [-0.76, -0.94]]]],
  seats: { y: 0.68, front: 0.28, w: 0.34, dash: -0.52, color: 0x2a2b30 }, trim: { ring: "black" },
  beacons: beacons(BAR), lamps: { head: [0.68, 0.5, -1.56], tail: [0.62, 0.68, 1.52] }, plate: [0, 0.5, 1.485], bounds: { x: 1.1, y: [0, 1.92], z: [-1.74, 1.72], skip: [1.07, 0.93], ...barBounds(BAR) },
  kit(s, h) {
    lampBar(s, h, BAR);
    livery(s, h, { word: { at: [0.14, 0.35], h: 0.09, t: 0.021 }, shield: { at: [0.15, 0.61], r: 0.15 }, roof: { text: "07", at: [0, 0.4], h: 0.3, t: 0.07 }, tail: { at: [0, 0.76], h: 0.08, t: 0.018 } });
    // Slim lamps under a dark brow, splitter, bonnet vents, a low push bar.
    s.add(h.box(0.44, 0.13, 0.08, 0.68, 0.525, -1.5, 0.02, 0.3, 0.12), KIT, S.satin, h.M), s.add(h.box(0.36, 0.062, 0.06, 0.68, 0.525, -1.53, 0.014, 0.3, 0.12), 0xfff0c8, S.lens, h.M);
    s.add(h.box(1.9, 0.04, 0.3, 0, 0.13, -1.55, 0.012), BLACK, S.satin); for (const e of [-1, 1]) s.add(h.box(0.03, 0.15, 0.24, e * 0.94, 0.2, -1.5, 0.01), BLACK, S.satin);
    for (const x of [-0.4, 0.4]) for (let i = 0; i < 3; i++) h.line(s, "top", [[x - 0.13, -1.22 + i * 0.09], [x + 0.13, -1.22 + i * 0.09]], 0.045, WELL, S.kit, 0.008);
    for (const y of [0.3, 0.46]) h.pipe(s, [[-0.42, y, -1.6], [-0.36, y, -1.67], [0.36, y, -1.67], [0.42, y, -1.6]], 0.024, BLACK, S.satin);
    for (const x of [-0.25, 0.25]) s.add(h.box(0.055, 0.26, 0.05, x, 0.38, -1.67, 0.016), BLACK, S.satin);
    // Skirts, wing, diffuser, a lamp strip right across the tail, four pipes.
    s.add(h.box(0.07, 0.09, 1.0, 1.0, 0.2, 0, 0.02), BLACK, S.satin, h.M);
    s.add(h.box(1.94, 0.04, 0.3, 0, 1.18, 1.44, 0.014, -0.12), "paint", S.paint), s.add(h.box(0.035, 0.2, 0.36, 0.965, 1.16, 1.44, 0.012), "accent", S.paint, h.M), s.add(h.box(0.05, 0.34, 0.14, 0.56, 1.02, 1.38, 0.014, -0.25), BLACK, S.satin, h.M);
    s.add(h.box(1.72, 0.15, 0.05, 0, 0.65, 1.455, 0.018), KIT, S.satin), s.add(h.box(0.5, 0.065, 0.04, 0.58, 0.65, 1.48, 0.014), 0xe5101c, S.tail, h.M), s.add(h.box(0.1, 0.065, 0.04, 0.27, 0.65, 1.48, 0.014), 0xff7a10, S.amber, h.M);
    s.add(h.box(1.7, 0.2, 0.12, 0, 0.27, 1.43, 0.03), BLACK, S.satin); for (const x of [-0.45, -0.15, 0.15, 0.45]) s.add(h.box(0.02, 0.17, 0.2, x, 0.2, 1.47, 0.006), KIT, S.satin);
    for (const x of [0.6, 0.72]) s.add(h.at(h.lathe([[0.036, -0.2], [0.05, -0.2], [0.052, 0.05], [0.044, 0.054], [0.038, -0.08], [0.001, -0.08]], 18, "z"), x, 0.27, 1.5), CHROME, S.chrome, h.M);
    h.pipe(s, [[0.4, 1.68, 0.5], [0.41, 1.85, 0.54], [0.43, 2.05, 0.6]], 0.007, BLACK, S.kit);
  },
  low: () => [...barBoxes(BAR), { at: [0, 0.14, -1.55], size: [1.9, 0.05, 0.3] }, { at: [0, 0.38, -1.67], size: [0.8, 0.22, 0.05] }, { at: [0, 1.18, 1.44], size: [1.94, 0.05, 0.3] }, { at: [0.56, 1.02, 1.38], size: [0.05, 0.32, 0.13], color: "dark" }, { at: [0.965, 1.16, 1.44], size: [0.035, 0.2, 0.36] }, { at: [0, 0.25, 1.48], size: [1.7, 0.2, 0.1] }],
});
