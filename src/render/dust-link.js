// Dust clouds in the picture (14th round): the link between the rules'
// clouds (game/dust-cloud.js, A's DUST rule) and the effect that draws them
// (C's collapse dust, when it is finished; until then no effect is plugged
// in and nothing is drawn - ?dust=debug shows the rules' clouds as rings).
//
// The link, not the effect, decides where, how big and how long:
//   - footprint: centred on the cloud, radius = the rule's radius;
//   - strength 0..1 over time: above HIDE (0.5) exactly while the cloud hides
//     the car from the police, below it before it is raised and once it
//     has settled (a short fade after, never dust that hides nothing
//     looking thick);
//   - the player's view: a low layer (DUST_VIEW.height), never thicker
//     than DUST_VIEW.opacity, and thinned round the player's own car
//     (DUST_VIEW.clear) so the road ahead stays readable.
// The same in every graphics quality: an effect may draw coarser or finer
// puffs, never a different footprint, strength or time.
//
// An effect is any object with
//   start(look)   a cloud appears     look: see DustLink.look()
//   update(look)  every frame while it shows (strength, player clearing)
//   end(id)       it has faded: take its puffs away
// plugged in with CityRenderer.setDustEffect(effect).
import * as THREE from "three";

export const DUST_VIEW = Object.freeze({
  rise: 0.25, // s from nothing to full at the collapse
  settle: 1.0, // s: full strength ends this long before the rule's end ...
  after: 0.4, // ... and the last trace is gone this long after it
  height: 3.5, // m: the top of the layer (cars and street stay readable)
  opacity: 0.6, // the thickest it is ever drawn
  clear: Object.freeze({ radius: 7, opacity: 0.25 }), // round the player's car
});
export const HIDE = 0.5; // above this strength the cloud hides the car

// Strength of a cloud at time `now` (sim.elapsed): above HIDE exactly
// while the rule hides the car (from the collapse to the rule's end), at
// or below it otherwise.
const EDGE = 0.02;
export function dustStrength(cloud, now, V = DUST_VIEW) {
  const age = now - cloud.born, left = cloud.until - now;
  if (age < 0) return 0;
  if (left <= 0) return Math.max(0, (HIDE - EDGE) * (1 + left / V.after));
  const top = HIDE + EDGE, up = Math.min(1, top + (1 - top) * (age / V.rise)), down = Math.min(1, top + (1 - top) * (left / V.settle));
  return Math.min(up, down);
}
// How thick the dust may be drawn at (x, z) for a player at `player`:
// thinned towards the car, the layer's own cap everywhere.
export function dustThinning(x, z, player, V = DUST_VIEW) {
  if (!player) return V.opacity;
  const d = Math.hypot(x - player.x, z - player.z), c = V.clear;
  if (d >= c.radius) return V.opacity;
  const k = d / c.radius;
  return V.opacity * (c.opacity + (1 - c.opacity) * k * k);
}

export class DustLink {
  constructor() {
    this.effect = null;
    this.live = new Map(); // id -> last look
    this.count = 0;
  }
  setEffect(effect) {
    if (this.effect) for (const id of this.live.keys()) this.effect.end(id);
    this.live.clear();
    this.effect = effect || null;
  }
  // The effect's view of one cloud now.
  look(cloud, now, player) {
    return {
      id: cloud.id,
      x: cloud.x,
      z: cloud.z,
      r: cloud.r,
      height: DUST_VIEW.height,
      age: now - cloud.born,
      life: cloud.until - cloud.born,
      strength: dustStrength(cloud, now),
      hides: now < cloud.until,
      opacity: DUST_VIEW.opacity,
      player: player ? { x: player.x, z: player.z } : null,
      clear: DUST_VIEW.clear,
      thin: (x, z) => dustThinning(x, z, player),
    };
  }
  // Every frame: the rules' clouds (those still fading included).
  update(sim) {
    const now = sim.elapsed, player = sim.player, seen = new Set();
    for (const c of sim.chaosRun?.dust || []) {
      if (c.born == null || now > c.until + DUST_VIEW.after) continue;
      const l = this.look(c, now, player);
      seen.add(c.id);
      if (!this.live.has(c.id)) this.effect?.start(l);
      else this.effect?.update(l);
      this.live.set(c.id, l);
    }
    // (Gone from the rules' list or fully settled: ended. A new run, too.)
    for (const id of [...this.live.keys()]) if (!seen.has(id)) this.live.delete(id), this.effect?.end(id);
    this.count = this.live.size;
  }
  reset() {
    this.setEffect(this.effect);
  }
}

// ?dust=debug: the rules' clouds as rings on the ground (radius = the
// rule's), filled as thick as the strength, the player's clearing marked.
// For checking the link; not a finished effect.
export class DustDebug {
  constructor(scene) {
    this.scene = scene;
    this.rings = new Map();
    this.ring = new THREE.RingGeometry(0.96, 1, 64).rotateX(-Math.PI / 2);
    this.disc = new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2);
  }
  start(l) {
    const g = new THREE.Group(), m = (geo, c, o) => new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false, depthTest: false }));
    g.add(m(this.ring, 0xffd27a, 0.95), m(this.disc, 0xd9c8a8, 0.3));
    g.renderOrder = 40;
    this.scene.add(g);
    this.rings.set(l.id, g);
    this.update(l);
  }
  update(l) {
    const g = this.rings.get(l.id);
    if (!g) return;
    g.position.set(l.x, 0.25, l.z), g.scale.setScalar(l.r);
    g.children[0].material.color.setHex(l.hides ? 0xffd27a : 0x8a9bb0);
    g.children[1].material.opacity = l.strength * l.opacity;
  }
  end(id) {
    const g = this.rings.get(id);
    if (!g) return;
    this.scene.remove(g);
    for (const c of g.children) c.material.dispose();
    this.rings.delete(id);
  }
}
