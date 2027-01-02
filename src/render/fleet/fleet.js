// Every car of the city that nobody drives, in the new look: police,
// traffic, the missions' lorries, what stands on parking lots and building
// sites, wrecks. What scene.js, city.js, target.js, carriers.js, wrecks.js
// and the locations draw instead of the old ones when a fleet is set
// (CityRenderer.setFleet). Look only: the rules never read it.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { PARKED, yardParts } from "./yard.js";
import { wreckShell } from "./wreck.js";
import { excavator, forklift, policeHeli } from "./site.js";
import { addLow, loadLow, buildLow, lowParts, lowMaterial } from "../vehicles/low.js";

// (kind of police car or traffic in the game -> model)
export const POLICE = Object.freeze({ patrol: "patrol", suv: "pursuit", armored: "riot" });
export const TRAFFIC = Object.freeze({ city: "sedan", compact: "compact", taxi: "taxi", van: "van", bus: "bus", cargo: "cargo", harbourTruck: "harbour", fishTruck: "fish", flatbed: "flatbed", barrelTruck: "barrels", harbourUtility: "utility" });
// The missions' own: the coin carrier, the target lorry and its trailer.
export const MISSION = Object.freeze({ carrier: "carrier", target: "semi", trailer: "trailer" });
addLow({
  patrol: () => import("./patrol/low.js"), pursuit: () => import("./pursuit/low.js"), riot: () => import("./riot/low.js"),
  sedan: () => import("./sedan/low.js"), compact: () => import("./compact/low.js"), taxi: () => import("./taxi/low.js"), van: () => import("./van/low.js"), bus: () => import("./bus/low.js"), cargo: () => import("./cargo/low.js"),
  harbour: () => import("./harbour/low.js"), fish: () => import("./fish/low.js"), flatbed: () => import("./flatbed/low.js"), barrels: () => import("./barrels/low.js"), utility: () => import("./utility/low.js"),
  carrier: () => import("./carrier/low.js"), semi: () => import("./semi/low.js"), trailer: () => import("./trailer/low.js"),
  pickup: () => import("./pickup/low.js"), longvan: () => import("./longvan/low.js"), icevan: () => import("./icevan/low.js"), dump: () => import("./dump/low.js"),
});
export const FLEET_VEHICLES = Object.freeze([...new Set([...Object.values(POLICE), ...Object.values(TRAFFIC), ...Object.values(MISSION), ...Object.values(PARKED)])]);
// (Cars that come in many colours.)
const PAINTED = ["city", "compact", "van"];
// The ordinary car's colours (sRGB); its texture is painted in the first. (No yellow or orange: the player, the taxi.)
const PAINTS = [0x2f8f86, 0xd9482b, 0xe8e2d2, 0x2b4a8c, 0x8c2f4e, 0x5b6068, 0x6d4a86, 0x7fa35a];

export class Fleet {
  static async load(materials) {
    await Promise.all(FLEET_VEHICLES.map(loadLow));
    return new Fleet(materials);
  }
  // materials: where the renderer keeps those it dims at night.
  constructor(materials) {
    this.materials = materials, this.sets = new Map();
  }
  material(id, repaint = false) {
    const key = `fleet:${id}`;
    if (!this.materials[key]) {
      const m = (this.materials[key] = lowMaterial(lowParts(id).map, this.materials.paint.envMap));
      if (repaint) paintable(m, "attribute vec3 aPaint;", "aPaint");
    }
    return this.materials[key];
  }
  police(kind = "patrol") {
    const id = POLICE[kind];
    return id ? buildLow(id, { material: this.material(id) }) : null;
  }
  paint(set, slot, id) {
    for (const m of set.meshes) paintSlot(m.geometry, slot, id);
  }
  get heli() {
    return policeHeli;
  }
  target(part) {
    return buildLow(MISSION[part], { material: this.material(MISSION[part]) });
  }
  // A coin carrier in its own colour; the coin over it is the game's.
  carrier(palette, coin) {
    const key = `fleet:carrier:${palette.id}`, m = (this.materials[key] ||= paintable(lowMaterial(lowParts("carrier").map, this.materials.paint.envMap), "uniform vec3 uPaint;", "uPaint", new THREE.Color(palette.body)));
    const car = buildLow("carrier", { material: m }), top = coin.clone();
    top.position.set(0, 3.42, 0.3), top.scale.setScalar(0.8), car.children[0].add(top);
    car.userData.coin = top;
    return car;
  }
  // Burnt out, lying on its roof (wrecks.js): one shape per kind.
  wreck(kind) {
    const id = POLICE[kind] || MISSION[kind];
    return (this.shells ||= new Map()).get(id) || this.shells.set(id, { geometry: wreckShell(lowParts(id), kind === "trailer" ? [2.05, 1.2] : [1.75, 0.85]), material: this.charred(id) }).get(id);
  }
  charred(id) {
    const key = `fleet:burnt:${id}`;
    if (!this.materials[key]) {
      const m = (this.materials[key] = lowMaterial(lowParts(id).map, this.materials.paint.envMap)), base = m.onBeforeCompile;
      m.userData.env = m.envMapIntensity = 0.08;
      m.onBeforeCompile = (s) => {
        base(s);
        s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute float aAsh;\nvarying float vAsh;").replace("#include <begin_vertex>", "#include <begin_vertex>\n  vAsh = aAsh;");
        s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vAsh;").replace("float lowGloss =", "diffuseColor.rgb = diffuseColor.rgb * .22 + vec3(.15, .135, .125) * vAsh;\n  float lowGloss = 0. *");
      };
      m.customProgramCacheKey = () => "vehicleLowBurnt";
    }
    return this.materials[key];
  }
  // What stands on parking lots and sites: one texture for all of them.
  yard() {
    if (!this.lot) {
      const { map, geometry } = yardParts(), m = (this.materials["fleet:yard"] ||= paintable(lowMaterial(map, this.materials.paint.envMap), "attribute float aSoot;", "vec3(aSoot)", null));
      this.lot = { geometry, material: m, flat: { excavator, forklift } };
    }
    return this.lot;
  }
  // One geometry, one material: a single draw call for all cars of a type.
  traffic(type, count) {
    const id = TRAFFIC[type];
    if (!id) return null;
    if (!this.sets.has(type)) {
      const { body, wheel, axles } = lowParts(id);
      const geometry = mergeGeometries([body, ...axles.flatMap((a) => [1, -1].map((s) => wheel[s > 0 ? 0 : 1].clone().translate(s * a.x, a.y, a.z)))]);
      if (PAINTED.includes(type)) geometry.setAttribute("aPaint", new THREE.InstancedBufferAttribute(new Float32Array(count * 3).fill(1), 3));
      this.sets.set(type, [{ geometry, material: this.material(id, PAINTED.includes(type)) }]);
    }
    return this.sets.get(type);
  }
}
const COLORS = PAINTS.map((c) => new THREE.Color(c));
// Car `id` in this slot: always the same colour.
function paintSlot(geometry, slot, id) {
  const a = geometry.attributes.aPaint, c = COLORS[(((id * 2654435761) >>> 0) >>> 13) % COLORS.length];
  if (!a || (a.getX(slot) === Math.fround(c.r) && a.getY(slot) === Math.fround(c.g))) return;
  a.setXYZ(slot, c.r, c.g, c.b), (a.needsUpdate = true);
}
// The texture's own paint (told by its hue) in another colour, its light and
// dark kept. The colour: per car (an attribute), one for all (a uniform), or,
// with color null, the batch's own per-instance one (then the attribute is
// how sooty the car is).
function paintable(m, declare, name, color) {
  const base = m.onBeforeCompile, own = COLORS[0], peak = Math.max(own.r, own.g, own.b), batch = color === null;
  m.onBeforeCompile = (s) => {
    base(s);
    if (color) s.uniforms.uPaint = { value: color };
    s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>\n${declare}\nvarying vec3 vPaint;`).replace("#include <begin_vertex>", `#include <begin_vertex>\n  vPaint = ${name};`);
    // (15th round: a batch with no colours of its own yet has no vColor -
    // PORT's failed to compile; it takes plain white until it has them.)
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vPaint;\n#ifdef USE_COLOR\n#define LOW_BATCH_RGB vColor.rgb\n#else\n#define LOW_BATCH_RGB vec3(1.)\n#endif").replace("float lowGloss", `float top = max(lowTexel.g, max(lowTexel.r, lowTexel.b)), cool = (min(lowTexel.g, lowTexel.b) - lowTexel.r) / max(top, .004);
  diffuseColor.rgb = mix(diffuseColor.rgb, ${batch ? "LOW_BATCH_RGB" : "vPaint"} * top / ${peak.toFixed(4)}, smoothstep(.3, .6, cool) * smoothstep(.01, .03, top))${batch ? " * vPaint" : ""};
  float lowGloss`);
    if (batch) s.fragmentShader = s.fragmentShader.replace("#include <color_fragment>", "");
  };
  m.customProgramCacheKey = () => `vehicleLowPaint:${name}`;
  return m;
}
