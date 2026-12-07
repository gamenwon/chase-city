// Background environment (map diversity pass): the city past DOWNTOWN's
// edge and the sea traffic and far shores round PORT CITY, from the
// layout's background plan (world/background.js). Render only: nothing
// here collides, breaks, is driven on or is known to the simulation.
//
// Cheap by construction (mobile first):
//   - shared geometry and materials, built once per renderer, never per map
//   - InstancedMesh per kind, split into four sectors (north, south, east,
//     west) so frustum culling drops the ones behind the camera
//   - a simpler far tier (LOD): distant buildings lose their roof caps
//   - no shadows cast or received, Lambert shading, one small facade
//     texture
//   - the moving vessels are a handful of instance matrices, updated at
//     about 15 Hz; nothing else animates
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { backgroundPlan, vesselAt, BG_COLORS } from "../world/background.js";

function colored(g, hex) {
  const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  g.setAttribute("color", new THREE.BufferAttribute(a, 3));
  return g.index ? g.toNonIndexed() : g;
}
function boxAt(w, h, d, x, y, z, hex, ry = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (ry) g.rotateY(ry);
  g.translate(x, y, z);
  if (g.attributes.uv) g.deleteAttribute("uv");
  return colored(g, hex);
}
function facadeTexture() {
  if (typeof document === "undefined") return null;
  const cv = document.createElement("canvas");
  cv.width = 64;
  cv.height = 128;
  const g = cv.getContext("2d");
  g.fillStyle = "#ffffff";
  g.fillRect(0, 0, 64, 128);
  for (let y = 6; y < 128; y += 14)
    for (let x = 5; x < 64; x += 15) {
      g.fillStyle = (x * 7 + y * 3) % 5 === 0 ? "#9fb4c4" : "#5d6b78";
      g.fillRect(x, y, 9, 8);
    }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
// Vessel models (merged, vertex coloured, centred, bow toward +z).
function vesselGeometry(type) {
  const parts = [];
  const hull = (len, beam, h, hex) => {
    // A tapered hull: a box and a pointed bow wedge.
    parts.push(boxAt(beam, h, len * 0.78, 0, h / 2 - 0.4, -len * 0.08, hex));
    const bow = new THREE.CylinderGeometry(0.01, beam * 0.5, len * 0.3, 4, 1);
    bow.rotateX(Math.PI / 2);
    bow.rotateZ(Math.PI / 4);
    bow.scale(1, h / beam / 0.7, 1);
    bow.translate(0, h / 2 - 0.4, len * 0.42);
    if (bow.attributes.uv) bow.deleteAttribute("uv");
    parts.push(colored(bow, hex));
  };
  if (type === "sailing") {
    hull(26, 6.5, 3.2, 0x5a3a22);
    parts.push(boxAt(6.7, 0.5, 20.5, 0, 2.6, -2, 0x7a2f22));
    for (const [z, h] of [[-5, 15], [4, 17]]) {
      parts.push(boxAt(0.35, h, 0.35, 0, 2.8 + h / 2, z, 0x3a2a1e));
      parts.push(boxAt(0.2, h * 0.55, 6.4, 0, 2.8 + h * 0.55, z, 0xf2ead8));
      parts.push(boxAt(0.18, h * 0.3, 5.0, 0, 2.8 + h * 0.92, z, 0xf2ead8));
    }
  } else if (type === "fishing") {
    hull(11, 3.6, 2.0, 0x2e6f8e);
    parts.push(boxAt(3.7, 0.3, 8.4, 0, 1.75, -1, 0xe8e2d0));
    parts.push(boxAt(2.6, 2.0, 2.8, 0, 2.9, -2.4, 0xf4f1ea));
    parts.push(boxAt(2.8, 0.25, 3.0, 0, 4.0, -2.4, 0xd62f2a));
    parts.push(boxAt(0.18, 6, 0.18, 0, 4.5, 1.2, 0x2a2624));
    parts.push(boxAt(0.1, 0.1, 5, 0, 5.6, 2.8, 0x2a2624));
  } else if (type === "cargo") {
    hull(46, 9, 4.2, 0x23394f);
    parts.push(boxAt(9.1, 0.7, 36, 0, 0.1, -3.7, 0xb8322a));
    parts.push(boxAt(7.6, 6.5, 5.5, 0, 6.6, -16, 0xf4f1ea));
    parts.push(boxAt(1.4, 3, 1.4, 0, 11.2, -18, 0x2a2624));
    const CC = [0xd62f2a, 0x2457c5, 0x2fa36b, 0xf5c01a, 0xf0781e];
    for (let k = 0; k < 6; k++)
      for (let l = 0; l < 2; l++) parts.push(boxAt(7.6, 2.4, 4.6, 0, 4.9 + l * 2.45, -9 + k * 4.9, CC[(k * 3 + l * 2) % CC.length]));
  } else {
    hull(6, 2.2, 1.0, 0xe8e2d0);
    parts.push(boxAt(1.4, 0.8, 1.6, 0, 1.0, -1, 0x2457c5));
  }
  // The waterline shadow and a wake of foam at the stern.
  const L = type === "sailing" ? 26 : type === "fishing" ? 11 : type === "cargo" ? 46 : 6;
  parts.push(boxAt(L * 0.2, 0.02, L * 1.02, 0, -0.86, 0, 0x163f5c));
  const g = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());
  return g;
}
function craneGeometry() {
  const parts = [];
  for (const [x, z] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) parts.push(boxAt(0.8, 14, 0.8, x, 7, z, 0xc9a227));
  parts.push(boxAt(7.6, 1.2, 7.6, 0, 14.4, 0, 0xc9a227));
  parts.push(boxAt(2.6, 2.4, 3.6, 0, 16.2, -1, 0xd62f2a));
  parts.push(boxAt(1.2, 1.2, 26, 0, 16.4, 9, 0xc9a227));
  const g = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());
  return g;
}
function treeGeometry() {
  const trunk = new THREE.CylinderGeometry(0.18, 0.24, 1.6, 5);
  trunk.translate(0, 0.8, 0);
  const crown = new THREE.IcosahedronGeometry(1.7, 0);
  crown.translate(0, 2.9, 0);
  for (const g of [trunk, crown]) if (g.attributes.uv) g.deleteAttribute("uv");
  const g = mergeGeometries([colored(trunk, 0x6b4a2e), colored(crown, 0x3f8f45)]);
  trunk.dispose();
  crown.dispose();
  return g;
}
const sectorOf = (x, z) => (Math.abs(x) > Math.abs(z) ? (x > 0 ? 0 : 1) : z > 0 ? 2 : 3);

export class BackgroundRenderer {
  constructor(scene) {
    this.scene = scene;
    this.group = null;
    // Shared, for the renderer's lifetime.
    this.box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    const tex = facadeTexture();
    this.wallMat = new THREE.MeshLambertMaterial({ color: 0xffffff, map: tex });
    this.roofMat = new THREE.MeshLambertMaterial({ color: 0x8d8a86 });
    this.vcMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.groundMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.tree = treeGeometry();
    this.crane = craneGeometry();
    this.vesselGeo = Object.fromEntries(["sailing", "fishing", "cargo", "small"].map((t) => [t, vesselGeometry(t)]));
    this.m4 = new THREE.Matrix4();
    this.q = new THREE.Quaternion();
    this.v = new THREE.Vector3();
    this.s = new THREE.Vector3();
    this.up = new THREE.Vector3(0, 1, 0);
    this.acc = 0;
    this.stats = { instances: 0, meshes: 0 };
  }
  setLayout(layout) {
    if (this.layout === layout) return;
    this.dispose();
    this.layout = layout;
    const plan = backgroundPlan(layout);
    this.plan = plan;
    if (!plan) return;
    this.group = new THREE.Group();
    this.group.name = "background";
    this.scene.add(this.group);
    this.owned = [];
    if (plan.kind === "city") this.buildCity(plan, layout);
    else if (plan.kind === "harbour") this.buildHarbour(plan, layout);
    this.group.traverse((o) => {
      o.castShadow = false;
      o.receiveShadow = false;
      o.matrixAutoUpdate = false;
      o.updateMatrix();
    });
    this.stats = { instances: 0, meshes: 0 };
    this.group.traverse((o) => {
      if (o.isMesh) this.stats.meshes++;
      if (o.isInstancedMesh) this.stats.instances += o.count;
    });
  }
  // Flat ground pieces, merged per sector.
  ground(items) {
    const bySector = [[], [], [], []];
    for (const it of items) bySector[sectorOf(it.x, it.z)].push(boxAt(it.w, 0.04, it.d, it.x, it.y, it.z, it.c));
    for (const parts of bySector) {
      if (!parts.length) continue;
      const g = mergeGeometries(parts);
      parts.forEach((p) => p.dispose());
      this.owned.push(g);
      this.group.add(new THREE.Mesh(g, this.groundMat));
    }
  }
  // Boxes (buildings) instanced per sector: walls with windows, a roof
  // cap on the near ones (the far tier keeps the plain box).
  buildings(list, near) {
    const bySector = [[], [], [], []];
    for (const b of list) bySector[sectorOf(b.x, b.z)].push(b);
    const color = new THREE.Color();
    for (const items of bySector) {
      if (!items.length) continue;
      const mesh = new THREE.InstancedMesh(this.box, [this.wallMat, this.wallMat, this.roofMat, this.roofMat, this.wallMat, this.wallMat], items.length);
      items.forEach((b, i) => {
        this.m4.makeScale(b.w, b.h, b.d).setPosition(b.x, -0.2, b.z);
        mesh.setMatrixAt(i, this.m4);
        mesh.setColorAt(i, color.setHex(BG_COLORS[b.c % BG_COLORS.length]));
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      this.group.add(mesh);
      const caps = items.filter((b) => b.h > 9 && near(b));
      if (caps.length) {
        const cap = new THREE.InstancedMesh(this.box, this.roofMat, caps.length);
        caps.forEach((b, i) => {
          this.m4.makeScale(b.w * 0.5, 2.2, b.d * 0.45).setPosition(b.x, b.h - 0.2, b.z);
          cap.setMatrixAt(i, this.m4);
        });
        cap.computeBoundingSphere();
        this.group.add(cap);
      }
    }
  }
  trees(list) {
    const bySector = [[], [], [], []];
    for (const t of list) bySector[sectorOf(t.x, t.z)].push(t);
    for (const items of bySector) {
      if (!items.length) continue;
      const mesh = new THREE.InstancedMesh(this.tree, this.vcMat, items.length);
      items.forEach((t, i) => {
        this.m4.makeScale(t.s, t.s, t.s).setPosition(t.x, -0.2, t.z);
        mesh.setMatrixAt(i, this.m4);
      });
      mesh.computeBoundingSphere();
      this.group.add(mesh);
    }
  }
  buildCity(plan, L) {
    const H = L.raster?.half ?? 108, IN = plan.inner - 10, OUT = plan.outer + 30;
    const theme = L.theme || {};
    // Urban ground over the band (past the grass verge at the edge),
    // parks, then the roads.
    const g = [];
    const band = (x, z, w, d) => g.push({ x, z, w, d, y: -0.19, c: 0x9c9a92 });
    band(0, -(IN + OUT) / 2, 2 * OUT, OUT - IN);
    band(0, (IN + OUT) / 2, 2 * OUT, OUT - IN);
    band(-(IN + OUT) / 2, 0, OUT - IN, 2 * IN);
    band((IN + OUT) / 2, 0, OUT - IN, 2 * IN);
    for (const p of plan.parks) g.push({ ...p, y: -0.17, c: 0x5a9a4c });
    for (const r of plan.roads) g.push({ ...r, y: -0.165, c: theme.road ?? 0x37363b });
    // (Kerbs of the near blocks: a light pavement rim.)
    this.ground(g);
    this.buildings(plan.buildings, (b) => Math.max(Math.abs(b.x), Math.abs(b.z)) < H + 90);
    this.trees(plan.trees);
  }
  buildHarbour(plan, L) {
    const Q = L.quays?.[1] ?? 52, SZ = plan.shoreZ, SX = plan.shoreX, W = 0x1f6f9e;
    const PH = L.frame?.half ?? 150;
    // More sea out to the far shores (the port's own water stops at the
    // frame plus 60 m), the shores' land strips.
    const g = [];
    for (const sd of [-1, 1]) {
      g.push({ x: 0, z: sd * (PH + 60 + (SZ - PH - 60) / 2), w: 2 * SX, d: SZ - PH - 60 + 2, y: -0.92, c: W });
      g.push({ x: sd * (PH + 60 + (SX - PH - 60) / 2), z: 0, w: SX - PH - 60, d: 2 * SZ, y: -0.93, c: W });
      g.push({ x: 0, z: sd * (SZ + 40), w: 2 * SX, d: 80, y: -0.2, c: 0x8f9a7c });
    }
    void Q;
    this.ground(g);
    this.buildings(plan.shore.map((b) => ({ ...b })), () => true);
    if (plan.cranes.length) {
      const cr = new THREE.InstancedMesh(this.crane, this.vcMat, plan.cranes.length);
      plan.cranes.forEach((c, i) => {
        this.q.setFromAxisAngle(this.up, c.ry);
        this.m4.compose(this.v.set(c.x, -0.2, c.z), this.q, this.s.set(1, c.h / 16, 1));
        cr.setMatrixAt(i, this.m4);
      });
      cr.computeBoundingSphere();
      this.group.add(cr);
    }
    // Vessels: one instanced mesh per kind.
    this.vessels = [];
    for (const type of Object.keys(this.vesselGeo)) {
      const list = plan.vessels.filter((v) => v.type === type);
      if (!list.length) continue;
      const mesh = new THREE.InstancedMesh(this.vesselGeo[type], this.vcMat, list.length);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.group.add(mesh);
      this.vessels.push({ mesh, list });
    }
    this.placeVessels(0);
    for (const { mesh } of this.vessels) mesh.computeBoundingSphere();
  }
  placeVessels(t) {
    for (const { mesh, list } of this.vessels || []) {
      list.forEach((v, i) => {
        const p = vesselAt(v, t);
        const bob = Math.sin(t * 0.9 + v.bob) * 0.12;
        this.q.setFromAxisAngle(this.up, p.ry);
        this.m4.compose(this.v.set(p.x, bob, p.z), this.q, this.s.set(1, 1, 1));
        mesh.setMatrixAt(i, this.m4);
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
  }
  update(sim, dt) {
    if (!this.vessels?.length) return;
    this.acc += dt;
    if (this.acc < 1 / 15) return;
    this.acc = 0;
    this.placeVessels(sim?.elapsed ?? 0);
  }
  dispose() {
    if (this.group) {
      this.scene.remove(this.group);
      this.group.traverse((o) => o.isInstancedMesh && o.dispose());
    }
    for (const g of this.owned || []) g.dispose();
    this.owned = [];
    this.group = null;
    this.vessels = null;
    this.layout = null;
  }
}
