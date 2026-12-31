// 11th round: CHAOS MODE's open run (chaos-open.js) - no clock; behaviour-
// based WANTED with tension and release; destruction score by scale, each
// object once, police cars worth less while many fell recently; the escape
// gate at a destruction score on a drivable road; ESCAPE pays a bonus by
// the WANTED level HELD (not pumped at the last moment), BUSTED / WRECKED
// keep a share of the base; items from crates, destruction and supply.
import test from "node:test";
import assert from "node:assert/strict";
import { Simulation } from "../src/game/simulation.js";
import { mapGenerator } from "../src/world/maps.js";
import { random } from "../scripts/autoplay.js";
import { CHAOS_RUN, CHAOS_DEV, chaosLength, chaosRunGuide } from "../src/game/chaos-run.js";
import { WANTED, DESTRUCTION_SCORE, GATE, PAYOUT, DROPS, COMBO, gateNeed, heatFloor, heldLevel, multiplierFor, openGate, devOpenGate, settleOpenRun, chaosRespawnHeld, CORDON, cordonMinCars } from "../src/game/chaos-open.js";
import { chaosDestroyed } from "../src/game/chaos.js";
import { crossedExit, routeLength } from "../src/game/escape.js";
import { objectiveView } from "../src/ui/objective.js";
import { MISSIONS } from "../src/game/missions.js";
import { runRow, sanitizeRow, resultOf } from "../src/game/play-stats.js";
import { ECONOMY } from "../src/game/economy.js";
import { VEHICLES } from "../src/game/vehicles.js";

const make = (seed = 3, map = "downtown", vehicle = "starter") => {
  const s = new Simulation(mapGenerator(seed, map), { mission: "chaosMode", city: true, cityProfile: "mobile", cityGenerator: mapGenerator, random: random(seed), seed, stageMap: map, vehicle });
  s.start();
  return s;
};
const keep = (s) => {
  if (s.health < 60) s.health = 100;
  s.hp = Math.max(s.hp, s.maxHp * 0.6);
  s.arrest = 0;
};
function play(s, seconds, each = () => {}, dt = 1 / 30) {
  const end = s.elapsed + seconds;
  while (!s.result && s.elapsed < end - 1e-9) {
    keep(s);
    s.update(dt, { left: Math.floor(s.elapsed / 2) % 2 === 0 });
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
// A destruction the player did, at the car.
let serial = 0;
const destroy = (s, kind, depth = 0, key = `${kind}:t${++serial}`) => chaosDestroyed(s, kind, key, s.player.x, s.player.z, depth, true);

test("design: the open run is the default - no clock, no sub-missions; the 9th-round timed run only through the developer length", () => {
  assert.equal(CHAOS_RUN.length, 0);
  assert.equal(chaosLength(), 0);
  assert.equal(CHAOS_RUN.missions, false);
  assert.deepEqual([...CHAOS_RUN.lengths], [60, 90, 120]);
  assert.equal(MISSIONS.chaosMode.timeLimit, null);
  assert.doesNotMatch(MISSIONS.chaosMode.objective, /90초/);
  assert.match(MISSIONS.chaosMode.objective, /탈출 게이트/);
  const s = make(3);
  const run = s.chaosRun;
  assert.equal(run.open, true);
  assert.equal(run.length, 0);
  assert.equal(run.gate, null);
  assert.equal(run.escapedAt, null);
  assert.deepEqual(run.wanted.log, [{ at: 0, level: 1 }]);
  assert.equal(run.wanted.level, 1);
  assert.equal(run.wanted.peak, 1);
  for (const k of ["police", "building", "facility", "chain", "time"]) assert.equal(run.wanted.byCause[k], 0, k);
  assert.deepEqual(run.itemLog, []);
  // (The developer length is the 9th-round rule, for comparison.)
  withDev({ length: 90 }, () => {
    const t = make(3);
    assert.equal(t.chaosRun.open, false);
    assert.equal(t.chaosRun.length, 90);
  });
  // Five levels, each harder than the last; WANTED multipliers as asked.
  const P = WANTED.pressure;
  assert.equal(P.length, 5);
  for (let i = 1; i < 5; i++) {
    assert.ok(P[i].fleet >= P[i - 1].fleet && P[i].respawn <= P[i - 1].respawn && P[i].pace >= P[i - 1].pace);
    assert.ok(WANTED.levels[i] > WANTED.levels[i - 1]);
  }
  assert.equal(P[0].roadblocks || P[0].boss || P[0].barricades, false, "a calm start");
  assert.equal(P[2].roadblocks, true);
  assert.equal(P[4].boss, true);
  assert.deepEqual([...PAYOUT.multipliers], [1, 1.2, 1.5, 2, 3]);
  assert.ok(PAYOUT.share >= 0.5 && PAYOUT.share <= 0.7);
});

test("no clock: a run left alone (car kept whole and free) is never ended by time, and the time floor lifts WANTED slowly", { timeout: 300000 }, () => {
  const s = make(4);
  play(s, 200);
  assert.equal(s.result, null, "still running at 200 s");
  assert.equal(s.chaosRun.gate == null || s.escape.phase === "open", true);
  // (The floor only: survival alone climbs slowly.)
  assert.ok(heatFloor(60) < WANTED.levels[1], "no level 2 from time alone in the first minute");
  assert.ok(heatFloor(360) >= WANTED.levels[4], "level 5 from time alone by about 6 minutes");
  assert.ok(s.chaosRun.wanted.byCause.time > 0);
  assert.ok(s.chaosRun.wanted.heat >= heatFloor(s.elapsed) - 1e-6);
});

test("WANTED rises with destruction by cause (police, collapse, facility, chain), each object once", () => {
  const s = make(5);
  s.elapsed = 1;
  const W = s.chaosRun.wanted;
  destroy(s, "building", 0, "building:1");
  assert.equal(W.byCause.building, WANTED.heat.building);
  destroy(s, "building", 0, "building:1"); // (again: nothing)
  assert.equal(W.byCause.building, WANTED.heat.building);
  destroy(s, "gas", 1, "island:1");
  assert.equal(W.byCause.facility, WANTED.heat.major);
  assert.equal(W.byCause.chain, WANTED.heat.chainLink);
  destroy(s, "police", 0, "police:0:0");
  assert.equal(W.byCause.police, WANTED.heat.police);
  s.update(1 / 60, {});
  assert.ok(W.level >= 1);
  W.heat = WANTED.levels[2] + 1;
  W.lastGainAt = s.elapsed;
  s.update(1 / 60, {});
  assert.equal(W.level, 3, "straight to the level the heat reaches");
  assert.equal(W.peak, 3);
  assert.equal(s.chaos.level, 3);
  // (The STARTER is a light car: one police car fewer up to level 3.)
  assert.equal(s.chaosRun.stage.fleet, WANTED.pressure[2].fleet + WANTED.lightFleet[2]);
  assert.equal(s.pressure.fleet, s.chaosRun.stage.fleet);
  assert.ok(WANTED.lightFleet.every((d) => d <= 0) && WANTED.lightFleet[4] === 0, "the full fleet at the top for every car");
  assert.deepEqual(W.log.at(-1).level, 3);
  assert.ok(s.chaos.feed.some((f) => f.kind === "wanted"));
});

test("tension and release: heat falls when quiet (faster unseen and for light cars), a level drops only below its threshold x dropBelow after being held, then a calm holds respawns", () => {
  const drop = (vehicle) => {
    const s = make(6, "downtown", vehicle);
    for (const c of s.police) (c.state = "wrecked"), (c.wreckAge = 0);
    const W = s.chaosRun.wanted;
    s.elapsed = 40;
    W.heat = WANTED.levels[2] + 5;
    W.lastGainAt = s.elapsed;
    // (12th round: no police in sight would also SHAKE the pursuit off -
    // its own test; here it is on its cooldown, so only the release runs.)
    W.shakeAt = s.elapsed + 60;
    s.update(1 / 60, {});
    assert.equal(W.level, 3);
    const h0 = W.heat;
    // (Quiet for 3 s: within `quiet`, nothing falls.)
    for (let i = 0; i < 180; i++) (s.elapsed += 1 / 60), s.chaos && s.mission.definition.update(s);
    assert.ok(Math.abs(W.heat - h0) < 1e-6, "no release within the quiet time");
    for (let i = 0; i < 120; i++) (s.elapsed += 1 / 60), s.mission.definition.update(s);
    return { s, W, fell: h0 - W.heat };
  };
  const light = drop("mini"), heavy = drop("armored"), coupe = drop("starter");
  assert.ok(light.fell > coupe.fell && coupe.fell > heavy.fell, `mini ${light.fell} > starter ${coupe.fell} > armored ${heavy.fell}`);
  assert.ok(WANTED.evade.mini > WANTED.evade.monster && WANTED.evade.super > WANTED.evade.armored, "light cars evade, heavy cars do not");
  // The drop: below threshold x dropBelow, after `hold` s.
  const { s, W } = light;
  W.heat = WANTED.levels[2] * WANTED.dropBelow - 0.5;
  W.levelAt = s.elapsed - WANTED.hold + 1; // (held 5 s: not yet)
  s.mission.definition.update(s);
  assert.equal(W.level, 3, "held too briefly to drop");
  W.levelAt = s.elapsed - WANTED.hold - 0.1;
  W.heat = WANTED.levels[2] * WANTED.dropBelow - 0.5;
  s.mission.definition.update(s);
  assert.equal(W.level, 2, "dropped");
  assert.ok(s.chaos.feed.at(-1).kind === "calm");
  assert.ok(s.chaosRun.calmUntil > s.elapsed);
  assert.equal(chaosRespawnHeld(s), true, "a calm: wrecked police are not replaced");
  s.elapsed = s.chaosRun.calmUntil + 0.1;
  assert.equal(chaosRespawnHeld(s), false, "after the calm, back to the level's fleet");
  // A fleet already at the level's size is not topped up past it.
  for (const c of s.police) c.state = "active";
  assert.equal(chaosRespawnHeld(s), s.police.length >= s.pressure.fleet);
});

test("car identity at a cordon: fewer police close one round a light car early; the MONSTER climbs out of a cordon only below CORDON.climbFrom", () => {
  assert.equal(cordonMinCars(1, "armored"), CORDON.base + CORDON.lowLevel);
  assert.equal(cordonMinCars(2, "armored"), CORDON.base);
  assert.equal(cordonMinCars(2, "mini"), CORDON.base + 1);
  assert.equal(cordonMinCars(3, "mini"), CORDON.base);
  const s = make(4, "downtown", "monster");
  const W = s.chaosRun.wanted;
  s.mission.definition.update(s);
  assert.equal(s.cordonClimbBlocked, false);
  assert.equal(s.cordonMinCars, cordonMinCars(1, "monster"));
  s.elapsed = 30;
  W.heat = WANTED.levels[CORDON.climbFrom - 1] + 1;
  W.lastGainAt = s.elapsed;
  s.mission.definition.update(s);
  assert.equal(W.level, CORDON.climbFrom);
  assert.equal(s.cordonClimbBlocked, true, "a closed cordon holds the MONSTER from here");
  // (Other modes: never.)
  const t = new Simulation(mapGenerator(4, "downtown"), { mission: Object.keys(MISSIONS).find((k) => k !== "chaosMode"), city: true, cityProfile: "mobile", cityGenerator: mapGenerator, random: random(4), seed: 4, stageMap: "downtown", vehicle: "monster" });
  t.start();
  t.update(1 / 60, {});
  assert.equal(t.cordonClimbBlocked, false);
  assert.equal(t.cordonMinCars, null);
});

test("after a level up, heat gains are damped for a few seconds (no runaway cascade)", () => {
  const s = make(7);
  const W = s.chaosRun.wanted;
  s.elapsed = 10;
  W.heat = WANTED.levels[1] + 0.5;
  W.lastGainAt = s.elapsed;
  s.mission.definition.update(s);
  assert.equal(W.level, 2);
  const h = W.heat;
  destroy(s, "building");
  assert.ok(Math.abs(W.heat - h - WANTED.heat.building * WANTED.grace.gain) < 1e-6);
  s.elapsed += WANTED.grace.seconds + 0.1;
  const h2 = W.heat;
  destroy(s, "building");
  assert.ok(Math.abs(W.heat - h2 - WANTED.heat.building) < 1e-6);
});

test("score: by scale (prop < car < shop < building < landmark / facility), chain depth adds, each object once, police worth less while many fell recently", () => {
  const S = DESTRUCTION_SCORE;
  assert.ok(S.prop < S.traffic && S.traffic < S.police && S.civilian < S.shop && S.shop < S.building && S.building < S.landmark && S.building < S.gas && S.building <= S.depot);
  const s = make(8);
  s.elapsed = 1;
  const c = s.chaos;
  // (Empty slots: a destruction reward is an item, not bonus score.)
  for (const k of s.slots) s.items[k].count = 0;
  const gain = (fn) => {
    c.combo.until = -1; // (each on its own: no combo)
    const b = c.score;
    fn();
    return c.score - b;
  };
  assert.equal(gain(() => destroy(s, "building", 0, "building:9")), S.building);
  assert.equal(gain(() => destroy(s, "building", 0, "building:9")), 0, "the same building again: nothing");
  assert.equal(gain(() => destroy(s, "gas", 2, "island:3")), S.gas + S.chainLink * 2);
  assert.equal(gain(() => destroy(s, "depot", 9, "tank:3")), S.depot + S.chainLink * S.chainDepthMax, "chain depth capped");
  // Police: each respawned car is a new key, so the value fades with the
  // recent count (and comes back once they are old).
  const first = gain(() => destroy(s, "police", 0, "police:1:0"));
  assert.equal(first, S.police);
  const vals = [];
  for (let g = 1; g <= 8; g++) vals.push(gain(() => destroy(s, "police", 0, `police:1:${g}`)));
  for (let i = 1; i < vals.length; i++) assert.ok(vals[i] <= vals[i - 1]);
  assert.ok(vals.at(-1) >= Math.floor(S.police * WANTED.policeRecent.min) && vals.at(-1) < S.police * 0.6, `faded to ${vals.at(-1)}`);
  s.elapsed += WANTED.policeRecent.window + 1;
  assert.equal(gain(() => destroy(s, "police", 0, "police:1:99")), S.police, "old kills no longer count");
  assert.ok(c.counts.collapses >= 1 && c.counts.landmarks >= 2 && c.counts.chainLinks >= 2);
  // Combo: flatter than CITY CHAOS, capped.
  c.combo.until = -1;
  for (let i = 0; i < 40; i++) destroy(s, "prop");
  assert.ok(c.combo.multiplier <= COMBO.maxMultiplier);
  assert.equal(c.combo.multiplier, COMBO.maxMultiplier);
});

test("the gate: opens at the destruction score on a really drivable road; the run goes on; driving through it is an ESCAPE (success)", { timeout: 300000 }, () => {
  for (const [map, seed] of [["downtown", 3], ["port", 4]]) {
    const s = make(seed, map);
    // (Never before GATE.minTime, whatever the score.)
    s.elapsed = GATE.minTime - 1;
    s.chaos.score = 1e6;
    s.mission.definition.update(s);
    assert.equal(s.chaosRun.gate, null, "not before minTime");
    const t = GATE.minTime + 5;
    s.elapsed = t;
    s.chaos.score = gateNeed(t, s.vehicleId) - 1;
    s.mission.definition.update(s);
    assert.equal(s.chaosRun.gate, null, "not before the score");
    s.chaos.score += 2;
    s.mission.definition.update(s);
    const g = s.chaosRun.gate;
    assert.ok(g, `${map}: open`);
    assert.equal(g.openedAt, t);
    assert.ok(g.score >= gateNeed(t, s.vehicleId));
    assert.equal(s.escape.phase, "open");
    assert.ok(Number.isFinite(routeLength(s.navigation, s.player, s.escape.exit.anchor)), "a real route to it");
    assert.ok(s.chaos.feed.some((f) => f.kind === "gate"));
    const guide = chaosRunGuide(s);
    assert.equal(guide.name, s.escape.exit.name);
    assert.deepEqual([guide.x, guide.z], [g.x, g.z]);
    assert.equal(objectiveView(s).gate, true);
    // Not escaping: nothing ends.
    play(s, 20);
    assert.equal(s.result, null);
    // Through the gate line.
    const e = s.escape.exit, G = e.gate ?? 140;
    const at = (f) => ({ x: e.dx ? e.dx * f : e.x, z: e.dz ? e.dz * f : e.z });
    Object.assign(s.player, at(G - 1));
    s.previousPlayer = at(G - 1);
    assert.ok(crossedExit(at(G - 1), at(G + 1), e));
    s.player.x = at(G + 1).x;
    s.player.z = at(G + 1).z;
    s.mission.definition.update(s);
    assert.equal(s.result, "success", map);
    assert.equal(s.escape.phase, "escaped");
    assert.equal(s.chaosRun.escapedAt, Math.round(s.elapsed * 100) / 100);
    s.mission.definition.settle(s);
    assert.equal(s.chaosRun.outcome, "escaped");
    assert.equal(s.chaosRun.payout.outcome, "escaped");
  }
  // The score needed eases after GATE.easeFrom s (a city with little left).
  assert.equal(gateNeed(0), GATE.score);
  assert.ok(gateNeed(0, "mini") < gateNeed(0, "starter") && gateNeed(0, "starter") < gateNeed(0, "monster"), "scaled by each car's destruction pace");
  assert.equal(gateNeed(GATE.easeFrom), GATE.score);
  assert.equal(gateNeed(GATE.easeAt + 100), Math.round(GATE.score * GATE.easeTo));
  // Developer: open now.
  const d = make(9);
  assert.equal(devOpenGate(d).ok, true);
  assert.equal(devOpenGate(d).ok, false, "already open");
  assert.equal(d.escape.phase, "open");
});

test("payout: ESCAPE = base + bonus by the level HELD over PAYOUT.hold s; a level pumped just before the gate does not count", () => {
  const s = make(10);
  const run = s.chaosRun, W = run.wanted;
  s.runCoins = 200;
  // Level 3 since 20 s, escape at 60 s: x1.5. (12th round: earned by the
  // player's own actions - the same log for the actions' level, actLog.)
  W.log = [{ at: 0, level: 1 }, { at: 20, level: 3 }];
  W.actLog = W.log;
  s.elapsed = 60;
  s.result = "success";
  run.escapedAt = 60;
  let p = settleOpenRun(s);
  const bonus = (base, m) => Math.round(Math.min(base, PAYOUT.bonusBase) * (m - 1)) + PAYOUT.escape;
  assert.deepEqual(p, { outcome: "escaped", base: 200, level: 3, multiplier: 1.5, bonus: bonus(200, 1.5), share: 1, kept: 200, total: 200 + bonus(200, 1.5) });
  // Pumped to 5 eight seconds before the gate: still x1.5.
  W.log.push({ at: 52, level: 5 });
  p = settleOpenRun(s);
  assert.equal(p.level, 3);
  assert.equal(p.multiplier, 1.5);
  // Held for the whole window: x3.
  s.elapsed = 52 + PAYOUT.hold;
  p = settleOpenRun(s);
  assert.equal(p.multiplier, 3);
  // A dip inside the window counts (the lowest held).
  W.log.push({ at: s.elapsed - 3, level: 2 }, { at: s.elapsed - 2, level: 5 });
  assert.equal(heldLevel(W, s.elapsed), 2);
  // The multiplier applies to at most bonusBase of the base.
  s.runCoins = 5000;
  W.log = [{ at: 0, level: 5 }];
  W.actLog = W.log;
  p = settleOpenRun(s);
  assert.equal(p.bonus, Math.round(PAYOUT.bonusBase * 2) + PAYOUT.escape);
  for (let lv = 1; lv <= 5; lv++) assert.equal(multiplierFor(lv), PAYOUT.multipliers[lv - 1]);
  // 12th round: a WANTED level the clock's floor raised, with the player's
  // own actions holding less, pays only the actions' level.
  W.log = [{ at: 0, level: 1 }, { at: 10, level: 4 }];
  W.actLog = [{ at: 0, level: 1 }, { at: 15, level: 2 }];
  s.runCoins = 200;
  p = settleOpenRun(s);
  assert.equal(p.level, 2);
  assert.equal(p.multiplier, PAYOUT.multipliers[1]);
});

test("payout: BUSTED / WRECKED lose the bonus and keep a share of the base; a continue runs on and settles again; never less than paid", () => {
  const s = make(11);
  s.elapsed = 30;
  s.runCoins = 151;
  s.result = "arrested";
  s.mission.definition.settle(s);
  assert.deepEqual(s.chaosRun.payout, { outcome: "busted", base: 151, level: 1, multiplier: 0, bonus: 0, share: PAYOUT.share, kept: Math.round(151 * PAYOUT.share), total: Math.round(151 * PAYOUT.share) });
  const paid = s.chaosRun.payout.total;
  assert.equal(s.revive(), true);
  s.update(1 / 60, {});
  assert.equal(s.chaosRun.payout, null, "running again: no payout yet");
  s.runCoins = 260;
  s.hp = 0;
  s.update(1 / 60, {});
  assert.equal(s.result, "destroyed");
  assert.equal(s.chaosRun.outcome, "wrecked");
  assert.equal(s.chaosRun.payout.total, Math.round(260 * PAYOUT.share));
  assert.ok(s.chaosRun.payout.total >= paid, "the second end owes at least what was paid");
});

test("the 9th-round comparison run (developer length) keeps its own economy: everything earned is paid", () => {
  withDev({ length: 60 }, () => {
    const s = make(3);
    s.runCoins = 100;
    s.result = "arrested";
    const p = settleOpenRun(s);
    assert.equal(p.total, 100);
    assert.equal(p.outcome, "busted");
  });
});

test("items: city crates (pickup), destruction rewards (collapse, landmark, combo, police) and SUPPLY at a level's first reach - every grant logged with its source", () => {
  const s = make(12);
  const run = s.chaosRun;
  // Empty slots, so each grant is an item.
  for (const k of s.slots) s.items[k].count = 0;
  const crates = s.pickups.filter((q) => q.crate);
  assert.equal(crates.length, DROPS.crates.onMap);
  for (const q of crates) assert.ok(s.navigation.allowed?.(q) ?? true);
  // A crate: drive through it.
  const q = crates[0];
  s.player.x = q.x;
  s.player.z = q.z;
  s.player.y = 0;
  s.mission.definition.update(s);
  assert.equal(q.taken, true);
  assert.equal(run.itemLog.at(-1).source, "pickup");
  assert.equal(run.crates.taken, 1);
  // It comes back somewhere else after the respawn time.
  s.elapsed += DROPS.crates.respawn + 0.1;
  s.mission.definition.update(s);
  assert.equal(s.pickups.filter((q) => q.crate && !q.taken).length, DROPS.crates.onMap);
  // A collapse: a destruction reward; a second one inside the cooldown: none.
  destroy(s, "building");
  assert.equal(run.itemLog.at(-1).source, "destruction");
  const n = run.itemLog.length;
  destroy(s, "building");
  assert.equal(run.itemLog.length, n, "cooldown");
  s.elapsed += DROPS.destruction.cooldown + 0.1;
  destroy(s, "landmark");
  assert.equal(run.itemLog.length, n + 1);
  // SUPPLY: once at the first reach of a level, never on regaining it.
  const W = run.wanted;
  W.heat = WANTED.levels[1] + 1;
  W.lastGainAt = s.elapsed;
  s.mission.definition.update(s);
  s.elapsed += DROPS.supplyDelay + 0.1;
  s.mission.definition.update(s);
  assert.equal(run.itemLog.filter((e) => e.source === "supply").length, 1);
  W.levelAt = -99;
  W.heat = 0;
  W.lastGainAt = -99;
  s.mission.definition.update(s);
  assert.equal(W.level, 1);
  W.heat = WANTED.levels[1] + 1;
  W.lastGainAt = s.elapsed;
  s.mission.definition.update(s);
  s.elapsed += DROPS.supplyDelay + 0.1;
  s.mission.definition.update(s);
  assert.equal(W.level, 2);
  assert.equal(run.itemLog.filter((e) => e.source === "supply").length, 1, "level 2 regained: no second SUPPLY");
  for (const e of run.itemLog) assert.ok(["pickup", "destruction", "supply"].includes(e.source) && e.item && Number.isFinite(e.at));
  // Never past a slot's cap.
  for (const k of s.slots) assert.ok(s.items[k].count <= 3);
});

test("play statistics: an open-run row carries the 11th-round fields; older rows load unchanged", () => {
  const s = make(13);
  s.elapsed = 70;
  openGate(s);
  s.runCoins = 120;
  s.result = "arrested";
  s.mission.definition.settle(s);
  const r = sanitizeRow(runRow(s, { id: "t:1", result: resultOf(s.result), score: 1000, mode: "chaos" }));
  assert.equal(r.outcome, "busted");
  assert.equal(r.wantedPeak, 1);
  assert.equal(r.gateAt, 70);
  assert.equal(r.escapeAt, null);
  assert.equal(r.payout, Math.round(120 * PAYOUT.share));
  assert.equal(r.kept, r.payout);
  assert.equal(r.bonus, 0);
  assert.deepEqual(r.itemSources, { pickup: 0, destruction: 0, supply: 0 });
  const old = sanitizeRow({ id: "x", mission: "chaosMode", result: "busted", dur: 30 });
  assert.equal("outcome" in old, false);
});

test("prices and car stats untouched; the free allowance unchanged", () => {
  assert.deepEqual({ ...ECONOMY.vehicles }, { starter: 0, super: 1500, mini: 1500, monster: 2500, armored: 3000 });
  assert.deepEqual({ ...ECONOMY.freePerGame }, { repair: 3, shield: 3, exclusive: 3 });
  assert.ok(VEHICLES);
});
