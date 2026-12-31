// HARBOUR LORRY: bottle green, a load under canvas between stake sides.
import * as THREE from "three";
import { hauler, stakes, lowStakes } from "../hauler.js";
import { plate } from "../../vehicles/sculpt.js";
import { S } from "../../vehicles/planes.js";
import { write } from "../marks.js";

const BED = { z0: -0.26, z1: 1.94, y: 1.02, t: 0.62, wood: 0x9a6a3c, post: 0x54371f }, TOP = [[-0.94, 1.1], [-0.94, 1.8], [-0.7, 2.12], [0.7, 2.12], [0.94, 1.8], [0.94, 1.1]];
const tarp = (b) => plate(TOP, 2.1, "z", b).translate(0, 0, 0.84);
export default hauler({
  id: "harbour", old: true, palette: { paint: 0x1f6a4b, cap: 0xe8dcc0, accent: 0xe8dcc0, rim: 0xe8dcc0 }, zones: [["cap", (x, y) => 2.07 - y]],
  kit(s, h) {
    stakes(s, h, BED), s.add(tarp(0.03), 0xc3b283, [0.95, 0, 0, 0]);
    for (const z of [0.0, 0.56, 1.12, 1.68]) for (const [a, b] of [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5]]) { const p = TOP[a], q = TOP[b], l = Math.hypot(q[0] - p[0], q[1] - p[1]); s.add(h.at(h.softBox(l + 0.02, 0.025, 0.045, 0.006), (p[0] + q[0]) / 2 * 1.01, (p[1] + q[1]) / 2 + 0.012, z, 0, 0, Math.atan2(q[1] - p[1], q[0] - p[0])), 0x5b4a2c, S.kit); }
    const f = (a, b, lift = 0) => ({ p: h.V3(a, 2.128 + lift, b), n: h.V3(0, 1, 0) });
    write(s, f, "top", "PORT", { at: [0, 0.84], h: 0.42, t: 0.09, color: 0x2a4a3a, surf: S.kit }), void THREE;
  },
  low: () => [...lowStakes(BED), { mesh: tarp(0) }],
});
