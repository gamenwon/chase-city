// PORT CITY's look (environment pass): a European coastal town's palette,
// drawn per run by the seed, in controlled combinations - each facade
// colour has the roofs, trims and shutters that go with it, so a street
// reads as one town and never as random paint. Also the roof form (gable,
// hip, flat with a parapet), dormers, chimneys and a little more spread in
// storeys. Pure data on the buildings (the renderer draws it: kit.js
// historicGroup), so the tests check it without a GPU.
//
import { BRANDS, SEA_BRANDS } from "./brands.js";

// Roofs: terracotta is one choice among eight (brick red, muted blue,
// blue-grey, green, charcoal, ochre, cream), never the whole town.

export const ROOF_COLORS = Object.freeze({
  terracotta: 0xb8502f,
  brick: 0x9e3a2c,
  blue: 0x4f6f96,
  bluegray: 0x6a7682,
  green: 0x3f6f52,
  charcoal: 0x3c3f45,
  ochre: 0xc8963a,
  cream: 0xe2d6b8,
});
export const WALL_COLORS = Object.freeze({
  ivory: 0xf2e8d2,
  yellow: 0xf0d98a,
  blue: 0xb7d2e8,
  pink: 0xe9b7b2,
  mint: 0xbfe2cb,
  peach: 0xf4c39c,
  white: 0xf8f6f0,
  stone: 0xd2c19e,
});
// Facade -> the roofs, trims and shutters that suit it.
export const SCHEMES = Object.freeze([
  { wall: "ivory", roofs: ["blue", "terracotta", "green", "charcoal"], trim: 0xffffff, shutters: [0x2f4f7a, 0x2f6b4f] },
  { wall: "yellow", roofs: ["bluegray", "terracotta", "charcoal", "green"], trim: 0xfff7e0, shutters: [0x2f4f7a, 0x2f6b4f, 0x5a6b3a] },
  { wall: "blue", roofs: ["charcoal", "cream", "brick", "bluegray"], trim: 0xffffff, shutters: [0x2f4f7a, 0xf2e8d2] },
  { wall: "pink", roofs: ["bluegray", "green", "charcoal", "cream"], trim: 0xfff4ec, shutters: [0x2f6b4f, 0x2f4f7a] },
  { wall: "mint", roofs: ["brick", "charcoal", "ochre", "terracotta"], trim: 0xffffff, shutters: [0x8a2f2a, 0x2f4f7a] },
  { wall: "peach", roofs: ["blue", "charcoal", "green", "bluegray"], trim: 0xfff4e6, shutters: [0x2f4f7a, 0x2f6b4f] },
  { wall: "white", roofs: ["blue", "terracotta", "charcoal", "green", "ochre"], trim: 0xe8e2d4, shutters: [0x2457c5, 0x2f6b4f, 0x8a2f2a] },
  { wall: "stone", roofs: ["charcoal", "brick", "bluegray", "green"], trim: 0xf2ead8, shutters: [0x5a3a22, 0x2f6b4f] },
]);
export const ROOF_SHAPES = Object.freeze(["gable", "hip", "flat"]);
// Warehouses and sheds: working roofs.
const SHED_ROOFS = ["charcoal", "bluegray", "green", "brick", "ochre", "terracotta"];
const FACADES = ["plaster", "plaster", "plaster", "timber", "stone", "brick"];

// Style every historic building of the town (in place). R: the run's rng.
export function styleTown(buildings, R) {
  const pick = (a) => a[Math.floor(R() * a.length)];
  let lastWall = null;
  const roofCount = Object.fromEntries(Object.keys(ROOF_COLORS).map((k) => [k, 0]));
  // (Terracotta and brick together at most a third of the roofs.)
  const warm = () => roofCount.terracotta + roofCount.brick;
  let styled = 0;
  for (const b of buildings) {
    if (b.style !== "historic" || b.special) continue;
    styled++;
    if (b.warehouse) {
      let roof = pick(SHED_ROOFS);
      if ((roof === "terracotta" || roof === "brick") && warm() > styled / 3) roof = pick(["charcoal", "bluegray", "green"]);
      roofCount[roof]++;
      b.look = { roof, roofColor: ROOF_COLORS[roof], shape: "gable" };
      continue;
    }
    // A facade unlike the house next door.
    let scheme = pick(SCHEMES);
    for (let t = 0; t < 4 && scheme.wall === lastWall; t++) scheme = pick(SCHEMES);
    lastWall = scheme.wall;
    let roof = pick(scheme.roofs);
    if ((roof === "terracotta" || roof === "brick") && warm() > styled / 3) roof = pick(scheme.roofs.filter((r) => r !== "terracotta" && r !== "brick"));
    roofCount[roof]++;
    const facade = b.distillery ? "stone" : b.cafe ? "plaster" : scheme.wall === "stone" ? pick(["stone", "brick"]) : pick(FACADES);
    // Roof form: the landmark shops and the low corner shops flat (a
    // parapet, a terrace); otherwise gable or hip.
    const small = Math.min(b.w, b.d) < 5.5;
    const shape = b.landmark || b.flatRoof ? "flat" : small ? "gable" : R() < 0.16 ? "flat" : R() < 0.38 ? "hip" : "gable";
    b.look = {
      wall: scheme.wall,
      wallColor: WALL_COLORS[scheme.wall],
      roof,
      roofColor: ROOF_COLORS[roof],
      trim: scheme.trim,
      shutter: pick(scheme.shutters),
      facade,
      shape,
      dormers: shape === "gable" && b.h >= 8 && Math.max(b.w, b.d) >= 7 && R() < 0.5,
      chimneys: R() < 0.3 ? 2 : 1,
      awning: Math.floor(R() * 8),
    };
  }
  return roofCount;
}

// A little more spread in storeys than the terraces were built with: a
// few low shops of one or two storeys, a few tall five-storey houses
// (only where nothing rides on the height: no hill base, not a shop row
// on the pier).
export function varyStoreys(buildings, R) {
  for (const b of buildings) {
    if (b.style !== "historic" || b.warehouse || b.destructible || b.pier || b.distillery || b.cafe || b.workshop || b.barrelStore || b.market || b.special) continue;
    const r = R();
    if (r < 0.12) b.h = Math.round((4.4 + R() * 1.6) * 2) / 2; // one storey and a half
    else if (r > 0.9 && Math.min(b.w, b.d) >= 6) b.h = Math.round((13 + R() * 2) * 2) / 2; // five storeys
  }
}

// The harbour's landmark shops (the downtown's donut and hot dog): a
// fishmonger's giant fish, a crab shack's crab, the lobster house, the
// octopus grill, the shell shop, the tavern's barrel, the chandler's
// anchor - on low flat-roofed shops facing a street (so the chase camera
// reads them), spread out, a different kind each before any repeats, in
// colourways. They ride the downtown's sculpture system: knocked off by a
// blast, thrown down when the building collapses, scored the same.
export function placeLandmarks(buildings, R, { min = 4, max = 7, gap = 24, avoid = [] } = {}) {
  const ok = (b) =>
    b.style === "historic" && !b.warehouse && !b.destructible && !b.pier && !b.cafe && !b.distillery && !b.market && !b.special &&
    b.street?.some(Boolean) && b.h <= 12.5 && Math.min(b.w, b.d) >= 5 && Math.max(b.w, b.d) <= 16 &&
    avoid.every((a) => Math.hypot(a.x - b.x, a.z - b.z) > (a.r ?? 14));
  const pool = buildings.filter(ok);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(R() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  // (A town squeezed by merged blocks and a big market: the back houses,
  // the longer terraces and the lighthouse pier's shops may carry one too,
  // after the street fronts.)
  if (pool.length < min * 2)
    pool.push(...buildings.filter((b) => !pool.includes(b) && b.style === "historic" && !b.warehouse && !b.destructible && !b.cafe && !b.distillery && !b.market && !b.special && !b.baseY && b.h <= 12.5 && Math.min(b.w, b.d) >= 5 && Math.max(b.w, b.d) <= 22 && avoid.every((a) => Math.hypot(a.x - b.x, a.z - b.z) > (a.r ?? 14))));
  const want = Math.min(pool.length, min + Math.floor(R() * (max - min + 1)));
  const kinds = [...SEA_BRANDS];
  for (let i = kinds.length - 1; i > 0; i--) {
    const j = Math.floor(R() * (i + 1));
    [kinds[i], kinds[j]] = [kinds[j], kinds[i]];
  }
  const placed = [];
  // (Spread first; then closer where the town is tight - a merged block
  // or a big park can leave few terraces - but never on the next roof.)
  const spacing = [gap, gap * 0.7, gap * 0.35];
  for (const pass of [0, 1, 2])
    for (const b of pool) {
      if (placed.length >= want) break;
      if (b.landmark || placed.some((o) => Math.hypot(o.x - b.x, o.z - b.z) < spacing[pass])) continue;
      const brand = kinds[placed.length % kinds.length];
      const v = BRANDS[brand].sea;
      b.brand = brand;
      b.sculpture = v[Math.floor(R() * v.length)];
      b.landmark = true;
      // (Low enough to see the sculpture over the street: one to three
      // storeys and a terrace.)
      if (b.h > 10.5 && !b.baseY) b.h = Math.round((7.5 + R() * 3) * 2) / 2;
      placed.push(b);
    }
  return placed.map((b) => ({ x: b.x, z: b.z, brand: b.brand, sculpture: b.sculpture }));
}

// The harbour's special buildings (environment pass): a restaurant built
// as a ship run aground on the street - hull, bow, stern castle, a mast -
// made from two neighbouring terrace houses (one footprint, solid, no
// route changes: the two were already one solid frontage), and a tavern
// in a giant barrel on its side (one house). Both are ordinary solid
// buildings to the game: hit twice hard enough, they collapse into
// rubble that stays (collapse-buildings.js).
export function placeSpecials(buildings, R, { avoid = [] } = {}) {
  const house = (b) =>
    b.style === "historic" && !b.warehouse && !b.destructible && !b.back && !b.baseY && !b.pier && !b.cafe && !b.distillery && !b.market && !b.special && !b.landmark && b.street?.some(Boolean) &&
    avoid.every((a) => Math.hypot(a.x - b.x, a.z - b.z) > (a.r ?? 14));
  const pairs = [];
  const hs = buildings.filter(house);
  for (const a of hs)
    for (const b of hs) {
      if (a === b) continue;
      // Along x: same row, touching.
      if (Math.abs(a.z - b.z) < 0.05 && Math.abs(a.d - b.d) < 0.05 && Math.abs(a.x + a.w / 2 - (b.x - b.w / 2)) < 0.3) {
        const L = a.w + b.w;
        if (L >= 13 && L <= 24 && a.d >= 8 && a.d <= 14) pairs.push({ a, b, x0: a.x - a.w / 2, x1: b.x + b.w / 2, z0: a.z - a.d / 2, z1: a.z + a.d / 2 });
      }
      if (Math.abs(a.x - b.x) < 0.05 && Math.abs(a.w - b.w) < 0.05 && Math.abs(a.z + a.d / 2 - (b.z - b.d / 2)) < 0.3) {
        const L = a.d + b.d;
        if (L >= 13 && L <= 24 && a.w >= 8 && a.w <= 14) pairs.push({ a, b, x0: a.x - a.w / 2, x1: a.x + a.w / 2, z0: a.z - a.d / 2, z1: b.z + b.d / 2 });
      }
    }
  const out = {};
  if (pairs.length) {
    const p = pairs[Math.floor(R() * pairs.length)];
    const st = p.a.street.map((v, k) => v || p.b.street[k]);
    const i = buildings.indexOf(p.b);
    buildings.splice(i, 1);
    Object.assign(p.a, { x: (p.x0 + p.x1) / 2, z: (p.z0 + p.z1) / 2, w: p.x1 - p.x0, d: p.z1 - p.z0, h: 7.5, street: st, special: "ship", district: "commercial", hull: Math.floor(R() * 3) });
    delete p.a.brand;
    delete p.a.sculpture;
    out.ship = { x: p.a.x, z: p.a.z, w: p.a.w, d: p.a.d };
  }
  // The barrel tavern: one house, roughly square, away from the ship.
  const one = buildings.filter((b) => house(b) && Math.min(b.w, b.d) >= 6.5 && Math.max(b.w, b.d) >= 8.5 && b.w <= 12 && b.d <= 12 && (!out.ship || Math.hypot(b.x - out.ship.x, b.z - out.ship.z) > 30));
  if (one.length && R() < 0.85) {
    const b = one[Math.floor(R() * one.length)];
    // (Lying along its longer side: longer than it is tall.)
    const len = Math.max(b.w, b.d) - 0.8, dep = Math.min(b.w, b.d);
    Object.assign(b, { special: "barrel", district: "commercial", h: Math.round((2 * Math.min(dep / 2 - 0.4, len * 0.34) + 0.6) * 2) / 2 });
    delete b.brand;
    delete b.sculpture;
    out.barrel = { x: b.x, z: b.z, w: b.w, d: b.d };
  }
  return out;
}
