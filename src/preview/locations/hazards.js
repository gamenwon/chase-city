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
  // The wooden sailing ships (PORT CITY redesign):
  //   magazine  a powder magazine: kegs stacked under a tarp  strength 3.0 (major)
  //   powder    a stack of black-powder crates                strength 2.4
  //   keg       oak barrels, banded                           strength 1.4 (any knock)
  //   mast      a mast with yards and furled sails: a hard hit (or a blast)
  //             topples it over the side; no explosion
  //   cabin     a small deckhouse: a ram smashes it to a frame; no explosion
  magazine: { strength: 3.0, ram: 9, speed: 14, reach: 11, half: [3.4, 1.5] },
  powder: { strength: 2.4, ram: 8, speed: 13, reach: 9, half: [3.05, 1.25] },
  keg: { strength: 1.4, ram: 4, speed: 6, reach: 7, half: [0.9, 0.9] },
  mast: { inert: true, ram: 6, speed: 10, reach: 8, half: [0.6, 0.6] },
  cabin: { inert: true, ram: 6, speed: 9, reach: 7, half: [1.7, 1.5] },
  // DESERT MINE: a mine cart loaded with blasting powder (red crates) on a
  // short length of track: any knock sets it off; a chain along a siding.
  cart: { strength: 1.8, ram: 4, speed: 6, reach: 8, half: [1.2, 0.8] },
  // An ore cart (rock, no powder): a ram tips it over, spilling its load.
  oreCart: { inert: true, ram: 5, speed: 8, reach: 6, half: [1.2, 0.8] },
});
const OAKB = 0x8a5a35, IRON = 0x3a3836, TARP = 0x6b6a4a, SAIL = 0xf1e9d4, SPAR = 0x5a3a22;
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
function barrel(g, x, z, y = 0, c = OAKB) {
  cyl(g, 0.36, 0.32, 1.0, c, x, y, z, 10);
  for (const h of [0.18, 0.78]) cyl(g, 0.37, 0.37, 0.07, IRON, x, y + h, z, 10);
}
function magazine(g, burnt) {
  B(g, 6.6, 0.25, 2.8, burnt ? SOOT : 0x6b4a2e, 0, 0, 0);
  if (burnt) {
    for (const [x, z] of [[-2.2, -0.6], [1.4, 0.5]]) barrel(g, x, z, 0.25, DARK);
    B(g, 2.4, 0.5, 2.2, 0x141110, 0.6, 0.25, -0.2);
    return;
  }
  for (let i = 0; i < 6; i++) for (const z of [-0.6, 0.6]) barrel(g, -2.6 + i * 1.05, z, 0.25);
  for (let i = 0; i < 4; i++) barrel(g, -1.6 + i * 1.05, 0, 1.25);
  B(g, 5.2, 0.12, 2.0, TARP, 0, 2.3, 0); // tarp
  B(g, 0.9, 0.9, 0.05, RED, 0, 1.0, 1.42); // DANGER board
  B(g, 0.6, 0.6, 0.06, YELLOW, 0, 1.15, 1.44);
}
function powder(g, burnt) {
  const cs = burnt ? [DARK, DARK, DARK] : [0x9a6a3e, 0x8a5a35, 0xa77b4c];
  for (let i = 0; i < 4; i++) for (const z of [-0.6, 0.6]) {
    if (burnt && (i + (z > 0 ? 1 : 0)) % 2) continue;
    B(g, 1.4, 1.1, 1.1, cs[(i + (z > 0)) % 3], -2.2 + i * 1.45, 0, z);
    if (!burnt) B(g, 0.6, 0.6, 0.04, RED, -2.2 + i * 1.45, 0.25, z + 0.57);
  }
  if (!burnt) for (let i = 0; i < 3; i++) B(g, 1.4, 1.1, 1.1, cs[i], -1.5 + i * 1.45, 1.1, 0);
}
function keg(g, burnt) {
  [[-0.4, -0.4], [0.4, -0.4], [-0.4, 0.4], [0.4, 0.4]].forEach(([x, z], i) => {
    if (burnt && i % 2) return;
    if (burnt) {
      const d = cyl(g, 0.36, 0.32, 1.0, DARK, x, 0, z, 10);
      d.rotation.z = Math.PI / 2;
      d.position.y = 0.36;
    } else barrel(g, x, z, 0, i === 3 ? 0x6b4a2e : OAKB);
  });
}
// A mast (detail pass): lower mast, fighting top, topmast, crosstrees and
// topgallant, three yards; shrouds down to the deck edges and a stay to
// the bow (the sails are their own mesh: sailGeometry). spec.bow: the bow's
// direction along x; spec.main: the taller main mast.
function mast(g, burnt, spec = {}) {
  if (burnt) {
    cyl(g, 0.5, 0.55, 1.4, SPAR, 0, 0, 0, 8); // the stump
    B(g, 1.2, 0.3, 0.5, SPAR, 0.3, 1.2, 0.2, 0.6);
    return;
  }
  const k = spec.main ? 1 : 0.9, bow = spec.bow || 1, ROPE = 0x2a2420;
  cyl(g, 0.36, 0.5, 14 * k, SPAR, 0, 0, 0, 8);
  B(g, 2.8, 0.3, 2.8, SPAR, 0, 14 * k, 0); // fighting top
  cyl(g, 0.22, 0.32, 8 * k, SPAR, 0, 14 * k, 0, 6);
  B(g, 0.5, 0.2, 2.2, SPAR, 0, 21 * k, 0); // crosstrees
  cyl(g, 0.12, 0.2, 5 * k, SPAR, 0, 22 * k, 0, 6);
  for (const [y, w] of [[10.5, 17], [18, 13], [23.5, 9]]) {
    const yard = cyl(g, 0.16, 0.16, w * k, SPAR, 0, 0, 0, 6);
    yard.rotation.x = Math.PI / 2;
    yard.position.set(0.1 * bow, y * k, 0);
  }
  // Shrouds (three a side) and the forestay.
  const up = new THREE.Vector3(0, 1, 0);
  const rope = (x0, y0, z0, x1, y1, z1, r = 0.04) => {
    const d = new THREE.Vector3(x1 - x0, y1 - y0, z1 - z0), l = d.length();
    const m = cyl(g, r, r, l, ROPE, 0, 0, 0, 4);
    m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    m.geometry = m.geometry.clone().translate(0, -l / 2, 0); // (centred)
    m.quaternion.setFromUnitVectors(up, d.normalize());
  };
  for (const sd of [-1, 1])
    for (const dx of [-1.6, 0, 1.6]) rope(0, 13.6 * k, sd * 0.4, dx - 0.8 * bow, 0.9, sd * 15);
  rope(0, 22 * k, 0, bow * 11, 1.2, 0);
}
// The sails: square sails hung from the yards, billowing toward the bow,
// and (on the foremast) the jib to the bowsprit. One geometry a mast.
function sailGeometry(spec) {
  const k = spec.main ? 1 : 0.9, bow = spec.bow || 1, pos = [];
  const quad = (a, b, c, d) => pos.push(...a, ...b, ...c, ...a, ...c, ...d);
  const square = (yTop, yBot, wTop, wBot, bulge) => {
    const NU = 6, NV = 4, P = [];
    for (let j = 0; j <= NV; j++)
      for (let i = 0; i <= NU; i++) {
        const u = i / NU, v = j / NV, w = wTop + (wBot - wTop) * v;
        P.push([bow * (0.35 + bulge * Math.sin(Math.PI * u) * Math.sin(Math.PI * (0.15 + 0.85 * v))), (yTop + (yBot - yTop) * v) * k, (u - 0.5) * w * k]);
      }
    for (let j = 0; j < NV; j++)
      for (let i = 0; i < NU; i++) {
        const a = j * (NU + 1) + i;
        quad(P[a], P[a + 1], P[a + NU + 2], P[a + NU + 1]);
      }
  };
  square(10.3, 4.2, 16, 17.5, 1.4);
  square(17.8, 11.6, 12, 15.5, 1.2);
  square(23.3, 18.6, 8, 11.5, 0.9);
  if (spec.jib) {
    // The jib: from high on the foremast down to the bowsprit's end and
    // back to the bow, slightly bellied.
    const top = [bow * 0.6, 17 * k, 0], tip = [bow * spec.jib, 4.2, 0], foot = [bow * (spec.jib - 7), 1.4, 0.1], mid = [bow * (spec.jib * 0.6), 8, 0.7];
    quad(top, mid, tip, tip);
    quad(top, foot, mid, mid);
    quad(mid, foot, tip, tip);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}
function cabin(g, burnt) {
  if (burnt) {
    for (const [x, z] of [[-1.6, -1.4], [1.6, -1.4], [-1.6, 1.4], [1.6, 1.4]]) B(g, 0.25, 1.2 + Math.abs(x) * 0.2, 0.25, DARK, x, 0, z);
    B(g, 3.4, 0.4, 3.0, SOOT, 0, 0, 0);
    B(g, 1.6, 0.3, 1.2, 0x6b4a2e, 0.6, 0.4, -0.3, 0.5);
    return;
  }
  B(g, 3.4, 2.4, 3.0, 0x9a6a3e, 0, 0, 0);
  for (const [x, z] of [[-1.62, -1.42], [1.62, -1.42], [-1.62, 1.42], [1.62, 1.42]]) B(g, 0.2, 2.4, 0.2, SPAR, x, 0, z);
  B(g, 3.8, 0.25, 3.4, 0x7a2f22, 0, 2.4, 0);
  B(g, 0.9, 0.7, 0.05, 0xf1d27a, 0.6, 1.2, 1.51);
  B(g, 0.8, 1.8, 0.05, 0x3a2416, -0.9, 0, 1.51);
  cyl(g, 0.15, 0.15, 0.9, IRON, 1.1, 2.6, -0.8, 6); // stove pipe
}
function cart(g, burnt) {
  // Track under it (two rails on sleepers), the cart on four wheels.
  for (let x = -1.6; x <= 1.6; x += 0.8) B(g, 0.25, 0.08, 1.5, burnt ? SOOT : 0x5a3a22, x, 0, 0);
  for (const z of [-0.5, 0.5]) B(g, 3.6, 0.08, 0.1, IRON, 0, 0.08, z);
  for (const x of [-0.7, 0.7]) for (const z of [-0.5, 0.5]) {
    const w = cyl(g, 0.28, 0.28, 0.14, IRON, 0, 0, 0, 8);
    w.rotation.x = Math.PI / 2;
    w.position.set(x, 0.38, z);
  }
  if (burnt) {
    B(g, 2.0, 0.5, 1.2, DARK, 0.1, 0.55, 0.05);
    B(g, 0.9, 0.3, 0.8, 0x141110, -0.2, 1.05, 0);
    return;
  }
  B(g, 2.0, 0.9, 1.3, 0x7a5232, 0, 0.55, 0); // the box
  B(g, 2.1, 0.12, 1.4, IRON, 0, 1.4, 0); // rim
  for (const x of [-0.5, 0.5]) {
    B(g, 0.85, 0.45, 1.0, RED, x, 1.45, 0); // powder crates
    B(g, 0.4, 0.3, 0.04, YELLOW, x, 1.6, 0.52);
  }
}
function oreCart(g, burnt) {
  for (let x = -1.6; x <= 1.6; x += 0.8) B(g, 0.25, 0.08, 1.5, 0x5a3a22, x, 0, 0);
  for (const z of [-0.5, 0.5]) B(g, 3.6, 0.08, 0.1, IRON, 0, 0.08, z);
  if (burnt) {
    // Knocked over on its side, the ore spilled.
    const box = B(g, 2.0, 0.9, 1.3, 0x6e4a2e, 0.3, 0.1, 0.9);
    box.rotation.x = 1.3;
    for (let i = 0; i < 6; i++) B(g, 0.5, 0.35, 0.45, [0x8a7e6e, 0x6e6458, 0xa0583a][i % 3], -0.9 + i * 0.4, 0, 1.6 + (i % 2) * 0.5);
    return;
  }
  for (const x of [-0.7, 0.7]) for (const z of [-0.5, 0.5]) {
    const w = cyl(g, 0.28, 0.28, 0.14, IRON, 0, 0, 0, 8);
    w.rotation.x = Math.PI / 2;
    w.position.set(x, 0.38, z);
  }
  B(g, 2.0, 0.9, 1.3, 0x7a5232, 0, 0.55, 0);
  B(g, 2.1, 0.12, 1.4, IRON, 0, 1.4, 0);
  for (let i = 0; i < 6; i++) B(g, 0.55, 0.4, 0.5, [0x8a7e6e, 0x6e6458, 0xa0583a][i % 3], -0.65 + (i % 3) * 0.6, 1.35 + Math.floor(i / 3) * 0.2, i < 3 ? -0.25 : 0.25);
}
const BUILD = { tank, pump, hazmat, drums, magazine, powder, keg, mast, cabin, cart, oreCart };

export class DeckHazards {
  constructor(scene, layout, runtime) {
    this.rt = runtime;
    this.list = [];
    this.sailMat = {};
    this.ships = layout.ships || [];
    this.stats = { exploded: 0, chained: 0 };
    for (const f of layout.features || []) {
      if (f.kind !== "hazards") continue;
      for (const h of f.hazards) {
        const live = new THREE.Group(), wreck = new THREE.Group();
        BUILD[h.type](live, false, h);
        BUILD[h.type](wreck, true, h);
        const a = bake(live), b = bake(wreck);
        if (h.type === "mast") {
          // (The sails: their own material a ship, faded while the player
          // drives on that deck, so they never hide the car.)
          this.sailMat[h.ship] ||= new THREE.MeshStandardMaterial({ color: SAIL, roughness: 0.9, side: THREE.DoubleSide, flatShading: true, transparent: true, opacity: 1 });
          const sails = new THREE.Mesh(sailGeometry(h), this.sailMat[h.ship]);
          sails.castShadow = true;
          a.add(sails);
        }
        for (const [m, show] of [[a, true], [b, false]]) {
          m.position.set(h.x, h.y, h.z);
          m.rotation.y = h.ry;
          m.visible = show;
          scene.add(m);
        }
        this.list.push({ spec: h, def: HAZARD[h.type], live: a, wreck: b, state: "intact", q0: a.quaternion.clone() });
      }
    }
    this.pending = [];
    this.seen = 0;
  }
  reset() {
    for (const h of this.list) {
      h.state = "intact";
      h.fall = null;
      h.live.quaternion.copy(h.q0);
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
      if (closing >= h.def.ram || speed >= h.def.speed) {
        if (h.def.inert) this.smash(sim, h, Math.atan2(car.vx || nx, car.vz || nz), 0);
        else this.explode(sim, h, 0);
      }
    }
  }
  // A mast topples (away from what hit it, over the side or along the
  // deck, it only looks: nothing on the way is blocked) or a deckhouse
  // breaks to its frame. Coins as a big prop.
  smash(sim, h, heading, depth) {
    if (h.state === "gone" || h.state === "falling") return;
    const s = h.spec;
    this.stats.smashed = (this.stats.smashed || 0) + 1;
    awardCoins(sim, `hazard:${s.ship}:${s.id}`, "prop", s.x, s.z, depth);
    for (let i = 0; i < (s.type === "cabin" ? 8 : 4); i++) this.rt.throwChunk(i % 2, s.x, s.z, 4 + Math.random() * 6, heading + (Math.random() - 0.5) * 1.6, s.y + 1.2);
    if (s.type === "cabin" || s.type === "oreCart") {
      h.state = "gone";
      h.live.visible = false;
      h.wreck.visible = true;
      return;
    }
    // A mast: tips over round its foot, toward the heading (snapped to
    // across the ship, so it falls over the side, not down the lanes).
    h.state = "falling";
    const side = Math.cos(heading) >= 0 ? 1 : -1;
    h.fall = { t0: sim.elapsed, axis: new THREE.Vector3(side, 0, 0), sign: side };
    h.wreck.visible = true;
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
        if (d < reach && h.def.inert) {
          this.smash(sim, h, Math.atan2(h.spec.x - e.x, h.spec.z - e.z), (e.chainDepth || 0) + 1);
          continue;
        }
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
    // Sails fade while the player is on that ship's deck.
    const p = sim.player;
    for (const sh of this.ships) {
      const m = this.sailMat[sh.id];
      if (!m) continue;
      const on = (p.y || 0) > 2 && Math.abs(p.x - sh.x) < sh.len + 4 && Math.abs(p.z - sh.z) < sh.beam + 4;
      const to = on ? 0.28 : 1;
      m.opacity += (to - m.opacity) * 0.15;
      const tr = m.opacity < 0.98;
      if (m.depthWrite === tr) (m.depthWrite = !tr), (m.needsUpdate = true);
    }
    // Falling masts: an eased topple to about 80 degrees over ~1.3 s; a
    // splash where the top comes down past the hull.
    for (const h of this.list) {
      if (h.state !== "falling") continue;
      const u = Math.min(1, (sim.elapsed - h.fall.t0) / 1.3);
      const a = 1.4 * u * u;
      // (Rotate round the world x axis: the mast leans along z.)
      this._q ||= new THREE.Quaternion();
      this._q.setFromAxisAngle(this._ax || (this._ax = new THREE.Vector3(1, 0, 0)), h.fall.sign * a);
      h.live.quaternion.copy(this._q).multiply(h.q0);
      if (u >= 1) {
        h.state = "gone";
        const tipZ = h.spec.z + h.fall.sign * 17.5;
        sim.events.push({ id: ++sim.eventId, type: "splash", x: h.spec.x, z: tipZ, size: 1.6, time: sim.elapsed });
        if (sim.events.length > 64) sim.events.shift();
      }
    }
    for (const p of [...this.pending])
      if (sim.elapsed >= p.at) {
        this.pending.splice(this.pending.indexOf(p), 1);
        this.explode(sim, p.h, p.depth);
      }
  }
}
