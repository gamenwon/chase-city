// 9th round: CHAOS MODE is a 90 s survival run. No sub-missions (their code
// is kept, off by default), the police curve by time (3 -> 4 -> 5 + road
// blocks -> 6 + the boss -> 7, scaled to the run's length), SUPPLY at each
// new police level, CHAOS CLEAR at the end of the clock (a success with
// its bonus), the developer 60 / 90 / 120 s comparison, and the records.
import test from "node:test";
import assert from "node:assert/strict";
import { Simulation } from "../src/game/simulation.js";
import { mapGenerator } from "../src/world/maps.js";
import { random } from "../scripts/autoplay.js";
import { CHAOS_RUN, CHAOS_DEV, CHAOS_DESIGN_LENGTH, chaosStage, chaosLength, chaosRunView, chaosRunGuide } from "../src/game/chaos-run.js";
import { COINS } from "../src/game/coins.js";
import { DESTROYER } from "../src/game/destroyer.js";
import { objectiveView } from "../src/ui/objective.js";
import { MISSIONS } from "../src/game/missions.js";
import { Progress } from "../src/game/progress.js";

// 11th round (rewritten, not deleted): the user removed the forced 90 s
// clear - CHAOS MODE is the open run now (tests/r11-destruction-core.test.js).
// The 9th-round timed run is kept as the developer comparison
// (CHAOS_DEV.length 60 / 90 / 120), and these tests now check it there.
CHAOS_DEV.length = 90;

const make = (seed = 3, map = "downtown", vehicle = "starter") => {
  const s = new Simulation(mapGenerator(seed, map), { mission: "chaosMode", city: true, cityProfile: "mobile", cityGenerator: mapGenerator, random: random(seed), seed, stageMap: map, vehicle });
  s.start();
  return s;
};
// The car kept whole and free (the clock and the police are under test).
const keep = (s) => {
  if (s.health < 60) s.health = 100;
  s.arrest = 0;
};
function play(s, seconds, each = () => {}) {
  const end = s.elapsed + seconds;
  while (!s.result && s.elapsed < end - 1e-9) {
    keep(s);
    s.update(1 / 30, { left: Math.floor(s.elapsed / 2) % 2 === 0 });
    each(s);
  }
}
const withDev = (patch, fn) => {
  const before = { ...CHAOS_DEV };
  Object.assign(CHAOS_DEV, patch);
  try {
    return fn();
  } finally {
    Object.assign(CHAOS_DEV, before);
  }
};

test("design (developer 90 s comparison run): no sub-missions, five police stages at 0/20/40/60/80 s (3,4,5,6,7 cars), road blocks from 40 s, the boss from 60 s", () => {
  // (11th round: the release default is the open run, no clock.)
  assert.equal(CHAOS_RUN.length, 0);
  assert.equal(CHAOS_DESIGN_LENGTH, 90);
  assert.deepEqual([...CHAOS_RUN.lengths], [60, 90, 120]);
  assert.equal(CHAOS_RUN.missions, false);
  assert.equal(chaosLength(), 90);
  const S = CHAOS_RUN.stages;
  assert.deepEqual(S.map((q) => q.at), [0, 20, 40, 60, 80]);
  assert.deepEqual(S.map((q) => q.fleet), [3, 4, 5, 6, 7]);
  assert.deepEqual(S.map((q) => q.roadblocks), [false, false, true, true, true]);
  assert.deepEqual(S.map((q) => q.boss), [false, false, false, true, true]);
  // (Roadblocks follow the wanted level - simulation.js, from level 3.)
  for (const q of S) assert.equal(q.wanted >= 3, q.roadblocks, `stage at ${q.at}`);
  for (let i = 1; i < S.length; i++) {
    assert.ok(S[i].fleet > S[i - 1].fleet && S[i].wanted >= S[i - 1].wanted);
    assert.ok(S[i].respawn <= S[i - 1].respawn, "wrecked police come back sooner later on");
  }
  assert.ok(CHAOS_RUN.boss.health > 0 && CHAOS_RUN.boss.health < 1, "a lighter boss for a 30 s fight");
  // (11th round: the objective describes the open run - no 90 s.)
  assert.doesNotMatch(MISSIONS.chaosMode.objective, /90초/);
  assert.equal(MISSIONS.chaosMode.timeLimit, null, "the run's own clock: no timeout failure");
  assert.equal(COINS.chaosSurvival.pay.length, S.length);
  assert.ok(COINS.chaosClear > 0);
});

test("the curve scales with the run's length (developer 60 / 120 s); 0 = the design's own times", () => {
  const at = (L) => [0, 1, 2, 3, 4].map((i) => CHAOS_RUN.stages[i].at * (L / 90));
  for (const L of [60, 90, 120]) {
    const want = at(L);
    for (let i = 0; i < want.length; i++) {
      assert.equal(chaosStage(want[i] + 0.01, L).index, i, `${L} s: stage ${i + 1} from ${want[i].toFixed(1)} s`);
      if (i) assert.equal(chaosStage(want[i] - 0.05, L).index, i - 1);
    }
    assert.equal(chaosStage(L, L).index, 4);
  }
  assert.equal(chaosStage(85, 0).index, 4);
  assert.equal(chaosStage(30, 0).index, 1);
});

test("a real run: no sub-mission, no marker or guide; the HUD counts down with the police level; stages, SUPPLY, the boss, then CHAOS CLEAR at 90 s", () => {
  const s = make(3);
  const run = s.chaosRun;
  assert.equal(run.missions, false);
  assert.equal(run.length, 90);
  assert.equal(run.current, null);
  const v0 = objectiveView(s);
  assert.equal(v0.label, "CHAOS · 생존");
  assert.equal(v0.value, "01:30");
  assert.ok(v0.time && v0.time.total === 90 && v0.time.share === 1);
  assert.equal(v0.note, `POLICE LV 1 · ${CHAOS_RUN.stages[0].name}`);
  assert.equal(chaosRunGuide(s), null);
  let missions = 0, maxFleet = 0, bossAt = null;
  const items0 = s.slots.map((k) => s.items[k].count);
  play(s, 95, (s) => {
    if (s.chaosRun.current) missions++;
    if (chaosRunView(s).markers.length) missions++;
    maxFleet = Math.max(maxFleet, s.police.length);
    if (bossAt == null && s.destroyer && s.destroyer.state !== "wrecked") bossAt = s.elapsed;
    if (Math.abs(s.elapsed - 45) < 0.02) {
      const v = objectiveView(s);
      assert.equal(v.value, "00:45");
      assert.match(v.note, /POLICE LV 3/);
    }
  });
  assert.equal(missions, 0, "no sub-mission ever started");
  assert.equal(s.result, "success");
  assert.equal(s.mission.status, "completed");
  assert.ok(Math.abs(s.elapsed - 90) < 0.05, `cleared at ${s.elapsed}`);
  assert.equal(run.cleared, true);
  assert.deepEqual(run.stageLog.map((t) => Math.round(t)), [0, 20, 40, 60, 80]);
  assert.ok(maxFleet <= 7);
  // (The boss comes soon after its stage opens, with the CHAOS share.)
  assert.ok(bossAt != null && bossAt >= 60 + CHAOS_RUN.boss.delay - 0.05 && bossAt <= 60 + CHAOS_RUN.boss.delay + 3, `boss at ${bossAt}`);
  assert.equal(s.destroyer.maxHealth, DESTROYER.health * CHAOS_RUN.boss.health);
  // SUPPLY: one at each new police level (an item, or a repair when hurt).
  assert.equal(run.supplies, 4);
  assert.equal(Object.values(run.rewards).reduce((a, b) => a + b, 0), 4);
  assert.ok(s.chaos.feed.some((f) => f.kind === "supply") || run.supplies === 4);
  assert.ok(s.slots.every((k, i) => s.items[k].count <= Math.max(items0[i], 3)), "never past an item's cap");
  // The clear bonus, once.
  assert.equal(s.coinStats.clear, COINS.chaosClear);
  assert.ok(s.runCoins >= COINS.chaosClear);
});

test("wrecked or busted before the clock runs out ends the run as before (no clear, no bonus)", () => {
  const s = make(4);
  play(s, 30);
  assert.equal(s.result, null);
  s.health = 0;
  s.hp = 0;
  s.update(1 / 30, {});
  assert.equal(s.result, "destroyed");
  assert.equal(s.chaosRun.cleared, false);
  assert.ok(!s.coinStats.clear);
  // (A continue after it: the clock goes on from where it was.)
  assert.equal(s.revive(), true);
  play(s, 70);
  assert.equal(s.result, "success");
  assert.ok(Math.abs(s.elapsed - 90) < 0.05);
});

test("developer comparison: 60 s and 120 s runs clear at their own end with the curve scaled; 0 = no clock", () => {
  for (const L of [60, 120]) {
    withDev({ length: L }, () => {
      const s = make(5);
      assert.equal(s.chaosRun.length, L);
      play(s, L + 5);
      assert.equal(s.result, "success", `${L} s`);
      assert.ok(Math.abs(s.elapsed - L) < 0.05);
      const want = CHAOS_RUN.stages.map((q) => (q.at * L) / 90);
      s.chaosRun.stageLog.forEach((t, i) => assert.ok(Math.abs(t - want[i]) < 0.05, `${L} s stage ${i + 1} at ${t}`));
    });
  }
  withDev({ length: 0 }, () => {
    const s = make(5);
    play(s, 100);
    assert.equal(s.result, null, "no clock");
    // (11th round: no clock = the open run, its card shows WANTED.)
    assert.equal(s.chaosRun.open, true);
    assert.match(objectiveView(s).label, /^WANTED/);
  });
});

test("the preserved sub-missions still run when switched on (CHAOS_DEV.missions)", () => {
  withDev({ missions: true, length: 0 }, () => {
    const s = make(3);
    assert.equal(s.chaosRun.missions, true);
    assert.ok(s.chaosRun.current, "the first mission at once");
    assert.ok(objectiveView(s).value.includes("/"));
  });
  // (And a developer's first mission, even with them off.)
  withDev({ first: "police" }, () => {
    const s = make(3);
    assert.equal(s.chaosRun.current?.id, "police");
  });
});

test("records: a CHAOS CLEAR is kept with the best; older records load unchanged", () => {
  const store = new Map();
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
  {
    // (An 8th-round save: a CHAOS best with missions, no clear field.)
    const p0 = new Progress(storage);
    p0.recordChaos("downtown", "starter", { score: 5000, time: 180, missions: 3, combo: 9, police: 6, buildings: 2 });
    const old = JSON.parse(JSON.stringify(p0.chaosRecord("downtown")));
    assert.equal(old.cleared, undefined);
    const p = new Progress(storage);
    assert.deepEqual(p.chaosRecord("downtown"), old);
    p.recordChaos("downtown", "starter", { score: 7000, time: 90, missions: 0, combo: 12, police: 9, buildings: 1, cleared: true });
    assert.equal(p.chaosRecord("downtown").cleared, true);
    assert.equal(p.chaosRecord("downtown", "starter").score, 7000);
    assert.equal(p.data.chaos.downtown.clears, 1);
    assert.equal(p.data.chaos.downtown.plays, 2);
  }
});
