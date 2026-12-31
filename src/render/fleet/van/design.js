// STREET VAN: a delivery van somebody has painted over: a bolt of colour
// down its flank and its crew's tag.
import * as h3 from "three";
import { boxy } from "../boxy.js";
import { KIT, BLACK, S } from "../../vehicles/planes.js";
import { write } from "../marks.js";

const zig = (z) => 1.42 + 0.34 * Math.abs((((z + 0.24) / 0.58) % 2) - 1);
export default boxy({
  id: "van", palette: { paint: 0x1fb5a4, cap: 0xf2ead8, accent: 0xff4f8b, rim: 0xe6e0d0 },
  zones: [["accent", (x, y, z) => Math.max(Math.abs(y - zig(z)) - 0.13, -0.235 - z, 0.75 - Math.abs(x)) * 0.8], ["cap", (x, y, z) => Math.max(-0.235 - z, zig(z) - y, 0.75 - Math.abs(x)) * 0.8], ["cap", (x, y) => 2.26 - y]],
  kit(s, h) {
    for (const on of ["right", "left"]) write(s, h.P[on], on, "DASH", { at: [0.62, 1.98], h: 0.3, t: 0.075, color: 0x17161a, surf: S.paint });
    write(s, h.P.top, "top", "DASH", { at: [0, 0.95], h: 0.34, t: 0.08, color: 0x17161a, surf: S.paint });
    // A rack with a ladder on it.
    for (const z of [-0.5, 0.35]) s.add(h.box(1.5, 0.05, 0.06, 0, 2.5, z, 0.012), KIT, S.satin), s.add(h.box(0.05, 0.12, 0.06, 0.66, 2.45, z, 0.01), KIT, S.satin, h.M);
    for (const x of [0.22, 0.56]) s.add(h.box(0.05, 0.05, 1.7, x, 2.55, -0.02, 0.01), 0xffb400, S.kit); for (let i = 0; i < 6; i++) s.add(h.box(0.34, 0.035, 0.035, 0.39, 2.55, -0.75 + i * 0.29, 0.008), 0xffb400, S.kit);
    void BLACK;
  },
  bounds: { x: 1.04, y: [0, 2.6], z: [-1.66, 1.66], skip: [1.0, 1.1], swatches: { yellow: [224, 158, 10, 0] } },
  low: () => [...[-0.5, 0.35].map((z) => ({ at: [0, 2.49, z], size: [1.5, 0.05, 0.06], color: "dark" })), ...[0.22, 0.56].map((x) => ({ mesh: new h3.BoxGeometry(0.06, 0.06, 1.7).translate(x, 2.55, -0.02), color: "yellow" }))],
});
