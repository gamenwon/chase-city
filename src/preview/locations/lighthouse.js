// PORT CITY's red lighthouse, out on the end of its stone pier (the pier
// and the turning loop round the tower are the layout's: world/port.js).
// It takes damage in stages, from any car ramming it (harder and heavier
// hits count for more) and from explosions nearby:
//
//   stage 1 (30)   cracks, stones knocked off, the lantern glass smashed
//                  (the light goes out)
//   stage 2 (65)   it catches fire: flames and smoke from the gallery
//   stage 3 (100)  it blows up (the shared explosion system: damage,
//                  shove, chains, coins, CITY CHAOS score; a big fireball
//                  high up) and the tower topples away from the pier, into
//                  the sea, with a splash
//
// The stump that is left stands on the tower's own footprint (the same
// solid as before), so the loop round it and the way back along the pier
// stay open; the falling tower is only drawn (it lands in the water).
import * as THREE from "three";
import { B, cyl, bake } from "./parts.js";
import { awardCoins } from "../../game/coins.js";
import { hitValue } from "../../game/destruction.js";
import { itemFactor } from "./collapse-buildings.js";

// (min, scale, rearm: a ram's damage, (closing - min) x scale x power, and
// how long a car must be off the tower before it can hit it again.)
export const LIGHTHOUSE = Object.freeze({ stage1: 30, stage2: 65, hp: 100, height: 22, r: 3.2, blast: 3.2, min: 6, hits: 4, rearm: 0.25 });
const RED = 0xc8302a, WHITE = 0xf4f1ea, STONE = 0xa89a84, DARK = 0x2a2624, SOOT = 0x3b3633;

function tower(g) {
  // Tapered tower in red and white bands (on its base house, below).
  const H = LIGHTHOUSE.height - 6, bands = 6;
  for (let i = 0; i < bands; i++) {
    const t0 = i / bands, t1 = (i + 1) / bands;
    const r0 = 2.6 - 0.8 * t0, r1 = 2.6 - 0.8 * t1;
    cyl(g, r1, r0, H / bands, i % 2 ? WHITE : RED, 0, 3 + t0 * H, 0, 14);
  }
  const top = 3 + H;
  cyl(g, 2.5, 2.5, 0.3, DARK, 0, top, 0, 14); // gallery floor
  for (let k = 0; k < 14; k++) {
    const a = (k / 14) * Math.PI * 2;
    B(g, 0.08, 1.0, 0.08, DARK, Math.cos(a) * 2.4, top + 0.3, Math.sin(a) * 2.4);
  }
  cyl(g, 2.45, 2.45, 0.08, DARK, 0, top + 1.25, 0, 14);
  cyl(g, 0.15, 0.15, 0.1, DARK, 0, top, 0, 6);
  return top;
}
function lantern(g, top) {
  const glass = cyl(g, 1.3, 1.3, 1.8, 0xfff1a8, 0, top + 0.3, 0, 10);
  glass.userData.keep = true;
  cyl(g, 0.2, 1.6, 1.3, RED, 0, top + 2.1, 0, 10);
  B(g, 0.15, 0.8, 0.15, DARK, 0, top + 3.4, 0);
  return glass;
}

export class Lighthouse {
  constructor(scene, layout, runtime) {
    this.rt = runtime;
    const L = layout.lighthouse;
    this.spec = L;
    this.root = new THREE.Group();
    this.root.position.set(L.x, 0, L.z);
    scene.add(this.root);
    // The base house and the stump stay; the tower is its own group,
    // pivoting at its foot (3 m up), so it can fall.
    const base = new THREE.Group();
    cyl(base, 3.4, 3.6, 3, STONE, 0, 0, 0, 8);
    B(base, 1.4, 2.2, 0.2, 0x3a2416, 0, 0, -3.45); // door (pier side)
    cyl(base, 3.7, 3.7, 0.25, 0x8a7558, 0, 3, 0, 8);
    // (The door turned to the way in: map diversity pass.)
    const baseMesh = bake(base);
    baseMesh.rotation.y = L.doorRy || 0;
    this.root.add(baseMesh);
    const t = new THREE.Group();
    const top = tower(t);
    const glassSrc = lantern(t, top);
    this.top = top;
    const baked = bake(t);
    // (The lantern glass kept apart: it glows, then breaks.)
    this.glassMat = new THREE.MeshStandardMaterial({ color: 0xfff1a8, emissive: 0xffd34d, emissiveIntensity: 1.4, roughness: 0.3 });
    glassSrc.material = this.glassMat;
    this.glass = glassSrc;
    // (Pivot at the tower's foot, 3 m up on the base house.)
    this.pivot = new THREE.Group();
    this.pivot.position.y = 3;
    baked.position.y = -3;
    this.pivot.add(baked);
    this.root.add(this.pivot);
    // Damage marks: dark cracks (stage 1), soot (stage 2), the broken
    // stump with rubble round it (fallen).
    const cracks = new THREE.Group();
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + 0.3, y = 4 + ((i * 3.7) % 12);
      const r = 2.6 - 0.8 * ((y - 3) / 16) + 0.03;
      const c = B(cracks, 0.12, 1.6 + (i % 3) * 0.7, 0.12, DARK, Math.cos(a) * r, y, Math.sin(a) * r);
      c.rotation.z = (i % 2 ? 0.4 : -0.4);
    }
    this.cracks = bake(cracks);
    this.cracks.position.y = -3;
    this.pivot.add(this.cracks);
    const soot = new THREE.Group();
    cyl(soot, 2.0, 2.15, 4, SOOT, 0, top - 4, 0, 14);
    this.soot = bake(soot);
    this.soot.position.y = -3;
    this.pivot.add(this.soot);
    const stump = new THREE.Group();
    cyl(stump, 2.4, 2.6, 2.2, RED, 0, 3, 0, 14);
    cyl(stump, 2.2, 2.4, 0.6, SOOT, 0, 5.2, 0, 14);
    for (const [x, z, s] of [[2.8, 1.5, 1.2], [-2.6, 2.4, 0.9], [1.5, -3.2, 1.0], [-1.8, -2.9, 0.8], [3.4, -0.8, 0.7]]) B(stump, s, s * 0.6, s, STONE, x, 0, z, x);
    this.stump = bake(stump);
    this.root.add(this.stump);
    // The fallen tower: its banded sections broken apart along the fall
    // line (local +z, turned to the fall), the lantern cap at the end,
    // stones round them; at rest on the ground, partly sunk into rubble.
    const wr = new THREE.Group();
    const H = LIGHTHOUSE.height - 6, segs = 5;
    for (let i = 0; i < segs; i++) {
      const r = 2.5 - (0.8 * i) / segs, len = H / segs - 0.4;
      const seg = new THREE.Group();
      cyl(seg, r * 0.94, r, len, i % 2 ? WHITE : RED, 0, -len / 2, 0, 12);
      cyl(seg, r * 0.6, r * 0.6, 0.05, SOOT, 0, len / 2, 0, 10); // broken face
      seg.rotation.set(Math.PI / 2, 0, (i % 2 ? 0.25 : -0.2) * (i + 1) * 0.4);
      seg.position.set((i % 2 ? 0.6 : -0.5) * i * 0.4, r * 0.7, 4.5 + i * (len + 0.7));
      wr.add(seg);
    }
    const cap = new THREE.Group();
    cyl(cap, 0.2, 1.6, 1.3, RED, 0, 0, 0, 10);
    cyl(cap, 1.3, 1.3, 0.9, DARK, 0, -0.9, 0, 10);
    cap.rotation.set(1.9, 0, 0.5);
    cap.position.set(1.5, 1.0, 4.5 + segs * (H / segs + 0.3));
    wr.add(cap);
    for (let i = 0; i < 14; i++) {
      const sz = 0.5 + ((i * 37) % 9) / 10;
      B(wr, sz, sz * 0.6, sz, i % 3 ? STONE : RED, Math.sin(i * 2.3) * 3.2, 0, 3 + ((i * 53) % 17), i);
    }
    this.wreck = bake(wr);
    this.wreck.visible = false;
    this.root.add(this.wreck);
    this.stats = { damage: 0, stage: 0, exploded: 0 };
    this.reset();
  }
  reset() {
    this.hp = 0;
    this.stage = 0;
    this.fallAt = null;
    this.splashed = false;
    this.hitCool = new WeakMap();
    this.prev = new WeakMap(); // car -> its velocity a step ago
    this.against = new WeakMap(); // car -> last time against the tower
    this.seen = Infinity;
    this.pivot.rotation.set(0, 0, 0);
    this.pivot.position.y = 3;
    this.pivot.visible = true;
    this.cracks.visible = this.soot.visible = this.stump.visible = false;
    this.wreck.visible = false;
    this.glass.visible = true;
    this.glassMat.emissiveIntensity = 1.4;
    this.nextBurn = 0;
    for (const k in this.stats) this.stats[k] = 0;
  }
  get standing() {
    return this.stage < 3;
  }
  damage(sim, amount, x, z, depth = 0) {
    if (this.stage >= 3 || amount <= 0) return;
    this.hp += amount;
    this.stats.damage = this.hp;
    const L = this.spec, heading = Math.atan2(L.x - x, L.z - z);
    for (let i = 0; i < Math.min(6, 1 + Math.floor(amount / 6)); i++) this.rt.throwChunk(i % 2, L.x, L.z, 3 + Math.random() * 5, heading + Math.PI + (Math.random() - 0.5) * 2, 2 + Math.random() * 6);
    if (this.stage < 1 && this.hp >= LIGHTHOUSE.stage1) {
      this.stage = 1;
      this.cracks.visible = true;
      this.glass.visible = false; // smashed: the light is out
      awardCoins(sim, `lighthouse${L.idx ? L.idx : ""}:1`, "prop", L.x, L.z, depth, this.top + 1.5);
    }
    if (this.stage < 2 && this.hp >= LIGHTHOUSE.stage2) {
      this.stage = 2;
      this.soot.visible = true;
      awardCoins(sim, `lighthouse${L.idx ? L.idx : ""}:2`, "prop", L.x, L.z, depth, this.top + 1.5);
    }
    if (this.hp >= LIGHTHOUSE.hp) this.explode(sim, x, z, depth);
    this.stats.stage = this.stage;
  }
  explode(sim, x, z, depth) {
    const L = this.spec;
    this.stage = 3;
    this.stats.stage = 3;
    this.stats.exploded++;
    awardCoins(sim, `lighthouse${L.idx ? L.idx : ""}:3`, "depot", L.x, L.z, depth, this.top + 1.5);
    for (const [y, delay] of [[this.top, 0], [8, 0.25]]) {
      sim.events.push({ id: ++sim.eventId, type: "explosion", cause: "gas", strength: LIGHTHOUSE.blast, major: true, x: L.x, y, z: L.z, angle: 0, time: sim.elapsed, delay, chainDepth: depth, playerX: sim.player.x, playerZ: sim.player.z, lighthouse: true });
      if (sim.events.length > 64) sim.events.shift();
    }
    // It falls away from the pier: toward the open sea.
    this.fallAt = sim.elapsed;
    this.fallDir = L.fall || { x: 0, z: 1 };
    this.cracks.visible = true;
    this.soot.visible = true;
    this.glass.visible = false;
    for (let i = 0; i < 10; i++) this.rt.throwChunk(i % 2, L.x, L.z, 6 + Math.random() * 8, Math.random() * Math.PI * 2, 6 + Math.random() * 10);
  }
  // A car rams it (at ground level: the pier). Destruction balance pass:
  // the speed it had straight at the tower (now or a step ago: the hit
  // itself has already stopped the player's car) above LIGHTHOUSE.min,
  // times its structure power (vehicles.js). A fresh hit only: a car scraping round the tower
  // on the loop, or pressed against it, does nothing more until it has
  // been off it LIGHTHOUSE.rearm s. (Before: 60 % of the car's own speed
  // counted whatever its direction, every 0.45 s of contact, so a car
  // sliding round the base wore it down, and a MONSTER's one bump at full
  // speed blew it up.)
  touch(sim, car, radius) {
    const pv = this.prev.get(car);
    this.prev.set(car, { vx: car.vx || 0, vz: car.vz || 0, t: sim.elapsed });
    if (this.stage >= 3) return;
    const L = this.spec;
    if ((car.y || 0) > 2) return;
    const dx = car.x - L.x, dz = car.z - L.z, d = Math.hypot(dx, dz);
    if (d > LIGHTHOUSE.r + radius + 0.6) return;
    const now = sim.elapsed;
    const was = this.against.get(car);
    this.against.set(car, now);
    if (was != null && now - was < LIGHTHOUSE.rearm) return;
    if ((this.hitCool.get(car) || -1) > now) return;
    const into = (v) => -((v.vx || 0) * dx + (v.vz || 0) * dz) / (d || 1);
    const closing = Math.max(into(car), pv && now - pv.t <= 0.1 ? into(pv) : 0);
    if (closing <= LIGHTHOUSE.min) return;
    this.hitCool.set(car, now + 0.45);
    // (6th round: by hits, as the buildings - destruction.js. The tower's
    // 100 is LIGHTHOUSE.hits hits of the coupe; the MINI needs one more,
    // the heavy machines one fewer; BULLDOZER / GIANT bring it down.)
    const st = car === sim.player ? sim.vehicle?.stats || {} : null;
    const item = st ? itemFactor(sim, -dx / (d || 1), -dz / (d || 1)) : 1;
    const v = st ? hitValue(closing, st.mass || 1, st.env || 1, item) : hitValue(closing, 1.2, 1);
    this.damage(sim, (v * LIGHTHOUSE.hp) / LIGHTHOUSE.hits, car.x, car.z, 0);
  }
  // Blasts nearby (kegs, cars, the gas depot...).
  watch(sim) {
    if (this.seen === Infinity) this.seen = sim.eventId;
    for (const e of sim.events) {
      if (e.type !== "explosion" || e.id <= this.seen) continue;
      this.seen = e.id;
      if (e.dust || e.lighthouse) continue;
      const d = Math.hypot(e.x - this.spec.x, e.z - this.spec.z);
      if (d < 16) this.damage(sim, (16 - d) * 3.2 * Math.max(1, e.strength || 1.4), e.x, e.z, (e.chainDepth || 0) + 1);
    }
  }
  step(sim) {
    this.watch(sim);
    const L = this.spec;
    if (this.stage === 2 && sim.elapsed >= this.nextBurn) {
      this.nextBurn = sim.elapsed + 1.2;
      this.rt.fx.push({ kind: "burn", x: L.x, z: L.z, y: this.top - 1, born: sim.elapsed, size: 1.3 });
    }
    if (this.fallAt != null && this.pivot.visible) {
      const u = Math.min(1, (sim.elapsed - this.fallAt) / 1.8);
      const a = 1.45 * u * u;
      // Tip over round the foot of the tower (3 m up), toward fallDir.
      const f = this.fallDir;
      this.pivot.rotation.set(f.z * a, 0, -f.x * a);
      this.stump.visible = u > 0.05;
      if (u >= 1) {
        // It hits the ground and breaks up: the sections lie where they
        // fell (no solid: the loop round it stays open) for the rest of
        // the run.
        this.pivot.visible = false;
        this.wreck.visible = true;
        this.wreck.rotation.y = Math.atan2(f.x, f.z);
        const reach = LIGHTHOUSE.height - 4;
        for (const k of [0.35, 0.65, 0.95]) {
          this.rt.fx.push({ kind: "dust", x: L.x + f.x * reach * k, z: L.z + f.z * reach * k, born: sim.elapsed, size: 1.4 });
          for (let i = 0; i < 4; i++) this.rt.throwChunk(i % 2, L.x + f.x * reach * k, L.z + f.z * reach * k, 3 + Math.random() * 5, Math.random() * 6.3, 1.5);
        }
        sim.city?.events.push({ id: ++sim.city.eventId, type: "prop", action: "break", x: L.x + f.x * reach * 0.6, z: L.z + f.z * reach * 0.6, strength: 15, sound: "rumble", kick: 0.6 });
        this.rt.fx.push({ kind: "burn", x: L.x, z: L.z, y: 5.6, born: sim.elapsed, size: 1.4, long: true });
      }
    }
  }
}
