// HARBOUR UTILITY: a short mustard pick-up with a beacon, tools and rope.
import * as THREE from "three";
import { hauler, crate, putCrates, lowCrates, keg, putKegs, lowKegs } from "../hauler.js";
import { S, KIT } from "../../vehicles/planes.js";
import { write } from "../marks.js";
import { at } from "../../vehicles/sculpt.js";

const BOX = [crate(1.6, 0.4, 0.42, 0, 1.0, 0.0, 0x3a3f48)], KEG = [keg(-0.5, 1.0, 0.72, 0.24, 0.56)];
export default hauler({
  id: "utility", end: 1.24, top: 2.36, palette: { paint: 0xe0a020, cap: 0xf2ead8, accent: 0x1b1a1f, rim: 0x2a2a2e }, zones: [["cap", (x, y) => 2.07 - y], ["accent", (x, y, z) => Math.max(Math.abs((((z + y) / 0.24) % 1 + 1) % 1 - 0.5) * 0.24 - 0.06, Math.abs(y - 0.5) - 0.07, 0.85 - Math.abs(x))]],
  kit(s, h) {
    s.add(h.box(0.08, 0.36, 1.5, 0.92, 1.16, 0.47, 0.014), "paint", S.paint, h.M), s.add(h.box(1.9, 0.36, 0.08, 0, 1.16, 1.19, 0.014), "paint", S.paint), s.add(h.box(1.8, 0.04, 1.4, 0, 1.0, 0.47, 0.01), KIT, S.kit);
    putCrates(s, h, BOX, 0x24272d), putKegs(s, KEG);
    for (const k of [0, 1, 2]) { const g = new THREE.TorusGeometry(0.26 - k * 0.02, 0.055, 8, 22); g.deleteAttribute("uv"); s.add(at(g, 0.4, 1.08 + k * 0.09, 0.72, Math.PI / 2), 0xcaa968, S.kit); }
    s.add(h.box(0.36, 0.13, 0.22, 0, 2.27, -0.8, 0.03), 0xff7a10, [0.2, 0, 1, 0.6]); write(s, h.P.rear, "rear", "PORT", { at: [0, 0.72], h: 0.13, t: 0.03, color: 0x1b1a1f, surf: S.kit });
  },
  low: () => [{ at: [0.92, 1.16, 0.47], size: [0.08, 0.36, 1.5] }, { at: [0, 1.16, 1.19], size: [1.9, 0.36, 0.08] }, ...lowCrates(BOX), ...lowKegs(KEG), { mesh: new THREE.CylinderGeometry(0.3, 0.3, 0.3, 8).translate(0.4, 1.14, 0.72) }, { at: [0, 2.27, -0.8], size: [0.36, 0.14, 0.22] }],
});
