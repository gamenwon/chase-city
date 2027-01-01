// ICE VAN: hot pink with cream running down it, a hatch under a striped
// awning, the great cone on its roof.
import * as THREE from "three";
import { boxy } from "../boxy.js";
import { S } from "../../vehicles/planes.js";
import { write } from "../marks.js";
import { lathe, at } from "../../vehicles/sculpt.js";

const drip = (z) => 1.98 - 0.16 * Math.max(0, Math.sin(z * 5.2)) - 0.12 * Math.max(0, Math.sin(z * 8.7 + 1)), Z = 1.1, CREAM = 0xfff1d2, MINT = 0x23b58a;
export default boxy({
  id: "icevan", end: 2.98, palette: { paint: 0xe8357c, cap: CREAM, accent: MINT, rim: CREAM },
  zones: [["cap", (x, y, z) => drip(z + x) - y], ["accent", (x, y) => y - 0.56]],
  kit(s, h) {
    s.add(h.box(0.03, 0.72, 1.7, 0.945, 1.62, Z, 0.01), 0x17161a, S.kit), s.add(h.box(0.26, 0.05, 1.8, 1.05, 1.24, Z, 0.012), CREAM, S.kit);
    for (let i = 0; i < 6; i++) s.add(at(h.softBox(0.5, 0.03, 0.3, 0.008), 1.1, 2.06, Z - 0.75 + i * 0.3, 0, 0, -0.42), i % 2 ? CREAM : MINT, S.kit);
    write(s, h.P.left, "left", "ICE", { at: [Z, 1.42], h: 0.62, t: 0.15, color: CREAM, surf: S.paint });
    write(s, h.P.top, "top", "ICE", { at: [0, 2.2], h: 0.5, t: 0.12, color: 0xe8357c, surf: S.paint });
    s.add(at(lathe([[0.001, 0], [0.08, 0.02], [0.4, 0.86], [0.42, 0.98], [0.3, 1.0], [0.001, 1.0]], 20).rotateZ(Math.PI / 2), 0, 2.4, 0.5), 0xe0a04a, S.kit);
    for (const [y, r, c] of [[3.5, 0.42, CREAM], [3.86, 0.33, 0xe8357c], [4.18, 0.12, 0xd1202c]]) { const g = new THREE.SphereGeometry(r, 18, 12); g.deleteAttribute("uv"); s.add(at(g, 0, y, 0.5), c, S.paint); }
  },
  bounds: { x: 1.36, y: [0, 2.5], z: [-1.66, 3.12], skip: [1.34, 1.1], apart: [{ x: 0.5, y: [2.44, 4.4], z: [0, 1] }], swatches: { wafer: [214, 146, 62, 0], cream: [250, 232, 200, 60], pink: [222, 44, 112, 90] } },
  low: () => [
    { mesh: new THREE.BoxGeometry(0.5, 0.04, 1.8).rotateZ(-0.42).translate(1.1, 2.06, Z) }, { at: [1.05, 1.24, Z], size: [0.26, 0.05, 1.8] },
    { mesh: new THREE.ConeGeometry(0.42, 1.0, 8, 1).rotateX(Math.PI).translate(0, 2.9, 0.5), color: "wafer" }, { mesh: new THREE.IcosahedronGeometry(0.44, 1).translate(0, 3.5, 0.5), color: "cream" }, { mesh: new THREE.IcosahedronGeometry(0.34, 1).translate(0, 3.86, 0.5), color: "pink" },
  ],
});
