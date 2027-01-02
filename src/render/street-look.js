// C's new city look in the game itself (15th round, integration). Until
// now it lived only on C's graphics test page (street.html): here the same modules are connected to the running
// game, for the whole DOWNTOWN, whatever city the run generated. Nothing is
// drawn anew: the buildings, road paint, light, street furniture and
// effects are C's, with C's numbers.
//
//   light       Look (look.js): low warm sun / wet neon night, ground
//               pictures (shade, damp, dirt, rubber), lamp pools, the
//               street reflection for paint and wet asphalt
//   buildings   Quarter (quarter.js) over every ordinary DOWNTOWN building
//               of the city: C's kit (render/downtown), one mesh, one
//               material (the corner shop's atlas); those that break cell
//               by cell, landmarks and the facilities stay the game's
//   road paint  roadArt (render/downtown/road.js) over the whole city
//   furniture   StreetSet (set.js): lamps, trees, bins, hydrants and signs
//               as merged instanced models, in the game's own places
//   effects     StreetFx (fx.js): solid dust, fire and smoke, debris,
//               sparks, light of fires: at every explosion, every building
//               part and whole building that comes down, every knock
//   dust        the rules' dust clouds (game/dust-cloud.js) drawn with the
//               same puffs through the link (render/dust-link.js): where,
//               how big and how long is the rule's
//
// The picture only: nothing here reads the dice or writes the simulation,
// so the rules, collisions, police and their sight are the same with it or
// without it (tests/browser/v140-r14-quality.spec.js runs the same game in
// every option). Switched by the graphics quality (render/quality.js):
// LOW, STANDARD, HIGH each with C's settings (presets.js); ?quality=off is
// the game before any of it.
import * as THREE from "three";
import { PRESETS } from "../preview/street/presets.js";
import { Look } from "../preview/street/look.js";
import { Quarter } from "../preview/street/quarter.js";
import { StreetFx } from "../preview/street/fx.js";
import { StreetSet } from "../preview/street/set.js";
import { blockMaterial } from "./downtown/kit.js";
import atlasUrl from "./downtown/atlas.webp";
import lightUrl from "./downtown/atlas-l.webp";
import { DUST_VIEW, HIDE } from "./dust-link.js";

// Dice of its own (as C's fx.js): what is drawn never takes a throw from
// the game's.
let seed = 9173;
const dice = () => ((seed = (Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0) / 4294967296);

// The maps in the new look (C has made DOWNTOWN's; PORT, MINE and the
// others keep theirs).
export const STREET_MAPS = ["downtown"];
// How far the light picture reaches: the whole city (C's page: 72 m round
// its crossing), at a size that keeps lamp pools soft.
const CITY = 216, POOLS = 1024;

// C's picture loader (block.js): LOW half size.
async function picture(url, colour, half) {
  const t = await new THREE.TextureLoader().loadAsync(url);
  if (half && typeof document !== "undefined") {
    const w = t.image.width / 2, h = t.image.height / 2, c = Object.assign(document.createElement("canvas"), { width: w, height: h }), g = c.getContext("2d");
    (g.imageSmoothingQuality = "high"), g.drawImage(t.image, 0, 0, w, h), (t.image = c);
  }
  return Object.assign(t, { colorSpace: colour ? THREE.SRGBColorSpace : THREE.NoColorSpace, anisotropy: 8, premultiplyAlpha: !!colour });
}

// Which buildings of a city wear C's kit: the ordinary ones in the world
// batch (not the cell-by-cell ones, render/cells.js; not landmarks).
export function streetBuildings(layout, entries) {
  const out = [];
  layout.buildings.forEach((b, i) => {
    if (b.destructible || b.monument || b.landmark || b.facility) return;
    if (entries?.[i]?.batchId === undefined) return;
    out.push(i);
  });
  return out;
}

export class StreetLook {
  constructor(view) {
    this.view = view;
    this.on = false;
    this.id = null; // the quality option it was set for
    this.want = null;
    this.layout = null;
    this.parts = null; // what is built for the current city
    this.pictures = null;
    this.material = null;
    this.fx = null;
    this.seenCollapse = new WeakSet();
    this.cells = new Map(); // cell index -> alive a frame ago
    this.dust = new Map(); // rules' cloud id -> its look
    this.stats = { collapses: 0, parts: 0, dust: 0 };
    // (The game's own time of day resets the light: ours goes on top.)
    const time = view.applyTimeOfDay.bind(view);
    view.applyTimeOfDay = (t) => {
      time(t);
      if (this.on && this.parts) this.relight();
    };
  }
  // The option's settings (C's PRESETS), or off. Loads what it needs once.
  // It shows only on the maps of STREET_MAPS (frame() checks the run's map).
  async use(id) {
    const want = (this.want = id && PRESETS[id]?.on ? id : null);
    if (!want) return this.off();
    const p = PRESETS[want], low = p.house === "low";
    if (!this.pictures || this.pictures.low !== low) {
      const [atlas, light] = await Promise.all([picture(atlasUrl, 1, low), picture(lightUrl, 0, low)]);
      if (this.want !== want) return (atlas.dispose(), light.dispose());
      for (const t of [this.pictures?.atlas, this.pictures?.light]) t?.dispose();
      this.material?.dispose();
      this.pictures = { atlas, light, low };
      this.material = blockMaterial({ atlas, light }, this.view.gfx.uniforms, { bumps: !low });
    }
    if (this.want !== want) return;
    if (this.parts) this.teardown(); // (the new option's fineness)
    this.id = want;
    this.preset = p;
    this.on = true;
    this.shown = false;
  }
  off() {
    this.want = null;
    this.on = false;
    this.id = null;
    this.hide();
  }
  // Out of the picture (off, or a map not in the new look).
  hide() {
    if (this.parts) this.teardown();
    if (this.shown) {
      this.fx?.set(false);
      if (this.view.dustLink?.effect === this) this.view.setDustEffect(null);
    }
    this.shown = false;
  }
  // Everything for the current city (again when the city changes).
  build(sim = this.sim) {
    const V = this.view, L = V.layout;
    if (!sim || !V.world) return;
    if (this.parts && this.layout === L) return this.dress();
    if (this.parts) this.teardown();
    this.layout = L;
    const list = streetBuildings(L, V.world.entries), lamps = (sim.city?.props || []).filter((q) => q.kind === "lamp").map((q) => ({ x: q.x + Math.sin(q.angle || 0) * 1.1, z: q.z + Math.cos(q.angle || 0) * 1.1 }));
    const start = sim.player || { x: 0, z: 0 };
    const look = new Look(V, L, lamps, list.map((i) => L.buildings[i]), { centre: { x: 0, z: 0 }, pool: CITY, corner: null, eye: { x: start.x, z: start.z }, size: POOLS });
    const quarter = new Quarter(V, L, { list, wear: {}, centre: { x: 0, z: 0 }, reach: CITY });
    const set = new StreetSet(V, L, null, { loose: false });
    this.parts = { look, quarter, set, pools: V.night.pools.material.opacity };
    this.dress();
  }
  // The option's settings on what is built.
  dress() {
    const { quarter, set } = this.parts, p = this.preset;
    quarter.dress(this.material, p.house !== "low");
    quarter.own(true);
    set.set(true, this.view.tod === "night");
    this.relight();
  }
  // Light, reflections and the surfaces that mirror them, by day or night.
  relight() {
    const V = this.view, { look, quarter, set } = this.parts, p = this.preset, night = V.tod === "night", q = V.quality;
    look.shadow = { half: q?.settings?.shadowHalf ?? 46, map: q?.settings?.shadowMap ?? 2048 };
    look.set(true, night, p);
    // (The shadow square follows the drawn view along the new sun: quality.js.)
    q?.aim?.(look.dir);
    const env = look.env;
    if (this.material) Object.assign(this.material, { envMap: env, envMapIntensity: night ? 0.5 : 0.4 }), (this.material.userData.glow.value = night ? 1 : 0), (this.material.userData.env = night ? 0.5 : 0.4), (this.material.needsUpdate = true);
    Object.assign(quarter.roadLook, { envMap: env, envMapIntensity: 0.3 });
    set.set(true, night), Object.assign(set.material, { envMap: env, envMapIntensity: 0.35 });
    for (const m of Object.values(V.gfx.vehicleMats || {})) (m.envMap = env || V.gfx.env), (m.envMapIntensity = (night ? 0.7 : 0.9) * (m.userData.env ?? 1)), (m.needsUpdate = true);
    V.night.pools.material.opacity = 0.16;
    V.playerModelId = null; // (its paint mirrors the new surroundings)
    q?.regrade?.();
  }
  teardown() {
    const V = this.view, { look, quarter, set, pools } = this.parts;
    this.parts = null; // (look.set(false) puts the game's light back: no relight of ours)
    quarter.own(false);
    V.scene.remove(quarter.group), quarter.mesh?.geometry.dispose(), quarter.road.geometry.dispose(), quarter.roadLook.map?.dispose(), quarter.roadLook.dispose();
    for (const g of quarter.whole || []) g.dispose();
    for (const m of quarter.thin || []) m.material?.dispose();
    set.set(false, false);
    set.claim(false);
    V.scene.remove(set.group);
    for (const q of set.mine || []) q.mesh.dispose();
    for (const g of Object.values(set.models || {})) g.dispose?.();
    set.material.dispose();
    look.set(false);
    V.quality?.aim?.(null);
    for (const t of Object.values(look.envs)) t.dispose();
    look.uniforms.uGround.value.dispose(), look.uniforms.uPools.value.dispose();
    for (const m of Object.values(V.gfx.vehicleMats || {})) (m.envMap = V.gfx.env), (m.needsUpdate = true);
    V.night.pools.material.opacity = pools;
    V.playerModelId = null;
    this.layout = null;
    this.cells.clear();
    this.dust.clear();
  }
  // Each frame, before drawing.
  frame(sim, dt) {
    this.sim = sim;
    if (!this.on) return;
    const V = this.view;
    if (!STREET_MAPS.includes(sim.mapId)) return this.hide();
    if (!this.shown) {
      this.shown = true;
      this.fx ||= new StreetFx(V);
      this.fx.set(true, this.preset);
      V.setDustEffect?.(this);
    }
    if (V.layout !== this.layout || !this.parts) this.build(sim);
    if (!this.parts) return;
    this.parts.quarter.update();
    this.parts.set.update(sim, dt);
    this.collapses(sim);
    this.emitDust(sim, dt);
    this.fx.update(sim, dt);
  }
  // Every building part and whole building that comes down, in C's effect.
  collapses(sim) {
    const bc = this.view.locations?.buildingCollapse;
    for (const a of bc?.active || []) {
      if (this.seenCollapse.has(a)) continue;
      this.seenCollapse.add(a);
      const b = a.b, h = b.h || 8, cells = [];
      // (The footprint in four, so the dust comes out all along it.)
      for (const u of [-0.25, 0.25]) for (const v of [-0.25, 0.25]) cells.push({ x: b.x + u * b.w, z: b.z + v * b.d, w: b.w / 2, d: b.d / 2 });
      this.fx.collapse({ cells, h, blow: { x: a.fx || 0, z: a.fz || 1, speed: 10 }, size: 1, time: 1.1 });
      this.stats.collapses++;
    }
    const all = sim.buildingCells?.cells;
    if (!all) return;
    if (this.cellsOf !== sim.buildingCells) (this.cellsOf = sim.buildingCells), this.cells.clear();
    const fresh = new Map();
    all.forEach((c, i) => {
      const was = this.cells.get(i);
      this.cells.set(i, c.alive);
      if (was === true && !c.alive) (fresh.get(c.building) || fresh.set(c.building, []).get(c.building)).push(c);
    });
    for (const [building, cells] of fresh) {
      const total = all.filter((c) => c.building === building).length || 1, size = Math.min(1, (cells.length - 1) / (total * 0.55));
      this.fx.collapse({ cells: cells.map((c) => ({ x: c.x, z: c.z, w: c.w, d: c.d })), h: Math.max(...cells.map((c) => c.h || 6)), blow: cells[0].blow || { x: 0, z: 1, speed: 10 }, size, time: 0.62 + size * 0.42 });
      this.stats.parts += cells.length;
    }
  }
  // --- The dust link's effect (render/dust-link.js): the rules' clouds in
  // C's dust puffs. The link decides where (the rule's centre), how big (its
  // radius) and how long (strength above HIDE exactly while it hides the
  // car); here only how it looks: a low rolling layer under
  // DUST_VIEW.height, as thick as the strength, thinned round the player.
  start(l) {
    this.dust.set(l.id, { look: l, t: 0 });
    this.stats.dust++;
  }
  update(l) {
    const d = this.dust.get(l.id);
    if (d) d.look = l;
  }
  end(id) {
    this.dust.delete(id);
  }
  emitDust(sim, dt) {
    if (!this.dust.size || !dt) return;
    const k = this.fx.budget;
    for (const d of this.dust.values()) {
      const l = d.look, s = l.strength;
      if (s <= 0.05) continue;
      // Puffs a second, by strength and the option's budget; each lives about
      // as long as the layer keeps its thickness.
      d.t += dt * (6 + 10 * k) * Math.min(1, s / HIDE);
      while (d.t >= 1) {
        d.t -= 1;
        const a = dice() * 6.283, r = l.r * Math.sqrt(dice()) * 0.92, x = l.x + Math.cos(a) * r, z = l.z + Math.sin(a) * r;
        // (Thinned round the player's car: fewer puffs there, and smaller.)
        const thin = l.thin(x, z) / DUST_VIEW.opacity;
        if (dice() > thin) continue;
        const size = (2.2 + dice() * 1.6) * (0.6 + 0.4 * thin), top = DUST_VIEW.height - size * 0.5;
        this.fx.cloud(x, Math.min(top, 0.6 + dice() * 1.2), z, (dice() - 0.5) * 1.2, 0.15, (dice() - 0.5) * 1.2, size, 1.3 + dice() * 0.6, { grow: 1.2, lift: 0, drag: 2.2, small: true });
      }
    }
  }
  reset() {
    this.fx?.reset();
    this.cells.clear();
    this.cellsOf = null;
    this.dust.clear();
  }
}
