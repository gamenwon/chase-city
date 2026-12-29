// 9th round (gameplay rebalance): CARGO RUN and ESCAPE as short runs.
//   CARGO RUN  two packages, one to each destination, placed by route
//              length; the second delivery is the clear; 90 s.
//   ESCAPE     45 s survival while the police build up, then the gate -
//              chosen then by route length from the car - and out through
//              it inside 90 s.
// Both: the reward on every clear (no minimum time, not first-clear-only);
// the HUD card says the goal, the phase and the time left.
import test from "node:test";
import assert from "node:assert/strict";
import { Simulation } from "../src/game/simulation.js";
import { mapGenerator } from "../src/world/maps.js";
import { random } from "../scripts/autoplay.js";
import { MISSIONS, CARGO, ESCAPE } from "../src/game/missions.js";
import { escapeFleet, fleetAt, pickGate, gateRun, crossedExit } from "../src/game/escape.js";
import { objectiveView } from "../src/ui/objective.js";
import { destroyerEnabled } from "../src/game/destroyer.js";

const make = (mission, map = "downtown", seed = 3, extra = {}) => {
  const s = new Simulation(mapGenerator(seed, map), { mission, city: true, cityProfile: "mobile", cityGenerator: mapGenerator, random: random(seed), seed, stageMap: map, vehicle: "starter", ...extra });
  s.start();
  return s;
};
const quiet = (s) => {
  s.police = [];
  s.policeEnabled = false;
  s.destroyer = null;
  s.destroyerDueAt = Infinity;
};
const put = (s, x, z, y = 0) => Object.assign(s.player, { x, z, y, vx: 0, vz: 0, speed: 0, level: 0 });
// Out through the open gate, as the mission test drivers do.
function driveOut(s) {
  const e = s.escape.exit, g = e.gate ?? 140;
  put(s, e.dx * (g - 2) + (e.dx ? 0 : e.x), e.dz * (g - 2) + (e.dz ? 0 : e.z));
  s.previousPlayer = { x: s.player.x, z: s.player.z };
  Object.assign(s.player, { angle: Math.atan2(-e.dx, -e.dz), vx: e.dx * 20, vz: e.dz * 20, speed: 20 });
  for (let f = 0; f < 30 && !s.result; f++) s.update(1 / 60, {});
}

test("ESCAPE rules: 90 s clock, the gate opens at 45 s, timeout fails (continue allowed), reward on the entry", () => {
  const d = MISSIONS.survival60;
  assert.equal(ESCAPE.time, 90);
  assert.equal(ESCAPE.survive, 45);
  assert.equal(d.timeLimit, 90);
  assert.equal(d.target, 45);
  assert.equal(d.durationClass, "short");
  assert.ok(d.failOn.includes("timeout") && d.continueOn.includes("timeout"));
  assert.equal(d.reward.amount, ESCAPE.reward);
  assert.match(d.objective, /45초/);
  assert.match(d.objective, /90초/);
});

test("ESCAPE police build up through the survival and again at the gate: 3 -> 4 -> 5 -> 6 at the gate -> 7; never down", () => {
  assert.deepEqual([0, 14.9, 15, 30, 44.9, 45, 60, 89].map(escapeFleet), [3, 3, 4, 5, 5, 6, 7, 7]);
  for (let t = 1; t < 90; t++) assert.ok(escapeFleet(t) >= escapeFleet(t - 1));
  for (const map of ["downtown", "port"]) {
    const s = make("survival60", map);
    assert.equal(s.police.length, ESCAPE.police, `${map}: police at the start`);
    assert.equal(s.pressure.fleet, 3);
    assert.equal(destroyerEnabled(s), false, "no boss truck in ESCAPE (as in RC1)");
    s.destroyerOption = true;
    assert.equal(destroyerEnabled(s), true, "unless the game's boss setting is on (as in RC1)");
    s.destroyerOption = false;
    s.elapsed = 31;
    s.update(1 / 60, {});
    assert.equal(s.pressure.fleet, 5);
  }
});

test("ESCAPE gate: shut for 45 s; opens then, a gate whose run from the car is inside the band where one is; through it = success", () => {
  let inBand = 0, n = 0;
  for (const map of ["downtown", "port"])
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const s = make("survival60", map, seed);
      quiet(s);
      // A place in the town the car is at when the survival ends.
      const nodes = s.navigation.nodes.filter((q) => !q.level && Math.abs(q.x) < 80 && Math.abs(q.z) < 80);
      const at = nodes[(seed * 37) % nodes.length];
      s.elapsed = 44.5;
      put(s, at.x, at.z);
      s.update(1 / 60, {});
      assert.equal(s.escape.phase, "locked", `${map} ${seed}: shut before 45 s`);
      s.elapsed = 45;
      put(s, at.x, at.z);
      s.update(1 / 60, {});
      assert.equal(s.escape.phase, "open", `${map} ${seed}: open at 45 s`);
      assert.equal(s.mission.status, "escape");
      const e = s.escape.exit;
      assert.ok((s.layout.exits || []).some((x) => x.id === e.id), "one of the map's gates");
      assert.equal(s.lastExitId, e.id);
      n++;
      const runs = s.layout.exits.map((x) => gateRun(s.navigation, at, x)).filter(Number.isFinite);
      if (s.escape.run >= ESCAPE.gate.min && s.escape.run <= ESCAPE.gate.max) inBand++;
      // (None in the band from here: the one nearest the ideal run.)
      else assert.ok(runs.every((r) => (r >= ESCAPE.gate.min && r <= ESCAPE.gate.max ? false : Math.abs(r - ESCAPE.gate.ideal) >= Math.abs(s.escape.run - ESCAPE.gate.ideal) - 2)), `${map} ${seed}: ${s.escape.run} of ${runs.map(Math.round)}`);
      // The run recorded is the real one from where the car was.
      assert.ok(Math.abs(s.escape.run - gateRun(s.navigation, at, e)) < 2, `${map} ${seed}: run ${s.escape.run}`);
      // The HUD: ESCAPE and the gate by name, the clock still on.
      const v = objectiveView(s);
      assert.equal(v.label, "ESCAPE");
      assert.equal(v.value, e.name);
      assert.ok(v.time && v.time.total === 90 && v.time.left < 46);
      assert.match(MISSIONS.survival60.hud(s), new RegExp(`탈출 · ${e.name} · 남은 \\d+초`));
      driveOut(s);
      assert.equal(s.result, "success", `${map} ${seed}`);
      assert.equal(s.credits, ESCAPE.reward);
    }
  assert.ok(inBand >= n * 0.5, `${inBand}/${n} gates inside the band`);
});

test("ESCAPE gate choice: inside the band at random, else the nearest to the ideal run", () => {
  const s = make("survival60", "downtown", 2);
  const runs = (s.layout.exits || []).map((e) => gateRun(s.navigation, s.player, e));
  const picks = new Set();
  for (let r = 1; r <= 30; r++) picks.add(pickGate(s, s.player, random(r)).exit.id);
  const inBand = s.layout.exits.filter((e, i) => runs[i] >= ESCAPE.gate.min && runs[i] <= ESCAPE.gate.max).map((e) => e.id);
  if (inBand.length) assert.deepEqual([...picks].sort(), [...inBand].sort());
  else assert.equal(picks.size, 1);
});

test("ESCAPE: the clock runs out = timeout (gate open but not through it); HUD before the gate counts the survival and the time", () => {
  const s = make("survival60", "port", 2);
  quiet(s);
  s.elapsed = 10;
  s.update(1 / 60, {});
  const v = objectiveView(s);
  assert.equal(v.label, "생존");
  assert.equal(v.value, "10 / 45초");
  assert.ok(v.time && v.time.total === 90);
  assert.match(v.note, /45초/);
  assert.match(MISSIONS.survival60.hud(s), /생존 10 \/ 45초 · 남은 80초/);
  s.elapsed = 50;
  s.update(1 / 60, {});
  assert.equal(s.escape.phase, "open");
  s.elapsed = 89.99;
  s.update(1 / 60, {});
  assert.equal(s.escape.phase, "open");
  assert.equal(s.result, "timeout");
});

test("CARGO RUN rules: two packages, 90 s, its own police schedule with the boss truck, reward on every clear however fast", () => {
  assert.equal(CARGO.count, 2);
  assert.equal(CARGO.time, 90);
  const d = MISSIONS.cargoRun;
  assert.equal(d.timeLimit, 90);
  assert.equal(d.target, 2);
  assert.equal(d.reward.amount, CARGO.reward);
  assert.match(d.objective, /2개/);
  assert.ok(!/탈출 게이트/.test(d.objective) && !/탈출 게이트/.test(d.objectives.downtown), "no escape stage in the text");
  assert.deepEqual([0, 20, 40, 60, 89].map((t) => fleetAt(CARGO.fleet, t)), [3, 4, 5, 6, 6]);
  for (const map of ["downtown", "port"]) {
    // Twice in a row (a retry): the full reward both times, at 1 s in.
    for (let run = 0; run < 2; run++) {
      const s = make("cargoRun", map, 4 + run);
      assert.equal(s.police.length, CARGO.police);
      assert.ok(destroyerEnabled(s), "the boss truck still comes");
      quiet(s);
      s.elapsed = 1;
      const pk = s.pickups.filter((q) => q.cargo);
      assert.equal(pk.length, 2);
      assert.equal(objectiveView(s).value, "0 / 2");
      for (const q of pk) {
        put(s, q.x, q.z);
        s.update(1 / 60, {});
        assert.equal(s.cargo.carried[0], q);
        const z = s.cargo.zones[q.ship];
        put(s, z.x, z.z, z.y);
        s.update(1 / 60, {});
      }
      assert.equal(s.result, "success", `${map} run ${run}`);
      assert.equal(s.credits, CARGO.reward);
      assert.equal(s.escape.phase, "locked");
    }
  }
});

test("CARGO RUN: the clock runs out with one delivered = timeout", () => {
  const s = make("cargoRun", "downtown", 2);
  quiet(s);
  const q = s.pickups.find((x) => x.cargo);
  put(s, q.x, q.z);
  s.update(1 / 60, {});
  const z = s.cargo.zones[q.ship];
  put(s, z.x, z.z);
  s.update(1 / 60, {});
  assert.equal(s.cargo.delivered, 1);
  assert.equal(objectiveView(s).value, "1 / 2");
  s.elapsed = 89.99;
  s.update(1 / 60, {});
  assert.equal(s.result, "timeout");
});

test("ESCAPE gate line: crossing the open gate's line is the exit test the mission uses", () => {
  const s = make("survival60", "downtown", 1);
  quiet(s);
  s.elapsed = 45;
  s.update(1 / 60, {});
  const e = s.escape.exit, g = e.gate ?? 140;
  const at = (f) => ({ x: e.dx ? e.dx * f : e.x, z: e.dz ? e.dz * f : e.z });
  assert.equal(crossedExit(at(g - 1), at(g + 1), e), true);
  assert.equal(crossedExit(at(g - 3), at(g - 1), e), false);
});
