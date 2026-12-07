// Map missions (main stage): COIN RUSH on DOWNTOWN (every gold coin
// before the clock runs out) and CARGO RUN on PORT CITY (six packages to
// ships A and B, then out through the gate), both with the police and
// the DESTROYER boss.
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

// V2.0 CARGO RUN: six packages round the port (one on the lighthouse
// platform, five in the town), three for ship A and three for ship B, any
// order, one at a time; hard crashes drop the package; all six delivered
// opens the escape gate.
const put = (s, x, z, y = 0) => Object.assign(s.player, { x, z, y, vx: 0, vz: 0, speed: 0, level: 0 });
const quiet = (s) => {
  s.police = [];
  s.policeEnabled = false;
  s.destroyer = null;
  s.destroyerDueAt = Infinity;
};

test("CARGO RUN (port): six packages - one on the lighthouse platform, five at different kinds of places in the town - every one on ground all five vehicle classes reach by the roads", () => {
  const kinds = new Set();
  for (const seed of [1, 2, 3, 4, 5]) {
    const s = make("cargoRun", seed);
    assert.equal(s.mapId, "port");
    assert.ok(destroyerEnabled(s) && s.police.length > 0, "police and the boss truck");
    const L = s.layout, P = L.pier.plat;
    const pk = s.pickups.filter((q) => q.cargo);
    assert.equal(pk.length, CARGO.count);
    const onPlat = pk.filter((q) => q.x > P.x0 && q.x < P.x1 && q.z > P.z0 && q.z < P.z1);
    assert.equal(onPlat.length, 1, `seed ${seed}: one at the lighthouse`);
    const town = pk.filter((q) => !onPlat.includes(q));
    for (const q of town) {
      assert.ok(Math.abs(q.z) < PORT.quay, `seed ${seed}: ${q.place} on the mainland`);
      kinds.add(q.place);
    }
    assert.ok(new Set(town.map((q) => q.place)).size >= 4, `seed ${seed}: different places`);
    // Reached by every class (largest radius with room: no mini passage).
    for (const r of [0.69, 1.15, 1.2]) {
      const g = reachGrid(L, r);
      for (const q of pk) assert.ok(g.reaches(q.x, q.z, 0.5), `seed ${seed}: radius ${r} reaches ${q.place}`);
    }
    // Three for each ship.
    const ids = L.ships.map((sh) => sh.id);
    assert.equal(pk.filter((q) => q.ship === ids[0]).length, 3);
    assert.equal(pk.filter((q) => q.ship === ids[1]).length, 3);
    assert.equal(CARGO.time, 300);
  }
  assert.ok(kinds.size >= 6, `places used: ${[...kinds]}`);
});

test("CARGO RUN: pick up by contact, one at a time, any order; unloaded only in its own ship's zone; the harbour sends it back; six delivered opens the gate, through it = success", () => {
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
  assert.equal(MISSIONS.cargoRun.guide(s).name, `${item.ship} 배 하역 구역`, "the arrow: its ship");
  assert.equal(s.pickups.find((q) => q.drop && q.ship === item.ship).locked, false, "its zone shows");
  assert.equal(s.pickups.find((q) => q.drop && q.ship === other).locked, true);
  // The other ship's zone: not delivered.
  put(s, Z[other].x, Z[other].z, Z[other].y);
  s.update(1 / 60, {});
  assert.equal(s.cargo.delivered, 0);
  assert.equal(s.cargo.carried.length, 1);
  // Into the water: back where it started.
  put(s, 0, 0);
  s.events.push({ id: ++s.eventId, type: "splash", who: "player", x: 0, z: 60, time: s.elapsed });
  s.update(1 / 60, {});
  assert.equal(s.cargo.carried.length, 0);
  assert.equal(item.state, "waiting");
  assert.deepEqual([item.x, item.z], [item.home.x, item.home.z]);
  // All six, in reverse order.
  for (const q of [...pk].reverse()) {
    put(s, q.x, q.z, q.y);
    s.update(1 / 60, {});
    assert.equal(s.cargo.carried[0], q);
    const z = Z[q.ship];
    put(s, z.x, z.z, z.y);
    s.update(1 / 60, {});
    assert.equal(q.state, "delivered");
  }
  assert.equal(s.cargo.delivered, 6);
  assert.equal(s.pickups.filter((q) => q.delivered && !q.locked && !q.cargo).length, 6, "three crates stand on each ship");
  assert.equal(s.escape.phase, "open", "the gate opens");
  assert.equal(s.mission.status, "escape");
  assert.equal(s.result, null, "not done until out");
  assert.equal(MISSIONS.cargoRun.guide(s).name, s.escape.exit.name);
  // Out through the gate.
  const e = s.escape.exit, g = e.gate;
  put(s, e.dx * (g - 2) + (e.dx ? 0 : e.x), e.dz * (g - 2) + (e.dz ? 0 : e.z));
  s.previousPlayer = { x: s.player.x, z: s.player.z };
  Object.assign(s.player, { angle: Math.atan2(-e.dx, -e.dz), vx: e.dx * 20, vz: e.dz * 20, speed: 20 });
  for (let f = 0; f < 30 && !s.result; f++) s.update(1 / 60, {});
  assert.equal(s.result, "success");
});

test("CARGO RUN: a hard crash drops the package (on the surface the car is on, a deck included), a light knock does not; dropped ones are picked up again; one a wreck lands on is moved clear", () => {
  const s = make("cargoRun", 2);
  quiet(s);
  const pk = s.pickups.filter((q) => q.cargo);
  const load = (q) => {
    put(s, q.x, q.z, q.y);
    s.update(1 / 60, {});
    assert.equal(s.cargo.carried[0], q);
  };
  const knock = (strength, kind = "player-wall") => {
    s.impacts.push({ id: ++s.impactId, type: "collision", x: s.player.x, z: s.player.z, strength, kind, time: s.elapsed });
    s.update(1 / 60, {});
  };
  const q = pk[0];
  load(q);
  knock(9); // a scrape
  assert.equal(s.cargo.carried.length, 1, "a light knock keeps it");
  // On ship A's deck, a hard crash: it lies on the deck.
  const ship = s.layout.ships[0];
  put(s, ship.x - 10, ship.z, ship.deckH);
  Object.assign(s.player, { vx: 20, vz: 0 });
  knock(30, "player-police");
  assert.equal(s.cargo.carried.length, 0, "dropped");
  assert.equal(q.state, "dropped");
  assert.ok(Math.abs(q.y - ship.deckH) < 0.6, `on the deck (y ${q.y})`);
  assert.equal(MISSIONS.cargoRun.hud(s).includes("떨어진 화물 1"), true);
  // Picked up again (after a moment).
  for (let f = 0; f < 70; f++) s.update(1 / 60, {});
  put(s, q.x, q.z, q.y);
  s.update(1 / 60, {});
  assert.equal(s.cargo.carried[0], q, "picked up again");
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

test("CARGO RUN: driven for real (no police) by the road graph, all six delivered and out through the gate within the clock", () => {
  const s = make("cargoRun", 2, { vehicle: "starter", city: false, barricades: false, reinforcements: false });
  quiet(s);
  let route = [], replan = 0, key = null, f = 0, away = false;
  for (; f < 60 * CARGO.time && !s.result; f++) {
    quiet(s);
    const p = s.player, c = s.cargo;
    let g;
    if (c.delivered >= 6) g = { x: s.escape.exit.anchor.x, z: s.escape.exit.anchor.z, out: { x: s.escape.exit.anchor.x + s.escape.exit.dx * 70, z: s.escape.exit.anchor.z + s.escape.exit.dz * 70 } };
    else if (c.carried.length) g = c.zones[c.carried[0].ship];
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
  assert.ok(s.elapsed < CARGO.time * 0.8, `${s.elapsed.toFixed(0)} s of ${CARGO.time}`);
});
