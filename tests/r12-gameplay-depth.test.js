// CHASE CITY V2.0, 12th round: gameplay depth of the CHAOS open run.
// What the player did counts (CREDIT: own / live / idle collateral), each
// WANTED level is its own kind of chase, the pursuit can be SHAKEN OFF out
// of sight (alleys, buildings, overpasses), the escape multiplier follows
// the player's own actions (not the clock), and the CHAOS records (best
// score, combo, highest WANTED escaped at) per map and per car.
import test from "node:test";
import assert from "node:assert/strict";
import { Simulation } from "../src/game/simulation.js";
import { mapGenerator } from "../src/world/maps.js";
import { random } from "../scripts/autoplay.js";
import { WANTED, CREDIT, CORDON, PAYOUT, DESTRUCTION_SCORE, GATE, gateNeed, cordonMinCars, levelStage, creditOf, policeSee, payLevel, stepLevel, settleOpenRun } from "../src/game/chaos-open.js";
import { chaosDestroyed, chaosNextPoliceKind } from "../src/game/chaos.js";
import { Progress } from "../src/game/progress.js";
import { chaosRunView } from "../src/game/chaos-run.js";

const make = (seed = 3, map = "downtown", vehicle = "starter") => {
  const s = new Simulation(mapGenerator(seed, map), { mission: "chaosMode", city: true, cityProfile: "mobile", cityGenerator: mapGenerator, random: random(seed), seed, stageMap: map, vehicle });
  s.start();
  return s;
};
let serial = 0;
const key = (k) => `${k}:r12-${++serial}`;

test("each WANTED level is its own kind of chase: light pursuit, flanks, roadblocks + heavy SUV, heavy equipment + tight cordon, the boss", () => {
  const P = WANTED.pressure;
  assert.equal(P.length, 5);
  // 1: a small fleet slow to replace, nothing else; 2: four cars (both
  // flanks, police.js) and a quicker pace.
  assert.ok(P[0].fleet < 4 && !P[0].roadblocks && !P[0].boss && P[0].respawn > P[1].respawn);
  assert.ok(P[1].fleet >= 4 && P[1].pace > P[0].pace && !P[1].roadblocks);
  // 3: roadblocks, barricades and the special (heavy SUV) car.
  assert.ok(P[2].roadblocks && P[2].barricades && P[2].suv >= 1 && P[2].armored === 0);
  // 4: armoured units and the tight cordon for every car.
  assert.ok(P[3].armored >= 1 && !P[3].boss);
  for (const car of ["starter", "super", "mini", "monster", "armored"]) assert.equal(cordonMinCars(CORDON.tightFrom, car), CORDON.base);
  assert.ok(cordonMinCars(1, "mini") > CORDON.base, "a light car is not boxed in by two cars at level 1");
  // 5: the boss only at the top.
  assert.deepEqual(P.map((q) => q.boss), [false, false, false, false, true]);
  // Each level differs from the one below in more than the fleet size.
  for (let i = 1; i < 5; i++) {
    const a = P[i - 1], b = P[i];
    const other = ["armored", "suv", "roadblocks", "barricades", "boss", "pace", "respawn"].some((k) => a[k] !== b[k]);
    assert.ok(other, `level ${i + 1} adds more than police cars`);
  }
  // The stage the police read carries the SUV count (chaos.js).
  const s = make(5);
  s.chaos.stage = s.chaosRun.stage = levelStage(3, 0, s.vehicleId);
  for (const c of s.police) c.state = "wrecked";
  assert.equal(chaosNextPoliceKind(s), "suv");
  s.chaos.stage = s.chaosRun.stage = levelStage(4, 0, s.vehicleId);
  assert.equal(chaosNextPoliceKind(s), "armored");
});

test("credit: the player's own destruction counts in full; collateral in full only while the player's own rampage is live, else a share", () => {
  // (A heavy car: the light cars - the coupe among them - keep it live a
  // second longer, checked below.)
  const s = make(7, "downtown", "armored");
  const run = s.chaosRun, c = s.chaos, p = s.player;
  s.elapsed = 20;
  const far = { x: p.x + 30, z: p.z };
  // Collateral with nothing of the player's going on: a share.
  assert.equal(creditOf(s, run, "shop", false, 30), "idle");
  let before = c.score;
  chaosDestroyed(s, "shop", key("shop"), far.x, far.z, 0, false);
  const idle = c.score - before;
  // The player's own hit (and anything right at the car) is "own".
  assert.equal(creditOf(s, run, "shop", true, 30), "own");
  assert.equal(creditOf(s, run, "shop", false, CREDIT.ownRange - 1), "own");
  // A police car wrecked near the car is not the player's unless the game
  // says so (rammed, crushed, bombed or just shoved by the player).
  assert.notEqual(creditOf(s, run, "police", false, 2), "own");
  s.elapsed = 40;
  c.combo.until = -1;
  before = c.score;
  chaosDestroyed(s, "shop", key("shop"), p.x, p.z, 0, true);
  const own = c.score - before;
  assert.equal(run.ownAt, 40);
  // Right after it: collateral is live (full).
  s.elapsed = 40 + CREDIT.live - 0.5;
  assert.equal(creditOf(s, run, "shop", false, 30), "live");
  c.combo.until = -1;
  before = c.score;
  chaosDestroyed(s, "shop", key("shop"), far.x, far.z, 0, false);
  const live = c.score - before;
  assert.equal(live, own, "live collateral scores like the player's own");
  assert.equal(idle, Math.round(DESTRUCTION_SCORE.shop * CREDIT.share), "idle collateral scores its share");
  // The light cars keep it live a little longer (their own pace).
  assert.ok(CORDON.lightCars.includes("mini") && !CORDON.lightCars.includes("armored"));
  s.elapsed = 40 + CREDIT.live + 0.5;
  assert.equal(creditOf(s, run, "shop", false, 30), "idle");
  const m = make(7, "downtown", "mini");
  m.chaosRun.ownAt = 40;
  m.elapsed = 40 + CREDIT.live + 0.5;
  assert.equal(creditOf(m, m.chaosRun, "shop", false, 30), "live");
  // Counted by class, with the score each class earned.
  assert.ok(run.credit.own >= 1 && run.credit.live >= 1 && run.credit.idle >= 1);
  assert.ok(run.credit.score.idle > 0 && run.credit.score.own > run.credit.score.idle);
  // Heat follows the same credit: idle collateral raises WANTED less.
  const W = run.wanted, h0 = W.heat;
  s.elapsed = 200;
  chaosDestroyed(s, "building", key("building"), far.x, far.z, 0, false);
  assert.ok(Math.abs(W.heat - h0 - WANTED.heat.building * CREDIT.share) < 1e-6);
});

test("sight: police see the car only along a clear line; a building between, or a collapse's dust, hides it", () => {
  const s = make(9);
  const p = s.player;
  const b = s.layout.buildings.find((q) => !q.level && q.w > 8 && q.d > 8);
  assert.ok(b, "a building to hide behind");
  for (const c of s.police) c.state = "wrecked";
  const cop = s.police[0];
  cop.state = "active";
  // Police and car on opposite sides of the building, within range.
  const half = Math.max(b.w, b.d) / 2 + 3;
  Object.assign(p, { x: b.x - half, z: b.z, level: 0 });
  Object.assign(cop, { x: b.x + half, z: b.z, level: 0 });
  assert.ok(Math.hypot(cop.x - p.x, cop.z - p.z) < WANTED.decay.seenRange);
  assert.equal(policeSee(s), false, "the building blocks the line");
  // Same side, clear road between: seen.
  Object.assign(cop, { x: p.x - 6, z: p.z });
  assert.equal(policeSee(s), s.navigation.clear({ x: cop.x, z: cop.z, level: 0 }, { x: p.x, z: p.z, level: 0 }, 0.3));
  // A collapse's dust cloud across that line hides the car for a while.
  if (policeSee(s)) {
    s.chaosRun.dust = [{ x: (cop.x + p.x) / 2, z: (cop.z + p.z) / 2, r: WANTED.dust.radius, until: s.elapsed + WANTED.dust.seconds }];
    assert.equal(policeSee(s), false, "dust blocks the line");
    s.elapsed += WANTED.dust.seconds + 0.1;
    assert.equal(policeSee(s), true, "the dust settles");
    s.chaosRun.dust = [];
  }
  // A building brought down raises the dust where it stood.
  chaosDestroyed(s, "building", key("building"), b.x, b.z, 0, true);
  assert.ok(s.chaosRun.dust.some((d) => d.x === b.x && d.z === b.z && d.until > s.elapsed));
  // Out of range: never seen.
  Object.assign(cop, { x: p.x + WANTED.decay.seenRange + 5, z: p.z });
  assert.equal(policeSee(s), false);
});

test("shake off: out of every police car's sight long enough, the pursuit loses the car - one level down at once, a calm, then a cooldown", () => {
  const s = make(6, "downtown", "starter");
  const run = s.chaosRun, W = run.wanted, S = WANTED.shake;
  for (const c of s.police) (c.state = "wrecked"), (c.wreckAge = 0);
  s.elapsed = 60;
  W.heat = W.act = WANTED.levels[2] + 20;
  W.lastGainAt = W.seenAt = s.elapsed;
  // (The player is driving: steering now and then.)
  const drive = () => (s.player.inputAt = s.elapsed);
  drive();
  s.mission.definition.update(s);
  assert.equal(W.level, 3);
  const after = S.after / WANTED.evade.starter;
  // Not yet: unseen for less than `after`.
  s.elapsed += after - 0.3;
  s.mission.definition.update(s);
  assert.equal(W.level, 3);
  assert.equal(W.shakes, 0);
  // Unseen long enough, but nobody driving (auto-forward only): no shake.
  s.elapsed += 0.4;
  s.player.inputAt = s.elapsed - S.input - 0.5;
  s.mission.definition.update(s);
  assert.equal(W.shakes, 0, "a hands-off car does not shake anyone off");
  // Driving: shaken off.
  drive();
  s.mission.definition.update(s);
  assert.equal(W.shakes, 1);
  assert.equal(W.level, 2, "one level down at once, without the hold");
  assert.match(s.chaos.feed.at(-1).text, /추적 따돌림/);
  assert.ok(run.calmUntil > s.elapsed);
  assert.ok(s.events.some((e) => e.type === "chaosShake"));
  // On its cooldown: no second shake, even still unseen.
  W.heat = W.act = WANTED.levels[2] + 20;
  s.mission.definition.update(s);
  assert.equal(W.level, 3, "the heat climbs back");
  s.elapsed += 2;
  s.mission.definition.update(s);
  assert.equal(W.shakes, 1);
  // Never during an arrest countdown, never below level `from`.
  s.elapsed = W.shakeAt + S.cooldown + 1;
  drive();
  s.arrest = 1;
  s.mission.definition.update(s);
  assert.equal(W.shakes, 1);
  s.arrest = 0;
  // A heavy car takes longer to shake the police (evade < 1).
  assert.ok(S.after / WANTED.evade.armored > S.after / WANTED.evade.mini);
});

test("risk and reward: the escape multiplier follows the player's own actions; the clock's floor raises the pressure, not the pay", () => {
  // The levels for a heat, with hysteresis on the way down.
  assert.equal(stepLevel(1, WANTED.levels[3]), 4);
  assert.equal(stepLevel(4, WANTED.levels[3] - 1), 4, "just below: still held");
  assert.equal(stepLevel(4, WANTED.levels[3] * WANTED.dropBelow - 1), 3);
  // Top level within a couple of minutes of real destruction: its heat is
  // about twenty police cars' or a dozen collapses' worth, not a long run's.
  assert.ok(WANTED.levels[4] <= 300);
  const s = make(11);
  const run = s.chaosRun, W = run.wanted;
  s.runCoins = 120;
  // Survive a long time doing nothing: the floor lifts WANTED, the actions'
  // level stays at 1.
  s.elapsed = 330;
  W.heat = W.floor = 300;
  s.mission.definition.update(s);
  assert.ok(W.level >= 4, `the clock alone: level ${W.level}`);
  assert.equal(W.actLevel, 1);
  s.elapsed = 360;
  s.mission.definition.update(s);
  assert.equal(payLevel(W, s.elapsed), 1);
  s.result = "success";
  run.escapedAt = s.elapsed;
  const p = settleOpenRun(s);
  assert.equal(p.multiplier, PAYOUT.multipliers[0]);
});

test("records: best score, best combo and the highest WANTED escaped at - each its own best, on the map, with the car there and a car over all maps", () => {
  const store = new Map();
  const storage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)) };
  const pr = new Progress(storage);
  let before = pr.recordChaos("downtown", "super", { score: 9000, combo: 12, escaped: true, escapeLevel: 3, time: 80 });
  assert.deepEqual(before.records, { map: {}, vehicle: {} });
  before = pr.recordChaos("downtown", "super", { score: 5000, combo: 30, escaped: false, escapeLevel: 0, time: 120 });
  assert.deepEqual(before.records.map, { score: 9000, combo: 12, escapeLevel: 3 });
  // Each record its own best: the combo from the second run, the score and
  // the escape from the first.
  assert.deepEqual(pr.chaosRecords("downtown"), { score: 9000, combo: 30, escapeLevel: 3 });
  assert.deepEqual(pr.chaosRecords("downtown", "super"), { score: 9000, combo: 30, escapeLevel: 3 });
  // A busted run never sets an escape record.
  pr.recordChaos("port", "super", { score: 12000, combo: 5, escaped: false, escapeLevel: 4 });
  assert.equal(pr.chaosRecords("port").escapeLevel, undefined);
  // The car over every map.
  assert.deepEqual(pr.chaosRecords(null, "super"), { score: 12000, combo: 30, escapeLevel: 3 });
  assert.equal(pr.chaosRecords(null, "mini"), null);
  // Saved and loaded with the progress (version unchanged); the best-run
  // records of the 11th round stay as they were.
  const again = new Progress(storage);
  assert.deepEqual(again.chaosRecords("downtown"), { score: 9000, combo: 30, escapeLevel: 3 });
  assert.equal(again.chaosRecord("downtown").score, 9000);
  // A damaged records field starts over, the rest is kept.
  again.data.chaos.downtown.records = "x";
  again.data.chaos.downtown.vehicleRecords = [1];
  const b2 = again.recordChaos("downtown", "mini", { score: 100, combo: 2 });
  assert.deepEqual(b2.records, { map: {}, vehicle: {} });
  assert.deepEqual(again.chaosRecords("downtown"), { score: 100, combo: 2 });
  assert.equal(again.chaosRecord("downtown").score, 9000);
});

test("the gate: destruction done hands off (no steering for GATE.input s) counts only GATE.handsOff toward it; the score itself is untouched", () => {
  const s = make(12, "downtown", "armored");
  const run = s.chaosRun, c = s.chaos, p = s.player;
  s.elapsed = 50;
  // Hands off: nobody has steered yet.
  p.inputAt = -99;
  const before = c.score;
  chaosDestroyed(s, "building", key("building"), p.x, p.z, 0, true);
  // (The collapse's own points; a reward the collapse drops - an item or,
  // slots full, a score bonus - is not destruction and counts in full.)
  const pts = run.handsOff;
  assert.ok(pts >= DESTRUCTION_SCORE.building);
  s.mission.definition.update(s);
  assert.equal(run.gateScore, Math.round(c.score - pts * (1 - GATE.handsOff)), "hands off: a share toward the gate");
  assert.ok(run.gateScore < c.score);
  // Driving (steered a moment ago): in full.
  s.elapsed = 60;
  p.inputAt = 59;
  c.combo.until = -1;
  const b2 = c.score;
  chaosDestroyed(s, "building", key("building"), p.x, p.z, 0, true);
  assert.ok(c.score > b2);
  s.mission.definition.update(s);
  assert.equal(run.handsOff, pts, "driving: nothing more cut");
  assert.equal(run.gateScore, Math.round(c.score - pts * (1 - GATE.handsOff)));
  // Steering is what sets the input time (an item press too).
  s.update(1 / 60, { left: true });
  assert.equal(p.inputAt, s.elapsed);
  s.elapsed += 5;
  s.useItem("repair");
  assert.equal(p.inputAt, s.elapsed);
  // The gate opens on that progress, not on the raw score.
  run.gateCut = c.score;
  c.score = gateNeed(s.elapsed, s.vehicleId) + 10;
  run.gateCut = c.score - (gateNeed(s.elapsed, s.vehicleId) - 1);
  s.mission.definition.update(s);
  assert.equal(run.gate, null, "the raw score is enough, the progress is not");
  run.gateCut = 0;
  s.mission.definition.update(s);
  assert.ok(run.gate, "progress reached: open");
  // The HUD bar reads the progress.
  assert.equal(chaosRunView(s).gateScore, run.gateScore);
});
