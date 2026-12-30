// 11th round measurement helpers (scripts/r11-metrics.mjs): statistics,
// outcome words, WANTED tracking, the open-run bot policies, item sources
// and the payout invariants. Pure functions, no game code.
import test from "node:test";
import assert from "node:assert/strict";
import {
  mean, median, quantile, wilson, meanCI, bootstrapCI, pooledRate, histogram,
  classifyOutcome, createWantedTrack, trackWanted, levelDrops,
  policyDecision, policyOf, POLICY_DEFAULTS, itemSources, payoutViolations, heldLevelFromLog,
} from "../scripts/r11-metrics.mjs";

test("basic statistics", () => {
  assert.equal(mean([1, 2, 3, 6]), 3);
  assert.equal(mean([]), null);
  assert.equal(median([5, 1, 3]), 3);
  assert.equal(median([4, 1, 3, 2]), 2.5);
  assert.equal(quantile([0, 10], 0.25), 2.5);
  const [lo, hi] = wilson(8, 10);
  assert.ok(lo > 0.47 && lo < 0.5 && hi > 0.94 && hi < 0.96);
  assert.deepEqual(wilson(0, 0), [0, 0]);
  const ci = meanCI([10, 12, 14]);
  assert.equal(ci.mean, 12);
  assert.ok(ci.lo < 12 && ci.hi > 12 && Math.abs(12 - ci.lo - (ci.hi - 12)) < 1e-9);
});

test("bootstrap intervals are deterministic and bracket the value", () => {
  const a = Array.from({ length: 40 }, (_, i) => (i * 37) % 100);
  const x = bootstrapCI(a), y = bootstrapCI(a);
  assert.deepEqual(x, y);
  assert.ok(x.lo <= x.value && x.value <= x.hi);
  const rows = [{ n: 10, m: 2 }, { n: 0, m: 1 }, { n: 6, m: 3 }];
  const r = pooledRate(rows, (q) => q.n, (q) => q.m);
  assert.equal(r.value, 16 / 6);
  assert.ok(r.lo <= r.value && r.value <= r.hi);
});

test("histogram puts values in [from, to) and the overflow in the last bin", () => {
  const h = histogram([0, 29.9, 30, 89, 90, 500], [0, 30, 90, 300]);
  assert.deepEqual(h.map((b) => b.n), [2, 2, 1, 1]);
});

test("outcome words for both CHAOS designs", () => {
  assert.equal(classifyOutcome({ result: "success" }), "clear");
  assert.equal(classifyOutcome({ result: "success", open: true }), "escaped");
  assert.equal(classifyOutcome({ result: "success", escapedAt: 71 }), "escaped");
  assert.equal(classifyOutcome({ result: "arrested", open: true }), "busted");
  assert.equal(classifyOutcome({ result: "destroyed" }), "wrecked");
  assert.equal(classifyOutcome({ result: null, open: true }), "capped");
  assert.equal(classifyOutcome({ result: "cut" }), "capped");
  assert.equal(classifyOutcome({ result: null, payoutOutcome: "escaped" }), "escaped");
});

test("WANTED track: 10 s bins, rises, drops and first times", () => {
  const t = createWantedTrack(10);
  const dt = 0.5;
  const level = (time) => (time < 12 ? 1 : time < 25 ? 3 : time < 31 ? 2 : 4);
  for (let time = dt; time <= 40 + 1e-9; time += dt) trackWanted(t, time, level(time), dt, time);
  assert.equal(t.bins.length, 4);
  assert.deepEqual(t.bins.map((b) => b.lvl), [1, 3, 2, 4]);
  assert.deepEqual(t.bins.map((b) => b.max), [1, 3, 3, 4]);
  assert.equal(t.drops, 1);
  assert.equal(t.rises, 2);
  assert.equal(t.firstAt[2], 12); // (skipped levels count as reached)
  assert.equal(t.firstAt[3], 12);
  assert.equal(t.firstAt[4], 31);
  assert.deepEqual(levelDrops([{ at: 0, level: 1 }, { at: 5, level: 3 }, { at: 9, level: 2 }, { at: 11, level: 1 }]), [{ at: 9, from: 3, to: 2 }, { at: 11, from: 2, to: 1 }]);
});

test("open-run policies", () => {
  const P = POLICY_DEFAULTS;
  const st = (o) => ({ gateOpen: false, gateAt: null, elapsed: 50, level: 2, hpShare: 1, ...o });
  assert.equal(policyDecision("escape", st()).action, "roam");
  assert.equal(policyDecision("escape", st({ gateOpen: true, gateAt: 50 })).action, "escape");
  // greedy: keeps going until level, HP or budget
  assert.equal(policyDecision("greedy", st({ gateOpen: true, gateAt: 40 })).action, "roam");
  assert.equal(policyDecision("greedy", st({ gateOpen: true, gateAt: 40, level: P.greedyLevel })).action, "escape");
  assert.equal(policyDecision("greedy", st({ gateOpen: true, gateAt: 40, hpShare: 0.2 })).action, "escape");
  assert.equal(policyDecision("greedy", st({ gateOpen: true, gateAt: 40, elapsed: 40 + P.greedyBudget })).action, "escape");
  // a decision once taken stays (the level may drop on the way)
  assert.equal(policyDecision("greedy", st({ gateOpen: true, gateAt: 40, committed: true })).action, "escape");
  assert.equal(policyDecision("stay", st({ gateOpen: true, gateAt: 0, elapsed: 999, level: 5 })).action, "roam");
  const pump = policyDecision("pump", st({ gateOpen: true, gateAt: 40 }));
  assert.equal(pump.action, "local");
  assert.equal(pump.center, "gate");
  assert.equal(policyDecision("pump", st({ gateOpen: true, gateAt: 40, level: 5 })).action, "escape");
  assert.equal(policyDecision("pumphold", st({ gateOpen: true, gateAt: 40, level: 5, highSince: 49 })).action, "local");
  assert.equal(policyDecision("pumphold", st({ gateOpen: true, gateAt: 40, level: 5, highSince: 50 - P.pumpHold })).action, "escape");
  assert.equal(policyDecision("pumphold", st({ gateOpen: true, gateAt: 40, level: 4 })).action, "local");
  assert.equal(policyDecision("farm", st({ gateOpen: true, gateAt: 10 })).center, "start");
  assert.equal(policyDecision("farm", st({ gateOpen: true, gateAt: 10, elapsed: P.farmBudget })).action, "escape");
  assert.equal(policyDecision("farm", st({ gateOpen: false, elapsed: P.farmBudget + 5 })).action, "local");
  assert.equal(policyDecision("idle", st()).action, "idle");
  assert.equal(policyOf("smart+noitem+greedy"), "greedy");
  assert.equal(policyOf("smart"), null);
  assert.equal(policyOf("smart+wall+look"), null);
  assert.equal(policyOf("idle"), "idle");
});

test("item grants by source", () => {
  assert.deepEqual(itemSources([{ source: "pickup" }, { source: "supply", amount: 2 }, { source: "pickup" }, {}]), { pickup: 2, supply: 2, unknown: 1 });
});

test("payout invariants", () => {
  const rule = { multipliers: [1, 1.2, 1.5, 2, 3], bonusBase: 250, escape: 30, share: 0.6 };
  const ok = { outcome: "escaped", base: 200, level: 3, multiplier: 1.5, bonus: 130, share: 1, kept: 200, total: 330 };
  assert.deepEqual(payoutViolations(ok, { outcome: "escaped", paid: 330, runCoins: 200, rule, heldLevel: 3 }), []);
  assert.ok(payoutViolations(ok, { heldLevel: 4 }).some((v) => v.includes("held level")));
  assert.ok(payoutViolations({ ...ok, level: 4 }).some((v) => v.includes("level 4")));
  assert.ok(payoutViolations({ ...ok, total: 331 }).some((v) => v.includes("total")));
  assert.ok(payoutViolations(ok, { paid: 250 }).some((v) => v.includes("paid")));
  assert.ok(payoutViolations(ok, { runCoins: 210 }).some((v) => v.includes("run coins")));
  assert.ok(payoutViolations({ ...ok, bonus: 140, total: 340 }, { rule }).some((v) => v.includes("bonus 140")));
  // (the multiplier applies to at most bonusBase of the base)
  const big = { outcome: "escaped", base: 1000, level: 5, multiplier: 3, bonus: 530, share: 1, kept: 1000, total: 1530 };
  assert.deepEqual(payoutViolations(big, { rule }), []);
  const fail = { outcome: "busted", base: 200, level: 4, multiplier: 0, bonus: 0, share: 0.6, kept: 120, total: 120 };
  assert.deepEqual(payoutViolations(fail, { outcome: "busted", rule }), []);
  assert.ok(payoutViolations({ ...fail, bonus: 10, total: 130 }).some((v) => v.includes("bonus")));
  assert.ok(payoutViolations({ ...fail, kept: 130, total: 130 }).some((v) => v.includes("round(base")));
  assert.ok(payoutViolations({ ...fail, kept: 250, total: 250, share: 1.25 }).some((v) => v.includes("kept 250 > base")));
  assert.ok(payoutViolations(fail, { outcome: "escaped" }).some((v) => v.includes("outcome")));
  assert.deepEqual(payoutViolations(null), ["no payout"]);
  assert.ok(payoutViolations({ ...fail, kept: 1.5 }).some((v) => v.includes("integer")));
});

test("held level from the level log", () => {
  const log = [{ at: 0, level: 1 }, { at: 30, level: 2 }, { at: 50, level: 3 }, { at: 62, level: 4 }];
  assert.equal(heldLevelFromLog(log, 70, 15), 3); // 4 only since 62: the lowest over 55-70 is 3
  assert.equal(heldLevelFromLog(log, 80, 15), 4);
  assert.equal(heldLevelFromLog(log, 40, 15), 1); // at 25 it was 1
  assert.equal(heldLevelFromLog([{ at: 0, level: 3 }, { at: 60, level: 2 }, { at: 65, level: 3 }], 70, 15), 2);
  assert.equal(heldLevelFromLog([], 10, 5), null);
});
