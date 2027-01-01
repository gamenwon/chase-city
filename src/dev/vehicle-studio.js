// Development tool, driven by scripts/vehicle-assets.mjs in a browser:
// pictures of the HIGH model on a transparent ground (picture) and the LOW
// model's texture, drawn from it (atlas). Data URLs.
import * as THREE from "three";
import { loadHigh as load, showHigh, HIGH_VEHICLES, buildHigh, sculptMaterial, glossEnvironment } from "../render/vehicles/high.js";
import { bakeMaterials } from "../render/vehicles/material.js";
import { atlasLayout, uncut } from "../render/vehicles/atlas.js";
import { IMAGE_VIEWS, FRAME } from "../render/vehicles/images.js";

// (A city car's display model is there only while the tool runs.)
const loadHigh = async (id) => (HIGH_VEHICLES.includes(id) || showHigh(id, (await import(/* @vite-ignore */ `/src/render/fleet/${id}/high.js`)).default), load(id));
const gl = (extra) => new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true, ...extra });
const canvas = (w, h) => Object.assign(document.createElement("canvas"), { width: w, height: h });

// --------------------------------------------------------------- pictures
let studio = null;
function pictureStudio() {
  if (studio) return studio;
  const renderer = gl();
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  // Warm key from the front left, cool rim from behind, soft fill.
  const scene = new THREE.Scene(), light = (c, k, p) => { const l = new THREE.DirectionalLight(c, k); l.position.set(...p); scene.add(l); return l; };
  scene.add(new THREE.HemisphereLight(0xffffff, 0x77706c, 1.5));
  const key = light(0xfff3e2, 3, [-5, 9, -6]);
  light(0xbfd8ff, 1.4, [6, 5, 6]);
  key.castShadow = true;
  key.shadow.mapSize.set(4096, 4096);
  Object.assign(key.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 30 });
  Object.assign(key.shadow, { bias: -0.0006, normalBias: 0.015, radius: 4 });
  const material = sculptMaterial(glossEnvironment(renderer), { intensity: 0.8 });
  return (studio = { renderer, scene, material });
}
// Same framing for every vehicle and picture: the box of the car filling a
// fixed share of the image.
function frame(car, dir, aspect) {
  const box = new THREE.Box3().setFromObject(car), target = box.getCenter(new THREE.Vector3()), camera = new THREE.PerspectiveCamera(FRAME.fov, aspect, 0.1, 200), away = new THREE.Vector3(...dir).normalize();
  const corners = [], q = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3();
  for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) corners.push(new THREE.Vector3(x, y, z));
  let d = 12;
  for (let k = 0; k < 10; k++) {
    camera.position.copy(target).addScaledVector(away, d);
    camera.lookAt(target);
    camera.updateMatrixWorld();
    const b = [1e9, -1e9, 1e9, -1e9];
    for (const c of corners) q.copy(c).project(camera), (b[0] = Math.min(b[0], q.x)), (b[1] = Math.max(b[1], q.x)), (b[2] = Math.min(b[2], q.y)), (b[3] = Math.max(b[3], q.y));
    right.setFromMatrixColumn(camera.matrixWorld, 0), up.setFromMatrixColumn(camera.matrixWorld, 1);
    const h = Math.tan((camera.fov * Math.PI) / 360) * d;
    target.addScaledVector(right, ((b[0] + b[1]) / 2) * h * aspect).addScaledVector(up, ((b[2] + b[3]) / 2) * h);
    d *= Math.max((b[1] - b[0]) / 2 / FRAME.fillWidth, (b[3] - b[2]) / 2 / FRAME.fillHeight);
  }
  return camera;
}
export async function picture(id, view, { type = "image/webp", scale = 1 } = {}) {
  const { dir, size: [w, h], shadow } = IMAGE_VIEWS[view], s = pictureStudio(), { renderer, scene } = s;
  await loadHigh(id);
  const car = buildHigh(id, { material: s.material });
  scene.add(car);
  const camera = frame(car, dir, w / h);
  // (Drawn at twice the size, then reduced: clean edges and fine detail.)
  renderer.setSize(w * scale * 2, h * scale * 2, false);
  let floor = null;
  if (shadow) {
    floor = new THREE.Mesh(new THREE.PlaneGeometry(30, 30).rotateX(-Math.PI / 2), contactMaterial(car));
    car.visible = false;
    scene.add(floor);
  }
  renderer.render(scene, camera);
  const out = canvas(w * scale, h * scale), g = out.getContext("2d");
  g.imageSmoothingQuality = "high";
  g.drawImage(renderer.domElement, 0, 0, out.width, out.height);
  scene.remove(car);
  if (floor) scene.remove(floor);
  return out.toDataURL(type, 0.9);
}
// A soft dark patch under the car, darkest under its middle.
function contactMaterial(car) {
  const b = new THREE.Box3().setFromObject(car), half = new THREE.Vector2((b.max.x - b.min.x) / 2 - 0.18, (b.max.z - b.min.z) / 2 - 0.1);
  return new THREE.ShaderMaterial({
    transparent: true, uniforms: { half0: { value: half } },
    vertexShader: "varying vec2 p; void main() { p = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
    fragmentShader: "varying vec2 p; uniform vec2 half0; void main() { vec2 q = abs(p) - half0; float d = length(max(q, 0.)) + min(max(q.x, q.y), 0.); float a = .62 * (1. - smoothstep(-.35, .42, d)); gl_FragColor = vec4(0., 0., 0., a); }",
  });
}

// ------------------------------------------------------------------ atlas
export async function atlas(id, bounds, size, type = "image/webp") {
  const S = size * 4, { views, swatches } = atlasLayout(bounds);
  await loadHigh(id);
  const renderer = gl({ antialias: true });
  renderer.setSize(S, S, false);
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.setScissorTest(true);
  const scene = new THREE.Scene(), mats = bakeMaterials(bounds), car = buildHigh(id, { material: mats.car });
  scene.add(car);
  const inner = car.children[0], wheels = car.userData.wheels, spare = wheels.find((w) => w.position.x > 0);
  car.traverse((o) => { if (o.isMesh && o.material.map) o.material = mats.plate(o.material.map); });
  // Seen right through the car: the far windows, a plain dark road beyond.
  const panes = inner.children.find((o) => o.material === mats.glass), beyond = new THREE.Mesh(panes.geometry, mats.beyond);
  beyond.renderOrder = -1;
  inner.add(beyond);
  // Two passes: colour, then gloss.
  const shoot = (gloss) => {
    mats.gloss.value = gloss ? 1 : 0;
    renderer.setClearColor(0x000000, 0);
    renderer.setScissor(0, 0, S, S), renderer.clear();
    for (const [name, v] of Object.entries(views)) {
      const wheel = name === "wheel", kit = name.startsWith("kit-"), cam = new THREE.OrthographicCamera(-v.w / 2, v.w / 2, v.h / 2, -v.h / 2, 0.1, 20);
      const f = new THREE.Vector3(...v.f), c = new THREE.Vector3(...v.c);
      cam.up.set(...v.u), cam.position.copy(c).addScaledVector(f, -8), cam.lookAt(c);
      for (const w of wheels) w.visible = wheel && w === spare;
      for (const o of inner.children) if (o.isMesh) o.visible = kit ? o.material === mats.car || (bounds.beside && o.material !== mats.glass && o !== beyond) : !wheel;
      mats.kit.value = kit ? 1 : 0;
      const at = spare?.position.clone();
      if (wheel) spare.position.set(0, 0, 0);
      const box = [v.x * S, S - (v.y + v.h * v.s) * S, v.w * v.s * S, v.h * v.s * S];
      renderer.setViewport(...box), renderer.setScissor(...box);
      renderer.render(scene, cam);
      spare?.position.copy(at);
    }
    const out = canvas(size, size), g = out.getContext("2d", { willReadFrequently: true });
    g.imageSmoothingQuality = "high";
    g.drawImage(renderer.domElement, 0, 0, size, size);
    return g.getImageData(0, 0, size, size);
  };
  const colour = shoot(false), gloss = shoot(true), d = colour.data, k = gloss.data;
  // Plain swatches (the paint one is the car's own middling colour).
  const paint = median(d, size, views.left), fill = { dark: [16, 15, 17, 0], paint: [...paint, 90], chrome: [150, 149, 146, 170], tyre: [30, 28, 29, 0], ...bounds.swatches };
  for (const [name, s] of Object.entries(swatches)) for (let y = Math.floor(s.y * size); y < (s.y + s.w) * size; y++) for (let x = Math.floor(s.x * size); x < (s.x + s.w) * size; x++) {
    const o = (y * size + x) * 4;
    d.set([...fill[name].slice(0, 3), 255], o), (k[o] = fill[name][3]), (k[o + 3] = 255);
  }
  // Grow every picture outward, so its edges never pick up the background.
  for (let o = 0; o < d.length; o += 4) {
    const a = d[o + 3];
    if (a < 250) d[o + 3] = 0; else d[o + 3] = 255;
  }
  for (let pass = 0; pass < size / 24; pass++) {
    const was = d.slice(), wasK = k.slice();
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const o = (y * size + x) * 4;
      if (was[o + 3]) continue;
      let n = 0, r = [0, 0, 0, 0];
      for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const p = ((y + j) * size + x + i) * 4;
        if (x + i < 0 || y + j < 0 || x + i >= size || y + j >= size || !was[p + 3]) continue;
        n++, (r = [r[0] + was[p], r[1] + was[p + 1], r[2] + was[p + 2], r[3] + wasK[p]]);
      }
      if (n) d.set([r[0] / n, r[1] / n, r[2] / n, 255], o), (k[o] = r[3] / n);
    }
  }
  for (let o = 0; o < d.length; o += 4) d[o + 3] = d[o + 3] ? 128 + k[o] / 2 : 128;
  const out = canvas(size, size);
  out.getContext("2d").putImageData(colour, 0, 0);
  renderer.dispose();
  return out.toDataURL(type, 0.92);
}
// The HIGH model's normals seen in the same views, in the car's own frame
// (black: none here, the mesh's own are used).
export async function normals(id, bounds, size, type = "image/webp") {
  const S = size * 4, { views } = atlasLayout(bounds);
  await loadHigh(id);
  const renderer = gl({ antialias: true });
  renderer.setSize(S, S, false), renderer.setScissorTest(true);
  const material = new THREE.ShaderMaterial({ uniforms: { uKit: { value: 0 } }, vertexShader: "varying vec3 n; varying vec3 p;\nvoid main() { mat4 M = modelMatrix;\n#ifdef USE_INSTANCING\n M = M * instanceMatrix;\n#endif\n vec4 w = M * vec4(position, 1.); n = mat3(M) * normal; p = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }", fragmentShader: `uniform float uKit; varying vec3 n; varying vec3 p; void main() { ${uncut(bounds, "p")} gl_FragColor = vec4(normalize(n) * .5 + .5, 1.); }` });
  const scene = new THREE.Scene(), car = buildHigh(id, { material: sculptMaterial(null) }), inner = car.children[0];
  scene.add(car);
  for (const w of car.userData.wheels) w.visible = false;
  car.traverse((o) => o.isMesh && (o.material.map ? (o.visible = false) : (o.material = material)));
  renderer.setClearColor(0x000000, 0);
  inner.updateMatrixWorld(true);
  for (const [name, v] of Object.entries(views)) {
    if (name === "wheel") continue;
    material.uniforms.uKit.value = name.startsWith("kit-") ? 1 : 0;
    const cam = new THREE.OrthographicCamera(-v.w / 2, v.w / 2, v.h / 2, -v.h / 2, 0.1, 20), f = new THREE.Vector3(...v.f), c = new THREE.Vector3(...v.c);
    cam.up.set(...v.u), cam.position.copy(c).addScaledVector(f, -8), cam.lookAt(c);
    const box = [v.x * S, S - (v.y + v.h * v.s) * S, v.w * v.s * S, v.h * v.s * S];
    renderer.setViewport(...box), renderer.setScissor(...box);
    renderer.render(scene, cam);
  }
  const out = canvas(size, size), g = out.getContext("2d", { willReadFrequently: true });
  g.imageSmoothingQuality = "high", g.drawImage(renderer.domElement, 0, 0, size, size);
  const img = g.getImageData(0, 0, size, size), d = img.data;
  for (let pass = 0; pass < 6; pass++) {
    const was = d.slice();
    for (let o = 0; o < d.length; o += 4) {
      if (was[o + 3] > 200) continue;
      for (const q of [4, -4, size * 4, -size * 4]) if (was[o + q + 3] > 200) { d.set(was.subarray(o + q, o + q + 4), o); break; }
    }
  }
  for (let o = 0; o < d.length; o += 4) if (d[o + 3] <= 200) d.set([0, 0, 0, 255], o);
  g.putImageData(img, 0, 0);
  renderer.dispose();
  return out.toDataURL(type, 0.94);
}
function median(d, size, v) {
  const px = [];
  for (let y = v.y * size; y < (v.y + v.h * v.s) * size; y += 3) for (let x = v.x * size; x < (v.x + v.w * v.s) * size; x += 3) {
    const o = (Math.floor(y) * size + Math.floor(x)) * 4;
    if (d[o + 3] > 250 && d[o] > d[o + 2] * 1.6 + 40) px.push([d[o], d[o + 1], d[o + 2]]);
  }
  px.sort((a, b) => a[0] + a[1] - b[0] - b[1]);
  return px[px.length >> 1] || [128, 128, 128];
}
