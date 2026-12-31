// What stands outside the map's edge, where no car can go. Three versions,
// looks only; the edge itself, its fence and the rules are untouched.
//   now   the game's: 373 houses, 345 trees, a street grid and parks
//   none  open ground and the roads out of the four gates
//   low   the same ground with a tree line and plain blocks behind it
// Ours are one mesh each, one draw call, no pictures.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

const TINTS = [0xc98f6c, 0xd9b48a, 0xb8a7a0, 0xe0c9a4, 0xa88a86, 0xc7a27c];
const GRASS = new THREE.Color(0x6f9a50), FAR = new THREE.Color(0xc2b49a), ROAD = new THREE.Color(0x4a4852);
const dice = (s) => () => ((s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0) / 4294967296);
// colour: (index of the corner, height 0..1, facing up) -> Color
function part(g, x, y, z, colour, skip = -1) {
  g = g.index ? g.toNonIndexed() : g;
  const p = g.attributes.position, n = g.attributes.normal, pos = [], nor = [], col = [];
  g.computeBoundingBox();
  const { min, max } = g.boundingBox;
  for (let i = 0; i < p.count; i++) {
    if (Math.floor(i / 6) === skip) continue; // (a block's underside)
    const c = colour((p.getY(i) - min.y) / (max.y - min.y || 1), n.getY(i) > 0.9, p.getX(i) + x, p.getZ(i) + z);
    pos.push(p.getX(i) + x, p.getY(i) + y, p.getZ(i) + z), nor.push(n.getX(i), n.getY(i), n.getZ(i)), col.push(c.r, c.g, c.b);
  }
  g.dispose();
  const q = new THREE.BufferGeometry();
  for (const [k, a] of [["position", pos], ["normal", nor], ["color", col]]) q.setAttribute(k, new THREE.Float32BufferAttribute(a, 3));
  return q;
}
export function surroundings(layout, city) {
  const H = layout.raster?.half ?? 108, IN = H + 5, OUT = H + 260, parts = [], R = dice(31), c = new THREE.Color();
  const ground = (_, up, x, z) => c.copy(GRASS).lerp(FAR, THREE.MathUtils.smoothstep(Math.max(Math.abs(x), Math.abs(z)), H + 8, H + 130));
  const flat = (w, d, x, z, y, colour, nx = 1, nz = 1) => parts.push(part(new THREE.PlaneGeometry(w, d, nx, nz).rotateX(-Math.PI / 2), x, y, z, colour));
  for (const s of [-1, 1]) flat(2 * OUT, OUT - IN, 0, (s * (IN + OUT)) / 2, -0.2, ground, 8, 6), flat(OUT - IN, 2 * IN, (s * (IN + OUT)) / 2, 0, -0.2, ground, 6, 4);
  const gates = (layout.exits || []).map((e) => ({ dx: e.dx, dz: e.dz, c: e.dx ? e.anchor.z : e.anchor.x }));
  for (const g of gates) flat(g.dx ? 200 : 11, g.dx ? 11 : 200, g.dx ? g.dx * (IN + 98) : g.c, g.dx ? g.c : g.dz * (IN + 98), -0.14, (_, up, x, z) => c.copy(ROAD).lerp(FAR, THREE.MathUtils.smoothstep(Math.max(Math.abs(x), Math.abs(z)), H + 30, H + 180)), g.dx ? 5 : 1, g.dx ? 1 : 5);
  if (city) for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const open = (a, r) => gates.every((g) => g.dx !== dx || g.dz !== dz || Math.abs(a - g.c) > r + 8), at = (a, far) => (dx ? [dx * far, a] : [a, dz * far]);
    // A loose tree line just outside the fence.
    for (let a = -H - 12; a < H + 12; a += 3 + R() * 7) {
      if (!open(a, 1)) continue;
      const [x, z] = at(a, H + 8 + R() * 13), k = 1.2 + R() * 0.8, dark = R() * 0.25;
      parts.push(part(new THREE.IcosahedronGeometry(k, 0).scale(1, 1.25, 1), x, k * 1.1, z, (h) => c.setHex(0x63b34a).multiplyScalar(0.72 + h * 0.45 - dark)));
    }
    // Two rows of blocks, a plain ground floor and a top set back.
    for (const [out, step, lo, hi] of [[32, 24, 6, 11], [72, 33, 13, 27]]) for (let a = -H - out; a < H + out; a += step * (0.85 + R() * 0.35)) {
      const w = step * (0.5 + R() * 0.24), d = 13 + R() * 6, h = lo + R() * (hi - lo), [x, z] = at(a, H + out + R() * 8), tint = TINTS[(R() * TINTS.length) | 0], [bw, bd] = dx ? [d, w] : [w, d], haze = out > 60 ? 0.42 : 0.16;
      if (!open(a, w / 2)) continue;
      const wall = (t, up) => c.setHex(tint).multiplyScalar(up ? 1.08 : 0.7 + t * 0.2).lerp(FAR, haze);
      parts.push(part(new THREE.BoxGeometry(bw + 0.8, 3, bd + 0.8), x, 1.3, z, (t, up) => c.setHex(0x6b5f6a).multiplyScalar(up ? 1.2 : 0.8).lerp(FAR, haze), 3));
      parts.push(part(new THREE.BoxGeometry(bw, h, bd), x, 2.6 + h / 2, z, wall, 3));
      if (R() < 0.55) parts.push(part(new THREE.BoxGeometry(bw * 0.5, 2 + h * 0.2, bd * 0.55), x + (R() - 0.5) * bw * 0.35, 3.4 + h + h * 0.1, z + (R() - 0.5) * bd * 0.3, wall, 3));
    }
  }
  const g = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());
  return g;
}
export class Outer {
  constructor(view, layout) { Object.assign(this, { view, layout, made: {} }); }
  set(mode) {
    const { view } = this, group = view.backdrop.group;
    if (!group) return;
    group.visible = mode === "now";
    if (mode !== "now" && !this.made[mode]) {
      const m = (this.made[mode] = new THREE.Mesh(surroundings(this.layout, mode === "low"), (this.material ||= new THREE.MeshLambertMaterial({ vertexColors: true }))));
      (m.matrixAutoUpdate = false), view.scene.add(m);
    }
    for (const [k, m] of Object.entries(this.made)) m.visible = k === mode;
  }
}
