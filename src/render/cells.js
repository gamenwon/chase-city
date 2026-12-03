// V2.1 destructible low-rise buildings (game/buildings.js), drawn as
// their wall cells: one InstancedMesh for every cell in the city (walls
// with a band of windows, tinted per building), darker as a cell is
// damaged; a broken cell leaves a rubble heap on the ground, and chunks
// of wall fly out along the blow and stay where they land.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { createBuildingCells } from "../game/buildings.js";
import { buildingGroup, historicGroup, westernGroup, coloredGeometry } from "./kit.js";

// Common map standard (collapsible buildings look like their neighbours):
// a destructible building is drawn with the very model an ordinary
// building of its map gets (world.js: the same walls, windows, shopfronts,
// roof; the historic style on PORT CITY), cut into its wall cells: each
// cell shows its own slice of the model, darkens and leans as it is
// damaged, and when it breaks its slice goes and rubble is left.
function buildingModel(b) {
  const seed = Math.abs(Math.round(b.x * 7 + b.z * 13 + b.h * 3));
  const group = b.style === "western" ? westernGroup(b, seed) : b.style === "historic" ? historicGroup(b, seed) : buildingGroup(b, seed, [0, 0]);
  const g = coloredGeometry(group, { dropDown: true, flush: b });
  g.translate(b.x, b.baseY || 0, b.z);
  const ng = g.index ? g.toNonIndexed() : g;
  if (ng !== g) g.dispose();
  return ng;
}
// The part of a triangle soup inside x0..x1, z0..z1 (clipped, colours
// interpolated): Sutherland-Hodgman against the four sides.
function clipToRect(pos, col, x0, x1, z0, z1) {
  const P = [], C = [];
  const planes = [[0, x0, 1], [0, x1, -1], [2, z0, 1], [2, z1, -1]];
  for (let t = 0; t < pos.length; t += 9) {
    const xs = [pos[t], pos[t + 3], pos[t + 6]], zs = [pos[t + 2], pos[t + 5], pos[t + 8]];
    if (Math.max(...xs) <= x0 || Math.min(...xs) >= x1 || Math.max(...zs) <= z0 || Math.min(...zs) >= z1) continue;
    let poly = [0, 1, 2].map((k) => ({ p: [pos[t + k * 3], pos[t + k * 3 + 1], pos[t + k * 3 + 2]], c: [col[t + k * 3], col[t + k * 3 + 1], col[t + k * 3 + 2]] }));
    for (const [ax, v, sgn] of planes) {
      const out = [];
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i], b = poly[(i + 1) % poly.length];
        const da = (a.p[ax] - v) * sgn, db = (b.p[ax] - v) * sgn;
        if (da >= 0) out.push(a);
        if (da >= 0 !== db >= 0) {
          const u = da / (da - db);
          out.push({ p: a.p.map((x, k) => x + (b.p[k] - x) * u), c: a.c.map((x, k) => x + (b.c[k] - x) * u) });
        }
      }
      poly = out;
      if (poly.length < 3) break;
    }
    for (let i = 1; i + 1 < poly.length; i++)
      for (const q of [poly[0], poly[i], poly[i + 1]]) {
        P.push(...q.p);
        C.push(...q.c);
      }
  }
  return { P, C };
}

const WALL_COLORS = [0xf34b32, 0xffbf22, 0x087cba, 0x13a783, 0xf38617, 0x2364ce, 0xe8dcc4, 0xb4553f];
function colored(g, hex) {
  const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  g.setAttribute("color", new THREE.BufferAttribute(a, 3));
  g.deleteAttribute("uv");
  return g.toNonIndexed();
}
// A unit cell (1 x 1 x 1, standing on y = 0): white wall (tinted by the
// instance colour), dark windows on all four sides, a pale roof rim.
function cellGeometry() {
  const parts = [];
  const add = (w, h, d, x, y, z, hex) => {
    const g = new THREE.BoxGeometry(w, h, d);
    g.translate(x, y, z);
    parts.push(colored(g, hex));
  };
  add(1, 1, 1, 0, 0.5, 0, 0xffffff);
  for (const [x, z, w, d] of [[0, 0.505, 0.62, 0.02], [0, -0.505, 0.62, 0.02], [0.505, 0, 0.02, 0.62], [-0.505, 0, 0.02, 0.62]]) {
    add(w, 0.22, d, x, 0.32, z, 0x23303c);
    add(w, 0.22, d, x, 0.7, z, 0x23303c);
  }
  add(1.02, 0.04, 1.02, 0, 1.0, 0, 0xdedad2);
  return mergeGeometries(parts);
}

export class BuildingCellsRenderer {
  constructor(scene) {
    this.scene = scene;
    this.material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, flatShading: true });
    this.geometry = cellGeometry();
    this.rubbleGeo = new THREE.DodecahedronGeometry(0.5, 0);
    this.chunkGeo = new THREE.BoxGeometry(0.5, 0.35, 0.4);
    this.m = new THREE.Matrix4();
    this.m2 = new THREE.Matrix4();
    this.m3 = new THREE.Matrix4();
    this.q = new THREE.Quaternion();
    this.v = new THREE.Vector3();
    this.s = new THREE.Vector3();
    this.e = new THREE.Euler();
    this.c = new THREE.Color();
    this.mesh = null;
  }
  setLayout(layout) {
    for (const m of [this.mesh, this.rubble, this.chunks]) if (m) { this.scene.remove(m); m.dispose?.(); }
    for (const g of this.pieces || []) g?.dispose();
    this.mesh = this.rubble = this.chunks = null;
    this.pieces = [];
    const { cells } = createBuildingCells(layout);
    this.count = cells.length;
    this.version = -1;
    if (!cells.length) return;
    const inst = (geo, mat, n) => {
      const m = new THREE.InstancedMesh(geo, mat, Math.max(1, n));
      m.castShadow = m.receiveShadow = true;
      m.frustumCulled = false;
      this.scene.add(m);
      return m;
    };
    // Each building's model, sliced into its cells (the outer cells take
    // whatever stands past the footprint: eaves, signs, awnings).
    const models = new Map();
    let verts = 0;
    this.base = [];
    cells.forEach((c) => {
      const b = layout.buildings[c.building];
      if (!models.has(c.building)) {
        const g = buildingModel(b);
        models.set(c.building, { pos: g.attributes.position.array, col: g.attributes.color.array });
        g.dispose();
      }
      const M = models.get(c.building), pad = 3;
      const x0 = Math.abs(c.x - c.w / 2 - (b.x - b.w / 2)) < 0.01 ? c.x - c.w / 2 - pad : c.x - c.w / 2;
      const x1 = Math.abs(c.x + c.w / 2 - (b.x + b.w / 2)) < 0.01 ? c.x + c.w / 2 + pad : c.x + c.w / 2;
      const z0 = Math.abs(c.z - c.d / 2 - (b.z - b.d / 2)) < 0.01 ? c.z - c.d / 2 - pad : c.z - c.d / 2;
      const z1 = Math.abs(c.z + c.d / 2 - (b.z + b.d / 2)) < 0.01 ? c.z + c.d / 2 + pad : c.z + c.d / 2;
      const { P, C } = clipToRect(M.pos, M.col, x0, x1, z0, z1);
      let g = null;
      if (P.length) {
        g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
        g.setAttribute("color", new THREE.Float32BufferAttribute(C, 3));
        g.computeVertexNormals();
        verts += P.length / 3;
      }
      this.pieces.push(g);
      // (Debris and chunks in the wall's own colour: the slice's commonest.)
      let best = 0xb4553f;
      if (C.length) {
        const n = new Map();
        for (let k = 0; k < C.length; k += 27) {
          const key = ((C[k] * 255) << 16) | ((C[k + 1] * 255) << 8) | (C[k + 2] * 255);
          n.set(key, (n.get(key) || 0) + 1);
        }
        best = [...n].sort((p, q) => q[1] - p[1])[0][0];
        this.c.setRGB(((best >> 16) & 255) / 255, ((best >> 8) & 255) / 255, (best & 255) / 255, THREE.LinearSRGBColorSpace);
        best = this.c.getHex();
      }
      this.base.push(best);
    });
    const batch = new THREE.BatchedMesh(cells.length, Math.max(3, verts), 0, this.material);
    batch.castShadow = batch.receiveShadow = true;
    batch.sortObjects = false;
    this.ids = this.pieces.map((g) => {
      if (!g) return -1;
      const id = batch.addInstance(batch.addGeometry(g));
      batch.setColorAt(id, this.c.setRGB(1, 1, 1));
      return id;
    });
    this.scene.add(batch);
    this.mesh = batch;
    this.cellsRef = cells;
    this.rubble = inst(this.rubbleGeo, new THREE.MeshStandardMaterial({ color: 0x9c968d, roughness: 1, flatShading: true }), cells.length * 3);
    this.rubble.count = 0;
    this.chunks = inst(this.chunkGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, flatShading: true }), 260);
    this.chunks.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(260 * 3), 3);
    this.chunks.count = 0;
    this.flying = [];
    this.landed = 0;
    this.shown = new Set();
  }
  // CLEAR item: landed wall chunks within r are taken away (the pool's
  // landed part stays packed; flying ones keep flying).
  removeNear(x, z, r) {
    if (!this.chunks || !this.landed) return 0;
    const a = this.chunks.instanceMatrix.array, col = this.chunks.instanceColor.array;
    let removed = 0;
    for (let k = 0; k < this.landed; ) {
      if (Math.hypot(a[k * 16 + 12] - x, a[k * 16 + 14] - z) > r) {
        k++;
        continue;
      }
      const last = --this.landed;
      if (k !== last) {
        a.copyWithin(k * 16, last * 16, last * 16 + 16);
        col.copyWithin(k * 3, last * 3, last * 3 + 3);
      }
      removed++;
    }
    if (removed) {
      // (Pieces still in the air move down with the landed part.)
      this.flying.forEach((f, k) => {
        this.m.compose(this.v.set(f.x, f.y, f.z), this.q.setFromEuler(this.e.set(f.rx, f.ry, 0)), this.s.set(1, 1, 1));
        this.chunks.setMatrixAt(this.landed + k, this.m);
        this.chunks.setColorAt(this.landed + k, this.c.setHex(f.color));
      });
      this.chunks.count = this.landed + this.flying.length;
      this.chunks.instanceMatrix.needsUpdate = true;
      this.chunks.instanceColor.needsUpdate = true;
    }
    return removed;
  }
  update(sim, dt) {
    const bc = sim.buildingCells;
    if (!this.mesh || !bc) return;
    if (bc.version !== this.version) {
      this.version = bc.version;
      let r = 0;
      bc.cells.forEach((c, i) => {
        const id = this.ids[i];
        if (c.alive) {
          const k = Math.max(0, c.hp) / 70;
          if (id >= 0) {
            // Darker as it is damaged; a cracked wall leans a little
            // (round the foot of its own slice).
            this.mesh.setColorAt(id, this.c.setScalar(0.55 + 0.45 * k));
            this.e.set(k < 1 ? (1 - k) * 0.04 : 0, 0, k < 1 ? (1 - k) * 0.03 : 0);
            this.q.setFromEuler(this.e);
            this.m.makeTranslation(-c.x, 0, -c.z).premultiply(this.m2.makeRotationFromQuaternion(this.q)).premultiply(this.m3.makeTranslation(c.x, 0, c.z));
            this.mesh.setMatrixAt(id, this.m);
            this.mesh.setVisibleAt(id, true);
          }
        } else {
          if (id >= 0) this.mesh.setVisibleAt(id, false);
          this.m.compose(this.v.set(c.x, -50, c.z), this.q.identity(), this.s.set(0.001, 0.001, 0.001));
          // Rubble heap where it stood (drivable; gone once CLEAR swept it).
          for (let k = 0; k < (c.cleared ? 0 : 3); k++) {
            this.e.set(k, c.id + k, k * 0.7);
            this.rubble.setMatrixAt(r++, this.m.compose(this.v.set(c.x + (k - 1) * c.w * 0.25, 0.42, c.z + ((k * 7) % 3 - 1) * c.d * 0.2), this.q.setFromEuler(this.e), this.s.set(c.w * 0.45, 0.6, c.d * 0.45)));
          }
          this.m.compose(this.v.set(c.x, -50, c.z), this.q.identity(), this.s.set(0.001, 0.001, 0.001));
          // Chunks fly out along the blow (once per cell).
          if (!this.shown.has(c.id)) {
            this.shown.add(c.id);
            const b = c.blow || { x: 0, z: 1, speed: 12 };
            for (let k = 0; k < 6 && this.flying.length + this.landed < 260; k++) {
              const sp = 4 + Math.random() * b.speed * 0.5, a = (Math.random() - 0.5) * 1.6;
              const ca = Math.cos(a), sa = Math.sin(a);
              this.flying.push({
                x: c.x, y: 0.5 + Math.random() * c.h * 0.6, z: c.z,
                vx: (b.x * ca - b.z * sa) * sp, vz: (b.x * sa + b.z * ca) * sp, vy: 2 + Math.random() * 4,
                rx: Math.random() * 6, ry: Math.random() * 6, spin: 4 + Math.random() * 8,
                color: this.base[c.id],
              });
            }
          }
        }
      });
      this.rubble.count = r;
      this.rubble.instanceMatrix.needsUpdate = true;

    }
    if (this.flying.length) {
      const keep = [];
      for (const f of this.flying) {
        f.vy -= 16 * dt;
        f.x += f.vx * dt;
        f.y += f.vy * dt;
        f.z += f.vz * dt;
        f.rx += f.spin * dt;
        const landed = f.y <= 0.55;
        if (landed) f.y = 0.55;
        const idx = landed ? this.landed : this.landed + keep.length;
        this.m.compose(this.v.set(f.x, f.y, f.z), this.q.setFromEuler(this.e.set(f.rx, f.ry, 0)), this.s.set(1, 1, 1));
        if (landed) {
          // Landed: frozen into the persistent part of the pool.
          this.chunks.setMatrixAt(this.landed, this.m);
          this.chunks.setColorAt(this.landed, this.c.setHex(f.color));
          this.landed++;
        } else keep.push(f);
      }
      keep.forEach((f, k) => {
        this.m.compose(this.v.set(f.x, f.y, f.z), this.q.setFromEuler(this.e.set(f.rx, f.ry, 0)), this.s.set(1, 1, 1));
        this.chunks.setMatrixAt(this.landed + k, this.m);
        this.chunks.setColorAt(this.landed + k, this.c.setHex(f.color));
      });
      this.flying = keep;
      this.chunks.count = this.landed + keep.length;
      this.chunks.instanceMatrix.needsUpdate = true;
      this.chunks.instanceColor.needsUpdate = true;
    }
  }
}
