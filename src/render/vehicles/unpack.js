// Reads the packed meshes written by scripts/vehicle-assets.mjs.
import * as THREE from "three";
export const bytes = (part) => Uint8Array.from(atob(part.data), (c) => c.charCodeAt(0));
export function attribute(geometry, name, array, size) {
  geometry.setAttribute(name, new THREE.BufferAttribute(array, size));
}
// Positions (int16) and normals (int8), the first of both formats.
export function head(part, view) {
  const n = part.v, k = part.scale / 32767, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3);
  let o = 0;
  for (let i = 0; i < n * 3; i++, o += 2) pos[i] = view.getInt16(o, true) * k;
  for (let i = 0; i < n * 3; i++) nor[i] = view.getInt8(o++) / 127;
  return [pos, nor, o];
}
export function tail(part, view, o) {
  const idx = new Uint16Array(part.i);
  o += o % 2;
  for (let i = 0; i < part.i; i++, o += 2) idx[i] = view.getUint16(o, true);
  return new THREE.BufferAttribute(idx, 1);
}
export function mirrored(geo) {
  const g = geo.clone();
  for (const k of ["position", "normal"]) for (let i = 0, a = g.attributes[k]; i < a.count; i++) a.setX(i, -a.getX(i));
  const ix = g.index.array;
  for (let i = 0; i < ix.length; i += 3) [ix[i], ix[i + 1]] = [ix[i + 1], ix[i]];
  return g;
}
// The shape the renderer expects of a player model: outer group > inner
// group (userData.lamps) > meshes; the wheels are groups that spin and
// steer (userData.wheels).
// sizes: [width, radius] of each axle's wheels, if they are not all alike.
// scale: the size in the game, if it is not the one it was modelled at.
export function assemble({ body, wheel, axles, lamps, sizes, scale = 1 }) {
  const outer = new THREE.Group(), inner = new THREE.Group(), wheels = [];
  outer.add(inner);
  inner.add(...body);
  axles.forEach((w, i) => {
    for (const s of [1, -1]) {
      const q = new THREE.Group();
      q.position.set(s * w.x, w.y, w.z);
      q.rotation.order = "YXZ";
      const m = wheel(i, s);
      if (sizes) m.scale.set(sizes[i][0], sizes[i][1], sizes[i][1]);
      q.add(m);
      inner.add(q);
      wheels.push(q);
    }
  });
  outer.userData.wheels = inner.userData.wheels = wheels;
  const sized = ([k, p]) => [k, p.map((v) => v * scale)];
  inner.userData.lamps = scale === 1 ? lamps : Object.fromEntries(Object.entries(lamps).map(sized));
  outer.scale.setScalar(scale);
  return outer;
}
