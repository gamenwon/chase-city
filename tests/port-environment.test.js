// PORT CITY environment pass: varied roofs and facades, maritime rooftop
// landmarks, the ship restaurant and barrel tavern, one or two
// lighthouses, merged blocks (parks, markets, shipyards, plazas) and the
// extra viaduct - and through all of it the map still plays: every class
// reaches every objective, the mini passages hold, CARGO RUN keeps six.
import test from "node:test";
import assert from "node:assert/strict";
import { generatePort } from "../src/world/port.js";
import { playableProblems } from "../src/world/reach.js";
import { passageReport } from "../src/world/passages.js";
import { ROOF_COLORS, ROOF_SHAPES } from "../src/world/port-style.js";
import { BRANDS, SEA_BRANDS } from "../src/world/brands.js";
import { SCULPTURES } from "../src/preview/locations/sculptures.js";
import { cargoSpots, CARGO } from "../src/game/cargo.js";
import { mulberry32 } from "../src/world/citygen.js";

const SEEDS = Array.from({ length: 16 }, (_, i) => i + 1);
const PORTS = new Map(SEEDS.map((s) => [s, generatePort(s)]));
const town = (L) => L.buildings.filter((b) => b.style === "historic" && !b.special);

test("roofs and facades: every colour family in use, terracotta + brick at most a third, gable/hip/flat forms, neighbours unlike", () => {
  const roofs = new Set(), shapes = new Set(), walls = new Set();
  for (const [s, L] of PORTS) {
    const houses = town(L);
    assert.ok(houses.length >= 25, `seed ${s}: ${houses.length} houses`);
    for (const b of houses) {
      assert.ok(b.look && ROOF_COLORS[b.look.roof] === b.look.roofColor, `seed ${s}: styled`);
      roofs.add(b.look.roof);
      if (b.look.shape) shapes.add(b.look.shape);
      if (b.look.wall) walls.add(b.look.wall);
    }
    const n = Object.values(L.roofCount).reduce((a, c) => a + c, 0);
    assert.equal(n, houses.length);
    assert.ok(L.roofCount.terracotta + L.roofCount.brick <= Math.ceil(n / 3) + 1, `seed ${s}: warm roofs ${L.roofCount.terracotta}+${L.roofCount.brick} of ${n}`);
    assert.ok(Object.values(L.roofCount).filter(Boolean).length >= 5, `seed ${s}: roof colours ${JSON.stringify(L.roofCount)}`);
  }
  assert.equal(roofs.size, Object.keys(ROOF_COLORS).length, `roofs ${[...roofs]}`);
  assert.deepEqual([...shapes].sort(), [...ROOF_SHAPES].sort());
  assert.ok(walls.size >= 5, `walls ${[...walls]}`);
  // Same seed, same town.
  assert.deepEqual(generatePort(4).buildings.map((b) => b.look), PORTS.get(4).buildings.map((b) => b.look));
});

test("rooftop landmarks: 4-7 sea creatures, barrels and anchors a map, apart, on real buildings, every kind seen, sizes and colours vary", () => {
  const kinds = new Set(), sizes = new Set();
  for (const [s, L] of PORTS) {
    assert.ok(L.landmarks.length >= 4 && L.landmarks.length <= 7, `seed ${s}: ${L.landmarks.length} landmarks`);
    const on = L.buildings.filter((b) => b.landmark);
    assert.equal(on.length, L.landmarks.length);
    for (const b of on) {
      assert.ok(SEA_BRANDS.includes(b.brand), `seed ${s}: sea brand ${b.brand}`);
      assert.ok(BRANDS[b.brand].sea.includes(b.sculpture), `seed ${s}: ${b.sculpture} fits ${b.brand}`);
      assert.ok(SCULPTURES[b.sculpture], `seed ${s}: sculpture ${b.sculpture} exists`);
      assert.ok(b.h <= 10.5 || b.baseY, "low enough to read from the street");
      kinds.add(b.sculpture);
      sizes.add(SCULPTURES[b.sculpture].s || 1);
    }
    for (let i = 0; i < on.length; i++) for (let j = i + 1; j < on.length; j++) assert.ok(Math.hypot(on[i].x - on[j].x, on[i].z - on[j].z) >= 24 * 0.35, `seed ${s}: landmarks spread`);
  }
  for (const k of ["fish", "crab", "lobster", "octopus", "shell", "barrel", "anchor"]) assert.ok([...kinds].some((v) => v.toLowerCase().startsWith(k)), `a ${k} somewhere (${[...kinds]})`);
  assert.ok(kinds.size >= 10, `variants ${[...kinds]}`);
  assert.ok(sizes.size >= 3, "sizes vary");
});

test("special buildings: a ship restaurant on land on most maps, a barrel tavern apart from it; both solid, historic, collapsible", () => {
  let ships = 0, barrels = 0;
  for (const [s, L] of PORTS) {
    const ship = L.buildings.filter((b) => b.special === "ship"), barrel = L.buildings.filter((b) => b.special === "barrel");
    assert.ok(ship.length <= 1 && barrel.length <= 1);
    for (const b of [...ship, ...barrel]) {
      assert.equal(b.style, "historic");
      assert.ok(!b.destructible, `seed ${s}: a solid building (collapses, not driven through)`);
      assert.ok(b.w > 4 && b.d > 4 && b.h > 4);
      assert.ok(!b.brand && !b.landmark);
    }
    if (ship.length) {
      ships++;
      const b = ship[0], len = Math.max(b.w, b.d);
      assert.ok(len >= 13 && len <= 24 && Math.min(b.w, b.d) >= 8, `seed ${s}: ship ${b.w}x${b.d}`);
      assert.ok(L.specials.ship && Math.hypot(L.specials.ship.x - b.x, L.specials.ship.z - b.z) < 1);
    }
    if (barrel.length) {
      barrels++;
      if (ship.length) assert.ok(Math.hypot(barrel[0].x - ship[0].x, barrel[0].z - ship[0].z) >= 30, `seed ${s}: apart`);
    }
    assert.deepEqual(playableProblems(L), [], `seed ${s}`);
  }
  assert.ok(ships >= SEEDS.length * 0.75, `${ships} ship restaurants`);
  assert.ok(barrels >= SEEDS.length * 0.5, `${barrels} barrel taverns`);
});

test("lighthouses: one or two, each on its own pier and reachable; the cargo places plenty, none on a lighthouse platform", () => {
  const counts = new Set();
  for (const [s, L] of PORTS) {
    const n = L.lighthouses.length;
    assert.ok(n === 1 || n === 2, `seed ${s}: ${n}`);
    assert.equal(1 + L.piers.length, n, "the first pier and any second one");
    counts.add(n);
    if (n === 2) {
      const [a, b] = [L.pier, L.piers[0]];
      assert.ok(Math.hypot(a.x - b.x, (a.z0 + a.z1) / 2 - (b.z0 + b.z1) / 2) > 60, `seed ${s}: piers apart`);
    }
    // (9th round: two packages drawn from these places by route length;
    // RC1 had six spots with one on the first lighthouse's platform.)
    const spots = cargoSpots(L);
    assert.ok(spots.length >= 6 * CARGO.count, `seed ${s}: ${spots.length} cargo places`);
    assert.equal(spots.filter((q) => q.kind === "lighthouse").length, 0, `seed ${s}: none on a lighthouse platform`);
    assert.deepEqual(playableProblems(L), [], `seed ${s}`);
  }
  assert.deepEqual([...counts].sort(), [1, 2]);
});

test("block structure: merged blocks (park / market / shipyard / plaza / houses) on most maps, mini passages kept, every class reaches every objective", () => {
  let withMerge = 0;
  const types = new Set();
  for (const [s, L] of PORTS) {
    if (L.merges.length) withMerge++;
    assert.ok(L.merges.length <= 2);
    for (const m of L.merges) {
      types.add(m.type);
      assert.ok(["park", "market", "shipyard", "plaza", "houses"].includes(m.type) && m.w > 15 && m.d > 15, `seed ${s}: merged ${m.type} ${m.w}x${m.d}`);
    }
    const rep = passageReport(L);
    assert.ok(rep.length >= 8, `seed ${s}: ${rep.length} passages`);
    for (const r of rep) assert.ok(r.mini && r.shut && r.both, `seed ${s} passage ${r.id} ${r.kind}`);
    assert.deepEqual(playableProblems(L), [], `seed ${s}`);
  }
  assert.ok(withMerge >= SEEDS.length / 2, `${withMerge} maps with merged blocks`);
  assert.ok(types.has("park") && types.size >= 3, `merged types ${[...types]}`);
});
