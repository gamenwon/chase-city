// The new corner building in the running game, broken cell by cell exactly
// where the game's own rules break it (game/buildings.js). Two draw calls:
// what stands, and what has broken; a few more for the moment a part is on
// its way down. The rules know nothing of that moment: a part is gone for
// them at once.
import * as THREE from "three";
import { HERO } from "./site.js";
import { assemble, blockMaterial } from "../../render/downtown/kit.js";
import { recordsGeometry, RECORDS as SIZE } from "../../render/downtown/records.js";
import { ruin } from "../../render/downtown/ruin.js";
import atlasUrl from "../../render/downtown/atlas.webp";
import lightUrl from "../../render/downtown/atlas-l.webp";

const BASE = 0.34; // stands on the pavement
const FALLS = 5; // parts on their way down at once, at most (rows of cells)
const picture = async (url, colour, half) => {
  const t = await new THREE.TextureLoader().loadAsync(url);
  if (half) { const w = t.image.width / 2, h = t.image.height / 2, c = Object.assign(document.createElement("canvas"), { width: w, height: h }), g = c.getContext("2d"); (g.imageSmoothingQuality = "high"), g.drawImage(t.image, 0, 0, w, h), (t.image = c); }
  return Object.assign(t, { colorSpace: colour ? THREE.SRGBColorSpace : THREE.NoColorSpace, anisotropy: 8, premultiplyAlpha: !!colour });
};
export async function loadBlock(view, sim, fx) { return new Block(view, sim, fx); }
class Block {
  constructor(view, sim, fx) {
    Object.assign(this, { view, fx, on: false, want: null, shown: null, pictures: {} });
    this.group = new THREE.Group(), this.group.name = "block";
    view.scene.add(this.group);
    this.install(sim);
  }
  // (Again after a restart: the game makes its cells anew.)
  install(sim) {
    const b = sim.layout.buildings[HERO];
    (this.b = b), (this.source = sim.buildingCells);
    this.ids = [], (this.cells = sim.buildingCells.cells.filter((c, i) => c.building === HERO && this.ids.push(i)).map((c) => ({ c, x: c.x - b.x, z: c.z - b.z, w: c.w, d: c.d })));
    this.group.position.set(b.x, BASE, b.z);
    this.drop(), (this.dead = new Set()), (this.hp = this.cells.map((q) => q.c.hp));
    this.own(this.on);
    if (this.on) this.prime();
  }
  drop() {
    for (const m of [this.mesh, this.ruin, this.fresh, ...(this.falls || [])]) if (m) this.group.remove(m), m.geometry.dispose();
    (this.mesh = this.ruin = this.fresh = null), (this.falls = []), (this.young = new Set()), (this.version = -1), (this.leans = new Map());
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
  // LOW: half the picture, no bumps, without the smallest parts.
  async load(want) {
    const low = want === "low";
    if (this.want !== null && low === (this.want === "low")) return void (this.want = want);
    const [atlas, light] = await Promise.all([picture(atlasUrl, 1, low), picture(lightUrl, 0, low)]);
    for (const t of Object.values(this.pictures)) t.dispose();
    this.material?.dispose(), this.drop();
    (this.want = want), (this.pictures = { atlas, light }), (this.material = blockMaterial(this.pictures, this.view.gfx.uniforms, { bumps: !low }));
    if (this.env) this.setEnv(...this.env);
  }
  prime() {
    if (this.mesh || !this.material) return;
    const g = recordsGeometry(this.want !== "low", this.cells), m = (this.mesh = new THREE.Mesh(g, this.material));
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(g.attributes.position.count), 1)), (this.rest = g.attributes.position.array.slice());
    (m.castShadow = m.receiveShadow = true), this.group.add(m), (this.shown = this.want === "low" ? "low" : "mid");
    this.falls = Array.from({ length: FALLS }, () => {
      const q = new THREE.BufferGeometry();
      for (const [n, a] of Object.entries(g.attributes)) q.setAttribute(n, a);
      q.setIndex(new THREE.BufferAttribute(new Uint32Array(g.attributes.position.count), 1));
      const f = new THREE.Mesh(q, this.material);
      return (f.visible = false), (f.frustumCulled = false), (f.castShadow = f.receiveShadow = true), this.group.add(f), Object.assign(f, { t: -1 });
    });
    this.write();
  }
  // Only the parts still standing are drawn; a cracked one leans a little (less
  // than would open a gap to its neighbour).
  write() {
    const g = this.mesh.geometry, ix = g.index.array, pos = g.attributes.position;
    let n = 0, moved = false;
    this.cells.forEach(({ c }, i) => {
      const [at, count] = g.userData.ranges[i];
      if (!c.alive) return;
      for (let k = 0; k < count; k++) ix[n++] = at + k;
      const lean = 1 - Math.max(0, c.hp) / 70;
      if (lean > 0.02 && this.leans.get(i) !== lean) {
        this.leans.set(i, lean), (moved = true);
        const a = lean * 0.007 * (c.id % 2 ? 1 : -1), b = lean * 0.007 * (c.id % 3 ? 1 : -1);
        for (let k = at; k < at + count; k++) { const y = this.rest[k * 3 + 1]; (pos.array[k * 3] = this.rest[k * 3] + y * a), (pos.array[k * 3 + 2] = this.rest[k * 3 + 2] + y * b), (pos.array[k * 3 + 1] = y - Math.abs(y * a) * 0.3); }
      }
    });
    g.setDrawRange(0, n), (g.index.needsUpdate = true);
    if (moved) pos.needsUpdate = true;
  }
  setEnv(env, night, k) {
    this.env = [env, night, k];
    if (this.material) Object.assign(this.material, { envMap: env, envMapIntensity: k }), (this.material.userData.glow.value = night ? 1 : 0), (this.material.userData.env = k);
  }
  update(sim, dt = 0) {
    if (sim.buildingCells !== this.source) this.install(sim);
    if (!this.on || !this.mesh) return;
    this.sink(dt);
    // (A hit that breaks nothing does not count as a new version there.)
    let hit = false;
    this.cells.forEach(({ c, x, z, w, d }, i) => {
      const lost = this.hp[i] - c.hp;
      if (!lost) return;
      (this.hp[i] = c.hp), (hit = true);
      if (!c.alive || lost < 0) return;
      const b = this.b, right = b.w / 2 - x - w / 2 < 0.1, front = b.d / 2 - z - d / 2 < 0.1, D = c.hitDir || { x: 0, z: -1 };
      if (right || front) this.fx.knock(front && (!right || Math.abs(D.z) > Math.abs(D.x)) ? { x: b.x + x, z: b.z + b.d / 2 + 0.3, dir: [0, 1], power: lost / 70 } : { x: b.x + b.w / 2 + 0.3, z: b.z + z, dir: [1, 0], power: lost / 70 });
    });
    if (this.version === this.source.version && !hit) return;
    this.version = this.source.version;
    const fell = this.cells.filter((q, i) => !q.c.alive && !this.dead.has(i) && this.dead.add(i));
    this.write();
    if (fell.length) this.fall(fell);
    this.rebuild();
  }
  rebuild() {
    if (this.ruin) this.group.remove(this.ruin), this.ruin.geometry.dispose(), (this.ruin = null);
    this.ruin = this.model(ruin(this.cells, SIZE, { skip: this.young, fine: this.want !== "low" }));
  }
  model(k) {
    if (!k.parts.length) return null;
    const m = new THREE.Mesh(assemble(k, SIZE), this.material);
    return (m.castShadow = m.receiveShadow = true), this.group.add(m), m;
  }
  // Parts just broken: they go down row by row along the blow, straight
  // into the ground behind their own dust, and the heap rises in their place.
  fall(cells) {
    const blow = cells[0].c.blow || { x: 0, z: 1, speed: 10 }, ranges = this.mesh.geometry.userData.ranges, size = Math.min(1, (cells.length - 1) / (this.cells.length * 0.55)), time = 0.62 + size * 0.42;
    const at = cells.map((q) => q.x * blow.x + q.z * blow.z), lo = Math.min(...at), step = Math.max(2.2, (Math.max(...at) - lo) / 3 + 0.01);
    for (let row = 0; row < 4; row++) {
      const list = cells.filter((_, i) => Math.floor((at[i] - lo) / step) === row);
      if (!list.length) continue;
      const m = this.falls.find((f) => f.t < 0) || this.falls.reduce((a, b) => (a.t > b.t ? a : b)), ix = m.geometry.index;
      let n = 0;
      for (const q of list) { const [a, count] = ranges[this.cells.indexOf(q)]; for (let i = 0; i < count; i++) ix.array[n++] = a + i; }
      m.geometry.setDrawRange(0, n), (ix.needsUpdate = true);
      Object.assign(m, { t: 0, wait: row * 0.08, time, blow, twist: ((list[0].c.id % 5) - 2) * 0.03, hub: [list.reduce((s, q) => s + q.x, 0) / list.length, list.reduce((s, q) => s + q.z, 0) / list.length] });
      (m.visible = true), m.position.set(0, 0, 0), m.rotation.set(0, 0, 0);
    }
    if (this.rise > this.risen * 0.3) this.young.clear(); // (what is nearly up already just stands)
    for (const q of cells) this.young.add(q);
    if (this.fresh) this.group.remove(this.fresh), this.fresh.geometry.dispose();
    (this.fresh = this.model(ruin(this.cells, SIZE, { only: [...this.young], fine: this.want !== "low" }))), (this.rise = -time * 0.45), (this.risen = time * 0.5), this.fresh && this.fresh.scale.set(1, 0.02, 1);
    this.fx.collapse({ cells: cells.map((q) => ({ x: this.b.x + q.x, z: this.b.z + q.z, w: q.w, d: q.d })), h: SIZE.h, blow, size, time });
  }
  sink(dt) {
    for (const m of this.falls) {
      if (m.t < 0) continue;
      const t = ((m.t += dt) - m.wait) / m.time;
      if (t >= 1) { (m.t = -1), (m.visible = false); continue; }
      if (t <= 0) continue;
      // A shudder, then faster and faster.
      const u = Math.max(0, (t - 0.12) / 0.88), y = u ** 2.1 * (SIZE.h + 1.5), shake = t < 0.2 ? Math.sin(m.t * 90) * 0.012 : 0, a = m.blow.z * 0.16 * u + shake, b = -m.blow.x * 0.16 * u + shake + m.twist * u;
      m.rotation.set(a, 0, b), m.position.set(m.hub[0], 0, m.hub[1]).applyEuler(m.rotation).negate(), (m.position.x += m.hub[0]), (m.position.z += m.hub[1]), (m.position.y -= y);
    }
    if (!this.young.size) return;
    const t = (this.rise += dt) / this.risen;
    if (this.fresh) this.fresh.scale.y = Math.max(0.02, Math.min(1, t));
    if (t >= 1) this.young.clear(), this.fresh && (this.group.remove(this.fresh), this.fresh.geometry.dispose()), (this.fresh = null), this.rebuild();
  }
}
