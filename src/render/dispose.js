// Map switching: free everything a map's scenery took on the GPU
// (geometries, materials and the textures they use: shop signs, brand
// canvases...). Safe for pieces shared between maps: three.js uploads a
// disposed geometry, material or texture again the next time it is drawn.
const TEX = ["map", "alphaMap", "aoMap", "bumpMap", "emissiveMap", "lightMap", "metalnessMap", "normalMap", "roughnessMap", "displacementMap", "envMap", "specularMap", "gradientMap"];
export function disposeTree(root) {
  const mats = new Set(), texs = new Set(), geos = new Set();
  root.traverse((o) => {
    if (o.geometry) geos.add(o.geometry);
    for (const m of [].concat(o.material || [])) mats.add(m);
    // (Instanced and batched meshes own GPU data of their own: their
    // matrix, colour and index textures.)
    if ((o.isInstancedMesh || o.isBatchedMesh) && !o.userData.disposed) {
      o.userData.disposed = true;
      o.dispose?.();
    }
  });
  for (const m of mats) {
    for (const k of TEX) if (m[k]?.isTexture) texs.add(m[k]);
    for (const u of Object.values(m.uniforms || {})) if (u?.value?.isTexture) texs.add(u.value);
  }
  geos.forEach((g) => g.dispose?.());
  mats.forEach((m) => m.dispose?.());
  texs.forEach((t) => t.dispose?.());
  return { geometries: geos.size, materials: mats.size, textures: texs.size };
}
