// V2.0 6th round: CHAOS MODE is about the chase, survival, free driving and
// destruction; missions are optional extras.
//   - an ordinary shop (hot dog, ice cream...) is no mission target, but
//     stays a breakable building of the city
//   - a mission without a clock that is left alone ends quietly (no fail,
//     no penalty, the streak kept); a mission with a clock is a CHALLENGE
//     and can still be lost
//   - the same mission does not come round again and again
import test from "node:test";
import assert from "node:assert/strict";
import { Simulation } from "../src/game/simulation.js";
import { mapGenerator } from "../src/world/maps.js";
import { random } from "../scripts/autoplay.js";
import { CHAOS_MISSION } from "../src/game/modes.js";
import { CHAOS_RUN, CHAOS_DEV, nextMission, startMission } from "../src/game/chaos-run.js";
import { CHAOS_MISSIONS, TEST_MISSIONS, MISSION_TUNING, chaosMission } from "../src/game/chaos-missions.js";
// 9th round: CHAOS MODE ships with no sub-missions and a 90 s clock
// (tests/chaos-90.test.js). The sub-mission code is kept; these tests
// exercise it as RC1 ran it - sub-missions on, no clock.
CHAOS_DEV.missions = true;
CHAOS_DEV.length = 0;

function make(map, seed, vehicle = "starter") {
  const s = new Simulation(mapGenerator(seed, map), { mission: CHAOS_MISSION, city: true, cityProfile: "mobile", cityGenerator: mapGenerator, random: random(seed), seed, stageMap: map, vehicle });
  s.liveDestruction = true;
  s.start();
  return s;
}
// (The police stay enabled - the police mission needs them - but no car
// is left on the road: the rules under test are the missions'.)
const step = (s, n = 1) => {
  for (let i = 0; i < n && !s.result; i++) {
    s.hp = s.maxHp;
    if (s.quiet) s.police = [];
    s.update(1 / 60, {});
  }
};
const quiet = (s) => {
  s.quiet = true;
  s.police = [];
};
function force(s, id) {
  const run = s.chaosRun;
  if (run.current) run.current.def.stop?.(s, run, run.current.inst);
  run.current = null;
  run.nextAt = 0;
  assert.ok(startMission(s, run, chaosMission(id)), id);
  return run.current;
}

test("6th round: an ordinary shop is no destruction mission's target; it stays a building of the city", () => {
  assert.ok(!CHAOS_MISSIONS.some((d) => d.id === "hotdog"), "no hot dog mission in play");
  assert.ok(TEST_MISSIONS.some((d) => d.id === "hotdog"), "kept for developer tests");
  // The landmark mission is on the city's monuments only, never a shop.
  const s = make("downtown", 2);
  const shops = s.layout.buildings.filter((b) => b.brand === "hotdog" || b.brand === "icecream");
  assert.ok(shops.length > 0, "the shops are still there");
  for (const b of shops) assert.ok(!b.monument && !b.destructible, "an ordinary, breakable building");
  for (let k = 0; k < 40; k++) {
    const d = chaosMission("landmark").available(s, s.chaosRun);
    if (d) assert.ok(d.b.monument, "a landmark is a monument");
  }
});

test("6th round: a mission without a clock left alone ends quietly - no fail, no penalty, the streak kept; the run goes on", () => {
  const s = make("downtown", 1);
  quiet(s);
  const run = s.chaosRun;
  run.streak = 2;
  run.lastDoneAt = s.elapsed;
  const m = force(s, "police");
  assert.ok(!m.inst.limit, "no clock");
  const score = s.chaos.score;
  step(s, Math.round((CHAOS_RUN.expire - 1) * 60));
  assert.equal(run.current, m, "still offered before its time");
  step(s, 3 * 60);
  assert.notEqual(run.current, m, "gone after it was left alone");
  assert.equal(run.expired, 1);
  assert.equal(run.failed, 0, "not a fail");
  assert.equal(run.streak, 2, "streak kept");
  assert.equal(s.chaos.score >= score, true, "nothing taken away");
  assert.equal(run.history.at(-1).how, "expired");
  assert.ok(!s.result, "the run goes on");
  // The next one comes after the usual breather.
  step(s, Math.round((CHAOS_RUN.nextDelay[1] + 1) * 60));
  assert.ok(run.current && run.current !== m, "a new mission after the breather");
});

test("6th round: a mission that is making progress is not ended at its time", () => {
  const s = make("downtown", 1);
  quiet(s);
  const run = s.chaosRun;
  const m = force(s, "police");
  m.inst.need = 9;
  step(s, Math.round((CHAOS_RUN.expire - 5) * 60));
  m.inst.have = 1; // (one police car down a few seconds before its time)
  step(s, 10 * 60);
  assert.equal(run.current, m, "kept while it is being played");
  step(s, (CHAOS_RUN.expireGrace + 1) * 60);
  assert.notEqual(run.current, m, "ended once left alone again");
});

test("6th round: a mission with a clock is a CHALLENGE - it can still be lost (TIME OVER)", () => {
  const s = make("downtown", 1);
  quiet(s);
  const run = s.chaosRun;
  const m = force(s, "checkpoint");
  assert.ok(m.inst.limit > 0);
  step(s, Math.round((m.inst.limit + 1) * 60));
  assert.equal(run.failed, 1);
  assert.equal(run.expired || 0, 0);
  assert.equal(run.history.at(-1).how, "timeout");
});

test("6th round: the same mission does not come round again and again (overpass at most twice a run, played ones weigh less)", () => {
  assert.equal(MISSION_TUNING.overpass.repeat.maxPerRun, 2);
  for (const map of ["downtown", "port"]) {
    const s = make(map, 3);
    quiet(s);
    const run = s.chaosRun;
    const ids = [];
    for (let k = 0; k < 40; k++) {
      if (run.current) {
        ids.push(run.current.id);
        run.current.def.stop?.(s, run, run.current.inst);
        run.history.push({ id: run.current.id, how: "done" });
        run.current = null;
      }
      nextMission(s, run);
    }
    const count = {};
    for (const id of ids) count[id] = (count[id] || 0) + 1;
    assert.ok((count.overpass || 0) <= 2, `${map}: overpass ${count.overpass}`);
    const top = Math.max(...Object.values(count));
    assert.ok(top / ids.length <= 0.3, `${map}: one mission ${top}/${ids.length} (${JSON.stringify(count)})`);
    for (let k = 3; k < ids.length; k++) assert.ok(!(ids[k] === ids[k - 1] && ids[k] === ids[k - 2]), `${map}: three in a row ${ids[k]}`);
  }
});

// ---------------------------------------------------------------- feel --
test("6th round: impact effects - the player's crash, a building hit, a collapse and a chain link each land on screen (render only)", async () => {
  const { ImpactFx, IMPACT_FX } = await import("../src/render/impact-fx.js");
  const kicks = [], rings = [], words = [];
  const rig = { kick: (k) => kicks.push(k) };
  const hit = { ring: () => rings.push(1), burst: () => {}, number: (t) => words.push(t) };
  const fx = new ImpactFx(rig, hit);
  const sim = { elapsed: 10, player: { x: 0, z: 0, y: 0 }, impacts: [], events: [], impactId: 0, eventId: 0 };
  fx.update(sim, 1 / 60);
  // A soft scrape: nothing. A hard crash into a police car: a kick.
  sim.impacts.push({ id: 1, kind: "player-wall", strength: 5, x: 0, z: 0, time: 10 });
  fx.update(sim, 1 / 60);
  assert.equal(kicks.length, 0);
  sim.impacts.push({ id: 2, kind: "player-police", strength: 24, x: 1, z: 0, time: 10 });
  fx.update(sim, 1 / 60);
  assert.equal(kicks.length, 1);
  assert.ok(kicks[0] > 0.3 && kicks[0] <= IMPACT_FX.crashKick);
  // A police car's own crash far away: nothing.
  sim.impacts.push({ id: 3, kind: "police-pair", strength: 30, x: 1, z: 0, time: 10 });
  fx.update(sim, 1 / 60);
  assert.equal(kicks.length, 1);
  // A building hit: kick, ring, hits left.
  sim.structureHit = { at: 10, x: 2, z: 0, strength: 1, hitsLeft: 2 };
  fx.update(sim, 1 / 60);
  assert.equal(kicks.length, 2);
  assert.equal(rings.length, 1);
  assert.deepEqual(words, ["2 MORE"]);
  // A collapse by the player's item: the biggest kick and a flash.
  sim.structureFall = { at: 10, x: 5, z: 0, h: 12, byPlayer: true, item: true };
  fx.update(sim, 1 / 60);
  assert.ok(kicks.at(-1) > 1);
  assert.ok(fx.flash > 0.3);
  assert.equal(words.at(-1), "SMASH!");
  // The flash fades within a fraction of a second.
  for (let i = 0; i < 30; i++) fx.update(sim, 1 / 60);
  assert.ok(fx.flash < 0.01);
  // Chain links near the player: a growing flash, capped.
  sim.events.push({ id: 1, type: "explosion", chainDepth: 1, x: 3, z: 0, time: 10 });
  fx.update(sim, 1 / 60);
  const one = fx.flash;
  sim.events.push({ id: 2, type: "explosion", chainDepth: 6, x: 3, z: 0, time: 10 });
  fx.update(sim, 1 / 60);
  assert.ok(fx.flash > one && fx.flash <= IMPACT_FX.flashChainMax);
  // The same cue is never played twice; a new run starts clean.
  const n = kicks.length;
  fx.update(sim, 1 / 60);
  assert.equal(kicks.length, n);
  fx.update({ ...sim, impacts: [...sim.impacts], impactId: 3, events: [] }, 1 / 60);
  assert.equal(kicks.length, n, "a new sim: what was there is not replayed");
});

test("6th round: up on the elevated road the city's road points are still reachable (missions find their spots there too)", async () => {
  const { reachableSpots } = await import("../src/game/chaos-missions.js");
  let checked = 0;
  for (const [map, seed] of [["port", 13], ["downtown", 1], ["downtown", 4]]) {
    const s = make(map, seed);
    const nav = s.navigation, base = nav.baseNodeCount ?? nav.nodes.length;
    const decks = nav.nodes.filter((n) => n.id < base && n.level);
    if (!decks.length) continue;
    const ground = reachableSpots(s).length;
    assert.ok(ground > 20, `${map} ${seed}: ${ground} from the ground`);
    for (const n of decks.filter((_, i) => i % Math.max(1, Math.floor(decks.length / 6)) === 0)) {
      Object.assign(s.player, { x: n.x, z: n.z, level: 1, op: n.op ?? 0 });
      const up = reachableSpots(s);
      assert.ok(up.length > ground * 0.8, `${map} ${seed}: ${up.length} from the deck vs ${ground}`);
      assert.ok(up.every((q) => !nav.nodes[q.id].level), "ground points only");
      checked++;
    }
  }
  assert.ok(checked > 0, "an elevated road was tried");
});
