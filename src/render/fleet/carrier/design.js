// COIN CARRIER: the mission's van full of coins. The one-box van in bright
// blue and gold; its great coin stays the game's own (it turns). Painted in the
// fleet's own teal here: fleet.js gives each carrier its colour.
import { boxy } from "../boxy.js";
import { KIT, S } from "../../vehicles/planes.js";
import { write } from "../marks.js";

const GOLD = 0xffc21a;
export default boxy({
  id: "carrier", palette: { paint: 0x2f8f86, cap: 0x1f625c, accent: GOLD, rim: GOLD },
  zones: [["accent", (x, y) => Math.max(Math.abs(y - 1.1) - 0.07, 0.75 - Math.abs(x))], ["accent", (x, y, z) => Math.max(Math.hypot(y - 1.68, z - 0.62) - 0.4, 0.75 - Math.abs(x))], ["cap", (x, y) => 2.2 - y], ["cap", (x, y) => y - 0.55]],
  kit(s, h) {
    for (const [on, z] of [["right", 0.62], ["left", 0.62]]) write(s, h.P[on], on, "C", { at: [z, 1.68], h: 0.4, t: 0.1, color: 0x8a5200, surf: S.paint });
    s.add(h.box(0.9, 0.1, 0.7, 0, 2.46, 0.3, 0.03), "cap", S.paint), s.add(h.box(0.16, 0.34, 0.16, 0, 2.62, 0.3, 0.02), KIT, S.satin);
  },
  bounds: { x: 1.04, y: [0, 2.5], z: [-1.66, 1.66], skip: [1.0, 1.1], apart: [{ x: 0.12, y: [2.52, 3], z: [0.1, 0.5] }] },
  low: () => [{ at: [0, 2.46, 0.3], size: [0.9, 0.1, 0.7] }, { at: [0, 2.62, 0.3], size: [0.16, 0.34, 0.16], color: "dark" }],
});
