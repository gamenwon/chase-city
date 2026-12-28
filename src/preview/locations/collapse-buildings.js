// Cumulative building damage (map review pass; destruction balance pass;
// V2.0 6th round: by hits, game/destruction.js).
// Every solid building takes a number of hits that grows with its size
// (buildingHits: 2 small, 3 mid, 4 big; a landmark 4 - the coupe's count).
// Hits wear it down:
//   stage 1   the first hit that counts: the ground floor gives (its
//             shopfront smashes, storefronts.js; a building with no shop
//             gets a cracked ground floor). Every further hit throws dust
//             and chips off the wall.
//   stage 2   no hits left: the whole thing comes down: it shudders,
//             the upper floors drop and lean the way it was hit and it
//             settles as a low slab on a heap of rubble, with a big dust
//             cloud, flying chunks and a camera shake. Cars beside it
//             (police, civilians, the target, the player) are hit by the
//             falling debris; parked cars and props around are thrown.
// What one hit takes off: destruction.js hitValue - the car's factor
// ((weight x destruction power)^1/4: heavy machines need about one hit
// fewer, the MINI about one more), a little for speed, and the
// destruction items (BULLDOZER blade head-on, GIANT): an ordinary
// building in one hit. A slow touch does nothing. Only a fresh hit
// counts: a car pressed against the wall, or scraping along it, does no
// more damage until it has backed off and come again (COLLAPSE.rearm),
// and one building takes at most one hit per COLLAPSE.gap. The police
// follow the same rules (their cars ram buildings too). Explosions close
// by count as part of a hit (DESTRUCTION.blast) and can bring a building
// down: chain reactions take the street with them.
//
// Mobile: no physics on buildings. The building's own mesh is copied and
// keyframed (scale and tilt about its base), a handful of rubble boxes,
// the shared chunk pool and dust puffs. Its footprint stays solid exactly
// as before, so no route opens or closes; the rubble stays for the run.
import * as THREE from "three";
import { hurt } from "../../game/durability.js";
import { hurtDestroyerEnv } from "../../game/destroyer.js";
import { chaosDestroyed } from "../../game/chaos.js";
import { groundAnchor } from "../../game/scorefx.js";
import { bladeFactor, abilityActive } from "../../game/abilities.js";
import { DESTRUCTION, hitValue } from "../../game/destruction.js";
import { monumentParts } from "../../render/monuments.js";

// hp       a 7 x 7 m, 7 m tall building's size measure (buildingHp)
// cap      the most a building's size multiplies it by
// min      closing speed (m/s) below which a hit does nothing
// gap      s between two hits on one building
// rearm    s a car must have been off a building before it hits it again
export const COLLAPSE = Object.freeze({ hp: 48, cap: 3, min: DESTRUCTION.min, gap: 0.6, rearm: 0.25 });
// A building's size measure (footprint and, more, height).
export const buildingHp = (b) => COLLAPSE.hp * Math.min(COLLAPSE.cap, Math.sqrt(Math.max(1, b.w * b.d) / 49) * Math.pow(Math.max(3, b.h || 7) / 7, 0.7));
// The hits (coupe) it takes: 2 small, 3 mid, 4 big; a landmark 4.
export const buildingHits = (b) => (b.monument ? DESTRUCTION.landmark : buildingHp(b) <= DESTRUCTION.small ? 2 : buildingHp(b) <= DESTRUCTION.mid ? 3 : 4);
// What one hit takes off (closing: m/s into the face; mass, env: the
// car's; item: the destruction items' factor).
export const hitDamage = (closing, mass = 1, env = 1, item = 1) => hitValue(closing, mass, env, item);
// The player's destruction items on a hit in direction (nx, nz) from the
// car: the BULLDOZER blade (or ARMORED under SHIELD) head-on, GIANT.
export function itemFactor(sim, nx, nz) {
  let k = bladeFactor(sim, nx, nz);
  if (abilityActive(sim, "giant")) k *= DESTRUCTION.giant;
  return k;
}
const _axis = new THREE.Vector3(), _q = new THREE.Quaternion();
const ease = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const fallIn = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t);

export class BuildingCollapse {
  constructor(scene, layout, runtime) {
    this.scene = scene;
    this.rt = runtime;
    this.layout = layout;
    this.state = new Map(); // building index -> { damagedAt, collapsing, ... }
    this.prev = new Map(); // car -> its velocity a step ago
    this.seen = new WeakMap(); // car -> building index -> last time against it
    this.active = [];
    this.stats = { cracked: 0, collapsed: 0 };
  }
  get world() {
    return this.rt.renderer?.world;
  }
  reset() {
    for (const a of this.active) {
      this.scene.remove(a.pivot);
      this.scene.remove(a.rubble);
      a.rubble.geometry.dispose();
      for (const q of a.parts || []) q.mesh.geometry.dispose();
      const e = this.world?.entries?.[a.i];
      if (e) {
        e.gone = false;
        const st = this.state.get(a.i);
        if (st?.fullTop) e.visualBounds.max.y = st.fullTop;
        this.world.batch?.setVisibleAt(e.batchId, true);
      }
    }
    this.active = [];
    this.rt.ads?.restoreFootprints?.();
    this.state.clear();
    this.prev.clear();
    this.seen = new WeakMap();
    this.stats = { cracked: 0, collapsed: 0 };
  }
  // A shopfront smashed (storefronts.js): that building's ground floor is
  // damaged.
  shopBroken(b) {
    const i = this.layout.buildings.indexOf(b);
    if (i < 0) return;
    this.stateOf(i).damagedAt ??= this.rt.sim?.elapsed ?? 0;
  }
  // The building's damage state (its structure on first use).
  stateOf(i) {
    let s = this.state.get(i);
    if (!s) this.state.set(i, (s = { hp: buildingHits(this.layout.buildings[i]) }));
    s.hp ??= buildingHits(this.layout.buildings[i]);
    return s;
  }
  // Each car each step. mass, env: its weight and destruction power.
  touch(sim, car, radius, mass, env) {
    const pv = this.prev.get(car);
    this.prev.set(car, { vx: car.vx || 0, vz: car.vz || 0, t: sim.elapsed });
    // (A step ago: a car the runtime skipped for a while has no fresh one.)
    if (!pv || sim.elapsed - (pv.t ?? -1) > 0.1 || car.level > 0) return;
    const entries = this.world?.entries;
    if (!entries) return;
    const L = this.layout.buildings;
    let seen = this.seen.get(car);
    for (let i = 0; i < L.length; i++) {
      const b = L[i];
      if (b.destructible || !entries[i]?.batchId && entries[i]?.batchId !== 0) continue;
      const dx = car.x - b.x, dz = car.z - b.z;
      const ox = Math.abs(dx) - b.w / 2, oz = Math.abs(dz) - b.d / 2;
      if (ox > radius + 0.5 || oz > radius + 0.5) continue;
      // Against it: a fresh hit only if the car was off it a moment ago
      // (pressed against the wall or sliding along it, nothing more).
      if (!seen) this.seen.set(car, (seen = new Map()));
      const was = seen.get(i);
      seen.set(i, sim.elapsed);
      if (was != null && sim.elapsed - was < COLLAPSE.rearm) continue;
      // The face it is against, and the speed it had into that face. (In
      // front of it: a car running past a corner along the next face is
      // not ramming this one.)
      const nx = ox > oz ? Math.sign(dx) : 0, nz = ox > oz ? 0 : Math.sign(dz);
      if (Math.min(ox, oz) > radius * 0.5) continue;
      const closing = -(pv.vx * nx + pv.vz * nz);
      if (closing <= COLLAPSE.min) continue;
      const s = this.stateOf(i);
      if (s.collapsing) continue;
      if (s.lastHit != null && sim.elapsed - s.lastHit < COLLAPSE.gap) continue;
      // (The player's destruction items: BULLDOZER blade head-on, GIANT.)
      const item = car === sim.player ? itemFactor(sim, -nx, -nz) : 1;
      const dmg = hitDamage(closing, mass, env, item);
      s.lastHit = sim.elapsed;
      s.hp -= dmg;
      s.hits = (s.hits || 0) + 1;
      if (s.hp <= 0) {
        this.collapse(sim, i, -nx, -nz, car);
        continue;
      }
      if (car === sim.player) sim.structureHit = { at: sim.elapsed, x: car.x, z: car.z, left: s.hp / buildingHits(b), hitsLeft: Math.max(1, Math.ceil(s.hp / Math.max(dmg, 0.05) - 1e-6)), strength: Math.min(1, dmg) };
      // Stage 1 on the first hit (shops break on their own; a plain wall
      // cracks); dust and chips at the hit every time.
      if (s.damagedAt == null) {
        s.damagedAt = sim.elapsed;
        this.stats.cracked++;
      }
      const hx = b.x + nx * (b.w / 2), hz = b.z + nz * (b.d / 2);
      const wx = nx ? hx : car.x, wz = nz ? hz : car.z;
      this.rt.fx?.push({ kind: "dust", x: wx, z: wz, born: sim.elapsed, size: 0.8 });
      for (let k = 0; k < 6; k++) this.rt.throwChunk?.(1, wx, wz, 2 + Math.random() * 3, Math.atan2(nx, nz) + (Math.random() - 0.5) * 1.6);
      sim.city?.events.push({ id: ++sim.city.eventId, type: "prop", action: "break", x: wx, z: wz, strength: 12, sound: "crack" });
    }
  }
  // An explosion close by (runtime.blast): the buildings within reach take
  // part of a hit (DESTRUCTION.blast x strength x falloff) and come down
  // when none is left - credited to the player when the blast was part of
  // the player's scene (attribution.js: the event's attr).
  blast(sim, e, R, k) {
    if (e.rubble) return;
    const reach = R * 0.55, L = this.layout.buildings;
    for (let i = 0; i < L.length; i++) {
      const b = L[i];
      if (b.destructible || !this.world?.entries?.[i]) continue;
      const d = Math.hypot(Math.max(0, Math.abs(e.x - b.x) - b.w / 2), Math.max(0, Math.abs(e.z - b.z) - b.d / 2));
      if (d >= reach) continue;
      const s = this.stateOf(i);
      if (s.collapsing) continue;
      s.hp -= DESTRUCTION.blast * (1 - d / reach) * Math.min(2, k);
      s.damagedAt ??= sim.elapsed;
      if (s.hp <= 1e-6) {
        const dx = b.x - e.x, dz = b.z - e.z, l = Math.hypot(dx, dz) || 1;
        this.collapse(sim, i, dx / l, dz / l, e.attr ? sim.player : null);
      }
    }
  }
  collapse(sim, i, fx, fz, car) {
    const b = this.layout.buildings[i];
    const e = this.world.entries[i];
    const s = this.state.get(i);
    s.collapsing = true;
    this.stats.collapsed++;
    sim.stats.buildingsCollapsed = (sim.stats.buildingsCollapsed || 0) + 1;
    const byPlayer = car === sim.player;
    // (A cue for the screen's impact effects - render/impact-fx.js; the
    // game reads nothing from it.)
    sim.structureFall = { at: sim.elapsed, x: b.x, z: b.z, h: b.h || 8, byPlayer, item: byPlayer && !!(sim.blade || sim.player.giantScale > 1) };
    if (sim.chaos) chaosDestroyed(sim, "building", `building:${i}`, b.x, b.z, 0, byPlayer, groundAnchor(sim, b.x, b.z, (b.h || 8) + 2));
    // The building leaves the batch; its own copy comes down.
    e.gone = true;
    this.world.batch.setVisibleAt(e.batchId, false);
    if (e.ghost) e.ghost.visible = false;
    // (Camera fading and spawn sight lines see the low heap from now on.)
    s.fullTop = e.visualBounds.max.y;
    e.visualBounds.max.y = 3;
    // It leans the way it was pushed (fx, fz: away from the car), pivoting
    // on its base edge on that side.
    const px = b.x + fx * (b.w / 2), pz = b.z + fz * (b.d / 2);
    const pivot = new THREE.Group();
    // (DESERT MINE: a building on a terrace pivots on its own base.)
    const by = b.baseY || 0;
    // (7th round landmarks: they come down in their own parts - the
    // tower's lattice buckles and its top folds over, the ship breaks its
    // back and loses its funnel - render/monuments.js monumentParts.)
    const plan = b.monument ? monumentParts(b) : null;
    let parts = null, mesh = null;
    if (plan) {
      pivot.position.set(b.x, by, b.z);
      parts = this.partsFor(pivot, plan);
    } else {
      pivot.position.set(px, by, pz);
      mesh = new THREE.Mesh(e.geometry, this.world.buildingMaterial);
      mesh.position.set(-px, -by, -pz);
      mesh.castShadow = mesh.receiveShadow = true;
      pivot.add(mesh);
    }
    this.scene.add(pivot);
    const rubble = this.rubbleFor(b, e.geometry, fx, fz, plan ? 8 : 0, plan ? 0.45 : 1);
    rubble.visible = false;
    this.scene.add(rubble);
    // What goes with it: lit windows, signs, the roof sculpture, awnings.
    this.rt.renderer?.night?.hideBuilding?.(i);
    const ads = this.rt.ads, rec = ads?.buildings?.get(b);
    if (rec) {
      for (const sg of rec.signs) ads.hideSign?.(sg);
      ads.tubeOff?.(rec);
      if (rec.sculpture?.state === "mounted") ads.detach?.(sim, rec.sculpture, fx, fz, 14);
    }
    // Neon outline, billboards and their frames, screens: gone with it.
    ads?.clearFootprint?.(b);
    const sf = this.rt.storefronts;
    if (sf) {
      const zero = new THREE.Matrix4().makeScale(0, 0, 0);
      for (const f of sf.faces) if (f.b === b && f.index != null) sf.awnings.setMatrixAt(f.index, zero);
      sf.awnings.instanceMatrix.needsUpdate = true;
    }
    this.active.push({ i, b, pivot, mesh, parts, fall: plan?.fall || null, cued: 0, rubble, fx, fz, t0: sim.elapsed, landed: false, byPlayer });
    sim.city?.events.push({ id: ++sim.city.eventId, type: "prop", action: "break", x: b.x, z: b.z, strength: 15, sound: "rumble", kick: 0.5 });
  }
  // A landmark's parts (monumentParts), each a pivot on its anchor,
  // nested on the part it rides on.
  partsFor(root, plan) {
    const byName = new Map(), out = [];
    for (const p of plan.parts) {
      const pivot = new THREE.Group();
      const mesh = new THREE.Mesh(p.geometry, this.world.buildingMaterial);
      mesh.castShadow = mesh.receiveShadow = true;
      const [ax, ay, az] = p.anchor;
      mesh.position.set(-ax, -ay, -az);
      pivot.add(mesh);
      const parent = p.parent && byName.get(p.parent);
      const rel = parent ? [ax - parent.anchor[0], ay - parent.anchor[1], az - parent.anchor[2]] : [ax, ay, az];
      pivot.position.set(...rel);
      (parent ? parent.pivot : root).add(pivot);
      const q = { name: p.name, anchor: p.anchor, motion: p.motion || {}, pivot, mesh, rel, parent: parent || null, squash: 1 };
      byName.set(p.name, q);
      out.push(q);
    }
    return out;
  }
  // A part's pose at t s into the fall (fx, fz: the way it was pushed).
  posePart(q, t, fx, fz) {
    const k = (m) => {
      const u = (t - (m.at || 0)) / Math.max(0.01, m.dur || 1);
      return m.curve === "in" ? fallIn(u) : ease(u);
    };
    const M = q.motion;
    q.squash = M.squash ? 1 + (M.squash.to - 1) * k(M.squash) : 1;
    const ps = q.parent ? q.parent.squash : 1;
    let x = q.rel[0], y = q.rel[1] * ps, z = q.rel[2];
    if (M.shift) {
      const s = k(M.shift), f = M.shift.fall || 0;
      x += ((M.shift.x || 0) + fx * f) * s;
      y += (M.shift.y || 0) * s;
      z += ((M.shift.z || 0) + fz * f) * s;
    }
    q.pivot.position.set(x, y, z);
    q.pivot.quaternion.identity();
    for (const m of M.moves || []) {
      const ang = m.angle * k(m);
      if (!ang) continue;
      const ax = m.axis === "fall" ? _axis.set(fz, 0, -fx) : _axis.set(m.axis[0], m.axis[1], m.axis[2]);
      if (ax.lengthSq() < 1e-9) continue;
      q.pivot.quaternion.premultiply(_q.setFromAxisAngle(ax.normalize(), ang));
    }
    q.mesh.scale.y = q.squash;
    q.mesh.position.y = -q.anchor[1] * q.squash;
  }
  // A rubble heap over the footprint, in the building's own colours.
  rubbleFor(b, geo, fx, fz, pieces = 0, size = 1) {
    const col = geo.attributes.color, n = col.count;
    const pick = (k) => new THREE.Color(col.getX(k), col.getY(k), col.getZ(k));
    const parts = [];
    let seed = Math.abs(Math.round(b.x * 13 + b.z * 7));
    const R = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const count = pieces || 10 + Math.min(8, Math.floor((b.w * b.d) / 40));
    for (let k = 0; k < count; k++) {
      const w = (1.2 + R() * 2.6) * size, h = (0.6 + R() * 1.6) * size, d = (1.2 + R() * 2.6) * size;
      const g = new THREE.BoxGeometry(w, h, d);
      g.rotateY(R() * Math.PI);
      g.rotateX((R() - 0.5) * 0.6);
      // Spread over the footprint, heaped toward the side it fell to.
      const x = b.x + (R() - 0.5) * (b.w - 1) + fx * R() * 1.5, z = b.z + (R() - 0.5) * (b.d - 1) + fz * R() * 1.5;
      g.translate(x, (b.baseY || 0) + h / 2 - 0.1 + R() * 0.6, z);
      const c = pick(Math.floor(R() * n)).multiplyScalar(0.75 + R() * 0.25);
      const ng = g.toNonIndexed();
      g.dispose();
      const a = new Float32Array(ng.attributes.position.count * 3);
      for (let v = 0; v < ng.attributes.position.count; v++) a.set([c.r, c.g, c.b], v * 3);
      ng.setAttribute("color", new THREE.BufferAttribute(a, 3));
      ng.deleteAttribute("uv");
      parts.push(ng);
    }
    const merged = new THREE.BufferGeometry();
    const total = parts.reduce((s, p) => s + p.attributes.position.count, 0);
    const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), cl = new Float32Array(total * 3);
    let o = 0;
    for (const p of parts) {
      pos.set(p.attributes.position.array, o * 3);
      nor.set(p.attributes.normal.array, o * 3);
      cl.set(p.attributes.color.array, o * 3);
      o += p.attributes.position.count;
      p.dispose();
    }
    merged.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    merged.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
    merged.setAttribute("color", new THREE.BufferAttribute(cl, 3));
    const m = new THREE.Mesh(merged, this.world.buildingMaterial);
    m.castShadow = m.receiveShadow = true;
    return m;
  }
  step(sim, now) {
    for (const a of this.active) {
      // (a.hold: a fixed moment of the fall, for the design-review shots.)
      const t = a.hold ?? now - a.t0;
      if (a.done) continue;
      if (a.parts) {
        this.stepParts(sim, a, t);
        continue;
      }
      const b = a.b;
      // 0-0.35 s: a shudder; then the upper floors come down (falling),
      // leaning over the pivot edge; settled by 1.7 s.
      const shake = t < 0.35 ? Math.sin(t * 70) * 0.012 : 0;
      const u = fallIn((t - 0.3) / 1.1);
      const lean = 0.2 * ease((t - 0.3) / 1.3);
      a.pivot.scale.y = 1 - 0.86 * u;
      // Rotate about the horizontal axis along the pivot edge: top toward
      // (fx, fz).
      a.pivot.rotation.set(a.fz * lean + shake, 0, -a.fx * lean - shake);
      if (t > 0.5 && !a.dusted) {
        a.dusted = true;
        this.rt.fx?.push({ kind: "dust", x: b.x, z: b.z, born: sim.elapsed, size: 1.6 });
      }
      if (!a.landed && t >= 1.15) {
        a.landed = true;
        a.rubble.visible = true;
        this.impact(sim, a);
      }
      if (t >= 1.8) {
        a.done = true;
        a.pivot.scale.y = 0.14;
      }
    }
  }
  // A landmark's own fall: its parts by their motions, the cues (dust,
  // smoke, fire) as they come, the debris blow when the heavy parts land.
  stepParts(sim, a, t) {
    const b = a.b, F = a.fall;
    const shake = t < 0.35 ? Math.sin(t * 70) * 0.01 : 0;
    a.pivot.rotation.set(shake, 0, -shake);
    for (const q of a.parts) this.posePart(q, t, a.fx, a.fz);
    const cues = F.cues || [];
    while (a.cued < cues.length && t >= cues[a.cued].at) {
      const c = cues[a.cued++], f = c.fall || 0;
      const x = b.x + c.x + a.fx * f, z = b.z + c.z + a.fz * f, y = (b.baseY || 0) + (c.y || 0);
      if (c.kind === "dust") this.rt.fx?.push({ kind: "dust", x, z, born: sim.elapsed, size: c.size || 1 });
      else if (c.kind === "plume") this.rt.fx?.push({ kind: "plume", x, y, z, born: sim.elapsed, size: c.size || 1, life: c.life || 6 });
      else if (c.kind === "burn") this.rt.fx?.push({ kind: "burn", x, y, z, born: sim.elapsed, size: c.size || 0.8, decay: true });
    }
    if (!a.landed && t >= F.land) {
      a.landed = true;
      a.rubble.visible = true;
      this.impact(sim, a);
    }
    if (t >= F.end && a.hold == null) {
      for (const q of a.parts) this.posePart(q, 99, a.fx, a.fz);
      a.pivot.rotation.set(0, 0, 0);
      a.done = true;
    }
  }
  // The debris lands around the footprint.
  impact(sim, a) {
    const b = a.b, reach = 3.2;
    const near = (c) => Math.abs(c.x - b.x) < b.w / 2 + reach && Math.abs(c.z - b.z) < b.d / 2 + reach && !(c.level > 0);
    const shove = (c, k) => {
      const dx = c.x - b.x, dz = c.z - b.z, d = Math.hypot(dx, dz) || 1;
      c.vx = (c.vx || 0) + (dx / d) * k;
      c.vz = (c.vz || 0) + (dz / d) * k;
    };
    for (const c of sim.police) if (c.state === "active" && near(c)) {
      c.health -= 65;
      c.lastDamageCause = "building";
      shove(c, 5);
    }
    for (const c of sim.city?.traffic || []) if (c.state !== "wreck" && near(c)) c.health = (c.health ?? 100) - 75;
    if (sim.target?.state === "fleeing" && near(sim.target)) sim.target.health = Math.max(1, sim.target.health - 35);
    // The DESTROYER: a building on it is a heavy blow (12% of its armour).
    if (sim.destroyer && sim.destroyer.state !== "wrecked" && near(sim.destroyer)) {
      hurtDestroyerEnv(sim, 60, `building:${a.i}`, "building");
      shove(sim.destroyer, 2);
    }
    if (near(sim.player)) {
      hurt(sim, "heavy", 6, `building:${a.i}`);
      shove(sim.player, 6);
    }
    const rt = this.rt;
    rt.blast?.(sim, { x: b.x, z: b.z, id: -1, cause: "building", rubble: true }, Math.max(b.w, b.d) / 2 + 5, 1, (s, run) => rt.pending?.push({ at: sim.elapsed + s, run }), 1);
    for (const [ox, oz] of [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]]) rt.fx?.push({ kind: "dust", x: b.x + ox * b.w * 0.45, z: b.z + oz * b.d * 0.45, born: sim.elapsed, size: 1.5 });
    for (let k = 0; k < 14; k++) {
      const ang = Math.random() * Math.PI * 2;
      rt.throwChunk?.(1, b.x + Math.sin(ang) * b.w * 0.4, b.z + Math.cos(ang) * b.d * 0.4, 4 + Math.random() * 5, ang);
    }
    sim.city?.events.push({ id: ++sim.city.eventId, type: "prop", action: "break", x: b.x, z: b.z, strength: 15, sound: "rumble", kick: 1.0 });
  }
}
