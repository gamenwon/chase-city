// PICK-UP on the parking lots: long bed, a stripe along its waist. "paint" changes.
import { hauler } from "../hauler.js";
import { S, KIT } from "../../vehicles/planes.js";

export default hauler({
  id: "pickup", old: true, end: 2.9, top: 2.24, palette: { paint: 0x2f8f86, cap: 0xf2ead8, accent: 0xf2ead8, rim: 0xe6e0d0 }, zones: [["accent", (x, y) => Math.max(Math.abs(y - 0.8) - 0.06, 0.85 - Math.abs(x))], ["cap", (x, y) => 2.07 - y]],
  kit(s, h) {
    s.add(h.box(0.08, 0.36, 3.1, 0.92, 1.16, 1.32, 0.014), "paint", S.paint, h.M), s.add(h.box(1.9, 0.36, 0.08, 0, 1.16, 2.85, 0.014), "paint", S.paint), s.add(h.box(1.8, 0.04, 3.0, 0, 1.0, 1.32, 0.01), KIT, S.kit);
    for (let i = 0; i < 6; i++) s.add(h.box(0.05, 0.02, 3.0, -0.75 + i * 0.3, 1.03, 1.32, 0.005), 0x4a4a50, S.kit);
    s.add(h.box(1.7, 0.36, 0.5, 0, 1.2, 0.06, 0.03), 0xb9bcc2, S.steel), s.add(h.box(0.08, 0.5, 0.08, 0.86, 1.6, -0.2, 0.02), KIT, S.satin, h.M);
  },
  low: () => [{ at: [0.92, 1.16, 1.32], size: [0.08, 0.36, 3.1] }, { at: [0, 1.16, 2.85], size: [1.9, 0.36, 0.08] }, { at: [0, 1.2, 0.06], size: [1.7, 0.36, 0.5] }],
});
