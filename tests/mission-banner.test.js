// CHAOS MODE mission banner queue (ui/mission-banner.js): order, timing
// and rapid transitions, driven by a fake sim (no DOM).
import test from "node:test";
import assert from "node:assert/strict";
import { BannerQueue, BANNER, rewardText } from "../src/ui/mission-banner.js";

function fakeSim() {
  const sim = { elapsed: 0, events: [], eventId: 0, maxHp: 100, chaosRun: { completed: 0, current: null, flash: null } };
  sim.start = (id, title) => {
    sim.chaosRun.current = { id, def: { title: () => title }, inst: {}, serial: (sim.chaosRun.current?.serial || 0) + 1 };
    sim.events.push({ id: ++sim.eventId, type: "chaosMission", phase: "start", mission: id, time: sim.elapsed });
  };
  sim.done = (reward, bonus = 300, streak = 1) => {
    sim.chaosRun.completed++;
    sim.chaosRun.flash = { reward, bonus, streak, at: sim.elapsed };
    sim.events.push({ id: ++sim.eventId, type: "chaosMission", phase: "done", mission: sim.chaosRun.current.id, reward: reward.kind, bonus, time: sim.elapsed });
  };
  return sim;
}
const run = (q, sim, until, dt = 1 / 60) => {
  const seen = [];
  for (; sim.elapsed < until - 1e-9; sim.elapsed += dt) {
    const c = q.update(sim);
    if (c?.fresh) seen.push({ kind: c.kind, title: c.title, sub: c.sub, extra: c.extra, at: +sim.elapsed.toFixed(3), len: +(c.until - c.from).toFixed(3) });
  }
  return seen;
};

test("mission banner: start card (name, place), clear card with the reward, then the next start", () => {
  const sim = fakeSim(), q = new BannerQueue();
  sim.start("police", "경찰차 3대 파괴");
  let seen = run(q, sim, BANNER.start + 0.5);
  assert.equal(seen.length, 1);
  assert.deepEqual([seen[0].kind, seen[0].title, seen[0].sub], ["start", "MISSION 01", "경찰차 3대 파괴"]);
  assert.equal(seen[0].len, BANNER.start);
  assert.equal(q.update(sim), null, "gone after its time");
  // Cleared, and (even if) the next mission started in the same step: the
  // clear card first, then the next start - never both at once.
  sim.done({ kind: "item", item: "shield", amount: 1 }, 300, 2);
  sim.start("lighthouse", "등대 무너뜨리기");
  seen = run(q, sim, 12);
  assert.deepEqual(seen.map((s) => s.kind), ["clear", "start"]);
  assert.deepEqual([seen[0].title, seen[0].sub, seen[0].extra], ["MISSION CLEAR!", "SHIELD +1", "BONUS +300 · STREAK ×2"]);
  assert.ok(Math.abs(seen[1].at - seen[0].at - BANNER.clear) < 0.05, "next announcement right after the clear");
  assert.equal(seen[1].title, "MISSION 02");
});

test("mission banner: rapid transitions never overlap or drop the latest mission", () => {
  const sim = fakeSim(), q = new BannerQueue();
  sim.start("a", "A");
  run(q, sim, 0.3);
  // A mission cleared 0.3 s in, the next cleared 0.1 s later, then C starts.
  sim.done({ kind: "score", score: 200 });
  sim.start("b", "B");
  run(q, sim, 0.4);
  sim.done({ kind: "heal", amount: 25 });
  sim.start("c", "C");
  const seen = run(q, sim, 8);
  const kinds = seen.map((s) => s.kind + ":" + (s.kind === "start" ? s.sub : s.sub));
  assert.deepEqual(kinds, ["clear:+200 PTS", "clear:HP +25%", "start:C"], "stale start B dropped, both clears shown, C announced");
  // One card at a time: each starts when the previous one ends.
  for (let i = 1; i < seen.length; i++) assert.ok(seen[i].at + 1e-6 >= seen[i - 1].at + Math.min(seen[i - 1].len, BANNER.min) - 0.02);
  assert.equal(seen.at(-1).title, "MISSION 03");
});

test("mission banner: a clear cuts a start card short (after the minimum) and the run reset clears it", () => {
  const sim = fakeSim(), q = new BannerQueue();
  sim.start("a", "A");
  run(q, sim, 0.2);
  sim.done({ kind: "item", item: "repair", amount: 1 });
  const seen = run(q, sim, 3);
  assert.equal(seen[0].kind, "clear");
  assert.ok(seen[0].at <= BANNER.min + 0.05, "clear shown as soon as the start card had its minimum time");
  const other = fakeSim();
  other.start("x", "X");
  assert.equal(q.update(other).sub, "X", "a new sim starts a fresh queue");
});

test("mission banner: reward text is the reward actually given", () => {
  const sim = { maxHp: 200 };
  assert.equal(rewardText(sim, { kind: "heal", amount: 50 }), "HP +25%");
  assert.equal(rewardText(sim, { kind: "score", score: 200 }), "+200 PTS");
  assert.equal(rewardText(sim, { kind: "exclusive", item: "bulldozer", amount: 1 }), "BULLDOZER +1");
  assert.equal(rewardText(sim, { kind: "repair", item: "repair", amount: 1 }), "REPAIR +1");
});
