// Development tool, driven by scripts/street-assets.mjs in a browser: the
// artwork of the test garage, and the pictures its MID and LOW levels wear,
// taken of the HIGH one (colour with soft shading, normals, light).
import * as THREE from "three";
import { drawArt } from "../preview/street/art.js";
import { buildingGeometry, highMaterial, VIEWS, SHEET, SIZE } from "../preview/street/building.js";
import { brickTextures, plasterTextures } from "../render/textures.js";

const canvas = (n) => Object.assign(document.createElement("canvas"), { width: n, height: n });
export function art() { return drawArt(canvas(1)).toDataURL("image/webp", 0.92); }
export async function sheets(artUrl, size = 1024, lights = 72) {
  const S = size * 2, renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true }), scene = new THREE.Scene();
  renderer.setSize(S, S, false), renderer.setScissorTest(true), (renderer.shadowMap.enabled = true), (renderer.shadowMap.type = THREE.PCFSoftShadowMap);
  const pic = await new THREE.TextureLoader().loadAsync(artUrl);
  (pic.colorSpace = THREE.SRGBColorSpace), (pic.anisotropy = 8);
  const br = brickTextures(), pl = plasterTextures(), v = (value) => ({ value }), bake = v(1);
  const mat = highMaterial(pic, { uBrD: v(br.detail), uBrN: v(br.normal), uPlD: v(pl.detail), uPlN: v(pl.normal) }, { bake });
  mat.userData.glow.value = 1;
  const house = new THREE.Mesh(buildingGeometry("high"), mat);
  house.castShadow = house.receiveShadow = true;
  scene.add(house);
  const shoot = (target = null) => {
    for (const q of Object.values(VIEWS)) {
      const cam = new THREE.OrthographicCamera(-q.w / 2, q.w / 2, q.h / 2, -q.h / 2, 0.1, 60), c = new THREE.Vector3(...q.c), k = S / SHEET;
      cam.up.set(...q.v), cam.position.copy(c).addScaledVector(new THREE.Vector3(...q.n), 25), cam.lookAt(c);
      const box = [q.x * k, S - (q.y + q.h) * k, q.w * k, q.h * k];
      if (target) target.viewport.set(...box), target.scissor.set(...box), (target.scissorTest = true);
      else renderer.setViewport(...box), renderer.setScissor(...box);
      renderer.render(scene, cam);
    }
  };
  const read = () => {
    const c = canvas(size), g = c.getContext("2d", { willReadFrequently: true });
    (g.imageSmoothingQuality = "high"), g.drawImage(renderer.domElement, 0, 0, size, size);
    return g.getImageData(0, 0, size, size);
  };
  const clear = () => (renderer.setScissor(0, 0, S, S), renderer.setClearColor(0, 0), renderer.clear());
  const out = [1, 2, 3, 4].map((k) => ((bake.value = k), clear(), shoot(), read()));
  // Soft light from the whole sky, added up (corners and recesses stay darker).
  const white = new THREE.MeshLambertMaterial({ color: 0xffffff }), sun = new THREE.DirectionalLight(0xffffff, (Math.PI * 1.55) / lights);
  sun.castShadow = true, sun.shadow.mapSize.set(2048, 2048), Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12, near: 1, far: 80 }), (sun.shadow.bias = -0.0006), (sun.shadow.normalBias = 0.03);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), white);
  (house.material = white), (ground.receiveShadow = true), scene.add(sun, sun.target, ground);
  for (const [x, z] of [[-10.05, 0], [0, -7.35]]) { const b = new THREE.Mesh(new THREE.BoxGeometry(10, 10, z ? 6.1 : 8.5), white); b.position.set(x, 5, z), (b.castShadow = true), scene.add(b); }
  renderer.autoClear = true, clear();
  const sum = new THREE.WebGLRenderTarget(S / 2, S / 2, { type: THREE.FloatType, depthBuffer: true });
  const acc = new Float32Array(size * size), px = new Float32Array(size * size * 4), full = S;
  for (let i = 0; i < lights; i++) {
    const y = 1 - (i + 0.5) / lights, r = Math.sqrt(1 - y * y), a = i * 2.39996;
    sun.position.set(Math.cos(a) * r, y + 0.06, Math.sin(a) * r).multiplyScalar(40);
    renderer.setRenderTarget(sum);
    for (const q of Object.values(VIEWS)) {
      const cam = new THREE.OrthographicCamera(-q.w / 2, q.w / 2, q.h / 2, -q.h / 2, 0.1, 60), c = new THREE.Vector3(...q.c), k = size / SHEET;
      cam.up.set(...q.v), cam.position.copy(c).addScaledVector(new THREE.Vector3(...q.n), 25), cam.lookAt(c);
      const box = [q.x * k, size - (q.y + q.h) * k, q.w * k, q.h * k].map(Math.round);
      sum.viewport.set(...box), sum.scissor.set(...box), (sum.scissorTest = true), renderer.setRenderTarget(sum);
      renderer.render(scene, cam);
    }
    renderer.readRenderTargetPixels(sum, 0, 0, size, size, px);
    for (let o = 0; o < acc.length; o++) acc[o] += px[o * 4];
  }
  const [colour, normal, light, gloss] = out, d = colour.data, ao = new Uint8ClampedArray(acc.length);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const o = y * size + x, s = acc[(size - 1 - y) * size + x], k = Math.min(1.12, 0.34 + 0.8 * Math.min(1, s * 1.05)), g = k ** (1 / 2.2), i = o * 4;
    ao[o] = s * 200;
    const lit = light.data[i] + light.data[i + 1] + light.data[i + 2] > 60;
    if (!lit) (d[i] *= g), (d[i + 1] *= g), (d[i + 2] *= g);
    if (d[i + 3] < 128) d.set([24, 22, 28], i), normal.data.set([0, 0, 0, 255], i), light.data.set([0, 0, 0, 255], i);
    // (Stored above half, so the picture never loses colour to a clear alpha.)
    d[i + 3] = 128 + gloss.data[i] / 2;
  }
  const url = (img, q) => { const c = canvas(size); return c.getContext("2d").putImageData(img, 0, 0), c.toDataURL("image/webp", q); };
  return { "house.webp": url(colour, 0.9), "house-n.webp": url(normal, 0.9), "house-l.webp": url(light, 0.86) };
}
