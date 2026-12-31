// Graphics memory in use, counted from what the scene holds: vertex data,
// pictures (with their smaller copies) and the surfaces drawn into.
import * as THREE from "three";
export function textureBytes({ view, post, look }) {
  const geo = new Set(), tex = new Set(), add = (t) => t?.isTexture && tex.add(t);
  view.scene.traverse((o) => {
    if (o.geometry) geo.add(o.geometry);
    if (o.isInstancedMesh) geo.add({ attributes: { m: o.instanceMatrix, c: o.instanceColor } });
    for (const m of [o.material].flat()) if (m) for (const k in m) add(m[k]);
  });
  for (const u of Object.values(view.gfx.uniforms)) add(u.value);
  if (look?.on) for (const u of Object.values(look.uniforms)) add(u.value);
  const hero = view.scene.userData.heroPictures;
  if (hero && look?.on) hero.forEach(add);
  let vertex = 0, pictures = 0;
  for (const g of geo) for (const a of [...Object.values(g.attributes), g.index]) if (a?.array) vertex += a.array.byteLength;
  for (const t of tex) { const { width: w = 0, height: h = 0 } = t.image || t.source?.data || {}; pictures += w * h * (t.type === THREE.HalfFloatType ? 8 : 4) * (t.generateMipmaps ? 4 / 3 : 1); }
  const map = view.sun.shadow.mapSize.x, screen = view.renderer.domElement, targets = map * map * 4 + (post.on ? post.bytes() : screen.width * screen.height * 4 * 9);
  return { memory: vertex + pictures + targets, vertex, pictures, targets };
}
