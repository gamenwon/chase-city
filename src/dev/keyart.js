// Development tool: the title's key art and the CAR screen's garage, built
// from the game's own cars (src/dev/studio.js; driven by scripts/art.cjs).
import * as THREE from "three";
import { car, polish, studioEnv, makeRenderer, encode, post } from "./studio.js";

const M = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, flatShading: true, ...o });
const G = (color, i = 1) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(i) });
function rng(seed) { let a = seed >>> 0; return () => ((a = (a * 1664525 + 1013904223) >>> 0) / 4294967296); }
function bx(p, w, h, d, m, x, y, z, ry = 0) {
  const q = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  q.position.set(x, y + h / 2, z); q.rotation.y = ry; q.castShadow = q.receiveShadow = true; p.add(q); return q;
}
// A block with a grid of windows on the two faces the camera sees.
function tower(p, x, z, w, d, h, color, R, { lit = 0.4, warm = 0.6, step = 1.5, cool = 0x3fc7d6, faces = ["-z", "-x"], base = 1.2 } = {}) {
  const g = new THREE.Group(); g.position.set(x, 0, z); p.add(g);
  bx(g, w, h, d, M(color), 0, 0, 0);
  bx(g, w + 0.4, 0.5, d + 0.4, M(new THREE.Color(color).multiplyScalar(0.7)), 0, h, 0);
  if (R() > 0.4) bx(g, w * 0.4, 1.4, d * 0.4, M(new THREE.Color(color).multiplyScalar(0.8)), (R() - 0.5) * w * 0.3, h + 0.5, 0);
  const dark = M(new THREE.Color(color).multiplyScalar(0.42), { roughness: 0.3 });
  for (const f of faces) {
    const L = f === "-z" ? w : d, n = Math.max(2, Math.floor((L - 0.6) / step)), k = L / n;
    for (let j = 0; j < Math.floor((h - base) / (step * 1.15)); j++) for (let i = 0; i < n; i++) {
      const on = R() < lit, m = on ? G(R() < warm ? 0xffc65a : cool, 0.75 + R() * 0.6) : dark;
      const q = new THREE.Mesh(new THREE.PlaneGeometry(k * 0.56, step * 0.66), m), a = -L / 2 + k * (i + 0.5), y = base + (j + 0.5) * step * 1.15;
      if (f === "-z") { q.position.set(a, y, -d / 2 - 0.03); q.rotation.y = Math.PI; }
      else if (f === "-x") { q.position.set(-w / 2 - 0.03, y, a); q.rotation.y = -Math.PI / 2; }
      else { q.position.set(w / 2 + 0.03, y, a); q.rotation.y = Math.PI / 2; }
      g.add(q);
    }
  }
  return g;
}
function lampPost(p, x, z, side, light = true) {
  const m = M(0x2b323c);
  bx(p, 0.34, 0.5, 0.34, m, x, 0, z);
  bx(p, 0.16, 7.4, 0.16, m, x, 0, z);
  bx(p, 2.6, 0.13, 0.16, m, x + side * 1.2, 7.3, z);
  bx(p, 1.1, 0.16, 0.42, m, x + side * 2.2, 7.18, z);
  const b = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.06, 0.34), G(0xffd98a, 2.4)); b.position.set(x + side * 2.2, 7.14, z); p.add(b);
  if (light) { const s = new THREE.SpotLight(0xffc877, 190, 20, 0.95, 0.9, 1.7); s.position.set(x + side * 2.2, 7, z); s.target.position.set(x + side * 2.6, 0, z); p.add(s, s.target); }
}
function barrier(p, x, z0, z1) {
  const a = M(0xe8632a), b = M(0xe9e4d6), n = Math.round((z1 - z0) / 1.1);
  for (let i = 0; i < n; i++) {
    const z = z0 + (i + 0.5) * ((z1 - z0) / n), s = new THREE.Shape([[-0.3, 0], [0.3, 0], [0.16, 0.34], [0.12, 0.95], [-0.12, 0.95], [-0.16, 0.34]].map((q) => new THREE.Vector2(...q)));
    const geo = new THREE.ExtrudeGeometry(s, { depth: (z1 - z0) / n, bevelEnabled: false });
    const m = new THREE.Mesh(geo, i % 2 ? a : b); m.position.set(x, 0, z - 0.55); m.castShadow = m.receiveShadow = true; p.add(m);
  }
}
function smoke(p, x, y, z, R, n = 26, spread = 1) {
  for (let i = 0; i < n; i++) {
    const t = i / n, r = 0.14 + t * 0.4 * (0.6 + R() * 0.6);
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), new THREE.MeshStandardMaterial({ color: new THREE.Color(0xd8dde2).lerp(new THREE.Color(0x7f8d98), t * 0.7), flatShading: true, roughness: 1, transparent: true, opacity: 0.95 - t * 0.5 }));
    m.position.set(x - t * 1.7 + (R() - 0.5) * spread * (0.4 + t * 1.3), y + r * 0.7 + t * 0.95 * R(), z + t * 2.5 + (R() - 0.5) * 0.6);
    m.rotation.set(R() * 6, R() * 6, 0); m.castShadow = true; p.add(m);
  }
}
function chevrons(p, x, y, z, ry, color, s = 1) {
  const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; g.scale.setScalar(s); p.add(g);
  for (const k of [0, 1.05]) {
    const sh = new THREE.Shape([[0, 0], [0.62, 0], [1.5, 1.2], [0.62, 2.4], [0, 2.4], [0.88, 1.2]].map(([a, b]) => new THREE.Vector2(a + k, b)));
    g.add(new THREE.Mesh(new THREE.ShapeGeometry(sh), G(color, 0.9)));
  }
}
const place = (scene, m, x, z, yaw, steer = 0) => {
  m.position.set(x, 0, z); m.rotation.y = yaw;
  for (const w of m.userData.wheels || []) if (w.position.z < 0) w.rotation.y = steer;
  scene.add(m);
  return m;
};
function headlights(scene, m, i = 60) {
  m.updateMatrixWorld(true);
  const L = m.children[0].userData.lamps?.head || [0.65, 0.66, -2.1];
  for (const s of [-1, 1]) {
    const a = m.children[0].localToWorld(new THREE.Vector3(s * L[0], L[1], L[2] - 0.12)), b = m.children[0].localToWorld(new THREE.Vector3(s * L[0], -0.6, L[2] - 6));
    const sp = new THREE.SpotLight(0xffe7ae, i, 13, 0.5, 0.8, 1.6); sp.position.copy(a); sp.target.position.copy(b); scene.add(sp, sp.target);
  }
}

export function keyArt({ w = 900, h = 1700, ss = 1, wide = false, q = 0.86, only = null } = {}) {
  const W = w * ss, H = h * ss, r = makeRenderer(W, H, false), scene = new THREE.Scene(), R = rng(7);
  r.toneMappingExposure = 1.22;
  const env = studioEnv(r, { k: 0.8 });
  scene.fog = new THREE.Fog(0x12303d, 34, 120);
  // Sky: deep navy to teal at the horizon.
  const sky = new THREE.Mesh(new THREE.SphereGeometry(300, 24, 12), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, vertexShader: "varying vec3 p;void main(){p=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}", fragmentShader: "varying vec3 p;void main(){float t=clamp(p.y*2.1,0.,1.);gl_FragColor=vec4(mix(vec3(.030,.115,.150),vec3(.006,.013,.022),pow(t,.55)),1.);}" }));
  scene.add(sky);
  const root = new THREE.Group(); scene.add(root);
  // Road.
  const road = new THREE.Mesh(new THREE.PlaneGeometry(17, 170).rotateX(-Math.PI / 2), M(0x33373f, { roughness: 0.72 })); road.position.set(0, 0, 60); road.receiveShadow = true; root.add(road);
  const base = new THREE.Mesh(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2), M(0x1c2630)); base.position.y = -0.06; root.add(base);
  const line = M(0xe9e6da);
  for (const x of [-2.75, 2.75]) for (let z = -16; z < 90; z += 6.4) { const d = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 3.2).rotateX(-Math.PI / 2), line); d.position.set(x, 0.012, z); d.receiveShadow = true; root.add(d); }
  for (const x of [-7.7, 7.7]) { const d = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 170).rotateX(-Math.PI / 2), line); d.position.set(x, 0.012, 60); root.add(d); }
  // Drift marks.
  const skid = new THREE.MeshBasicMaterial({ color: 0x0c0d10, transparent: true, opacity: 0.6 });
  for (const x of [-0.7, 0.75]) { const c = new THREE.CatmullRomCurve3([[x + 0.1, 1], [x + 0.35, 5], [x - 0.5, 11], [x - 2.2, 19]].map(([a, b]) => new THREE.Vector3(a, 0, b))); const pts = c.getPoints(30), pos = [], ix = []; pts.forEach((v, i) => { pos.push(v.x - 0.14, 0.016, v.z, v.x + 0.14, 0.016, v.z); if (i) { const k = i * 2; ix.push(k - 2, k, k - 1, k - 1, k, k + 1); } }); const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(ix); skid.side = THREE.DoubleSide; root.add(new THREE.Mesh(g, skid)); }
  barrier(root, 8.5, -8, 60); barrier(root, -8.5, -8, 60);
  // Left (x+): a wall with the teal chevrons, houses behind; right: open to the skyline.
  bx(root, 0.8, 4.6, 50, M(0x4a5561), 11.2, 0, 22); bx(root, 1.1, 0.4, 50, M(0x323b46), 11.2, 4.6, 22);
  chevrons(root, 10.74, 1.15, wide ? 12.5 : 15, -Math.PI / 2, 0x2fd0d8, 0.95);
  tower(root, 17.5, 15, 10, 13, 9, 0x5a6470, R, { lit: 0.22, warm: 0.95, step: 2.3, base: 4 });
  tower(root, 18, 32, 11, 14, 14, 0x3f5260, R, { lit: 0.35, step: 2 });
  tower(root, 19, 50, 12, 14, 21, 0x25505e, R, { lit: 0.42 });
  tower(root, -17, 58, 11, 12, 34, 0x1f5563, R, { lit: 0.5, faces: ["-z", "+x"] });
  tower(root, -20, 40, 10, 12, 20, 0x2a5f6c, R, { lit: 0.45, faces: ["-z", "+x"] });
  // Overpass across the back.
  const op = M(0x35424f), op2 = M(0x27323d);
  const ov = new THREE.Group(); ov.position.set(0, 0, 38); ov.rotation.y = 0.12; root.add(ov);
  bx(ov, 90, 1.5, 7, op, 0, 8.6, 0); bx(ov, 90, 0.9, 0.35, op2, 0, 10.1, -3.4);
  for (let x = -44; x < 45; x += 2.2) bx(ov, 0.14, 0.8, 0.14, G(0x2fb6c2, 0.6), x, 11, -3.4);
  bx(ov, 90, 0.12, 0.14, G(0x2fb6c2, 0.75), 0, 11.8, -3.4);
  for (const x of [-26, -11.5, 11.5, 26]) { bx(ov, 1.7, 8.6, 2.4, op2, x, 0, 0); bx(ov, 4.6, 1.1, 5.4, op2, x, 7.5, 0); }
  // Skyline.
  for (let i = 0; i < 46; i++) { const x = -90 + i * 4 + (R() - 0.5) * 3, z = 78 + R() * 34, hh = 16 + R() * 40 * (0.5 + 0.5 * Math.sin(i * 0.7) ** 2); tower(root, x, z, 5 + R() * 4, 6, hh, [0x1b4a58, 0x245a66, 0x163c4a, 0x2a6a74][i % 4], R, { lit: 0.42, warm: 0.45, step: 2.1, faces: ["-z"] }); }
  lampPost(root, 9.4, 5.5, -1); lampPost(root, 9.4, 21, -1); lampPost(root, -9.4, 13, 1); lampPost(root, -9.4, 30, 1, false);
  // The cars.
  const nice = { env: 0.34, rough: 0.4 };
  const hero = place(scene, polish(car("starter"), env, nice), wide ? -1.2 : 0.35, wide ? -0.6 : 0, -0.1, 0.32);
  const p1 = place(scene, polish(car("police"), env, nice), wide ? 3.9 : 4.0, wide ? 5 : 5.4, 0.1);
  const p2 = place(scene, polish(car("police"), env, nice), wide ? -1.6 : 1.5, wide ? 13.5 : 18, 0.02);
  for (const m of [hero, p1, p2]) headlights(scene, m, 46);
  for (const m of [p1, p2]) {
    m.updateMatrixWorld(true);
    for (const [k, c] of [["red", 0xff2436], ["blue", 0x2a62ff]]) {
      const l = m.userData[k]; l.material = G(c, 1.5);
      const v = l.getWorldPosition(new THREE.Vector3()), pl = new THREE.PointLight(c, 11, 7, 1.8); pl.position.copy(v).add(new THREE.Vector3(0, 0.45, -0.5)); scene.add(pl);
    }
  }
  const hp = hero.position;
  smoke(scene, hp.x + 0.75, 0.05, hp.z + 1.5, R, 24, 0.9); smoke(scene, hp.x - 0.75, 0.05, hp.z + 1.5, R, 30, 1.0);
  // Lights: a moonlit key from the camera's left, teal sky fill.
  scene.add(new THREE.HemisphereLight(0x8fd2e6, 0x2a3440, 1.05));
  const key = new THREE.DirectionalLight(0xfff1da, 2.35); key.position.set(-6, 15, -14); key.target.position.set(0, 0, 5); key.castShadow = true;
  key.shadow.mapSize.set(4096, 4096); Object.assign(key.shadow.camera, { left: -26, right: 26, top: 30, bottom: -20, near: 1, far: 70 }); key.shadow.radius = 5; key.shadow.bias = -0.0005; key.shadow.normalBias = 0.03;
  const rim = new THREE.DirectionalLight(0x41d3e6, 0.75); rim.position.set(8, 9, 20);
  scene.add(key, key.target, rim);
  const cam = new THREE.PerspectiveCamera(wide ? 27 : 34, w / h, 0.1, 400);
  if (wide) { cam.position.set(-7.6, 3.5, -14.5); cam.lookAt(4.3, 2.0, 4); }
  else { cam.position.set(-6.2, 4.3, -15.6); cam.lookAt(1.75, 2.75, 3); }
  post(r, scene, cam, W, H, { bloom: 0.28, ao: 0.9, radius: 0.7 });
  void only;
  const out = encode(r.domElement, w, h, q);
  r.dispose(); r.forceContextLoss();
  return out;
}

// The CAR screen's camera: shared by the empty garage and every car, so
// each car stands on the turntable at its true relative size.
export const GARAGE_FIT = { dist: 13.2, target: [0, 0.78, 0] };
export const GARAGE_VIEW = { az: 40, el: 11, fov: 24 };
export function garage({ w = 1000, h = 800, ss = 1, q = 0.86 } = {}) {
  const W = w * ss, H = h * ss, r = makeRenderer(W, H, false), scene = new THREE.Scene();
  r.toneMappingExposure = 1.15; scene.background = new THREE.Color(0x0c1218);
  const A = (GARAGE_VIEW.az * Math.PI) / 180, E = (GARAGE_VIEW.el * Math.PI) / 180;
  const cam = new THREE.PerspectiveCamera(GARAGE_VIEW.fov * (h / w > 0.7 ? 1.0 : 1), w / h, 0.1, 200);
  cam.position.set(-Math.sin(A) * Math.cos(E), Math.sin(E), -Math.cos(A) * Math.cos(E)).multiplyScalar(GARAGE_FIT.dist).add(new THREE.Vector3(...GARAGE_FIT.target)); cam.lookAt(...GARAGE_FIT.target);
  // The room is square to the camera's azimuth (back wall behind the car).
  const room = new THREE.Group(); room.rotation.y = A; scene.add(room);
  const wall = M(0x3a434e), dark = M(0x272e37), steel = M(0x4b5561, { metalness: 0.2, roughness: 0.55 });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), M(0x343b45, { roughness: 0.5 })); floor.position.y = -0.42; floor.receiveShadow = true; room.add(floor);
  const zb = 6.2, y0 = -0.42;
  bx(room, 30, 9, 0.5, wall, 0, y0, zb + 0.4);
  // Roller door on the right (camera right is -x).
  for (let i = 0; i < 15; i++) bx(room, 6.6, 0.24, 0.14 + (i % 2) * 0.05, steel, -4.4, y0 + 0.8 + i * 0.27, zb + 0.05);
  bx(room, 7.2, 0.4, 0.5, dark, -4.4, y0 + 4.85, zb); for (const x of [-0.9, -7.9]) bx(room, 0.4, 5.2, 0.5, dark, x, y0, zb);
  const ya = M(0xe8b81c), bk = M(0x1b1f26);
  bx(room, 6.6, 0.72, 0.2, bk, -4.4, y0 + 0.05, zb - 0.05);
  for (let i = 0; i < 9; i++) { const s = new THREE.Shape([[0, 0], [0.36, 0], [0.74, 0.7], [0.38, 0.7]].map((q) => new THREE.Vector2(...q))); const m = new THREE.Mesh(new THREE.ShapeGeometry(s), ya); m.position.set(-1.4 - i * 0.76, y0 + 0.06, zb - 0.17); m.rotation.y = Math.PI; room.add(m); }
  chevrons(room, 2.25, 0.75, zb + 0.12, Math.PI, 0x2fb9c4, 0.8);
  // Tool chest, tyre rack.
  const red = M(0xc8342c); bx(room, 1.5, 1.9, 1, red, 7.3, y0 + 0.15, zb - 1.3); for (let i = 0; i < 5; i++) { bx(room, 1.36, 0.28, 0.05, M(0xe0493f), 7.3, y0 + 0.3 + i * 0.34, zb - 1.82); bx(room, 0.7, 0.05, 0.05, bk, 7.3, y0 + 0.44 + i * 0.34, zb - 1.86); }
  for (const y of [0.35, 1.45]) { bx(room, 2.8, 0.09, 0.8, steel, 4.5, y0 + y, zb - 0.6); for (let i = 0; i < 4; i++) { const t = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.14, 8, 16), bk); t.position.set(3.55 + i * 0.62, y0 + y + 0.5, zb - 0.6); t.rotation.y = 0.5; t.castShadow = true; room.add(t); } }
  for (const x of [3.05, 5.95]) for (const z of [-0.9, -0.3]) bx(room, 0.09, 2.5, 0.09, steel, x, y0, zb + z);
  // Ceiling beams and light bars.
  for (const z of [1.5, 5]) bx(room, 30, 0.35, 0.4, dark, 0, 4.25, z);
  for (const [x, z] of [[3.6, 3.6], [-2.6, 3.6], [0.4, -1.5]]) { bx(room, 2.6, 0.14, 0.34, dark, x, 4.02, z); const b = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.06, 0.24), G(0xfff1d2, 3)); b.position.set(x, 4.0, z); room.add(b); const s = new THREE.SpotLight(0xffeccb, 75, 16, 1.05, 0.9, 1.7); s.position.set(x, 3.9, z); s.target.position.set(x * 0.6, -0.4, z); room.add(s, s.target); }
  // Turntable.
  const disc = (rr, h2, m, y) => { const c = new THREE.Mesh(new THREE.CylinderGeometry(rr, rr, h2, 48), m); c.position.y = y; c.castShadow = c.receiveShadow = true; scene.add(c); };
  disc(2.75, 0.34, M(0x2b323b, { roughness: 0.5 }), -0.25); disc(2.62, 0.08, M(0x414a55, { roughness: 0.42 }), -0.04);
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(2.775, 2.775, 0.07, 64, 1, true, 0, Math.PI * 2), G(0xdcff2e, 1.25)); ring.position.y = -0.2; scene.add(ring);
  scene.add(new THREE.HemisphereLight(0xb8d8e6, 0x2b333d, 0.85));
  const key = new THREE.DirectionalLight(0xfff3df, 1.1); key.position.set(-5, 9, -6); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); Object.assign(key.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9 }); key.shadow.radius = 6; key.shadow.normalBias = 0.03; scene.add(key);
  post(r, scene, cam, W, H, { bloom: 0.22, ao: 1, radius: 0.8 });
  const out = encode(r.domElement, w, h, q);
  r.dispose(); r.forceContextLoss();
  return out;
}
