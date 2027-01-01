// FISH LORRY: a cold box in pale sea green with one big orange fish.
import { hauler, crate, putCrates, lowCrates } from "../hauler.js";
import { sdBox, plate, at } from "../../vehicles/sculpt.js";
import { S } from "../../vehicles/planes.js";
import { write } from "../marks.js";

const FISH = [[-0.62, 0], [-0.36, 0.24], [0.02, 0.28], [0.34, 0.1], [0.6, 0.3], [0.52, 0], [0.6, -0.3], [0.34, -0.1], [0.02, -0.28], [-0.36, -0.24]], BOXES = [crate(0.7, 0.26, 0.5, -0.42, 2.55, 0.1, 0xb98a52, 0.1), crate(0.7, 0.26, 0.5, 0.4, 2.55, 0.16, 0xb98a52, -0.14)];
export default hauler({
  id: "fish", old: true, top: 2.84, palette: { paint: 0x2a6f92, cap: 0xf2ead2, accent: 0xbfe0d8, rim: 0xf2ead2 },
  solid: (x, y, z) => sdBox(x, y, z, 0, 1.74, 0.84, 1.04, 0.82, 1.12, 0.06), span: { x1: 1.12, y1: 2.6, z1: 2.02 },
  zones: [["paint", (x, y, z) => Math.max(-0.29 - z, Math.abs(y - 1.14 - 0.05 * Math.sin(z * 7)) - 0.09, 0.93 - y)], ["accent", (x, y, z) => Math.max(-0.29 - z, 0.935 - y)], ["cap", (x, y) => 2.07 - y]],
  kit(s, h) {
    putCrates(s, h, BOXES);
    for (const e of [1, -1]) { const g = plate(FISH.map(([a, b]) => [a, b]), 0.02, "x", 0.004); void g; const f = h.flat(FISH, (z, y) => [e * 1.047, 1.76 + y * 1.15, 0.86 + z * 1.15], [e, 0, 0]); s.add(f, 0xff7f2e, S.paint); s.add(at(h.softBox(0.012, 0.09, 0.09, 0.004), e * 1.05, 1.84, 0.38), 0x17161a, S.kit); for (const k of [0, 0.16]) s.add(at(h.softBox(0.012, 0.26, 0.03, 0.004), e * 1.05, 1.76, 0.62 + k), 0xc4521a, S.kit); }
    write(s, h.P.top, "top", "FISH", { at: [0, 1.2], h: 0.52, t: 0.09, color: 0x2a6f92, surf: S.paint });
  },
  low: () => lowCrates(BOXES),
});
