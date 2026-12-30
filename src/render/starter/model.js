// The proposed STARTER looks as the game draws them: loads a baked model
// (baked/<id>.js, only when that look is asked for) and builds it in the
// shape the renderer expects of every player model.
import * as THREE from "three";
import { sculptMaterial, glassMaterial, glossEnvironment } from "./material.js";
export { sculptMaterial, glassMaterial, glossEnvironment };
export { WEAR } from "./wear.js";

export const STARTER_IDS = Object.freeze(["retro"]);
// Faded ochre yellow, dull silver wheels.
export const PALETTE = Object.freeze({ paint: 0xdc8a16, accent: 0xf6f5f2, bumper: 0x222126, rim: 0xcfccc4, cap: 0xb9bcc2 });
const SLOTS = ["paint", "accent", "bumper", "rim", "cap"]; // (sculpt.js)
const LOAD = { retro: () => import("./baked/retro.js"), "retro-lite": () => import("./baked/retro-lite.js") };
// (Phones draw the lighter model.)
export const starterModel = (id, lite) => (lite ? `${id}-lite` : id);
const models = new Map(), geometries = new Map();

export async function loadStarter(id) {
  if (!LOAD[id]) return null;
  if (!models.has(id)) models.set(id, (await LOAD[id]()).default);
  return models.get(id);
}
export const starterReady = (id) => models.has(id);

// Baked mesh: v vertices (int16 position, int8 normal, uint8 palette slot
// + colour / shade, uint8 surface) and uint16 indices, base64.
function decode(part, palette) {
  const raw = Uint8Array.from(atob(part.data), (c) => c.charCodeAt(0)), n = part.v, view = new DataView(raw.buffer);
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3), surf = new Float32Array(n * 4), wear = new Float32Array(n), idx = new Uint16Array(part.i);
  const slots = SLOTS.map((k) => new THREE.Color(palette[k])), k = part.scale / 32767;
  let o = 0;
  for (let i = 0; i < n * 3; i++, o += 2) pos[i] = view.getInt16(o, true) * k;
  for (let i = 0; i < n * 3; i++) nor[i] = view.getInt8(o++) / 127;
  for (let i = 0; i < n; i++, o += 4) {
    const s = raw[o], c = slots[s - 1];
    if (s === 1) wear[i] = 1;
    for (let j = 0; j < 3; j++) {
      const v = (raw[o + 1 + j] / 255) ** 2; // (stored as square roots: finer in the darks)
      col[i * 3 + j] = c ? [c.r, c.g, c.b][j] * v : v;
    }
  }
  for (let i = 0; i < n; i++) {
    const s = part.surfs[raw[o++]];
    surf.set(s, i * 4);
    // (What it is made of, for its age: wear.js.)
    if (!wear[i] && !s[3] && s[0] < 1 && s[0] > 0.1) wear[i] = s[1] > 0.4 ? 2 : 3;
  }
  if (o % 2) o++;
  for (let i = 0; i < part.i; i++, o += 2) idx[i] = view.getUint16(o, true);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  g.setAttribute("aSurf", new THREE.BufferAttribute(surf, 4));
  g.setAttribute("aWear", new THREE.BufferAttribute(wear, 1));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  return g;
}
function mirrored(geo) {
  const g = geo.clone();
  for (const k of ["position", "normal"]) for (let i = 0, a = g.attributes[k]; i < a.count; i++) a.setX(i, -a.getX(i));
  const ix = g.index.array;
  for (let i = 0; i < ix.length; i += 3) [ix[i], ix[i + 1]] = [ix[i + 1], ix[i]];
  return g;
}
function geometry(id, palette) {
  const key = id + JSON.stringify(palette || 0);
  if (!geometries.has(key)) {
    const d = models.get(id), pal = { ...PALETTE, ...palette };
    if (palette?.paint != null && palette.cap == null) pal.cap = palette.paint;
    geometries.set(key, { body: decode(d.body, pal), glass: decode(d.glass, pal), wheels: d.wheels.map((w) => { const r = decode(w, pal); return [r, mirrored(r)]; }) });
  }
  return geometries.get(key);
}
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
// Outer group > inner group (userData.lamps) > meshes; the wheels are
// groups that spin and steer (userData.wheels). loadStarter(id) first.
export function buildStarter(id, { material, palette = null } = {}) {
  const d = models.get(id), g = geometry(id, palette);
  const outer = new THREE.Group(), inner = new THREE.Group();
  outer.add(inner);
  const mesh = (geo) => {
    const m = new THREE.Mesh(geo, material);
    m.castShadow = m.receiveShadow = true;
    return m;
  };
  inner.add(mesh(g.body));
  const panes = new THREE.Mesh(g.glass, id.endsWith("-lite") ? (material.userData.dark ||= glassMaterial(material.envMap, 0.82)) : (material.userData.glass ||= glassMaterial(material.envMap)));
  panes.renderOrder = 1;
  inner.add(panes);
  const wheels = [];
  d.axles.forEach((w, i) => {
    for (const s of [1, -1]) {
      const q = new THREE.Group();
      q.position.set(s * w.x, w.y, w.z);
      q.rotation.order = "YXZ";
      q.add(mesh(g.wheels[i][s > 0 ? 0 : 1]));
      inner.add(q);
      wheels.push(q);
    }
  });
  if (d.plate) inner.add(plateMesh(d.plate));
  outer.userData.wheels = inner.userData.wheels = wheels;
  inner.userData.lamps = d.lamps;
  outer.userData.design = id;
  return outer;
}
