// Background environment (map diversity pass): the city past DOWNTOWN's
// edge (outskirts.js) and the moored period vessels close round PORT CITY, from the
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
import { surroundings } from "./outskirts.js";
import { backgroundPlan, backdropKind, vesselAt, BG_COLORS, VESSELS, NEAR_SIZE } from "../world/background.js";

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
// Vessel models (environment pass: the harbour's own period - wooden
// hulls, masts and canvas; merged, vertex coloured, centred, bow toward
// +z, waterline at y = 0). Three paint schemes per kind (variant).
const HULLS = [
  [0x2a2420, 0xe6c46a, 0x7a2f22], // black, gilt stripe, red ports
  [0x23415e, 0xf2ead8, 0x23415e], // navy, cream strake
  [0x5a3a22, 0x2f6b4f, 0xd9c6a0], // oak, green strake
];
const CANVAS = [0xf2ead8, 0xe8dcc0, 0xd9a46a];
function tilted(w, h, d, x, y, z, hex, rx) {
  const g = new THREE.BoxGeometry(w, h, d);
  g.rotateX(rx);
  g.translate(x, y, z);
  if (g.attributes.uv) g.deleteAttribute("uv");
  return colored(g, hex);
}
function wedgeHull(parts, len, beam, h, hex, stripe, y0 = -0.6) {
  // A lofted hull (environment pass): round-bilged sections - keel, turn
  // of the bilge, flaring topsides - from a transom stern to a fine bow
  // with a raked stem, the sheer rising to the bow. y0 is below the water
  // (-0.86): the hull sits in the sea, no gap.
  const rings = 16;
  // Section: (lateral fraction, height fraction) from rail to keel.
  const SEC = [[1, 1], [0.99, 0.7], [0.93, 0.42], [0.76, 0.18], [0.42, 0.04], [0, 0]];
  const N = SEC.length * 2 - 1, pos = [], idx = [];
  const ring = (t) => {
    const z = -len / 2 + t * len;
    const bowT = Math.max(0, (t - 0.55) / 0.45), sternT = Math.max(0, (0.1 - t) / 0.1);
    const w = (beam / 2) * (1 - Math.pow(bowT, 1.7) * 0.96) * (1 - sternT * 0.14);
    const sheer = bowT * bowT * h * 0.32 + sternT * h * 0.16;
    // (The bow's forefoot cut away: the stem rakes forward from the keel.)
    const keelUp = Math.pow(bowT, 2.4) * h * 0.55;
    const pts = [];
    for (let k = 0; k < N; k++) {
      const m = k < SEC.length ? k : N - 1 - k, sd = k < SEC.length ? -1 : 1;
      const [fx, fy] = SEC[m];
      const yb = y0 + keelUp, yt = y0 + h + sheer;
      pts.push([sd * fx * w, yb + (yt - yb) * fy, z]);
    }
    return pts;
  };
  for (let r = 0; r <= rings; r++) for (const p of ring(r / rings)) pos.push(...p);
  for (let r = 0; r < rings; r++) {
    const a = r * N, b = a + N;
    for (let k = 0; k < N - 1; k++) idx.push(a + k, b + k, b + k + 1, a + k, b + k + 1, a + k + 1);
  }
  for (let k = 1; k < N - 1; k++) idx.push(0, k + 1, k); // the transom
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  const ng = g.toNonIndexed();
  g.dispose();
  ng.computeVertexNormals();
  parts.push(colored(ng, hex));
  // The painted strake along both sides, a little below the rail, and a
  // dark wale under it.
  if (stripe != null)
    for (const sd of [-1, 1]) {
      parts.push(boxAt(0.08, h * 0.16, len * 0.6, sd * (beam / 2 + 0.01), y0 + h * 0.76, -len * 0.06, stripe));
      parts.push(boxAt(0.1, h * 0.07, len * 0.62, sd * (beam / 2 * 0.99 + 0.02), y0 + h * 0.6, -len * 0.06, 0x2a1c12));
    }
  // The deck, a rail cap.
  parts.push(boxAt(beam * 0.92, 0.12, len * 0.62, 0, y0 + h - 0.05, -len * 0.08, 0xa77b4c));
  for (const sd of [-1, 1]) parts.push(boxAt(0.14, 0.4, len * 0.6, sd * beam * 0.47, y0 + h + 0.15, -len * 0.08, 0x3a2a1e));
}
function mast(parts, z, h, y0, sails, canvas, yardW) {
  parts.push(boxAt(0.32, h, 0.32, 0, y0 + h / 2, z, 0x3a2a1e));
  if (sails === "square")
    for (let k = 0; k < 3; k++) {
      const f = 1 - k * 0.22, sh = (h * 0.24) * f, y = y0 + h * (0.34 + k * 0.24);
      parts.push(boxAt(yardW * f + 0.4, 0.16, 0.16, 0, y + sh, z, 0x3a2a1e));
      parts.push(boxAt(yardW * f, sh, 0.12, 0, y + sh / 2, z + 0.25, canvas));
    }
  else {
    // Fore-and-aft: a gaff sail along the centre line, a boom under it.
    parts.push(boxAt(0.12, h * 0.62, h * 0.42, 0, y0 + h * 0.48, z - h * 0.21, canvas));
    parts.push(boxAt(0.14, 0.14, h * 0.48, 0, y0 + h * 0.16, z - h * 0.22, 0x3a2a1e));
  }
}
function vesselGeometry(type, variant = 0) {
  const parts = [];
  const [hull, stripe, ports] = HULLS[variant % HULLS.length];
  const canvas = CANVAS[variant % CANVAS.length];
  if (type === "brig") {
    wedgeHull(parts, 30, 7.5, 3.6, hull, stripe);
    for (const sd of [-1, 1]) for (let z = -9; z <= 7; z += 2.6) parts.push(boxAt(0.08, 0.5, 0.6, sd * 3.73, 2.15, z, ports));
    parts.push(boxAt(6.2, 1.6, 4.8, 0, 3.7, -11.4, hull)); // stern castle
    parts.push(boxAt(6.4, 0.2, 5.0, 0, 4.55, -11.4, stripe));
    mast(parts, -3.5, 17, 3, "square", canvas, 9);
    mast(parts, 6, 15, 3, "square", canvas, 8);
    parts.push(tilted(0.3, 0.3, 9, 0, 4.6, 17.5, 0x3a2a1e, -0.25));
    parts.push(boxAt(0.1, 3.2, 5.2, 0, 7.5, 16, canvas)); // jib
    parts.push(boxAt(0.05, 1.2, 1.8, 0, 21, -3.5, 0xc8202a)); // pennant
  } else if (type === "schooner") {
    wedgeHull(parts, 22, 5.6, 2.8, hull, stripe);
    parts.push(boxAt(3.2, 1.2, 3.4, 0, 2.7, -6.6, 0xe8dcc0)); // deckhouse
    parts.push(boxAt(3.4, 0.16, 3.6, 0, 3.4, -6.6, hull));
    mast(parts, -1.5, 15, 2.2, "gaff", canvas);
    mast(parts, 4.5, 13, 2.2, "gaff", canvas);
    parts.push(tilted(0.22, 0.22, 6, 0, 3.0, 12.5, 0x3a2a1e, -0.2));
    parts.push(boxAt(0.08, 4.2, 4.0, 0, 6.2, 10.8, canvas));
  } else if (type === "smack") {
    wedgeHull(parts, 12, 4, 1.9, [0x7a2f22, 0x2f6b4f, 0x2457c5][variant % 3], 0xf2ead8);
    parts.push(boxAt(1.8, 0.9, 1.6, 0, 1.75, -3.2, 0xe8dcc0));
    mast(parts, 1, 9, 1.3, "gaff", [0xb5542e, 0x9a4a2a, 0xd9a46a][variant % 3]);
    for (const [x, z] of [[-0.8, 2.8], [0.6, 3.4]]) parts.push(boxAt(0.7, 0.5, 0.6, x, 1.55, z, 0x8a5a35)); // fish boxes
  } else {
    // A rowboat / harbour launch: two thwarts, oars out.
    wedgeHull(parts, 5.5, 1.9, 0.9, [0xe8e2d0, 0x2f6b4f, 0xb8322a][variant % 3], [0x2457c5, 0xf2ead8, 0xf2ead8][variant % 3], -0.4);
    for (const z of [-0.8, 0.9]) parts.push(boxAt(1.6, 0.08, 0.3, 0, 0.35, z, 0x8a5a35));
    for (const sd of [-1, 1]) {
      const o = boxAt(2.6, 0.06, 0.12, sd * 1.6, 0.3, 0.1, 0xd9c6a0);
      parts.push(o);
    }
  }
  // A soft contact shadow on the water round the hull.
  const L = NEAR_SIZE[type]?.[0] ?? 10, Bm = NEAR_SIZE[type]?.[1] ?? 3;
  // (A hull-shaped dark patch, a little wider than the waterline, and a
  // white wash along it: the hull sits in the water.)
  {
    const sh = new THREE.Shape(), n = 14;
    for (let k = 0; k <= n; k++) {
      const t = k / n, bowT = Math.max(0, (t - 0.55) / 0.45);
      const x = (Bm / 2) * 0.95 * (1 - Math.pow(bowT, 1.7) * 0.96) + 0.5;
      k ? sh.lineTo(x, -L / 2 + t * L * 1.02) : sh.moveTo(x, -L / 2 - 0.3);
    }
    for (let k = n; k >= 0; k--) {
      const t = k / n, bowT = Math.max(0, (t - 0.55) / 0.45);
      sh.lineTo(-((Bm / 2) * 0.95 * (1 - Math.pow(bowT, 1.7) * 0.96) + 0.5), -L / 2 + t * L * 1.02);
    }
    const pg = new THREE.ShapeGeometry(sh);
    pg.rotateX(-Math.PI / 2);
    pg.rotateY(Math.PI); // (face up, bow toward +z)
    pg.translate(0, -0.85, 0);
    pg.deleteAttribute("uv");
    parts.push(colored(pg.toNonIndexed(), 0x1a4f72));
  }
  for (const p of parts) for (const k of Object.keys(p.attributes)) if (!["position", "normal", "color"].includes(k)) p.deleteAttribute(k);
  const g = mergeGeometries(parts.map((p) => (p.index ? p.toNonIndexed() : p)));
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
  // style (DOWNTOWN's outskirts): "low" the game's, one light mesh; "full"
  // the detailed city of before and "none" bare ground, to compare with.
  constructor(scene, style = "low") {
    this.scene = scene;
    this.style = style;
    this.group = null;
    // Shared, for the renderer's lifetime.
    this.box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    const tex = facadeTexture();
    this.wallMat = new THREE.MeshLambertMaterial({ color: 0xffffff, map: tex });
    this.roofMat = new THREE.MeshLambertMaterial({ color: 0x8d8a86 });
    this.vcMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.groundMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.tree = treeGeometry();
    this.vesselGeo = Object.fromEntries(VESSELS.flatMap((t) => [0, 1, 2].map((k) => [`${t}:${k}`, vesselGeometry(t, k)])));
    this.m4 = new THREE.Matrix4();
    this.q = new THREE.Quaternion();
    this.v = new THREE.Vector3();
    this.s = new THREE.Vector3();
    this.up = new THREE.Vector3(0, 1, 0);
    this.acc = 0;
    this.stats = { instances: 0, meshes: 0 };
  }
  setStyle(style) {
    const { layout } = this;
    if (style === this.style) return;
    (this.style = style), (this.layout = null), this.setLayout(layout);
  }
  setLayout(layout) {
    if (this.layout === layout) return;
    this.dispose();
    this.layout = layout;
    const light = this.style !== "full" && backdropKind(layout) === "city";
    const plan = light ? { kind: "outskirts" } : backgroundPlan(layout);
    this.plan = plan;
    if (!plan) return;
    this.group = new THREE.Group();
    this.group.name = "background";
    this.scene.add(this.group);
    this.owned = [];
    if (plan.kind === "city") this.buildCity(plan, layout);
    else if (light) {
      const g = surroundings(layout, this.style === "low");
      this.owned.push(g), this.group.add(new THREE.Mesh(g, this.groundMat));
    } else if (plan.kind === "harbour") this.buildHarbour(plan, layout);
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
    // (Environment pass: no far shore; the sea runs on to the horizon past
    // the port's own water, which stops at the frame plus 60 m.)
    const PH = L.frame?.half ?? 150, W = 0x1f6f9e, OUT = 900;
    const g = [];
    for (const sd of [-1, 1]) {
      g.push({ x: 0, z: sd * (PH + 60 + (OUT - PH - 60) / 2), w: 2 * OUT, d: OUT - PH - 60 + 2, y: -0.92, c: W });
      g.push({ x: sd * (PH + 60 + (OUT - PH - 60) / 2), z: 0, w: OUT - PH - 60, d: 2 * (PH + 60), y: -0.93, c: W });
    }
    this.ground(g);
    // Vessels: one instanced mesh per kind and paint scheme.
    this.vessels = [];
    for (const key of Object.keys(this.vesselGeo)) {
      const [type, k] = key.split(":");
      const list = plan.vessels.filter((v) => v.type === type && v.color % 3 === +k);
      if (!list.length) continue;
      const mesh = new THREE.InstancedMesh(this.vesselGeo[key], this.vcMat, list.length);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.castShadow = true;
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
        const sc = v.scale || 1;
        this.m4.compose(this.v.set(p.x, bob, p.z), this.q, this.s.set(sc, sc, sc));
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
