// CHAOS mission announcement picture: the mission's actual target as a
// small image for the centred banner. A building, landmark, lighthouse,
// pillar or checkpoint is photographed in the live city (the real object
// where it stands, seen from the player's side); a moving target (the
// target truck, police, the boss, the coin van) is drawn from its game
// model in a small studio. One render, once per announcement, through
// the game's own WebGL renderer (into a corner of its canvas, copied out
// at once and overdrawn by the next frame), so no second context exists.
import * as THREE from "three";
import * as CARTOON from "./cartoon.js";

export const PORTRAIT = Object.freeze({ width: 320, height: 200 });

// Missions whose target is a vehicle: its model builder.
const MODEL_OF = {
  targetCar: "semiTrailerRig",
  police: "policeCar",
  boss: "destroyerTruck",
  bigCoins: "targetCar",
  hiddenObject: "piggyBank",
};

const models = new Map();
let studio = null;
function studioScene() {
  if (studio) return studio;
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a9aa8, 1.6));
  const key = new THREE.DirectionalLight(0xffffff, 2.2);
  key.position.set(-6, 10, -4);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xbfd8ff, 0.8);
  rim.position.set(6, 4, 6);
  scene.add(rim);
  studio = { scene, camera: new THREE.PerspectiveCamera(30, PORTRAIT.width / PORTRAIT.height, 0.1, 200) };
  return studio;
}

// Render `scene` from `camera` into the bottom-left corner of the game
// canvas and copy that corner out as an image (data URL).
function snap(renderer, scene, camera, clear = null) {
  const r = renderer;
  const { width: w, height: h } = PORTRAIT;
  const canvas = r.domElement;
  const dpr = r.getPixelRatio();
  const vp = r.getViewport(new THREE.Vector4());
  const sc = r.getScissor(new THREE.Vector4());
  const scTest = r.getScissorTest();
  const oldClear = r.getClearColor(new THREE.Color()), oldAlpha = r.getClearAlpha();
  const out = document.createElement("canvas");
  out.width = w;
  out.height = h;
  try {
    r.setViewport(0, 0, w, h);
    r.setScissor(0, 0, w, h);
    r.setScissorTest(true);
    if (clear != null) r.setClearColor(clear, 1);
    r.render(scene, camera);
    out.getContext("2d").drawImage(canvas, 0, canvas.height - h * dpr, w * dpr, h * dpr, 0, 0, w, h);
  } finally {
    r.setViewport(vp);
    r.setScissor(sc);
    r.setScissorTest(scTest);
    r.setClearColor(oldClear, oldAlpha);
  }
  return out.toDataURL("image/jpeg", 0.82);
}

function modelShot(renderer, name) {
  if (models.has(name)) return models.get(name);
  const make = CARTOON[name];
  if (typeof make !== "function") return null;
  const { scene, camera } = studioScene();
  const car = make();
  scene.add(car);
  const box = new THREE.Box3().setFromObject(car);
  const c = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3());
  const span = Math.max(size.x, size.z, size.y * 1.4);
  // Three-quarter front view, a little from above.
  camera.position.set(c.x - span * 1.25, c.y + span * 0.62, c.z - span * 1.55);
  camera.lookAt(c.x, c.y - size.y * 0.05, c.z);
  let url = null;
  try {
    url = snap(renderer, scene, camera, 0x2a3140);
  } finally {
    scene.remove(car);
  }
  models.set(name, url);
  return url;
}

function worldShot(view, sim, mark) {
  const p = sim.player;
  const ty = mark.y ?? 6;
  // Distance from the object's size (its marker sits over the roof).
  const d = THREE.MathUtils.clamp(ty * 1.5 + 12, 20, 62);
  let dx = p.x - mark.x, dz = p.z - mark.z;
  const len = Math.hypot(dx, dz) || 1;
  dx /= len;
  dz /= len;
  const camera = new THREE.PerspectiveCamera(42, PORTRAIT.width / PORTRAIT.height, 0.5, 600);
  const cy = (mark.level ? 7 : 0) + ty * 0.7 + d * 0.55;
  // (5th round: never from inside a building - a black picture: the
  // player's side first, then round the object till the camera is clear.)
  const inside = (x, z) => (sim.layout?.buildings || []).some((b) => cy < (b.baseY || 0) + (b.h || 8) + 1 && Math.abs(x - b.x) < b.w / 2 + 1 && Math.abs(z - b.z) < b.d / 2 + 1);
  for (let k = 0; k < 8; k++) {
    const a = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 4), c = Math.cos(a), s = Math.sin(a);
    const ux = dx * c - dz * s, uz = dx * s + dz * c;
    if (!inside(mark.x + ux * d * 0.8, mark.z + uz * d * 0.8)) {
      dx = ux;
      dz = uz;
      break;
    }
  }
  camera.position.set(mark.x + dx * d * 0.8, cy, mark.z + dz * d * 0.8);
  camera.lookAt(mark.x, Math.max(1.5, ty * 0.42), mark.z);
  return snap(view.renderer, view.scene, camera);
}

// The picture for the current CHAOS mission (or null).
export function missionPortrait(view, sim) {
  const run = sim.chaosRun, cur = run?.current;
  if (!view?.renderer || !cur) return null;
  try {
    const model = MODEL_OF[cur.id];
    if (model) return modelShot(view.renderer, model);
    const mark = cur.def.markers?.(sim, run, cur.inst)?.[0];
    return mark ? worldShot(view, sim, mark) : null;
  } catch {
    return null;
  }
}
