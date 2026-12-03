// PORT CITY environment upgrade: the harbour town's own facilities (rum
// distillery, shipyard, fountain plaza, waterfront zones, boat yards),
// placed by the seed; no fuel station, fuel depot or downtown park; the
// two ships rigged differently; barrel stacks and stills explode in a
// chain; the boats break; the cargo run still works in every car.
import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { Simulation } from "../src/game/simulation.js";
import { mapGenerator } from "../src/world/maps.js";
import { generatePort, PORT } from "../src/world/port.js";
import { MODULE_TYPES } from "../src/world/port-districts.js";
import { CARGO } from "../src/game/missions.js";
import { angleDelta } from "../src/game/config.js";
import { random } from "../scripts/autoplay.js";
import { DeckHazards } from "../src/preview/locations/hazards.js";

const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];
const hazards = (L) => L.features.filter((f) => f.kind === "hazards").flatMap((f) => f.hazards);

test("port upgrade: distillery, shipyard and fountain plaza on every seed, on blocks that change with the seed; the lighthouse corner changes too", () => {
  const where = new Set(), lights = new Set();
  for (const seed of SEEDS) {
    const L = generatePort(seed);
    const kinds = L.modules.map((m) => m.kind).sort();
    assert.deepEqual(kinds, [...MODULE_TYPES].sort(), `seed ${seed}`);
    where.add(L.modules.map((m) => `${m.kind}@${Math.round(m.x)},${Math.round(m.z)}`).sort().join("|"));
    lights.add(`${Math.sign(L.lighthouse.x)},${Math.sign(L.lighthouse.z)}`);
    // Each module's buildings are real buildings (the shared destructible
    // kit) and the distillery hall is one of them.
    assert.ok(L.buildings.some((b) => b.distillery), "distillery hall");
    assert.ok(L.buildings.some((b) => b.barrelStore), "barrel warehouse");
    assert.ok(L.buildings.some((b) => b.workshop), "shipyard workshop");
    assert.ok(L.buildings.some((b) => b.cafe), "plaza café");
  }
  assert.ok(where.size >= 6, `module placements differ (${where.size} of ${SEEDS.length})`);
  assert.ok(lights.size >= 2, `lighthouse corners ${[...lights]}`);
});

test("port upgrade: no fuel station, fuel tanks, gas depot or downtown park anywhere in the port", () => {
  for (const seed of SEEDS) {
    const L = generatePort(seed);
    const kinds = new Set(L.features.map((f) => f.kind));
    for (const k of ["gasStation", "gasDepot", "park", "fountainPark"]) assert.ok(!kinds.has(k), `seed ${seed}: ${k}`);
    for (const k of ["gas", "park", "gasDepot"]) assert.ok(!L.locations?.[k] || L.locations[k].off, `seed ${seed}: location ${k}`);
    const types = new Set(hazards(L).map((h) => h.type));
    for (const t of ["tank", "pump"]) assert.ok(!types.has(t), `seed ${seed}: ${t}`);
    // Its own: stills, barrel stacks, the fountain, boats, the hull.
    for (const t of ["still", "barrels", "fountain", "boat", "hull"]) assert.ok(types.has(t), `seed ${seed}: ${t}`);
  }
});

test("port upgrade: waterfront zones with driving gaps; a fish market and a boat yard (4-8 boats, kegs) on each quay; types vary with the seed", () => {
  const orders = new Set();
  for (const seed of SEEDS) {
    const L = generatePort(seed);
    for (const sd of [-1, 1]) {
      const mine = L.zones.filter((z) => z.sd === sd).sort((a, b) => a.a0 - b.a0);
      assert.ok(mine.some((z) => z.type === "fish"), `seed ${seed} quay ${sd}: fish`);
      assert.ok(mine.some((z) => z.type === "boats"), `seed ${seed} quay ${sd}: boats`);
      for (let k = 1; k < mine.length; k++) assert.ok(mine[k].a0 - mine[k - 1].a1 >= 4.9, "a gap to drive through");
      orders.add(mine.map((z) => z.type).join(","));
      for (const z of mine.filter((q) => q.type === "boats")) {
        const inZone = hazards(L).filter((h) => h.ship === "W" && Math.sign(h.z) === sd && h.x >= z.a0 - 0.5 && h.x <= z.a1 + 0.5);
        const boats = inZone.filter((h) => h.type === "boat").length;
        assert.ok(boats >= 4 && boats <= 8, `seed ${seed}: ${boats} boats`);
        assert.ok(inZone.some((h) => h.type === "keg"), "explosive kegs in the yard");
      }
    }
    assert.ok(L.zones.filter((z) => z.type === "cafe").length <= 1, "not all cafés");
  }
  assert.ok(orders.size >= 4, `zone orders differ (${orders.size})`);
});

test("port upgrade: the two ships are rigged differently (merchant / privateer) with their own deck layouts", () => {
  for (const seed of SEEDS) {
    const L = generatePort(seed);
    const [A, B] = L.ships;
    assert.notEqual(A.rig, B.rig, `seed ${seed}`);
    assert.ok(A.hatches.length >= 2 && B.hatches.length >= 2);
    const flyers = (s) => L.features.filter((f) => f.ship === s.id || f.deck === s.id).flatMap((f) => f.flyers || []);
    const pv = A.rig === "privateer" ? A : B;
    const cannons = (s) => flyers(s).filter((q) => q.kind === "cannon").length;
    assert.ok(cannons(pv) >= 4, `seed ${seed}: privateer guns ${cannons(pv)}`);
    assert.equal(cannons(pv === A ? B : A), 0, "merchant: no guns");
  }
});

const fakeRuntime = () => ({ chunks: 0, fx: [], throwChunk() { this.chunks++; } });
const fakeSim = () => ({ elapsed: 0, eventId: 0, events: [], player: { x: 0, z: 0 }, coins: 0, run: {}, stats: {} });

test("port upgrade: the distillery's stills and barrel stacks explode and chain; boats and the fountain break (no explosion); all back on reset", () => {
  const L = generatePort(3);
  const scene = new THREE.Scene(), rt = fakeRuntime(), sim = fakeSim();
  const hz = new DeckHazards(scene, L, rt);
  const mod = hz.list.filter((h) => h.spec.ship === "M");
  const still = mod.find((h) => h.spec.type === "still");
  assert.ok(still, "a still");
  const car = { x: still.spec.x, z: still.spec.z - 1.8, y: still.spec.y || 0, vx: 0, vz: 12 };
  sim.player = car;
  hz.touch(sim, car, 1.2, 12);
  assert.equal(still.state, "gone");
  assert.ok(sim.events.some((e) => e.type === "explosion" && e.hazard === still));
  for (let t = 0; t < 5; t += 0.1) {
    sim.elapsed += 0.1;
    hz.step(sim);
  }
  // Its twin and the barrel racks nearby go up too (the chain).
  const near = mod.filter((h) => h !== still && ["still", "barrels"].includes(h.spec.type) && Math.hypot(h.spec.x - still.spec.x, h.spec.z - still.spec.z) < 9);
  assert.ok(near.length > 0 && near.some((h) => h.state === "gone"), "chain");
  assert.ok(hz.stats.chained > 0, `chained ${hz.stats.chained}`);
  // A boat on its stands: a ram staves it in, no explosion.
  const boat = hz.list.find((h) => h.spec.type === "boat" && h.spec.ship === "W");
  const before = sim.events.filter((e) => e.type === "explosion").length;
  const c2 = { x: boat.spec.x, z: boat.spec.z - 2, y: boat.spec.y || 0, vx: 0, vz: 12 };
  hz.touch(sim, c2, 1.2, 12);
  assert.equal(boat.state, "gone");
  assert.ok(boat.wreck.visible && !boat.live.visible);
  const fountain = hz.list.find((h) => h.spec.type === "fountain");
  const c3 = { x: fountain.spec.x, z: fountain.spec.z - 3.2, y: fountain.spec.y || 0, vx: 0, vz: 14 };
  hz.touch(sim, c3, 1.2, 14);
  assert.equal(fountain.state, "gone");
  assert.equal(sim.events.filter((e) => e.type === "explosion" && (e.hazard === boat || e.hazard === fountain)).length, 0);
  void before;
  hz.reset();
  assert.ok(hz.list.every((h) => h.state === "intact" && h.live.visible));
});

// CARGO RUN driven for real in each of the five cars (the same route as
// map-missions.test.js): a crate from ship 1, across the town, onto ship 2.
const make = (seed, vehicle) => new Simulation(mapGenerator(seed, "port"), { mission: "cargoRun", vehicle, city: false, cityProfile: "mobile", cityGenerator: mapGenerator, random: random(seed), seed, barricades: false, reinforcements: false });
const aim = (p, t) => {
  const d = angleDelta(Math.atan2(-(t.x - p.x), -(t.z - p.z)), p.angle);
  return { left: d > 0.03, right: d < -0.03 };
};
for (const vehicle of ["starter", "super", "mini", "monster", "armored"]) {
  test(`port upgrade: CARGO RUN driven in the ${vehicle}: a crate from ship 1 delivered on ship 2`, () => {
    const s = make(2, vehicle);
    s.start();
    s.police = [];
    s.destroyerOption = false;
    const [A, B] = s.layout.ships;
    const [a0, a1] = [...A.gangways].sort((x, y) => x - y), [b0] = [...B.gangways].sort((x, y) => x - y);
    const qN = -PORT.quayRoad, qS = PORT.quayRoad, zA = A.z + 7, zB = B.z - 7;
    const toA = [{ x: -14, z: qN }, { x: a1, z: -PORT.quay + 6 }, { x: a1, z: zA }];
    const loop = [{ x: a1 - 9, z: zA }, { x: a0, z: zA }, { x: a0, z: zA - 14 }, { x: a1, z: zA - 14 }, { x: a1, z: zA }, { x: a1, z: -PORT.quay + 6 }, { x: a1, z: qN }];
    const across = [{ x: -14, z: qS }, { x: b0, z: qS }, { x: b0, z: PORT.quay - 6 }, { x: b0, z: zB }, { x: s.cargo.drop.x, z: zB }];
    const pts = [{ x: s.player.x, z: s.player.z }, { x: s.player.x, z: qN }, ...toA, ...loop, ...across];
    let i = 1, f = 0;
    for (; f < 60 * 120 && s.cargo.delivered < 1; f++) {
      const p = s.player;
      while (i < pts.length - 1 && Math.hypot(pts[i].x - p.x, pts[i].z - p.z) < 6) i++;
      s.arrest = 0;
      s.police = [];
      s.destroyer = null;
      s.destroyerDueAt = Infinity;
      s.update(1 / 60, aim(p, pts[i]));
    }
    assert.ok(s.cargo.delivered >= 1, `${vehicle}: delivered ${s.cargo.delivered}, carried ${s.cargo.carried.length}, at ${s.player.x.toFixed(0)},${s.player.z.toFixed(0)} y ${(s.player.y || 0).toFixed(1)}`);
    console.log(`# ${vehicle}: first crate delivered at ${(f / 60).toFixed(1)} s (of ${CARGO.time})`);
  });
}
