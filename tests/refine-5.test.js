// V2.0 5th round: mission transition, mission clock warnings, mission
// objects on the ground and in sight, the explosives mission, the
// ARMORED's breakthrough.
import test from "node:test";
import assert from "node:assert/strict";
import { Simulation } from "../src/game/simulation.js";
import { mapGenerator } from "../src/world/maps.js";
import { random } from "../scripts/autoplay.js";
import { chaosMission, groundAt, covered, blocked, EXPLOSIVE } from "../src/game/chaos-missions.js";
import { startMission, chaosRunView, chaosRunGuide, CHAOS_RUN, CHAOS_DEV } from "../src/game/chaos-run.js";
import { objectiveView, timeLevel, TIME_WARN } from "../src/ui/objective.js";
import { getVehicle } from "../src/game/vehicles.js";
import { ARMOR_PLOW } from "../src/game/abilities.js";
import { addWreck, updateWrecks } from "../src/game/wrecks.js";
// 9th round: CHAOS MODE ships with no sub-missions and a 90 s clock
// (tests/chaos-90.test.js). The sub-mission code is kept; these tests
// exercise it as RC1 ran it - sub-missions on, no clock.
CHAOS_DEV.missions = true;
CHAOS_DEV.length = 0;

const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
function chaos(map, seed) {
  const s = new Simulation(mapGenerator(seed, map), { mission: "chaosMode", city: true, cityProfile: "mobile", cityGenerator: mapGenerator, random: random(seed), seed, stageMap: map, vehicle: "starter" });
  s.start();
  s.liveDestruction = true;
  for (const q of s.police) Object.assign(q, { x: 3000 + q.id * 9, z: 3000, vx: 0, vz: 0 });
  return s;
}
function force(s, id) {
  const r = s.chaosRun;
  if (r.current) {
    r.current.def.stop?.(s, r, r.current.inst);
    r.current = null;
  }
  return startMission(s, r, chaosMission(id));
}

test("between missions: free driving - the card says CHAOS MODE and the run's clock, nothing about the next mission; it starts on its own", () => {
  const s = chaos("downtown", 4), r = s.chaosRun;
  r.current.def.stop?.(s, r, r.current.inst);
  r.history.push({ id: r.current.id, category: r.current.category, startedAt: 0, doneAt: s.elapsed, how: "done" });
  r.current = null;
  r.nextAt = s.elapsed + 7;
  r.checkAt = r.nextAt;
  const v = objectiveView(s);
  assert.equal(v.label, "CHAOS MODE");
  assert.ok(!/다음 미션|초$/.test(`${v.label} ${v.value} ${v.note}`), `no countdown (${v.label} / ${v.value} / ${v.note})`);
  assert.equal(v.time, null);
  assert.equal(chaosRunView(s).title, "CHAOS MODE");
  assert.ok(CHAOS_RUN.nextDelay[0] >= 5 && CHAOS_RUN.nextDelay[1] <= 10, "a 5-10 s breather");
  for (let i = 0; i < 30 * 8 && !r.current; i++) s.update(1 / 30, {});
  assert.ok(r.current, "the next mission started by itself");
});

test("mission clock: always shown on a timed mission; orange from 10 s, red from 5 s (time, bar and card)", () => {
  assert.deepEqual({ ...TIME_WARN }, { orange: 10, red: 5 });
  assert.equal(timeLevel(30), "");
  assert.equal(timeLevel(10.01), "");
  assert.equal(timeLevel(10), "orange");
  assert.equal(timeLevel(5.01), "orange");
  assert.equal(timeLevel(5), "red");
  assert.equal(timeLevel(0), "red");
  const s = chaos("downtown", 5);
  assert.ok(force(s, "checkpoint"));
  const m = s.chaosRun.current;
  const at = (left) => {
    m.startedAt = m.inst.startedAt = s.elapsed - (m.inst.limit - left);
    return objectiveView(s);
  };
  let v = at(40);
  assert.ok(v.time && v.time.text && v.time.share > 0, "time and bar shown");
  assert.equal(v.time.level, "");
  v = at(9);
  assert.equal(v.time.level, "orange");
  assert.equal(v.urgent, false);
  v = at(4);
  assert.equal(v.time.level, "red");
  assert.equal(v.urgent, true);
  assert.ok(v.time.share < 0.2, "the bar near its end");
});

test("mission objects stand on the ground where they are (never buried in a hill or a ramp), out from under the elevated road, and the guide's distance is the object's", () => {
  let n = 0;
  for (const [map, seed] of [["downtown", 1], ["downtown", 3], ["downtown", 5], ["port", 1], ["port", 2], ["port", 4]]) {
    const s = chaos(map, seed);
    for (let k = 0; k < 4; k++)
      for (const id of ["delivery", "checkpoint", "hiddenObject", "chain"]) {
        if (!force(s, id)) continue;
        const I = s.chaosRun.current.inst;
        const objs = [I.box, I.drop, I.cp, ...(I.objs || []), ...(I.bombs || [])].filter(Boolean);
        for (const q of objs) {
          n++;
          assert.ok(Math.abs((q.y || 0) - groundAt(s, q)) < 1e-9, `${map} ${seed} ${id}: on the ground (${q.y} vs ${groundAt(s, q)})`);
          assert.equal(covered(s, q), false, `${map} ${seed} ${id}: not under the deck`);
          assert.equal(blocked(s, q, 1.2), false, `${map} ${seed} ${id}: clear`);
        }
        const g = chaosRunGuide(s);
        if (id === "hiddenObject") {
          // (HIDDEN OBJECT keeps its own rules: no direction, no distance.)
          assert.equal(g.hidden, true);
          assert.deepEqual(chaosRunView(s).markers, []);
        } else {
          const target = id === "delivery" ? I.box : id === "checkpoint" ? I.cp : I.bombs.filter((b) => b.alive).sort((a, b) => dist(a, s.player) - dist(b, s.player))[0];
          assert.ok(dist(g, target) < 1e-9, `${map} ${id}: the guide points at the object itself`);
        }
      }
  }
  assert.ok(n > 60, `${n} objects`);
});

test("explosives mission: drums apart from each other on reachable road, the right count, nothing counted until one goes up", () => {
  for (const [map, seed] of [["downtown", 2], ["port", 3]]) {
    const s = chaos(map, seed);
    assert.ok(force(s, "chain"), map);
    const I = s.chaosRun.current.inst;
    assert.equal(I.bombs.length, I.need);
    for (const [k, b] of I.bombs.entries()) {
      for (const c of I.bombs.slice(k + 1)) assert.ok(dist(b, c) > 25, `${map}: apart`);
      assert.ok(b.alive);
    }
    for (let i = 0; i < 60; i++) s.update(1 / 30, {});
    assert.equal(I.have, 0, `${map}: nothing without one going up`);
    const b = I.bombs[0];
    Object.assign(s.player, { x: b.x + EXPLOSIVE.touch * 0.6, z: b.z, vx: 0, vz: 0, y: b.y, level: 0 });
    s.update(1 / 30, {});
    assert.equal(I.have, 1, `${map}: the car into it`);
  }
});

// ---- ARMORED ----
function run(vehicle, kind, mode, seed = 1) {
  const s = new Simulation(mapGenerator(seed, "downtown"), { mission: "coinRush", city: true, cityProfile: "mobile", cityGenerator: mapGenerator, random: random(seed), seed, vehicle, barricades: false, reinforcements: false });
  s.start();
  s.noDamage = true;
  const p = s.player;
  s.police = [];
  s.destroyerOption = false;
  s.city.traffic = [];
  s.city.budget = { ...s.city.budget, traffic: 0 };
  for (let i = 0; i < 120; i++) (s.police = []), s.update(1 / 60, {});
  const fx = -Math.sin(p.angle), fz = -Math.cos(p.angle);
  const at = { x: p.x + fx * 10, z: p.z + fz * 10 };
  if (kind === "parked") s.city.traffic.push({ id: 9001, x: at.x, z: at.z, angle: p.angle + Math.PI / 2, vx: 0, vz: 0, speed: 0, state: "parked", health: 100, parked: true, color: 0xffffff });
  const n = kind === "wreck" ? [0] : kind === "pile" ? [-2.6, 0, 2.6] : [];
  for (const o of n) {
    const w = addWreck(s, { x: at.x + fz * o, z: at.z - fx * o, angle: p.angle + Math.PI / 2 }, 0);
    w.born = -9;
    w.solid = true;
  }
  if (n.length) updateWrecks(s), s.refreshNavigation();
  if (mode === "bulldozer") {
    s.items.bulldozer = s.items.bulldozer || { count: 1, stock: 0, used: 0 };
    s.items.bulldozer.count = 1;
    assert.ok(s.useItem("bulldozer").ok);
  }
  if (mode === "shield") assert.ok(s.useItem("shield").ok);
  const x0 = p.x, z0 = p.z;
  let vmin = Infinity;
  for (let i = 0; i < 120; i++) {
    s.police = [];
    s.update(1 / 60, {});
    vmin = Math.min(vmin, Math.hypot(p.vx, p.vz));
  }
  return { along: (p.x - x0) * fx + (p.z - z0) * fz, vmin, cruise: s.vehicle.stats.topSpeed };
}

test("ARMORED: hits cars harder than before and than the plain cars, still under the MONSTER; gets through a wreck clearly better than the coupe, not as freely as the MONSTER", () => {
  const imp = (id) => getVehicle(id).stats.impact;
  assert.ok(imp("armored") > 2.2 && imp("armored") < imp("monster") && imp("armored") > imp("starter"), `${imp("armored")}`);
  assert.equal(getVehicle("armored").stats.env, 1.8, "its power on buildings unchanged");
  const a = run("armored", "wreck", "normal"), m = run("monster", "wreck", "normal"), c = run("starter", "wreck", "normal");
  assert.ok(a.along > c.along + 8, `armored ${a.along.toFixed(1)} m vs coupe ${c.along.toFixed(1)} m`);
  assert.ok(a.along < m.along, `armored ${a.along.toFixed(1)} m vs monster ${m.along.toFixed(1)} m`);
});

test("ARMORED with BULLDOZER or SHIELD: through wrecks (even a pile across the road) and parked cars without stopping; normal driving still loses speed in a pile", () => {
  for (const mode of ["bulldozer", "shield"]) {
    for (const kind of ["wreck", "pile"]) {
      const r = run("armored", kind, mode);
      assert.ok(r.vmin > r.cruise * 0.9, `${mode} ${kind}: no stop (min ${r.vmin.toFixed(1)} of ${r.cruise})`);
    }
    const r = run("armored", "parked", mode);
    assert.ok(r.vmin > r.cruise * 0.6 && r.along > 40, `${mode} parked car: through (min ${r.vmin.toFixed(1)}, ${r.along.toFixed(1)} m)`);
  }
  const plain = run("armored", "pile", "normal");
  assert.ok(plain.vmin < plain.cruise * 0.5, "a pile still holds the plain-driving truck up");
  // (SHIELD on another car: no plow - the MONSTER and the coupe as before.)
  const c = run("starter", "wreck", "shield");
  assert.ok(c.vmin < c.cruise * 0.5, "the coupe under SHIELD is still stopped");
  assert.ok(ARMOR_PLOW.shieldPower > 1);
});

test("ARMORED under SHIELD: the map's edge still stops it", () => {
  const s = new Simulation(mapGenerator(1, "downtown"), { mission: "coinRush", city: true, cityProfile: "mobile", cityGenerator: mapGenerator, random: random(1), seed: 1, vehicle: "armored", barricades: false, reinforcements: false });
  s.start();
  s.police = [];
  const p = s.player;
  assert.ok(s.useItem("shield").ok);
  const bound = s.escape?.bound ?? 106;
  Object.assign(p, { x: 0, z: -(bound - 8), angle: 0, vx: 0, vz: -20, speed: 20, level: 0, y: 0 });
  let far = 0;
  for (let i = 0; i < 90; i++) {
    s.police = [];
    s.update(1 / 60, {});
    far = Math.max(far, Math.abs(p.z));
  }
  assert.ok(far < bound + 3, `held at the edge (${far.toFixed(1)} of ${bound})`);
});

// ---- landmarks ----
// (8th round: the approved designs replace the earlier six - one a city,
// a natural size next to the blocks round it, set apart by its silhouette
// rather than its height; was "several a map, far taller".)
test("LANDMARK: the targets are the city's monument only (no shop with a rooftop sculpture, no hot dog); each city its own design, one a map, a natural size next to the blocks round it", async () => {
  const { LANDMARK_SETS, landmarkSet } = await import("../src/world/monuments.js");
  const { CHAOS_MISSIONS } = await import("../src/game/chaos-missions.js");
  const set = LANDMARK_SETS[landmarkSet()];
  const kinds = { downtown: new Set(set.downtown.map((m) => m.kind)), port: new Set(set.port.map((m) => m.kind)) };
  assert.equal([...kinds.downtown].filter((k) => kinds.port.has(k)).length, 0, "no design shared between the cities");
  for (const map of ["downtown", "port"])
    for (let seed = 1; seed <= 12; seed++) {
      const L = mapGenerator(seed, map);
      assert.equal(L.monuments.length, set[map].length, `${map} ${seed}: ${L.monuments.length} monuments`);
      const tallest = Math.max(...L.buildings.filter((b) => !b.monument).map((b) => b.h));
      for (const b of L.monuments) {
        assert.ok(kinds[map].has(b.monument), `${map}: ${b.monument}`);
        assert.ok(!b.brand && !b.sculpture && !b.destructible, "not a shop");
        // (At most 1.75x the city's tallest block: the approved design measured
        // 1.2-1.7x; the earlier six were up to 2.9x.)
        assert.ok(b.h <= tallest * 1.75, `${map} ${seed}: ${b.monument} ${b.h} m vs ${tallest} m: not oversized`);
        assert.ok(b.monumentName);
      }
    }
  const s = chaos("downtown", 3);
  s.player.x = s.layout.monuments[0].x + 40;
  s.player.z = s.layout.monuments[0].z;
  assert.ok(force(s, "landmark"), "offered");
  const I = s.chaosRun.current.inst;
  assert.ok(I.b.monument, "a monument");
  assert.equal(I.label, I.b.monumentName);
  const def = CHAOS_MISSIONS.find((m) => m.id === "landmark");
  assert.ok(def);
  for (const b of s.layout.buildings) if (b.brand === "hotdog" || b.sculpture) assert.ok(!b.monument);
});
