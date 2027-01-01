// Machines without a car's body, in the fleet's colours: the excavator, the
// forklift, and the police helicopter's livery. Flat colours, no texture:
// they go into the batch that already draws the loose things round them.
import * as THREE from "three";
import { B, G, cyl } from "../../preview/locations/parts.js";

const ORANGE = 0xf28a1c, INK = 0x232228, STEEL = 0x8b9098, CREAM = 0xf2eee4, GLASS = 0x1c2a36, RED = 0xd1202c;
const chevrons = (g, w, y, z, n = 5) => { for (let i = 0; i < n; i++) B(g, w / n - 0.02, 0.16, 0.05, i % 2 ? CREAM : RED, -w / 2 + (w / n) * (i + 0.5), y, z); };
export function excavator(g) {
  for (const s of [-1, 1]) {
    // A track: a long shoe with sloped ends, links across it, the frame inside.
    B(g, 0.62, 0.5, 3.1, INK, s, 0.13, 0), B(g, 0.62, 0.72, 2.5, INK, s, 0.02, 0);
    for (let i = 0; i < 10; i++) B(g, 0.68, 0.06, 0.18, 0x3d3c42, s, 0.72, -1.17 + i * 0.26);
    for (const z of [-1.52, 1.52]) for (const y of [0.18, 0.42]) B(g, 0.68, 0.1, 0.1, 0x3d3c42, s, y, z);
    B(g, 0.06, 0.26, 2.1, ORANGE, s * 1.31, 0.27, 0); for (const z of [-1.15, 1.15]) cyl(g, 0.24, 0.24, 0.06, STEEL, s * 1.32, 0.37, z, 10).rotation.z = Math.PI / 2;
  }
  B(g, 1.6, 0.34, 1.5, INK, 0, 0.46, 0), cyl(g, 0.78, 0.86, 0.26, 0x3d3c42, 0, 0.8, 0, 12);
  const h = G(g, 0, 1.06, 0.2, 0);
  B(h, 2.4, 0.24, 2.7, INK, 0, 0, 0.05), B(h, 1.1, 0.86, 1.7, ORANGE, 0.62, 0.24, 0.3), B(h, 2.36, 0.8, 0.75, ORANGE, 0, 0.24, 1.0), B(h, 2.44, 0.62, 0.3, INK, 0, 0.2, 1.46);
  chevrons(h, 2.2, 0.42, 1.63, 7), B(h, 0.9, 0.05, 1.3, INK, 0.62, 1.1, 0.4), cyl(h, 0.07, 0.07, 0.5, STEEL, 0.95, 1.1, 0.9, 8);
  for (const y of [0.4, 0.56, 0.72]) B(h, 0.03, 0.06, 0.9, INK, 1.18, y, 0.35);
  // The cab: tall windows, a cream roof with a lamp.
  const c = G(h, -0.62, 0.24, -0.5);
  B(c, 1.04, 0.42, 1.5, ORANGE, 0, 0, 0), B(c, 0.96, 1.02, 1.36, GLASS, 0, 0.42, 0), B(c, 1.08, 0.12, 1.5, CREAM, 0, 1.42, 0), B(c, 0.28, 0.12, 0.2, 0xffa51f, 0, 1.54, 0.3);
  for (const x of [-0.49, 0.49]) for (const z of [-0.69, 0.1, 0.69]) B(c, 0.07, 1.02, 0.07, INK, x, 0.42, z);
  // Boom, stick, bucket; the rams that move them.
  const b = G(h, 0.42, 0.5, -0.9); b.rotation.x = 0.92;
  B(b, 0.44, 0.52, 1.7, ORANGE, 0, 0, -0.8); const b2 = G(b, 0, 0.02, -1.55); b2.rotation.x = -0.42;
  B(b2, 0.4, 0.46, 1.9, ORANGE, 0, 0, -0.85), B(b2, 0.46, 0.3, 0.3, INK, 0, 0.08, -1.75), B(b, 0.14, 0.14, 1.5, STEEL, 0.32, 0.36, -1.1);
  const s = G(b2, 0, 0.2, -1.75); s.rotation.x = -1.6;
  B(s, 0.32, 0.38, 2.2, ORANGE, 0, 0, -1.0), B(s, 0.36, 0.1, 0.5, CREAM, 0, 0.36, -0.7), B(s, 0.12, 0.12, 1.1, STEEL, 0, 0.46, -0.9);
  const k = G(s, 0, 0, -2.1); k.rotation.x = 0.7;
  B(k, 1.0, 0.6, 0.12, INK, 0, -0.5, 0.2), B(k, 1.0, 0.12, 0.8, INK, 0, -0.5, -0.2); for (const x of [-0.47, 0.47]) B(k, 0.08, 0.56, 0.75, INK, x, -0.46, -0.15);
  for (let i = 0; i < 4; i++) B(k, 0.12, 0.09, 0.26, STEEL, -0.39 + i * 0.26, -0.5, -0.68);
}
export function forklift(g) {
  B(g, 1.12, 0.42, 1.7, INK, 0, 0.16, 0.05), B(g, 1.16, 0.44, 0.95, ORANGE, 0, 0.5, 0.5), B(g, 1.18, 0.56, 0.3, INK, 0, 0.42, 0.98), chevrons(g, 1.1, 0.55, 1.14);
  B(g, 0.5, 0.12, 0.45, 0x3a1f18, 0, 0.94, 0.35), B(g, 0.5, 0.5, 0.1, 0x3a1f18, 0, 1.0, 0.6), B(g, 0.9, 0.55, 0.12, ORANGE, 0, 0.5, -0.62);
  for (const x of [-0.5, 0.5]) { const p = B(g, 0.07, 1.2, 0.07, INK, x, 0.92, -0.5); p.rotation.x = 0.12; B(g, 0.07, 1.16, 0.07, INK, x, 0.94, 0.72); }
  for (let i = 0; i < 4; i++) B(g, 1.08, 0.06, 0.16, INK, 0, 2.08, -0.3 + i * 0.32); for (const x of [-0.52, 0.52]) B(g, 0.08, 0.08, 1.3, CREAM, x, 2.1, 0.16);
  B(g, 0.2, 0.12, 0.2, 0xffa51f, 0, 2.18, 0.6);
  for (const x of [-0.36, 0.36]) B(g, 0.1, 2.15, 0.12, STEEL, x, 0.1, -0.95), B(g, 0.14, 0.07, 1.0, STEEL, x * 0.8, 0.12, -1.55), B(g, 0.14, 0.5, 0.07, STEEL, x * 0.8, 0.12, -1.06);
  B(g, 0.86, 0.1, 0.1, INK, 0, 0.55, -1.03), B(g, 0.86, 0.1, 0.1, INK, 0, 2.15, -0.95);
  for (const [x, z, r] of [[-0.56, -0.5, 0.32], [0.56, -0.5, 0.32], [-0.54, 0.72, 0.27], [0.54, 0.72, 0.27]]) { cyl(g, r, r, 0.24, 0x1c1b1f, x, r, z, 10).rotation.z = Math.PI / 2; cyl(g, r * 0.5, r * 0.5, 0.27, CREAM, x, r, z, 8).rotation.z = Math.PI / 2; }
}
// The helicopter keeps its shape: black below, white above, cobalt at the
// tail, and the police cars' two slashes behind its doors.
export function policeHeli(body) {
  const g = body.clone(), p = g.attributes.position, c = (g.attributes.color = body.attributes.color.clone()), q = new THREE.Color(), hsl = {};
  for (let i = 0; i < p.count; i += 3) {
    const y = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3, z = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3;
    q.fromBufferAttribute(c, i).getHSL(hsl);
    const blue = hsl.s > 0.4 && hsl.h > 0.55 && hsl.h < 0.7 && q.b < 0.75 && q.r < 0.1, white = Math.min(q.r, q.g, q.b) > 0.55;
    if (!blue && !white) continue;
    q.setHex(blue ? (z > 1.99 ? 0x1f5bff : 0x15161a) : y > 1.75 || z > 5.4 ? 0xf2efe6 : 0x15161a);
    for (let k = 0; k < 3; k++) c.setXYZ(i + k, q.r, q.g, q.b);
  }
  return g;
}
