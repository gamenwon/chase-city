// TARGET HUNT: the fleeing target drives the roads (never through solids,
// never jumps, does not loop), only real ramming hurts it (9th round: a
// valid ram takes a big, nearly fixed bite, 3-4 rams with the basic car),
// the takedown wins the mission inside its 60 s clock, there are no
// police, and a restart brings a fresh target.
import test from "node:test";
import assert from "node:assert/strict";
import { Simulation } from "../src/game/simulation.js";
import { createLayout, resolveBuilding } from "../src/world/layout.js";
import { TARGET, HUNT, huntCruise, huntDamage, resolveTargetContact } from "../src/game/target.js";
import { VEHICLES, PLAYER_LINEUP } from "../src/game/vehicles.js";
import { mapGenerator } from "../src/world/maps.js";
import { MISSIONS } from "../src/game/missions.js";
import { missionOrder, TRAINING_ORDER } from "../src/game/catalog.js";
import { random } from "../scripts/autoplay.js";

const layout = createLayout();
const hunt = (seed = 1) => {
  const s = new Simulation(layout, { width: 390, height: 664, random: random(seed + 7000), city: true, cityProfile: "mobile", mission: "targetHunt" });
  return s;
};

test("TARGET HUNT (now a Training Mode lesson on its own map; the city version stays defined), no police, a 60 s clock (9th round; it had none)", () => {
  assert.deepEqual(missionOrder(), ["cityChaos"]);
  assert.ok(TRAINING_ORDER.includes("trainHunt"));
  const def = MISSIONS.targetHunt;
  assert.equal(def.rules.police, false);
  assert.equal(def.timeLimit, 60);
  assert.ok(def.failOn.includes("timeout"));
  // (The training lesson keeps no clock.)
  assert.equal(MISSIONS.trainHunt.timeLimit, null);
  const s = hunt();
  assert.equal(s.police.length, 0);
  assert.ok(s.target && s.target.state === "waiting");
  // A reachable start on a road, 40-55 m from the player, clear of solids.
  const d = Math.hypot(s.target.x - s.player.x, s.target.z - s.player.z);
  assert.ok(d > 40 && d < 70, `${d}`);
  assert.equal(s.nearSolids(s.target.x, s.target.z, 1.5).filter((b) => resolveBuilding({ ...s.target }, b, 1.2)).length, 0);
  // It waits for START (briefing), then flees.
  for (let i = 0; i < 30; i++) s.update(1 / 60, {});
  assert.equal(s.target.state, "waiting");
});

test("the target drives the roads for a minute: never in a solid, never jumps, visits many junctions, no loop", () => {
  for (const seed of [1, 2, 3]) {
    const s = hunt(seed);
    s.start();
    const t = s.target, park = { x: s.player.x, z: s.player.z, angle: s.player.angle };
    let last = { x: t.x, z: t.z };
    const seq = [];
    for (let f = 0; f < 60 * 60; f++) {
      Object.assign(s.player, { ...park, vx: 0, vz: 0, speed: 0 });
      s.update(1 / 60, {});
      assert.ok(Math.hypot(t.x - last.x, t.z - last.z) < 0.7, "no jumps");
      last = { x: t.x, z: t.z };
      for (const b of s.nearSolids(t.x, t.z, 3)) assert.ok(!resolveBuilding({ x: t.x, z: t.z }, b, 0.6), "inside a solid");
      const k = `${t.from.x},${t.from.z}`;
      if (seq.at(-1) !== k) seq.push(k);
    }
    assert.equal(s.police.length, 0);
    assert.ok(new Set(seq).size >= 10, `${new Set(seq).size} junctions`);
    assert.ok(t.turns >= 4, `${t.turns} turns`);
    for (let i = 8; i <= seq.length; i++)
      assert.notEqual(seq.slice(i - 8, i - 4).join("|"), seq.slice(i - 4, i).join("|"), "a repeated loop");
    assert.equal(t.replans, 0);
  }
});

test("only contact hurts it; a valid ram (3.5 m/s closing or more) takes a big bite, a little more the harder; being close or a brush does nothing", () => {
  const s = hunt();
  s.start();
  const t = s.target, p = s.player;
  t.state = "fleeing";
  // Close alongside (4 m) but not touching: no damage.
  Object.assign(p, { x: t.x + 4, z: t.z, vx: -t.vx, vz: -t.vz, angle: t.angle });
  assert.equal(resolveTargetContact(s), 0);
  assert.equal(t.health, TARGET.health);
  const ram = (closing) => {
    Object.assign(t, { vx: 0, vz: 0, lastHitAt: -10, armed: true });
    // The player's nose into the target's side, moving at `closing` towards it.
    Object.assign(p, { x: t.x + 2.6, z: t.z, angle: Math.PI / 2, vx: -closing, vz: 0 });
    t.angle = 0;
    const before = t.health;
    resolveTargetContact(s);
    return before - t.health;
  };
  const light = ram(5);
  t.health = TARGET.health;
  const hard = ram(14);
  assert.ok(light >= HUNT.base && hard > light && hard <= HUNT.max, `light ${light}, hard ${hard}`);
  // The basic car: 3-4 valid rams (4 at a rear-end bump, 3 at a hard ram).
  assert.equal(Math.ceil(TARGET.health / light), 4);
  assert.equal(Math.ceil(TARGET.health / hard), 3);
  // A brush below the threshold is nothing.
  t.health = TARGET.health;
  assert.equal(ram(HUNT.validHit - 0.5), 0);
});

test("the cars keep their character, with a narrower gap: heavy cars need fewer rams, the light mini more; a faster car meets a faster target", () => {
  const sim = (v) => ({ vehicle: VEHICLES[v] });
  const rams = (v, closing) => Math.ceil(TARGET.health / huntDamage(sim(v), closing));
  // At a rear-end bump (5 m/s) and a hard ram (12 m/s). (RC1: the coupe
  // needed ~10 bumps, the mini ~17, the monster truck ~9.)
  assert.deepEqual(Object.fromEntries(PLAYER_LINEUP.map((v) => [v, [rams(v, 5), rams(v, 12)]])), {
    starter: [4, 3],
    super: [4, 4],
    mini: [4, 4],
    monster: [3, 3],
    armored: [4, 3],
  });
  assert.ok(huntDamage(sim("monster"), 8) > huntDamage(sim("starter"), 8));
  assert.ok(huntDamage(sim("monster"), 8) / huntDamage(sim("mini"), 8) < 1.5, "the gap is narrower than before (sqrt(impact): 2.3x)");
  // Every car is faster than its target, the super car by the most.
  for (const v of PLAYER_LINEUP) assert.ok(VEHICLES[v].stats.topSpeed - huntCruise(sim(v)) >= 7, v);
  assert.ok(huntCruise(sim("super")) > huntCruise(sim("starter")));
});

test("after a valid ram the next counts only once the cars have come apart (or after a moment); a car pressed against it makes it break away", () => {
  const s = hunt(2);
  s.start();
  const t = s.target, p = s.player;
  t.state = "fleeing";
  const ram = (closing) => {
    Object.assign(t, { vx: 0, vz: 0, angle: 0 });
    Object.assign(p, { x: t.x + 2.6, z: t.z, angle: Math.PI / 2, vx: -closing, vz: 0 });
    return resolveTargetContact(s);
  };
  assert.ok(ram(8) > 0);
  const after = t.health;
  assert.ok(t.breakT > 0, "it breaks away after the ram");
  s.elapsed += HUNT.cooldown + 0.1;
  assert.equal(ram(8), 0, "not again while still on it");
  assert.equal(t.health, after);
  s.elapsed += HUNT.rearmTime;
  // (Re-armed by the target's own update.)
  Object.assign(p, { x: t.x + 30, z: t.z, vx: 0, vz: 0 });
  s.update(1 / 60, {});
  assert.ok(t.armed);
  assert.ok(ram(8) > 0, "counts again");
  // Pressed along (closing below a valid ram) for longer than HUNT.glue s:
  // it floors it over the car's top speed for a moment.
  const q = hunt(3);
  q.start();
  const u = q.target;
  for (let f = 0; f < 120; f++) q.update(1 / 60, {});
  let broke = false;
  for (let f = 0; f < 60 && !broke; f++) {
    const fx = -Math.sin(u.angle), fz = -Math.cos(u.angle);
    Object.assign(q.player, { x: u.x - fx * 3.4, z: u.z - fz * 3.4, angle: u.angle, vx: fx * (u.speed + 1), vz: fz * (u.speed + 1) });
    q.update(1 / 60, {});
    broke = u.breakT > 0 && u.breakGlue;
  }
  assert.ok(broke, "it breaks away from a car pressed against it");
});

test("a 60 s clock: not wrecked in time is a TIME OUT (both maps); every clear pays the reward", () => {
  for (const map of ["downtown", "port"]) {
    const s = new Simulation(mapGenerator(4, map), { mission: "targetHunt", city: true, cityProfile: "mobile", cityGenerator: mapGenerator, random: random(4), seed: 4, stageMap: map });
    s.start();
    const park = { x: s.player.x, z: s.player.z, angle: s.player.angle };
    for (let f = 0; f < 61 * 60 && !s.result; f++) {
      Object.assign(s.player, { ...park, vx: 0, vz: 0, speed: 0 });
      s.update(1 / 60, {});
      if (s.elapsed < 59.9) assert.equal(s.result, null, map);
    }
    assert.equal(s.result, "timeout", map);
    assert.equal(s.credits, 0);
    // Its start: a road 40-55 m away (the first ram within seconds).
    s.reset();
    const d = Math.hypot(s.target.x - s.player.x, s.target.z - s.player.z);
    assert.ok(d >= HUNT.spawnMin - 3 && d <= HUNT.spawnMax + 8, `${map}: ${d}`);
    assert.ok(s.target.hunt);
  }
});

test("takedown: it explodes, leaves a wreck, the mission is won after the crash; restart brings a fresh target", () => {
  const s = hunt();
  s.start();
  const t = s.target, p = s.player;
  t.state = "fleeing";
  t.health = 10;
  Object.assign(t, { vx: 0, vz: 0, angle: 0 });
  Object.assign(p, { x: t.x + 2.6, z: t.z, angle: Math.PI / 2, vx: -16, vz: 0 });
  resolveTargetContact(s);
  assert.equal(t.state, "wrecked");
  assert.ok(s.events.some((e) => e.type === "explosion" && e.cause === "target"));
  assert.ok(s.wrecks.length >= 1);
  assert.equal(s.result, null);
  for (let i = 0; i < Math.ceil(TARGET.winDelay * 60) + 2; i++) s.update(1 / 60, {});
  assert.equal(s.result, "success");
  assert.equal(s.credits, MISSIONS.targetHunt.reward.amount);
  s.reset();
  assert.equal(s.target.state, "waiting");
  assert.equal(s.target.health, TARGET.health);
  assert.equal(s.wrecks.length, 0);
});
