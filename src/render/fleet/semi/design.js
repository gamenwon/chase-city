// THE TARGET: a road tractor in red and cream, a tall sleeper behind a blunt
// bonnet, two stacks, a bare frame for the trailer. Not a real maker's.
import * as THREE from "three";
import { coach } from "../coach.js";
import { rmin, sdBox, lathe, at } from "../../vehicles/sculpt.js";
import { KIT, CHROME, BLACK, S } from "../../vehicles/planes.js";
import { write } from "../marks.js";

const CREAM = 0xf5e3b4, R = 0.47;
const sleeper = (x, y, z) => Math.max(sdBox(x, y, z, 0, 2.5, -0.42, 0.88, 0.4, 0.66, 0.08), (-z - 1.02 + (y - 2.1) * 0.7) * 0.8);
const frame = (x, y, z) => sdBox(x, y, z, 0, 0.86, 1.1, 0.5, 0.15, 1.05, 0.02);
export default coach({
  id: "semi", palette: { paint: 0xd1202c, cap: CREAM, accent: CREAM, rim: 0xd8d8d4 }, gloss: [0.3, 0, 1, 0],
  body: { bottom: 0.42, prof: [[-2.4, 0.42], [-2.5, 0.6], [-2.48, 1.24], [-2.36, 1.4], [-1.5, 1.5], [0.2, 1.52], [0.24, 1.4], [0.24, 0.6], [0.16, 0.42]], plan: [[-2.5, 0.8], [-2.34, 0.92], [-1.4, 1.02], [0.24, 1.03]], sect: [[0.95, 0.42], [1.02, 0.6], [1.03, 1.3], [1.0, 1.52]] },
  cabin: { bottom: 1.3, prof: [[-1.68, 1.44], [-1.34, 2.44], [-1.22, 2.54], [0.12, 2.55], [0.2, 2.46], [0.24, 1.44]], sect: [[1.0, 1.48], [0.9, 2.44], [0.78, 2.55]] },
  solid: (x, y, z) => Math.min(sleeper(x, y, z), frame(x, y, z)), span: { y1: 2.95, z1: 2.2, x1: 1.2 },
  side: [1.0, 1.48, 0.9, 2.44], screen: [-1.68, 1.44, -1.34, 2.44], rear: [0.2, 2.46, 0.24, 1.44],
  windows: { side: [[[-1.46, 1.6], [-1.22, 2.34], [-0.66, 2.34], [-0.66, 1.6]], [[-0.4, 1.86], [-0.4, 2.3], [-0.06, 2.3], [-0.06, 1.86]]], screen: [[[0.03, 1.58], [0.03, 2.34], [0.77, 2.34], [0.85, 1.58]]] },
  wheels: [-1.72, 0.74, 1.72].map((z) => ({ z, x: 0.92, r: R, width: 0.36 })), flare: { x: 1.17, wide: 0.1, y: 0.5 }, floor: 1.46, feet: [-0.8],
  zones: [["cap", (x, y, z) => Math.max(Math.abs(y - 1.36 + (z + 1.2) * 0.1) - 0.055, 0.8 - Math.abs(x), z - 0.24)], ["cap", (x, y, z) => Math.max(Math.abs(y - 2.68) - 0.05, -9)]],
  carve: [[0, 1.0, -2.5, 0.56, 0.32, 0.08, 0.04]], grille: [1.0, 0.55, 0.62, 12, -2.475], mirror: [1.28, 2.0, -1.5, 0.16, 0.42], handles: [[-0.6, 1.36]], trim: { ring: "chrome" },
  seams: [["right", [[-1.5, 1.5], [-1.5, 0.62], [-0.58, 0.62], [-0.58, 2.44]]], ["top", [[0, -2.3], [0, -1.72]]]], seats: { y: 1.5, front: -0.7, w: 0.42, dash: -1.4 },
  bumpers: [{ y: 0.52, z: -2.56, size: [2.14, 0.32, 0.18], color: CHROME, surf: S.chrome, r: 0.05 }], lamps: { head: [0.78, 0.94, -2.56], tail: [0.44, 0.86, 2.18] }, plate: [0, 0.86, 2.17],
  bounds: { x: 1.3, y: [0, 3.36], z: [-2.72, 2.24], skip: [1.2, 1.5], wheel: 1.0, swatches: { steel: [176, 176, 172, 200] } }, budget: { parts: [15000, 0.0012] },
  kit(s, h) {
    h.square(s, 0.76, 0.96, -2.44, 0.26, 0.24, { ring: CHROME }), s.add(h.box(0.05, 0.12, 0.12, 0.96, 0.96, -2.3, 0.014, 0, 0.7), 0xff7a10, S.amber, h.M);
    for (const x of [0.98]) { // stacks, tanks, steps
      s.add(at(lathe([[0.075, 0], [0.075, 1.0], [0.09, 1.02], [0.09, 1.7], [0.075, 1.72], [0.075, 2.05], [0.06, 2.06], [0.055, 1.9], [0.001, 1.9]], 18).rotateZ(Math.PI / 2), x, 1.18, 0.36), CHROME, S.chrome, h.M);
      s.add(at(lathe([[0.001, -0.42], [0.2, -0.42], [0.24, -0.38], [0.24, 0.38], [0.2, 0.42], [0.001, 0.42]], 24, "z"), 0.98, 0.72, -0.48), CHROME, S.chrome, h.M);
    }
    for (const k of [-2, -1, 0, 1, 2]) s.add(h.box(0.12, 0.06, 0.08, k * 0.3, 2.59, -1.16, 0.016), 0xffa51f, [0.2, 0, 1, 0.5]);
    s.add(h.box(1.86, 0.06, 0.26, 0, 2.5, -1.42, 0.02, 0.2), "cap", S.paint);
    for (const x of [-0.3, 0.3]) s.add(at(lathe([[0.001, 0], [0.03, 0], [0.034, 0.34], [0.07, 0.42], [0.06, 0.42], [0.001, 0.38]], 14, "z"), x, 2.66, -0.98, 0, Math.PI), CHROME, S.chrome);
    s.add(at(lathe([[0.42, 0], [0.42, 0.07], [0.38, 0.09], [0.001, 0.09]], 26).rotateZ(Math.PI / 2), 0, 1.02, 1.5), 0x3a3940, S.steel), s.add(h.box(0.16, 0.02, 0.4, 0, 1.115, 1.7, 0.004), BLACK, S.kit);
    s.add(h.box(1.04, 0.33, 2.06, 0, 0.86, 1.12, 0.02), 0x232228, S.satin); // (the frame)
    s.add(h.box(0.4, 0.42, 0.03, 0.92, 0.52, 2.2, 0.01), 0x1b1b1e, S.rubber, h.M), s.add(h.box(1.7, 0.1, 0.06, 0, 0.96, 2.17, 0.012), KIT, S.satin), s.add(h.box(0.2, 0.09, 0.03, 0.44, 0.86, 2.18, 0.01), 0xe5101c, S.tail, h.M);
    for (const z of [0.74, 1.72]) s.add(h.box(0.62, 0.05, 1.04, 0.9, 1.12, z, 0.02), 0x232228, S.satin, h.M);
    const f = (a, b, lift = 0) => ({ p: h.V3(a, 2.906 + lift, b), n: h.V3(0, 1, 0) });
    write(s, f, "top", "77", { at: [0, -0.36], h: 0.6, t: 0.13, color: CREAM, surf: S.paint });
  },
  low: () => [{ mesh: lathe([[0.09, 0], [0.09, 2.05], [0.001, 2.05]], 6).rotateZ(Math.PI / 2).translate(0.98, 1.18, 0.36), both: true, color: "steel" }, { mesh: new THREE.CylinderGeometry(0.24, 0.24, 0.84, 7).rotateX(Math.PI / 2).translate(0.98, 0.72, -0.48), both: true, color: "steel" }, { at: [0.9, 1.12, 1.23], size: [0.62, 0.05, 2.02], color: "dark" }, { at: [0, 2.5, -1.42], size: [1.86, 0.06, 0.26] }, { at: [0.92, 0.52, 2.2], size: [0.4, 0.42, 0.03], color: "dark" }, { at: [0, 1.06, 1.5], size: [0.8, 0.08, 0.8] }],
});
void rmin;
