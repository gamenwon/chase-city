// Development tool: offline renders for the menu art (key art, car
// pictures, map pictures). Runs in the dev server only (scripts/art.cjs
// drives it); the game ships the finished WebP files, so no menu ever
// starts a second 3D renderer.
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { GTAOPass } from "three/addons/postprocessing/GTAOPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import * as V20 from "../render/cars-v20.js";

export const car = (id) => (id === "police" ? V20.patrolV20() : V20.V20_PLAYER[id]());

export function makeRenderer(w, h, alpha = true) {
  const r = new THREE.WebGLRenderer({ antialias: true, alpha, preserveDrawingBuffer: true });
  r.setPixelRatio(1);
  r.setSize(w, h);
  r.outputColorSpace = THREE.SRGBColorSpace;
  r.toneMapping = THREE.ACESFilmicToneMapping;
  r.shadowMap.enabled = true;
  r.shadowMap.type = THREE.PCFSoftShadowMap;
  return r;
}
// Down-sample by `ss` and encode.
export function encode(canvas, w, h, q = 0.88) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const g = c.getContext("2d");
  g.imageSmoothingQuality = "high";
  g.drawImage(canvas, 0, 0, w, h);
  return c.toDataURL("image/webp", q);
}
// Studio reflection map: soft boxes over a dark floor.
export function studioEnv(renderer, { top = 0xffffff, side = 0x9fc4ff, floor = 0x20242c, k = 1 } = {}) {
  const s = new THREE.Scene();
  s.background = new THREE.Color(floor);
  const soft = (c, i, w, h, x, y, z) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i * k), side: THREE.DoubleSide }));
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    s.add(m);
  };
  soft(top, 3.2, 12, 5, 0, 9, 0);
  soft(top, 2.2, 5, 5, -9, 4, -6);
  soft(side, 1.6, 4, 8, 10, 3, 2);
  soft(0x14a3a3, 0.9, 8, 3, 2, 2, 11);
  const pm = new THREE.PMREMGenerator(renderer), t = pm.fromScene(s, 0.03).texture;
  pm.dispose();
  return t;
}
// The baked game model with nicer offline surfaces (same geometry).
export function polish(model, env, { env: k = 0.5, rough = 0.42, coat = 0.7 } = {}) {
  model.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = o.receiveShadow = true;
    const m = o.material;
    if (m.map) return;
    if (m.emissive?.getHex()) { m.emissiveIntensity *= 1.4; return; }
    o.material = new THREE.MeshPhysicalMaterial({ color: m.color, vertexColors: m.vertexColors, flatShading: true, roughness: rough, metalness: 0, clearcoat: coat, clearcoatRoughness: 0.4, envMap: env, envMapIntensity: k });
  });
  return model;
}
export function post(renderer, scene, camera, w, h, { bloom = 0, ao = 1, radius = 0.6 } = {}) {
  const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 4 });
  const comp = new EffectComposer(renderer, rt);
  comp.setPixelRatio(1);
  comp.setSize(w, h);
  comp.addPass(new RenderPass(scene, camera));
  if (ao) {
    const g = new GTAOPass(scene, camera, w, h);
    g.updateGtaoMaterial({ radius, distanceExponent: 1.4, thickness: 1, scale: 1.15, samples: 16 });
    g.blendIntensity = ao;
    comp.addPass(g);
  }
  if (bloom) comp.addPass(new UnrealBloomPass(new THREE.Vector2(w, h), bloom, 0.55, 0.92));
  comp.addPass(new OutputPass());
  comp.render();
}

// A car alone on a transparent ground with its own soft shadow.
//   az, el   view direction (degrees; az 0 = straight at the nose)
//   fit      "auto": the car fills the frame; or { dist, target } fixed (the
//            CAR screen: every car at true relative size on one turntable)
export function carShot(id, { w = 480, h = 300, ss = 2, az = 38, el = 14, fov = 24, fit = "auto", pad = 0.92, q = 0.9, shadow = 0.55, yaw = 0 } = {}) {
  const W = w * ss, H = h * ss, r = makeRenderer(W, H), scene = new THREE.Scene();
  r.toneMappingExposure = 1.12;
  const env = studioEnv(r);
  const m = polish(car(id), env, { env: 0.22 });
  m.rotation.y = yaw;
  scene.add(m, new THREE.HemisphereLight(0xeaf4ff, 0x5a6470, 1.5));
  const key = new THREE.DirectionalLight(0xfff4e0, 2.7);
  key.position.set(-5, 9, -5.5);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 25 });
  key.shadow.radius = 9; key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02;
  const rim = new THREE.DirectionalLight(0x9fe4ff, 0.8);
  rim.position.set(9, 3, 1);
  scene.add(key, rim);
  // Contact shadow: a soft blob the size of the car.
  const box = new THREE.Box3().setFromObject(m), size = box.getSize(new THREE.Vector3());
  const c = document.createElement("canvas"); c.width = c.height = 256;
  const g = c.getContext("2d"), gr = g.createRadialGradient(128, 128, 20, 128, 128, 126);
  gr.addColorStop(0, `rgba(4,8,12,${shadow + 0.35})`); gr.addColorStop(0.6, `rgba(4,8,12,${shadow})`); gr.addColorStop(1, "rgba(4,8,12,0)");
  g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  const blob = new THREE.Mesh(new THREE.PlaneGeometry(size.x * 1.42, size.z * 1.28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
  blob.position.y = 0.004;
  scene.add(blob);
  const cam = new THREE.PerspectiveCamera(fov, w / h, 0.1, 100);
  const A = (az * Math.PI) / 180, E = (el * Math.PI) / 180;
  const dir = new THREE.Vector3(-Math.sin(A) * Math.cos(E), Math.sin(E), -Math.cos(A) * Math.cos(E));
  if (fit !== "auto") {
    cam.position.copy(dir).multiplyScalar(fit.dist).add(new THREE.Vector3(...fit.target));
    cam.lookAt(...fit.target);
  } else {
    const t = box.getCenter(new THREE.Vector3());
    let d = 12;
    const cs = [];
    m.traverse((o) => { if (o.isMesh) { const p = o.geometry.attributes.position; for (let i = 0; i < p.count; i += 5) cs.push(new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld)); } });
    const R = new THREE.Vector3(), U = new THREE.Vector3();
    for (let k = 0; k < 10; k++) {
      cam.position.copy(t).addScaledVector(dir, d); cam.lookAt(t); cam.updateMatrixWorld();
      let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
      for (const p of cs) { const s = p.clone().project(cam); x0 = Math.min(x0, s.x); x1 = Math.max(x1, s.x); y0 = Math.min(y0, s.y); y1 = Math.max(y1, s.y); }
      R.setFromMatrixColumn(cam.matrixWorld, 0); U.setFromMatrixColumn(cam.matrixWorld, 1);
      const hh = Math.tan((fov * Math.PI) / 360) * d;
      t.addScaledVector(R, ((x0 + x1) / 2) * hh * cam.aspect).addScaledVector(U, ((y0 + y1) / 2) * hh);
      d *= Math.max((x1 - x0) / 2 / pad, (y1 - y0) / 2 / (pad * 0.96));
    }
    cam.position.copy(t).addScaledVector(dir, d); cam.lookAt(t);
  }
  r.render(scene, cam);
  const out = encode(r.domElement, w, h, q);
  r.dispose(); r.forceContextLoss();
  return out;
}
export function tris(id) {
  let n = 0;
  car(id).traverse((o) => { if (o.isMesh) n += (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3; });
  return Math.round(n);
}
