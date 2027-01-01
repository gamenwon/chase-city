// HIGH: a vehicle for display (vehicle choice, shop, unlock screens and
// their pictures): full modelling, interior, see-through glass, worn
// paint. Never imported by the game's road renderer; see low.js.
import * as THREE from "three";
import { sculptMaterial, glassMaterial, glossEnvironment } from "./material.js";
import { addRig } from "./rig.js";
import { bytes, head, tail, attribute, mirrored, assemble } from "./unpack.js";
export { sculptMaterial, glassMaterial, glossEnvironment };

// Faded ochre yellow, dull silver wheels.
export const PALETTE = Object.freeze({ paint: 0xdc8a16, accent: 0xf6f5f2, bumper: 0x222126, rim: 0xcfccc4, cap: 0xb9bcc2 });
const SLOTS = ["paint", "accent", "bumper", "rim", "cap"]; // (sculpt.js)
const LOAD = { starter: () => import("./starter/high.js"), super: () => import("./super/high.js"), mini: () => import("./mini/high.js"), monster: () => import("./monster/high.js"), boss: () => import("./boss/high.js"), armored: () => import("./armored/high.js") };
// (The tool shows its own: the city's cars keep no display model.)
export const showHigh = (id, model) => models.set(id, model);
export const HIGH_VEHICLES = Object.freeze(Object.keys(LOAD));
const models = new Map(), geometries = new Map();

export async function loadHigh(id) {
  if (!LOAD[id]) return null;
  if (!models.has(id)) models.set(id, (await LOAD[id]()).default);
  return models.get(id);
}
// v vertices (position, normal, uint8 palette slot + colour / shade, uint8
// surface) and indices.
function decode(part, palette, age = 1) {
  const raw = bytes(part), n = part.v, view = new DataView(raw.buffer), [pos, nor, at] = head(part, view);
  const col = new Float32Array(n * 3), surf = new Float32Array(n * 4), wear = new Float32Array(n), slots = SLOTS.map((k) => new THREE.Color(palette[k]));
  let o = at;
  for (let i = 0; i < n; i++, o += 4) {
    const s = raw[o], c = slots[s - 1];
    if (s === 1 && age) wear[i] = 2 - age; // (age 0: a clean car, nothing on it)
    for (let j = 0; j < 3; j++) {
      const v = (raw[o + 1 + j] / 255) ** 2; // (stored as square roots: finer in the darks)
      col[i * 3 + j] = c ? [c.r, c.g, c.b][j] * v : v;
    }
  }
  for (let i = 0; i < n; i++) {
    const s = part.surfs[raw[o++]];
    surf.set(s, i * 4);
    // (What it is made of, for its age: wear.js.)
    if (age && !wear[i] && !s[3] && s[0] < 1 && s[0] > 0.1) wear[i] = s[1] > 0.4 ? 2 : 3;
  }
  const g = new THREE.BufferGeometry();
  attribute(g, "position", pos, 3), attribute(g, "normal", nor, 3), attribute(g, "color", col, 3), attribute(g, "aSurf", surf, 4), attribute(g, "aWear", wear, 1);
  g.setIndex(tail(part, view, o));
  return g;
}
function geometry(id, palette) {
  const key = id + JSON.stringify(palette || 0);
  if (!geometries.has(key)) {
    const d = models.get(id), pal = { ...PALETTE, ...d.palette, ...palette };
    if (palette?.paint != null && palette.cap == null) pal.cap = palette.paint;
    geometries.set(key, { body: decode(d.body, pal, d.age), glass: decode(d.glass, pal), wheels: d.wheels.map((w) => { const r = decode(w, pal, d.age); return [r, mirrored(r)]; }), moving: (d.moving || []).map((p) => decode(p, pal, d.age)), link: d.track && decode(d.track, pal, d.age) });
  }
  return geometries.get(key);
}
const panesOf = new WeakMap(); // (paint material -> its glass)
let plateMaterial = null;
function plateMesh(p) {
  if (!plateMaterial) {
    const c = document.createElement("canvas");
    c.width = 256, c.height = 112;
    const g = c.getContext("2d");
    g.fillStyle = "#ded5bb", g.fillRect(0, 0, 256, 112);
    g.strokeStyle = "#1b1a20", g.lineWidth = 8, g.strokeRect(7, 7, 242, 98);
    g.fillStyle = "#1b1a20", g.font = '900 66px "Arial Black", Arial, sans-serif', g.textAlign = "center", g.textBaseline = "middle";
    g.fillText("CC·01", 128, 60, 214);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace, t.anisotropy = 4;
    plateMaterial = new THREE.MeshStandardMaterial({ map: t, roughness: 0.5 });
  }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.175), plateMaterial);
  m.position.set(...p);
  return m;
}
// loadHigh(id) first. material: sculptMaterial(glossEnvironment(renderer)),
// one for every car of a scene.
export function buildHigh(id, { material, palette = null } = {}) {
  const d = models.get(id), g = geometry(id, palette);
  const mesh = (geo) => {
    const m = new THREE.Mesh(geo, material);
    m.castShadow = m.receiveShadow = true;
    return m;
  };
  if (!panesOf.has(material)) panesOf.set(material, material.userData.panes?.() || glassMaterial(material.envMap));
  const panes = new THREE.Mesh(g.glass, panesOf.get(material));
  panes.renderOrder = 1;
  const body = [mesh(g.body), panes];
  if (d.plate) body.push(plateMesh(d.plate));
  const car = assemble({ body, wheel: (i, s) => mesh(g.wheels[i][s > 0 ? 0 : 1]), axles: d.axles, lamps: d.lamps });
  if (d.moving || d.track) addRig(car, car.children[0], {
    pieces: d.moving || [], mesh: (i) => mesh(g.moving[i]), track: d.track, rollers: d.axles.map((w) => w.r),
    linkMesh: (n) => Object.assign(new THREE.InstancedMesh(g.link, material, n), { castShadow: true, receiveShadow: true }),
  });
  car.userData.level = "high";
  return car;
}
