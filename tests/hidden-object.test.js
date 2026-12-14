// V2.0 3rd round: the HIDDEN OBJECT test mission. Not in the CHAOS pool;
// started on demand; one object at a reachable ground spot; no marker;
// the guide is "?" with a hint (none / near only / warm-cold) and never a
// direction or distance; found by driving to it.
import test from "node:test";
import assert from "node:assert/strict";
import { Simulation } from "../src/game/simulation.js";
import { random } from "../scripts/autoplay.js";
import { generateCity } from "../src/world/citygen.js";
import { createLayout } from "../src/world/layout.js";
import { mapGenerator } from "../src/world/maps.js";
import { CHAOS_MISSIONS, TEST_MISSIONS, chaosMission, HIDDEN_HINT, hiddenHint, MISSION_TUNING } from "../src/game/chaos-missions.js";
import { nextMission, startMission, chaosRunGuide, CHAOS_DEV } from "../src/game/chaos-run.js";

const chaos = (seed = 3, map = null) => {
  const s = map
    ? new Simulation(mapGenerator(seed, map), { mission: "chaosMode", city: true, cityProfile: "mobile", cityGenerator: mapGenerator, random: random(seed), seed, stageMap: map, vehicle: "starter" })
    : new Simulation(createLayout(), { cityGenerator: generateCity, seed, mission: "chaosMode", random: random(7), vehicle: "starter" });
  s.start();
  return s;
};
const clearCurrent = (s) => {
  const r = s.chaosRun;
  r.current?.def.stop?.(s, r, r.current.inst);
  r.current = null;
};

test("not in the CHAOS pool: never picked; reachable through chaosMission", () => {
  assert.ok(!CHAOS_MISSIONS.some((d) => d.id === "hiddenObject"));
  assert.equal(chaosMission("hiddenObject"), TEST_MISSIONS[0]);
  assert.equal(MISSION_TUNING.hiddenObject.quantity, 1);
  const s = chaos();
  const r = s.chaosRun;
  for (let k = 0; k < 40; k++) {
    clearCurrent(s);
    const m = nextMission(s, r);
    assert.notEqual(m?.id, "hiddenObject");
    if (m) r.history.push({ id: m.id, category: m.category, how: "done" });
  }
});

test("one object at a reachable ground spot in the band; no marker; guide '?' without direction or distance; found by driving to it", () => {
  for (const [seed, map] of [[3, null], [5, "port"], [7, "downtown"]]) {
    const s = chaos(seed, map);
    const r = s.chaosRun;
    clearCurrent(s);
    assert.ok(startMission(s, r, chaosMission("hiddenObject")), `${map} ${seed}`);
    const m = r.current.inst;
    assert.equal(m.need, 1);
    assert.equal(s.hiddenObjects.length, 1);
    const o = m.objs[0];
    assert.ok(s.navigation.allowed(o), "on drivable ground");
    assert.ok(s.navigation.findPath(s.player, o, 1).length > 0, "a route to it");
    const d = Math.hypot(o.x - s.player.x, o.z - s.player.z);
    assert.ok(d >= MISSION_TUNING.hiddenObject.spawn.min * 0.6, `away from the start (${d.toFixed(0)} m)`);
    assert.deepEqual(r.current.def.markers(s, r, m), []);
    const g = chaosRunGuide(s);
    assert.equal(g.hidden, true);
    assert.ok(!("x" in g) && !("distance" in g) && !("angle" in g), "no position, no distance");
    assert.ok(m.limit > 0, "a clock (MISSION_TUNING)");
    Object.assign(s.player, { x: o.x + 1, z: o.z, vx: 0, vz: 0 });
    r.current.def.tick(s, r, m);
    assert.equal(m.have, 1);
    assert.ok(o.found && s.events.some((e) => e.type === "hiddenFound"));
  }
});

test("proximity hint modes", () => {
  const off = { ...HIDDEN_HINT, mode: "off" }, near = { ...HIDDEN_HINT, mode: "near" }, warm = { ...HIDDEN_HINT, mode: "warm" };
  for (const d of [5, 30, 60, 200]) assert.equal(hiddenHint(d, off), "");
  assert.equal(hiddenHint(5, near), "바로 근처!");
  assert.equal(hiddenHint(60, near), "");
  assert.deepEqual([5, 30, 60, 200].map((d) => hiddenHint(d, warm)), ["바로 근처!", "가까워요", "조금 멀어요", "멀어요"]);
});

test("?chaosmission=: a run's first mission", () => {
  CHAOS_DEV.first = "hiddenObject";
  try {
    const s = chaos();
    clearCurrent(s);
    s.chaosRun.history = [];
    s.chaosRun.devFirstDone = false;
    assert.equal(nextMission(s, s.chaosRun)?.id, "hiddenObject");
  } finally {
    CHAOS_DEV.first = null;
  }
});
