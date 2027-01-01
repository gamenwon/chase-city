// MID (in review): between LOW and HIGH, for the player's own car. A finer
// shell than LOW, real wheels and panes of glass, one picture for colour
// and gloss and one with the HIGH model's normals. Not used by the game.
import * as THREE from "three";
import { bytes, head, tail, attribute, mirrored, assemble } from "./unpack.js";
import { glassMaterial } from "./material.js";
import { addBelt } from "./rig.js";

const LOAD = {
  starter: () => import("./starter/mid.js"),
  super: () => import("./super/mid.js"),
  mini: () => import("./mini/mid.js"),
  monster: () => import("./monster/mid.js"),
  armored: () => import("./armored/mid.js"),
  boss: () => import("./boss/mid.js"),
};
const ready = new Map();
function decode(part, uvs = true) {
  const view = new DataView(bytes(part).buffer), g = new THREE.BufferGeometry(), [pos, nor, at] = head(part, view);
  let o = at;
  attribute(g, "position", pos, 3), attribute(g, "normal", nor, 3);
  if (uvs) {
    const uv = new Float32Array(part.v * 2);
    o += o % 2;
    for (let i = 0; i < part.v * 2; i += 2, o += 4) (uv[i] = view.getUint16(o, true) / 65535), (uv[i + 1] = 1 - view.getUint16(o + 2, true) / 65535);
    attribute(g, "uv", uv, 2);
  } else o += part.v * 5; // (HIGH's format: colour and surface, not needed)
  g.setIndex(tail(part, view, o));
  return g;
}
export function midMaterial(map, normals, env, { clearcoat = true } = {}) {
  const m = new (clearcoat ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial)({ map, envMap: env, roughness: 1, metalness: 0, ...(clearcoat && { clearcoat: 1, clearcoatRoughness: 0.06 }) });
  m.envMapIntensity = m.userData.env = 0.6;
  m.userData.wholeCar = true;
  m.onBeforeCompile = (s) => {
    s.uniforms.uNormals = { value: normals };
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying mat3 vToView;").replace("#include <begin_vertex>", "#include <begin_vertex>\n  vToView = normalMatrix;");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform sampler2D uNormals;\nvarying mat3 vToView;")
      .replace("#include <map_fragment>", "vec4 midTexel = texture2D(map, vMapUv);\n  diffuseColor.rgb *= midTexel.rgb;\n  float midGloss = clamp(midTexel.a * 2. - 1., 0., 1.);")
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = mix(.7, .16, midGloss);")
      .replace("#include <normal_fragment_maps>", "vec3 midN = texture2D(uNormals, vMapUv).xyz;\n  if (dot(midN, midN) > .12) normal = normalize(vToView * (midN * 2. - 1.));")
      .replace("#include <lights_physical_fragment>", "#include <lights_physical_fragment>" + (clearcoat ? "\n  material.clearcoat = midGloss;" : ""));
    if (clearcoat) s.fragmentShader = s.fragmentShader.replace("#include <clearcoat_normal_fragment_begin>", "#include <clearcoat_normal_fragment_begin>\n  clearcoatNormal = normalize(mix(nonPerturbedNormal, normal, .8));");
  };
  m.customProgramCacheKey = () => "vehicleMid" + clearcoat;
  return m;
}
export async function loadMid(id) {
  if (!ready.has(id)) {
    const d = (await LOAD[id]()).default, load = (u) => new THREE.TextureLoader().loadAsync(u), [map, normals] = await Promise.all([load(d.texture), load(d.normals)]);
    map.colorSpace = THREE.SRGBColorSpace, (map.anisotropy = normals.anisotropy = 4);
    const wheel = d.wheel && decode(d.wheel);
    ready.set(id, { ...d, map, normals, geometry: { body: decode(d.body), glass: decode(d.glass, false), wheel: wheel && [wheel, mirrored(wheel)], link: d.track && decode(d.track), moving: (d.moving || []).map((p) => decode(p)) } });
  }
  return ready.get(id);
}
export function buildMid(id, { env = null, material = null, glass = null } = {}) {
  const d = ready.get(id), m = material || midMaterial(d.map, d.normals, env);
  const mesh = (g) => Object.assign(new THREE.Mesh(g, m), { castShadow: true, receiveShadow: true });
  const panes = new THREE.Mesh(d.geometry.glass, glass || glassMaterial(env, 0.18));
  panes.renderOrder = 1, (panes.scale.setScalar(1.004));
  const car = assemble({ body: [mesh(d.geometry.body), panes], wheel: (i, s) => (d.track ? new THREE.Group() : mesh(d.geometry.wheel[s > 0 ? 0 : 1])), axles: d.axles, lamps: d.lamps, sizes: d.sizes, scale: d.scale });
  if (d.track) addBelt(car, car.children[0], { pieces: d.moving, mesh: (i) => mesh(d.geometry.moving[i]), track: d.track, link: d.geometry.link, material: m });
  car.userData.level = "mid";
  return car;
}
