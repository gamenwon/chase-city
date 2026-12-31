// Licences (game/license.js): the car licence's short tasks, the four
// mission exams with every car, what is saved, and older saves.
import test from "node:test";
import assert from "node:assert/strict";
import { Simulation } from "../src/game/simulation.js";
import { MISSIONS, getMission } from "../src/game/missions.js";
import { PLAYER_LINEUP } from "../src/game/vehicles.js";
import { MODE_IDS } from "../src/game/modes.js";
import { Progress, PROGRESS_KEY } from "../src/game/progress.js";
import { Economy } from "../src/game/economy.js";
import { mapGenerator } from "../src/world/maps.js";
import { generateTraining } from "../src/world/training.js";
import { angleDelta } from "../src/game/config.js";
import { DEV_CONFIG } from "../src/game/dev-config.js";
import { random } from "../scripts/autoplay.js";
import { AREAS, COURSES, EXAMS, CAR_LICENSE, PRACTICE, examId, examReward, licences, carLicence, recordCarAreas, modeLicence, modeOpen, recordExam, licenceView, courseTitles, courseOpen } from "../src/game/license.js";

const make = (mission, vehicle = "starter", seed = 1, areas) => {
  const s = new Simulation(generateTraining(), { mission: "trainDrive", vehicle, city: true, cityProfile: "mobile", cityGenerator: mapGenerator, random: random(seed) });
  s.licenceAreas = areas;
  s.reset(mission, vehicle);
  s.start();
  return s;
};
const store = (data) => {
  const m = new Map(data ? [[PROGRESS_KEY, JSON.stringify(data)]] : []);
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) };
};
const steer = (s, t, slack = s.slack || 0.05) => {
  const d = angleDelta(Math.atan2(-(t.x - s.player.x), -(t.z - s.player.z)), s.player.angle);
  return { left: d > slack, right: d < -slack };
};
// A plain driver: to the next arrow; uses the item a task asks for.
function driver(s) {
  const L = s.licence, task = L.tasks?.[L.index], p = s.player;
  if (task && L.phase === "run") {
    if (task.item === "repair") s.useItem("repair");
    if (task.item === "shield" && p.z < 12 && s.elapsed > s.shieldUntil) s.useItem("shield");
    if (task.item === "clear" && p.x > -9 && p.x < 0 && s.items.clear.count === 3) s.useItem("clear");
  }
  const c = s.checkpoints.find((q) => !q.passed);
  return c ? steer(s, c) : {};
}
function play(s, drive, max = 120) {
  let f = 0;
  for (; f < max * 60 && !s.result; f++) s.update(1 / 60, drive(s));
  return f / 60;
}

test("the STARTER course: both areas in 30-60 s, every task first time, no coins, nothing hurt", () => {
  const s = make(CAR_LICENSE);
  const seen = new Set();
  const t = play(s, (q) => (seen.add(licenceView(q).title), driver(q)));
  assert.equal(s.result, "success", `${JSON.stringify(s.licence.done)} ${s.licence.note}`);
  assert.equal(s.licence.retries, 0);
  assert.equal(seen.size, 6);
  assert.ok(t >= 25 && t <= 60, `${t.toFixed(1)} s`);
  assert.equal(s.runCoins, 0);
  assert.equal(s.credits, 0);
  assert.equal(s.city.traffic.filter((c) => c.spot?.licence).length <= 4, true, "no cars of earlier tasks left");
});

test("one area alone; a failed task starts again at once, only that one", () => {
  const s = make(CAR_LICENSE, "starter", 1, ["driving"]);
  assert.equal(s.licence.tasks.length, 3);
  // Straight ahead into the parked cars / past the arrows: the 2nd task fails.
  play(s, (q) => (q.licence.index === 1 ? {} : driver(q)), 30);
  assert.equal(s.result, null);
  assert.equal(s.licence.index, 1, "still the same task");
  assert.ok(s.licence.retries >= 2);
  assert.deepEqual(s.licence.done, ["driving:steer"]);
  play(s, driver, 60);
  assert.equal(s.result, "success");
});

test("ITEM: hitting without SHIELD and CLEAR from too far do not pass", () => {
  const s = make(CAR_LICENSE, "starter", 1, ["item"]);
  play(s, (q) => { if (q.licence.index === 0) q.useItem("repair"); return q.checkpoints.length ? steer(q, q.checkpoints[0]) : {}; }, 14);
  assert.equal(s.licence.index, 1);
  assert.ok(s.licence.retries >= 1);
  let early = false, hint = null;
  play(s, (q) => {
    if (q.licence.index === 2 && q.licence.phase === "run") {
      if (!early) early = q.useItem("clear").ok;
      hint ??= q.licence.note;
      return driver(q);
    }
    return driver(q);
  }, 60);
  assert.ok(early && /가까이/.test(hint), "told to go closer");
  assert.equal(s.result, "success");
});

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
    assert.ok(times[7] <= 30 && times.at(-1) <= 40, `median ${times[7].toFixed(1)} s, longest ${times.at(-1).toFixed(1)} s`);
  });

test("the mission list itself is unchanged; exams and practice are found by id only", () => {
  for (const id of [CAR_LICENSE, PRACTICE, ...MODE_IDS.map(examId)]) {
    assert.equal(MISSIONS[id], undefined);
    assert.equal(getMission(id).id, id);
  }
  assert.throws(() => getMission("nope"));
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

test("every car has a course listed; only the STARTER's is open", () => {
  for (const v of PLAYER_LINEUP) for (const a of AREAS) assert.equal(courseTitles(v, a).length, 3);
  assert.deepEqual(PLAYER_LINEUP.filter(courseOpen), ["starter"]);
  assert.equal(Object.keys(EXAMS).sort().join(), [...MODE_IDS].sort().join());
  assert.equal(DEV_CONFIG.unlockModes, false);
  assert.equal(Object.keys(COURSES).length, 5);
});
