// What each STARTER model costs in the real game view, on this device:
// triangles, draw calls, GPU memory, and drawing time per car. The time
// is taken with a crowd of the same car (one car is lost in the noise),
// each frame waited for until the GPU has really drawn it.
import * as THREE from "three";
import { addXray } from "../../render/scene.js";
import { wearTexture } from "../../render/vehicles/wear.js";
import { MODELS } from "./measure-models.js";
export { MODELS };

const CROWD = 24;
const pause = () => new Promise((r) => setTimeout(r, 0));
const median = (a) => a.sort((x, y) => x - y)[a.length >> 1];

export function makeCar(view, id) {
  return id === "old" ? view.gfx.vehicle("starter") : view.starterProposal(id);
}
// Buffers and textures only this model brings (what the city uses anyway
// is not counted).
function memory(view, car) {
  const geo = new Set(), tex = new Set();
  let bytes = 0;
  car.traverse((o) => {
    if (!o.isMesh || o.userData.xray) return;
    geo.add(o.geometry);
    for (const t of [o.material.map, o.material.envMap, o.geometry.attributes.aWear && wearTexture()]) if (t && t !== view.gfx.env) tex.add(t);
  });
  for (const g of geo) for (const a of [...Object.values(g.attributes), g.index]) if (a) bytes += a.array.byteLength;
  const buffers = bytes;
  for (const t of tex) {
    const { width: w, height: h } = t.image, half = t.type === THREE.HalfFloatType;
    bytes += w * h * (half ? 8 : 4) * (t.generateMipmaps || t.mipmaps?.length ? 4 / 3 : 1);
  }
  return { geometry: buffers, textures: bytes - buffers };
}
export async function measure(view, sim, home, step = () => {}, seconds = 2.5) {
  const R = view.renderer, gl = R.getContext(), px = new Uint8Array(4), info = R.info, out = {};
  const draw = () => {
    const t = performance.now();
    view.render(sim, 0, false);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    return performance.now() - t;
  };
  const time = async () => {
    for (let i = 0; i < 4; i++) draw();
    const all = [], end = performance.now() + seconds * 1000;
    while (all.length < 9 || (performance.now() < end && all.length < 240)) {
      all.push(draw());
      if (all.length % 8 === 0) await pause();
    }
    return median(all);
  };
  const count = () => ((info.autoReset = false), info.reset(), draw(), { calls: info.render.calls, triangles: info.render.triangles });
  const crowds = {};
  for (const id of MODELS) {
    if (id !== "old") await view.loadStarterDesign(id);
    crowds[id] = Array.from({ length: CROWD }, (_, i) => {
      const car = makeCar(view, id);
      addXray(car);
      car.position.set(home.x + ((i % 6) - 2.5) * 3.4, 0, home.z + ((i / 6 | 0) - 1.5) * 4.4);
      car.rotation.y = i;
      return car;
    });
  }
  view.player.children[0].visible = false;
  draw(), draw();
  const empty = { ...count() };
  // (Each model in turn, twice, and the empty street in between.)
  const t = { none: [] };
  let n = 0;
  for (let pass = 0; pass < 2; pass++) for (const id of [null, ...MODELS]) {
    step(++n / 8);
    await pause();
    const crowd = id ? crowds[id] : [];
    view.scene.add(...crowd);
    (t[id || "none"] ||= []).push(await time());
    if (id && !pass) {
      const c = count(), car = crowd[0];
      let meshes = 0, triangles = 0;
      car.traverse((o) => o.isMesh && !o.userData.xray && (meshes++, (triangles += o.geometry.index ? o.geometry.index.count / 3 : o.geometry.attributes.position.count / 3)));
      out[id] = { triangles, meshes, frameCalls: (c.calls - empty.calls) / CROWD, frameTriangles: (c.triangles - empty.triangles) / CROWD, ...memory(view, car) };
    }
    view.scene.remove(...crowd);
  }
  info.autoReset = true;
  const none = Math.min(...t.none);
  for (const id of MODELS) out[id].ms = Math.max(0, Math.min(...t[id]) - none) / CROWD;
  view.player.children[0].visible = true;
  return { models: out, empty: { ...empty, ms: none }, crowd: CROWD };
}
