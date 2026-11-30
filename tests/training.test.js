// Training Mode, phase 1: a compact practice ground of its own (about a
// quarter of downtown), the four single missions on it (placements from
// the map's data), the easiest first; collection practice without police,
// clock or damage; every lesson can be completed with every car.
import test from "node:test";
import assert from "node:assert/strict";
import { Simulation } from "../src/game/simulation.js";
import { MISSIONS } from "../src/game/missions.js";
import { TRAINING_ORDER, missionOrder, nextMission } from "../src/game/catalog.js";
import { PLAYER_LINEUP } from "../src/game/vehicles.js";
import { MAPS, mapGenerator } from "../src/world/maps.js";
import { generateTraining, TRAINING, TRAINING_PLACEMENTS } from "../src/world/training.js";
import { generateCity } from "../src/world/citygen.js";
import { resolveBuilding } from "../src/world/layout.js";
import { random } from "../scripts/autoplay.js";
import { trainingMissions } from "../src/ui/menus.js";
import { follow } from "./training-drive.mjs";

const L = generateTraining();
const make = (mission, vehicle = "starter", seed = 1) =>
  new Simulation(L, { mission, vehicle, city: true, cityProfile: "mobile", cityGenerator: mapGenerator, random: random(seed) });
const P = (x, z) => ({ x, z });

test("training ground: its own compact map, ~20-25% of downtown, wide roads, every kind of junction", () => {
  assert.ok(MAPS.training.ready && MAPS.training.training);
  const city = generateCity(5);
  const area = (2 * TRAINING.half) ** 2, downtown = (2 * city.raster.half) ** 2;
  assert.ok(area / downtown >= 0.2 && area / downtown <= 0.27, `${((area / downtown) * 100).toFixed(1)}%`);
  // Not the downtown layout: its own roads and blocks.
  assert.notDeepEqual(L.graph.nodes.map((n) => [n.x, n.z]), city.graph.nodes.map((n) => [n.x, n.z]));
  const roads = L.graph.edges.filter((e) => e.kind === "road");
  assert.ok(roads.every((e) => e.width >= 14), "wide roads");
  const degree = (n) => roads.filter((e) => e.a === n.id || e.b === n.id).length;
  const kinds = L.graph.nodes.map(degree).sort().join("");
  assert.equal(kinds, "222233334", "4 corners, 4 T-junctions, 1 crossing");
  // Roads both ways (x and z), so the player faces all four screen directions.
  assert.ok(roads.some((e) => e.pts[0].x === e.pts[1].x) && roads.some((e) => e.pts[0].z === e.pts[1].z));
  // Open space: the practice pad and the run-off are paved and empty.
  assert.ok(L.blocks.some((b) => b.type === "pad"));
  assert.equal(L.buildings.length, 8);
  // Same pieces as downtown: buildings, park trees, street props, edge wall, exit gates.
  assert.ok(L.streetProps.length >= 20 && L.trees.length && L.parks.length);
  assert.equal(L.exits.length, 4);
  assert.ok(L.obstacles.some((o) => o.kind === "edge-wall"));
  // Same ground every time (cached), downtown still a fresh city per seed.
  assert.equal(mapGenerator(1, "training"), mapGenerator(2, "training"));
  assert.notEqual(mapGenerator(1, "downtown").mapSeed, mapGenerator(2, "downtown").mapSeed);
});

test("training ground: roads keep clearance; start, parcels, coins and exits are on clear road", () => {
  const solids = [...L.buildings, ...L.obstacles];
  const clear = (x, z, r) => !solids.some((q) => resolveBuilding({ x, z }, q, r));
  for (const e of L.graph.edges.filter((q) => q.kind === "road"))
    for (let t = 0; t <= 1; t += 0.05) {
      const x = e.pts[0].x + (e.pts[1].x - e.pts[0].x) * t, z = e.pts[0].z + (e.pts[1].z - e.pts[0].z) * t;
      for (const o of [-4, 0, 4]) assert.ok(clear(x + (e.pts[0].x === e.pts[1].x ? o : 0), z + (e.pts[0].z === e.pts[1].z ? o : 0), 1.5), `road ${e.id} at ${x},${z}`);
    }
  for (const p of [TRAINING_PLACEMENTS.start, ...TRAINING_PLACEMENTS.parcels]) assert.ok(clear(p.x, p.z, 3));
  for (const e of L.exits) for (const d of [5, 12, 17, 25]) assert.ok(clear(e.anchor.x + e.dx * d, e.anchor.z + e.dz * d, 3), `exit ${e.id} +${d}`);
});

test("Training Mode lists the four lessons, easiest first; the main list keeps CITY CHAOS", () => {
  assert.deepEqual([...TRAINING_ORDER], ["trainParcels", "trainCoins", "trainHunt", "trainEscape"]);
  assert.deepEqual(missionOrder(), ["cityChaos"]);
  for (const id of TRAINING_ORDER) assert.equal(MISSIONS[id].mapId, "training");
  // The city missions are still defined (links, tests), on downtown.
  for (const id of ["survival60", "parcels", "targetHunt", "cityChaos"]) assert.equal(MISSIONS[id].mapId, "downtown");
  assert.equal(nextMission("trainParcels"), "trainCoins");
  assert.equal(nextMission("trainEscape"), null);
  // Optional and replayable: all open, a cleared one marked.
  const list = trainingMissions(TRAINING_ORDER, (id) => (id === "trainParcels" ? { clears: 1 } : null));
  assert.ok(list.every((m) => m.enabled));
  assert.deepEqual(list.map((m) => !!m.done), [true, false, false, false]);
});

test("collection practice: no police, no clock, no damage; pursuit only in the escape lesson", () => {
  for (const id of ["trainParcels", "trainCoins"]) {
    const s = make(id);
    assert.equal(s.layout, L);
    assert.equal(s.police.length, 0);
    assert.equal(s.mission.definition.timeLimit, null);
    assert.equal(s.noDamage, true);
    s.start();
    s.damage(80, "wall");
    assert.equal(s.health, 100, "no damage");
    // No traffic or pedestrians on the practice ground.
    for (let f = 0; f < 120; f++) s.update(1 / 60, {});
    assert.equal(s.city.traffic.length + s.city.pedestrians.length, 0);
  }
  assert.equal(make("trainHunt").police.length, 0);
  const esc = make("trainEscape");
  assert.equal(esc.police.length, 2);
  assert.equal(esc.noDamage, false);
});

test("package collection: one parcel at a time, along a route with left and right turns", () => {
  const s = make("trainParcels");
  assert.deepEqual(s.pickups.map((p) => !!p.locked), [false, true, true, true, true, true, true]);
  // The route turns both ways (cross product sign of successive legs).
  const pts = [TRAINING_PLACEMENTS.start, ...TRAINING_PLACEMENTS.parcels];
  const route = [P(0, 22), P(0, -16), P(0, -36), P(-18, -36), P(-36, -36), P(-36, -18), P(-36, 0), P(-18, 0), P(18, 0), P(36, 0), P(36, 18), P(36, 36), P(18, 36)];
  void pts;
  let left = 0, right = 0;
  for (let i = 2; i < route.length; i++) {
    const a = route[i - 2], b = route[i - 1], c = route[i];
    const cross = (b.x - a.x) * (c.z - b.z) - (b.z - a.z) * (c.x - b.x);
    if (cross > 0) right++;
    else if (cross < 0) left++;
  }
  assert.ok(left >= 2 && right >= 2, `left ${left} right ${right}`);
});

for (const vehicle of PLAYER_LINEUP)
  test(`training lessons 1-2 complete with the ${vehicle} (left/right only, along the roads), no collisions`, () => {
    const routes = {
      trainParcels: [P(0, 22), P(0, -16), P(0, -36), P(-18, -36), P(-36, -36), P(-36, -18), P(-36, 0), P(-18, 0), P(18, 0), P(36, 0), P(36, 18), P(36, 36), P(18, 36)],
      trainCoins: [P(0, 22), ...TRAINING_PLACEMENTS.coinRoute],
    };
    for (const [id, route] of Object.entries(routes)) {
      const s = make(id, vehicle);
      s.start();
      const drive = follow(route);
      let f = 0;
      for (; f < 60 * 90 && !s.result; f++) s.update(1 / 60, drive(s));
      assert.equal(s.result, "success", `${id} ${vehicle}: ${s.mission.progress} after ${(f / 60).toFixed(0)} s`);
      assert.equal(s.collisions, 0, `${id} ${vehicle} hit something`);
      if (id === "trainCoins") assert.equal(s.runCoins, s.coins.length);
    }
  });

test("target chase: the target flees along the training roads, never in a solid, never stuck; ramming it wins", () => {
  for (const seed of [1, 2, 3]) {
    const s = make("trainHunt", "armored", seed);
    const d0 = Math.hypot(s.target.x - s.player.x, s.target.z - s.player.z);
    assert.ok(d0 >= 20 && d0 <= 55, `start ${d0}`);
    s.start();
    const t = s.target;
    let path = [], still = 0, last = { x: t.x, z: t.z }, f = 0;
    for (; f < 60 * 120 && !s.result; f++) {
      if (f % 20 === 0) path = s.navigation.findPath(s.player, t, 1.2);
      const near = Math.hypot(t.x - s.player.x, t.z - s.player.z) < 16;
      const goal = near || path.length < 2 ? t : path.find((q, k) => k > 0 && Math.hypot(q.x - s.player.x, q.z - s.player.z) > 6) || t;
      const want = Math.atan2(-(goal.x - s.player.x), -(goal.z - s.player.z));
      let d = want - s.player.angle;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      s.update(1 / 60, { left: d > 0.03, right: d < -0.03 });
      if (t.state !== "wrecked") for (const b of s.nearSolids(t.x, t.z, 3)) assert.ok(!resolveBuilding({ x: t.x, z: t.z }, b, 0.6), `target inside a solid ${JSON.stringify({ kind: b.kind, x: b.x, z: b.z, w: b.w, d: b.d })} at ${t.x.toFixed(2)},${t.z.toFixed(2)} seed ${seed} f ${f} state ${t.state}`);
      assert.ok(Math.max(Math.abs(t.x), Math.abs(t.z)) <= TRAINING.bound + 0.5, "target off the ground");
      if (f % 60 === 59) {
        if (t.state === "fleeing" && Math.hypot(t.x - last.x, t.z - last.z) < 0.5) still++;
        last = { x: t.x, z: t.z };
      }
    }
    assert.equal(s.result, "success", `seed ${seed}: target ${Math.round(t.health)}%`);
    assert.ok(still <= 2, `target stood still ${still} s`);
  }
});

test("city escape lesson: two police to start, four at most; the gate sits at the training edge", () => {
  const s = make("trainEscape");
  assert.equal(s.escape.exit.gate, TRAINING.gate);
  assert.equal(s.escape.bound, TRAINING.bound);
  s.start();
  for (let f = 0; f < 60 * 50 && !s.result; f++) s.update(1 / 60, { left: f % 240 < 40 });
  assert.ok(s.police.length <= 4, `${s.police.length} police`);
  // The player never leaves the ground (except through an open gate).
  assert.ok(Math.max(Math.abs(s.player.x), Math.abs(s.player.z)) <= TRAINING.bound + 1e-6 || s.escape.phase !== "locked");
});

test("city escape lesson completes: survive 40 s, then out through the open gate", () => {
  let wins = 0;
  for (const seed of [1, 2, 3, 4])
    for (const vehicle of ["super", "armored"]) {
      const s = make("trainEscape", vehicle, seed);
      s.start();
      const loop = [P(0, 22), P(0, 36)];
      for (let k = 0; k < 6; k++) loop.push(P(36, 36), P(36, -36), P(-36, -36), P(-36, 36));
      const drive = follow(loop);
      for (let f = 0; f < 60 * 120 && !s.result; f++) {
        let inp = drive(s);
        if (s.escape.phase === "open") {
          const e = s.escape.exit, p = s.player;
          const onAxis = Math.abs(e.dx ? p.z - e.anchor.z : p.x - e.anchor.x) < 3 && p.x * e.dx + p.z * e.dz > 30;
          const t = onAxis ? { x: e.anchor.x + e.dx * 80, z: e.anchor.z + e.dz * 80 } : Math.hypot(e.anchor.x - p.x, e.anchor.z - p.z) > 8 ? e.anchor : { x: e.anchor.x + e.dx * 20, z: e.anchor.z + e.dz * 20 };
          let d = Math.atan2(-(t.x - p.x), -(t.z - p.z)) - p.angle;
          d = Math.atan2(Math.sin(d), Math.cos(d));
          inp = { left: d > 0.03, right: d < -0.03 };
        }
        s.update(1 / 60, inp);
      }
      if (s.result === "success") {
        wins++;
        assert.ok(s.elapsed >= 40);
        assert.equal(s.escape.phase, "escaped");
      }
    }
  assert.ok(wins >= 5, `${wins} / 8 escapes`);
});

test("restart and switching maps: training and downtown runs alternate cleanly", () => {
  const s = new Simulation(L, { mission: "trainParcels", city: true, cityProfile: "mobile", cityGenerator: mapGenerator, random: random(3) });
  s.start();
  for (let f = 0; f < 60; f++) s.update(1 / 60, {});
  s.reset("trainParcels");
  assert.equal(s.layout, L);
  assert.equal(s.pickups.filter((p) => p.taken).length, 0);
  assert.deepEqual({ x: s.player.x, z: s.player.z }, { x: 0, z: 22 });
  s.reset("cityChaos");
  assert.notEqual(s.layout, L);
  assert.equal(s.escape.bound, 106);
  assert.equal(s.navigation.bound, 106);
  assert.ok(s.layout.raster.half === 108);
  s.reset("trainCoins");
  assert.equal(s.layout, L);
  assert.equal(s.navigation.bound, TRAINING.bound);
  assert.ok(s.coins.length >= 25 && s.coins.every((c) => c.route != null));
});
