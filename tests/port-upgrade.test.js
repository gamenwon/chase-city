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
import { CARGO as CARGO_RULES } from "../src/game/cargo.js";
import { ACCESS } from "../src/world/port-access.js";
import { angleDelta } from "../src/game/config.js";
import { random } from "../scripts/autoplay.js";
import { DeckHazards } from "../src/preview/locations/hazards.js";

const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];
const hazards = (L) => L.features.filter((f) => f.kind === "hazards").flatMap((f) => f.hazards);

test("port upgrade: distillery, shipyard and fountain plaza on every seed, on blocks that change with the seed; the lighthouse corner changes too", () => {
  const where = new Set(), lights = new Set();
  for (const seed of SEEDS) {
    const L = generatePort(seed);
    // (Environment pass: a merged double block may hold a harbour park -
    // one per merged park block, on top of the usual set.)
    const parks = L.modules.filter((m) => m.kind === "harbourPark").length;
    assert.equal(parks, L.merges.filter((m) => m.type === "park").length, `seed ${seed}: a harbour park per merged park block`);
    const kinds = L.modules.map((m) => m.kind).filter((k) => k !== "harbourPark").sort();
    // (V2.0 expansion: plus the cargo yard on an outer block.)
    assert.deepEqual(kinds, [...MODULE_TYPES, "cargoYard"].sort(), `seed ${seed}`);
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

// CARGO RUN driven for real in each of the five cars (the new rules,
// cargo.js): the nearest package picked up by contact, driven along the road
// graph to its own ship and delivered there; then a second one.
const make = (seed, vehicle) => new Simulation(mapGenerator(seed, "port"), { mission: "cargoRun", vehicle, city: false, cityProfile: "mobile", cityGenerator: mapGenerator, random: random(seed), seed, barricades: false, reinforcements: false });
const aim = (p, t) => {
  const d = angleDelta(Math.atan2(-(t.x - p.x), -(t.z - p.z)), p.angle);
  return { left: d > 0.03, right: d < -0.03 };
};
for (const vehicle of ["starter", "super", "mini", "monster", "armored"]) {
  test(`port upgrade: CARGO RUN driven in the ${vehicle}: packages picked up in the town and delivered on their own ships or lighthouses`, () => {
    const s = make(2, vehicle);
    s.start();
    const quiet = () => {
      s.arrest = 0;
      s.police = [];
      s.destroyer = null;
      s.destroyerDueAt = Infinity;
    };
    let route = [], replan = 0, key = null, f = 0, away = false;
    const ships = new Set();
    for (; f < 60 * 160 && s.cargo.delivered < 2; f++) {
      quiet();
      const p = s.player, c = s.cargo;
      const g = c.carried.length ? c.zones[c.carried[0].ship] : s.pickups.filter((q) => q.cargo && !q.taken && q.state !== "delivered").sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0];
      const k = `${g.x.toFixed(0)},${g.z.toFixed(0)}`;
      if (k !== key || s.elapsed > replan) {
        route = [...s.navigation.findPath({ x: p.x, z: p.z }, g), { x: g.x, z: g.z }];
        key = k;
        replan = s.elapsed + 1.5;
      }
      for (let j = route.length - 1; j > 0; j--)
        if (Math.hypot(route[j].x - p.x, route[j].z - p.z) < 40 && s.navigation.clear({ x: p.x, z: p.z }, route[j], 1.6)) {
          route.splice(0, j);
          break;
        }
      while (route.length > 1 && Math.hypot(route[0].x - p.x, route[0].z - p.z) < 5) route.shift();
      const t = route[0];
      const dist = Math.hypot(t.x - p.x, t.z - p.z), off = Math.abs(angleDelta(Math.atan2(-(t.x - p.x), -(t.z - p.z)), p.angle));
      if (!away && dist < 13 && off > 1.1) away = true;
      if (away && dist > 24) away = false;
      const before = c.delivered;
      const carried = c.carried[0];
      s.update(1 / 60, away ? {} : aim(p, t));
      if (c.delivered > before) {
        ships.add(carried.ship);
        // (Delivered in its own place: up on its ship's deck, or round its
        // lighthouse at ground level, inside that zone.)
        const z = c.zones[carried.ship];
        if (c.dests[carried.ship].kind === "ship") assert.ok((s.player.y || 0) > PORT.deckH - 1.5, `${vehicle}: delivered on deck`);
        else assert.ok(Math.abs(s.player.y || 0) < 1, `${vehicle}: delivered at the lighthouse, on the ground`);
        // (The zone is its whole frame now, not only a circle at its middle:
        // the car's body over the frame, or within the old centre radius.)
        const reach = s.vehicle.stats.radius + CARGO_RULES.dropMargin + 0.05;
        const overFrame = Math.abs(s.player.x - z.x) <= ACCESS.zone.W / 2 + reach && Math.abs(s.player.z - (z.z + (z.frameShift ?? 0))) <= ACCESS.zone.D / 2 + reach;
        assert.ok(overFrame || Math.hypot(z.x - s.player.x, z.z - s.player.z) < CARGO_RULES.dropRadius + 0.5, `${vehicle}: in its own zone`);
      }
    }
    assert.ok(s.cargo.delivered >= 2, `${vehicle}: delivered ${s.cargo.delivered}, carried ${s.cargo.carried.length}, at ${s.player.x.toFixed(0)},${s.player.z.toFixed(0)} y ${(s.player.y || 0).toFixed(1)}`);
    console.log(`# ${vehicle}: two packages delivered (ships ${[...ships].join(",")}) at ${(f / 60).toFixed(1)} s (of ${CARGO.time}), drops ${s.cargo.drops}`);
  });
}
