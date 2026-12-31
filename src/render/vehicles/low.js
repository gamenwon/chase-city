// LOW: a vehicle as the game draws it on the road. One mesh for the body,
// one per wheel, one material, one texture. The only part of this folder
// the game itself loads (the display models are high.js).
import * as THREE from "three";
import { bytes, head, tail, attribute, mirrored, assemble } from "./unpack.js";
import { addBelt } from "./rig.js";
import { addBeacons } from "../fleet/beacons.js";

const LOAD = {
  starter: () => import("./starter/low.js"),
  super: () => import("./super/low.js"),
  mini: () => import("./mini/low.js"),
  monster: () => import("./monster/low.js"),
  armored: () => import("./armored/low.js"),
  boss: () => import("./boss/low.js"),
};
export const LOW_VEHICLES = Object.freeze(Object.keys(LOAD));
// The city's own cars (../fleet/fleet.js) add theirs: not for driving.
export const addLow = (more) => Object.assign(LOAD, more);
const models = new Map();

function decode(part) {
  const view = new DataView(bytes(part).buffer), g = new THREE.BufferGeometry(), [pos, nor, at] = head(part, view), uv = new Float32Array(part.v * 2);
  let o = at + (at % 2);
  for (let i = 0; i < part.v * 2; i += 2, o += 4) (uv[i] = view.getUint16(o, true) / 65535), (uv[i + 1] = 1 - view.getUint16(o + 2, true) / 65535);
  attribute(g, "position", pos, 3), attribute(g, "normal", nor, 3), attribute(g, "uv", uv, 2);
  g.setIndex(tail(part, view, o));
  return g;
}
// The texture's alpha is gloss (0.5 matt .. 1 glass), never see-through.
export function lowMaterial(map, env = null) {
  const m = new THREE.MeshStandardMaterial({ map, envMap: env, roughness: 1, metalness: 0 });
  m.envMapIntensity = m.userData.env = 0.42;
  m.userData.wholeCar = true; // (its map is the car itself, not a decal: scene.js addXray)
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader
      .replace("#include <map_fragment>", "vec4 lowTexel = texture2D(map, vMapUv);\n  diffuseColor.rgb *= lowTexel.rgb;\n  float lowGloss = clamp(lowTexel.a * 2. - 1., 0., 1.);")
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = mix(.62, .12, lowGloss);");
  };
  m.customProgramCacheKey = () => "vehicleLow1";
  // (A copy keeps its shader: the decoy car fades one.)
  m.clone = () => Object.assign(lowMaterial(map, m.envMap), { envMapIntensity: m.envMapIntensity });
  return m;
}
export async function loadLow(id) {
  if (!LOAD[id]) return null;
  if (!models.has(id)) models.set(id, LOAD[id]().then(async ({ default: d }) => {
    const map = await new THREE.TextureLoader().loadAsync(d.texture);
    map.colorSpace = THREE.SRGBColorSpace, map.anisotropy = 4;
    const wheel = d.wheel && decode(d.wheel);
    return { ...d, map, geometry: { body: decode(d.body), wheel: wheel && [wheel, mirrored(wheel)], link: d.track && decode(d.track), moving: (d.moving || []).map(decode) } };
  }));
  try {
    const m = await models.get(id);
    return (m.ready = true), (ready.set(id, m), m);
  } catch (error) {
    models.delete(id); // (asked for again: tried again)
    throw error;
  }
}
const ready = new Map();
export const lowReady = (id) => ready.has(id);
export const lowParts = (id) => { const d = ready.get(id); return { map: d.map, axles: d.axles, ...d.geometry }; };
// loadLow(id) first. material: one shared by several cars.
export function buildLow(id, { env = null, night = false, material: shared = null } = {}) {
  const d = ready.get(id), material = shared || lowMaterial(d.map, env);
  if (night) material.envMapIntensity *= 0.35;
  const mesh = (g) => {
    const m = new THREE.Mesh(g, material);
    m.castShadow = m.receiveShadow = true;
    return m;
  };
  const car = assemble({ body: [mesh(d.geometry.body)], wheel: (i, s) => (d.track ? new THREE.Group() : mesh(d.geometry.wheel[s > 0 ? 0 : 1])), axles: d.axles, lamps: d.lamps, sizes: d.sizes, scale: d.scale });
  if (d.track) addBelt(car, car.children[0], { pieces: d.moving, mesh: (i) => mesh(d.geometry.moving[i]), track: d.track, link: d.geometry.link, material });
  addBeacons(car, d.beacons);
  car.userData.level = "low";
  return car;
}
