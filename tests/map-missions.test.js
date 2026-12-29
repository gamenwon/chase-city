// Map missions (main stage): COIN RUSH on DOWNTOWN (every gold coin
// before the clock runs out) and CARGO RUN on PORT CITY (9th round: two
// packages, one to ship A and one to ship B; the second delivery is the
// clear), both with the police and the DESTROYER boss.
import test from "node:test";
import assert from "node:assert/strict";
import { Simulation } from "../src/game/simulation.js";
import { mapGenerator } from "../src/world/maps.js";
import { MISSIONS, CARGO } from "../src/game/missions.js";
import { destroyerEnabled } from "../src/game/destroyer.js";
import { angleDelta } from "../src/game/config.js";
import { random } from "../scripts/autoplay.js";
import { PORT } from "../src/world/port.js";
import { reachGrid } from "../src/world/reach.js";

const make = (mission, seed = 3, extra = {}) => {
  const s = new Simulation(mapGenerator(seed, MISSIONS[mission].mapId), { mission, city: true, cityProfile: "mobile", cityGenerator: mapGenerator, random: random(seed), seed, ...extra });
  s.start();
  return s;
};
const aim = (p, t) => {
  const d = angleDelta(Math.atan2(-(t.x - p.x), -(t.z - p.z)), p.angle);
  return { left: d > 0.03, right: d < -0.03 };
};

// (COIN RUSH: its own file, coinrush.test.js.)

// V2.0 CARGO RUN (9th round): two packages in the town, placed by real
// driving distance, one for ship A and one for ship B; any order, one at
// a time; a loaded package stays on the car until it is unloaded (no
// drops); the second delivery is the clear (no escape stage).
const put = (s, x, z, y = 0) => Object.assign(s.player, { x, z, y, vx: 0, vz: 0, speed: 0, level: 0 });
const quiet = (s) => {
  s.police = [];
  s.policeEnabled = false;
  s.destroyer = null;
  s.destroyerDueAt = Infinity;
};

test("CARGO RUN (port): two packages in the town - one for ship A, one for ship B - on ground all five vehicle classes reach by the roads, never on a lighthouse platform; 90 s", () => {
  const kinds = new Set();
  for (const seed of [1, 2, 3, 4, 5]) {
    const s = make("cargoRun", seed);
    assert.equal(s.mapId, "port");
    assert.ok(destroyerEnabled(s) && s.police.length > 0, "police and the boss truck");
    const L = s.layout;
    const pk = s.pickups.filter((q) => q.cargo);
    assert.equal(pk.length, CARGO.count);
    assert.equal(CARGO.count, 2);
    for (const P of [L.pier, ...(L.piers || [])].filter(Boolean))
      for (const q of pk) assert.ok(!(q.x > P.plat.x0 - 2 && q.x < P.plat.x1 + 2 && q.z > P.plat.z0 - 2 && q.z < P.plat.z1 + 2), `seed ${seed}: not on a lighthouse platform`);
    for (const q of pk) {
      assert.ok(Math.abs(q.z) < PORT.quay, `seed ${seed}: ${q.place} on the mainland`);
      kinds.add(q.place);
    }
    // Reached by every class (largest radius with room: no mini passage).
    for (const r of [0.69, 1.15, 1.2]) {
      const g = reachGrid(L, r);
      for (const q of pk) assert.ok(g.reaches(q.x, q.z, 0.5), `seed ${seed}: radius ${r} reaches ${q.place}`);
    }
    // The two ships, one package each.
    const keys = Object.keys(s.cargo.zones);
    assert.deepEqual(keys, [L.ships[0].id, L.ships[1].id], `seed ${seed}: ${keys}`);
    assert.deepEqual(pk.map((q) => q.ship).sort(), [...keys].sort(), `seed ${seed}: one to each ship`);
    assert.ok(keys.every((k) => s.cargo.dests[k].kind === "ship"));
  }
  assert.equal(CARGO.time, 90);
  assert.equal(MISSIONS.cargoRun.timeLimit, 90);
  assert.ok(kinds.size >= 3, `places used: ${[...kinds]}`);
});

test("CARGO RUN: pick up by contact, one at a time, any order; unloaded only in its own ship's zone; the harbour does not take it off the car; the second delivery is the clear (no gate)", () => {
  const s = make("cargoRun", 3);
  quiet(s);
  const pk = s.pickups.filter((q) => q.cargo), Z = s.cargo.zones;
  // Two in reach: only one goes in.
  put(s, pk[0].x, pk[0].z);
  s.update(1 / 60, {});
  put(s, pk[1].x, pk[1].z);
  s.update(1 / 60, {});
  assert.equal(s.cargo.carried.length, 1);
  assert.equal(pk[1].taken, false, "full: the second stays");
  const item = s.cargo.carried[0], other = Object.keys(Z).find((k) => k !== item.ship);
  assert.equal(MISSIONS.cargoRun.guide(s).name, `DELIVER TO ${s.cargo.dests[item.ship].label}`, "the arrow: its destination");
  assert.equal(s.pickups.find((q) => q.drop && q.ship === item.ship).locked, false, "its zone shows");
  assert.equal(s.pickups.find((q) => q.drop && q.ship === other).locked, true);
  // The other ship's zone: not delivered.
  put(s, Z[other].x, Z[other].z, Z[other].y);
  s.update(1 / 60, {});
  assert.equal(s.cargo.delivered, 0);
  assert.equal(s.cargo.carried.length, 1);
  // Into the water: it stays on the car (no drops).
  put(s, 0, 0);
  s.events.push({ id: ++s.eventId, type: "splash", who: "player", x: 0, z: 60, time: s.elapsed });
  s.update(1 / 60, {});
  assert.equal(s.cargo.carried[0], item);
  assert.equal(item.state, "carried");
  // Unloaded at its own ship: one of two, the run goes on.
  put(s, Z[item.ship].x, Z[item.ship].z, Z[item.ship].y);
  s.update(1 / 60, {});
  assert.equal(item.state, "delivered");
  assert.equal(s.cargo.delivered, 1);
  assert.equal(s.result, null);
  // The other one: loaded, then unloaded at its own ship - the clear.
  const q = pk.find((x) => x !== item);
  put(s, q.x, q.z, q.y);
  s.update(1 / 60, {});
  assert.equal(s.cargo.carried[0], q);
  const z = Z[q.ship];
  put(s, z.x, z.z, z.y);
  s.update(1 / 60, {});
  assert.equal(q.state, "delivered");
  assert.equal(s.cargo.delivered, 2);
  assert.equal(s.pickups.filter((x) => x.delivered && !x.locked && !x.cargo).length, 2, "a crate stands in its zone for each package delivered");
  assert.equal(s.escape.phase, "locked", "no escape stage");
  assert.equal(s.result, "success", "the second delivery clears the run");
  assert.equal(s.credits, MISSIONS.cargoRun.reward.amount);
});

test("CARGO RUN: a loaded package never drops - hard crashes, police rams, explosions, a splash in the harbour - it stays on the car until unloaded, counted once; one a wreck lands on is moved clear", () => {
  const s = make("cargoRun", 2);
  quiet(s);
  const pk = s.pickups.filter((q) => q.cargo);
  const q = pk[0];
  put(s, q.x, q.z, q.y);
  s.update(1 / 60, {});
  assert.equal(s.cargo.carried[0], q);
  const held = (why) => {
    assert.equal(s.cargo.carried.length, 1, `still loaded after ${why}`);
    assert.equal(s.cargo.carried[0], q);
    assert.equal(q.state, "carried");
    assert.equal(q.taken, true);
  };
  const knock = (strength, kind) => {
    s.impacts.push({ id: ++s.impactId, type: "collision", x: s.player.x, z: s.player.z, strength, kind, time: s.elapsed });
    s.update(1 / 60, {});
  };
  // Crashes of every kind, far past the old drop threshold, on the street
  // and on ship A's deck.
  for (const [strength, kind] of [[9, "player-wall"], [40, "player-wall"], [60, "player-police"], [55, "player-traffic"], [70, "player-destroyer"]]) {
    knock(strength, kind);
    held(`${kind} ${strength}`);
  }
  const ship = s.layout.ships[0];
  put(s, ship.x - 10, ship.z, ship.deckH);
  Object.assign(s.player, { vx: 20, vz: 0 });
  knock(80, "player-police");
  held("a police ram on the deck");
  // Explosions right on top of the car.
  put(s, q.home.x, q.home.z);
  for (let k = 0; k < 3; k++) {
    s.events.push({ id: ++s.eventId, type: "explosion", x: s.player.x + 1, z: s.player.z, strength: 3, time: s.elapsed, major: true });
    for (let f = 0; f < 10; f++) s.update(1 / 60, {});
    held(`explosion ${k + 1}`);
  }
  assert.ok(s.stats.blasts >= 3, "the blasts went off");
  // Into the harbour and back.
  const sea = s.layout.water[0];
  const wx = sea.x0 + 25, wz = (sea.z0 + sea.z1) / 2;
  put(s, wx, wz);
  for (let f = 0; f < 240 && !s.player.sunk; f++) s.update(1 / 60, {});
  for (let f = 0; f < 400 && s.player.sunk; f++) s.update(1 / 60, {});
  assert.ok((s.stats.splashBy?.player || 0) >= 1, "splashed");
  held("a splash");
  assert.equal(s.cargo.drops, 0);
  assert.equal(s.cargo.log.filter((e) => e.type === "pickup").length, 1, "loaded once");
  assert.ok(!s.events.some((e) => e.type === "cargoLost"), "no drop events");
  assert.equal(MISSIONS.cargoRun.hud(s).includes("떨어진"), false);
  // Driving over other packages while loaded does not take them (one at a time).
  put(s, pk[1].x, pk[1].z, pk[1].y);
  s.update(1 / 60, {});
  assert.equal(pk[1].taken, false);
  held("driving over another package");
  // Unloaded once: delivered is counted once; the car is empty after.
  const z = s.cargo.zones[q.ship];
  put(s, z.x, z.z, z.y);
  s.update(1 / 60, {});
  assert.equal(q.state, "delivered");
  assert.equal(s.cargo.delivered, 1);
  for (let f = 0; f < 30; f++) s.update(1 / 60, {});
  assert.equal(s.cargo.delivered, 1, "counted once");
  put(s, q.home.x, q.home.z);
  s.update(1 / 60, {});
  assert.equal(s.cargo.carried.length, 0, "a delivered package cannot be loaded again");
  // A wreck comes down on a waiting package: it is moved clear beside it.
  const w = pk[1];
  const wreck = { x: w.x, z: w.z, w: 4, d: 4.4, kind: "wreck", solid: true, level: 0, y: 0 };
  s.wrecks.push(wreck);
  s.refreshNavigation();
  s.solidGridFor = null;
  put(s, 0, 0);
  for (let f = 0; f < 40; f++) s.update(1 / 60, {});
  assert.ok(Math.abs(w.x - wreck.x) >= wreck.w / 2 + 0.5 || Math.abs(w.z - wreck.z) >= wreck.d / 2 + 0.5, "clear of the wreck");
  assert.ok(s.wrecks.includes(wreck) && wreck.solid, "the wreck stays where it is");
  assert.ok(s.cargo.relocations >= 1);
});

test("CARGO RUN: driven for real (no police) by the road graph, both delivered within the clock", () => {
  const s = make("cargoRun", 2, { vehicle: "starter", city: false, barricades: false, reinforcements: false });
  quiet(s);
  let route = [], replan = 0, key = null, f = 0, away = false;
  for (; f < 60 * CARGO.time && !s.result; f++) {
    quiet(s);
    const p = s.player, c = s.cargo;
    let g;
    if (c.carried.length) g = c.zones[c.carried[0].ship];
    else g = s.pickups.filter((q) => q.cargo && !q.taken && q.state !== "delivered").sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0];
    const k = `${g.x.toFixed(0)},${g.z.toFixed(0)}`;
    if (k !== key || s.elapsed > replan) {
      // (From the surface the car is on: up on a viaduct deck the route
      // starts there, not at the street under it.)
      const from = { x: p.x, z: p.z, level: p.level || 0 };
      route = g.out ? [...s.navigation.findPath(from, g), g.out] : [...s.navigation.findPath(from, g), { x: g.x, z: g.z }];
      key = k;
      replan = s.elapsed + 1.5;
    }
    let t = route[0];
    // (Cutting ahead only along the same surface: the line-of-sight check
    // is the street's, so not past a ramp foot on or off a viaduct.)
    const same = (j) => route.slice(0, j + 1).every((n) => (n.level || 0) === (p.level || 0) && !n.foot);
    for (let j = route.length - 1; j > 0; j--)
      if (Math.hypot(route[j].x - p.x, route[j].z - p.z) < 40 && same(j) && s.navigation.clear({ x: p.x, z: p.z }, route[j], 1.6)) {
        t = route[j];
        route.splice(0, j);
        break;
      }
    while (route.length > 1 && Math.hypot(route[0].x - p.x, route[0].z - p.z) < 5) route.shift();
    t = route[0];
    // (Inside the turning circle of a target: run out straight and come
    // back at it, as a driver would.)
    const dist = Math.hypot(t.x - p.x, t.z - p.z), off = Math.abs(angleDelta(Math.atan2(-(t.x - p.x), -(t.z - p.z)), p.angle));
    if (!away && !g.out && dist < 13 && off > 1.1) away = true;
    if (away && dist > 24) away = false;
    s.update(1 / 60, away ? {} : aim(p, t));
  }
  console.log(`# cargo run (starter, seed 2, no police): ${s.result} at ${s.elapsed.toFixed(1)} s, ${s.cargo.drops} drops, delivered ${s.cargo.delivered}, ${s.cargo.log.map((e) => e.type[0] + Math.round(e.t)).join(" ")}, at ${s.player.x.toFixed(0)},${s.player.z.toFixed(0)}`);
  assert.equal(s.result, "success", `delivered ${s.cargo.delivered} at ${s.player.x.toFixed(0)},${s.player.z.toFixed(0)}`);
  // (9th round: the run is about a minute; a clean drive well inside.)
  assert.ok(s.elapsed < CARGO.time * 0.8, `${s.elapsed.toFixed(0)} s of ${CARGO.time}`);
  assert.ok(s.elapsed > 20, `${s.elapsed.toFixed(0)} s: not a trivial hop`);
});
