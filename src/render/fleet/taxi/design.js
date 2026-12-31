// TAXI (proposal): the saloon again, in yellow, with a checked band and a lit sign.
import { saloon } from "../saloon.js";
import { KIT, BLACK, S } from "../../vehicles/planes.js";
import { write } from "../marks.js";

const SIGN = { y: 2.36, z: 0.1, w: 0.94, t: 0.27, d: 0.24 }, INK = 0x17161a;
export default saloon({
  id: "taxi", palette: { paint: 0xffb70f, cap: 0xffb70f, accent: INK, rim: 0x2a2a2e }, bounds: { x: 1.0, y: [0, 2.54], z: [-1.62, 1.6], skip: [0.965, 1.0] },
  zones: [["accent", (x, y, z) => { // two rows of checks along the flanks
    const a = Math.floor((y - 0.6) / 0.1), b = Math.floor((z + 1.35) / 0.1), inside = Math.max(0.6 - y, y - 0.8, Math.abs(z) - 1.25, 0.85 - Math.abs(x));
    if (inside > 0) return inside;
    const u = Math.min((y - 0.6) - a * 0.1, (a + 1) * 0.1 - (y - 0.6)), v = Math.min(z + 1.35 - b * 0.1, (b + 1) * 0.1 - z - 1.35), e = Math.min(u, v);
    return (a + b) % 2 ? Math.max(inside, -e) : e;
  }]],
  kit(s, h) {
    s.add(h.box(SIGN.w + 0.06, 0.05, SIGN.d + 0.08, 0, 2.225, SIGN.z, 0.016), BLACK, S.satin), s.add(h.box(SIGN.w, SIGN.t, SIGN.d, 0, SIGN.y + 0.02, SIGN.z, 0.05), 0xfff3cf, [0.3, 0, 0.6, 0.5]);
    for (const e of [-1, 1]) { const f = (a, b, lift = 0) => ({ p: h.V3(a, b, SIGN.z + e * (SIGN.d / 2 + lift)), n: h.V3(0, 0, e) }); write(s, f, e > 0 ? "rear" : "front", "TAXI", { at: [0, SIGN.y + 0.02], h: 0.15, t: 0.034, color: INK, surf: S.kit, lift: 0.004 }); }
    write(s, h.P.top, "top", "415", { at: [0, 0.58], h: 0.3, t: 0.06, color: INK, surf: S.paint });
    void KIT;
  },
  low: () => [{ at: [0, SIGN.y + 0.01, SIGN.z], size: [SIGN.w, SIGN.t + 0.06, SIGN.d] }],
});
