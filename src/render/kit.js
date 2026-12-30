// Art kit for the game (approved direction: angular low-poly, vivid
// colours; see docs/art-direction-v3.md and art-district.html). Builds the
// player car, the police car, civilian cars, buildings and park furniture
// from parts, with sharp edges and flat shading. Rendering only: sizes are
// chosen to sit inside the existing collision shapes, which are unchanged.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

export const K = {
  sky: 0xa9c0d6,
  asphalt: 0x37363b,
  lineWhite: 0xf4f4f0,
  lineYellow: 0xf2b705,
  walk: 0xbdbab3,
  walkJoint: 0xa8a49c,
  curb: 0xd9d6cf,
  grass: 0x43a047,
  grassStripe: 0x4caa50,
  pave: 0xcbbfa8,
  paveEdge: 0x8f8778,
  leaf: [0x2e8b3e, 0x3da04a, 0x5cb23a],
  trunk: 0x7a4a2a,
  stone: 0xe6dccb,
  cream: 0xefe3c8,
  glass: 0x8fd0e8,
  glassDark: 0x22303f,
  white: 0xf4f4f0,
  metal: 0x55535c,
  chrome: 0xc9ccd3,
  rubber: 0x1f1e22,
  trim: 0x2a292e,
  well: 0x161519,
  seam: 0x1b1a1e,
  red: 0xd62f2a,
  blue: 0x2457c5,
  yellow: 0xf5c01a,
  green: 0x2fa36b,
  orange: 0xf0781e,
  brick: 0xb84a2e,
  teal: 0x1f6e6a,
  amber: 0xe8a33a,
  player: 0xe0367a,
};

const mats = new Map();
export function mat(color, opts = {}) {
  const key = `${color}|${JSON.stringify(opts)}`;
  if (!mats.has(key))
    mats.set(
      key,
      new THREE.MeshStandardMaterial({ color, roughness: 0.82, flatShading: true, ...opts }),
    );
  return mats.get(key);
}
export function add(p, geo, color, x = 0, y = 0, z = 0, opts) {
  const m = new THREE.Mesh(geo, mat(color, opts));
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  p.add(m);
  return m;
}
// Template geometries by size (boxes, roof ridge tubes, arch heads).
// (10th round, continuous play: buildings are built from sizes of each
// generated city's own, so these caches grew by ~300 pieces, ~0.4 MB of
// heap, with every new run and never shrank. Each entry now remembers the
// last city it was used for, and ageKitCache - called by the renderer
// when a new city replaces the old one - forgets the pieces no city has
// used since the one before. The pieces every city uses stay cached;
// meshes keep the geometry they were given, so nothing drawn changes.)
let kitGen = 0;
function cachedIn(map, k, make) {
  let e = map.get(k);
  if (!e) map.set(k, (e = { v: make(), gen: kitGen }));
  e.gen = kitGen;
  return e.v;
}
export function ageKitCache() {
  kitGen++;
  for (const map of [boxes, halfTube, archGeo]) for (const [k, e] of map) if (e.gen < kitGen - 1) map.delete(k);
}
export const kitCacheSize = () => boxes.size + halfTube.size + archGeo.size;
const boxes = new Map();
const boxGeo = (w, h, d) => cachedIn(boxes, `${w}|${h}|${d}`, () => new THREE.BoxGeometry(w, h, d));
// Box by base centre (x, z) and bottom y.
export const B = (p, w, h, d, c, x = 0, y = 0, z = 0, ry = 0, o) => {
  const m = add(p, boxGeo(w, h, d), c, x, y + h / 2, z, o);
  m.rotation.y = ry;
  return m;
};
const cyl = (p, rt, rb, h, c, x, y, z, seg = 8, o) =>
  add(p, new THREE.CylinderGeometry(rt, rb, h, seg), c, x, y + h / 2, z, o);
const G = (p, x = 0, y = 0, z = 0, ry = 0) => {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = ry;
  p.add(g);
  return g;
};
function frustum(p, w, d, h, taper, c, x, y, z) {
  const g = new THREE.CylinderGeometry(taper * Math.SQRT1_2, Math.SQRT1_2, h, 4, 1);
  g.rotateY(Math.PI / 4);
  g.scale(w, 1, d);
  return add(p, g, c, x, y + h / 2, z);
}
// A box between two points in the y-z plane.
export function slant(p, x, a, b, w, t, c, o) {
  const dy = b.y - a.y,
    dz = b.z - a.z;
  const m = add(p, new THREE.BoxGeometry(w, t, Math.hypot(dy, dz)), c, x, (a.y + b.y) / 2, (a.z + b.z) / 2, o);
  m.rotation.x = Math.atan2(-dy, dz); // Rx maps +z to (0, -sin, cos)
  return m;
}

// Everything under `group` as one geometry with per-vertex colours (from
// each part's material colour), for a single-material merged mesh.
// `dropDown`: leave out faces that point straight down (undersides that the
// chase camera, looking down on the city, never sees). `flush` ({ w, d }):
// also leave out faces lying on the walls of a w x d body and facing into
// it (the backs of window frames, bands and signs), which are never seen.
export function coloredGeometry(group, { dropDown = false, flush = null } = {}) {
  group.updateMatrixWorld(true);
  const inv = group.matrixWorld.clone().invert();
  const list = [];
  group.traverse((o) => {
    if (!o.isMesh) return;
    let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    for (const k of Object.keys(g.attributes)) if (k !== "position" && k !== "normal") g.deleteAttribute(k);
    g.clearGroups();
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
    const c = o.material.color;
    const colors = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < colors.length; i += 3) {
      colors[i] = c.r;
      colors[i + 1] = c.g;
      colors[i + 2] = c.b;
    }
    g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    list.push(g);
  });
  const merged = mergeGeometries(list);
  list.forEach((g) => g.dispose());
  return dropDown || flush ? withoutHiddenFaces(merged, dropDown, flush) : merged;
}
function withoutHiddenFaces(g, dropDown, flush) {
  const n = g.attributes.normal.array;
  const p = g.attributes.position.array;
  const keep = [];
  const hidden = (i) => {
    const nx = (n[i] + n[i + 3] + n[i + 6]) / 3,
      ny = (n[i + 1] + n[i + 4] + n[i + 7]) / 3,
      nz = (n[i + 2] + n[i + 5] + n[i + 8]) / 3;
    if (dropDown && ny < -0.99) return true;
    if (!flush) return false;
    const cx = (p[i] + p[i + 3] + p[i + 6]) / 3,
      cz = (p[i + 2] + p[i + 5] + p[i + 8]) / 3;
    const on = (v, at) => Math.abs(v - at) < 0.005;
    return (
      (nx < -0.99 && on(cx, flush.w / 2)) ||
      (nx > 0.99 && on(cx, -flush.w / 2)) ||
      (nz < -0.99 && on(cz, flush.d / 2)) ||
      (nz > 0.99 && on(cz, -flush.d / 2))
    );
  };
  for (let t = 0; t < n.length / 9; t++) if (!hidden(t * 9)) keep.push(t);
  const out = new THREE.BufferGeometry();
  for (const name of ["position", "normal", "color"]) {
    const src = g.attributes[name].array;
    const dst = new Float32Array(keep.length * 9);
    keep.forEach((t, k) => dst.set(src.subarray(t * 9, t * 9 + 9), k * 9));
    out.setAttribute(name, new THREE.BufferAttribute(dst, 3));
  }
  g.dispose();
  return out;
}

// --------------------------------------------------------------- vehicles --
// Front is -z. Wheels are groups (rotation order YXZ: steer, then spin) in
// userData.wheels, as the renderer expects.
function wheel(p, x, z, r, rim = K.chrome) {
  const s = Math.sign(x) || 1;
  const w = G(p, x, r, z);
  w.rotation.order = "YXZ";
  const t = add(w, new THREE.CylinderGeometry(r, r, 0.3, 12), K.rubber);
  t.rotation.z = Math.PI / 2;
  const m = add(w, new THREE.CylinderGeometry(r * 0.6, r * 0.6, 0.06, 8), rim, s * 0.13);
  m.rotation.z = Math.PI / 2;
  const h = add(w, new THREE.CylinderGeometry(r * 0.2, r * 0.2, 0.08, 6), K.trim, s * 0.16);
  h.rotation.z = Math.PI / 2;
  return w;
}
function chassis(g, o) {
  const { L, W, clear, h, color, r, axles, rim = K.chrome, track = W / 2 - 0.16 } = o;
  B(g, W, h, L, color, 0, clear, 0);
  g.userData.wheels = g.userData.wheels || [];
  for (const z of axles) {
    B(g, W + 0.02, r * 1.35, r * 2.5, K.well, 0, 0.12, z);
    B(g, W + 0.08, 0.08, r * 2.6, color, 0, 0.12 + r * 1.35, z);
    for (const s of [-1, 1]) g.userData.wheels.push(wheel(g, s * track, z, r, rim));
  }
  const gap = axles[axles.length - 1] - axles[0] - r * 2.6;
  if (gap > 0.2) B(g, W + 0.03, 0.12, gap, K.trim, 0, clear, (axles[0] + axles[axles.length - 1]) / 2);
}
function cabin(g, o) {
  const { W, belt, roof, zf, zt1, zt2, zb, color, glass = K.glassDark, frame = color, inset = 0.14 } = o;
  const xw = W / 2 - inset;
  const fA = { y: belt, z: zf },
    fB = { y: roof, z: zt1 },
    rA = { y: roof, z: zt2 },
    rB = { y: belt, z: zb };
  B(g, W - 2 * inset + 0.1, 0.09, zt2 - zt1 + 0.06, frame, 0, roof - 0.02, (zt1 + zt2) / 2);
  for (const s of [-1, 1]) {
    slant(g, s * xw, fA, fB, 0.11, 0.11, frame);
    slant(g, s * xw, rA, rB, 0.16, 0.16, frame);
    B(g, 0.1, roof - belt, 0.12, frame, s * xw, belt, (zt1 + zt2) / 2);
    B(g, 0.03, roof - belt - 0.08, (zt2 - zt1) / 2 - 0.1, glass, s * (xw - 0.02), belt + 0.02, zt1 + (zt2 - zt1) / 4 - 0.02, 0, { roughness: 0.2 });
    B(g, 0.03, roof - belt - 0.08, (zt2 - zt1) / 2 - 0.1, glass, s * (xw - 0.02), belt + 0.02, zt1 + (3 * (zt2 - zt1)) / 4 + 0.02, 0, { roughness: 0.2 });
  }
  slant(g, 0, { y: fA.y + 0.03, z: fA.z + 0.02 }, { y: fB.y - 0.04, z: fB.z - 0.01 }, 2 * xw - 0.1, 0.03, glass, { roughness: 0.2 });
  slant(g, 0, { y: rA.y - 0.04, z: rA.z + 0.01 }, { y: rB.y + 0.03, z: rB.z - 0.02 }, 2 * xw - 0.16, 0.03, glass, { roughness: 0.2 });
  B(g, 2 * xw, 0.06, 0.1, K.trim, 0, belt - 0.03, zf + 0.04);
}
function doorsAndMirrors(g, o) {
  const { W, clear, belt, seams, handles, mirrorZ, color } = o;
  for (const s of [-1, 1]) {
    for (const z of seams) B(g, 0.02, belt - clear - 0.12, 0.03, K.seam, s * (W / 2 + 0.02), clear + 0.1, z);
    for (const z of handles) B(g, 0.04, 0.05, 0.22, K.trim, s * (W / 2 + 0.02), belt - 0.2, z);
    B(g, 0.22, 0.05, 0.06, K.trim, s * (W / 2 + 0.08), belt + 0.02, mirrorZ);
    B(g, 0.12, 0.16, 0.2, color, s * (W / 2 + 0.22), belt - 0.02, mirrorZ);
  }
}
function ends(g, o) {
  const { W, L, clear, h, bumper = K.trim, rear = true, lightW = 0.36 } = o;
  const zf = -L / 2,
    zr = L / 2;
  B(g, W + 0.08, 0.24, 0.22, bumper, 0, clear - 0.08, zf - 0.04);
  B(g, W + 0.08, 0.24, 0.22, bumper, 0, clear - 0.08, zr + 0.04);
  B(g, W * 0.46, h * 0.42, 0.05, K.trim, 0, clear + h * 0.28, zf - 0.02);
  for (let i = 0; i < 3; i++) B(g, W * 0.42, 0.03, 0.06, K.chrome, 0, clear + h * 0.33 + i * 0.07, zf - 0.03);
  for (const s of [-1, 1]) {
    B(g, lightW + 0.06, 0.2, 0.05, K.trim, s * (W / 2 - lightW / 2 - 0.1), clear + h * 0.48, zf - 0.02);
    B(g, lightW, 0.14, 0.06, 0xfff6d2, s * (W / 2 - lightW / 2 - 0.1), clear + h * 0.48 + 0.03, zf - 0.03, 0, { emissive: 0xffe9a8, emissiveIntensity: 0.5 });
    B(g, 0.12, 0.08, 0.06, 0xffa02a, s * (W / 2 - 0.08), clear + h * 0.3, zf - 0.02);
    if (rear) B(g, lightW, 0.18, 0.06, 0xd8202c, s * (W / 2 - lightW / 2 - 0.08), clear + h * 0.55, zr + 0.02, 0, { emissive: 0xa0101c, emissiveIntensity: 0.4 });
  }
  B(g, 0.46, 0.15, 0.03, K.white, 0, clear, zf - 0.16);
  if (rear) B(g, 0.46, 0.15, 0.03, K.white, 0, clear, zr + 0.16);
}
function sedanShell(color, opt = {}) {
  const g = new THREE.Group();
  const W = 1.9, L = 4.3, clear = 0.32, h = 0.58, belt = clear + h, roof = 1.5, r = 0.36;
  chassis(g, { L, W, clear, h, color, r, axles: [-1.35, 1.35], rim: opt.rim });
  B(g, W - 0.3, 0.05, 1.0, color, 0, belt, -1.55);
  cabin(g, { W, belt, roof, zf: -0.75, zt1: -0.15, zt2: 0.78, zb: 1.25, color: opt.cabin || color, frame: opt.frame || opt.cabin || color });
  doorsAndMirrors(g, { W, clear, belt, seams: [-0.75, 0.2, 1.1], handles: [-0.05, 0.85], mirrorZ: -0.62, color: opt.mirror || color });
  ends(g, { W, L, clear, h, bumper: opt.bumper || K.trim });
  return { g, W, L, clear, h, belt, roof };
}
// One shared material for every baked (vertex-coloured) part.
export const bakedMaterial = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.7,
  flatShading: true,
});
function bakedMesh(geometry) {
  const m = new THREE.Mesh(geometry, bakedMaterial);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}
const isLit = (o) => o.material.emissive && o.material.emissive.getHex() !== 0;
// Draw-call budget: a car built from ~100 parts becomes one painted body
// mesh, one mesh per lamp material, one mesh per wheel (wheels keep their
// groups so they still spin and steer) and the parts in `keep` (the
// blinking light-bar lenses) as they are.
export function bakeVehicle(inner, keep = []) {
  const wheels = new Set(inner.userData.wheels);
  inner.updateMatrixWorld(true);
  const inv = inner.matrixWorld.clone().invert();
  const plain = new THREE.Group();
  const lit = new Map();
  const parts = [];
  inner.traverse((o) => {
    if (!o.isMesh || keep.includes(o)) return;
    for (let q = o.parent; q && q !== inner; q = q.parent) if (wheels.has(q)) return;
    parts.push(o);
  });
  for (const o of parts) {
    const local = new THREE.Mesh(o.geometry, o.material);
    local.matrixAutoUpdate = false;
    local.matrix.multiplyMatrices(inv, o.matrixWorld);
    if (isLit(o)) {
      const g = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(local.matrix);
      if (!lit.has(o.material)) lit.set(o.material, []);
      lit.get(o.material).push(g);
    } else plain.add(local);
    o.parent.remove(o);
  }
  plain.updateMatrixWorld = function () {
    for (const c of this.children) c.matrixWorld.copy(c.matrix);
    this.matrixWorld.identity();
  };
  inner.add(bakedMesh(coloredGeometry(plain)));
  for (const [material, list] of lit) {
    const m = new THREE.Mesh(mergeGeometries(list), material);
    list.forEach((g) => g.dispose());
    inner.add(m);
  }
  for (const w of wheels) {
    const geometry = coloredGeometry(w);
    w.clear();
    w.add(bakedMesh(geometry));
  }
}
// A group of static parts as one vertex-coloured mesh in its parent's
// space (benches): the renderer then batches them all into one draw call.
export function bakeStatic(group) {
  const parent = group.parent;
  group.updateMatrix();
  const geometry = coloredGeometry(group);
  geometry.applyMatrix4(group.matrix);
  parent.remove(group);
  const mesh = bakedMesh(geometry);
  parent.add(mesh);
  return mesh;
}
// The game's car shapes are 2.1 x 3.6 m: the models are scaled to fit.
export const CAR_SCALE = 0.86;
export function scaled(inner) {
  const outer = new THREE.Group();
  inner.scale.setScalar(CAR_SCALE);
  outer.add(inner);
  outer.userData.wheels = inner.userData.wheels;
  return outer;
}
export function playerCar() {
  // Hot-magenta muscle coupe: long bonnet with a scoop, cabin set back,
  // wide rear arches, spoiler, side pipes, twin stripes.
  const g = new THREE.Group();
  const W = 1.96, L = 4.35, clear = 0.26, h = 0.56, belt = clear + h, roof = 1.3, r = 0.38;
  chassis(g, { L, W, clear, h, color: K.player, r, axles: [-1.38, 1.4] });
  B(g, W + 0.16, 0.1, r * 2.7, K.player, 0, 0.12 + r * 1.35 + 0.02, 1.4);
  B(g, W - 0.5, 0.12, 1.5, K.player, 0, belt, -1.25);
  B(g, 0.56, 0.16, 0.6, K.trim, 0, belt + 0.12, -1.05);
  B(g, 0.46, 0.08, 0.04, K.chrome, 0, belt + 0.18, -1.36);
  cabin(g, { W, belt, roof, zf: -0.4, zt1: 0.1, zt2: 0.8, zb: 1.45, color: K.player });
  doorsAndMirrors(g, { W, clear, belt, seams: [-0.38, 0.95], handles: [0.75], mirrorZ: -0.28, color: K.player });
  ends(g, { W, L, clear, h, bumper: K.chrome, lightW: 0.3 });
  B(g, W - 0.1, 0.06, 0.34, K.trim, 0, belt + 0.36, 1.92);
  for (const x of [-0.7, 0.7]) B(g, 0.08, 0.36, 0.12, K.trim, x, belt, 1.92);
  for (const s of [-1, 1]) {
    const e = add(g, new THREE.CylinderGeometry(0.07, 0.07, 1.1, 6), K.chrome, s * (W / 2 + 0.06), clear + 0.04, 0.3);
    e.rotation.x = Math.PI / 2;
  }
  for (const x of [-0.25, 0.25]) {
    B(g, 0.2, 0.012, 1.45, K.white, x, belt + 0.12, -1.25);
    B(g, 0.2, 0.012, 0.72, K.white, x, roof + 0.025, 0.45);
    B(g, 0.2, 0.012, 0.8, K.white, x, belt, 1.75);
  }
  bakeVehicle(g);
  return scaled(g);
}
export function policeCar() {
  const s = sedanShell(K.trim, { cabin: K.white, frame: K.white, bumper: K.trim, mirror: K.trim, rim: 0x9da1a8 });
  const g = s.g;
  // Classic black-and-white patrol car: black hood, trunk and lower body,
  // white doors (front and rear, full height to the window line) and a
  // white roof (the cabin), so it reads as police from far away.
  for (const side of [-1, 1]) {
    B(g, 0.07, s.h - 0.02, 1.95, K.white, side * (s.W / 2 + 0.035), s.clear + 0.02, 0.175);
    B(g, 0.05, 0.1, 1.95, K.white, side * (s.W / 2 + 0.02), s.belt - 0.06, 0.175);
    const star = add(g, new THREE.CylinderGeometry(0.17, 0.17, 0.02, 5), K.yellow, side * (s.W / 2 + 0.08), s.belt - 0.28, -0.3);
    star.rotation.z = Math.PI / 2;
  }
  const lb = G(g, 0, s.roof + 0.04, 0.15);
  for (const x of [-0.55, 0.55]) B(lb, 0.12, 0.06, 0.3, K.trim, x, 0, 0);
  B(lb, 1.4, 0.08, 0.36, K.trim, 0, 0.06, 0);
  // Separate (unshared) lens materials: the renderer blinks them.
  const red = new THREE.Mesh(boxGeo(0.56, 0.16, 0.32), new THREE.MeshStandardMaterial({ color: 0xff2a3c, emissive: 0xff2040, emissiveIntensity: 0.9, flatShading: true }));
  red.position.set(-0.4, 0.22, 0);
  const blue = new THREE.Mesh(boxGeo(0.56, 0.16, 0.32), new THREE.MeshStandardMaterial({ color: 0x2a6dff, emissive: 0x2a60ff, emissiveIntensity: 0.9, flatShading: true }));
  blue.position.set(0.4, 0.22, 0);
  lb.add(red, blue);
  red.castShadow = blue.castShadow = true;
  B(lb, 0.22, 0.12, 0.3, K.white, 0, 0.14, 0);
  const zf = -s.L / 2 - 0.2;
  for (const x of [-0.42, 0.42]) B(g, 0.08, 0.62, 0.08, K.trim, x, s.clear - 0.2, zf - 0.1);
  for (const y of [0.18, 0.42]) B(g, 1.0, 0.07, 0.08, K.trim, 0, s.clear + y - 0.2, zf - 0.1);
  B(g, 0.14, 0.14, 0.2, K.chrome, -s.W / 2 - 0.05, s.belt + 0.1, -0.68);
  add(g, new THREE.CylinderGeometry(0.01, 0.015, 0.8, 4), K.trim, 0.5, s.roof + 0.4, 0.7);
  bakeVehicle(g, [red, blue]);
  const out = scaled(g);
  out.userData.red = red;
  out.userData.blue = blue;
  return out;
}
// TARGET HUNT target: a bright yellow getaway sedan with two black racing
// stripes over the bonnet, roof and boot, black bumpers and a roof rack
// with bags, so it reads at once from the chase camera.
export function targetCar() {
  const s = sedanShell(K.yellow, { cabin: K.yellow, frame: K.trim, bumper: K.trim, mirror: K.trim, rim: 0x2a292e });
  const g = s.g;
  for (const x of [-0.28, 0.28]) {
    B(g, 0.24, 0.014, 1.05, K.trim, x, s.belt + 0.005, -1.55);
    B(g, 0.24, 0.014, 0.95, K.trim, x, s.roof + 0.01, 0.3);
    B(g, 0.24, 0.014, 0.8, K.trim, x, s.belt + 0.005, 1.7);
  }
  const rack = G(g, 0, s.roof + 0.02, 0.3);
  for (const z of [-0.4, 0.4]) B(rack, 1.3, 0.05, 0.06, K.trim, 0, 0.05, z);
  B(rack, 0.62, 0.3, 0.55, 0x3a6b3a, -0.25, 0.1, 0);
  B(rack, 0.42, 0.24, 0.45, 0x6b4a2a, 0.33, 0.1, -0.05);
  bakeVehicle(g);
  return scaled(g);
}
// Civilian sedan as one coloured geometry: the body is white so an
// instance colour paints it; glass, tyres and trim stay dark.
export function civilianCarGeometry() {
  const s = sedanShell(0xffffff, { rim: 0x9da1a8, bumper: K.trim });
  s.g.scale.setScalar(CAR_SCALE);
  const wrap = new THREE.Group();
  wrap.add(s.g);
  return coloredGeometry(wrap);
}

// -------------------------------------------------------------- buildings --
const WALLS = [K.red, K.blue, K.yellow, K.green, K.orange, K.brick, K.cream, K.teal, K.amber];
export const WALL_COLORS = WALLS;
const TRIMS = { [K.cream]: 0x9e8f78, [K.yellow]: 0xb5651d };
// Window: frame bars standing 0.22 m off the wall with the glass behind
// them, a lintel and a sill (5 boxes).
function windowAt(p, x, y, z, w, h, frame) {
  const g = G(p, x, y, z);
  const fd = 0.22,
    bar = 0.12;
  B(g, w + 2 * bar + 0.2, 0.14, fd + 0.06, frame, 0, h / 2, (fd + 0.06) / 2); // lintel / top
  B(g, w + 2 * bar + 0.2, 0.12, fd + 0.14, frame, 0, -h / 2 - 0.12, (fd + 0.14) / 2); // sill / bottom
  B(g, bar, h, fd, frame, -w / 2 - bar / 2, -h / 2, fd / 2);
  B(g, bar, h, fd, frame, w / 2 + bar / 2, -h / 2, fd / 2);
  B(g, w, h, 0.03, K.glass, 0, -h / 2, 0.015);
}
// Band round the walls (4 boxes; ends meet, no overlap).
function band(p, w, d, y, h, out, c) {
  B(p, w + 2 * out, h, out, c, 0, y, d / 2 + out / 2);
  B(p, w + 2 * out, h, out, c, 0, y, -d / 2 - out / 2);
  B(p, out, h, d, c, w / 2 + out / 2, y, 0);
  B(p, out, h, d, c, -w / 2 - out / 2, y, 0);
}
// A building on the game's footprint (w x d, body height h, standing on
// the 0.4 m pavement). `outward`: signs of the faces that look onto streets
// ([sx, sz]); the ground floor there is a shopfront. Ground-floor details
// stand at most 0.08 m off the wall and windows start on the first floor,
// so street props 0.7 m from the wall never touch the facade.
export function buildingGroup(b, seed, outward) {
  const g = new THREE.Group();
  const wall = WALLS[seed % WALLS.length];
  const trim = TRIMS[wall] ?? K.cream;
  const frame = seed % 2 ? K.white : K.cream;
  const base = 0.4,
    GF = 3.4,
    FH = 3.0;
  const top = base + b.h;
  B(g, b.w, b.h, b.d, wall, 0, base, 0);
  // Ground floor: plinth band, shopfronts on street faces, plain elsewhere.
  band(g, b.w, b.d, base, 0.5, 0.05, 0x55535c);
  band(g, b.w, b.d, base + GF, 0.22, 0.12, trim);
  const shopColors = [K.red, K.blue, K.green, K.yellow, K.orange];
  // b.street (generated cities): which faces front a street, [+z, -z,
  // +x, -x]; otherwise the faces pointing away from the block centre.
  const sf = b.street;
  const faces = [
    { ry: 0, span: b.w, half: b.d / 2, street: sf ? sf[0] : outward[1] > 0 },
    { ry: Math.PI, span: b.w, half: b.d / 2, street: sf ? sf[1] : outward[1] < 0 },
    { ry: Math.PI / 2, span: b.d, half: b.w / 2, street: sf ? sf[2] : outward[0] > 0 },
    { ry: -Math.PI / 2, span: b.d, half: b.w / 2, street: sf ? sf[3] : outward[0] < 0 },
  ];
  const floors = Math.max(0, Math.floor((b.h - GF - 0.6) / FH));
  // (A narrow body, 4 m or less: one window a floor on a face under 3.2 m,
  // no roof plant; night.js lights the same windows.)
  const narrow = Math.min(b.w, b.d) <= 4;
  faces.forEach((f, k) => {
    const fg = G(g, 0, 0, 0, f.ry);
    const wxs = narrow && f.span < 3.2 ? [0] : [-f.span / 4, f.span / 4];
    if (f.street) {
      const sc = shopColors[(seed + k) % shopColors.length];
      B(fg, f.span - 1.2, 2.2, 0.03, K.glass, -0.3, base + 0.5, f.half + 0.015);
      for (const mx of [-f.span / 2 + 0.6, -0.3 - (f.span - 1.2) / 6, -0.3 + (f.span - 1.2) / 6])
        B(fg, 0.08, 2.2, 0.06, K.trim, mx, base + 0.5, f.half + 0.03);
      B(fg, 0.9, 2.3, 0.04, K.trim, f.span / 2 - 0.85, base + 0.5, f.half + 0.02);
      B(fg, f.span - 0.4, 0.5, 0.08, sc, 0, base + 2.75, f.half + 0.04); // sign band
      B(fg, f.span * 0.4, 0.18, 0.02, K.white, 0, base + 2.91, f.half + 0.09); // lettering strip
    } else {
      // Plain lower floor: two small windows set into the wall (flush).
      for (const wx of wxs) B(fg, 1.0, 1.2, 0.03, K.glass, wx, base + 1.4, f.half + 0.015);
    }
    // Upper floors: two recessed windows a floor, balconies from the 2nd.
    for (let fl = 0; fl < floors; fl++) {
      const y = base + GF + 0.22 + fl * FH + FH * 0.5;
      for (const wx of wxs) {
        windowAt(fg, wx, y, f.half, 1.0, 1.4, frame);
        if (fl >= 1 && seed % 3 === 0 && f.street) {
          const bx = wx, by = y - 0.7 - 0.24 - 0.12;
          B(fg, 1.9, 0.12, 0.8, frame, bx, by, f.half + 0.4);
          for (let r = 0; r <= 5; r++) B(fg, 0.05, 0.65, 0.05, frame, bx - 0.9 + r * 0.36, by + 0.12, f.half + 0.77);
          B(fg, 1.9, 0.06, 0.06, frame, bx, by + 0.77, f.half + 0.77);
        }
      }
      if (fl < floors - 1) band(g, b.w, b.d, base + GF + 0.22 + (fl + 1) * FH - 0.08, 0.12, 0.08, trim);
    }
  });
  // Roof: low buildings may get a hip roof, the rest a cornice + parapet
  // with plant on top.
  if (b.h <= 9 && seed % 3 === 1) {
    band(g, b.w, b.d, top, 0.25, 0.2, trim);
    frustum(g, b.w + 0.5, b.d + 0.5, 2.2, 0.25, [K.teal, K.red, 0x6a4a3a][seed % 3], 0, top + 0.25, 0);
  } else {
    band(g, b.w, b.d, top - 0.35, 0.35, 0.22, trim);
    // Parapet: front/back full width, sides between them (no overlap).
    B(g, b.w, 0.5, 0.2, trim, 0, top, b.d / 2 - 0.1);
    B(g, b.w, 0.5, 0.2, trim, 0, top, -b.d / 2 + 0.1);
    B(g, 0.2, 0.5, b.d - 0.4, trim, b.w / 2 - 0.1, top, 0);
    B(g, 0.2, 0.5, b.d - 0.4, trim, -b.w / 2 + 0.1, top, 0);
    if (narrow) return g;
    B(g, 1.4, 0.8, 1.0, 0xc5c0c8, -1.3, top, -1.2);
    B(g, 0.8, 0.6, 0.8, 0x8f8a94, 1.4, top, 1.2);
    if (seed % 4 === 0) {
      cyl(g, 0.8, 0.8, 1.4, 0x9fb3c7, 1.2, top + 0.6, -1.4, 8);
      for (const a of [-0.55, 0.55]) B(g, 0.08, 0.6, 0.08, K.metal, 1.2 + a, top, -1.4);
    }
  }
  return g;
}

// ------------------------------------------------------------- park kit --
export function parkBench(p, x, z, ry, len = 2.6) {
  const pb = G(p, x, 0, z, ry);
  for (const s of [-len / 2 + 0.1, len / 2 - 0.1]) {
    B(pb, 0.08, 0.45, 0.55, 0x1f3a2a, s, 0, 0);
    B(pb, 0.08, 0.5, 0.08, 0x1f3a2a, s, 0.45, 0.25);
    B(pb, 0.08, 0.06, 0.5, 0x1f3a2a, s, 0.68, 0);
  }
  for (let i = 0; i < 3; i++) B(pb, len, 0.05, 0.14, 0xb5703a, 0, 0.45, -0.18 + i * 0.17);
  for (let i = 0; i < 2; i++) B(pb, len, 0.12, 0.04, 0xb5703a, 0, 0.62 + i * 0.2, 0.3);
  return pb;
}

// ------------------------------------------------- historic harbour town --
// PORT CITY's old town (b.style === "historic"): narrow plastered houses in
// soft colours, dark timber framing on the upper floors of some, shutters,
// a stone ground floor with a door and, on street faces, a shop window
// under a striped awning; a steep gabled roof in terracotta, red, slate,
// green or blue, its ridge along the longer side, a chimney. Warehouses
// (b.warehouse) are timber: plank walls, battens, a big loading door, a
// dark gabled roof. Same footprint and height rules as buildingGroup (the
// body stands on the 0.4 m pavement, nothing past 0.08 m off a wall on the
// ground floor except the awning, which is above 2.6 m).
const PLASTER = [0xf2e6cf, 0xe9c98f, 0xe7b3a0, 0xb9d3de, 0xf6f1e6, 0xc9d6b4, 0xe2a46f, 0xd7c2e0];
const ROOFS = [0xb5482e, 0x9e2f25, 0x4b5563, 0x3f6b4a, 0x2f4f7a, 0xc8642e];
const TIMBER = 0x4a3426, STONE = 0x9c8f7e, SHUTTERS = [0x2f6b4f, 0x2f4f7a, 0x8a2f2a, 0x5a6b3a];
const AWNINGS = [[0xd62f2a, 0xf6f1e6], [0x2f6b4f, 0xf6f1e6], [0x2f4f7a, 0xf2e6cf], [0xe0a020, 0xf6f1e6], [0x1f8fb0, 0xffffff], [0xe0567a, 0xfff4ec], [0x7a3fa0, 0xf6f1e6], [0xf07a2a, 0xfff7e0]];
// A triangular prism (gable fill) w across, h high, len along x, at y.
function gablePrism(p, w, h, len, c, y, alongX) {
  const hw = w / 2, hl = len / 2;
  const P = (a, b, l) => (alongX ? [l, b, a] : [a, b, l]);
  const tri = [[-hw, 0], [hw, 0], [0, h]];
  const v = [];
  const push = (...pts) => pts.forEach((q) => v.push(...q));
  // Ends.
  push(P(tri[0][0], tri[0][1], hl), P(tri[1][0], tri[1][1], hl), P(tri[2][0], tri[2][1], hl));
  push(P(tri[1][0], tri[1][1], -hl), P(tri[0][0], tri[0][1], -hl), P(tri[2][0], tri[2][1], -hl));
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
  g.computeVertexNormals();
  return add(p, g, c, 0, y, 0);
}
// A tiled roof over a w x d body (ridge along the longer side) at y: tile
// courses down each slope (a lip at the foot of each, the colour varying
// course to course), barrel-tile ribs from ridge to eave, a ridge cap, the
// eaves out past the walls on a fascia board; the gable ends filled.
const TERRACOTTA = [0xb8502f, 0xc0603a, 0xa9462b, 0xc8703e, 0xb5583a, 0x9f4a2e];
const SLATE = [0x4f5258, 0x5a5a5e, 0x46484e];
const halfTube = new Map();
function ridgeTube(p, len, r, c, y) {
  const g = cachedIn(halfTube, `${len}|${r}`, () => {
    const g = new THREE.CylinderGeometry(r, r, len, 6, 1, false, 0, Math.PI);
    g.rotateZ(Math.PI / 2);
    return g;
  });
  return add(p, g, c, 0, y, 0);
}
function shade(hex, f) {
  const c = new THREE.Color(hex);
  c.multiplyScalar(f);
  return c.getHex();
}
function tiledRoof(p, w, d, top, rh, base, gableColor, seed, o = {}) {
  if (w < d) return tiledRoof(G(p, 0, 0, 0, Math.PI / 2), d, w, top, rh, base, gableColor, seed, o);
  const len = w + 0.5, half = d / 2 + 0.5;
  const ang = Math.atan2(rh + 0.25, half), slope = Math.hypot(half, rh + 0.25);
  const K = Math.max(3, Math.round(slope / 0.8)), c = slope / K;
  const ribs = Math.max(4, Math.round(len / 1.05));
  for (const s of [-1, 1]) {
    const sg = new THREE.Group();
    sg.position.set(0, top - 0.25 + (rh + 0.25) / 2, (s * half) / 2);
    sg.rotation.x = s * ang;
    p.add(sg);
    for (let k = 0; k < K; k++) {
      const col = shade(base, [1, 0.94, 1.05, 0.97, 1.02][(k + seed) % 5]);
      const zc = s * (-slope / 2 + c * (k + 0.5));
      // (Each course tipped a little more than the slope: its foot stands
      // proud of the next one down, a step of shade at every course.)
      const m = B(sg, len, 0.14, c + 0.06, col, 0, -0.07, zc);
      m.rotation.x = s * 0.07;
      m.position.y += 0.05;
    }
    if (!o.flat) for (let i = 0; i < ribs; i++) B(sg, 0.12, 0.07, slope, shade(base, [1.08, 1.0, 1.12][(i + seed) % 3]), -len / 2 + (i + 0.5) * (len / ribs), 0.07, 0);
    // Fascia under the eave.
    B(p, len, 0.3, 0.1, o.fascia ?? 0xe9e1cf, 0, top - 0.58, s * (half - 0.08));
  }
  gablePrism(p, d, rh, w, gableColor, top, true);
  // Bargeboards along the gable edges.
  for (const ex of [-1, 1])
    for (const s of [-1, 1]) {
      const m = B(p, 0.12, 0.26, slope, o.fascia ?? 0xe9e1cf, ex * (len / 2 - 0.04), 0, 0);
      m.position.set(ex * (len / 2 - 0.04), top - 0.25 + (rh + 0.25) / 2 + 0.06, (s * half) / 2);
      m.rotation.x = s * ang;
    }
  ridgeTube(p, len + 0.1, 0.2, shade(base, 0.8), top + rh + 0.02);
}
// A hipped roof (environment pass): four slopes to a short ridge, the
// eaves out past the walls, tile courses on the long slopes, a ridge cap.
function hipRoof(p, w, d, top, rh, base, o = {}) {
  if (w < d) return hipRoof(G(p, 0, 0, 0, Math.PI / 2), d, w, top, rh, base, o);
  const A = w / 2 + 0.45, Bz = d / 2 + 0.45, rl = Math.max(0.2, A - Bz), y0 = top - 0.25, y1 = top + rh;
  const v = [];
  const tri = (a, b, c) => v.push(...a, ...b, ...c);
  const q = (a, b, c, e) => (tri(a, b, c), tri(a, c, e));
  q([-A, y0, Bz], [A, y0, Bz], [rl, y1, 0], [-rl, y1, 0]);
  q([A, y0, -Bz], [-A, y0, -Bz], [-rl, y1, 0], [rl, y1, 0]);
  tri([A, y0, Bz], [A, y0, -Bz], [rl, y1, 0]);
  tri([-A, y0, -Bz], [-A, y0, Bz], [-rl, y1, 0]);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
  g.computeVertexNormals();
  add(p, g, base, 0, 0, 0);
  B(p, 2 * A, 0.12, 2 * Bz, o.fascia ?? 0xe9e1cf, 0, y0 - 0.14, 0); // soffit and fascia
  // Tile courses: lips along the long slopes.
  const ang = Math.atan2(y1 - y0, Bz), K = Math.max(3, Math.round(Math.hypot(Bz, y1 - y0) / 0.85));
  for (let k = 1; k < K; k++) {
    const t = k / K, half = A - (A - rl) * t, y = y0 + (y1 - y0) * t, z = Bz * (1 - t);
    for (const s of [-1, 1]) {
      const m = B(p, 2 * half - 0.1, 0.06, 0.12, shade(base, 0.82), 0, y - 0.02, s * z);
      m.rotation.x = s * ang;
    }
  }
  ridgeTube(p, 2 * rl + 0.4, 0.2, shade(base, 0.78), y1 + 0.02);
}
// A flat roof (environment pass): a parapet with a coping in the trim
// colour, a terrace, a stair hut with its own little pitched roof in the
// roof colour, a water tank, pots. `clear`: keep the middle free (a
// rooftop landmark stands there).
function flatRoof(p, w, d, top, roofCol, trim, seed, clear) {
  B(p, w - 0.1, 0.12, d - 0.1, 0xb9ae9a, 0, top, 0); // terrace
  for (const s of [-1, 1]) {
    B(p, w + 0.1, 0.75, 0.3, shade(trim, 0.92), 0, top, s * (d / 2 - 0.1));
    B(p, 0.3, 0.75, d + 0.1, shade(trim, 0.92), s * (w / 2 - 0.1), top, 0);
    B(p, w + 0.3, 0.14, 0.45, roofCol, 0, top + 0.75, s * (d / 2 - 0.1)); // coping, painted
    B(p, 0.45, 0.14, d + 0.3, roofCol, s * (w / 2 - 0.1), top + 0.75, 0);
  }
  const cx = (w / 2 - 1.6) * (seed % 2 ? 1 : -1), cz = (d / 2 - 1.5) * (seed % 3 ? -1 : 1);
  if (Math.min(w, d) >= 5 && !clear) {
    B(p, 2.0, 1.9, 1.8, shade(trim, 0.85), cx, top, cz); // stair hut
    const r = G(p, cx, 0, cz);
    tiledRoof(r, 2.3, 2.1, top + 1.9, 0.7, roofCol, shade(trim, 0.85), seed, { flat: true });
  }
  if (!clear) {
    cyl(p, 0.55, 0.55, 1.1, 0x8a8f96, -cx * 0.5, top + 0.12, -cz * 0.6, 10); // water tank
    for (const k of [0, 1, 2]) {
      cyl(p, 0.22, 0.17, 0.35, 0xa8543a, -cx + (k - 1) * 0.6, top + 0.12, -cz, 7);
      add(p, new THREE.IcosahedronGeometry(0.3, 0), [0x3da04a, 0x2e8b3e, 0xe0367a][(seed + k) % 3], -cx + (k - 1) * 0.6, top + 0.62, -cz);
    }
  }
}
// Dormers on a gabled roof (ridge along the longer side, as tiledRoof):
// a small boxed window on each slope with its own gable.
function dormers(p, w, d, top, rh, roofCol, wall, trim, n) {
  if (w < d) return dormers(G(p, 0, 0, 0, Math.PI / 2), d, w, top, rh, roofCol, wall, trim, n);
  const half = d / 2 + 0.5;
  for (const s of [-1, 1])
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + (w / n) * (i + 0.5), z = s * half * 0.42, y = top - 0.25 + (rh + 0.25) * 0.58 - 0.55;
      const dg = G(p, x, 0, z, s > 0 ? 0 : Math.PI);
      B(dg, 1.3, 1.15, 1.2, wall, 0, y, 0);
      B(dg, 0.8, 0.7, 0.04, K.glass, 0, y + 0.22, 0.61);
      B(dg, 0.95, 0.08, 0.06, trim, 0, y + 0.16, 0.62);
      const rg = G(dg, 0, 0, 0, Math.PI / 2);
      tiledRoof(rg, 1.4, 1.55, y + 1.15, 0.55, roofCol, wall, 3, { flat: true, fascia: trim });
    }
}
function chimney(p, x, z, y, h, c) {
  B(p, 0.8, h, 0.7, c, x, y, z);
  B(p, 1.0, 0.18, 0.9, 0xd9cbb0, x, y + h, z); // cap
  for (const dx of [-0.18, 0.18]) cyl(p, 0.11, 0.13, 0.35, 0xa8543a, x + dx, y + h + 0.18, z, 6);
}
// An arched opening (dark recess) w wide, h to the springing, on a wall at
// local z = zf: the half-round head over it, a stone ring round the head.
const archGeo = new Map();
function arch(p, x, y, zf, w, h, c, ring) {
  const r = w / 2;
  const [a, b] = cachedIn(archGeo, `${r}`, () => {
    const a = new THREE.CylinderGeometry(r, r, 0.05, 10, 1, false, -Math.PI / 2, Math.PI);
    a.rotateX(Math.PI / 2);
    const b = new THREE.CylinderGeometry(r + 0.22, r + 0.22, 0.04, 10, 1, false, -Math.PI / 2, Math.PI);
    b.rotateX(Math.PI / 2);
    return [a, b];
  });
  B(p, w, h, 0.05, c, x, y, zf + 0.025);
  add(p, a, c, x, y + h, zf + 0.03);
  if (ring) {
    add(p, b, ring, x, y + h, zf + 0.012);
    for (const s of [-1, 1]) B(p, 0.22, h, 0.024, ring, x + s * (r + 0.11), y, zf + 0.012);
  }
}
// A framed window: dark glass set back in a light surround, mullions, a
// sill; an arched head on stone walls; shutters on plaster.
function framedWindow(p, x, y, zf, w, h, o) {
  B(p, w, h, 0.03, K.glass, x, y, zf + 0.015);
  const f = o.frame;
  if (!o.rich) {
    // (Faces off the street: a plain surround and a sill.)
    B(p, w + 0.24, h + 0.2, 0.02, f, x, y - 0.1, zf + 0.008);
    B(p, w + 0.3, 0.1, 0.14, o.sill ?? 0xf3ecdc, x, y - 0.12, zf + 0.07);
    if (o.shutter) for (const s of [-1, 1]) B(p, w * 0.5, h, 0.05, o.shutter, x + s * (w * 0.75 + 0.14), y, zf + 0.03);
    return;
  }
  for (const s of [-1, 1]) B(p, 0.14, h + 0.14, 0.07, f, x + s * (w / 2 + 0.07), y - 0.07, zf + 0.035);
  B(p, w + 0.28, 0.14, 0.07, f, x, y + h, zf + 0.035);
  B(p, w + 0.4, 0.1, 0.18, o.sill ?? 0xf3ecdc, x, y - 0.12, zf + 0.09);
  B(p, 0.05, h, 0.05, 0xf3ecdc, x, y, zf + 0.04); // mullion
  if (o.arched) {
    const r = w / 2 + 0.07;
    const [a] = cachedIn(archGeo, `w${r}`, () => {
      const a = new THREE.CylinderGeometry(r, r, 0.07, 8, 1, false, -Math.PI / 2, Math.PI);
      a.rotateX(Math.PI / 2);
      return [a];
    });
    add(p, a, f, x, y + h + 0.07, zf + 0.035);
  }
  if (o.shutter) for (const s of [-1, 1]) {
    B(p, w * 0.5, h, 0.05, o.shutter, x + s * (w * 0.75 + 0.14), y, zf + 0.03);
    B(p, w * 0.5, 0.05, 0.06, shade(o.shutter, 0.75), x + s * (w * 0.75 + 0.14), y + h / 2, zf + 0.035);
  }
  if (o.flowers) {
    B(p, w + 0.1, 0.22, 0.26, 0x7a4a2e, x, y - 0.34, zf + 0.15);
    B(p, w * 0.45, 0.16, 0.2, [0xe8401c, 0xe0367a, 0xf5c01a][(o.flowers | 0) % 3], x - w * 0.22, y - 0.14, zf + 0.15);
    B(p, w * 0.45, 0.14, 0.2, 0x3da04a, x + w * 0.22, y - 0.14, zf + 0.15);
  }
}
// A wrought-iron balcony on a stone slab (above the ground floor only).
function balcony(p, x, y, zf, w) {
  B(p, w, 0.14, 0.75, 0xd9cbb0, x, y, zf + 0.375);
  for (const s of [-1, 1]) B(p, 0.16, 0.22, 0.16, 0xbfb29a, x + s * (w / 2 - 0.3), y - 0.22, zf + 0.2); // brackets
  const IRON = 0x2a2a2c;
  B(p, w, 0.05, 0.05, IRON, x, y + 0.95, zf + 0.72);
  B(p, w, 0.04, 0.04, IRON, x, y + 0.2, zf + 0.72);
  for (let i = 0; i <= Math.round(w / 0.4); i++) B(p, 0.04, 0.8, 0.04, IRON, x - w / 2 + i * (w / Math.round(w / 0.4)), y + 0.14, zf + 0.72);
  for (const s of [-1, 1]) B(p, 0.04, 0.82, 0.7, IRON, x + s * (w / 2 - 0.02), y + 0.14, zf + 0.37);
}
// Quoins: alternating dressed stones up a corner.
function quoins(p, x, y0, y1, zf, c) {
  for (let y = y0, i = 0; y < y1 - 0.3; y += 1.2, i++) B(p, i % 2 ? 0.45 : 0.75, 0.7, 0.05, c, x - Math.sign(x) * (i % 2 ? 0.2 : 0.35), y, zf + 0.025);
}
// Historic town houses (PORT CITY). Facade kind by the seed: plaster with
// shutters, timber framing, dressed stone (arched windows, an arcade), or
// brick with stone dressings; terracotta tile roofs; balconies, window
// boxes, cornices, quoins, a chimney. Special buildings: the rum
// distillery (stone, tall arched windows, a brick stack), the barrel
// store, the boat workshop and the café.
const BRICK = [0xa9553c, 0x9a4a34, 0xb4603f];
const STONES = [0xcdbb98, 0xd8c8a6, 0xc2ae8a];

// PORT CITY's special buildings (environment pass).
// A restaurant built as a ship run aground on the street: a two-tone
// hull on a stone cradle (pointed bow, a square stern with windows), a
// dining saloon on deck, a raised stern castle, a mast with a furled
// sail and pennants, a bowsprit, portholes, a gangway down to the
// pavement. Solid to the game (its footprint), collapses as any house.
const SHIP_HULLS = [[0x2a4f7a, 0xf2e8d2, 0x8a2f2a], [0x6a3a22, 0xe8c070, 0x2f6b4f], [0x1f2a33, 0xd8402a, 0xf2e8d2]];
function shipBuilding(b, seed) {
  const g = new THREE.Group();
  const alongX = b.w >= b.d;
  const f = alongX ? g : G(g, 0, 0, 0, Math.PI / 2);
  const L = (alongX ? b.w : b.d) - 2.4, BW = (alongX ? b.d : b.w) - 0.6, hb = BW / 2;
  const dir = seed % 2 ? 1 : -1; // bow end
  const fr = G(f, 0, 0, 0, dir > 0 ? 0 : Math.PI);
  const [hull, band, trim] = SHIP_HULLS[(b.hull ?? seed) % SHIP_HULLS.length];
  const base = 0.4, keel = base + 0.9, deck = base + 4.4;
  // Cradle: stone blocks and timber chocks.
  for (const x of [-L * 0.32, 0, L * 0.32]) {
    B(fr, 1.3, 0.9, BW * 0.7, STONE, x, base, 0);
    for (const s of [-1, 1]) {
      const c = B(fr, 0.35, 1.8, 0.35, 0x5a3a22, x, base + 0.2, s * hb * 0.75);
      c.rotation.x = -s * 0.45;
    }
  }
  // Hull: a lofted outline (pointed bow, full stern), in three strakes.
  const outline = (k, sx) => {
    const sh = new THREE.Shape();
    const a = -L / 2, bw = hb * k;
    sh.moveTo(a, -bw * 0.86);
    sh.lineTo(L * 0.12, -bw);
    sh.quadraticCurveTo(L * 0.4, -bw * 0.95, L / 2 * sx, 0);
    sh.quadraticCurveTo(L * 0.4, bw * 0.95, L * 0.12, bw);
    sh.lineTo(a, bw * 0.86);
    sh.lineTo(a, -bw * 0.86);
    return sh;
  };
  const strake = (k, sx, y0, h, c) => {
    const geo = new THREE.ExtrudeGeometry(outline(k, sx), { depth: h, bevelEnabled: false, curveSegments: 6 });
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, y0, 0);
    add(fr, geo, c, 0, 0, 0);
  };
  strake(0.72, 0.9, keel - 0.5, 1.0, shade(hull, 0.7)); // bilge
  strake(0.9, 0.96, keel + 0.5, 1.2, hull);
  strake(1.0, 1.0, keel + 1.7, 0.45, band); // wale
  strake(1.0, 1.0, keel + 2.15, 1.35, hull);
  strake(1.03, 1.02, deck - 0.05, 0.22, trim); // cap rail line
  // Portholes along both sides.
  const nP = Math.max(3, Math.floor(L / 2.6));
  for (let i = 0; i < nP; i++) {
    const x = -L / 2 + 1.6 + (i * (L * 0.62 - 1.6)) / Math.max(1, nP - 1);
    for (const s of [-1, 1]) {
      const p = cyl(fr, 0.34, 0.34, 0.16, 0xd8b060, x, 0, s * (hb + 0.0), 10);
      p.rotation.x = Math.PI / 2;
      p.position.set(x, keel + 2.85, s * (hb * 0.995 + 0.04));
      const gl = cyl(fr, 0.24, 0.24, 0.18, 0x9fd8ff, x, 0, 0, 10);
      gl.rotation.x = Math.PI / 2;
      gl.position.set(x, keel + 2.85, s * (hb * 0.995 + 0.06));
    }
  }
  // Deck, bulwark rails with posts.
  const dk = new THREE.ExtrudeGeometry(outline(0.97, 0.98), { depth: 0.12, bevelEnabled: false, curveSegments: 6 });
  dk.rotateX(-Math.PI / 2);
  dk.translate(0, deck + 0.12, 0);
  add(fr, dk, 0xb8875a, 0, 0, 0);
  for (const s of [-1, 1]) {
    B(fr, L * 0.6, 0.12, 0.14, trim, -L * 0.2, deck + 1.05, s * (hb - 0.1));
    for (let i = 0; i <= 8; i++) B(fr, 0.1, 0.9, 0.1, trim, -L / 2 + 0.3 + i * (L * 0.6 - 0.3) / 8, deck + 0.17, s * (hb - 0.1));
    const fwd = B(fr, L * 0.42, 0.12, 0.14, trim, 0, deck + 1.05, 0);
    fwd.rotation.y = s * 0.34;
    fwd.position.set(L * 0.28, deck + 1.05, s * hb * 0.5);
  }
  // Stern: square transom with windows and a lantern.
  B(fr, 0.2, 2.2, BW * 0.86, shade(hull, 0.85), -L / 2 - 0.1, keel + 2.0, 0);
  for (let i = -1; i <= 1; i++) {
    B(fr, 0.06, 0.8, 0.9, 0xffe7a8, -L / 2 - 0.22, keel + 2.6, i * BW * 0.25);
    B(fr, 0.08, 1.0, 1.1, trim, -L / 2 - 0.2, keel + 2.5, i * BW * 0.25);
  }
  // Stern castle (raised), dining saloon amidships with big windows.
  const sc = L * 0.24;
  B(fr, sc, 2.0, BW * 0.86, band, -L / 2 + sc / 2 + 0.1, deck + 0.24, 0);
  B(fr, sc + 0.3, 0.18, BW * 0.9, trim, -L / 2 + sc / 2 + 0.1, deck + 2.24, 0);
  for (const s of [-1, 1]) for (let i = 0; i < 6; i++) B(fr, 0.08, 0.55, 0.08, trim, -L / 2 + 0.3 + i * (sc - 0.2) / 5, deck + 2.42, s * BW * 0.43);
  const sl = L * 0.36, sx = -L / 2 + sc + 0.3 + sl / 2;
  B(fr, sl, 2.5, BW * 0.7, 0xf2e8d2, sx, deck + 0.24, 0);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      B(fr, sl / 3 - 0.6, 1.3, 0.06, K.glass, sx - sl / 3 + i * (sl / 3), deck + 1.0, s * BW * 0.35 + s * 0.02);
      B(fr, sl / 3 - 0.4, 0.12, 0.1, trim, sx - sl / 3 + i * (sl / 3), deck + 0.92, s * BW * 0.35 + s * 0.04);
    }
  }
  B(fr, sl + 0.6, 0.2, BW * 0.78, band, sx, deck + 2.74, 0); // saloon roof
  // Striped awning over the saloon roof terrace.
  const aw = AWNINGS[seed % AWNINGS.length];
  for (let i = 0; i < 6; i++) B(fr, sl / 6, 0.08, BW * 0.66, aw[i % 2], sx - sl / 2 + (i + 0.5) * (sl / 6), deck + 3.9, 0);
  for (const s of [-1, 1]) for (const e of [-1, 1]) B(fr, 0.1, 1.0, 0.1, 0x3e2a1c, sx + e * (sl / 2 - 0.2), deck + 2.94, s * BW * 0.3);
  // Mast, yard with a furled sail, pennants; bowsprit with a jib stay.
  const mx = L * 0.16;
  cyl(fr, 0.2, 0.26, 9.5, 0x6a4424, mx, deck + 0.24, 0, 8);
  const yard = cyl(fr, 0.1, 0.1, BW * 1.1, 0x5a3a22, 0, 0, 0, 6);
  yard.rotation.x = Math.PI / 2;
  yard.position.set(mx, deck + 7.6, 0);
  const furl = cyl(fr, 0.3, 0.3, BW * 0.95, 0xf2ead8, 0, 0, 0, 8);
  furl.rotation.x = Math.PI / 2;
  furl.position.set(mx + 0.15, deck + 7.35, 0);
  B(fr, 0.7, 0.5, 0.3, 0x5a3a22, mx, deck + 8.3, 0); // crow's nest
  const pen = [0xd62f2a, 0xf5c01a, 0x2457c5, 0x2f8f4e, 0xffffff];
  for (let i = 0; i < 7; i++) {
    const t = i / 6;
    const p = B(fr, 0.05, 0.42, 0.34, pen[i % pen.length], mx + (L / 2 - mx) * t, deck + 9.4 - t * 7.2 - 0.4, 0);
    p.rotation.z = 0.3;
  }
  const spr = cyl(fr, 0.1, 0.16, 4.0, 0x6a4424, 0, 0, 0, 6);
  spr.rotation.z = -Math.PI / 2 + 0.28;
  spr.position.set(L / 2 + 0.9, deck + 0.9, 0);
  const stay = cyl(fr, 0.03, 0.03, Math.hypot(L / 2 - mx + 2.2, 7.5), 0x2a2420, 0, 0, 0, 4);
  stay.rotation.z = Math.atan2(L / 2 - mx + 2.2, 7.5);
  stay.position.set((mx + L / 2 + 2.2) / 2, deck + 1.4 + 3.75, 0);
  // Figurehead and name board.
  sphere0(fr, 0.32, 0xd8b060, L / 2 - 0.05, deck - 0.2, 0);
  for (const s of [-1, 1]) B(fr, 2.6, 0.55, 0.06, 0x1a2a44, L * 0.25, deck - 0.75, s * (hb * 0.93 + 0.08));
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) B(fr, 0.32, 0.2, 0.07, 0xf2d27a, L * 0.25 - 0.9 + i * 0.6, deck - 0.6, s * (hb * 0.93 + 0.1));
  // Gangway from the pavement up to the deck (+z side of the frame).
  const gw = G(fr, -L * 0.05, 0, hb + 0.2);
  const ramp = B(gw, 1.2, 0.12, Math.hypot(deck - base, 2.0) + 0.3, 0x8a5a35, 0, 0, 0);
  ramp.rotation.x = Math.atan2(deck - base, 2.0);
  ramp.position.set(0, base + (deck - base) / 2, -0.05);
  for (const s of [-1, 1]) {
    const r = B(gw, 0.06, 0.06, Math.hypot(deck - base, 2.0), trim, s * 0.6, 0, 0);
    r.rotation.x = Math.atan2(deck - base, 2.0);
    r.position.set(s * 0.6, base + (deck - base) / 2 + 0.9, -0.05);
  }
  // Lanterns at the stern and bow.
  for (const x of [-L / 2 + 0.3, L / 2 - 1.5]) {
    cyl(fr, 0.05, 0.05, 1.0, 0x2a2420, x, deck + 2.3, 0, 4);
    B(fr, 0.35, 0.45, 0.35, 0xffd890, x, deck + 3.3, 0, 0, { emissive: 0xffb050 });
  }
  return g;
}
const sphere0 = (p, r, c, x, y, z) => add(p, new THREE.IcosahedronGeometry(r, 1), c, x, y, z);
// A tavern in a giant oak barrel on its side (on a stone plinth): iron
// hoops, staves, a round door with a lamp, little windows, a chimney pipe
// and a hanging tankard sign.
function barrelBuilding(b, seed) {
  const g = new THREE.Group();
  const alongX = b.w >= b.d;
  const f = alongX ? g : G(g, 0, 0, 0, Math.PI / 2);
  const len = (alongX ? b.w : b.d) - 0.8, dep = (alongX ? b.d : b.w);
  const R0 = Math.min((b.h - 0.6) / 2, dep / 2 - 0.4, len * 0.34), base = 0.4;
  const oak = [0xb07a40, 0xa06a36, 0xc08a4a][seed % 3];
  B(f, len + 0.4, 0.6, dep - 0.2, STONE, 0, base, 0);
  const pts = [];
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    pts.push(new THREE.Vector2(R0 * (0.84 + Math.sin(t * Math.PI) * 0.16), -len / 2 + t * len));
  }
  const body = add(f, new THREE.LatheGeometry(pts, 20), oak, 0, 0, 0);
  body.rotation.z = Math.PI / 2;
  body.position.set(0, base + 0.5 + R0 * 0.98, 0);
  const cy = base + 0.5 + R0 * 0.98;
  for (const t of [0.08, 0.3, 0.7, 0.92]) {
    const r = R0 * (0.84 + Math.sin(t * Math.PI) * 0.16) + 0.07;
    const h = cyl(f, r, r, 0.35, 0x3a3a40, 0, 0, 0, 20);
    h.rotation.z = Math.PI / 2;
    h.position.set(-len / 2 + t * len, cy, 0);
  }
  for (let k = 0; k < 14; k++) {
    const th = (k / 14) * Math.PI * 2, r = R0 * 0.99;
    if (Math.sin(th) < -0.6) continue;
    B(f, len * 0.98, 0.06, 0.08, shade(oak, 0.7), 0, cy + Math.sin(th) * r - 0.03, Math.cos(th) * r);
  }
  for (const s of [-1, 1]) {
    // Ends: the heads, a round door at one, a round window at the other.
    const head = cyl(f, R0 * 0.86, R0 * 0.86, 0.12, shade(oak, 0.85), 0, 0, 0, 20);
    head.rotation.z = Math.PI / 2;
    head.position.set(s * len / 2, cy, 0);
    if (s > 0) {
      const door = cyl(f, 0.9, 0.9, 0.1, 0x3e2a1c, 0, 0, 0, 14);
      door.rotation.z = Math.PI / 2;
      door.position.set(len / 2 + 0.08, base + 0.6 + 1.0, 0);
      B(f, 0.1, 1.0, 1.8, 0x3e2a1c, len / 2 + 0.08, base + 0.6, 0);
      B(f, 0.25, 0.35, 0.25, 0xffd890, len / 2 + 0.2, base + 2.9, 1.2, 0, { emissive: 0xffb050 });
    } else {
      const w = cyl(f, 0.6, 0.6, 0.1, 0xffe7a8, 0, 0, 0, 12);
      w.rotation.z = Math.PI / 2;
      w.position.set(-len / 2 - 0.08, cy + 0.4, 0);
    }
  }
  // Side windows, the chimney pipe, a tankard sign on a bracket.
  for (const z of [-1, 1]) for (const x of [-len * 0.2, len * 0.2]) B(f, 1.0, 0.9, 0.1, 0xffe7a8, x, cy - 0.6, z * (R0 * 0.97));
  cyl(f, 0.22, 0.22, 1.8, 0x3a3a40, -len * 0.25, cy + R0 * 0.9, 0, 8);
  cyl(f, 0.32, 0.22, 0.3, 0x3a3a40, -len * 0.25, cy + R0 * 0.9 + 1.8, 0, 8);
  B(f, 1.4, 0.1, 0.1, 0x2a2420, len / 2 - 0.2, cy + 0.6, dep / 2 - 0.6);
  cyl(f, 0.32, 0.28, 0.7, 0xd8b060, len / 2 + 0.3, cy - 0.3, dep / 2 - 0.6, 8);
  return g;
}
export function historicGroup(b, seed) {
  if (b.special === "ship") return shipBuilding(b, seed);
  if (b.special === "barrel") return barrelBuilding(b, seed);
  const g = new THREE.Group();
  const base = 0.4, top = base + b.h;
  const alongX = b.w >= b.d;
  const roofBase = TERRACOTTA[(seed >> 1) % TERRACOTTA.length];
  // A narrow body (1.6-4 m: a market arcade on a small block, a shed or a
  // house a passage split): the same facade, its details fitted to the
  // narrow faces (no detail wider than its face, none past the roof).
  const narrow = Math.min(b.w, b.d) <= 4;
  if (b.warehouse) {
    // Timber store: plank walls with battens on a stone base, a hayloft
    // door and hoist beam on the gable, big loading doors.
    const wood = [0x7a5232, 0x8a5a35, 0x6b4a2e, 0x94653c][seed % 4];
    B(g, b.w, b.h, b.d, wood, 0, base, 0);
    B(g, b.w + 0.1, 0.9, b.d + 0.1, STONE, 0, base, 0);
    const faces = [
      { ry: 0, span: b.w, half: b.d / 2 },
      { ry: Math.PI, span: b.w, half: b.d / 2 },
      { ry: Math.PI / 2, span: b.d, half: b.w / 2 },
      { ry: -Math.PI / 2, span: b.d, half: b.w / 2 },
    ];
    faces.forEach((f, k) => {
      const fg = G(g, 0, 0, 0, f.ry);
      const n = Math.max(2, Math.round(f.span / 1.6));
      for (let i = 0; i <= n; i++) B(fg, 0.12, b.h - 0.9, 0.05, shade(wood, 0.7), -f.span / 2 + (i * f.span) / n, base + 0.9, f.half + 0.025);
      for (const s of [-1, 1]) B(fg, 0.3, b.h, 0.07, 0x3e2a1c, s * (f.span / 2 - 0.15), base, f.half + 0.035); // corner posts
      B(fg, f.span, 0.22, 0.07, 0x3e2a1c, 0, base + b.h * 0.55, f.half + 0.035);
      if (k < 2 || f.span > 9) {
        const dw = Math.min(b.barrelStore || b.workshop ? 5 : 4.2, f.span * 0.45);
        if (b.barrelStore || b.workshop) arch(fg, 0, base + 0.02, f.half, dw, 2.4, 0x241a12, 0xb7a684);
        else {
          B(fg, dw, 3.4, 0.05, 0x5a3a22, 0, base + 0.05, f.half + 0.025);
          for (const s of [-1, 1]) { const x = B(fg, 0.12, Math.hypot(dw / 2, 3.2), 0.06, 0x3e2a1c, s * dw / 4, base + 0.15, f.half + 0.055); x.rotation.z = s * Math.atan2(dw / 2, 3.2); }
        }
        if (!narrow || f.span > 4.6) for (const s of [-1, 1]) framedWindow(fg, s * f.span / 3.2, base + b.h * 0.62, f.half, 1.0, 0.9, { frame: 0x3e2a1c, sill: 0x3e2a1c });
        else if (f.span >= 1.5) framedWindow(fg, 0, base + b.h * 0.62, f.half, Math.min(1.0, f.span - 0.7), 0.9, { frame: 0x3e2a1c, sill: 0x3e2a1c }); // (one, over the door)
      }
      if (k >= 2 && f.span <= 9 && b.h > 5) {
        // Gable end: the hayloft door and a hoist beam with its block.
        B(fg, 1.4, 1.6, 0.05, 0x3e2a1c, 0, top - 1.9, f.half + 0.025);
        B(fg, 0.25, 0.25, 1.2, 0x3e2a1c, 0, top - 0.2, f.half + 0.6);
        B(fg, 0.04, 1.4, 0.04, 0x2a2420, 0, top - 1.6, f.half + 1.1);
      }
    });
    if (b.barrelStore) for (let i = 0; i < 3; i++) B(g, 0.9, 0.4, 0.3, 0xd8c49a, (i - 1) * 1.2, top - 1.6, (alongX ? b.d / 2 : 0) + 0.06); // painted board
    tiledRoof(g, b.w, b.d, top, Math.min(b.w, b.d) * 0.3, b.look?.roofColor ?? (b.workshop ? SLATE[seed % 3] : shade(roofBase, 0.85)), wood, seed, { fascia: 0x3e2a1c });
    return g;
  }
  // Facade kind.
  // (Environment pass: the town's palette, drawn in the generator -
  // world/port-style.js - when the building carries one.)
  const look = b.look || {};
  const kind = look.facade ?? (b.distillery ? "stone" : b.cafe ? "plaster" : ["plaster", "timber", "stone", "brick", "plaster"][seed % 5]);
  const wall = kind === "stone" ? STONES[seed % 3] : kind === "brick" ? BRICK[seed % 3] : look.wallColor ?? PLASTER[seed % PLASTER.length];
  const shutter = look.shutter ?? SHUTTERS[(seed >> 3) % SHUTTERS.length];
  const frame = kind === "brick" || kind === "stone" ? look.trim ?? 0xe9e1cf : kind === "timber" ? TIMBER : look.trim ?? 0xf3ecdc;
  const GF = 3.2, FH = 2.9;
  B(g, b.w, b.h, b.d, wall, 0, base, 0);
  // The ground floor: dressed stone (a plinth on stone houses).
  B(g, b.w + 0.06, kind === "stone" ? 0.6 : GF, b.d + 0.06, kind === "stone" ? shade(wall, 0.82) : STONE, 0, base, 0);
  band(g, b.w, b.d, base + GF, 0.22, 0.12, kind === "timber" ? TIMBER : 0xe2d6bc); // string course
  band(g, b.w, b.d, top - 0.32, 0.3, 0.16, kind === "timber" ? TIMBER : 0xe9e1cf); // cornice
  const floors = Math.max(1, Math.floor((b.h - GF - 0.3) / FH));
  const sf = b.street || [true, true, true, true];
  const faces = [
    { ry: 0, span: b.w, half: b.d / 2, street: sf[0] },
    { ry: Math.PI, span: b.w, half: b.d / 2, street: sf[1] },
    { ry: Math.PI / 2, span: b.d, half: b.w / 2, street: sf[2] },
    { ry: -Math.PI / 2, span: b.d, half: b.w / 2, street: sf[3] },
  ];
  let balconies = 0;
  faces.forEach((f, k) => {
    const fg = G(g, 0, 0, 0, f.ry);
    const nWin = Math.max(1, Math.min(3, Math.floor((f.span - 0.8) / 3.2)));
    const wxs = Array.from({ length: nWin }, (_, i) => (nWin === 1 ? 0 : -f.span / 2 + (f.span / nWin) * (i + 0.5)));
    // (Narrow faces: windows without shutters below 2.4 m, none below 1.5 m.)
    const winOK = !narrow || f.span >= 1.5, shut = !narrow || f.span >= 2.4;
    if (kind !== "timber" && f.street && winOK) for (const s of [-1, 1]) quoins(fg, s * (f.span / 2 - 0.02), base + (kind === "stone" ? 0.6 : GF + 0.22), top - 0.32, f.half, kind === "brick" ? 0xd8c8a6 : shade(wall, 1.1));
    if (kind === "stone" && f.street) for (let y = base + 1.2; y < top - 0.6; y += 1.2) B(fg, f.span - 0.1, 0.035, 0.02, shade(wall, 0.86), 0, y, f.half + 0.01); // ashlar courses
    // Ground floor.
    if (f.street && b.distillery) {
      arch(fg, 0, base + 0.02, f.half, Math.min(3.2, f.span * 0.3), 2.6, 0x241a12, 0xe2d6bc); // the cart arch
      for (const s of [-1, 1]) if (f.span > 7) framedWindow(fg, s * f.span / 3, base + 1.0, f.half, 1.1, 1.6, { frame, arched: true, rich: true });
    } else if (f.street && winOK) {
      const aw = b.cafe ? [0x127a78, 0xf6f1e6] : AWNINGS[((look.awning ?? seed) + k) % AWNINGS.length];
      // Door (recessed, a fanlight over it) and the shop window. (A narrow
      // face: the door in the middle under the awning, no shop window.)
      const slim = narrow && f.span < 4.4;
      const dx = slim ? 0 : f.span / 2 - 1.1, dw = slim ? Math.min(1.2, f.span - 0.4) : 1.2;
      B(fg, dw, 2.3, 0.04, 0x5a3a26, dx, base, f.half + 0.02);
      B(fg, dw - 0.2, 2.1, 0.05, 0x6b4630, dx, base, f.half + 0.03);
      B(fg, dw - 0.2, 0.35, 0.05, K.glass, dx, base + 2.15, f.half + 0.035);
      if (slim) {
        // (No shop window beside the door.)
      } else if (kind === "stone" || kind === "brick") {
        // An arcade of arched shop windows.
        const n = Math.max(1, Math.floor((f.span - 2.6) / 2.6));
        for (let i = 0; i < n; i++) arch(fg, -f.span / 2 + 0.3 + (f.span - 2.6) / n * (i + 0.5), base + 0.5, f.half, 1.7, 1.6, K.glass, 0xe2d6bc);
      } else {
        const sw = Math.max(1.4, f.span - 3.4);
        B(fg, sw, 1.7, 0.04, K.glass, -0.6, base + 0.7, f.half + 0.02);
        B(fg, sw + 0.3, 0.12, 0.08, TIMBER, -0.6, base + 2.4, f.half + 0.04);
        for (let i = 1; i < Math.round(sw / 0.9); i++) B(fg, 0.05, 1.7, 0.05, 0xf3ecdc, -0.6 - sw / 2 + i * (sw / Math.round(sw / 0.9)), base + 0.7, f.half + 0.03);
      }
      const sw = slim ? f.span - 0.5 : Math.max(1.4, f.span - 3.4), ax = slim ? 0 : -0.6;
      const stripes = Math.max(2, Math.round(sw / 0.95));
      for (let i = 0; i < stripes; i++) {
        const m = B(fg, sw / stripes, 0.06, 1.3, i % 2 ? aw[1] : aw[0], ax - sw / 2 + (i + 0.5) * (sw / stripes), base + 2.75, f.half + 0.6);
        m.rotation.x = 0.38;
      }
      for (let i = 0; i < stripes; i++) B(fg, sw / stripes, 0.2, 0.03, i % 2 ? aw[0] : aw[1], ax - sw / 2 + (i + 0.5) * (sw / stripes), base + 2.38, f.half + 1.2); // valance
    } else if (!b.street) for (const wx of wxs) framedWindow(fg, wx, base + 1.0, f.half, 0.9, 1.1, { frame, shutter: kind === "plaster" ? shutter : null, arched: kind === "stone" });
    // Upper floors. (A face on no street backs onto a neighbour or a
    // yard: a plain wall with a single window a floor.)
    if (!f.street && b.street) {
      for (let fl = 0; fl < floors; fl++) {
        const y = base + GF + 0.22 + fl * FH;
        if (y + FH > top + 0.01 || !winOK) break;
        framedWindow(fg, 0, y + 0.7, f.half, 0.9, 1.3, { frame, shutter: kind === "plaster" && shut ? shutter : null });
      }
      return;
    }
    for (let fl = 0; fl < floors; fl++) {
      const y = base + GF + 0.22 + fl * FH;
      if (y + FH > top + 0.01 || !winOK) break;
      const tall = b.distillery;
      const withBalcony = f.street && fl === 0 && !b.distillery && kind !== "timber" && (seed + k) % 3 === 0 && f.span > 5 && balconies < 2;
      if (withBalcony) {
        balconies++;
        balcony(fg, 0, y - 0.05, f.half, Math.min(f.span - 1.2, 3.6));
      }
      for (const [i, wx] of wxs.entries()) {
        const door = withBalcony && Math.abs(wx) < 1.8;
        framedWindow(fg, wx, y + (door ? 0.1 : 0.7), f.half, tall ? 1.1 : 0.95, tall ? 2.1 : door ? 2.1 : 1.35, { frame, rich: f.street, shutter: (kind === "plaster" || kind === "timber") && shut ? shutter : null, arched: (kind === "stone" || tall) && f.street, flowers: f.street && kind === "plaster" && (seed + i + fl) % 3 === 0 && !door ? seed + i : 0 });
      }
      if (kind !== "timber") B(fg, f.span, 0.1, 0.1, 0xe2d6bc, 0, y + FH - 0.25, f.half + 0.05); // ledge
      if (kind === "timber") {
        const posts = [-f.span / 2 + 0.12, f.span / 2 - 0.12, ...wxs.flatMap((wx) => [wx - 0.95, wx + 0.95]).filter((px) => !narrow || Math.abs(px) < f.span / 2 - 0.3)];
        for (const px of posts) B(fg, 0.2, FH, 0.07, TIMBER, px, y, f.half + 0.035);
        B(fg, f.span, 0.18, 0.07, TIMBER, 0, y + FH - 0.18, f.half + 0.035);
        for (let i = 0; i < wxs.length - 1; i++) {
          const mx = (wxs[i] + wxs[i + 1]) / 2, br = B(fg, 0.16, Math.hypot(FH * 0.8, 1.0), 0.06, TIMBER, mx, y + 0.1, f.half + 0.04);
          br.rotation.z = (seed + i) % 2 ? 0.45 : -0.45;
        }
      }
    }
  });
  // Tile roof, chimney (the distillery: a tall brick stack).
  // (A narrow body: a lower ridge, 0.6 of its width, 0.8-2 m.)
  const span = Math.min(b.w, b.d), rh = narrow ? Math.min(2.0, Math.max(0.8, span * 0.6)) : Math.max(2.0, span * 0.42);
  const roofCol = look.roofColor ?? roofBase, fascia = kind === "timber" ? TIMBER : look.trim ?? 0xe9e1cf;
  const shape = look.shape ?? "gable";
  if (shape === "flat") {
    flatRoof(g, b.w, b.d, top, roofCol, look.trim ?? 0xe9e1cf, seed, !!b.landmark || narrow);
    return g;
  }
  if (shape === "hip") hipRoof(g, b.w, b.d, top, rh * 0.85, roofCol, { fascia });
  else {
    tiledRoof(g, b.w, b.d, top, rh, roofCol, wall, seed, { fascia });
    if (look.dormers && !narrow) dormers(g, b.w, b.d, top, rh, roofCol, kind === "brick" || kind === "stone" ? wall : look.wallColor ?? wall, fascia, Math.max(1, Math.min(3, Math.floor(Math.max(b.w, b.d) / 4.5))));
  }
  const cx = alongX ? b.w * 0.25 * (seed % 2 ? 1 : -1) : 0, cz = alongX ? 0 : b.d * 0.25 * (seed % 2 ? 1 : -1);
  // (No chimney on a body under 2 m; on a narrow one it stays over it.)
  if (narrow && span < 2) return g;
  const off = narrow ? Math.max(0, Math.min(0.6, span / 2 - 0.45)) : 0.6;
  if (look.chimneys === 2) chimney(g, -cx - (alongX ? 0 : off), -cz - (alongX ? off : 0), top + rh * 0.3, rh * 0.7 + 0.9, kind === "brick" ? 0x8a4434 : 0xb8a58a);
  if (b.distillery) {
    cyl(g, 0.7, 0.9, rh + 6, 0x9a4a34, -cx + (alongX ? 0 : 1.2), top, -cz + (alongX ? 1.2 : 0), 10);
    cyl(g, 0.85, 0.85, 0.4, 0x6e3424, -cx + (alongX ? 0 : 1.2), top + rh + 5.6, -cz + (alongX ? 1.2 : 0), 10);
  }
  chimney(g, cx + (alongX ? 0 : off), cz + (alongX ? off : 0), top + rh * 0.35, rh * 0.65 + 0.9, kind === "brick" ? 0x8a4434 : 0x9a6a54);
  return g;
}

// DESERT MINE: western buildings (style "western"). The front (b.front:
// 0 +z, 1 -z, 2 +x, 3 -x) faces the street; everything stays inside the
// footprint (the porch too), so the collision box is the building.
//   shop / saloon / hotel   a gabled timber body behind a tall square
//                           false front with a cornice and a sign board, a
//                           boardwalk porch on posts (a balcony above it on
//                           the saloon and the hotel)
//   bank                    brick, flat roof behind a corniced parapet
//   house                   a cabin: plank walls, a gable across, a porch,
//                           a stone chimney
//   warehouse               weathered vertical planks, rust corrugated gable
//                           roof, a big sliding door and a loading dock
//   mill                    the ore mill: a tall barn, a stepped lean-to, a
//                           stack, rust roofs
const W_WOOD = [0x8a6a4a, 0x7a5a3c, 0x9c7a55, 0x6e5038, 0x85603e];
const W_PAINT = [0xb5543c, 0x4f7f7a, 0xd8c49a, 0xc59a3c, 0x7c8a6a, 0x9a6b4a];
const W_RUST = [0x9a4a2a, 0x8a3f24, 0xa85a30, 0x7e3a22];
const W_TRIM = 0xefe6d2, W_DARK = 0x4a3426, W_GLASS = 0x2c3a44, W_STONE = 0x9a8a78;
function wRoofZ(p0, W, Dl, top, rh, color, z0 = 0, ridges = false) {
  // A gable with its ridge along z (front to back).
  const p = G(p0, 0, 0, z0);
  const half = W / 2 + 0.35, ang = Math.atan2(rh, half), slope = Math.hypot(half, rh);
  for (const s of [-1, 1]) {
    const g = new THREE.Group();
    g.position.set((s * half) / 2, top + rh / 2, 0);
    g.rotation.z = -s * ang;
    p.add(g);
    B(g, slope, 0.18, Dl + 0.5, color, 0, -0.09, 0);
    if (ridges) for (let x = -slope / 2 + 0.3; x < slope / 2; x += 0.9) B(g, 0.12, 0.08, Dl + 0.5, 0x6e2e1a, x, 0.08, 0);
  }
  gablePrism(p, W, rh, Dl, 0x7a5a3c, top, false);
}
function wRoofX(p, Wl, D, top, rh, color, ridges = false) {
  const half = D / 2 + 0.35, ang = Math.atan2(rh, half), slope = Math.hypot(half, rh);
  for (const s of [-1, 1]) {
    const g = new THREE.Group();
    g.position.set(0, top + rh / 2, (s * half) / 2);
    g.rotation.x = s * ang;
    p.add(g);
    B(g, Wl + 0.5, 0.18, slope, color, 0, -0.09, 0);
    if (ridges) for (let z = -slope / 2 + 0.3; z < slope / 2; z += 0.9) B(g, Wl + 0.5, 0.08, 0.12, 0x6e2e1a, 0, 0.08, z);
  }
  gablePrism(p, D, rh, Wl, 0x7a5a3c, top, true);
}
function wWindow(p, x, y, z, w = 0.9, h = 1.3) {
  B(p, w + 0.24, h + 0.24, 0.06, W_TRIM, x, y - 0.12, z);
  B(p, w, h, 0.08, W_GLASS, x, y, z + 0.01);
  B(p, 0.06, h, 0.1, W_TRIM, x, y, z + 0.02);
}
function wPorch(p, W, z, depth, h, posts, balcony) {
  // Boardwalk, posts, a roof (a balcony with a railing above it).
  B(p, W, 0.22, depth, 0x6e5038, 0, 0, z);
  for (let i = 0; i < posts; i++) B(p, 0.2, h, 0.2, W_DARK, -W / 2 + 0.25 + (i * (W - 0.5)) / (posts - 1), 0.2, z + depth / 2 - 0.2);
  if (balcony) {
    B(p, W, 0.2, depth, 0x7a5a3c, 0, h + 0.2, z);
    B(p, W, 0.1, 0.1, W_DARK, 0, h + 1.25, z + depth / 2 - 0.1);
    for (let x = -W / 2 + 0.2; x <= W / 2 - 0.1; x += 0.45) B(p, 0.07, 0.9, 0.07, W_DARK, x, h + 0.4, z + depth / 2 - 0.1);
    for (let i = 0; i < posts; i++) B(p, 0.16, 1.05, 0.16, W_DARK, -W / 2 + 0.25 + (i * (W - 0.5)) / (posts - 1), h + 0.4, z + depth / 2 - 0.2);
  } else {
    const r = B(p, W + 0.2, 0.14, depth + 0.3, W_RUST[1], 0, h + 0.2, z + 0.1);
    r.rotation.x = 0.12;
  }
}
export function westernGroup(b, seed) {
  const g = new THREE.Group();
  const base = 0.4;
  const F = [
    { ry: 0, span: b.w, half: b.d / 2 },
    { ry: Math.PI, span: b.w, half: b.d / 2 },
    { ry: Math.PI / 2, span: b.d, half: b.w / 2 },
    { ry: -Math.PI / 2, span: b.d, half: b.w / 2 },
  ][b.front ?? 0];
  const L = G(g, 0, base, 0, F.ry);
  const W = F.span, D = 2 * F.half, h = b.h;
  const wood = W_WOOD[seed % W_WOOD.length], paint = W_PAINT[(seed >> 1) % W_PAINT.length], rust = W_RUST[(seed >> 2) % W_RUST.length];
  const kind = b.wkind || (b.warehouse ? "warehouse" : "shop");
  if (kind === "warehouse" || kind === "mill") {
    B(L, W, h, D, wood, 0, 0, 0);
    // Vertical planks (battens) on the front and back, a rail at mid height.
    for (const s of [-1, 1]) {
      for (let x = -W / 2 + 0.6; x < W / 2; x += 1.2) B(L, 0.12, h, 0.08, W_DARK, x, 0, s * (D / 2 + 0.04));
      B(L, W + 0.1, 0.2, 0.12, W_DARK, 0, h * 0.55, s * (D / 2 + 0.05));
    }
    for (const s of [-1, 1]) for (let z = -D / 2 + 0.6; z < D / 2; z += 1.2) B(L, 0.08, h, 0.12, W_DARK, s * (W / 2 + 0.04), 0, z);
    // The big sliding door, its track, a loading dock with crates.
    const dw = Math.min(4.6, W * 0.42);
    B(L, dw, Math.min(4.2, h - 1), 0.1, 0x5a3f2a, -W * 0.12, 0, D / 2 + 0.06);
    B(L, dw + 1.6, 0.16, 0.16, 0x3a3836, -W * 0.12 + 0.6, Math.min(4.2, h - 1) + 0.1, D / 2 + 0.1);
    B(L, Math.min(3, W * 0.3), 1.0, 1.4, 0x6e5038, W * 0.3, 0, D / 2 - 0.75);
    wWindow(L, W * 0.3, h * 0.7, D / 2 + 0.04, 1.0, 0.8);
    if (kind === "mill") {
      // A stepped lean-to down one side, a smoke stack, a hoist hood.
      const lw = W * 0.38;
      B(L, lw, h * 0.6, D * 0.8, wood, W / 2 - lw / 2 + 0.01, 0, 0);
      wRoofX(G(L, W / 2 - lw / 2, 0, 0), lw, D * 0.8, h * 0.6, 1.2, rust, true);
      B(L, 1.4, h + 5, 1.4, 0x6a5a50, -W / 2 + 1.2, 0, -D / 2 + 1.2);
      B(L, 1.7, 0.5, 1.7, 0x3a3836, -W / 2 + 1.2, h + 5, -D / 2 + 1.2);
      B(L, 2.4, 1.6, 2.0, wood, 0, h + Math.min(W, D) * 0.2, D / 2 - 1.2);
    }
    if (W >= D) wRoofX(L, W, D, h, Math.min(W, D) * 0.22, rust, true);
    else wRoofZ(L, W, D, h, Math.min(W, D) * 0.22, rust, 0, true);
    return g;
  }
  if (kind === "house") {
    const porch = 2.0, bd = D - porch;
    B(L, W, h, bd, wood, 0, 0, -porch / 2);
    for (let y = 0.5; y < h; y += 0.55) B(L, W + 0.06, 0.06, bd + 0.06, W_DARK, 0, y, -porch / 2);
    wRoofX(G(L, 0, 0, -porch / 2), W, bd, h, Math.max(1.6, bd * 0.3), rust, true);
    B(L, 1.0, 2.1, 0.08, 0x5a3f2a, -W * 0.18, 0, bd / 2 - porch / 2 + 0.04);
    wWindow(L, W * 0.22, 1.0, bd / 2 - porch / 2 + 0.04);
    wPorch(L, W, D / 2 - porch / 2, porch, 2.5, 3, false);
    B(L, 1.1, h + 2.4, 1.0, W_STONE, W / 2 - 0.6, 0, -porch / 2 - bd * 0.15);
    return g;
  }
  // Shop, saloon, hotel, bank: a body behind a false front on the porch.
  const porch = 2.4, bd = D - porch, zb = -porch / 2;
  const tall = kind === "saloon" || kind === "hotel" || h > 6.5;
  const brick = kind === "bank";
  B(L, W, h, bd, brick ? 0x9a4a32 : wood, 0, 0, zb);
  if (!brick) for (let y = 0.6; y < h; y += 0.6) for (const s of [-1, 1]) B(L, 0.06, 0.06, bd, W_DARK, s * (W / 2 + 0.03), y, zb);
  const roofH = Math.max(1.4, W * 0.22);
  if (brick) B(L, W + 0.3, 0.35, bd + 0.3, 0x7a3a28, 0, h, zb);
  else wRoofZ(L, W, bd, h, roofH, rust, zb, true);
  // The false front: square, above the roof line, a cornice; painted.
  const zf = D / 2 - porch;
  const fh = h + (brick ? 1.2 : roofH + 0.9);
  B(L, W + 0.2, fh, 0.32, brick ? 0xa85a3c : paint, 0, 0, zf + 0.16);
  B(L, W + 0.7, 0.34, 0.6, W_TRIM, 0, fh, zf + 0.2);
  B(L, W + 0.4, 0.2, 0.45, brick ? 0x7a3a28 : W_DARK, 0, fh - 0.5, zf + 0.25);
  if (seed % 3 === 0 && !brick) B(L, W * 0.45, 0.9, 0.3, paint, 0, fh + 0.3, zf + 0.16); // stepped top
  // Sign board with dark "lettering".
  const sw = Math.min(W - 1, 6.2);
  B(L, sw, 0.95, 0.12, W_TRIM, 0, h - 0.4 + (tall ? 0 : 0.3), zf + 0.36);
  for (let i = 0; i < 5; i++) B(L, sw * 0.12, 0.42, 0.04, W_DARK, -sw * 0.32 + i * sw * 0.16, h - 0.2 + (tall ? 0 : 0.3), zf + 0.43);
  // Ground floor: double door, two big windows; upstairs windows.
  B(L, 1.6, 2.3, 0.1, kind === "saloon" ? 0x6e3a22 : 0x5a3f2a, 0, 0.2, zf + 0.33);
  for (const s of [-1, 1]) wWindow(L, s * Math.min(W / 2 - 1.2, 2.4), 0.9, zf + 0.33, 1.5, 1.5);
  if (tall) for (const s of W > 8 ? [-1, 0, 1] : [-1, 1]) wWindow(L, s * Math.min(W / 3, 2.6), 4.1, zf + 0.33, 0.85, 1.3);
  wPorch(L, W, D / 2 - porch / 2, porch, 3.0, W > 8 ? 4 : 3, kind === "saloon" || kind === "hotel");
  return g;
}
