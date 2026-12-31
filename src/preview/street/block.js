// The new corner building in the running game, broken cell by cell exactly
// where the game's own rules break it (game/buildings.js). Two draw calls:
// what stands, and what has broken.
import * as THREE from "three";
import { HERO } from "./site.js";
import { assemble, blockMaterial } from "../../render/downtown/kit.js";
import { recordsGeometry, RECORDS as SIZE } from "../../render/downtown/records.js";
import { ruin } from "../../render/downtown/ruin.js";
import atlasUrl from "../../render/downtown/atlas.webp";
import lightUrl from "../../render/downtown/atlas-l.webp";

const BASE = 0.34; // stands on the pavement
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
    this.drop(), (this.dead = new Set());
    this.own(this.on);
    if (this.on) this.prime();
  }
  drop() {
    for (const m of [this.mesh, this.ruin]) if (m) this.group.remove(m), m.geometry.dispose();
    (this.mesh = this.ruin = null), (this.version = -1), (this.leans = new Map());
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
    this.write();
  }
  // Only the parts still standing are drawn; a cracked one leans a little.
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
        const a = lean * 0.03 * (c.id % 2 ? 1 : -1), b = lean * 0.03 * (c.id % 3 ? 1 : -1);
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
  update(sim) {
    if (sim.buildingCells !== this.source) this.install(sim);
    if (!this.on || !this.mesh || this.version === this.source.version) return;
    this.version = this.source.version;
    this.write();
    if (this.ruin) this.group.remove(this.ruin), this.ruin.geometry.dispose(), (this.ruin = null);
    const k = ruin(this.cells, SIZE);
    if (k.parts.length) (this.ruin = new THREE.Mesh(assemble(k, SIZE), this.material)), (this.ruin.castShadow = this.ruin.receiveShadow = true), this.group.add(this.ruin);
    for (const [i, { c, x, z, w, d }] of this.cells.entries()) if (!c.alive && !this.dead.has(i)) this.dead.add(i), this.fx.collapse({ x: this.b.x + x, z: this.b.z + z, w, d, h: SIZE.h, blow: c.blow || { x: 0, z: 1, speed: 10 } });
  }
}
