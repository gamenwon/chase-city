// CITY BUS, line 102: five tall windows a side, orange below, cream above.
import { coach } from "../coach.js";
import { KIT, S } from "../../vehicles/planes.js";
import { write } from "../marks.js";

const bay = (i) => -1.1 + i * 0.62;
export default coach({
  id: "bus", palette: { paint: 0xf0e8d6, cap: 0xf0e8d6, accent: 0xe8472b, rim: 0xd9d2c0 },
  body: { bottom: 0.24, prof: [[-1.98, 0.24], [-2.07, 0.45], [-2.08, 0.94], [-2.03, 1.0], [2.02, 1.04], [2.07, 0.95], [2.07, 0.45], [2.0, 0.24]], plan: [[-2.08, 0.97], [-1.94, 1.05], [1.95, 1.07], [2.07, 1.0]], sect: [[1.0, 0.24], [1.07, 0.45], [1.07, 0.85], [1.055, 1.04]] },
  cabin: { bottom: 0.9, prof: [[-2.05, 0.98], [-1.86, 2.36], [-1.74, 2.48], [1.84, 2.5], [1.95, 2.38], [2.04, 1.0]], sect: [[1.058, 1.0], [0.97, 2.3], [0.82, 2.5]] },
  side: [1.058, 1.0, 0.97, 2.3], screen: [-2.05, 0.98, -1.86, 2.36], rear: [1.95, 2.38, 2.04, 1.0],
  windows: { side: [[[-1.86, 1.14], [-1.76, 2.1], [-1.2, 2.1], [-1.2, 1.14]], ...[0, 1, 2, 3, 4].map((i) => [[bay(i), 1.14], [bay(i), 2.1], [bay(i) + 0.53, 2.1], [bay(i) + 0.53, 1.14]])], screen: [[[-0.92, 1.12], [-0.85, 2.04], [0.85, 2.04], [0.92, 1.12]]], rear: [[[-0.86, 1.3], [-0.8, 2.08], [0.8, 2.08], [0.86, 1.3]]] },
  wheels: [-1.36, 1.3].map((z) => ({ z, x: 0.9, r: 0.4, width: 0.3 })), zones: [["accent", (x, y, z) => y - 0.98 - (z > 0.6 ? 0 : 0)], ["accent", (x, y, z) => Math.max(Math.abs(y - 2.24) - 0.05, 0.8 - Math.abs(x))]],
  carve: [[0, 0.62, -2.08, 0.5, 0.09, 0.06, 0.03]], grille: [0.62, 0.49, 0.17, 4, -2.06, "black"], mirror: [1.2, 1.72, -1.95, 0.13, 0.34], seats: { y: 1.06, front: -1.25, w: 0.5, dash: -1.8, color: 0x2a4a5e }, feet: [-1.4],
  bumpers: [{ y: 0.36, z: -2.11, size: [2.08, 0.18, 0.13] }, { y: 0.36, z: 2.1, size: [2.08, 0.18, 0.12] }], trim: { ring: "black" }, seams: [["right", [[-1.15, 1.02], [-1.15, 0.3]]]],
  lamps: { head: [0.8, 0.64, -2.14], tail: [0.9, 0.72, 2.11] }, plate: [0, 0.62, 2.09], bounds: { x: 1.1, y: [0, 2.62], z: [-2.2, 2.2], skip: [1.07, 1.1], wheel: 0.84 },
  kit(s, h) {
    h.square(s, 0.8, 0.64, -2.065, 0.28, 0.18), h.square(s, 0.9, 0.75, 2.055, 0.15, 0.32, { color: 0xe5101c, surf: S.tail });
    s.add(h.box(1.24, 0.2, 0.07, 0, 2.2, -1.9, 0.02, 0.13), 0x121215, S.kit);
    const f = (a, b, lift = 0) => ({ p: h.V3(a, b, -1.945 + (b - 2.2) * 0.13 - lift), n: h.V3(0, 0.13, -1).normalize() });
    write(s, f, "front", "102", { at: [0, 2.2], h: 0.13, t: 0.03, color: 0xffb21a, surf: [0.4, 0, 0, 0.7], lift: 0.004 });
    write(s, h.P.top, "top", "102", { at: [0, 0.5], h: 0.62, t: 0.13, color: 0xe8472b, surf: S.paint });
    for (const z of [-0.9, 1.35]) s.add(h.box(0.8, 0.1, 0.6, 0, 2.53, z, 0.03), 0xb9b4a6, S.kit);
    for (const on of ["right", "left"]) write(s, h.P[on], on, "CITY", { at: [on === "right" ? -0.05 : -0.05, 0.62], h: 0.24, t: 0.055, color: 0xf0e8d6, surf: S.paint });
    s.add(h.box(1.5, 0.5, 0.02, 0, 1.3, 1.6, 0.01), KIT, S.kit); // (nothing to see right through)
  },
  low: () => [-0.9, 1.35].map((z) => ({ at: [0, 2.53, z], size: [0.8, 0.1, 0.6] })),
});
