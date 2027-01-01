// RIOT TRUCK (proposal): the armoured police unit. Tall, slab-sided, its
// upper edges cut off, on four big wheels, behind a steel plough.
// CHASE CITY's own design: no real vehicle or force.
import { coach } from "../coach.js";
import { KIT, BLACK, STEEL, CHROME, S } from "../../vehicles/planes.js";
import { plate } from "../../vehicles/sculpt.js";
import { FORCE, lampBar, barBoxes, barBounds, beacons, livery } from "../police.js";

const BAR = { y: 2.66, z: -0.72, w: 1.5, t: 0.17, d: 0.32 }, COAL = 0x2c2e34, MATT = [0.8, 0, 0.1, 0];
const band = (x, y, z) => Math.max(1.36 - y, y - 2.19, -0.4 - z, 0.7 - Math.abs(x));
const bars = [[0, 0.075], [0.19, 0.035]].map(([o, w]) => (x, y, z) => Math.max(Math.abs(z + 0.2 - o + (y - 1.6) * 0.42) - w, -0.4 - z, 1.36 - y, y - 2.19, 0.7 - Math.abs(x)));
const PLOUGH = [[-1.72, 0.1], [-1.98, 0.12], [-2.0, 0.2], [-1.88, 0.46], [-1.92, 0.86], [-1.98, 0.94], [-1.88, 0.95], [-1.8, 0.5]];
export default coach({
  id: "riot", palette: { ...FORCE, rim: 0x8b8e95 }, gloss: [0.62, 0, 0.35, 0],
  body: { bottom: 0.5, prof: [[-1.4, 0.5], [-1.56, 0.7], [-1.58, 1.2], [-1.47, 1.33], [1.5, 1.36], [1.56, 1.24], [1.56, 0.7], [1.44, 0.5]], plan: [[-1.58, 0.9], [-1.38, 1.04], [1.44, 1.06], [1.56, 0.99]], sect: [[1.0, 0.5], [1.06, 0.66], [1.06, 1.24], [1.03, 1.36]] },
  cabin: { bottom: 1.2, prof: [[-1.5, 1.26], [-1.12, 2.42], [-0.98, 2.56], [1.32, 2.58], [1.45, 2.46], [1.52, 1.28]], sect: [[1.035, 1.32], [0.95, 2.2], [0.66, 2.57]] },
  side: [1.035, 1.32, 0.95, 2.2], screen: [-1.5, 1.26, -1.12, 2.42], rear: [1.45, 2.46, 1.52, 1.28],
  windows: { side: [[[-1.23, 1.46], [-1.0, 2.16], [-0.46, 2.16], [-0.46, 1.46]], [[0.16, 1.74], [0.16, 2.12], [0.54, 2.12], [0.54, 1.74]], [[0.68, 1.74], [0.68, 2.12], [1.06, 2.12], [1.06, 1.74]]], screen: [[[0.045, 1.44], [0.045, 2.32], [0.66, 2.32], [0.88, 1.44]]], rear: [[[0.06, 1.62], [0.06, 2.24], [0.6, 2.24], [0.7, 1.62]]] },
  wheels: [-0.92, 0.92].map((z) => ({ z, x: 0.9, r: 0.47, width: 0.42, tread: 14, cap: 0x1f5bff })), flare: { x: 1.17, wide: 0.11, y: 0.52 },
  zones: [["accent", (x, y, z) => Math.min(...bars.map((f) => f(x, y, z)))], ["cap", band], ["cap", (x, y) => 2.2 - y]], span: { y1: 2.64 },
  carve: [[0, 1.0, -1.58, 0.46, 0.13, 0.07, 0.03]], grille: [1.0, 0.45, 0.25, 5, -1.565, "black"], mirror: [1.24, 1.78, -1.32, 0.15, 0.32], handles: [[-0.52, 1.28]],
  seams: [["right", [[-1.3, 1.34], [-1.3, 1.1], [-0.36, 1.1], [-0.36, 2.2]]], ["rear", [[0, 2.4], [0, 0.6]]], ["rear", [[-0.88, 0.62], [-0.8, 2.36], [0.8, 2.36], [0.88, 0.62]]]],
  bumpers: [{ y: 0.62, z: -1.63, size: [2.12, 0.24, 0.2], color: COAL, surf: MATT }, { y: 0.62, z: 1.61, size: [2.1, 0.22, 0.18], color: COAL, surf: MATT }],
  seats: { y: 1.38, front: -0.5, w: 0.44, dash: -1.24, color: 0x2a2b30 }, floor: 1.34, trim: { ring: "black" }, budget: { parts: [15000, 0.0012] },
  beacons: beacons(BAR), lamps: { head: [0.72, 1.0, -1.66], tail: [0.86, 1.0, 1.62] }, plate: [0, 0.62, 1.712], bounds: { x: 1.2, y: [0, 3.02], z: [-2.04, 1.74], skip: [1.13, 1.45], wheel: 1.0, ...barBounds(BAR) },
  kit(s, h) {
    lampBar(s, h, BAR);
    livery(s, h, { word: { at: [0.58, 1.53], h: 0.19, t: 0.042 }, shield: { at: [1.27, 1.88], r: 0.15 }, roof: { text: "51", at: [0, 0.42], h: 0.5, t: 0.11 }, tail: { at: [0, 1.4], h: 0.16, t: 0.036 } });
    // The plough: a ribbed steel blade in two halves that meet at a point.
    for (const e of [-1, 1]) { const g = plate(PLOUGH, 1.06, "x", 0.01); s.add(h.at(h.at(g, 0, 0, 1.9), e * 0.53, 0, -1.83 , 0, -e * 0.16), STEEL, [0.5, 0.55, 0, 0]); for (let i = 0; i < 4; i++) { const a = 0.14 + i * 0.25; s.add(h.box(0.05, 0.66, 0.1, e * a, 0.5, -1.955 + a * 0.16, 0.014), COAL, S.satin); } s.add(h.box(1.04, 0.1, 0.05, e * 0.54, 0.86, -1.945 + 0.54 * 0.16, 0.012, 0, -e * 0.16), "accent", MATT); }
    for (const x of [-0.6, 0.6]) s.add(h.box(0.12, 0.14, 0.34, x, 0.55, -1.72, 0.02), BLACK, S.satin);
    // Lamps in armour, guards on the screen and the side windows.
    h.square(s, 0.72, 1.0, -1.57, 0.26, 0.2, { ring: COAL }); for (const y of [0.955, 1.045]) s.add(h.box(0.3, 0.018, 0.02, 0.72, y, -1.625, 0.004), BLACK, S.satin, h.M);
    s.add(h.box(0.12, 0.08, 0.04, 0.95, 1.0, -1.5, 0.014, 0, 0.7), 0xff7a10, S.amber, h.M);
    for (const [a, b, y0, y1, n] of [[0.16, 0.54, 1.74, 2.12, 4], [0.68, 1.06, 1.74, 2.12, 4]]) for (let i = 0; i < n; i++) { const y = y0 + ((i + 0.5) / n) * (y1 - y0); s.add(h.at(h.softBox(0.035, 0.05, b - a + 0.05, 0.01), h.sideX(y) + 0.02, y, (a + b) / 2, 0, 0, 0.45), COAL, S.satin, h.M); }
    for (let i = 1; i < 5; i++) { const x = 0.05 + i * 0.15; h.line(s, "front", [[x, 1.46], [x - i * 0.012, 2.3]], 0.018, BLACK, S.satin, 0.035, h.M); }
    for (const y of [1.66, 1.88, 2.1]) h.line(s, "front", [[0.05, y], [0.8 - (y - 1.44) * 0.22, y]], 0.018, BLACK, S.satin, 0.032, h.M);
    // Bolted plates along the flank, a step, the shield on the door.
    for (let i = 0; i < 9; i++) for (const y of [1.3]) s.add(h.at(h.lathe([[0.024, 0], [0.018, 0.016], [0.001, 0.016]], 6), 1.045, y, -0.2 + i * 0.19), STEEL, S.steel, h.M);
    s.add(h.box(0.16, 0.05, 0.62, 1.1, 0.56, 0, 0.014), COAL, MATT, h.M);
    // Roof: a hatch, a search lamp, a rail; behind: two doors, hinges, lamps, a ladder's rungs.
    s.add(h.at(h.lathe([[0.27, 0], [0.27, 0.07], [0.22, 0.11], [0.001, 0.11]], 26).rotateZ(Math.PI / 2), -0.3, 2.57, 1.05), COAL, MATT), h.round(s, 0.42, 2.78, 1.0, 0.13, {}, KIT), s.add(h.box(0.06, 0.12, 0.08, 0.42, 2.63, 1.05, 0.014), BLACK, S.satin);
    for (const y of [0.8, 1.2, 2.0]) s.add(h.box(0.12, 0.05, 0.04, 0.9 - Math.max(0, y - 1.3) * 0.08, y, 1.55 - Math.max(0, y - 1.3) * 0.06, 0.01), COAL, S.satin, h.M);
    h.square(s, 0.86, 1.0, 1.55, 0.13, 0.28, { color: 0xe5101c, surf: S.tail, ring: COAL }), s.add(h.box(0.12, 0.08, 0.03, 0.86, 1.1, 1.585, 0.01), 0xff7a10, S.amber, h.M);
    s.add(h.box(0.04, 0.24, 0.04, 0.09, 1.2, 1.575, 0.01), CHROME, S.chrome), s.add(h.box(0.4, 0.4, 0.03, 0.9, 0.42, 1.6, 0.01), 0x1b1b1e, S.rubber, h.M);
  },
  low: () => [...barBoxes(BAR), ...[-1, 1].map((e) => ({ mesh: plate([[e * 0.0, -1.98], [e * 1.06, -1.84], [e * 1.06, -1.72], [e * 0.0, -1.84]], 0.58, "y", 0).translate(0, 0.47, 0) })), { at: [0.6, 0.5, -1.74], size: [0.12, 0.14, 0.3], color: "dark" }, { at: [1.1, 0.56, 0], size: [0.16, 0.05, 0.62], color: "dark" }, { at: [0.9, 0.42, 1.6], size: [0.4, 0.4, 0.03], color: "dark" }, { at: [-0.3, 2.6, 1.05], size: [0.4, 0.1, 0.4] }].filter((p) => p.mesh || p.at[0] >= 0),
});
