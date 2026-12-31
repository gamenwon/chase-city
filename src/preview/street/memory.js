// Graphics memory in use, counted from what the scene holds: vertex data,
// pictures (with their smaller copies) and every surface drawn into - the
// screen's own buffers (nine words a pixel with smooth edges, three
// without) and the shadow map's two halves included.
import * as THREE from "three";
export function textureBytes({ view, post, look, hero }) {
  const geo = new Set(), tex = new Map(), add = (t, name) => t?.isTexture && !tex.has(t) && tex.set(t, name);
  view.scene.traverse((o) => {
    if (o.geometry) geo.add(o.geometry);
    if (o.isInstancedMesh) geo.add({ attributes: { m: o.instanceMatrix, c: o.instanceColor } });
    for (const m of [o.material].flat()) if (m) for (const k in m) add(m[k], k === "envMap" ? "env" : "models");
  });
  for (const u of Object.values(view.gfx.uniforms)) add(u.value, "surfaces");
  if (look) for (const u of Object.values(look.uniforms)) add(u.value, "ground");
  if (hero) for (const t of Object.values(hero.pictures)) add(t, "house");
  const items = { surfaces: 0, models: 0, env: 0, ground: 0, house: 0 };
  let vertex = 0;
  for (const g of geo) for (const a of [...Object.values(g.attributes), g.index]) if (a?.array) vertex += a.array.byteLength;
  for (const [t, name] of tex) { const { width: w = 0, height: h = 0, depth = 1 } = t.image || t.source?.data || {}; items[name] += w * h * (t.isDataArrayTexture ? depth : 1) * (t.type === THREE.HalfFloatType ? 8 : 4) * (t.generateMipmaps ? 4 / 3 : 1); }
  const pictures = Object.values(items).reduce((a, b) => a + b, 0), map = view.sun.shadow.mapSize.x, c = view.renderer.domElement, smooth = view.renderer.getContextAttributes().antialias, p = post.on ? post.bytes() : { main: 0, edges: 0, bloom: 0 };
  const buffers = { screen: c.width * c.height * 4 * (smooth ? 9 : 3), shadow: map * map * 8, ...p }, targets = Object.values(buffers).reduce((a, b) => a + b, 0);
  return { memory: vertex + pictures + targets, vertex, pictures, targets, items: { ...items, ...buffers } };
}
