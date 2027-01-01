// The burnt shell of a car lying on its roof: its own model, the cabin
// crushed down to the height it lies at, the panels buckled.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

export const wholeCar = ({ body, wheel, axles }) => mergeGeometries([body, ...axles.flatMap((a) => [1, -1].map((s) => wheel[s > 0 ? 0 : 1].clone().translate(s * a.x, a.y, a.z)))]);
// Same corner, same offset: the shell stays closed.
export const jolt = (x, y, z, k) => {
  let n = (Math.imul(Math.round(x * 50), 73856093) ^ Math.imul(Math.round(y * 50), 19349663) ^ Math.imul(Math.round(z * 50), 83492791) ^ Math.imul(k, 2654435761)) | 0;
  n = Math.imul(n ^ (n >>> 13), 0x5bd1e995);
  return ((n ^ (n >>> 15)) >>> 0) / 4294967296 - 0.5;
};
// lie: how high its floor is once it lies there; keep: what below stays straight.
export function wreckShell(parts, [lie, keep]) {
  const g = wholeCar(parts).toNonIndexed(), p = g.attributes.position, wheels = parts.body.index.count;
  g.computeBoundingBox();
  const k = (lie - keep) / (g.boundingBox.max.y - keep);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), up = Math.max(0, y - keep);
    p.setXYZ(i, x + jolt(x, y, z, 1) * 0.07 + Math.sin(z * 2.1) * 0.05 * up, Math.min(lie, keep >= y ? y : keep + up * k + jolt(x, y, z, 2) * 0.05), z + jolt(x, y, z, 3) * 0.07);
  }
  // Burnt metal, panel by panel; the tyres stay black.
  const ash = new Float32Array(p.count);
  for (let i = 0; i < p.count; i += 3) ash.fill(i >= wheels ? 0 : 0.75 + jolt(Math.round(p.getX(i) * 1.2), Math.round(p.getY(i) * 1.2), Math.round(p.getZ(i) * 1.2), 5) * 0.9, i, i + 3);
  g.computeVertexNormals();
  return g.setAttribute("aAsh", new THREE.BufferAttribute(ash, 1));
}
