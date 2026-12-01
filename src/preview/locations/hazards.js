// Explosive kit on the ships' decks (PORT CITY): fuel tanks, a fuel supply
// island, hazardous cargo containers and fuel drums. They go off the way
// the fuel station's pumps and the gas depot's tanks do: a hard enough ram
// (or a blast next to them) and they explode through the shared explosion
// system (game/blast.js: damage, shove, chain reactions, coins, CITY CHAOS
// score; the renderer: fireball, smoke column, sound, camera kick), then
// keep burning as wrecks. One sets off the next in reach, so a deck can go
// up in a chain. Solid ones stay solid as wrecks (their footprint is in the
// layout); nothing is on the deck loop or the gangway mouths, so the ways
// on, round and off the ship stay open.
//
//   tank     a horizontal fuel tank on saddles   strength 3.0 (gas, major)
//   pump     a fuel supply island (2 pumps)      strength 2.6 (gas: as a fuel station pump)
//   hazmat   a hazardous cargo container         strength 2.4
//   drums    four fuel drums                     strength 1.3 (set off by any knock)
import * as THREE from "three";
import { B, G, cyl, bake } from "./parts.js";
import { awardCoins } from "../../game/coins.js";

export const HAZARD = Object.freeze({
  tank: { strength: 3.0, ram: 9, speed: 14, reach: 11, half: [3.4, 1.5] },
  pump: { strength: 2.6, ram: 6, speed: 11, reach: 9, half: [0.8, 1.7] },
  hazmat: { strength: 2.4, ram: 9, speed: 14, reach: 9, half: [3.05, 1.25] },
  drums: { strength: 1.3, ram: 4, speed: 6, reach: 7, half: [0.9, 0.9] },
});
const ORANGE = 0xf0781e, YELLOW = 0xf5c01a, WHITE = 0xf2efe6, RED = 0xd62f2a, DARK = 0x2a2624, SOOT = 0x3b3633, STEEL = 0x8a8d93;

function tank(g, burnt) {
  for (const x of [-2, 2]) B(g, 0.6, 1.0, 2.6, burnt ? SOOT : YELLOW, x, 0, 0);
  const body = cyl(g, 1.3, 1.3, 6, burnt ? DARK : WHITE, 0, 0, 0, 12);
  body.rotation.z = Math.PI / 2;
  body.position.set(0, 2.3, 0);
  if (!burnt) {
    for (const x of [-1.6, 1.6]) {
      const band = cyl(g, 1.33, 1.33, 0.35, ORANGE, 0, 0, 0, 12);
      band.rotation.z = Math.PI / 2;
      band.position.set(x, 2.3, 0);
    }
    B(g, 1.0, 1.0, 0.05, RED, 0, 1.9, 1.31, 0); // hazard diamond (flat)
    B(g, 0.7, 0.7, 0.06, WHITE, 0, 2.05, 1.32, 0);
  } else {
    // Split open: a gash and the end caps blown off.
    B(g, 3.4, 0.6, 2.7, 0x141110, 0, 3.0, 0);
  }
}
function pump(g, burnt) {
  B(g, 1.6, 0.25, 3.4, burnt ? SOOT : 0x9c9a94, 0, 0, 0);
  for (const [z, c] of [[-0.9, RED], [0.9, YELLOW]]) {
    B(g, 0.7, burnt ? 0.7 : 1.6, 0.7, burnt ? DARK : c, 0, 0.25, z);
    if (!burnt) B(g, 0.5, 0.35, 0.05, WHITE, 0, 1.2, z + 0.36);
  }
  if (!burnt) {
    B(g, 0.12, 2.6, 0.12, STEEL, 0.5, 0.25, 0);
    B(g, 1.1, 0.6, 0.12, ORANGE, 0.5, 2.85, 0); // FUEL sign
  }
}
function hazmat(g, burnt) {
  B(g, 6.06, 2.59, 2.44, burnt ? DARK : ORANGE, 0, 0, 0);
  if (burnt) {
    B(g, 2.2, 0.8, 2.5, 0x141110, 0.6, 1.9, 0);
    return;
  }
  // Black-and-yellow hazard band, and a hazard diamond each side.
  for (let k = 0; k < 6; k++) B(g, 0.9, 0.4, 2.48, k % 2 ? YELLOW : 0x1a1a1a, -2.5 + k * 1.0, 0.25, 0);
  for (const z of [-1.24, 1.24]) {
    const d = B(g, 0.9, 0.9, 0.05, WHITE, 0.8, 1.3, z, 0);
    d.rotation.z = Math.PI / 4;
    const r = B(g, 0.55, 0.55, 0.06, RED, 0.8, 1.48, z, 0);
    r.rotation.z = Math.PI / 4;
  }
}
function drums(g, burnt) {
  const cols = [RED, 0x2457c5, YELLOW, RED];
  [[-0.35, -0.35], [0.35, -0.35], [-0.35, 0.35], [0.35, 0.35]].forEach(([x, z], i) => {
    if (burnt && i % 2) return;
    const d = cyl(g, 0.3, 0.3, 0.9, burnt ? DARK : cols[i], x, 0, z, 10);
    if (burnt) {
      d.rotation.z = Math.PI / 2;
      d.position.y = 0.3;
    }
  });
}
const BUILD = { tank, pump, hazmat, drums };

export class DeckHazards {
  constructor(scene, layout, runtime) {
    this.rt = runtime;
    this.list = [];
    this.stats = { exploded: 0, chained: 0 };
    for (const f of layout.features || []) {
      if (f.kind !== "hazards") continue;
      for (const h of f.hazards) {
        const live = new THREE.Group(), wreck = new THREE.Group();
        BUILD[h.type](live, false);
        BUILD[h.type](wreck, true);
        const a = bake(live), b = bake(wreck);
        for (const [m, show] of [[a, true], [b, false]]) {
          m.position.set(h.x, h.y, h.z);
          m.rotation.y = h.ry;
          m.visible = show;
          scene.add(m);
        }
        this.list.push({ spec: h, def: HAZARD[h.type], live: a, wreck: b, state: "intact" });
      }
    }
    this.pending = [];
    this.seen = 0;
  }
  reset() {
    for (const h of this.list) {
      h.state = "intact";
      h.live.visible = true;
      h.wreck.visible = false;
    }
    this.pending = [];
    this.seen = Infinity; // (the next step catches up with the run's events)
    for (const k in this.stats) this.stats[k] = 0;
  }
  // A car rams one hard enough (at its own level: on the deck).
  touch(sim, car, radius, speed) {
    for (const h of this.list) {
      if (h.state !== "intact") continue;
      const s = h.spec;
      if (Math.abs(car.x - s.x) > 6 || Math.abs(car.z - s.z) > 6) continue;
      if (Math.abs((car.y || 0) - (s.y - 0.05)) > 2) continue;
      const along = Math.abs(Math.sin(s.ry)) > 0.5;
      const hw = along ? h.def.half[1] : h.def.half[0], hd = along ? h.def.half[0] : h.def.half[1];
      const dx = Math.max(Math.abs(car.x - s.x) - hw, 0), dz = Math.max(Math.abs(car.z - s.z) - hd, 0);
      if (Math.hypot(dx, dz) > radius + 0.35) continue;
      const nx = s.x - car.x, nz = s.z - car.z, n = Math.hypot(nx, nz) || 1;
      const closing = ((car.vx || 0) * nx + (car.vz || 0) * nz) / n;
      if (closing >= h.def.ram || speed >= h.def.speed) this.explode(sim, h, 0);
    }
  }
  // Explosions nearby (any: a police car, a tank, a pump...) set them off,
  // a moment later: the chain.
  watch(sim) {
    if (this.seen === Infinity) this.seen = sim.eventId;
    for (const e of sim.events) {
      if (e.type !== "explosion" || e.id <= this.seen) continue;
      this.seen = e.id;
      if (e.dust) continue;
      for (const h of this.list) {
        if (h.state !== "intact" || h === e.hazard) continue;
        const d = Math.hypot(e.x - h.spec.x, e.z - h.spec.z);
        const reach = h.def.reach * Math.sqrt((e.strength || (e.cause === "gas" ? 2.6 : 1.4)) / 2);
        if (d < reach) {
          h.state = "lit";
          this.pending.push({ at: sim.elapsed + 0.3 + Math.random() * 0.45, h, depth: (e.chainDepth || 0) + 1 });
        }
      }
    }
  }
  explode(sim, h, depth) {
    if (h.state === "gone") return;
    h.state = "gone";
    this.stats.exploded++;
    if (depth) this.stats.chained++;
    const s = h.spec, now = sim.elapsed;
    // (Coins and CITY CHAOS score as the fuel station and the gas depot.)
    awardCoins(sim, `hazard:${s.ship}:${s.id}`, { tank: "depot", hazmat: "depot", pump: "gas", drums: "prop" }[h.spec.type], s.x, s.z, depth);
    const ev = { id: ++sim.eventId, type: "explosion", cause: h.spec.type === "drums" || h.spec.type === "hazmat" ? "hazard" : "gas", strength: h.def.strength, major: h.spec.type === "tank", x: s.x, y: s.y, z: s.z, angle: 0, time: now, delay: 0, chainDepth: depth, playerX: sim.player.x, playerZ: sim.player.z, hazard: h };
    sim.events.push(ev);
    if (sim.events.length > 64) sim.events.shift();
    h.live.visible = false;
    h.wreck.visible = true;
    const fx = this.rt.fx;
    fx.push({ kind: "burn", x: s.x, z: s.z, y: s.y + 0.4, born: now + 0.5, size: h.spec.type === "tank" ? 1.8 : h.spec.type === "drums" ? 0.8 : 1.2, long: true });
    for (let i = 0; i < (h.spec.type === "drums" ? 4 : 9); i++) this.rt.throwChunk(i % 2, s.x, s.z, 5 + Math.random() * 7, Math.random() * Math.PI * 2);
  }
  step(sim) {
    this.watch(sim);
    for (const p of [...this.pending])
      if (sim.elapsed >= p.at) {
        this.pending.splice(this.pending.indexOf(p), 1);
        this.explode(sim, p.h, p.depth);
      }
  }
}
