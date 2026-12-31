// The car licence's courses (game/license.js): every car's tasks, driven by
// good, slow and careless hands.
import test from "node:test";
import assert from "node:assert/strict";
import { PLAYER_LINEUP } from "../src/game/vehicles.js";
import { exclusiveFor } from "../src/game/abilities.js";
import { AREAS, COURSES, CAR_LICENSE, PACE, licenceView, courseTitles } from "../src/game/license.js";
import { make, steer, driver, play } from "./license-drive.mjs";

for (const v of PLAYER_LINEUP) {
  test(`the ${v} course: both areas in 25-60 s, every task the first time, no coins, nothing hurt, nothing left behind`, (t) => {
    const s = make(CAR_LICENSE, v);
    const seen = new Set();
    let low = 1;
    const time = play(s, (q) => (seen.add(licenceView(q).title), q.licence.tasks[q.licence.index].item !== "repair" && (low = Math.min(low, q.hp / q.maxHp)), driver(q)));
    t.diagnostic(`${time.toFixed(1)} s`);
    assert.equal(s.result, "success", `${JSON.stringify(s.licence.done)} ${s.licence.note}`);
    assert.equal(s.licence.retries, 0);
    assert.deepEqual([...seen], [...courseTitles(v, "driving"), ...courseTitles(v, "item")]);
    assert.ok(time >= 25 && time <= 60, `${time.toFixed(1)} s`);
    assert.equal(low, 1, "no damage");
    assert.equal(s.runCoins, 0);
    assert.equal(s.credits, 0);
    // The same simulation goes on to a normal game: as from new.
    s.reset("coinRush", v);
    assert.ok(s.police.length > 0 && s.police.every((c) => c.id < 700) && s.policeEnabled);
    assert.equal(s.heliEnabled, true);
    assert.deepEqual([s.cordonCooldownUntil, s.roadblockCooldownUntil, s.wrecks.length, s.noDamage], [0, 0, 0, false]);
    assert.ok(!s.licence || !s.mission.definition.licence);
  });
  test(`the ${v} course: slow and rough hands get through within 60 s`, (t) => {
    for (const [lag, slack] of [[0.2, 0.2], [0.3, 0.3], [0.4, 0.12]]) {
      const s = make(CAR_LICENSE, v);
      Object.assign(s, { lag, slack });
      const time = play(s, driver);
      t.diagnostic(`${lag} s behind: ${time.toFixed(1)} s, ${s.licence.retries} retries`);
      assert.equal(s.result, "success", `${lag}: ${s.licence.tasks[s.licence.index].id} ${s.licence.note}`);
      assert.ok(time <= 60 && s.licence.retries <= 4, `${time.toFixed(1)} s, ${s.licence.retries} retries`);
    }
  });
  test(`the ${v} ITEM tasks: not passed without the item`, () => {
    for (const i of [0, 1, 2]) {
      const s = make(CAR_LICENSE, v, 1, ["item"]);
      const id = s.licence.tasks[i].item;
      assert.equal(id, ["repair", "shield", exclusiveFor(v)][i]);
      play(s, (q) => ((q.noItems = q.licence.index === i), driver(q)), 30);
      assert.equal(s.result, null, id);
      assert.equal(s.licence.index, i, `${id}: still that task`);
      assert.equal(s.arrest, 0);
      s.noItems = false;
      play(s, driver, 60);
      assert.equal(s.result, "success", id);
    }
  });
}

test("what each car's own driving tasks ask for: done the wrong way, they are repeated", () => {
  // Each: the car, the task, a way of driving that misses its point.
  const wrong = [
    ["super", "speed", driver, (s) => { const p = s.player, v = Math.hypot(p.vx, p.vz); if (v > 20) (p.vx *= 20 / v), (p.vz *= 20 / v); }],
    ["mini", "gap", () => ({}), (s) => { s.player.x = Math.max(s.player.x, 1.6); }],
    ["monster", "climb", driver, (s) => { s.city.traffic = s.city.traffic.filter((c) => !c.spot?.licence); }],
    ["armored", "head", driver, (s) => { for (const c of s.police) Object.assign(c, { x: -36, z: -36, vx: 0, vz: 0 }); }],
    ["armored", "shove", driver, (s) => { if (s.wrecks.length) (s.wrecks = []), s.refreshNavigation(); }],
  ];
  for (const [v, id, hands, meddle] of wrong) {
    const s = make(CAR_LICENSE, v, 1, ["driving"]);
    for (let f = 0; f < 40 * 60 && !s.result && s.licence.retries < 2; f++) {
      const on = s.licence.tasks[s.licence.index].id === id;
      if (on && s.licence.phase === "run") meddle(s);
      s.update(1 / 60, on ? hands(s) : driver(s));
    }
    assert.equal(s.result, null, `${v} ${id}`);
    assert.equal(s.licence.tasks[s.licence.index].id, id);
    assert.equal(s.licence.retries, 2, `${v} ${id}: retried`);
    assert.ok(s.licence.st.cars.length + s.licence.st.blocks.length <= 12);
  }
});

test("a failed 'avoid' task gets easier each time, back to normal for the next one; its first try never is", () => {
  for (const v of ["starter", "super", "mini"]) {
    const s = make(CAR_LICENSE, v, 1, ["driving"]), gaps = [];
    const at = COURSES[v].driving.findIndex((t) => t.strict), task = COURSES[v].driving[at];
    let from = null;
    // (Straight on into the cars, every time.)
    play(s, (q) => {
      const st = q.licence.st;
      if (q.licence.index === at && st !== from) (from = st), gaps.push(Math.min(...st.cars.map((c) => Math.min(...task.route.map((g) => Math.hypot(c.x - g.x, c.z - g.z))))));
      if (q.licence.index !== at || q.licence.phase !== "run") return driver(q);
      const c = st.cars[0];
      return steer(q, c);
    }, 45);
    assert.ok(gaps.length >= 4, `${v}: ${gaps.length} tries`);
    const first = Math.min(...task.cars.map(([x, z]) => Math.min(...task.route.map((g) => Math.hypot(x - g.x, z - g.z)))));
    assert.equal(gaps[0], first);
    assert.ok(gaps[1] > gaps[0] + 0.3 && gaps[2] > gaps[1] + 0.3 && gaps[3] > gaps[2] + 0.3, gaps.join());
  }
});

test("one area alone; a failed task starts again at once, only that one", () => {
  const s = make(CAR_LICENSE, "starter", 1, ["driving"]);
  assert.equal(s.licence.tasks.length, 3);
  // Straight ahead into the parked cars / past the arrows: the 2nd task fails.
  // (Two failed tries: from then on the gaps are wide enough for anyone.)
  while (s.licence.retries < 2 && !s.result && s.elapsed < 60) s.update(1 / 60, s.licence.index === 1 ? {} : driver(s));
  assert.equal(s.result, null);
  assert.equal(s.licence.index, 1, "still the same task");
  assert.equal(s.licence.retries, 2);
  assert.ok(s.elapsed < 30, "each at once");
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

test("every car has its own course of three and three; REPAIR, SHIELD, then its own item", () => {
  assert.deepEqual(Object.keys(COURSES), [...PLAYER_LINEUP]);
  for (const v of PLAYER_LINEUP) {
    for (const a of AREAS) assert.equal(courseTitles(v, a).length, 3);
    assert.deepEqual(COURSES[v].item.map((t) => t.item), ["repair", "shield", exclusiveFor(v)]);
    assert.ok([...COURSES[v].driving, ...COURSES[v].item].every((t) => t.text && t.start));
  }
  // (No driving line is said twice: each is about that car.)
  const lines = PLAYER_LINEUP.flatMap((v) => COURSES[v].driving.map((t) => t.text));
  assert.equal(new Set(lines).size, lines.length);
});
