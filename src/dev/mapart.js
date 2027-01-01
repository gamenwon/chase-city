// Development tool: the map pictures (DOWNTOWN, PORT) - each city's own
// landmark model (render/monuments.js) in a small daylight diorama.
import * as THREE from "three";
import { monumentGroup } from "../render/monuments.js";
import { car, polish, studioEnv, makeRenderer, encode, post } from "./studio.js";

const M = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, flatShading: true, ...o });
const rng = (seed) => { let a = seed >>> 0; return () => ((a = (a * 1664525 + 1013904223) >>> 0) / 4294967296); };
function bx(p, w, h, d, m, x, y, z, ry = 0) {
  const q = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  q.position.set(x, y + h / 2, z); q.rotation.y = ry; q.castShadow = q.receiveShadow = true; p.add(q); return q;
}
const GLASS = M(0x3f6e88, { roughness: 0.25, metalness: 0.1 }), GLASS2 = M(0x86b8cc, { roughness: 0.2 });
// A stone block with banded windows on every face.
function block(p, x, z, w, d, h, color, R, { floor = 2.6, shop = true, ry = 0 } = {}) {
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; p.add(g);
  const c = new THREE.Color(color), trim = M(c.clone().multiplyScalar(1.12)), low = M(c.clone().multiplyScalar(0.8));
  bx(g, w, h, d, M(color), 0, 0, 0);
  bx(g, w + 0.5, 0.45, d + 0.5, trim, 0, h, 0); bx(g, w * 0.5, 1.1, d * 0.4, low, (R() - 0.5) * w * 0.3, h + 0.4, 0);
  if (shop) bx(g, w + 0.3, 0.35, d + 0.3, trim, 0, 3, 0);
  for (const [L, rot, off] of [[w, Math.PI, d / 2], [w, 0, d / 2], [d, -Math.PI / 2, w / 2], [d, Math.PI / 2, w / 2]]) {
    const f = new THREE.Group(); f.rotation.y = rot; g.add(f);
    const n = Math.max(2, Math.round(L / 2.1)), k = L / n;
    for (let y = shop ? 3.7 : 0.9; y < h - 1.4; y += floor) for (let i = 0; i < n; i++) bx(f, k * 0.62, floor * 0.6, 0.1, R() < 0.2 ? GLASS2 : GLASS, -L / 2 + k * (i + 0.5), y, off);
    if (shop) for (let i = 0; i < n; i++) bx(f, k * 0.76, 2.1, 0.12, GLASS, -L / 2 + k * (i + 0.5), 0.4, off);
    for (let i = 0; i <= n; i++) bx(f, 0.22, h, 0.24, trim, -L / 2 + k * i, 0, off);
  }
  return g;
}
function tree(p, x, z, s, R) {
  const g = new THREE.Group(); g.position.set(x, 0, z); g.scale.setScalar(s); p.add(g);
  bx(g, 1.5, 0.3, 1.5, M(0x8c8a84), 0, 0, 0); bx(g, 0.3, 2, 0.3, M(0x6b4630), 0, 0.2, 0);
  const c = [0x6fae2e, 0x86c43a, 0x5c9a28];
  for (let i = 0; i < 9; i++) { const k = 0.9 + R() * 0.6; bx(g, k, k, k, M(c[i % 3]), (R() - 0.5) * 1.5, 1.7 + R() * 1.7, (R() - 0.5) * 1.5); }
}
function lamp(p, x, z, banner, ry = 0) {
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; p.add(g);
  const m = M(0x2c333c); bx(g, 0.3, 0.5, 0.3, m, 0, 0, 0); bx(g, 0.15, 6, 0.15, m, 0, 0, 0); bx(g, 1.5, 0.12, 0.3, m, 0.6, 6, 0);
  if (banner) { bx(g, 0.8, 1.9, 0.06, M(banner), -0.55, 3.1, 0); bx(g, 0.8, 1.9, 0.06, M(banner), 0.55, 3.1, 0); }
}
function person(p, x, z, c) { bx(p, 0.34, 0.7, 0.26, M(0x2d3642), x, 0, z); bx(p, 0.44, 0.65, 0.28, M(c), x, 0.7, z); bx(p, 0.26, 0.28, 0.26, M(0xd9a77c), x, 1.38, z); }
function cloud(p, x, y, z, s, R) { const m = new THREE.MeshBasicMaterial({ color: 0xf6fbff, fog: false }), n = new THREE.MeshBasicMaterial({ color: 0xcfe4f5, fog: false }); for (let i = 0; i < 7; i++) { const k = s * (0.6 + R() * 0.7), q = new THREE.Mesh(new THREE.IcosahedronGeometry(k, 0), i % 3 ? m : n); q.position.set(x + (i - 3) * s * 0.8, y + R() * s * 0.5, z); q.scale.y = 0.55; p.add(q); } }
function repaint(o, c) { o.traverse((q) => { if (q.isMesh && !q.material.map && !(q.material.emissive?.getHex())) { q.material = q.material.clone(); q.material.color.multiply(new THREE.Color(c)); } }); return o; }

function stage(w, h, ss) {
  const W = w * ss, H = h * ss, r = makeRenderer(W, H, false), scene = new THREE.Scene();
  r.toneMappingExposure = 1.08;
  scene.fog = new THREE.Fog(0xa9d3f0, 60, 190);
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(400, 24, 12), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, vertexShader: "varying vec3 p;void main(){p=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}", fragmentShader: "varying vec3 p;void main(){float t=clamp(p.y*2.4,0.,1.);gl_FragColor=vec4(mix(vec3(.50,.76,.96),vec3(.10,.33,.72),pow(t,.7)),1.);}" })));
  scene.add(new THREE.HemisphereLight(0xcfe8ff, 0x8a8478, 1.7));
  const key = new THREE.DirectionalLight(0xfff0d6, 3); key.position.set(-26, 40, -24); key.castShadow = true;
  key.shadow.mapSize.set(4096, 4096); Object.assign(key.shadow.camera, { left: -55, right: 55, top: 55, bottom: -45, near: 1, far: 140 }); key.shadow.radius = 3; key.shadow.normalBias = 0.06; key.shadow.bias = -0.0003; scene.add(key);
  return { r, scene, W, H, env: studioEnv(r, { k: 0.8 }) };
}
function shoot({ r, scene, W, H }, cam, w, h, q) {
  post(r, scene, cam, W, H, { ao: 1, bloom: 0, radius: 1.4 });
  const out = encode(r.domElement, w, h, q); r.dispose(); r.forceContextLoss(); return out;
}

export function downtown({ w = 960, h = 640, ss = 1, q = 0.85, wide = false } = {}) {
  const s = stage(w, h, ss), { scene, env } = s, R = rng(11);
  const pave = M(0xb9b4a8), road = M(0x4a4d55), line = M(0xf0ede2);
  bx(scene, 300, 0.2, 300, pave, 0, -0.2, 60);
  bx(scene, 13, 0.06, 200, road, 0, -0.05, 40); bx(scene, 220, 0.06, 11, road, 0, -0.045, 25);
  for (let z = -40; z < 17; z += 5) for (const x of [0]) bx(scene, 0.24, 0.02, 2.6, line, x, 0.012, z);
  for (let i = 0; i < 8; i++) bx(scene, 0.8, 0.02, 2.6, line, -5.2 + i * 1.5, 0.012, 16.6);
  // The tower at the end of the avenue (its real model, a little taller here).
  const t = monumentGroup({ monument: "steelTower", w: 13, d: 13, h: 38, x: 0, z: 0 }); t.position.set(wide ? 0 : -3, 0, 42); t.traverse((o) => (o.castShadow = true)); scene.add(t);
  const stone = [0xb8b2a6, 0xa9a69f, 0xc4bcab, 0x9fa3a6];
  block(scene, 14.5, -2, 13, 17, 13, stone[0], R); block(scene, 14.5, 14, 13, 8, 10, stone[2], R); block(scene, 15.5, 41, 13, 16, 14, stone[1], R);
  block(scene, -15.5, -5, 13, 16, 12, stone[3], R); block(scene, -15.5, 11, 13, 13, 15, stone[1], R); block(scene, -22, 42, 14, 16, 12, stone[0], R);
  for (let i = 0; i < 26; i++) block(scene, -78 + i * 6.2, 70 + R() * 30, 6 + R() * 4, 7, 14 + R() * 22, [0x7fa3bd, 0x93b3c8, 0x6f94b0][i % 3], R, { shop: false, floor: 3.4 });
  for (const z of [-14, -6, 2, 10]) { tree(scene, 7.9, z + 1, 1.05, R); tree(scene, -7.9, z, 1.05, R); }
  for (const z of [-10, 6]) { lamp(scene, 7.2, z, 0xe8603a, Math.PI); lamp(scene, -7.2, z, 0xe8603a); }
  for (const x of [6.7, -6.7]) { for (let z = -20; z < 18; z += 2) bx(scene, 0.12, 0.8, 0.12, M(0x39424c), x, 0, z); bx(scene, 0.09, 0.09, 38, M(0x39424c), x, 0.7, -1); }
  [[9.3, -3, 0xe0a030], [9.6, 6, 0x3b7fb0], [-9.4, 1, 0xc84c3a], [-9, 8.4, 0x4a9a70], [9, 11, 0xd8d2c4]].forEach((a) => person(scene, ...a));
  const put = (id, x, z, ry) => { const m = polish(car(id), env, { env: 0.3 }); m.position.set(x, 0, z); m.rotation.y = ry; scene.add(m); };
  put("super", 3.1, -5, 0); put("mini", -3.1, -2, Math.PI); put("starter", 3.2, 7, 0);
  cloud(scene, -52, 62, 150, 7, R); cloud(scene, 46, 74, 160, 6, R);
  const cam = new THREE.PerspectiveCamera(wide ? 31 : 44, w / h, 0.5, 700);
  if (wide) { cam.position.set(1.4, 6, -36); cam.lookAt(0.6, 13.6, 30); } else { cam.position.set(4.6, 7.4, -27); cam.lookAt(3.2, 12.2, 20); }
  return shoot(s, cam, w, h, q);
}

export function port({ w = 960, h = 640, ss = 1, q = 0.85, wide = false } = {}) {
  const s = stage(w, h, ss), { scene } = s, R = rng(5);
  // Sea: a faceted plane.
  const g = new THREE.PlaneGeometry(420, 320, 150, 110).rotateX(-Math.PI / 2), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, (R() - 0.5) * 0.34 - 2.4);
  const sea = new THREE.Mesh(g.toNonIndexed(), M(0x1f6f9c, { roughness: 0.28, metalness: 0.1 })); sea.geometry.computeVertexNormals(); sea.receiveShadow = true; sea.position.z = 90; scene.add(sea);
  // Quay along the right, running away from the camera; the ship beside it.
  const quay = M(0xb0a898), q2 = M(0x6f6a60), wood = M(0x7a5232);
  bx(scene, 60, 2.4, 170, quay, -31, -2.4, 60); bx(scene, 0.7, 0.35, 170, M(0xd0c8b4), -1.2, 0, 60);
  for (let z = -22; z < 60; z += 2.6) bx(scene, 0.4, 2.2, 0.5, q2, -0.8, -2.5, z);
  for (let z = -20; z < 60; z += 7) { bx(scene, 0.6, 0.7, 0.6, M(0x2c333c), -2.1, 0, z); }
  for (let z = -20; z < 40; z += 2.2) bx(scene, 0.12, 0.9, 0.12, M(0x39424c), -3.2, 0, z); bx(scene, 0.09, 0.09, 60, M(0x39424c), -3.2, 0.8, 10);
  const ship = monumentGroup({ monument: "shipMemorial", w: 14, d: 46, h: 21, x: 0, z: 0 });
  const box = new THREE.Box3().setFromObject(ship); ship.traverse((o) => (o.castShadow = o.receiveShadow = true));
  const holder = new THREE.Group(); holder.add(ship); holder.scale.setScalar(2.05); holder.position.set(wide ? 17 : 15.5, -5.7, wide ? 34 : 33); holder.rotation.y = wide ? 0.95 : 0.8; scene.add(holder); s.shipBox = box;
  // Brick warehouses with pitched roofs, the crane, cargo.
  const house = (x, z, w2, d, h2) => { const b = M(0x9a4c34); bx(scene, w2, h2, d, b, x, 0, z); const sh = new THREE.Shape([[-w2 / 2 - 0.5, 0], [w2 / 2 + 0.5, 0], [0, 3.4]].map((a) => new THREE.Vector2(...a))); const m = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: d + 0.8, bevelEnabled: false }), M(0x5a3830)); m.position.set(x, h2, z - d / 2 - 0.4); m.castShadow = true; scene.add(m); bx(scene, 4, 4, 0.2, M(0x33404a), x, 0, z - d / 2 - 0.06); for (const k of [-1, 1]) bx(scene, 1.4, 1.5, 0.2, GLASS, x + k * w2 * 0.36, 3, z - d / 2 - 0.06); for (let i = 0; i < 4; i++) bx(scene, 0.2, 1.7, 1.6, GLASS, x + w2 / 2 + 0.04, 3, z - d / 2 + d * (i + 0.5) / 4); };
  house(-14.5, 6, 12, 15, 6.4); house(-16, 28, 12, 17, 7);
  const cr = new THREE.Group(); cr.position.set(-6.5, 0, 41); cr.scale.setScalar(1.15); scene.add(cr); const O = M(0xe0592c), O2 = M(0xb8431f);
  for (const x of [-3.4, 3.4]) for (const z of [-3, 3]) { bx(cr, 0.8, 15, 0.8, O, x, 0, z); }
  for (const z of [-3, 3]) { bx(cr, 7.6, 0.8, 0.8, O, 0, 8, z); bx(cr, 7.6, 0.9, 0.9, O, 0, 14.6, z); const b = bx(cr, 0.45, 10.4, 0.45, O2, 0, 6.4, z); b.rotation.z = 0.86; }
  for (const x of [-3.4, 3.4]) bx(cr, 0.7, 0.7, 6.6, O, x, 14.6, 0);
  bx(cr, 30, 1, 1.4, O, 7, 15.6, 0); bx(cr, 3, 2.2, 3, M(0xe9e4d6), -2.6, 16.5, 0); bx(cr, 0.6, 6, 0.6, O, 0.8, 16.5, 0); { const a = bx(cr, 0.2, 17, 0.2, O2, 9.4, 11, 0); a.rotation.z = -1.22; a.position.y = 19.4; } bx(cr, 0.12, 7, 0.12, M(0x2c333c), 16, 8.7, 0); bx(cr, 1.4, 0.9, 1.4, M(0xf0b41e), 16, 8, 0);
  const crate = (x, z, k, c = 0xb9803f) => { bx(scene, k, k, k, M(c), x, 0, z, R() * 0.5); }; crate(-5.2, -5.5, 1.5); crate(-6.7, -4.6, 1.2, 0xa56f33); crate(-5.7, 4, 1.7); crate(-5.9, 13, 2, 0xc2453a); crate(-6.4, 15.4, 2, 0x3a7fa0);
  [[-4.3, -9, 0xe0a030], [-7.4, -8, 0x3b7fb0], [-4.6, 9, 0xc84c3a]].forEach((a) => person(scene, ...a));
  // The suspension bridge and hills far off.
  for (const x of [40, 84]) { for (const d of [-1.6, 1.6]) bx(scene, 1.6, 34, 1.6, M(0xc7d6e2), x, -2, 150 + d * 2); bx(scene, 1.4, 1.2, 8, M(0xc7d6e2), x, 26, 150); }
  bx(scene, 190, 1.4, 5, M(0xb4c6d4), 60, 7, 150);
  for (let i = -20; i <= 20; i++) { const y = 9 + 21 * (i / 20) ** 2; bx(scene, 0.35, y - 8, 0.35, M(0xb4c6d4), 62 + i * 1.1, 8, 150); bx(scene, 1.4, 0.5, 0.5, M(0xc7d6e2), 62 + i * 1.1, y, 150); }
  for (let i = 0; i < 12; i++) { const m = new THREE.Mesh(new THREE.ConeGeometry(16 + R() * 14, 9 + R() * 12, 6), M(0x7ba48f)); m.position.set(-30 + i * 15, 0, 178 + R() * 12); scene.add(m); }
  cloud(scene, 56, 62, 160, 7, R); cloud(scene, 4, 78, 170, 6, R);
  const cam = new THREE.PerspectiveCamera(wide ? 27 : 44, w / h, 0.5, 700);
  if (wide) { cam.position.set(4, 6.2, -36); cam.lookAt(5.4, 9.2, 20); } else { cam.position.set(3.6, 5.2, -24); cam.lookAt(5.6, 8.6, 20); }
  return shoot(s, cam, w, h, q);
}
export const MAPS_ART = { downtown, port };
void repaint;
