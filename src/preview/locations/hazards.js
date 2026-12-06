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
import { B, G, cyl, ico, bake } from "./parts.js";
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
  mast: { inert: true, ram: 6, speed: 10, reach: 8, half: [1.05, 1.05] },
  cabin: { inert: true, ram: 6, speed: 9, reach: 7, half: [1.7, 1.5] },
  // DESERT MINE: a mine cart loaded with blasting powder (red crates) on a
  // short length of track: any knock sets it off; a chain along a siding.
  cart: { strength: 1.8, ram: 4, speed: 6, reach: 8, half: [1.2, 0.8] },
  // An ore cart (rock, no powder): a ram tips it over, spilling its load.
  oreCart: { inert: true, ram: 5, speed: 8, reach: 6, half: [1.2, 0.8] },
  // PORT CITY harbour (no fuel, no tanks):
  //   barrels   oak rum barrels racked two high   strength 1.8 (any knock; chains)
  //   still     a copper pot still on its firebox strength 2.6 (major)
  //   boat      a wooden fishing boat on stands: a ram (or a blast) staves
  //             it in; no explosion
  //   hull      a boat half built on the slipway (keel, ribs, some planks):
  //             a ram brings the frame down; no explosion
  //   fountain  the plaza's stone fountain: a ram breaks the bowls off, the
  //             water spills; no explosion
  barrels: { strength: 1.8, ram: 4, speed: 6, reach: 8, half: [1.7, 0.9] },
  still: { strength: 2.6, ram: 6, speed: 10, reach: 10, half: [1.1, 1.1] },
  boat: { inert: true, ram: 4, speed: 7, reach: 7, half: [3.0, 1.1] },
  hull: { inert: true, ram: 5, speed: 8, reach: 7, half: [4.6, 1.6] },
  fountain: { inert: true, ram: 7, speed: 11, reach: 6, half: [2.6, 2.6] },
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
  const IRONB = 0x2e2b29, PIN = 0xc9a46a;
  // The fife rail round the foot (a square rail on four posts, belaying
  // pins), the mast partners: kept as the wreck's stump too.
  const fife = (dark) => {
    for (const [x, z] of [[-0.95, -0.95], [0.95, -0.95], [-0.95, 0.95], [0.95, 0.95]]) B(g, 0.18, 0.95, 0.18, dark ? SOOT : SPAR, x, 0, z);
    for (const s of [-1, 1]) {
      B(g, 2.1, 0.14, 0.2, dark ? SOOT : 0x7a5232, 0, 0.95, s * 0.95);
      B(g, 0.2, 0.14, 2.1, dark ? SOOT : 0x7a5232, s * 0.95, 0.95, 0);
    }
    if (!dark) for (let i = 0; i < 4; i++) for (const s of [-1, 1]) B(g, 0.05, 0.3, 0.05, PIN, -0.6 + i * 0.4, 1.05, s * 0.95);
    cyl(g, 0.95, 1.05, 0.3, dark ? SOOT : 0x6b4a2e, 0, 0, 0, 8); // partners
  };
  if (burnt) {
    fife(true);
    cyl(g, 0.8, 0.88, 1.8, SPAR, 0, 0, 0, 10); // the stump
    B(g, 1.6, 0.4, 0.7, SPAR, 0.5, 1.6, 0.3, 0.6);
    return;
  }
  fife(false);
  const k = spec.main ? 1 : 0.9, bow = spec.bow || 1, ROPE = 0x2a2420;
  // Lower mast (about 1.6x the old girth) with iron bands, the trestle-
  // trees and a railed top, the topmast and the topgallant.
  cyl(g, 0.6, 0.82, 14 * k, SPAR, 0, 0, 0, 10);
  for (const y of [2.5, 5.5, 8.5, 11.5]) cyl(g, 0.66 - y * 0.006, 0.66 - y * 0.006, 0.18, IRONB, 0, y * k, 0, 10);
  B(g, 1.4, 0.4, 3.2, 0x4a3426, 0, 13.6 * k, 0); // trestle-trees
  B(g, 3.8, 0.35, 3.8, SPAR, 0, 14 * k, 0); // the top
  for (const [x, z, w, d] of [[0, 1.85, 3.8, 0.1], [0, -1.85, 3.8, 0.1], [-1.85 * bow, 0, 0.1, 3.8]]) B(g, w, 0.7, d, 0x7a5232, x, 14.35 * k, z);
  cyl(g, 0.38, 0.52, 8 * k, SPAR, 0, 14 * k, 0, 8);
  cyl(g, 0.48, 0.48, 0.5, IRONB, 0, 21.4 * k, 0, 8); // cap
  B(g, 0.7, 0.3, 2.8, SPAR, 0, 21 * k, 0); // crosstrees
  cyl(g, 0.22, 0.34, 5 * k, SPAR, 0, 22 * k, 0, 6);
  B(g, 0.5, 0.35, 0.5, 0xd62f2a, 0, 27 * k, 0); // truck
  for (const [y, w, r] of [[10.5, 17, 0.28], [18, 13, 0.22], [23.5, 9, 0.17]]) {
    const yard = cyl(g, r * 0.6, r, w * k, SPAR, 0, 0, 0, 8);
    yard.rotation.x = Math.PI / 2;
    yard.position.set(0.1 * bow, y * k, 0);
    // (Its slings and the furled foot of the sail above, a darker roll.)
    B(g, 0.3, 0.6, 0.3, IRONB, 0.1 * bow, y * k - 0.3, 0);
  }
  // Rigging: shrouds (four a side, to the channels at the rails) with
  // ratline bands, backstays, the forestay to the bowsprit.
  const up = new THREE.Vector3(0, 1, 0);
  const rope = (x0, y0, z0, x1, y1, z1, r = 0.06) => {
    const d = new THREE.Vector3(x1 - x0, y1 - y0, z1 - z0), l = d.length();
    const m = cyl(g, r, r, l, ROPE, 0, 0, 0, 4);
    m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    m.geometry = m.geometry.clone().translate(0, -l / 2, 0); // (centred)
    m.quaternion.setFromUnitVectors(up, d.normalize());
  };
  for (const sd of [-1, 1]) {
    for (const dx of [-2.1, -0.7, 0.7, 2.1]) rope(0, 13.6 * k, sd * 0.6, dx - 0.8 * bow, 1.1, sd * 15.2);
    for (const t of [0.25, 0.45, 0.65]) rope(-2.9 - 0.8 * bow * 0, 1.1 + (13.6 * k - 1.1) * t, sd * (15.2 - 14.6 * t), 1.3, 1.1 + (13.6 * k - 1.1) * t, sd * (15.2 - 14.6 * t), 0.04); // ratlines
    rope(0, 21 * k, sd * 0.5, -bow * 4, 1.1, sd * 15.2, 0.05); // backstay
  }
  rope(0, 22 * k, 0, bow * 11, 1.2, 0, 0.08);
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
// ---- PORT CITY harbour kit.
const OAK = 0x9a6438, OAKD = 0x6e4426, HOOP = 0x2e2b29, CHAR = 0x24201e, COPPER = 0xc8743a, BRICK = 0xa5492e, STONE = 0xcfc3a8, STONED = 0xa89c84;
const lying = (g, r, l, c, x, y, z) => {
  const m = cyl(g, r, r, l, c, 0, 0, 0, 10);
  m.rotation.x = Math.PI / 2;
  m.position.set(x, y + r, z);
  return m;
};
function barrels(g, burnt) {
  // A timber rack and two rows of barrels lying on their sides (ends out).
  for (const x of [-1.3, 0, 1.3]) B(g, 0.22, 0.18, 1.5, burnt ? CHAR : OAKD, x, 0, 0);
  if (burnt) {
    for (const [x, z, r] of [[-0.9, 0.2, 0.3], [0.5, -0.3, 1.2], [1.2, 0.4, 2.1]]) B(g, 0.9, 0.25, 0.2, CHAR, x, 0.15, z, r);
    lying(g, 0.42, 0.9, 0x3a2a20, -0.5, 0.15, 0.1);
    for (let i = 0; i < 5; i++) B(g, 0.12, 0.7, 0.06, 0x2a201a, -1.2 + i * 0.6, 0.2, (i % 2) * 0.5 - 0.25, i);
    return;
  }
  const row = (n, y, dz) => {
    for (let i = 0; i < n; i++) {
      const x = (i - (n - 1) / 2) * 0.98;
      lying(g, 0.46, 1.05, OAK, x, y, dz);
      for (const z of [-0.36, 0.36]) {
        const h = cyl(g, 0.48, 0.48, 0.07, HOOP, 0, 0, 0, 10);
        h.rotation.x = Math.PI / 2;
        h.position.set(x, y + 0.46, dz + z);
      }
      cyl(g, 0.3, 0.3, 0.02, OAKD, x, y + 0.16, dz + 0.53, 10).rotation.x = Math.PI / 2; // (the head)
    }
  };
  row(3, 0.18, 0);
  row(2, 0.95, 0);
  B(g, 0.5, 0.35, 0.04, 0xe8dcc0, -0.49, 1.32, 0.55); // a chalked tag
}
function still(g, burnt) {
  // Brick firebox, the copper pot, its swan neck down to a worm tub.
  B(g, 1.6, 0.9, 1.6, burnt ? CHAR : BRICK, -0.3, 0, 0);
  B(g, 0.5, 0.35, 0.05, burnt ? 0x1a1614 : 0xff7a2a, -0.3, 0.15, 0.81); // fire door
  if (burnt) {
    for (const [x, z, r] of [[-0.6, 0.3, 0.4], [0.2, -0.4, 1.5], [0.6, 0.5, 2.4]]) {
      const m = B(g, 0.7, 0.08, 0.5, 0x5a3420, x, 0.9 + Math.abs(z) * 0.2, z, r);
      m.rotation.z = 0.5;
    }
    cyl(g, 0.5, 0.55, 0.5, 0x2e2a28, 0.9, 0, 0, 8);
    return;
  }
  const pot = cyl(g, 0.55, 0.78, 1.0, COPPER, -0.3, 0.9, 0, 12);
  void pot;
  cyl(g, 0.3, 0.55, 0.45, COPPER, -0.3, 1.9, 0, 12);
  cyl(g, 0.12, 0.3, 0.4, COPPER, -0.3, 2.35, 0, 8);
  const neck = cyl(g, 0.08, 0.08, 1.5, COPPER, 0, 0, 0, 6);
  neck.rotation.z = -1.0;
  neck.position.set(0.3, 2.45, 0);
  cyl(g, 0.5, 0.55, 1.3, OAK, 0.95, 0, 0, 10); // worm tub
  for (const y of [0.25, 1.0]) cyl(g, 0.56, 0.56, 0.06, HOOP, 0.95, y, 0, 10);
  cyl(g, 0.06, 0.06, 0.7, COPPER, 1.45, 0.2, 0, 6);
  B(g, 0.12, 0.5, 0.12, IRON, -0.3, 2.75, 0); // (a pipe stub)
}
const HULLS = [0x2f6b8a, 0xd8c8a0, 0xb8432e, 0x2f7a4f, 0xe8b23a, 0x30446e];
function hullShape(g, len, w, h, c, trim, y0, open = true) {
  // Clinker sides flaring out, a pointed bow (+x), a flat transom, a
  // keel; open on top (the wooden inside shows), a painted gunwale.
  const IN = 0xb48552;
  B(g, len * 0.82, h * 0.35, w * 0.42, c, -len * 0.06, y0, 0); // bottom
  B(g, len * 0.8, 0.08, w * 0.7, IN, -len * 0.06, y0 + h * 0.3, 0); // floor
  for (const s of [-1, 1]) {
    for (let k = 0; k < 3; k++) {
      const m = B(g, len * 0.74, h * 0.36, 0.09, k === 2 ? c : shade(c, 0.88 + k * 0.06), -len * 0.08, y0 + h * 0.12 + k * h * 0.27, s * (w * 0.28 + k * w * 0.09));
      m.rotation.x = -s * 0.32;
    }
    B(g, len * 0.76, 0.1, 0.16, trim, -len * 0.08, y0 + h * 0.92, s * w * 0.48); // gunwale
    // The bow: two planks meeting at the stem.
    const bw = Math.hypot(len * 0.3, w * 0.48);
    const m = B(g, bw, h * 0.9, 0.09, c, len * 0.44, y0 + h * 0.08, s * w * 0.24);
    m.rotation.y = s * Math.atan2(w * 0.48, len * 0.3);
    const t = B(g, bw, 0.1, 0.14, trim, len * 0.44, y0 + h * 0.92, s * w * 0.24);
    t.rotation.y = s * Math.atan2(w * 0.48, len * 0.3);
  }
  B(g, 0.12, h * 1.15, 0.14, trim, len * 0.59, y0 + h * 0.05, 0); // stem
  B(g, 0.1, h * 0.9, w * 0.92, c, -len * 0.46, y0 + h * 0.1, 0); // transom
  B(g, 0.12, 0.1, w * 0.96, trim, -len * 0.46, y0 + h * 0.98, 0);
  B(g, len * 0.85, 0.14, 0.14, OAKD, 0, y0 - 0.12, 0); // keel
  void open;
}
function shade(hex, f) {
  const c = new THREE.Color(hex);
  c.multiplyScalar(f);
  return c.getHex();
}
function boat(g, burnt, h = {}) {
  const c = HULLS[(h.color ?? 0) % HULLS.length], len = 5.6, w = 2.0, y0 = 0.7;
  // Trestle stands under it.
  for (const x of [-1.6, 1.4]) {
    B(g, 0.18, y0, 0.18, OAKD, x, 0, -0.55);
    B(g, 0.18, y0, 0.18, OAKD, x, 0, 0.55);
    B(g, 0.22, 0.16, 1.5, OAKD, x, y0 - 0.2, 0);
  }
  if (burnt) {
    // Staved in: broken halves on the stands and planks about.
    const a = G(g, -1.2, 0.2, 0.2, 0.25);
    a.rotation.z = 0.35;
    hullShape(a, 2.8, w, 0.8, shade(c, 0.45), 0x3a2e26, 0);
    const b = G(g, 1.5, 0.3, -0.1, -0.3);
    b.rotation.x = 0.6;
    hullShape(b, 2.4, w * 0.9, 0.7, shade(c, 0.6), 0x3a2e26, 0);
    for (let i = 0; i < 4; i++) B(g, 1.4, 0.06, 0.2, OAK, -1.8 + i * 1.1, 0.03, 1.1 - (i % 2) * 2.2, i * 0.7);
    return;
  }
  hullShape(g, len, w, 1.0, c, 0xf2ede0, y0);
  for (const x of [-1.2, 0.5]) B(g, 0.24, 0.08, w * 0.8, OAK, x, y0 + 0.62, 0); // thwarts
  B(g, 0.55, 0.32, 0.04, 0xf2ede0, 1.9, y0 + 0.5, w * 0.47); // the bow number board
  // A stub mast on some, oars, a net heap and a buoy.
  if ((h.color ?? 0) % 3 === 0) {
    cyl(g, 0.07, 0.09, 3.2, SPAR, 0.9, y0 + 0.3, 0, 6);
    B(g, 0.08, 0.08, 1.6, SPAR, 0.95, y0 + 1.4, 0, Math.PI / 2);
  }
  for (const z of [-0.3, 0.3]) B(g, 3.2, 0.06, 0.1, 0xd9b77a, -0.2, y0 + 0.75, z, 0.08);
  const net = ico(g, 0.45, 0x5a6e5a, -1.9, y0 + 0.75, 0.2);
  net.scale.set(1.4, 0.5, 1.1);
  ico(g, 0.18, 0xe8401c, -2.2, y0 + 0.9, -0.4);
}
function hull(g, burnt) {
  // The slipway cradle and keel blocks, the keel, stem and sternpost.
  for (const x of [-3.6, -1.2, 1.2, 3.6]) B(g, 0.5, 0.5, 2.6, OAKD, x, 0, 0);
  B(g, 9.0, 0.3, 0.3, OAK, 0, 0.5, 0);
  if (burnt) {
    for (let i = 0; i < 9; i++) {
      const m = B(g, 0.16, 2.0, 0.16, i % 2 ? OAK : 0xc9a46a, -3.6 + i * 0.9, 0.2, (i % 3) - 1, i);
      m.rotation.z = 1.35 + (i % 3) * 0.1;
    }
    for (let i = 0; i < 5; i++) B(g, 2.5, 0.06, 0.25, 0xc9a46a, -2.5 + i * 1.3, 0.1, 1.4 - (i % 2) * 2.8, i * 0.5);
    return;
  }
  const stem = B(g, 0.3, 3.2, 0.3, OAK, 4.4, 0.6, 0);
  stem.rotation.z = 0.35;
  B(g, 0.3, 2.6, 0.3, OAK, -4.4, 0.6, 0);
  // Ribs: a pair of angled frames at every station, a cross beam on top.
  for (let i = 0; i < 9; i++) {
    const x = -3.6 + i * 0.9, t = 1 - Math.abs(x) / 4.6, half = 0.6 + 1.1 * t, ht = 1.2 + 1.2 * t;
    for (const s of [-1, 1]) {
      const r = B(g, 0.14, ht, 0.16, 0xc9a46a, x, 0.75, s * half * 0.5);
      r.rotation.x = -s * 0.42;
      const r2 = B(g, 0.14, 0.9, 0.16, 0xc9a46a, x, 0.75 + ht * 0.9, s * (half * 0.5 + ht * 0.4));
      r2.rotation.x = s * 0.15;
    }
    if (i % 2 === 0) B(g, 0.12, 0.12, half * 2.2, OAKD, x, 0.75 + ht * 1.6, 0);
  }
  // The first planks, low on both sides (warm new wood).
  for (const s of [-1, 1]) for (let k = 0; k < 2; k++) {
    const p = B(g, 7.2 - k * 0.8, 0.22, 0.08, 0xd9b77a, 0, 1.0 + k * 0.35, s * (0.75 + k * 0.32));
    p.rotation.x = -s * 0.45;
  }
  // Props holding it up.
  for (const x of [-2.4, 2.4]) for (const s of [-1, 1]) {
    const p = B(g, 0.14, 2.2, 0.14, OAKD, x, 0, s * 1.6);
    p.rotation.x = s * 0.4;
  }
}
function fountain(g, burnt) {
  // Octagonal stone basin, water, a pedestal with two bowls and a finial.
  const side = 2 * 2.6 * Math.tan(Math.PI / 8);
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    if (burnt && i % 3 === 1) continue;
    B(g, side + 0.4, 0.7, 0.45, i % 2 ? STONE : STONED, Math.sin(a) * 2.38, 0, Math.cos(a) * 2.38, a);
    B(g, side + 0.5, 0.12, 0.6, 0xe2d8c0, Math.sin(a) * 2.38, 0.7, Math.cos(a) * 2.38, a); // coping
  }
  const water = cyl(g, 2.25, 2.25, 0.06, burnt ? 0x5a7a8a : 0x4fb6e0, 0, 0.45, 0, 8);
  water.rotation.y = Math.PI / 8;
  if (burnt) {
    cyl(g, 0.45, 0.6, 0.9, STONED, 0, 0, 0, 8);
    for (const [x, z, r] of [[1.1, 0.6, 0.5], [-0.9, -1.0, 1.9], [0.3, -1.4, 2.8]]) B(g, 0.9, 0.3, 0.6, STONE, x, 0.05, z, r);
    const bowl = cyl(g, 1.2, 0.5, 0.4, STONE, -1.3, 0.1, 0.9, 8);
    bowl.rotation.z = 1.1;
    return;
  }
  cyl(g, 0.45, 0.6, 1.6, STONED, 0, 0, 0, 8);
  cyl(g, 1.4, 0.55, 0.4, STONE, 0, 1.6, 0, 10);
  cyl(g, 1.25, 1.25, 0.05, 0x7fd0f0, 0, 1.96, 0, 10);
  cyl(g, 0.25, 0.35, 0.9, STONED, 0, 2.0, 0, 8);
  cyl(g, 0.8, 0.3, 0.3, STONE, 0, 2.9, 0, 10);
  ico(g, 0.25, 0xe2d8c0, 0, 3.4, 0);
  // Water falling from the bowls (pale, solid low-poly sheets).
  for (let i = 0; i < 8; i++) B(g, 0.5, 0.95, 0.05, 0xbfeaff, Math.sin((i * Math.PI) / 4) * 1.32, 0.7, Math.cos((i * Math.PI) / 4) * 1.32, (i * Math.PI) / 4);
  cyl(g, 0.1, 0.18, 0.7, 0xdff6ff, 0, 3.2, 0, 6);
}
const BUILD = { tank, pump, hazmat, drums, magazine, powder, keg, mast, cabin, cart, oreCart, barrels, still, boat, hull, fountain };
const WRECKS = new Set(["cabin", "oreCart", "boat", "hull", "fountain"]);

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
    if (layout.port) this.batchIntact(scene); // (PORT CITY only)
    this.pending = [];
    this.seen = 0;
  }
  // (Mobile: every intact piece drawn in one batched call; a piece leaves
  // the batch for its own mesh the moment it is hit, and goes back on
  // reset. Same material for all: parts.js bakedMaterial.)
  batchIntact(scene) {
    const items = [];
    let verts = 0, idx = 0, attrs = null;
    for (const h of this.list) {
      const body = h.live.children[0];
      if (!body?.isMesh || (items.length && body.material !== items[0].body.material)) continue;
      const g = body.geometry, keys = Object.keys(g.attributes).sort().join(",") + (g.index ? "+i" : "");
      if (attrs === null) attrs = keys;
      if (keys !== attrs) continue;
      items.push({ h, body, g });
      verts += g.attributes.position.count;
      idx += g.index ? g.index.count : 0;
    }
    if (items.length < 2) return;
    const batch = new THREE.BatchedMesh(items.length, verts, idx || undefined, items[0].body.material);
    batch.castShadow = batch.receiveShadow = true;
    batch.name = "hazards-batch";
    for (const it of items) {
      const gid = batch.addGeometry(it.g);
      it.h.slot = batch.addInstance(gid);
      it.h.live.updateMatrixWorld(true);
      batch.setMatrixAt(it.h.slot, it.body.matrixWorld);
      it.h.body = it.body;
      it.body.visible = false;
    }
    scene.add(batch);
    this.batch = batch;
  }
  // A piece hit: off the batch, its own mesh shown (it may move or hide).
  unbatch(h) {
    if (h.slot == null || !h.body || h.body.visible) return;
    this.batch.setVisibleAt(h.slot, false);
    h.body.visible = true;
  }
  reset() {
    for (const h of this.list) {
      if (h.slot != null && h.body) {
        this.batch.setVisibleAt(h.slot, true);
        h.body.visible = false;
      }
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
    this.unbatch(h);
    const s = h.spec;
    this.stats.smashed = (this.stats.smashed || 0) + 1;
    awardCoins(sim, `hazard:${s.ship}:${s.id}`, "prop", s.x, s.z, depth, (s.y || 0) + 2.6);
    for (let i = 0; i < (s.type === "cabin" || s.type === "hull" ? 8 : 4); i++) this.rt.throwChunk(i % 2, s.x, s.z, 4 + Math.random() * 6, heading + (Math.random() - 0.5) * 1.6, s.y + 1.2);
    if (WRECKS.has(s.type)) {
      h.state = "gone";
      // (The fountain spills its water.)
      if (s.type === "fountain") {
        sim.events.push({ id: ++sim.eventId, type: "splash", x: s.x, z: s.z, size: 1.4, time: sim.elapsed });
        if (sim.events.length > 64) sim.events.shift();
      }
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
    this.unbatch(h);
    h.state = "gone";
    this.stats.exploded++;
    if (depth) this.stats.chained++;
    const s = h.spec, now = sim.elapsed;
    // (Coins and CITY CHAOS score as the fuel station and the gas depot.)
    awardCoins(sim, `hazard:${s.ship}:${s.id}`, { tank: "depot", hazmat: "depot", still: "depot", pump: "gas", drums: "prop", barrels: "prop" }[h.spec.type], s.x, s.z, depth, (s.y || 0) + 3.2);
    const ev = { id: ++sim.eventId, type: "explosion", cause: h.spec.type === "drums" || h.spec.type === "hazmat" ? "hazard" : "gas", strength: h.def.strength, major: h.spec.type === "tank" || h.spec.type === "still", x: s.x, y: s.y, z: s.z, angle: 0, time: now, delay: 0, chainDepth: depth, playerX: sim.player.x, playerZ: sim.player.z, hazard: h };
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
