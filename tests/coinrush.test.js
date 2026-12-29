// COIN RUSH (9th round redesign): two coin carriers (gold / blue), five
// BIG COINS each, one knocked out per valid player ram (holding contact
// pays nothing more), the fifth hit blows the van up (a wreck stays, no
// new van); only BIG COINS count (the map's coins are score); five win at
// once (no escape stage) within 75 s; a BIG COIN close by slides to the
// car; a far van comes back round; the police pressure follows the coins
// held; every one of the five cars can do it; records per car.
import test from "node:test";
import assert from "node:assert/strict";
import { Simulation } from "../src/game/simulation.js";
import { mapGenerator } from "../src/world/maps.js";
import { MISSIONS } from "../src/game/missions.js";
import { RUSH, RUSH_TOTAL, RUSH_SCORE, bigTaken, rushScore } from "../src/game/coinrush.js";
import { destroyerEnabled } from "../src/game/destroyer.js";
import { applyBlast } from "../src/game/blast.js";
import { Progress } from "../src/game/progress.js";
import { PLAYER_LINEUP } from "../src/game/vehicles.js";
import { random } from "../scripts/autoplay.js";
import { clearSegment } from "../src/game/navigation.js";

const make = (seed = 3, extra = {}) => {
  const s = new Simulation(mapGenerator(seed, "downtown"), { mission: "coinRush", city: true, cityProfile: "mobile", cityGenerator: mapGenerator, random: random(seed), seed, ...extra });
  s.start();
  return s;
};
const calm = (s) => {
  s.police = [];
  s.destroyer = null;
  s.arrest = 0;
};
// The player's car right behind the van, faster by `extra` m/s.
const ramFrom = (s, t, extra = 14) => {
  // (Not while the van flies off a hill crest: a car put behind it then is
  // clear under it - jumps.js clearAbove - and the ram would not land.)
  for (let k = 0; k < 120 && t.air && !s.result; k++) {
    calm(s);
    s.update(1 / 60, {});
  }
  const fx = -Math.sin(t.angle), fz = -Math.cos(t.angle);
  Object.assign(s.player, { x: t.x - fx * 3.2, z: t.z - fz * 3.2, angle: t.angle, vx: fx * (t.speed + extra), vz: fz * (t.speed + extra), speed: t.speed + extra });
};
const step = (s, n = 1) => {
  for (let i = 0; i < n && !s.result; i++) {
    calm(s);
    s.update(1 / 60, {});
  }
};
// The car parked well away (held there: it drives itself forward).
const hold = (s, at, n) => {
  for (let i = 0; i < n && !s.result; i++) {
    calm(s);
    Object.assign(s.player, { x: at.x, z: at.z, vx: 0, vz: 0, speed: 0 });
    s.update(1 / 60, {});
  }
};
const parkSpot = (s) => {
  // A road point far from every van and BIG COIN.
  let best = null, bd = -1;
  for (let k = 0; k < 40; k++) {
    const q = s.navigation.nearest({ x: -90 + (k % 7) * 30, z: -90 + Math.floor(k / 7) * 30 });
    if (!q) continue;
    const d = Math.min(...s.carriers.map((t) => Math.hypot(t.x - q.x, t.z - q.z)), ...s.coins.filter((c) => c.big && !c.taken).map((c) => Math.hypot(c.x - q.x, c.z - q.z)), 999);
    if (d > bd) (bd = d), (best = q);
  }
  return best || { x: 0, z: 0 };
};
const apart = (s) => hold(s, parkSpot(s), 60 * 3);
const ramOnce = (s, t) => {
  ramFrom(s, t);
  step(s, 4);
  apart(s);
};
const pickAll = (s) => {
  for (const c of s.coins) if (c.big && !c.taken) {
    Object.assign(s.player, { x: c.x, z: c.z, y: c.y - 1.9, vy: 0, air: false, vx: 0, vz: 0, speed: 0 });
    step(s, 1);
  }
};

test("two coin carriers, gold / blue, five BIG COINS each, apart and away from the player; 75 s, five to win, two police cars to start; the map's coins stay but do not count", () => {
  // (9th round: 3 vans / 10 to open the gate / 180 s -> 2 vans / 5 win / 75 s.)
  assert.equal(MISSIONS.coinRush.timeLimit, 75);
  assert.equal(MISSIONS.coinRush.target, 5);
  assert.equal(RUSH_TOTAL, 10);
  assert.equal(MISSIONS.coinRush.rules.policeCount, 2);
  for (const seed of [3, 4, 5, 11]) {
    const s = make(seed);
    assert.equal(s.police.length, RUSH.police, "two police cars at the start");
    assert.equal(s.carriers.length, 2);
    assert.deepEqual(s.carriers.map((t) => t.carrier.color), ["gold", "blue"]);
    assert.equal(s.target, null, "no TARGET HUNT van");
    for (const t of s.carriers) {
      assert.equal(t.carrier.stock, 5);
      assert.ok(Math.hypot(t.x - s.player.x, t.z - s.player.z) >= RUSH.spawnMin - 1, "away from the player");
      assert.ok(s.navigation.allowed(t), "on a road");
      // Same driving as the other (COIN RUSH's own van speed).
      assert.equal(t.cruise, RUSH.vanCruise);
      assert.ok(Math.hypot(t.x - s.player.x, t.z - s.player.z) <= RUSH.spawnMax + 8, "close enough to reach in the first seconds");
    }
    for (let i = 0; i < 2; i++) for (let j = i + 1; j < 2; j++) assert.ok(Math.hypot(s.carriers[i].x - s.carriers[j].x, s.carriers[i].z - s.carriers[j].z) >= 25, `seed ${seed}: vans apart`);
    // The ordinary coins: picked up for score, not for the objective.
    const regular = s.coins.filter((c) => !c.big);
    assert.ok(regular.length > 20, "map coins stay");
    for (const c of regular.slice(0, 15)) {
      Object.assign(s.player, { x: c.x, z: c.z, y: c.y - 1.9, vy: 0, air: false, vx: 0, vz: 0, speed: 0 });
      step(s, 1);
    }
    assert.ok(s.runCoins > 0, "score from map coins");
    assert.equal(bigTaken(s), 0);
    assert.equal(s.mission.progress, 0);
    assert.equal(s.escape.phase, "locked");
  }
  // A new run is a new layout: other spots, routes and gate.
  const a = make(3), b = make(8);
  assert.notDeepEqual(a.carriers.map((t) => [Math.round(t.x), Math.round(t.z)]), b.carriers.map((t) => [Math.round(t.x), Math.round(t.z)]));
});

test("one BIG COIN per valid ram; holding contact or a soft bump pays nothing; the 5th hit blows the van up, a wreck stays, no new van", () => {
  const s = make(3);
  step(s, 30);
  const t = s.carriers[0];
  // A soft touch (closing 2 m/s): nothing.
  ramFrom(s, t, 2);
  step(s, 4);
  assert.equal(t.carrier.stock, 5);
  apart(s);
  // One hard ram, then the bumper held against it for 3 s: one coin only.
  ramFrom(s, t);
  step(s, 2);
  assert.equal(t.carrier.stock, 4);
  for (let f = 0; f < 180; f++) {
    ramFrom(s, t, 7);
    step(s, 1);
  }
  assert.equal(t.carrier.stock, 4, "no stream of coins from contact");
  assert.equal(s.coins.filter((c) => c.big).length, 1);
  apart(s);
  // Hits 2-4: one each; damage shows from the 3rd; it drives the same.
  const before = t.cruise;
  for (let h = 2; h <= 4; h++) {
    ramOnce(s, t);
    assert.equal(t.carrier.hits, h);
    assert.equal(t.carrier.stock, 5 - h);
    assert.equal(t.state, "fleeing");
    assert.equal(t.carrier.damage, h === 3 ? 1 : h === 4 ? 2 : 0);
    assert.equal(t.cruise, before, "no slow-down");
  }
  const wrecks = s.wrecks.length;
  const booms = () => s.events.filter((e) => e.type === "explosion" && e.cause === "carrier").length;
  ramFrom(s, t);
  step(s, 4);
  assert.equal(t.carrier.stock, 0);
  assert.equal(t.state, "wrecked");
  assert.equal(s.wrecks.length, wrecks + 1, "a burnt-out wreck");
  assert.equal(booms(), 1, "one explosion");
  assert.equal(s.coins.filter((c) => c.big).length, 5, "exactly five from this van");
  // More rams on the wreck: nothing; no new van, ever.
  for (let k = 0; k < 3; k++) ramOnce(s, t);
  step(s, 60 * 20);
  assert.equal(s.coins.filter((c) => c.big).length, 5);
  assert.equal(booms(), 1, "no second explosion");
  assert.equal(s.carriers.length, 2);
  assert.equal(s.carriers.filter((q) => q.state === "wrecked").length, 1);
  // Its BIG COINS lie on the road, reachable.
  for (const c of s.coins.filter((c) => c.big)) {
    assert.ok(s.navigation.allowed({ x: c.x, z: c.z }) || Math.hypot(c.fromX - c.x, c.fromZ - c.z) < 0.01, "on the road");
  }
});

test("only the player's rams count: police, traffic, blasts, chain explosions, CLEAR never take a BIG COIN; CLEAR removes the vans' wrecks but not the coins", () => {
  const s = make(4);
  step(s, 30);
  const [t, u] = s.carriers;
  // The police cars driven into the van (and the next one) for a second.
  Object.assign(s.player, { x: t.x + 60, z: t.z + 60, vx: 0, vz: 0, speed: 0 });
  for (let f = 0; f < 60; f++) {
    s.police.forEach((c, i) => Object.assign(c, { x: (i % 2 ? u : t).x, z: (i % 2 ? u : t).z, vx: 15, vz: 0 }));
    s.arrest = 0;
    s.update(1 / 60, {});
  }
  // A big blast (gas tank) right on top of it, a chain link too.
  applyBlast(s, { type: "explosion", cause: "gas", x: t.x, z: t.z, time: s.elapsed, chainDepth: 0 }, () => {});
  applyBlast(s, { type: "explosion", cause: "traffic", x: u.x, z: u.z, time: s.elapsed, chainDepth: 2 }, () => {});
  step(s, 60);
  assert.equal(t.carrier.stock, 5);
  assert.equal(u.carrier.stock, 5);
  assert.equal(t.state, "fleeing");
  // Blow one up with five rams, then CLEAR next to its wreck.
  for (let h = 0; h < 5; h++) ramOnce(s, t);
  assert.equal(t.state, "wrecked");
  const wreck = s.wrecks.at(-1);
  step(s, 70); // (it settles)
  const big = s.coins.filter((c) => c.big && !c.taken).length;
  assert.equal(big, 5);
  Object.assign(s.player, { x: wreck.x + 6, z: wreck.z, vx: 0, vz: 0, speed: 0 });
  const r = s.useItem("clear");
  assert.ok(r.ok);
  step(s, 2);
  assert.ok(!s.wrecks.includes(wreck), "CLEAR removed the van's wreck");
  assert.equal(s.coins.filter((c) => c.big && !c.taken).length + s.coins.filter((c) => c.big && c.taken).length, 5, "the BIG COINS are still there");
});

test("five BIG COINS win at once (no escape stage; four do not); the score counts the time left; the clock ends the run at 75 s", () => {
  // (9th round: was ten to open the escape gate, then out through it.)
  const s = make(5);
  step(s, 30);
  const t = s.carriers[0];
  for (let h = 0; h < 5; h++) ramOnce(s, t);
  assert.equal(t.state, "wrecked");
  assert.equal(s.coins.filter((c) => c.big).length, 5);
  // (Some are picked up during the rams: they lie on the van's road.)
  const far = parkSpot(s);
  for (const c of s.coins.filter((c) => c.big && !c.taken)) {
    assert.ok(bigTaken(s) < RUSH.need);
    assert.equal(s.result, null, `${bigTaken(s)}: not yet`);
    Object.assign(s.player, { x: c.x, z: c.z, y: c.y - 1.9, vy: 0, air: false, vx: 0, vz: 0, speed: 0 });
    step(s, 1);
    assert.ok(c.taken, "picked up by driving onto it");
    if (bigTaken(s) < RUSH.need) hold(s, far, 2);
  }
  assert.equal(bigTaken(s), 5);
  assert.equal(s.result, "success", "the fifth wins at once");
  assert.equal(s.escape.phase, "locked", "no escape gate");
  assert.equal(s.credits, MISSIONS.coinRush.reward.amount);
  const left = MISSIONS.coinRush.timeLimit - s.mission.completedAt;
  assert.equal(rushScore(s), s.runCoins + RUSH_SCORE.clear + Math.ceil(left) * RUSH_SCORE.perSecond);
  assert.equal(MISSIONS.coinRush.progress(s), 5);
  // Nothing at all: TIME OUT at 75 s, not before.
  const q = make(6);
  const park = parkSpot(q);
  for (let f = 0; f < 60 * 76 && !q.result; f++) {
    calm(q);
    Object.assign(q.player, { x: park.x, z: park.z, vx: 0, vz: 0, speed: 0 });
    q.update(1 / 60, {});
    if (q.elapsed < 74.9) assert.equal(q.result, null);
  }
  assert.equal(q.result, "timeout");
  assert.ok(q.elapsed <= 75.05);
});

test("a BIG COIN lying close to the car slides to it (magnet), one further off stays", () => {
  const s = make(4);
  step(s, 30);
  const t = s.carriers[0];
  ramOnce(s, t);
  const c = s.coins.find((q) => q.big && !q.taken);
  assert.ok(c, "a BIG COIN on the road");
  const far = parkSpot(s);
  hold(s, far, 1);
  const at = { x: c.x, z: c.z };
  hold(s, far, 30);
  assert.deepEqual([c.x, c.z], [at.x, at.z], "out of reach: it stays");
  // The car parked 7 m off (in reach): it comes to the car and is taken.
  const n = bigTaken(s);
  let spot = null;
  for (let a = 0; a < 16 && !spot; a++) {
    const q = { x: c.x + Math.cos(a * 0.39) * 7, z: c.z + Math.sin(a * 0.39) * 7 };
    if (s.navigation.allowed(q) && clearSegment(q, c, s.navigation.solids, 0.6)) spot = q;
  }
  assert.ok(spot, "a free spot 7 m from it");
  assert.ok(RUSH.magnet.radius > 7);
  hold(s, spot, 60);
  assert.ok(c.taken, "pulled in and picked up");
  assert.equal(bigTaken(s), n + 1);
});

test("a van far from the player comes back round (it roams towards him), and one pressed along by the car breaks away so the next ram can count", () => {
  for (const seed of [3, 8]) {
    const s = make(seed);
    const park = parkSpot(s);
    const closest = s.carriers.map(() => Infinity);
    for (let f = 0; f < 60 * 40; f++) {
      calm(s);
      Object.assign(s.player, { x: park.x, z: park.z, vx: 0, vz: 0, speed: 0 });
      s.update(1 / 60, {});
      s.carriers.forEach((t, i) => (closest[i] = Math.min(closest[i], Math.hypot(t.x - park.x, t.z - park.z))));
    }
    for (const d of closest) assert.ok(d < RUSH.fleeRange + 25, `seed ${seed}: a van came back within ${Math.round(d)} m`);
  }
  // Pushed along from behind, bumper to bumper, a little faster than it:
  // after a moment it floors it, over the car's top speed.
  const s = make(3);
  step(s, 30);
  const t = s.carriers[0];
  ramFrom(s, t, 2);
  let broke = false;
  for (let f = 0; f < 90 && !broke; f++) {
    const fx = -Math.sin(t.angle), fz = -Math.cos(t.angle);
    Object.assign(s.player, { x: t.x - fx * 3.2, z: t.z - fz * 3.2, angle: t.angle, vx: fx * (t.speed + 1), vz: fz * (t.speed + 1) });
    step(s, 1);
    broke = t.breakT > 0;
  }
  assert.ok(broke, "it breaks away");
  assert.equal(t.carrier.stock, 5, "pushing pays nothing");
});

test("police pressure follows the BIG COINS: 0-1 standard (two cars), 2-3 raised, 4 boss truck + barricades; the fifth wins", () => {
  // (9th round: was 0-3 / 4-6 / 7-9 / 10 the escape.)
  assert.deepEqual([...RUSH.levels], [0, 2, 4]);
  const s = make(7);
  step(s, 10);
  assert.equal(s.pressure.level, 0);
  assert.equal(destroyerEnabled(s), false, "no boss yet");
  assert.deepEqual(s.barricadeTimes, []);
  assert.equal(s.pressure.fleet, RUSH.fleet[0]);
  const expect = (n) => (n >= 4 ? 2 : n >= 2 ? 1 : 0);
  const check = () => {
    const n = bigTaken(s), lv = expect(n);
    if (n >= RUSH.need) return assert.equal(s.result, "success");
    assert.equal(s.pressure.level, lv, `${n} coins`);
    assert.equal(s.pressure.fleet, RUSH.fleet[lv]);
    assert.equal(destroyerEnabled(s), lv >= 2, `${n}: boss`);
    if (lv === 2) assert.equal(s.barricadeTimes.length, RUSH.barricades.length, "barricades scheduled");
  };
  // Every step of the way, as the coins come in (rams pick some up).
  const t = s.carriers[0];
  for (let h = 0; h < 5 && !s.result; h++) {
    ramOnce(s, t);
    check();
  }
  const far = parkSpot(s);
  for (const c of s.coins.filter((c) => c.big && !c.taken)) {
    if (s.result) break;
    Object.assign(s.player, { x: c.x, z: c.z, y: c.y - 1.9, vy: 0, air: false, vx: 0, vz: 0, speed: 0 });
    step(s, 1);
    if (!s.result) hold(s, far, 2);
    check();
  }
  assert.equal(s.result, "success");
  assert.ok(s.rush.levelAt[2] != null && s.rush.levelAt[1] <= s.rush.levelAt[2], "levels in order");
  assert.ok(RUSH.fleet.every((f) => f <= 8), "within the police budget");
});

test("all five cars can catch a van, take its five coins and win (rams at the car's own top speed, from behind)", () => {
  for (const vehicle of PLAYER_LINEUP) {
    const s = make(9, { vehicle });
    step(s, 20);
    const top = s.vehicle.stats.topSpeed;
    assert.ok(top - RUSH.vanCruise >= 5, `${vehicle}: faster than a van by a valid hit`);
    for (const t of s.carriers.slice(0, 1)) {
      for (let h = 0; h < 5; h++) {
        // (A van shoved off the road against a building is left to drive
        // back onto it first: a ram from behind needs room behind it.)
        // (Rammed from open road: the van and the spot behind it both
        // on it, not with the car dropped inside a building.)
        const behind = () => ({ x: t.x + Math.sin(t.angle) * 3.1, z: t.z + Math.cos(t.angle) * 3.1 });
        const open = (q) => clearSegment(q, q, s.navigation.solids, 1.3);
        // (And on the road, not flying off a hill crest: a car put behind
        // it is clear under it then; jumps.js clearAbove.)
        for (let k = 0; k < 240 && !(open(t) && open(behind()) && !t.air); k++) step(s, 1);
        // From behind, at this car's top speed, the van at cruise.
        t.speed = RUSH.vanCruise;
        const fx = -Math.sin(t.angle), fz = -Math.cos(t.angle);
        Object.assign(s.player, { x: t.x - fx * 3.1, z: t.z - fz * 3.1, angle: t.angle, vx: fx * top, vz: fz * top, speed: top });
        t.vx = fx * RUSH.vanCruise;
        t.vz = fz * RUSH.vanCruise;
        step(s, 4);
        apart(s);
      }
      assert.equal(t.state, "wrecked", `${vehicle}: van down`);
    }
    pickAll(s);
    assert.equal(bigTaken(s), 5, vehicle);
    assert.equal(s.result, "success", vehicle);
  }
});

test("records per car: plays, clears, best score and clear time saved; a new record flagged; RETRY is a new random run with the same car and fresh items", () => {
  const store = new Map();
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
  const p = new Progress(storage);
  let before = p.recordVehicleRun("coinRush", "mini", { success: false, score: 120, bigCoins: 6, time: 180 });
  assert.equal(before.bestScore, 0);
  before = p.recordVehicleRun("coinRush", "mini", { success: true, score: 900, bigCoins: 12, time: 150 });
  assert.equal(before.bestScore, 120);
  before = p.recordVehicleRun("coinRush", "super", { success: true, score: 500, bigCoins: 10, time: 140 });
  assert.equal(before.bestScore, 0);
  const again = new Progress(storage);
  const mini = again.vehicleRecord("coinRush", "mini");
  assert.deepEqual([mini.plays, mini.clears, mini.bestScore, mini.bestTime], [2, 1, 900, 150]);
  assert.equal(again.vehicleRecord("coinRush", "super").bestScore, 500);
  // (After a continue the same run is not another play.)
  again.recordVehicleRun("coinRush", "super", { success: true, score: 400, bigCoins: 10, time: 150, repeat: true });
  assert.equal(again.vehicleRecord("coinRush", "super").plays, 1);
  // RETRY: a new random seed (sim.reset without one), same car, three items.
  const s = new Simulation(mapGenerator(3, "downtown"), { mission: "coinRush", vehicle: "monster", city: true, cityProfile: "mobile", cityGenerator: mapGenerator, random: random(3) });
  s.start();
  const first = { seed: s.layout.seed, spots: s.carriers.map((t) => Math.round(t.x) + "," + Math.round(t.z)).join("|") };
  s.useItem("shield");
  s.reset("coinRush", "monster");
  s.start();
  assert.equal(s.vehicleId, "monster");
  assert.notEqual(s.layout.seed, first.seed, "a new layout");
  assert.deepEqual(Object.values(s.items).map((i) => i.count), [3, 3, 3]); // (V2.0: three of each)
  assert.equal(s.carriers.length, 2);
  assert.ok(s.carriers.every((t) => t.carrier.stock === 5));
  assert.equal(bigTaken(s), 0);
});
