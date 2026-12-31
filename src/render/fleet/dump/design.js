// SITE TIPPER: safety orange and charcoal, a ribbed bin full of gravel, two
// axles behind. Built at the city's scale; fleet/yard.js draws it bigger.
import * as THREE from "three";
import { hauler } from "../hauler.js";
import { plate } from "../../vehicles/sculpt.js";
import { S, KIT } from "../../vehicles/planes.js";
import { write } from "../marks.js";

const Z0 = -0.14, Z1 = 3.6, SIDE = [[Z0, 1.12], [Z0, 2.3], [Z1, 2.12], [Z1 - 0.16, 1.12]], bin = (b) => plate(SIDE, 2.02, "x", b);
export default hauler({
  id: "dump", end: 3.5, top: 2.5, skip: 1.075, palette: { paint: 0xf28a1c, cap: 0xf2eee4, accent: 0x232228, rim: 0x3a3a40 }, wheels: [-1.3, 1.86, 2.74].map((z) => ({ z, x: 0.84, r: 0.4, width: 0.32 })),
  zones: [["cap", (x, y) => 2.07 - y], ["accent", (x, y) => y - 0.62]],
  kit(s, h) {
    s.add(bin(0.03), "paint", S.paint);
    for (let i = 0; i < 6; i++) s.add(h.box(0.06, 0.98 - i * 0.03, 0.12, 1.03, 1.68 - i * 0.015, 0.2 + i * 0.62, 0.015), 0x232228, S.satin, h.M);
    s.add(h.box(1.84, 0.1, 3.4, 0, 2.22, 1.72, 0.03, 0.048), 0x8a8074, S.kit);
    for (let i = 0; i < 26; i++) s.add(h.box(0.16 + (i % 3) * 0.05, 0.1, 0.16 + (i % 4) * 0.04, -0.75 + ((i * 7) % 11) * 0.15, 2.3 - i * 0.004, 0.2 + i * 0.12, 0.02, 0, i), [0x9a9084, 0x756c62, 0xaaa094][i % 3], S.kit);
    s.add(h.box(1.9, 0.08, 0.7, 0, 2.38, -0.42, 0.02), "paint", S.paint);
    for (let i = 0; i < 6; i++) s.add(h.box(0.3, 0.2, 0.03, -0.8 + i * 0.32, 1.3, 3.5, 0.008), i % 2 ? 0xf2eee4 : 0xd1202c, S.kit);
    const f = (a, b, lift = 0) => ({ p: h.V3(a, 2.42 + lift, b), n: h.V3(0, 1, 0) });
    write(s, f, "top", "08", { at: [0, -0.42], h: 0.44, t: 0.1, color: 0x232228, surf: S.paint, lift: 0.004 }), void KIT;
  },
  low: () => [{ mesh: bin(0) }, { mesh: new THREE.CylinderGeometry(0.5, 1.2, 0.3, 4, 1).rotateY(Math.PI / 4).scale(1.05, 1, 1.9).translate(0, 2.3, 1.7) }, { at: [0, 2.38, -0.42], size: [1.9, 0.08, 0.7] }],
});
