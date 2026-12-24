// V2.0 3rd round: CHAOS mission difficulty data (MISSION_TUNING) - one
// entry per mission, the values the missions always used, per-stage
// overrides (none yet) and the per-run repeat cap.
import test from "node:test";
import assert from "node:assert/strict";
import { Simulation } from "../src/game/simulation.js";
import { random } from "../scripts/autoplay.js";
import { generateCity } from "../src/world/citygen.js";
import { createLayout } from "../src/world/layout.js";
import { CHAOS_MISSIONS, TEST_MISSIONS, MISSION_TUNING, MISSION_STAGES, missionTuning, chaosMission } from "../src/game/chaos-missions.js";
import { nextMission, startMission } from "../src/game/chaos-run.js";

test("one tuning entry per mission (13 in play, plus the test missions - the hot dog shop one since the 6th round), with quantity, time, vehicles and repeat; no stage overrides yet", () => {
  assert.equal(CHAOS_MISSIONS.length, 13);
  assert.ok(TEST_MISSIONS.some((d) => d.id === "hotdog") && !CHAOS_MISSIONS.some((d) => d.id === "hotdog"), "an ordinary shop is no mission target");
  assert.deepEqual(Object.keys(MISSION_TUNING).sort(), [...CHAOS_MISSIONS, ...TEST_MISSIONS].map((d) => d.id).sort());
  for (const d of [...CHAOS_MISSIONS, ...TEST_MISSIONS]) {
    const T = MISSION_TUNING[d.id];
    assert.ok(T.quantity != null && "time" in T && Number.isInteger(T.vehicles) && T.repeat, d.id);
    assert.equal(d.repeatable, T.repeat.allowed, d.id);
  }
  assert.equal(MISSION_STAGES.length, 0);
  // The numbers the missions use (6th round: buildings 2-3, overpass at
  // most twice a run).
  assert.deepEqual(MISSION_TUNING.buildings.quantity, [2, 3]);
  assert.equal(MISSION_TUNING.overpass.repeat.maxPerRun, 2);
  assert.deepEqual(MISSION_TUNING.police.quantity, [2, 4]);
  assert.deepEqual(MISSION_TUNING.chain.quantity, [2, 3]);
  assert.deepEqual(MISSION_TUNING.bigCoins.quantity, [3, 5]);
  assert.equal(MISSION_TUNING.targetCar.time, 75);
  assert.equal(MISSION_TUNING.targetCar.hits, 3);
  assert.deepEqual({ ...MISSION_TUNING.delivery.time }, { base: 20, perMetre: 0.15 });
  assert.deepEqual({ ...MISSION_TUNING.checkpoint.time }, { base: 12, perMetre: 0.15 });
  assert.deepEqual({ ...MISSION_TUNING.bigCoins.time }, { base: 20, perCoin: 15 });
});

test("stage overrides: the last stage reached applies, by missions completed or run time", () => {
  const stages = [
    { from: { missions: 3 }, missions: { police: { quantity: [4, 6] } } },
    { from: { at: 200 }, missions: { police: { quantity: 7 }, targetCar: { hits: 4 } } },
  ];
  assert.equal(missionTuning("police", { completed: 0 }, 0, stages), MISSION_TUNING.police);
  assert.deepEqual(missionTuning("police", { completed: 3 }, 10, stages).quantity, [4, 6]);
  assert.equal(missionTuning("police", { completed: 3 }, 250, stages).quantity, 7);
  assert.equal(missionTuning("targetCar", { completed: 0 }, 250, stages).hits, 4);
  assert.equal(missionTuning("targetCar", { completed: 0 }, 250, stages).time, 75, "the rest kept");
});

test("a run's own stages reach the missions; repeat.maxPerRun caps a mission in a run", () => {
  const s = new Simulation(createLayout(), { cityGenerator: generateCity, seed: 3, mission: "chaosMode", random: random(7), vehicle: "starter" });
  s.start();
  const run = s.chaosRun;
  run.current?.def.stop?.(s, run, run.current.inst);
  run.current = null;
  run.tuningStages = [{ from: {}, missions: { targetCar: { hits: 5, time: 90 }, delivery: { repeat: { allowed: true, maxPerRun: 1 } } } }];
  assert.ok(startMission(s, run, chaosMission("targetCar")));
  assert.equal(run.current.inst.t.segments, 5);
  assert.equal(run.current.inst.limit, 90);
  run.current.def.stop?.(s, run, run.current.inst);
  run.current = null;
  run.history.push({ id: "delivery", category: "deliver", how: "done" });
  for (let k = 0; k < 30; k++) {
    const m = nextMission(s, run);
    assert.notEqual(m?.id, "delivery", "capped at one per run");
    m?.def.stop?.(s, run, m.inst);
    if (m) run.history.push({ id: m.id, category: m.category, how: "done" });
    run.current = null;
  }
});
