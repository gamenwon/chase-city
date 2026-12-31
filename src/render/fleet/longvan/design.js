// LONG VAN on the parking lots and at the depot. "paint" changes.
import { boxy } from "../boxy.js";
import { S } from "../../vehicles/planes.js";
import { write } from "../marks.js";

export default boxy({
  id: "longvan", end: 3.2, palette: { paint: 0x2f8f86, cap: 0xf2ead8, accent: 0x1d1c21, rim: 0xe6e0d0 },
  zones: [["accent", (x, y, z) => Math.max(Math.abs(y - 1.0 - Math.max(0, z - 0.2) * 0.28) - 0.09, 0.75 - Math.abs(x), -0.22 - z)], ["cap", (x, y) => 2.26 - y]],
  kit(s, h) {
    for (const on of ["right", "left"]) write(s, h.P[on], on, "DEPOT", { at: [1.05, 1.86], h: 0.42, t: 0.1, color: 0xf2ead8, surf: S.paint });
    write(s, h.P.top, "top", "DEPOT", { at: [0, 1.6], h: 0.3, t: 0.07, color: 0x1d1c21, surf: S.paint });
  },
});
