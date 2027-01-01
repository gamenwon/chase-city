// Not shown at present: the first test building (DASH GARAGE), kept for the
// garages to come. The corner is block.js now.
// The test garage in the running game: shown at the level its size on
// screen calls for, broken cell by cell exactly where the game's own rules
// break it (game/buildings.js). One draw call whatever is left standing.
import * as THREE from "three";
import { HERO } from "./site.js";
import { buildingGeometry, highMaterial, bakedBuildingMaterial, SIZE } from "./building.js";
import artUrl from "./baked/art.webp";
import houseUrl from "./baked/house.webp";
import normalUrl from "./baked/house-n.webp";
import lightUrl from "./baked/house-l.webp";

// Height on screen (real pixels) from which "auto" shows MID, not LOW.
const SWITCH = 150;
const BASE = 0.34; // stands on the pavement
const image = async (url, colour, size) => {
  const t = await new THREE.TextureLoader().loadAsync(url);
  if (size) { const c = Object.assign(document.createElement("canvas"), { width: size, height: size }); c.getContext("2d").drawImage(t.image, 0, 0, size, size), (t.image = c); }
  return Object.assign(t, { colorSpace: colour ? THREE.SRGBColorSpace : THREE.NoColorSpace, anisotropy: 8 });
};
// What shows where a neighbouring part has gone: floors, rooms, torn brick.
function sectionPicture() {
  const c = Object.assign(document.createElement("canvas"), { width: 128, height: 384 }), g = c.getContext("2d");
  let s = 9;
  const R = () => ((s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0) / 4294967296);
  g.fillStyle = "#241c22", g.fillRect(0, 0, 128, 384);
  for (const [y, h, a, b] of [[14, 158, "#8d4a35", "#3a2023"], [190, 180, "#5b5f6e", "#23232c"]]) { const q = g.createLinearGradient(0, y, 0, y + h); q.addColorStop(0, b), q.addColorStop(0.75, a), (g.fillStyle = q), g.fillRect(0, y, 128, h); }
  for (let i = 0; i < 90; i++) (g.fillStyle = `rgba(0,0,0,${R() * 0.3})`), g.fillRect(R() * 128, R() * 384, R() * 24, R() * 6);
  g.fillStyle = "#c9a37a", g.fillRect(18, 196, 26, 3), g.fillRect(70, 30, 30, 3);
  for (const y of [0, 172, 370]) { (g.fillStyle = "#a39b90"), g.fillRect(0, y, 128, 16); for (let i = 0; i < 26; i++) (g.fillStyle = i % 2 ? "#7d766c" : "#bdb5a8"), g.fillRect(R() * 128, y + 9 + R() * 5, 3 + R() * 9, 3 + R() * 6); for (let i = 0; i < 6; i++) (g.fillStyle = "#6a3a26"), g.fillRect(8 + i * 21, y + 14, 2, 6 + R() * 10); }
  for (const x of [0, 118]) for (let y = 0; y < 384; y += 6) (g.fillStyle = R() > 0.5 ? "#a8452f" : "#7c2f22"), g.fillRect(x ? x + R() * 6 : 0, y, 4 + R() * 7, 5);
  const t = new THREE.CanvasTexture(c);
  return (t.colorSpace = THREE.SRGBColorSpace), t;
}
export async function loadHero(view, sim, fx) {
  return new Hero(view, sim, fx, {});
}
class Hero {
  constructor(view, sim, fx, pictures) {
    Object.assign(this, { view, fx, pictures, on: false, want: "auto", shown: null, levels: {} });
    this.group = new THREE.Group();
    view.scene.add(this.group);
    this.section = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0), new THREE.MeshStandardMaterial({ map: sectionPicture(), roughness: 1 }), 96);
    this.section.material.userData.wholeCar = true, (this.section.material.userData.env = 1);
    this.floor = new THREE.Mesh(new THREE.PlaneGeometry(SIZE.w, SIZE.d).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x57535c, roughness: 0.75 }));
    this.heaps = new THREE.InstancedMesh(heapGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true }), 32);
    for (const m of [this.section, this.heaps]) (m.count = 0), (m.frustumCulled = false);
    for (const m of [this.section, this.floor, this.heaps]) (m.receiveShadow = true), this.group.add(m);
    this.heaps.castShadow = true;
    this.install(sim);
  }
  // (Again after a restart: the game makes its cells anew.)
  install(sim) {
    const b = sim.layout.buildings[HERO];
    this.b = b, (this.source = sim.buildingCells);
    this.ids = [], (this.cells = sim.buildingCells.cells.filter((c, i) => c.building === HERO && this.ids.push(i)).map((c) => ({ c, x: c.x - b.x, z: c.z - b.z, w: c.w, d: c.d })));
    this.group.position.set(b.x, BASE, b.z), this.floor.position.y = 0.09;
    for (const l of Object.values(this.levels)) this.group.remove(l.mesh), l.geometry.dispose();
    (this.levels = {}), (this.shown = null), (this.version = -1), (this.dead = new Set());
    this.own(this.on);
    if (this.on) this.prime();
  }
  // Draw it instead of the game's own version of this building, or not.
  own(on) {
    this.on = this.group.visible = on;
    const G = this.view.cells;
    if (!G.mesh) return;
    if (this.stolenFrom !== G.ids) (this.stolenFrom = G.ids), (this.stolen = this.ids.map((i) => G.ids[i]));
    this.ids.forEach((i, k) => {
      const id = this.stolen[k];
      G.ids[i] = on ? -1 : id;
      if (id >= 0) G.mesh.setVisibleAt(id, !on);
    });
    // (Its lit windows of the game's night lights too.)
    const N = this.view.night, r = N.ranges[HERO];
    if (r && !r.gone) { for (let k = r.start; k < r.start + r.count; k++) N.placeWindow(k, N.winList[k], on ? 0 : 1); N.windows.instanceMatrix.needsUpdate = true; }
    (G.rubble.visible = G.chunks.visible = !on), (G.version = on ? G.version : -1);
  }
  level(id) {
    if (this.levels[id]) return this.levels[id];
    const P = this.pictures, U = this.view.gfx.uniforms, material = (this.materials ||= {})[id] ||= id === "high" ? highMaterial(P.art, U) : bakedBuildingMaterial(id === "mid" ? P : { map: P.mapS || P.map, normals: P.normals || null, light: P.lightS || P.light }, { normal: id === "mid" });
    material.userData.glow ||= { value: 0 };
    const geometry = buildingGeometry(id, this.cells), mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = mesh.receiveShadow = true, (mesh.visible = false);
    geometry.setIndex(new THREE.BufferAttribute(new Uint32Array(geometry.attributes.position.count), 1));
    this.group.add(mesh);
    const l = (this.levels[id] = { mesh, geometry, rest: geometry.attributes.position.array.slice(), leans: new Map() });
    this.write(l);
    return l;
  }
  // Only the cells still standing are drawn; a cracked one leans a little.
  write(l) {
    const ix = l.geometry.index.array, pos = l.geometry.attributes.position;
    let n = 0, moved = false;
    this.cells.forEach(({ c, x, z }, i) => {
      const [at, count] = l.geometry.userData.ranges[i];
      if (!c.alive) return;
      for (let k = 0; k < count; k++) ix[n++] = at + k;
      const lean = 1 - Math.max(0, c.hp) / 70;
      if (lean > 0.02 && l.leans.get(i) !== lean) {
        l.leans.set(i, lean), (moved = true);
        const a = lean * 0.05 * (c.id % 2 ? 1 : -1), b = lean * 0.045 * (c.id % 3 ? 1 : -1);
        for (let k = at; k < at + count; k++) { const y = l.rest[k * 3 + 1]; pos.array[k * 3] = l.rest[k * 3] + y * a, (pos.array[k * 3 + 2] = l.rest[k * 3 + 2] + y * b), (pos.array[k * 3 + 1] = y - Math.abs(y * a) * 0.3); }
      }
    });
    l.geometry.setDrawRange(0, n), (l.geometry.index.needsUpdate = true);
    if (moved) pos.needsUpdate = true;
  }
  // Its pictures, only those the look needs (the others are let go).
  async load(want) {
    const need = { high: ["art"], mid: ["map", "normals", "light"], low: ["mapS", "lightS"], auto: ["map", "normals", "light"] }[want], P = this.pictures;
    const from = { art: [artUrl, 1], map: [houseUrl, 1], normals: [normalUrl], light: [lightUrl, 0, 512], mapS: [houseUrl, 1, 512], lightS: [lightUrl, 0, 256] };
    await Promise.all(need.map(async (k) => (P[k] ||= await image(...from[k]))));
    this.want = want;
    for (const k of Object.keys(P)) if (!need.includes(k)) P[k].dispose(), delete P[k];
    // (Models made with a picture that has gone are made again when shown.)
    for (const [id, l] of Object.entries(this.levels)) if (!this.ready(id)) this.group.remove(l.mesh), l.geometry.dispose(), this.materials[id]?.dispose(), delete this.levels[id], delete this.materials[id], this.shown === id && (this.shown = null);
  }
  ready(id) { const P = this.pictures; return !!{ high: P.art, mid: P.map, low: P.mapS || P.map }[id]; }
  // Made ready before the first frame, so no switch ever makes it wait.
  prime() { for (const id of this.want === "auto" ? ["mid", "low"] : [this.want]) this.level(id); }
  setEnv(env, night, k) {
    this.env = [env, night, k];
    for (const m of [...Object.values(this.materials || {}), this.floor.material, this.section.material]) if (m.envMap !== env || true) (m.envMap = env), (m.envMapIntensity = k), m.userData.glow && (m.userData.glow.value = night ? 1 : 0), (m.userData.env = k);
  }
  pixels() {
    const cam = this.view.camera, d = cam.position.distanceTo(this.group.position);
    return ((SIZE.h + 4.5) / (2 * d * Math.tan((cam.fov * Math.PI) / 360))) * cam.zoom * this.view.renderer.domElement.height;
  }
  update(sim) {
    if (sim.buildingCells !== this.source) this.install(sim);
    if (!this.on) return;
    const px = this.pixels();
    let id = this.want;
    if (id === "auto") {
      // (A tenth of slack, so it never flickers between two.)
      id = px > SWITCH * (this.shown === "mid" ? 0.9 : 1.05) ? "mid" : "low";
    }
    if (id !== this.shown) {
      const l = this.level(id);
      if (this.env) this.setEnv(...this.env);
      for (const q of Object.values(this.levels)) q.mesh.visible = q === l;
      this.write(l), (this.shown = id);
    }
    if (this.version !== this.source.version) {
      this.version = this.source.version;
      this.write(this.levels[this.shown]), this.wounds();
      for (const [i, { c, x, z, w, d }] of this.cells.entries()) if (!c.alive && !this.dead.has(i)) this.dead.add(i), this.fx.collapse({ x: this.b.x + x, z: this.b.z + z, w, d, h: SIZE.h, blow: c.blow || { x: 0, z: 1, speed: 10 } });
    }
  }
  // Open sides next to a gap, and a heap where each part came down.
  wounds() {
    const o = new THREE.Object3D();
    let n = 0, h = 0;
    for (const a of this.cells) {
      if (!a.c.alive) {
        if (!a.c.cleared) o.position.set(a.x, 0.05, a.z), o.rotation.set(0, a.c.id * 1.9, 0), o.scale.set(a.w / 2.4, 0.8 + (a.c.id % 4) * 0.18, a.d / 2.4), o.updateMatrix(), this.heaps.setMatrixAt(h++, o.matrix);
        continue;
      }
      for (const [dx, dz, turn] of [[1, 0, Math.PI / 2], [-1, 0, -Math.PI / 2], [0, 1, 0], [0, -1, Math.PI]]) {
        if (!this.cells.some((q) => !q.c.alive && Math.abs(q.x - a.x - dx * a.w) < 0.1 && Math.abs(q.z - a.z - dz * a.d) < 0.1)) continue;
        o.position.set(a.x + dx * (a.w / 2 - 0.01), 0, a.z + dz * (a.d / 2 - 0.01)), o.rotation.set(0, turn, 0), o.scale.set(dx ? a.d : a.w, SIZE.h, 1), o.updateMatrix(), this.section.setMatrixAt(n++, o.matrix);
      }
    }
    (this.section.count = n), (this.heaps.count = h), (this.section.instanceMatrix.needsUpdate = this.heaps.instanceMatrix.needsUpdate = true);
  }
}
function heapGeometry() {
  const pos = [], nor = [], col = [], c = new THREE.Color();
  let s = 77;
  const R = () => ((s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0) / 4294967296);
  for (let i = 0; i < 46; i++) {
    const a = R() * 6.3, r = Math.sqrt(R()) * 1.45, k = i < 9 ? 1.5 : 0.6, g = new THREE.BoxGeometry((0.25 + R() * 0.6) * k, (0.12 + R() * 0.2) * (k > 1 ? 1.1 : 1), (0.2 + R() * 0.4) * k).toNonIndexed();
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(Math.cos(a) * r, (1.45 - r) * 0.42 * R() + 0.08, Math.sin(a) * r), new THREE.Quaternion().setFromEuler(new THREE.Euler(R() - 0.5, R() * 6, R() - 0.5)), new THREE.Vector3(1, 1, 1)));
    c.setHex([0xb8452f, 0x8c3326, 0xa39b90, 0x7d766c, 0xb8452f, 0x4a3f3c, 0xe9dfcd][(R() * 7) | 0]);
    pos.push(...g.attributes.position.array), nor.push(...g.attributes.normal.array);
    for (let j = 0; j < 36; j++) col.push(c.r, c.g, c.b);
  }
  const g = new THREE.BufferGeometry();
  for (const [k, a] of [["position", pos], ["normal", nor], ["color", col]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, 3));
  return g;
}
