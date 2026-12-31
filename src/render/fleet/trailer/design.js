// THE TARGET'S TRAILER: a ribbed container on a bare chassis, painted from
// end to end. The word on it tells the player what to hit.
import { coach } from "../coach.js";
import { KIT, CHROME, BLACK, S } from "../../vehicles/planes.js";
import { write } from "../marks.js";

const RIBS = (z) => 0.022 * Math.max(-1, Math.min(1, Math.sin((z * Math.PI * 2) / 0.36) * 3)), CREAM = 0xf5e3b4;
const slash = (x, y, z) => Math.max(Math.abs(((((z * Math.sign(x || 1) + y * 0.6) / 0.62) % 1) + 1) % 1 - 0.5) * 0.62 - 0.14, 1.2 - Math.abs(z) - 1e-9, Math.abs(z) - 3.02, 1.2 - y);
export default coach({
  id: "trailer", closed: true, palette: { paint: 0x0f7f76, cap: CREAM, accent: 0xd1202c, rim: 0xb9bcc2 }, gloss: [0.6, 0, 0.3, 0],
  body: { bottom: 0.92, k: 0.02, prof: [[-2.9, 0.92], [-2.95, 1.2], [2.95, 1.2], [2.95, 0.92]], sect: [[0.6, 0.92], [0.62, 1.22]] },
  cabin: { bottom: 1.2, k: 0.02, prof: [[-3.1, 1.2], [-3.1, 3.04], [3.1, 3.05], [3.1, 1.2]], sect: [[1.045, 1.2], [1.045, 3.05]] },
  side: [1.045, 1.2, 1.045, 3.05], screen: [-3.1, 1.2, -3.1, 3.04], rear: [3.1, 3.05, 3.1, 1.2], windows: { side: [], screen: [], rear: [] }, cell: 0.024,
  wheels: [1.15, 2.25].map((z) => ({ z, x: 0.86, r: 0.48, width: 0.36 })), lamps: { head: [0.8, 1.1, -3.12], tail: [0.8, 0.86, 3.14] }, plate: [0, 0.56, 3.13], span: { x1: 1.12, z0: -3.16, z1: 3.16 },
  bounds: { x: 1.12, y: [0, 3.1], z: [-3.2, 3.2], skip: [9, 9], wheel: 1.0 }, budget: { panels: [6000, 0.002], parts: [16000, 0.002] },
  zones: [["accent", (x, y, z) => Math.max(slash(x, y, z), 0.9 - Math.abs(x), 1.6 - Math.abs(z))]],
  kit(s, h) {
    // Ribs, all round; frames, corner castings.
    for (let i = 0; i < 17; i++) { const z = -2.88 + i * 0.36, mid = Math.abs(z) < 1.7; if (mid) for (const [y, t] of [[1.48, 0.36], [2.78, 0.36]]) s.add(h.box(0.04, t, 0.13, 1.055, y, z, 0.012), "paint", S.kit, h.M); }
    for (let i = 0; i < 6; i++) s.add(h.box(0.13, 1.64, 0.04, -0.9 + i * 0.36, 2.12, -3.11, 0.012), "paint", S.kit);
    for (let i = 0; i < 15; i++) s.add(h.box(1.96, 0.03, 0.12, 0, 3.055, -2.8 + i * 0.4, 0.01), "paint", S.kit);
    for (const y of [1.24, 3.0]) s.add(h.box(0.05, 0.1, 6.2, 1.06, y, 0, 0.012), 0x0b4b45, S.satin, h.M), s.add(h.box(2.1, 0.1, 0.05, 0, y, -3.11, 0.012), 0x0b4b45, S.satin);
    for (const z of [-3.05, 3.05]) for (const y of [1.25, 2.99]) s.add(h.box(0.18, 0.16, 0.18, 1.0, y, z, 0.02), KIT, S.steel, h.M);
    // The cream band and its word; the same on the roof.
    for (const e of [1, -1]) {
      s.add(h.box(0.03, 0.86, 3.5, e * 1.06, 2.13, 0, 0.01), "cap", S.paint);
      const f = (a, b, lift = 0) => ({ p: h.V3(e * (1.077 + lift), b, e > 0 ? a : -a), n: h.V3(e, 0, 0) });
      write(s, f, e > 0 ? "right" : "left", "TARGET", { at: [0, 2.13], h: 0.56, t: 0.13, color: 0xd1202c, surf: S.paint, lift: 0.004 });
    }
    s.add(h.box(1.3, 0.02, 4.0, 0, 3.075, 0, 0.006), "cap", S.paint);
    const top = (a, b, lift = 0) => ({ p: h.V3(b, 3.087 + lift, -a), n: h.V3(0, 1, 0) }); // (along the roof)
    write(s, top, "front", "TARGET", { at: [0, 0], h: 0.72, t: 0.16, color: 0xd1202c, surf: S.paint, lift: 0.004 });
    // Doors behind, underride bar in red and white, lamps, legs, a tool box.
    s.add(h.box(0.03, 1.7, 0.03, 0, 2.12, 3.105, 0.006), BLACK, S.kit); for (const x of [0.32, 0.76]) s.add(h.box(0.045, 1.66, 0.045, x, 2.12, 3.12, 0.012), CHROME, S.chrome, h.M), s.add(h.box(0.16, 0.05, 0.05, x - 0.05, 1.84, 3.14, 0.01), CHROME, S.chrome, h.M);
    for (let i = 0; i < 8; i++) s.add(h.box(0.245, 0.16, 0.08, -0.86 + i * 0.245, 0.62, 3.05, 0.008), i % 2 ? 0xf4f4f0 : 0xd1202c, S.kit);
    for (const x of [0.6]) s.add(h.box(0.08, 0.4, 0.08, x, 0.82, 3.02, 0.012), KIT, S.satin, h.M), s.add(h.box(0.12, 0.66, 0.12, x, 0.62, -1.5, 0.014), KIT, S.steel, h.M), s.add(h.box(0.26, 0.06, 0.26, x, 0.28, -1.5, 0.012), KIT, S.satin, h.M);
    s.add(h.box(0.3, 0.12, 0.04, 0.82, 1.04, 3.08, 0.012), 0xe5101c, S.tail, h.M); s.add(h.box(0.4, 0.34, 0.9, 0.75, 0.82, -0.3, 0.03), 0x3a3940, S.satin, h.M);
    s.add(h.box(0.4, 0.44, 0.03, 0.86, 0.4, 2.86, 0.01), 0x1b1b1e, S.rubber, h.M), void RIBS;
  },
  low: () => [{ at: [0, 0.62, 3.05], size: [1.98, 0.16, 0.08] }, { at: [0.6, 0.62, -1.5], size: [0.14, 0.66, 0.14], color: "dark" }, { at: [0.75, 0.82, -0.3], size: [0.4, 0.34, 0.9], color: "dark" }, { at: [0.86, 0.4, 2.86], size: [0.4, 0.44, 0.03], color: "dark" }],
});
