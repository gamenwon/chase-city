// V2.0 shared modes: the four standard modes on DOWNTOWN and PORT CITY,
// per-map completion records, trophies and the CHAOS MODE unlock, and
// CHAOS MODE itself (sequential missions, validation, rewards, police
// stages, no helicopter, scoring).
import test from "node:test";
import assert from "node:assert/strict";
import { Simulation } from "../src/game/simulation.js";
import { mapGenerator } from "../src/world/maps.js";
import { random } from "../scripts/autoplay.js";
import { missionBot } from "../scripts/missionbot.js";
import { MISSIONS, getMission } from "../src/game/missions.js";
import { STANDARD_MODES, MODE_MAPS, MODE_IDS, TROPHIES, trophiesFor, mapCompletion, hasModes, CHAOS_MISSION } from "../src/game/modes.js";
import { Progress, emptyProgress } from "../src/game/progress.js";
import { DEV_CONFIG } from "../src/game/dev-config.js";
import { PLAYER_LINEUP } from "../src/game/vehicles.js";
import { ITEMS, ITEM_CONFIG, grantItem } from "../src/game/items.js";
import { CARGO, DEPOT, depotZones, inZone } from "../src/game/cargo.js";
import { crossedExit } from "../src/game/escape.js";
import { chaosDestroyed, CHAOS } from "../src/game/chaos.js";
import { CHAOS_RUN, CHAOS_DEV, REWARDS, chaosStage, chaosRunView, nextMission, startMission, giveReward } from "../src/game/chaos-run.js";
import { CHAOS_MISSIONS, chaosMission, reachableSpots, breakable, EXPLOSIVE, blocked, covered, groundAt } from "../src/game/chaos-missions.js";
import { homeMaps } from "../src/ui/menus.js";
// 9th round: CHAOS MODE ships with no sub-missions and a 90 s clock
// (tests/chaos-90.test.js). The sub-mission code is kept; these tests
// exercise it as RC1 ran it - sub-missions on, no clock.
CHAOS_DEV.missions = true;
CHAOS_DEV.length = 0;
// (A run with the shipped settings.)
const design = (fn) => {
  const keep = { ...CHAOS_DEV };
  Object.assign(CHAOS_DEV, { missions: null, length: null });
  try {
    return fn();
  } finally {
    Object.assign(CHAOS_DEV, keep);
  }
};

const memory = () => {
  const d = new Map();
  return { getItem: (k) => (d.has(k) ? d.get(k) : null), setItem: (k, v) => d.set(k, String(v)) };
};
// live: as in the game, where the locations runtime (shops, buildings,
// the gas station, lighthouses) is attached before the run starts.
function make(map, seed, mission, vehicle = "starter", { live = false } = {}) {
  const s = new Simulation(mapGenerator(seed, map), { mission, city: true, cityProfile: "mobile", cityGenerator: mapGenerator, random: random(seed), seed, stageMap: map, vehicle });
  if (live) s.liveDestruction = true;
  s.start();
  return s;
}
const step = (s, n = 1, input = {}) => {
  for (let i = 0; i < n && !s.result; i++) s.update(1 / 60, input);
};
// Drive the car to (x, z) on its own road (a legal teleport for the test:
// the rules under test are the mission's, not the driving).
const secs = (s, t) => step(s, Math.round(t * 60));
const putAt = (s, x, z) => Object.assign(s.player, { x, z, y: 0, level: 0, vx: 0, vz: 0, speed: 0 });

// ------------------------------------------------------------ registry --
test("modes: four standard modes, each one mission entry playable on every map built for them", () => {
  assert.deepEqual(MODE_IDS, ["coin", "cargo", "escape", "target"]);
  assert.deepEqual([...MODE_MAPS], ["downtown", "port"]);
  for (const m of STANDARD_MODES) {
    const d = getMission(m.mission);
    assert.equal(d.standard, m.mode, m.mission);
    assert.equal(d.stageMap, true, `${m.mission} follows the chosen map`);
  }
  assert.equal(MISSIONS[CHAOS_MISSION].chaosMode, true);
  assert.equal(MISSIONS[CHAOS_MISSION].timeLimit, null, "CHAOS MODE: no overall time limit");
  assert.ok(!hasModes("mine") && !hasModes("training"), "DESERT MINE not developed: keeps its own mission");
});

test("modes: every standard mode and CHAOS MODE runs on DOWNTOWN and PORT (map-adapted spawns, routes, destinations)", () => {
  for (const map of MODE_MAPS)
    for (const seed of [1, 2, 3, 4]) {
      for (const m of [...STANDARD_MODES.map((q) => q.mission), CHAOS_MISSION]) {
        const s = m === CHAOS_MISSION ? design(() => make(map, seed, m)) : make(map, seed, m);
        assert.equal(s.mapId, map, `${m} on ${map}`);
        assert.ok(s.escape.exit, "an escape gate on the map");
        if (m === "coinRush") assert.equal(s.carriers.length, 3, `${map} ${seed}: three coin vans`);
        if (m === "targetHunt") assert.ok(s.target, "a target car");
        if (m === "cargoRun") {
          assert.equal(s.pickups.filter((q) => q.cargo).length, CARGO.count, `${map} ${seed}: six packages`);
          const zones = Object.values(s.cargo.zones);
          assert.ok(zones.length >= 2, "two or more destinations");
          for (const q of [...s.pickups.filter((q) => q.cargo), ...zones]) assert.ok(s.navigation.findPath(s.player, q).length > 0, `${map} ${seed}: route to ${q.x},${q.z}`);
        }
        // (9th round: no sub-mission - the chase from the start, a 90 s clock.)
        if (m === CHAOS_MISSION) assert.ok(!s.chaosRun.current && s.chaosRun.length === 90, "CHAOS MODE: the chase at once, no sub-mission");
      }
    }
  // The mine keeps its own mission (the standard modes go to the mission's own map there).
  const s = make("mine", 1, "coinRush");
  assert.equal(s.mapId, "downtown");
});

test("CARGO RUN on DOWNTOWN: two depots a real drive apart, on reachable level ground, never a package in a zone; PORT unchanged", () => {
  for (let seed = 1; seed <= 10; seed++) {
    const L = mapGenerator(seed, "downtown");
    const z = depotZones(L, random(seed));
    assert.equal(z.length, 2, `seed ${seed}`);
    assert.ok(Math.hypot(z[0].x - z[1].x, z[0].z - z[1].z) >= DEPOT.apart * 0.75, `seed ${seed}: depots apart`);
    const s = make("downtown", seed, "cargoRun");
    const zones = Object.values(s.cargo.zones);
    for (const q of s.pickups.filter((q) => q.cargo)) for (const d of zones) assert.ok(Math.hypot(q.x - d.x, q.z - d.z) > 12, `seed ${seed}: package outside zones`);
    const plan = s.cargo.plan;
    for (const k of Object.keys(s.cargo.zones)) assert.ok(plan.filter((p) => p === k).length <= 3, "at most three to one depot");
    assert.ok(zones.every((d) => plan.includes(Object.keys(s.cargo.zones).find((k) => s.cargo.zones[k] === d))), "each depot gets one or more");
  }
  const p = make("port", 3, "cargoRun");
  assert.ok(Object.keys(p.cargo.zones).includes("A") && Object.keys(p.cargo.zones).some((k) => k.startsWith("L")), "PORT: ships and lighthouse as before");
});

// Every standard mode completes on both maps, by its own rules (police off
// so the test is about the mission, not the chase).
function playToEnd(s, limit, seed) {
  s.policeEnabled = false;
  s.police = [];
  const bot = missionBot(random(seed * 7 + 1));
  while (!s.result && s.elapsed < limit) {
    s.hp = s.maxHp;
    s.health = 100;
    s.update(1 / 60, bot(s));
  }
  return s.result;
}
test("modes: COIN RUSH, CARGO RUN, ESCAPE and TARGET are all cleared on DOWNTOWN and PORT by actual driving (route bot)", { timeout: 900000 }, () => {
  const out = [];
  for (const map of MODE_MAPS)
    for (const m of ["targetHunt", "survival60", "cargoRun", "coinRush"]) {
      let ok = 0;
      for (const seed of m === "coinRush" ? [1, 2, 3, 4] : [1, 2, 3]) {
        const s = make(map, seed, m);
        const r = playToEnd(s, (s.mission.definition.timeLimit || 240) + 2, seed);
        if (r === "success") ok++;
        out.push(`${map}:${m}:${seed}=${r}`);
      }
      assert.ok(ok >= 1, `${map} ${m}: cleared in at least one seed (${out.join(" ")})`);
    }
});

test("modes: CARGO RUN on DOWNTOWN and PORT: each package delivered to its own destination, then the gate", () => {
  for (const map of MODE_MAPS)
    for (const seed of [1, 2]) {
      const s = make(map, seed, "cargoRun");
      s.policeEnabled = false;
      s.police = [];
      const c = s.cargo;
      for (const q of s.pickups.filter((q) => q.cargo)) {
        putAt(s, q.x, q.z);
        step(s, 3);
        assert.equal(c.carried[0], q, `${map} ${seed}: loaded ${q.name}`);
        const z = c.zones[q.ship];
        putAt(s, z.x, z.z);
        s.player.y = z.y || 0;
        s.player.level = 0;
        step(s, 3);
        assert.equal(c.carried.length, 0, `${map} ${seed}: unloaded at ${z.label}`);
      }
      assert.equal(c.delivered, CARGO.count);
      assert.equal(s.escape.phase, "open");
      const e = s.escape.exit;
      putAt(s, e.anchor.x, e.anchor.z);
      s.player.angle = Math.atan2(-e.dx, -e.dz);
      const prev = { x: e.anchor.x, z: e.anchor.z };
      for (let k = 0; k < 400 && !s.result; k++) {
        s.player.x += e.dx * 0.5;
        s.player.z += e.dz * 0.5;
        if (crossedExit(prev, s.player, e)) break;
      }
      s.previousPlayer = { ...prev };
      s.mission.definition.update(s);
      assert.equal(s.result, "success", `${map} ${seed}: cleared`);
    }
});

// --------------------------------------------- completion, trophies, unlock --
test("progress: per map x mode x car records; BRONZE 1, SILVER 2, GOLD 4 (unlocks CHAOS), PLATINUM 20; each awarded once; saved", () => {
  const store = memory();
  const p = new Progress(store);
  assert.equal(p.chaosUnlocked("downtown"), false);
  assert.deepEqual(p.recordStandard("downtown", "coin", "starter").trophies, ["bronze"]);
  assert.deepEqual(p.recordStandard("downtown", "coin", "mini").trophies, [], "same mode, other car: no new trophy");
  assert.deepEqual(p.recordStandard("downtown", "coin", "starter").trophies, [], "a repeat awards nothing");
  assert.deepEqual(p.recordStandard("downtown", "target", "monster").trophies, ["silver"]);
  assert.equal(p.standardStatus("downtown").distinct, 2);
  assert.equal(p.standardStatus("port").distinct, 0, "tracked per map");
  assert.deepEqual(p.recordStandard("downtown", "escape", "super").trophies, []);
  assert.equal(p.chaosUnlocked("downtown"), false, "3/4: still locked");
  assert.deepEqual(p.recordStandard("downtown", "cargo", "armored").trophies, ["gold"]);
  assert.equal(p.chaosUnlocked("downtown"), true, "GOLD opens CHAOS MODE on that map");
  assert.equal(p.chaosUnlocked("port"), false, "and only there");
  // PLATINUM: all four with all five cars.
  let plat = [];
  for (const m of MODE_IDS) for (const v of PLAYER_LINEUP) plat.push(...p.recordStandard("downtown", m, v).trophies);
  assert.deepEqual(plat, ["platinum"]);
  assert.equal(p.standardStatus("downtown").pairs, 20);
  // Saved: a new session reads the same; CHAOS stays open.
  const q = new Progress(store);
  assert.equal(q.chaosUnlocked("downtown"), true);
  assert.deepEqual(q.standardStatus("downtown").trophies.filter((t) => t.earned).map((t) => t.id), ["bronze", "silver", "gold", "platinum"]);
  assert.equal(q.pendingTrophyRewards().length, 4, "future reward hooks recorded, unpaid");
  // An old save (before these fields) still loads.
  const old = memory();
  const e = emptyProgress();
  delete e.standard;
  delete e.trophies;
  delete e.chaos;
  old.setItem("chase-city-progress", JSON.stringify({ ...e, credits: 77 }));
  const r = new Progress(old);
  assert.equal(r.credits, 77);
  assert.equal(r.standardStatus("port").distinct, 0);
  assert.deepEqual(r.recordStandard("port", "escape", "starter").trophies, ["bronze"]);
});

test("progress: the developer override opens CHAOS MODE everywhere; off, it is locked again", () => {
  const p = new Progress(memory());
  assert.equal(p.chaosUnlocked("port"), false);
  DEV_CONFIG.unlockChaos = true;
  try {
    assert.equal(p.chaosUnlocked("port"), true);
  } finally {
    DEV_CONFIG.unlockChaos = false;
  }
  assert.equal(p.chaosUnlocked("port"), false);
  assert.deepEqual(trophiesFor({}), []);
  assert.equal(mapCompletion({ coin: { starter: 1 } }).distinct, 1);
  assert.equal(TROPHIES.find((t) => t.id === "platinum").unlocks, undefined, "PLATINUM unlocks nothing");
});

test("main screen: per map the four modes and CHAOS MODE, locked with its progress until GOLD", () => {
  const p = new Progress(memory());
  p.recordStandard("downtown", "coin", "starter");
  p.recordStandard("downtown", "target", "starter");
  const cards = homeMaps({ map: "downtown", mission: "coinRush" }, { status: (m) => p.standardStatus(m), chaosBest: (m) => p.chaosRecord(m) });
  const dt = cards.filter((c) => c.map === "downtown");
  assert.deepEqual(dt.map((c) => c.kind), ["map", "mode", "mode", "mode", "mode", "chaos"]);
  assert.deepEqual(dt.filter((c) => c.kind === "mode").map((c) => c.mission), ["coinRush", "cargoRun", "survival60", "targetHunt"]);
  const chaos = dt.find((c) => c.kind === "chaos");
  assert.equal(chaos.enabled, false);
  assert.match(chaos.lockedMeta, /2\/4/);
  assert.equal(dt.find((c) => c.mission === "coinRush").current, true);
  assert.equal(dt.find((c) => c.mission === "coinRush").done, true);
  for (const m of ["escape", "cargo"]) p.recordStandard("downtown", m, "mini");
  const again = homeMaps(null, { status: (m) => p.standardStatus(m), chaosBest: () => null });
  assert.equal(again.find((c) => c.map === "downtown" && c.kind === "chaos").enabled, true);
  assert.equal(again.find((c) => c.map === "port" && c.kind === "chaos").enabled, false);
  assert.ok(again.some((c) => c.map === "mine" && c.kind === "map"), "DESERT MINE keeps its card");
});

// ------------------------------------------------------------ items --
test("items (V2.0 balance): REPAIR 3, SHIELD 3, own item 3 a game; BULLDOZER 8 s; unlimited only as a dev option", () => {
  assert.equal(DEV_CONFIG.unlimitedItems, false, "release value");
  assert.deepEqual({ ...ITEM_CONFIG.start }, { repair: 3, shield: 3, clear: 3 });
  assert.equal(ITEM_CONFIG.exclusive, 3);
  assert.equal(ITEMS.bulldozer.duration, 8);
  // (The other items' figures as they were.)
  assert.equal(ITEMS.shield.duration, 5);
  assert.equal(ITEMS.giant.duration, 5);
  assert.equal(ITEMS.decoy.duration, 5);
  assert.equal(ITEMS.repair.share, 0.3);
  for (const v of PLAYER_LINEUP) {
    const s = make("downtown", 2, "coinRush", v);
    assert.deepEqual(s.slots.map((id) => s.items[id].count), [3, 3, 3], v);
    assert.equal(s.itemsUnlimited, false);
    // A reward never fills a slot past 3.
    assert.equal(grantItem(s, s.slots[2]), 0);
    s.items.repair.count = 1;
    assert.equal(grantItem(s, "repair"), 1);
    assert.equal(s.items.repair.count, 2);
  }
});

// ------------------------------------------------------------ CHAOS MODE --
test("CHAOS MODE: no helicopter, no survival score, police by time stages (capped), no clock", () => {
  const s = make("downtown", 3, CHAOS_MISSION);
  assert.equal(s.heliEnabled, false);
  assert.equal(s.mission.definition.timeLimit, null);
  assert.equal(s.chaos.level, 1);
  // Survival alone: no score.
  s.chaos.onDestroyed = null;
  const st0 = chaosStage(0), stEnd = chaosStage(99999);
  assert.equal(st0.fleet, 3, "three police cars from the start (6th round)");
  assert.equal(stEnd.index, CHAOS_RUN.stages.length - 1, "capped at the last stage");
  assert.ok(stEnd.fleet <= 7 && stEnd.armored <= 2);
  for (let i = 1; i < CHAOS_RUN.stages.length; i++) {
    const a = CHAOS_RUN.stages[i - 1], b = CHAOS_RUN.stages[i];
    assert.ok(b.at > a.at && b.fleet >= a.fleet, "gradual");
  }
  assert.equal(CHAOS_RUN.stages[0].roadblocks || CHAOS_RUN.stages[0].boss || CHAOS_RUN.stages[0].barricades, false, "an easy start");
});

test("CHAOS MODE: a long run - missions one after another (a breather between), stages climb and stop, never a helicopter, survival scores nothing", { timeout: 600000 }, () => {
  const s = make("port", 2, CHAOS_MISSION, "monster");
  const run = s.chaosRun;
  let maxFleet = 0, idle = 0, heli = 0, emptyFor = 0;
  const steps = 60 * 420;
  for (let i = 0; i < steps; i++) {
    s.hp = s.maxHp;
    s.health = 100;
    s.arrest = 0;
    s.result = null;
    s.update(1 / 60, {});
    if (s.heli) heli++;
    maxFleet = Math.max(maxFleet, s.police.length);
    if (!run.current) emptyFor++;
    else emptyFor = 0;
    // (Between missions only the breather, then a new one within a second.)
    assert.ok(emptyFor < 60 * (CHAOS_RUN.nextDelay[1] + 1), "never long without a mission");
  }
  void idle;
  assert.equal(heli, 0, "no helicopter in CHAOS MODE");
  assert.equal(run.stage.index, CHAOS_RUN.stages.length - 1, "reached the last stage");
  assert.ok(maxFleet <= Math.max(...CHAOS_RUN.stages.map((q) => q.fleet)), `fleet capped (${maxFleet})`);
  // Nothing destroyed by the (standing) player: the score is what the run
  // was given for missions and the player's own destruction only - no
  // trickle for surviving 7 minutes.
  const passive = s.chaos.score - run.history.filter((h) => h.how === "done").length * REWARDS.bonus * REWARDS.streakMax - (run.rewards.score || 0) * REWARDS.fullScore;
  assert.ok(passive <= s.chaos.counts.police * 1000 + 2000, `no passive survival score (${s.chaos.score})`);
});

test("CHAOS MODE: never the same mission kind twice in a row while others can be played; a destroyed target is never picked", () => {
  for (const map of MODE_MAPS) {
    const s = make(map, 4, CHAOS_MISSION, "starter", { live: true });
    const run = s.chaosRun;
    const seen = [run.current.category];
    for (let k = 0; k < 25; k++) {
      run.current.def.stop?.(s, run, run.current.inst);
      run.history.push({ id: run.current.id, category: run.current.category, startedAt: 0, doneAt: 0, how: "test" });
      run.current = null;
      nextMission(s, run);
      seen.push(run.current.category);
    }
    for (let i = 1; i < seen.length; i++) assert.notEqual(seen[i], seen[i - 1], `${map}: ${seen.join(",")}`);
    // The gas station blown up (by anyone): no gas station mission again.
    const g = s.layout.locations?.gas;
    if (g) {
      chaosDestroyed(s, "gas", `island:${g.x},${g.z}`, g.x + 2, g.z, 0, false);
      for (let k = 0; k < 20; k++) assert.equal(chaosMission("gasStation").available(s, run), null);
    }
    // The lighthouse(s) down: none offered.
    for (const [i, L] of (s.layout.lighthouses || []).entries()) chaosDestroyed(s, "depot", `lighthouse${L.idx ? L.idx : i ? i : ""}:3`, L.x, L.z, 0, false);
    assert.equal(chaosMission("lighthouse").available(s, run), null);
  }
});

test("CHAOS MODE: a target destroyed by someone else mid-mission -> replaced at once, without penalty", () => {
  const s = make("downtown", 3, CHAOS_MISSION, "starter", { live: true });
  const run = s.chaosRun;
  run.current.def.stop?.(s, run, run.current.inst);
  run.current = null;
  assert.ok(startMission(s, run, chaosMission("hotdog")));
  const b = run.current.inst.b;
  const score = s.chaos.score, done = run.completed;
  // Far from the player and not the player's doing.
  putAt(s, b.x + 150, b.z);
  step(s, 1);
  chaosDestroyed(s, "shop", `shop:${b.x},${b.z},0`, b.x, b.z, 0, false);
  step(s, 40);
  assert.equal(run.replaced, 1);
  assert.notEqual(run.current?.id, "hotdog");
  assert.equal(s.chaos.score, score, "no penalty");
  assert.equal(run.completed, done, "and no credit");
  assert.equal(chaosMission("hotdog").available(s, run)?.b === b, false, "that shop is never offered again");
});

test("CHAOS MODE: the player's destruction completes destruction missions; reward + bonus at once, the next mission after the breather (one, never two)", () => {
  for (const [map, id] of [["downtown", "gasStation"], ["downtown", "hotdog"], ["port", "rumWarehouse"], ["port", "lighthouse"], ["downtown", "buildings"], ["downtown", "police"], ["port", "chain"]]) {
    const s = make(map, 1, CHAOS_MISSION, "starter", { live: true });
    const run = s.chaosRun;
    const def = chaosMission(id);
    if (!def.available(s, run)) continue;
    run.current.def.stop?.(s, run, run.current.inst);
    run.current = null;
    assert.ok(startMission(s, run, def), `${map} ${id}`);
    const m = run.current.inst;
    const before = s.chaos.score, slots = s.slots.map((q) => s.items[q].count);
    s.items.repair.count = 1;
    s.items.shield.count = 1;
    s.items[s.slots[2]].count = 1;
    const p = s.player;
    // (5th round: the explosives mission is done at its drums - the car
    // into each one.)
    if (id === "chain") for (const b of m.bombs) {
      putAt(s, b.x, b.z);
      step(s, 1);
    }
    for (let k = 0; k < (id === "chain" ? 0 : m.need || 1); k++) {
      const at = m.b ? { x: m.b.x, z: m.b.z } : m.g ? m.g : m.L ? m.L : { x: p.x + 3 + k * 7, z: p.z };
      const kind = id === "gasStation" ? "gas" : id === "lighthouse" ? "depot" : id === "police" ? "police" : id === "chain" ? "civilian" : "shop";
      const key = id === "lighthouse" ? m.key : `${id}-test-${k}`;
      // (The player is there: its own destruction.)
      putAt(s, at.x + (id === "buildings" ? 0 : 0), at.z);
      chaosDestroyed(s, kind, key, id === "buildings" ? s.layout.buildings[k * 3].x : at.x, id === "buildings" ? s.layout.buildings[k * 3].z : at.z, id === "chain" ? 1 : 0, true);
    }
    step(s, 1);
    assert.equal(run.completed, 1, `${map} ${id} completed`);
    assert.ok(s.chaos.score >= before + REWARDS.bonus, "mission bonus");
    assert.ok(run.history[run.history.length - 1].reward, "a reward");
    assert.equal(run.current, null, "no next mission yet: the breather");
    assert.ok(chaosRunView(s).flash, "a short completion banner");
    const wait = run.nextAt - s.elapsed;
    assert.ok(wait >= CHAOS_RUN.nextDelay[0] - 1.05 && wait <= CHAOS_RUN.nextDelay[1], `breather ${wait.toFixed(2)} s`);
    // The game runs on meanwhile; nothing new is started before it ends.
    const serial = run.serial;
    secs(s, Math.max(0, wait - 0.3));
    assert.equal(run.current, null, "still the breather");
    assert.equal(run.serial, serial, "nothing picked during it");
    secs(s, 1.5);
    assert.ok(run.current && run.serial === serial + 1, "then exactly one next mission");
    void slots;
  }
});

test("CHAOS MODE: destruction only the locations runtime can see is never offered without it; lost mid-mission -> replaced", () => {
  const ONLY_LIVE = ["gasStation", "hotdog", "rumWarehouse", "landmark", "lighthouse", "buildings"];
  for (const map of MODE_MAPS) {
    const s = make(map, 1, CHAOS_MISSION);
    const run = s.chaosRun;
    for (const id of ONLY_LIVE) assert.equal(chaosMission(id).available(s, run), null, `${map} ${id} headless`);
    // With the runtime, at least some are offered on every map.
    s.liveDestruction = true;
    const offered = ONLY_LIVE.filter((id) => chaosMission(id).available(s, run));
    assert.ok(offered.length >= 2, `${map}: ${offered.join(",")}`);
    // Started, then the runtime goes away: replaced, no penalty.
    run.current.def.stop?.(s, run, run.current.inst);
    run.current = null;
    assert.ok(startMission(s, run, chaosMission(offered[0])));
    const score = s.chaos.score;
    s.liveDestruction = false;
    step(s, 40);
    assert.equal(run.replaced, 1, map);
    assert.ok(!ONLY_LIVE.includes(run.current.id), `${map} next: ${run.current.id}`);
    assert.equal(s.chaos.score, score, "no penalty");
  }
});

test("CHAOS MODE: rewards are one item (never past 3), a repair when hurt, score when nothing else fits", () => {
  const s = make("downtown", 2, CHAOS_MISSION, "super");
  const run = s.chaosRun;
  // All full, car whole: score.
  assert.equal(giveReward(s, run, "shield").kind, "score");
  // A slot with room: that item.
  s.items.shield.count = 2;
  const r = giveReward(s, run, "shield");
  assert.deepEqual([r.kind, s.items.shield.count], ["shield", 3]);
  // Exclusive item (SPEED BOMB).
  s.items.bomb.count = 0;
  assert.equal(giveReward(s, run, "exclusive").item, "bomb");
  // Hurt: a repair first.
  s.hp = s.maxHp * 0.3;
  assert.equal(giveReward(s, run, "shield").kind, "heal");
  assert.ok(s.hp > s.maxHp * 0.3);
});

test("CHAOS MODE: delivery and checkpoint missions on both maps complete by driving there; a spot under rubble is moved", () => {
  for (const map of MODE_MAPS)
    for (const id of ["delivery", "checkpoint"]) {
      const s = make(map, 2, CHAOS_MISSION);
      s.policeEnabled = false;
      s.police = [];
      const run = s.chaosRun;
      run.current.def.stop?.(s, run, run.current.inst);
      run.current = null;
      assert.ok(startMission(s, run, chaosMission(id)), `${map} ${id}`);
      const m = run.current.inst;
      const spots = m.cp ? [m.cp] : [m.box, m.drop];
      // A wreck dropped on the first spot: moved, not failed.
      if (m.cp) {
        s.solids.push({ x: m.cp.x, z: m.cp.z, w: 4, d: 4, kind: "wreck", solid: true });
        const old = { x: m.cp.x, z: m.cp.z };
        run.checkAt = 0;
        step(s, 1);
        assert.ok(run.current?.inst === m, "still the same mission");
        assert.ok(Math.hypot(m.cp.x - old.x, m.cp.z - old.z) > 1, "moved clear");
      }
      for (const q of spots) assert.ok(s.navigation.findPath(s.player, q).length > 0, `${map} ${id}: reachable by road`);
      for (const q of spots) {
        putAt(s, q.x, q.z);
        step(s, 2);
      }
      assert.equal(run.completed, 1, `${map} ${id} completed`);
    }
});

test("CHAOS MODE: BIG COIN missions use the coin vans (rammed, coins picked up); BOSS missions bring the boss", () => {
  const s = make("downtown", 5, CHAOS_MISSION);
  const run = s.chaosRun;
  run.current.def.stop?.(s, run, run.current.inst);
  run.current = null;
  assert.ok(startMission(s, run, chaosMission("bigCoins")));
  const m = run.current.inst;
  assert.ok(m.van && s.carriers.includes(m.van), "a coin van");
  assert.ok(m.need >= 3 && m.need <= 5);
  // Its coins (as rams knock them out) picked up.
  for (let k = 0; k < m.need; k++) s.coins.push({ x: 0, z: 0, big: true, taken: true, value: 10 });
  step(s, 1);
  assert.equal(run.completed, 1);
  // BOSS: summoned; down -> done.
  s.elapsed = 100;
  run.current?.def.stop?.(s, run, run.current.inst);
  run.current = null;
  assert.ok(startMission(s, run, chaosMission("boss")));
  assert.equal(s.pressure.boss, true);
  s.chaos.onBoss();
  step(s, 1);
  assert.equal(run.completed, 2);
});

test("CHAOS MODE: only player-made destruction scores; combo and chain bonus; max combo kept", () => {
  const s = make("downtown", 6, CHAOS_MISSION);
  const p = s.player;
  const before = s.chaos.score;
  // Far away and not the player's: nothing.
  assert.equal(chaosDestroyed(s, "gas", "far-1", p.x + 200, p.z, 0, false), false);
  assert.equal(s.chaos.score, before);
  // The player's: score, combo grows, chain bonus.
  chaosDestroyed(s, "prop", "a", p.x + 3, p.z, 0, true);
  const one = s.chaos.score - before;
  chaosDestroyed(s, "prop", "b", p.x + 3, p.z, 0, true);
  chaosDestroyed(s, "prop", "c", p.x + 3, p.z, 2, true);
  assert.ok(s.chaos.score - before > one * 3, "combo multiplier and chain bonus");
  assert.equal(s.chaos.combo.best, 3);
  // The same object twice: once.
  const now = s.chaos.score;
  chaosDestroyed(s, "prop", "c", p.x + 3, p.z, 0, true);
  assert.equal(s.chaos.score, now);
});

test("CHAOS MODE (5th round): the explosives mission counts only its own drums - set off by the car or a blast reaching them; chains elsewhere do not count", () => {
  const s = make("downtown", 2, CHAOS_MISSION, "starter");
  const run = s.chaosRun;
  run.current.def.stop?.(s, run, run.current.inst);
  run.current = null;
  const p = s.player;
  assert.ok(startMission(s, run, chaosMission("chain")));
  const m = run.current.inst;
  assert.ok(m.need >= 2 && m.bombs.length === m.need, "one drum per count");
  assert.deepEqual(s.explosives, m.bombs, "the drums are in the world");
  for (const b of m.bombs) {
    assert.ok(Math.hypot(b.x - p.x, b.z - p.z) >= EXPLOSIVE.min * 0.6, "not on top of the car");
    assert.ok(!blocked(s, b) && !covered(s, b), "free and not under the deck");
    assert.equal(b.y, groundAt(s, b), "on the ground there (never buried)");
  }
  // Chain explosions away from the drums: nothing.
  s.chainRootAt = s.elapsed;
  for (let k = 0; k < 4; k++) chaosDestroyed(s, "police", `away-${k}`, p.x + 3, p.z, 1 + (k % 2), true);
  s.chainRootAt = undefined;
  secs(s, 0.3);
  assert.equal(m.have, 0, "a chain elsewhere is not the mission's");
  // The car into the first drum: it goes up (a big blast that does not
  // hurt the car), counted.
  const [b0, b1] = m.bombs;
  const hp = s.hp;
  putAt(s, b0.x, b0.z);
  step(s, 1);
  assert.equal(b0.alive, false);
  assert.equal(m.have, 1);
  const boom = s.events.find((e) => e.type === "explosion" && e.boom === b0.id);
  assert.ok(boom && boom.strength >= 2 && boom.byPlayerCar, "a big blast of the player's");
  secs(s, 0.5);
  assert.ok(s.hp >= hp - 1e-6, "its own blast does not hurt the car");
  // A blast right by the second one (a car going up): it goes up too.
  putAt(s, b1.x + 60, b1.z + 60);
  s.events.push({ id: ++s.eventId, type: "explosion", cause: "traffic", x: b1.x + 3, z: b1.z, time: s.elapsed, delay: 0, chainDepth: 1, playerX: p.x, playerZ: p.z });
  step(s, 1);
  assert.equal(b1.alive, false, "set off by the blast beside it");
  for (const b of m.bombs.slice(2)) {
    putAt(s, b.x, b.z);
    step(s, 1);
  }
  secs(s, 0.2);
  assert.equal(run.completed, 1, "all its drums gone: done");
});

test("CHAOS MODE: blasts carry when their chain began (chainAt) down every link", () => {
  const s = make("downtown", 2, CHAOS_MISSION, "starter");
  const p = s.player;
  const p0 = { x: p.x, z: p.z };
  secs(s, 1);
  const t0 = s.elapsed;
  s.events.push({ id: ++s.eventId, type: "explosion", cause: "player", x: p0.x + 40, z: p0.z, time: t0, delay: 0, chainDepth: 0 });
  const roots = [];
  const was = s.chaos.onDestroyed;
  s.chaos.onDestroyed = (ev) => {
    if (ev.chainDepth > 0) roots.push(ev.chainAt);
    was(ev);
  };
  // Park police cars round the blast so it sets off links.
  for (const [i, c] of s.police.slice(0, 2).entries()) Object.assign(c, { x: p0.x + 40 + (i ? 2 : -2), z: p0.z + 1, health: 5, state: "active" });
  secs(s, 3);
  // (Only this blast's links: the ones round it.)
  const links = s.events.filter((e) => e.type === "explosion" && e.chainDepth > 0 && Math.hypot(e.x - (p0.x + 40), e.z - p0.z) < 15);
  assert.ok(links.length >= 1, "the blast set off a link");
  for (const e of links) assert.equal(e.chainAt, t0, "a link keeps its chain's start");
  assert.ok(roots.includes(t0), "reported with it");
});

test("CHAOS MODE: a timed mission whose clock runs out is lost - no reward, streak broken, the next one after the breather", () => {
  const s = make("downtown", 3, CHAOS_MISSION, "starter");
  s.policeEnabled = false;
  s.police = [];
  const run = s.chaosRun;
  run.current.def.stop?.(s, run, run.current.inst);
  run.current = null;
  assert.ok(startMission(s, run, chaosMission("checkpoint")));
  const m = run.current.inst;
  assert.ok(m.limit >= 20 && m.limit <= 45, `a clock (${m.limit} s)`);
  assert.ok(chaosRunView(s).time, "shown on the card");
  run.streak = 3;
  secs(s, m.limit + 0.2);
  assert.equal(run.failed, 1);
  assert.equal(run.completed, 0);
  assert.equal(run.streak, 0);
  const last = run.history[run.history.length - 1];
  assert.deepEqual([last.how, last.reward], ["timeout", null], "no reward");
  assert.equal(run.current, null, "the breather");
  assert.ok(!s.pickups.includes(m.cp), "its checkpoint cleared away");
  secs(s, CHAOS_RUN.nextDelay[1] + 1);
  assert.ok(run.current, "then the next mission");
});

test("CHAOS MODE: the pool is data - every entry has the fields the sequencer needs", () => {
  for (const d of CHAOS_MISSIONS) {
    assert.ok(d.id && ["destroy", "combat", "collect", "deliver", "escape"].includes(d.category), d.id);
    for (const f of ["title", "available", "start", "valid"]) assert.equal(typeof d[f], "function", `${d.id}.${f}`);
    assert.ok(typeof d.reward === "string");
    assert.equal(typeof d.repeatable, "boolean");
  }
  const cats = new Set(CHAOS_MISSIONS.map((d) => d.category));
  assert.deepEqual([...cats].sort(), ["collect", "combat", "deliver", "destroy", "escape"]);
  const s = make("downtown", 1, CHAOS_MISSION);
  assert.ok(reachableSpots(s).length > 20);
  assert.ok(s.layout.buildings.some(breakable));
  void CHAOS;
  void inZone;
});

test("CHAOS MODE: a mission reset after a CHAOS MODE run carries no CHAOS run state", () => {
  const s = make("port", 3, "chaosMode");
  assert.ok(s.chaosRun, "CHAOS MODE has its run");
  s.reset("survival60");
  assert.equal(s.chaosRun, null, "cleared for the next mission");
  assert.equal(s.chaos, null);
  s.reset("chaosMode");
  s.start();
  assert.ok(s.chaosRun && s.chaosRun.current, "and set again for a new CHAOS MODE run");
});
