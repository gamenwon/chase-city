// PARCEL LORRY: white cab, a big orange box with the city's own parcel mark.
import { hauler } from "../hauler.js";
import { sdBox } from "../../vehicles/sculpt.js";
import { S } from "../../vehicles/planes.js";
import { write } from "../marks.js";

const INK = 0x1b1a1f;
export default hauler({
  id: "cargo", top: 2.66, skip: 1.066, palette: { paint: 0xf2eee4, cap: 0xf2eee4, accent: 0xff7a1a, rim: 0xc9c5ba },
  solid: (x, y, z) => sdBox(x, y, z, 0, 1.77, 0.84, 1.05, 0.86, 1.13, 0.05), span: { x1: 1.1, y1: 2.68, z1: 2.02 },
  zones: [["cap", (x, y, z) => Math.max(-0.25 - z, Math.abs(y - 1.12 - (z + 0.3) * 0.12) - 0.09, 0.9 - y)], ["accent", (x, y, z) => Math.max(-0.29 - z, 0.905 - y)]],
  kit(s, h) {
    for (const on of ["right", "left"]) {
      const e = on === "right" ? 1 : -1, z = (v) => v * e;
      write(s, h.P[on], on, "PARCEL", { at: [z(0.84) * e, 1.68], h: 0.36, t: 0.085, color: INK, surf: S.paint });
      for (const k of [0, 0.16, 0.32]) h.line(s, on, [[e * (0.1 + k * 1.2), 2.34], [e * (0.02 + k * 1.2), 2.06]], 0.07, INK, S.paint, 0.006, {});
    }
    write(s, h.P.top, "top", "24H", { at: [0, 0.85], h: 0.72, t: 0.15, color: 0xf2eee4, surf: S.paint });
    s.add(h.box(0.04, 1.5, 0.03, 0, 1.75, 1.975, 0.008), INK, S.kit); for (const x of [0.3, 0.72]) s.add(h.box(0.04, 1.5, 0.04, x, 1.75, 1.985, 0.01), 0xb9bcc2, S.steel, h.M);
    for (const y of [0.95, 2.6]) h.line(s, "right", [[-0.24, y], [1.92, y]], 0.05, INK, S.satin, 0.01);
  },
});
