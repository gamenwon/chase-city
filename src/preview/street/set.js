// Street furniture and dressing of the test district. The game's own lamps,
// trees, bins, hydrants and signs keep their places and rules (they still
// fall over); here each kind is one merged, instanced model instead of one
// draw call per part. Loose things by the garage only move out of the way.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { HERO, CROSSING } from "./site.js";

const PINK = 0xff2f7d, CYAN = 0x23e0ff, INK = 0x1c1a22;
// (Colour above 1 = gives light: the material splits it off again.)
export function part(g, colour, x = 0, y = 0, z = 0, { rx = 0, ry = 0, rz = 0, s = null, lit = 0, shade = null } = {}) {
  g = g.index ? g.toNonIndexed() : g, g.deleteAttribute("uv");
  if (s) g.scale(...s);
  g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z));
  const n = g.attributes.position.count, c = new THREE.Color(colour), a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const k = shade ? shade(g.attributes.position.getY(i), g.attributes.normal.getY(i)) : 1; a.set(lit ? [c.r * lit + 1, c.g * lit + 1, c.b * lit + 1] : [c.r * k, c.g * k, c.b * k], i * 3); }
  return g.setAttribute("color", new THREE.BufferAttribute(a, 3));
}
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d), tube = (a, b, h, n = 10) => new THREE.CylinderGeometry(a, b, h, n);
export function litMaterial(o = {}, glow = { value: 1 }) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, ...o });
  m.onBeforeCompile = (s) => {
    s.uniforms.uLit = glow;
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nuniform float uLit;")
      .replace("#include <color_fragment>", "vec3 lit = max(vColor - 1., vec3(0.)) * step(1., min(vColor.r, min(vColor.g, vColor.b)));\n  diffuseColor.rgb *= dot(lit, lit) > 0. ? vec3(.02) : vColor;")
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n  totalEmissiveRadiance += lit * uLit;");
  };
  m.customProgramCacheKey = () => "streetLit";
  return m;
}
function leaves() {
  const list = [part(tube(0.11, 0.17, 1.7, 7), 0x6b4a34, 0, 0.85, 0), part(box(1.25, 0.12, 1.25), 0x3a3a44, 0, 0.02, 0)];
  for (const [x, y, z, r, c] of [[0, 2.35, 0, 0.95, 0x3f8a46], [0.45, 2.9, 0.2, 0.68, 0x57a24a], [-0.42, 2.8, -0.28, 0.66, 0x4a9447], [0.08, 3.35, -0.1, 0.55, 0x74bb50], [-0.3, 2.15, 0.5, 0.52, 0x35773f]]) {
    const g = new THREE.IcosahedronGeometry(r, 1), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const k = 1 + 0.16 * Math.sin(p.getX(i) * 9 + p.getY(i) * 7 + p.getZ(i) * 11); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.92, p.getZ(i) * k); }
    g.computeVertexNormals();
    list.push(part(g, c, x, y, z, { shade: (q) => 0.5 + 0.62 * Math.min(1, Math.max(0, (q - 1.5) / 2.1)) }));
  }
  return mergeGeometries(list);
}
const MODELS = {
  lamp: () => mergeGeometries([part(tube(0.17, 0.2, 0.5), INK, 0, 0.25), part(tube(0.055, 0.08, 4.4), INK, 0, 2.2), part(tube(0.1, 0.1, 0.3), CYAN, 0, 1.55, 0, { lit: 2.4 }), part(box(0.07, 0.07, 1.35), INK, 0, 4.4, 0.6), part(box(0.05, 0.5, 0.05), INK, 0, 4.2, 0.22, { rx: 0.7 }), part(box(0.26, 0.09, 0.8), INK, 0, 4.38, 1.1), part(box(0.2, 0.03, 0.72), 0xffc27a, 0, 4.32, 1.1, { lit: 5 }), part(box(0.03, 0.75, 0.42), PINK, 0, 3.2, 0.3)]),
  tree: leaves,
  trash: () => mergeGeometries([part(tube(0.31, 0.27, 0.82, 12), 0x2c2a35, 0, 0.42), part(tube(0.325, 0.32, 0.1, 12), PINK, 0, 0.62), part(tube(0.36, 0.34, 0.1, 12), 0x55535f, 0, 0.88), part(tube(0.16, 0.2, 0.06, 10), INK, 0, 0.95)]),
  hydrant: () => mergeGeometries([part(tube(0.22, 0.24, 0.1), 0x8c1d1a, 0, 0.05), part(tube(0.15, 0.17, 0.62), 0xe0332c, 0, 0.4), part(new THREE.SphereGeometry(0.17, 10, 6), 0xe0332c, 0, 0.72), part(tube(0.05, 0.05, 0.12), 0xffbf22, 0, 0.92), part(tube(0.08, 0.08, 0.56), 0xffbf22, 0, 0.52, 0, { rz: Math.PI / 2 }), part(tube(0.09, 0.09, 0.3), 0xffbf22, 0, 0.5, 0.13, { rx: Math.PI / 2 })]),
  sign: () => mergeGeometries([part(tube(0.05, 0.05, 2.5, 8), 0x55535c, 0, 1.25), part(box(0.86, 0.86, 0.07), INK, 0, 2.3), part(box(0.76, 0.76, 0.09), 0x2457c5, 0, 2.3), part(box(0.44, 0.11, 0.11), 0xf4f4f0, 0, 2.42), part(box(0.11, 0.44, 0.11), 0xf4f4f0, 0, 2.24)]),
};
const LOOSE = {
  tyre: () => part(new THREE.TorusGeometry(0.33, 0.14, 8, 18).rotateX(Math.PI / 2), 0x1b1a20, 0, 0.14),
  cone: () => mergeGeometries([part(box(0.46, 0.05, 0.46), INK, 0, 0.03), part(tube(0.05, 0.19, 0.66, 12), 0xff6a1a, 0, 0.36), part(tube(0.105, 0.14, 0.15, 12), 0xf4f4f0, 0, 0.42)]),
  drum: () => mergeGeometries([part(tube(0.31, 0.31, 0.9, 14), 0x1f9fc4, 0, 0.45), ...[0.06, 0.32, 0.6, 0.86].map((y) => part(tube(0.33, 0.33, 0.05, 14), 0x15788f, 0, y))]),
  crate: () => mergeGeometries([part(box(0.66, 0.5, 0.5), 0x9a6a3c, 0, 0.27), ...[-0.24, 0.24].map((x) => part(box(0.08, 0.54, 0.54), 0x6e4826, x, 0.27))]),
  board: () => mergeGeometries([part(box(0.66, 1, 0.05), INK, 0, 0.55, 0.12, { rx: -0.2 }), part(box(0.66, 1, 0.05), INK, 0, 0.55, -0.12, { rx: 0.2 }), ...[0, 1, 2].map((i) => part(box(0.4, 0.06, 0.03), i === 1 ? CYAN : PINK, 0, 0.8 - i * 0.2, 0.12 + i * 0.045, { rx: -0.2, rz: 0.4, lit: 3 }))]),
};
// kind, x, z from the garage's street corner, height, turn
const PLACES = [["tyre", -9.4, 1.0, 0], ["tyre", -9.4, 1.0, 0.27], ["tyre", -9.38, 1.03, 0.54], ["tyre", -8.75, 1.35, 0], ["tyre", -8.72, 1.3, 0.27], ["drum", -5.2, 0.75, 0], ["drum", -4.75, 1.2, 0], ["crate", -5.1, 1.75, 0, 0.3], ["crate", -5.1, 1.75, 0.52, 0.7], ["board", -2.7, 1.9, 0, 0.35], ["cone", -7.9, 3.1, 0], ["cone", -6.6, 3.2, 0], ["cone", -1.1, 3, 0], ["cone", 0.3, 2.2, 0], ["tyre", -0.6, 1.1, 0], ["tyre", -0.6, 1.1, 0.27], ["drum", 0.25, 0.7, 0], ["cone", 14.3, 14.2, 0], ["cone", 14.8, 12.8, 0], ["crate", 15.4, 13.6, 0, 0.5]];

export class StreetSet {
  constructor(view, layout, look) {
    Object.assign(this, { view, layout, on: false, glow: { value: 1 } });
    this.material = litMaterial({}, this.glow);
    this.group = new THREE.Group();
    view.scene.add(this.group);
    this.o = new THREE.Object3D(), (this.m = new THREE.Matrix4()), (this.zero = new THREE.Matrix4().makeScale(0, 0, 0));
    const b = layout.buildings[HERO];
    this.corner = [b.x + b.w / 2, b.z + b.d / 2];
    this.loose = Object.entries(LOOSE).map(([kind, make]) => { const at = PLACES.filter((p) => p[0] === kind), m = this.inst(make(), at.length); return { m, list: at.map(([, x, z, y, turn = 0]) => ({ home: [this.corner[0] + x, y, this.corner[1] + z, turn] })) }; });
    this.paint = streetPaint();
    this.paint.position.set(CROSSING.x, 0.128, CROSSING.z);
    this.group.add(this.paint);
    this.apron = forecourt();
    this.apron.position.set(b.x, 0.375, this.corner[1] + 1.55);
    this.group.add(this.apron);
    this.reset();
  }
  inst(g, n) { const m = new THREE.InstancedMesh(g, this.material, n); (m.castShadow = m.receiveShadow = true), (m.frustumCulled = false), this.group.add(m); return m; }
  reset() { for (const l of this.loose) for (const q of l.list) Object.assign(q, { x: q.home[0], y: q.home[1] + (q.home[0] > this.corner[0] + 1 || q.home[2] > this.corner[1] ? 0.38 : 0.38), z: q.home[2], turn: q.home[3], tilt: 0, v: null }); this.dirty = true; }
  set(on, night) {
    this.on = this.group.visible = on, (this.glow.value = night ? 1 : 0.45);
    if (this.props) this.claim(on);
  }
  // The game's prop meshes: hidden while ours stand in their places.
  claim(on) { for (const g of this.view.cityLife.propMeshes || []) if (MODELS[g.kind]) for (const { mesh } of g.meshes) mesh.visible = !on; }
  update(sim, dt) {
    if (!this.on) return;
    const life = this.view.cityLife;
    if (this.props !== life.propMeshes) {
      for (const p of this.mine || []) this.group.remove(p.mesh), p.mesh.dispose();
      this.props = life.propMeshes, this.claim(true);
      this.mine = this.props.filter((g) => MODELS[g.kind]).map((g) => ({ g, mesh: this.inst(((this.models ||= {})[g.kind] ||= MODELS[g.kind]()), g.props.length), states: [] }));
    }
    // (Only those round the view are sent to be drawn; the list is made
    // again every few metres.)
    const f = this.view.cameraRig.follow, far = this.view.cameraRig.mobile ? 52 : 74, moved = !this.from || Math.hypot(f.x - this.from[0], f.z - this.from[1]) > 6;
    if (moved) this.from = [f.x, f.z];
    for (const q of this.mine) {
      const { g, mesh, states } = q;
      let any = false;
      if (moved || !q.near) (q.near = g.props.filter((p) => Math.hypot(p.x - f.x + 6, p.z - f.z + 9) < far)), (states.length = 0), (mesh.count = q.near.length);
      q.near.forEach((p, i) => {
        const key = p.state === "stand" && !p.wobble ? "s" : p.state === "down" ? "d" : 0;
        if (key && states[i] === key) return;
        (states[i] = key), (any = true), life.propMatrix(p, this.m), mesh.setMatrixAt(i, this.m);
      });
      if (any) mesh.instanceMatrix.needsUpdate = true;
    }
    // Loose things: knocked by whatever drives into them, then lie.
    const cars = [sim.player, ...sim.police.filter((c) => c.state === "active")];
    for (const { m, list } of this.loose) {
      let any = this.dirty;
      list.forEach((q, i) => {
        for (const c of cars) {
          const dx = q.x - c.x, dz = q.z - c.z, d = Math.hypot(dx, dz), s = Math.hypot(c.vx, c.vz);
          if (d < 1.6 && s > 2 && q.y < 2.4 && (!q.v || q.v[1] < 0.5)) q.v = [c.vx * 0.75 + (dx / (d || 1)) * 4, 2.5 + s * 0.2, c.vz * 0.75 + (dz / (d || 1)) * 4, 4 + (i % 5)];
        }
        if (q.v) {
          const v = q.v;
          (any = true), (v[1] -= 19 * dt), (q.x += v[0] * dt), (q.y += v[1] * dt), (q.z += v[2] * dt), (q.turn += v[3] * dt), (q.tilt += v[3] * dt);
          if (q.y < 0.3) { (q.y = 0.3), (v[1] *= -0.4), (v[0] *= 0.7), (v[2] *= 0.7), (v[3] *= 0.6); if (Math.hypot(...v) < 1.2) (q.v = null), (q.tilt = Math.PI / 2); }
        }
        this.o.position.set(q.x, q.y, q.z), this.o.rotation.set(q.tilt, q.turn, 0), this.o.updateMatrix(), m.setMatrixAt(i, this.o.matrix);
      });
      if (any) m.instanceMatrix.needsUpdate = true;
    }
    this.dirty = false;
  }
}
const scuff = (g, w, h, R, n) => { (g.globalCompositeOperation = "destination-out"); for (let i = 0; i < n; i++) (g.globalAlpha = R() * 0.6), g.fillRect(R() * w, R() * h, R() ** 3 * 40 + 1, R() ** 3 * 12 + 1); };
const decal = (c, w, d, opacity) => {
  const t = new THREE.CanvasTexture(c), m = new THREE.MeshStandardMaterial({ map: t, transparent: true, opacity, roughness: 0.7, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 });
  (t.colorSpace = THREE.SRGBColorSpace), (t.anisotropy = 8), (m.userData.wholeCar = true), (m.userData.env = 1);
  const q = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), m);
  return (q.receiveShadow = true), (q.renderOrder = -2), q;
};
// The garage's own pavement: hatched bays, chevrons into the open one, a
// sweep of the mural's three colours, drips and footprints of paint.
function forecourt() {
  const w = 640, h = 176, c = Object.assign(document.createElement("canvas"), { width: w, height: h }), g = c.getContext("2d"), k = 64;
  let s = 33;
  const R = () => ((s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0) / 4294967296);
  [["#ff2f7d", 0], ["#ffbf22", 18], ["#23e0ff", 36]].forEach(([colour, o]) => { (g.strokeStyle = colour), (g.lineWidth = 16), g.beginPath(), g.moveTo(w, 26 + o), g.bezierCurveTo(w * 0.8, 26 + o, w * 0.78, 110 + o, w * 0.62, 112 + o), g.lineTo(w * 0.56, 112 + o), g.stroke(); });
  for (const [x, open] of [[(-3.05 + 5) * k, true], [(0.75 + 5) * k, false]]) {
    (g.strokeStyle = "#f4efe6"), (g.lineWidth = 7), g.strokeRect(x - 96, 6, 192, h - 14);
    if (open) for (let i = 0; i < 3; i++) (g.fillStyle = i === 1 ? "#ff2f7d" : "#ffbf22"), g.beginPath(), [[-58, 58], [0, 24], [58, 58], [58, 34], [0, 0], [-58, 34]].forEach(([a, b], j) => g[j ? "lineTo" : "moveTo"](x + a, 22 + b + i * 44)), g.fill();
    else { g.save(), g.beginPath(), g.rect(x - 90, 12, 180, h - 26), g.clip(), (g.fillStyle = "#ffbf22"); for (let i = -3; i < 9; i++) g.beginPath(), g.moveTo(x - 90 + i * 40, h), g.lineTo(x - 72 + i * 40, h), g.lineTo(x + 40 + i * 40, 0), g.lineTo(x + 22 + i * 40, 0), g.fill(); g.restore(); }
  }
  for (let i = 0; i < 46; i++) (g.fillStyle = ["#ff2f7d", "#23e0ff", "#ffbf22", "#f4efe6"][i & 3]), g.beginPath(), g.arc(R() * w, R() * h, R() ** 3 * 9 + 1, 0, 7), g.fill();
  scuff(g, w, h, R, 900);
  return decal(c, 10, 2.75, 0.9);
}
// Street art on the crossing: a worn ring and arrows, driven over for years.
function streetPaint() {
  const n = 512, c = Object.assign(document.createElement("canvas"), { width: n, height: n }), g = c.getContext("2d");
  let s = 21;
  const R = () => ((s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0) / 4294967296);
  g.translate(n / 2, n / 2);
  const ring = (r, w, colour, a = 0, b = 7) => { g.beginPath(), g.arc(0, 0, r, a, b), (g.lineWidth = w), (g.strokeStyle = colour), g.stroke(); };
  ring(226, 12, "#f4efe6"), ring(200, 22, "#ff2f7d", 0.4, 2.7), ring(200, 22, "#23e0ff", 3.5, 5.9);
  g.rotate(-Math.PI / 4);
  for (let i = -1; i < 2; i++) (g.fillStyle = ["#ffbf22", "#f4efe6", "#ffbf22"][i + 1]), g.beginPath(), [[-105, 62], [0, -30], [105, 62], [105, 14], [0, -80], [-105, 14]].forEach(([x, y], k) => g[k ? "lineTo" : "moveTo"](x, y + i * 74)), g.fill();
  g.setTransform(1, 0, 0, 1, 0, 0), (g.globalCompositeOperation = "destination-out");
  for (let i = 0; i < 1500; i++) (g.globalAlpha = R() * 0.55), g.fillRect(R() * n, R() * n, R() ** 3 * 46 + 1, R() ** 3 * 14 + 1);
  const t = new THREE.CanvasTexture(c);
  (t.colorSpace = THREE.SRGBColorSpace), (t.anisotropy = 8);
  const m = new THREE.MeshStandardMaterial({ map: t, transparent: true, opacity: 0.86, roughness: 0.7, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 });
  m.userData.wholeCar = true, (m.userData.env = 1);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(9.4, 9.4).rotateX(-Math.PI / 2), m);
  mesh.receiveShadow = true, (mesh.renderOrder = -2);
  return mesh;
}
