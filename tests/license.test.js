// Licences (game/license.js): PRACTICE, the four mission exams with every
// car, what is saved, and older saves. (The courses: license-courses.)
import test from "node:test";
import assert from "node:assert/strict";
import { MISSIONS, getMission } from "../src/game/missions.js";
import { PLAYER_LINEUP } from "../src/game/vehicles.js";
import { MODE_IDS } from "../src/game/modes.js";
import { Progress } from "../src/game/progress.js";
import { Economy } from "../src/game/economy.js";
import { DEV_CONFIG } from "../src/game/dev-config.js";
import { AREAS, EXAMS, CAR_LICENSE, PRACTICE, examId, examReward, licences, carLicence, recordCarAreas, modeLicence, modeOpen, recordExam, licenceView } from "../src/game/license.js";
import { make, store, steer, driver, play } from "./license-drive.mjs";

test("PRACTICE never ends by itself and pays nothing", () => {
  const s = make(PRACTICE);
  play(s, (q) => (q.checkpoints.some((c) => !c.passed) ? driver(q) : { left: true }), 60);
  assert.equal(s.result, null);
  assert.equal(s.runCoins, 0);
  assert.match(licenceView(s).title, /자유/);
});

// A learner: drives at the thing to reach (what the arrow points at).
function learner(s) {
  const c = s.cargo;
  let t = s.mission.definition.guide?.(s) || (c && !c.carried.length ? s.pickups[0] : null) || s.target;
  if (s.mission.definition.exam === "escape") {
    const e = s.escape.exit;
    if (s.escape.phase === "locked") {
      // Round the block.
      const ring = [[0, -36], [36, -36], [36, 0], [0, 0]];
      s.k ??= 0;
      if (Math.hypot(ring[s.k][0] - s.player.x, ring[s.k][1] - s.player.z) < 9) s.k = (s.k + 1) % 4;
      return steer(s, { x: ring[s.k][0], z: ring[s.k][1] });
    }
    if (Math.hypot(e.anchor.x - s.player.x, e.anchor.z - s.player.z) < 9) s.gate = true;
    t = s.gate ? e : e.anchor;
    // (Along the roads: to the middle of the ground first when across it.)
    if (!s.gate && Math.abs(s.player.x - e.anchor.x) > 9 && Math.abs(s.player.z - e.anchor.z) > 9) t = e.dx ? { x: s.player.x, z: 0 } : { x: 0, z: s.player.z };
  }
  // (The arrows on the road.)
  const next = s.checkpoints.find((q) => !q.passed);
  if (c && next) t = s.player.z > -26 && s.player.x < 12 ? { x: 2, z: -40 } : next;
  else if (c?.carried.length && s.player.z < 30) t = { x: 34, z: 40 };
  return t ? steer(s, t) : {};
}
for (const mode of MODE_IDS)
  test(`exam ${mode}: passed with every car in a short run, no clock, no coins`, (t) => {
    const def = getMission(examId(mode));
    assert.equal(def.timeLimit, null);
    assert.equal(def.rules.damage, false);
    const times = [];
    for (const v of PLAYER_LINEUP) for (const seed of [1, 2, 3]) {
      const s = make(examId(mode), v, seed);
      s.slack = [0, 0.05, 0.12, 0.25][seed]; // (three hands: exact to rough)
      const time = play(s, learner, 90);
      assert.equal(s.result, "success", `${mode} ${v} ${seed}: ${s.mission.progress} after ${time.toFixed(0)} s`);
      assert.equal(s.runCoins, 0);
      times.push(time);
    }
    times.sort((a, b) => a - b);
    t.diagnostic(`${mode}: ${times.map((x) => x.toFixed(0)).join(" ")}`);
    assert.ok(times[7] <= 30 && times.at(-1) <= 30, `median ${times[7].toFixed(1)} s, longest ${times.at(-1).toFixed(1)} s`);
  });

test("the mission list itself is unchanged; exams and practice are found by id only", () => {
  for (const id of [CAR_LICENSE, PRACTICE, ...MODE_IDS.map(examId)]) {
    assert.equal(MISSIONS[id], undefined);
    assert.equal(getMission(id).id, id);
  }
  assert.throws(() => getMission("nope"));
  assert.equal(Object.keys(EXAMS).sort().join(), [...MODE_IDS].sort().join());
  assert.equal(DEV_CONFIG.unlockModes, false);
});

test("a new save: four modes locked, an exam opens its own one, reward once", () => {
  const p = new Progress(store());
  for (const m of MODE_IDS) assert.equal(modeLicence(p, m), "locked");
  assert.equal(modeOpen(p, "chaos"), true);
  assert.deepEqual(recordExam(p, "coin", 5), { first: true, opened: true, reward: examReward("coin") });
  assert.equal(modeLicence(p, "coin"), "earned");
  assert.equal(modeLicence(p, "cargo"), "locked");
  assert.deepEqual(recordExam(p, "coin", 9), { first: false, opened: false, reward: 0 });
  assert.deepEqual(p.data.licenses.missions.coin, { earnedAt: 5, via: "exam", runs: 2 });
  // Saved, and read back.
  const q = new Progress(p.storage);
  assert.equal(modeLicence(q, "coin"), "earned");
  assert.equal(q.credits, 0, "(paying is main.js's)");
});

test("a save from before licences keeps every mode open; an old lesson's reward is not paid twice", () => {
  const old = { version: 1, credits: 320, missions: { trainCoins: { plays: 1, clears: 1, bestTime: 9 }, coinRush: { plays: 3, clears: 1, bestTime: 40 } }, vehicles: { owned: ["starter", "mini"], selected: "mini" }, lastMission: "coinRush", lastMap: "port", paidRuns: [] };
  const p = new Progress(store(old));
  new Economy(p);
  for (const m of MODE_IDS) assert.equal(modeLicence(p, m), "open");
  assert.equal(p.credits, 320);
  assert.deepEqual(p.data.vehicles, old.vehicles);
  assert.deepEqual(p.data.missions, old.missions);
  assert.equal(recordExam(p, "coin").reward, 0);
  assert.equal(recordExam(p, "target").reward, examReward("target"));
  // Only decided once: playing on does not open what is locked.
  const n = new Progress(store());
  licences(n);
  n.setLastMission("chaosMode");
  assert.equal(modeLicence(new Progress(n.storage), "coin"), "locked");
  // Damaged field.
  const d = new Progress(store({ ...old, licenses: { vehicles: 3, missions: null } }));
  assert.equal(carLicence(d, "starter").state, "none");
  assert.equal(modeLicence(d, "coin"), "locked");
});

test("car licence: both areas, either order; per car; locked while not owned", () => {
  const p = new Progress(store());
  assert.equal(carLicence(p, "super", false).state, "locked");
  assert.deepEqual(recordCarAreas(p, "starter", ["item"]), { first: false, earned: false });
  assert.equal(carLicence(p, "starter").state, "none");
  assert.deepEqual(recordCarAreas(p, "starter", ["driving"], 7), { first: true, earned: true });
  assert.deepEqual(recordCarAreas(p, "starter", AREAS, 8), { first: false, earned: true });
  assert.equal(p.data.licenses.vehicles.starter.earnedAt, 7);
  assert.equal(carLicence(p, "mini").state, "none");
});

test("a save with the 12th round's CHAOS records and the licences: each keeps the other's part", () => {
  const chaos = { downtown: { plays: 2, clears: 0, escapes: 1, best: { score: 900 }, byVehicle: {}, records: { score: 900, combo: 7, escapeLevel: 3 }, vehicleRecords: { mini: { score: 900 } } } };
  const p = new Progress(store({ version: 1, credits: 40, chaos, lastMission: "chaosMode" }));
  recordCarAreas(p, "mini", AREAS, 3);
  recordExam(p, "target", 4);
  const q = new Progress(p.storage);
  assert.deepEqual(q.data.chaos.downtown.records, chaos.downtown.records);
  assert.deepEqual(q.data.chaos.downtown.vehicleRecords, chaos.downtown.vehicleRecords);
  assert.equal(q.data.version, 1);
  assert.equal(carLicence(q, "mini").state, "earned");
  assert.equal(modeLicence(q, "coin"), "open", "played before licences");
});
