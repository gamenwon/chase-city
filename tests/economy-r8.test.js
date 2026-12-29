// 8th round economy: CHAOS MODE pays for staying free (by police stage,
// only while the car drives) and for the city's own destruction (buildings,
// shop fronts) under the unchanged 150 cap; the standard modes keep their
// 40 cap and get neither; the TARGET clear reward is lowered (every clear
// still pays it, however fast; no time gate, no first-clear-only rule).
import test from "node:test";
import assert from "node:assert/strict";
import { Simulation } from "../src/game/simulation.js";
import { mapGenerator } from "../src/world/maps.js";
import { random } from "../scripts/autoplay.js";
import { COINS, awardCoins, chaosSurvivalCoins, noteSurvivalInput, destructionCap } from "../src/game/coins.js";
import { chaosDestroyed } from "../src/game/chaos.js";
import { chaosStage, CHAOS_RUN } from "../src/game/chaos-run.js";
import { MISSIONS } from "../src/game/missions.js";
import { TARGET, resolveTargetContact } from "../src/game/target.js";
import { ECONOMY } from "../src/game/economy.js";

const TARGET_REWARD = 50; // (8th round 600 -> 120; 9th round 120 -> 50 with the 60 s hunt)
const make = (mission, seed = 3, map = "downtown", extra = {}) => {
  const s = new Simulation(mapGenerator(seed, map), { mission, city: true, cityProfile: "mobile", cityGenerator: mapGenerator, random: random(seed), seed, stageMap: map, ...extra });
  s.start();
  return s;
};
// Drive the clock and the car by hand: `speed` m/s along x; the steering
// as `steer(t)` gives it (default: a tap left every 2 s).
const tapping = (t) => ({ left: Math.floor(t / 2) !== Math.floor((t - 0.5) / 2) });
const drive = (s, seconds, speed, steer = tapping, dt = 0.25) => {
  let paid = 0;
  for (let t = 0; t < seconds - 1e-9; t += dt) {
    s.elapsed += dt;
    s.player.x += speed * dt;
    noteSurvivalInput(s, steer(s.elapsed));
    paid += chaosSurvivalCoins(s, chaosStage(s.elapsed).index);
  }
  return paid;
};

test("8th round numbers: CHAOS survival pay rises with the police stage, one rate per stage; caps unchanged (150 CHAOS / 40 standard)", () => {
  const S = COINS.chaosSurvival;
  assert.equal(S.every, 10);
  assert.equal(S.pay.length, CHAOS_RUN.stages.length);
  for (let i = 1; i < S.pay.length; i++) assert.ok(S.pay[i] >= S.pay[i - 1], `stage ${i}`);
  assert.ok(S.pay[0] > 0 && S.minMove > 0);
  assert.equal(COINS.chaosDestructionCap, 150);
  assert.equal(COINS.destructionCap, 40);
  assert.ok(COINS.chaosCity.building > 0 && COINS.chaosCity.shop > 0);
});

test("CHAOS MODE survival coins: each 10 s driven pays the stage's rate; not destruction (not under the cap)", () => {
  const s = make("chaosMode");
  s.elapsed = 0;
  const before = s.runCoins;
  const paid = drive(s, 120, 8);
  let want = 0;
  for (let t = 10; t <= 120; t += 10) want += COINS.chaosSurvival.pay[chaosStage(t).index];
  assert.equal(paid, want);
  assert.equal(s.coinStats.survival, want);
  assert.equal(s.runCoins - before, want);
  assert.equal(s.coinStats.destruction, 0);
  // (The stage changes inside the window: the window's end decides.)
  assert.ok(COINS.chaosSurvival.pay[chaosStage(110).index] > COINS.chaosSurvival.pay[0]);
});

test("CHAOS MODE survival coins: a car that does not drive (pinned, idling) earns none, a jump (respawn) is not driving, and a missed period is not paid later", () => {
  const s = make("chaosMode");
  s.elapsed = 0;
  // Barely moving: under minMove a period.
  assert.equal(drive(s, 30, (COINS.chaosSurvival.minMove * 0.8) / 10), 0);
  assert.equal(s.coinStats.survival, 0);
  // A teleport of 50 m at once, otherwise still: nothing.
  s.player.x += 50;
  assert.equal(drive(s, 10, 0), 0);
  // Driving again: only the periods from now on.
  const paid = drive(s, 20, 8);
  assert.equal(paid, COINS.chaosSurvival.pay[chaosStage(50).index] + COINS.chaosSurvival.pay[chaosStage(60).index]);
  assert.ok(s.coinStats.survivalSkipped >= 4);
});

test("CHAOS MODE survival coins: hands off the steering (the car drives itself) or one button held for good earns none; touching it again pays again", () => {
  const s = make("chaosMode");
  s.elapsed = 0;
  assert.ok(COINS.chaosSurvival.needInput);
  assert.equal(drive(s, 40, 15, () => ({})), 0);
  // Left held from 40 s on: the press counts once (the period it falls in).
  assert.equal(drive(s, 40, 15, () => ({ left: true })), COINS.chaosSurvival.pay[chaosStage(50).index]);
  // A joystick held still in one direction: once too.
  assert.equal(drive(s, 30, 15, () => ({ stick: { x: 0.7, y: 0.7 } })), COINS.chaosSurvival.pay[chaosStage(90).index]);
  // Steering again: every period pays.
  const paid = drive(s, 30, 15);
  let want = 0;
  for (let t = 120; t <= 140; t += 10) want += COINS.chaosSurvival.pay[chaosStage(t).index];
  assert.equal(paid, want);
});

test("survival coins: a retry (reset) starts the count again from its first 10 s", () => {
  const s = make("chaosMode");
  s.elapsed = 0;
  drive(s, 60, 8);
  s.reset();
  s.start();
  s.elapsed = 0;
  assert.equal(s.coinStats.survival, 0);
  assert.equal(drive(s, 10, 8), COINS.chaosSurvival.pay[0]);
});

test("survival coins: only in CHAOS MODE, never in the standard modes or after the run has ended", () => {
  for (const mission of ["survival60", "coinRush", "cargoRun", "targetHunt"]) {
    const s = make(mission);
    s.elapsed = 0;
    assert.equal(drive(s, 60, 8), 0, mission);
    assert.equal(s.coinStats.survival, 0, mission);
  }
  const s = make("chaosMode");
  s.elapsed = 0;
  s.result = "arrested";
  assert.equal(drive(s, 30, 8), 0);
});

test("CHAOS MODE survival coins in real play: a driven 35 s run pays them through the real update", () => {
  const s = make("chaosMode", 5);
  let left = false;
  for (let f = 0; f < 35 * 60 && !s.result; f++) {
    if (f % 90 === 0) left = !left;
    s.update(1 / 60, { left, right: !left });
  }
  if (!s.result) assert.ok(s.coinStats.survival >= 2 * COINS.chaosSurvival.pay[0], `survival ${s.coinStats.survival}`);
  assert.ok(s.coinStats.survival <= 3 * COINS.chaosSurvival.pay[0]);
});

test("CHAOS MODE city destruction: a building and a shop front the player destroys pay once each, under the same 150 cap; nothing in the standard modes", () => {
  const s = make("chaosMode");
  s.elapsed = 1;
  const p = s.player;
  chaosDestroyed(s, "building", "building:7", p.x, p.z, 0, true);
  chaosDestroyed(s, "building", "building:7", p.x, p.z, 0, true); // (again: nothing)
  chaosDestroyed(s, "shop", "shop:1,2,0", p.x + 30, p.z, 0, true);
  assert.equal(s.coinStats.destruction, COINS.chaosCity.building + COINS.chaosCity.shop);
  assert.equal(s.coinStats.city, COINS.chaosCity.building + COINS.chaosCity.shop);
  // Far away and not the player's: no coins.
  chaosDestroyed(s, "building", "building:8", p.x + 500, p.z + 500, 0, false);
  assert.equal(s.coinStats.city, COINS.chaosCity.building + COINS.chaosCity.shop);
  // The cap holds across both kinds of destruction coins.
  for (let i = 0; i < 100; i++) awardCoins(s, `cap:${i}`, "bridge", 0, 0, 0);
  for (let i = 0; i < 20; i++) chaosDestroyed(s, "building", `building:${100 + i}`, p.x, p.z, 0, true);
  assert.equal(s.coinStats.destruction, destructionCap(s));
  assert.equal(destructionCap(s), 150);
  // A standard mode: buildings and shops pay no coins.
  const std = make("survival60");
  chaosDestroyed(std, "building", "building:7", std.player.x, std.player.z, 0, true);
  assert.equal(std.coinStats.destruction, 0);
});

test("TARGET clear reward lowered to TARGET_REWARD; every clear pays it in full, however fast (no time gate, not first-clear-only)", () => {
  assert.equal(MISSIONS.targetHunt.reward.amount, TARGET_REWARD);
  assert.ok(!MISSIONS.targetHunt.training, "first-clear-only applies to the training lessons only");
  for (let run = 0; run < 2; run++) {
    const s = new Simulation(mapGenerator(1, "downtown"), { mission: "targetHunt", city: true, cityProfile: "mobile", cityGenerator: mapGenerator, random: random(9 + run), seed: 1, stageMap: "downtown" });
    s.start();
    const t = s.target, p = s.player;
    t.state = "fleeing";
    t.health = 10;
    Object.assign(t, { vx: 0, vz: 0, angle: 0 });
    Object.assign(p, { x: t.x + 2.6, z: t.z, angle: Math.PI / 2, vx: -16, vz: 0 });
    resolveTargetContact(s);
    for (let i = 0; i < Math.ceil(TARGET.winDelay * 60) + 2 && !s.result; i++) s.update(1 / 60, {});
    assert.equal(s.result, "success");
    assert.ok(s.elapsed < 5);
    assert.equal(s.credits, TARGET_REWARD);
  }
});

test("vehicle prices unchanged (mini 1500, super 1500, monster 2500, armored 3000)", () => {
  assert.deepEqual({ ...ECONOMY.vehicles }, { starter: 0, super: 1500, mini: 1500, monster: 2500, armored: 3000 });
});
