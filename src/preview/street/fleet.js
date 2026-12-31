// Police cars for the test look: the game's own model, its forty small
// meshes merged into a handful (same shape, same colours), lights that
// really shine, and a single mesh when far away.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

let made = null;
export const FAR = 34; // pixels long on screen: below this, the one-piece car
function material(env) {
  const m = new THREE.MeshPhysicalMaterial({ vertexColors: true, flatShading: true, envMap: env, clearcoat: 1, clearcoatRoughness: 0.08 });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec3 aS;\nvarying vec3 vS;").replace("#include <begin_vertex>", "#include <begin_vertex>\n  vS = aS;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vS;").replace("#include <roughnessmap_fragment>", "float roughnessFactor = vS.x;").replace("#include <metalnessmap_fragment>", "float metalnessFactor = vS.y;").replace("#include <lights_physical_fragment>", "#include <lights_physical_fragment>\n  material.clearcoat = vS.z;");
  };
  m.customProgramCacheKey = () => "streetFleet";
  return m;
}
function flatten(root, meshes) {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert();
  return mergeGeometries(meshes.map((o) => {
    const g = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld)), n = g.attributes.position.count, m = o.material, s = new Float32Array(n * 3), lamp = m.emissive?.getHex();
    for (const k of Object.keys(g.attributes)) if (!["position", "normal", "color"].includes(k)) g.deleteAttribute(k);
    if (!g.attributes.color) g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3));
    if (!m.vertexColors || lamp) { const c = lamp ? m.emissive : m.color; for (let i = 0; i < n; i++) g.attributes.color.setXYZ(i, c.r, c.g, c.b); }
    for (let i = 0; i < n; i++) s.set([lamp ? 0.3 : m.roughness ?? 0.6, m.metalness ?? 0, m.clearcoat ?? 0], i * 3);
    return g.setAttribute("aS", new THREE.BufferAttribute(s, 3));
  }));
}
export function slimPolice(view, env) {
  const car = view.gfx.police(), inner = car.children[0], wheels = car.userData.wheels, keep = new Set([car.userData.red, car.userData.blue]), M = view.gfx.vehicleMats;
  const own = (o) => { for (let q = o; q; q = q.parent) if (keep.has(q)) return false; return true; }, body = [], glass = [];
  inner.traverse((o) => { if (!o.isMesh || !own(o)) return; for (const w of wheels) for (let q = o; q; q = q.parent) if (q === w) return; if (!o.material.map) (o.material === M.glass || o.material === M.lens ? glass : body).push(o); });
  if (!made) {
    const rolling = wheels.map((w) => { const l = []; w.traverse((o) => o.isMesh && l.push(o)); return l; });
    made = { material: material(env), body: flatten(inner, body), glass: flatten(inner, glass), wheels: wheels.map((w, i) => flatten(w, rolling[i])), far: flatten(inner, [...body, ...glass, ...rolling.flat()]) };
  }
  for (const o of [...body, ...glass]) o.parent.remove(o);
  const mesh = (g, m, shadow = true) => Object.assign(new THREE.Mesh(g, m), { castShadow: shadow, receiveShadow: true });
  const near = [mesh(made.body, made.material), mesh(made.glass, M.glass, false)], far = mesh(made.far, made.material);
  inner.add(...near, far), (far.visible = false);
  wheels.forEach((w, i) => (w.clear(), w.add(mesh(made.wheels[i], made.material, false))));
  for (const k of ["red", "blue"]) car.userData[k]?.traverse((o) => { if (o.isMesh && o.material.emissive) (o.material = o.material.clone()), (o.material.emissiveIntensity = o.material.userData.dayEmissive = 5), (o.castShadow = false); });
  car.userData.lod = (isFar) => { (far.visible = isFar); for (const o of [...near, ...wheels]) o.visible = !isFar; };
  return car;
}
export const fleetMaterial = () => made?.material;
