// V2.0 4th round: the developer test panel's game-side hooks (?dev only).
// They drive the real CHAOS sequencer and the real wreck rules; tuning
// values are session-only and never touch the release table.
import test from "node:test";
import assert from "node:assert/strict";
import { Simulation } from "../src/game/simulation.js";
import { random } from "../scripts/autoplay.js";
import { mapGenerator } from "../src/world/maps.js";
import { CHAOS_MISSIONS, TEST_MISSIONS, MISSION_TUNING, MISSION_STAGES, TUNING_READS, TUNING_SESSION, missionTuning, setTuningSession, setTuningStages, resetTuningSession, tuningSessionJson } from "../src/game/chaos-missions.js";
import { CHAOS_DEV, devStage, chaosStage, devStartMission, devRestartMission, devNextMission, updateChaosRun } from "../src/game/chaos-run.js";
import { devAddWrecks, devConditions } from "../src/game/dev-test.js";
import { CONFIG } from "../src/game/config.js";
import { STANDARD_MODES } from "../src/game/modes.js";

const chaos = (seed = 3, map = "downtown") => {
  const s = new Simulation(mapGenerator(seed, map), { mission: "chaosMode", city: true, cityProfile: "mobile", cityGenerator: mapGenerator, random: random(seed), seed, stageMap: map, vehicle: "starter" });
  s.start();
  return s;
};
const clean = () => {
  Object.assign(CHAOS_DEV, { first: null, police: null, boss: null, time: null });
  resetTuningSession();
};

test("tuning: every mission's read fields exist in the table; session values merge on top and reset; the table stays frozen", () => {
  clean();
  for (const id of [...CHAOS_MISSIONS, ...TEST_MISSIONS].map((d) => d.id)) {
    assert.ok(TUNING_READS[id], id);
    for (const f of TUNING_READS[id]) assert.ok(f === "maxPerRun" ? "repeat" in MISSION_TUNING[id] : f in MISSION_TUNING[id], `${id}.${f}`);
  }
  assert.equal(missionTuning("buildings"), MISSION_TUNING.buildings, "no session values: the table itself");
  assert.equal(setTuningSession("buildings", "quantity", [6, 8]), null);
  assert.equal(setTuningSession("delivery", "time", { base: 30, perMetre: 0.2 }), null);
  assert.equal(setTuningSession("targetCar", "maxPerRun", 2), null);
  assert.deepEqual(missionTuning("buildings").quantity, [6, 8]);
  assert.deepEqual(missionTuning("delivery").time, { base: 30, perMetre: 0.2 });
  assert.equal(missionTuning("targetCar").repeat.maxPerRun, 2);
  assert.equal(missionTuning("targetCar").repeat.allowed, MISSION_TUNING.targetCar.repeat.allowed);
  assert.deepEqual(MISSION_TUNING.buildings.quantity, [2, 3], "release table untouched");
  assert.ok(Object.isFrozen(MISSION_TUNING.buildings));
  // Wrong values and fields a mission does not read are refused.
  assert.ok(setTuningSession("buildings", "quantity", [5, 2]));
  assert.ok(setTuningSession("buildings", "quantity", 0));
  assert.ok(setTuningSession("hotdog", "quantity", 3), "hotdog does not read quantity");
  assert.ok(setTuningSession("checkpoint", "time", -4));
  assert.ok(setTuningSession("nope", "time", 4));
  const json = JSON.parse(tuningSessionJson());
  assert.deepEqual(Object.keys(json.overrides).sort(), ["buildings", "delivery", "targetCar"]);
  // Clearing one field, then everything.
  assert.equal(setTuningSession("buildings", "quantity", undefined), null);
  assert.equal(missionTuning("buildings"), MISSION_TUNING.buildings);
  resetTuningSession();
  assert.deepEqual(TUNING_SESSION.overrides, {});
  assert.equal(missionTuning("delivery"), MISSION_TUNING.delivery);
});

test("tuning stages: validated, applied by missions done, cleared; the real MISSION_STAGES stays empty", () => {
  clean();
  assert.ok(setTuningStages([{ from: { missions: 2 }, missions: { hotdog: { quantity: 3 } } }]), "a field hotdog does not read");
  assert.ok(setTuningStages([{ from: { wave: 2 }, missions: {} }]));
  assert.equal(setTuningStages([{ from: { missions: 2 }, missions: { police: { quantity: [5, 6] } } }]), null);
  const run = { completed: 1 };
  assert.deepEqual(missionTuning("police", run).quantity, MISSION_TUNING.police.quantity, "before the stage");
  run.completed = 2;
  assert.deepEqual(missionTuning("police", run).quantity, [5, 6], "from the stage");
  assert.equal(MISSION_STAGES.length, 0);
  setTuningStages(null);
  assert.deepEqual(missionTuning("police", run).quantity, MISSION_TUNING.police.quantity);
  clean();
});

test("session quantity reaches the real mission start (buildings / police)", () => {
  clean();
  setTuningSession("police", "quantity", 7);
  const s = chaos(5);
  const r = devStartMission(s, "police");
  assert.ok(r.ok, r.why);
  assert.equal(s.chaosRun.current.inst.need, 7);
  clean();
});

test("police / boss overrides: the stage's fleet and boss replaced while set, back to the stage after", () => {
  clean();
  const st = chaosStage(0);
  assert.equal(devStage(st), st, "nothing set: the stage itself");
  CHAOS_DEV.police = 8;
  CHAOS_DEV.boss = 1;
  const d = devStage(st);
  assert.equal(d.fleet, 8);
  assert.equal(d.boss, true);
  assert.equal(d.index, st.index);
  const s = chaos(3);
  updateChaosRun(s);
  assert.equal(s.chaos.stage.fleet, 8);
  assert.equal(s.pressure.fleet, 8);
  assert.equal(s.pressure.boss, true);
  // The fleet tops up to the override (the game's own cap is 8).
  for (let k = 0; k < 60 * 20 && s.police.length < 8; k++) s.update(1 / 60, { throttle: 0, steer: 0 });
  assert.ok(s.police.length <= CONFIG.maxPolice);
  assert.ok(s.police.length > chaosStage(0).fleet, `more police than stage 1 (${s.police.length})`);
  Object.assign(CHAOS_DEV, { police: null, boss: null });
  updateChaosRun(s);
  // (11th round, rewritten: the open run's stage is its WANTED level's -
  // with the light cars' smaller fleet - not the 9th round's time stage.)
  assert.equal(s.chaos.stage.fleet, s.chaosRun.stage.fleet, "back to the stage");
  assert.equal(s.pressure.boss, s.chaosRun.stage.boss || !!s.chaosRun.bossCalled);
  clean();
});

test("start / restart / next: the real sequencer; the dropped one logged as replaced; time override on the clock", () => {
  clean();
  const s = chaos(7, "port");
  const run = s.chaosRun;
  let r = devStartMission(s, "checkpoint");
  assert.ok(r.ok, r.why);
  assert.equal(run.current.id, "checkpoint");
  const serial = run.current.serial;
  r = devRestartMission(s);
  assert.ok(r.ok, r.why);
  assert.equal(run.current.id, "checkpoint");
  assert.ok(run.current.serial > serial, "a fresh start");
  assert.equal(run.history.at(-1).how, "replaced");
  r = devNextMission(s);
  assert.ok(r.ok, r.why);
  assert.notEqual(run.current.id, "checkpoint");
  assert.equal(run.completed, 0, "no reward for skipping");
  assert.equal(run.failed || 0, 0, "no failure either");
  CHAOS_DEV.time = 9;
  r = devStartMission(s, "police");
  assert.ok(r.ok, r.why);
  assert.equal(run.current.inst.limit, 9);
  // ...and it runs out on the real clock.
  for (let k = 0; k < 60 * 10 && run.current; k++) s.update(1 / 60, { throttle: 0, steer: 0 });
  assert.equal(run.current, null);
  assert.equal(run.failed, 1);
  CHAOS_DEV.time = 0;
  run.nextAt = 0;
  assert.ok(devStartMission(s, "targetCar").ok);
  assert.equal(run.current.inst.limit, 0, "0: no clock");
  assert.ok(!devStartMission(s, "nope").ok);
  clean();
});

test("not in CHAOS / run over: refused without touching anything", () => {
  clean();
  const s = new Simulation(mapGenerator(3, "downtown"), { mission: STANDARD_MODES[0].mission, city: true, cityProfile: "mobile", cityGenerator: mapGenerator, random: random(3), seed: 3, stageMap: "downtown", vehicle: "starter" });
  assert.equal(devStartMission(s, "police").ok, false);
  assert.equal(devNextMission(s).ok, false);
  assert.equal(devRestartMission(s).ok, false);
});

test("wreck pile-up: real wrecks (solid after landing, trailers among them), spaced, away from the car; conditions report", () => {
  clean();
  const s = chaos(3);
  const before = s.wrecks.length;
  const n = devAddWrecks(s, 40);
  assert.ok(n >= 30, `placed ${n}`);
  const added = s.wrecks.slice(before);
  assert.ok(added.some((w) => w.shape === "trailer"));
  for (const w of added) {
    assert.ok(Math.hypot(w.x - s.player.x, w.z - s.player.z) >= 20);
    for (const o of added) if (o !== w) assert.ok(Math.hypot(w.x - o.x, w.z - o.z) >= 7 - 1e-6);
  }
  for (let k = 0; k < 70; k++) s.update(1 / 60, { throttle: 0, steer: 0 });
  assert.ok(added.every((w) => w.solid), "solid like any wreck");
  const c = devConditions(s);
  assert.equal(c.map, "downtown");
  assert.equal(c.wrecks, s.wrecks.length);
  assert.equal(c.trailerWrecks, s.wrecks.filter((w) => w.shape === "trailer").length);
  assert.equal(c.seed, s.layout.seed);
  clean();
});
