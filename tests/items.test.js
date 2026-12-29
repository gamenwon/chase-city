// Items (game/items.js): three slots shared by every map. REPAIR heals
// 30 % (never past full, not used up at full), SHIELD blocks all damage
// for 5 s (no stacking, run clock so pause stops it), CLEAR sweeps the
// debris within 15 m (and nothing else: no mission objects, no points, no
// explosions). One of each per game; reset on a new game.
import test from "node:test";
import assert from "node:assert/strict";
import { Simulation } from "../src/game/simulation.js";
import { mapGenerator } from "../src/world/maps.js";
import { random } from "../scripts/autoplay.js";
import { hurt, hurtImpact } from "../src/game/durability.js";
import { ITEMS, ITEM_CONFIG, SLOT_ORDER, resetItems, itemView, shieldActive } from "../src/game/items.js";
import { addWreck, updateWrecks } from "../src/game/wrecks.js";
import { objectiveView } from "../src/ui/objective.js";
import { DEV_CONFIG } from "../src/game/dev-config.js";

// (The normal one-a-game inventory: the development / QA unlimited-items
// switch is off for these tests.)
DEV_CONFIG.unlimitedItems = false;

const make = (mission = "coinRush", map = "downtown", seed = 3, extra = {}) =>
  new Simulation(mapGenerator(seed, map), { mission, city: map === "downtown", cityProfile: "mobile", cityGenerator: mapGenerator, random: random(seed), seed, ...extra });
const step = (s, seconds) => {
  for (let i = 0; i < Math.round(seconds * 60); i++) s.update(1 / 60, {});
};

test("items: three slots in order, three of each to start (V2.0), values configurable, back to the start on a new game", () => {
  assert.deepEqual([...SLOT_ORDER], ["repair", "shield", "clear"]);
  assert.equal(ITEMS.repair.share, 0.3);
  assert.equal(ITEMS.shield.duration, 5);
  assert.equal(ITEMS.clear.radius, 15);
  assert.deepEqual({ ...ITEM_CONFIG.start }, { repair: 3, shield: 3, clear: 3 });
  const s = make();
  s.start();
  hurt(s, "wall", 20);
  assert.equal(s.useItem("repair").ok, true);
  assert.equal(s.useItem("shield").ok, true);
  assert.equal(s.useItem("clear").ok, true);
  for (const id of SLOT_ORDER) assert.equal(s.items[id].count, ITEM_CONFIG.start[id] - 1, id);
  // All used: the next use is refused (and nothing happens).
  for (let k = 1; k < ITEM_CONFIG.start.clear; k++) assert.equal(s.useItem("clear").ok, true);
  assert.equal(s.items.clear.count, 0);
  assert.deepEqual(s.useItem("clear"), { ok: false, reason: "empty" });
  // New game: all back (and no shield carried over).
  s.reset();
  for (const id of SLOT_ORDER) assert.equal(s.items[id].count, ITEM_CONFIG.start[id], id);
  assert.equal(shieldActive(s), false);
  // Another map, same system.
  const p = make("cargoRun", "port");
  for (const id of SLOT_ORDER) assert.equal(p.items[id].count, ITEM_CONFIG.start[id], `port ${id}`);
  // Start quantities from a config.
  resetItems(p, { start: { repair: 3, shield: 0, clear: 2 } });
  assert.deepEqual(SLOT_ORDER.map((id) => p.items[id].count), [3, 0, 2]);
  // Unknown item, game not running: refused.
  const q = make();
  assert.equal(q.useItem("clear").reason, "not-running");
  q.start();
  assert.equal(q.useItem("nitro").reason, "unknown");
});

test("REPAIR: +30 % of max durability at once, never past full, not used up when already full", () => {
  const s = make();
  s.start();
  assert.equal(s.hp, s.maxHp);
  assert.deepEqual(s.useItem("repair"), { ok: false, reason: "full" });
  assert.equal(s.items.repair.count, ITEM_CONFIG.start.repair, "not consumed at full");
  s.hp = s.maxHp * 0.5;
  s.health = s.healthWritten = 50;
  const r = s.useItem("repair");
  assert.ok(r.ok);
  assert.equal(Math.round(s.health), 80, "50 % + 30 %");
  assert.equal(s.items.repair.count, ITEM_CONFIG.start.repair - 1);
  assert.ok(s.events.some((e) => e.type === "item" && e.item === "repair"), "event for the effect and the sound");
  // Capped at full.
  const t = make();
  t.start();
  t.hp = t.maxHp * 0.9;
  t.health = t.healthWritten = 90;
  t.useItem("repair");
  assert.equal(t.hp, t.maxHp);
  assert.equal(t.health, 100);
  assert.equal(itemView(t, "repair").count, ITEM_CONFIG.start.repair - 1);
});

test("SHIELD: no damage of any kind for 5 s, then damage again; no stacking; paused game = paused shield", () => {
  const s = make();
  s.start();
  s.police = [];
  assert.ok(s.useItem("shield").ok);
  assert.equal(shieldActive(s), true);
  const before = s.hp;
  assert.equal(hurt(s, "wall", 8), 0);
  assert.equal(hurtImpact(s, "police", 30, "k1"), 0);
  assert.equal(hurt(s, "explosion", 25), 0);
  assert.equal(hurt(s, "destroyer", 12), 0);
  assert.equal(s.hp, before, "untouched");
  assert.ok(s.damageStats.shielded >= 4);
  // Already on: a second shield is not used (no extension).
  s.items.shield.count = 1;
  assert.deepEqual(s.useItem("shield"), { ok: false, reason: "active" });
  assert.equal(s.items.shield.count, 1);
  const until = s.shieldUntil;
  // The slot shows the time left.
  const v = itemView(s, "shield");
  assert.ok(v.active && v.remaining > 4.9 && v.remaining <= 5);
  // Pause: the run clock stops, so does the shield (no sim.update).
  const wall = Date.now();
  while (Date.now() - wall < 30);
  assert.equal(itemView(s, "shield").remaining, v.remaining);
  step(s, 4.5);
  assert.equal(shieldActive(s), true);
  assert.equal(s.shieldUntil, until);
  step(s, 0.6);
  assert.equal(shieldActive(s), false, "expired after 5 s");
  assert.ok(hurt(s, "wall", 8) > 0, "damage again");
});

test("CLEAR: debris within 15 m goes (collision and route boxes too); mission objects, live police, intact buildings stay; no points, no explosions", () => {
  const s = make("coinRush");
  s.start();
  const p = s.player, city = s.city;
  // A broken wall cell to stand by (rubble heap), and the car next to it.
  const cell = s.buildingCells.cells.find((c) => s.buildingCells.cells.filter((o) => Math.hypot(o.x - c.x, o.z - c.z) < 14).length >= 3);
  assert.ok(cell, "a low-rise building");
  cell.alive = false;
  s.buildingCells.version++;
  Object.assign(p, { x: cell.x + cell.w / 2 + 3, z: cell.z, vx: 0, vz: 0 });
  // A police wreck (solid) 6 m away, one 30 m away.
  const near = addWreck(s, { x: p.x + 6, z: p.z, angle: 0 }, 0);
  const far = addWreck(s, { x: p.x + 30, z: p.z, angle: 0 }, 0);
  s.elapsed += 1;
  updateWrecks(s);
  assert.ok(s.solids.includes(near) && near.solid);
  // Wrecked traffic and a parked wreck in its spot.
  const wreckCar = { id: 9001, x: p.x - 5, z: p.z + 3, angle: 0, vx: 0, vz: 0, speed: 0, state: "wreck", health: 0 };
  const spot = { x: p.x + 2, z: p.z - 7, angle: 0, id: 77, wrecked: true };
  const parked = { id: 9002, x: spot.x, z: spot.z, angle: 0, vx: 0, vz: 0, speed: 0, state: "wreck", health: 0, parked: true, spot };
  spot.car = parked;
  city.parking.push(spot);
  // An intact parked car right there too (not debris).
  const spot2 = { x: p.x - 3, z: p.z - 4, angle: 0, id: 78 };
  const live = { id: 9003, x: spot2.x, z: spot2.z, angle: 0, vx: 0, vz: 0, speed: 0, state: "parked", health: 100, parked: true, spot: spot2 };
  spot2.car = live;
  city.parking.push(spot2);
  city.traffic.push(wreckCar, parked, live);
  // A fallen tree with its blocking box, and a standing prop nearby.
  const [prop, standing] = city.props.filter((q) => q.state === "stand").sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z));
  Object.assign(prop, { x: p.x + 4, z: p.z + 6, state: "down", dirty: true });
  const treeBox = { x: prop.x, z: prop.z, w: 1.2, d: 4, kind: "tree" };
  city.solids.push(treeBox);
  prop.solidRef = treeBox;
  s.refreshNavigation();
  assert.ok(s.solids.includes(treeBox));
  // Mission objects and live things within the radius.
  const coin = s.coins.find((c) => !c.taken);
  Object.assign(coin, { x: p.x + 3, z: p.z - 2 });
  const cop = s.police.find((c) => c.state === "active") || s.police[0];
  if (cop) Object.assign(cop, { x: p.x - 7, z: p.z - 1, state: "active" });
  const barricade = { x: p.x + 8, z: p.z + 8, w: 3, d: 1, kind: "barricade" };
  s.barricades.push(barricade);
  s.refreshNavigation();
  const intactNear = s.buildingCells.cells.filter((c) => c.alive && Math.hypot(c.x - p.x, c.z - p.z) < 15);
  const score = { coins: s.coins.filter((c) => c.taken).length, run: s.runCoins, credits: s.credits, chaos: s.chaos?.score ?? null };
  const explosions = s.events.filter((e) => e.type === "explosion").length;

  const r = s.useItem("clear");
  assert.ok(r.ok);
  const kinds = r.cleared.map((c) => c.kind).sort();
  assert.deepEqual(kinds, ["car", "car", "prop", "rubble", "wreck"].sort(), JSON.stringify(r.cleared));
  // Gone: data and boxes.
  assert.ok(!s.wrecks.includes(near), "police wreck gone");
  assert.ok(!s.solids.includes(near), "its collision box gone");
  assert.ok(!s.navigation.solids?.includes?.(near), "its route-planner box gone");
  assert.ok(!city.traffic.includes(wreckCar) && !city.traffic.includes(parked), "car wrecks gone");
  assert.equal(prop.state, "cleared");
  assert.ok(!city.solids.includes(treeBox) && !s.solids.includes(treeBox), "fallen tree box gone");
  assert.ok(cell.cleared, "rubble heap gone");
  // Stays: outside the radius, live things, mission objects.
  assert.ok(s.wrecks.includes(far) && s.solids.includes(far), "wreck 30 m away stays");
  assert.ok(city.traffic.includes(live), "live traffic stays");
  assert.equal(standing.state, "stand");
  assert.ok(!coin.taken && s.coins.includes(coin), "coin stays");
  if (cop) assert.equal(cop.state, "active", "police stay");
  assert.ok(s.barricades.includes(barricade) && s.solids.includes(barricade), "barricade stays");
  for (const c of intactNear) assert.ok(c.alive && !c.cleared, "intact walls stay");
  // No points, no explosions.
  assert.deepEqual({ coins: s.coins.filter((c) => c.taken).length, run: s.runCoins, credits: s.credits, chaos: s.chaos?.score ?? null }, score);
  assert.equal(s.events.filter((e) => e.type === "explosion").length, explosions);
  // (The stand-in barricade has no road data for the barricade system.)
  s.barricades = s.barricades.filter((b) => b !== barricade);
  s.refreshNavigation();
  // Never back: the parked wreck's spot stays empty as the city refills.
  step(s, 2);
  assert.ok(!spot.car && spot.cleared, "spot not refilled");
  assert.ok(!s.wrecks.includes(near));
  assert.equal(prop.state, "cleared");
});

test("CLEAR opens the way again: a wreck across the road holds the car up; after CLEAR it drives straight on", () => {
  const drive = (useClear) => {
    const s = make("coinRush", "downtown", 3, { barricades: false, reinforcements: false });
    s.start();
    s.police = [];
    s.destroyerOption = false;
    const p = s.player;
    p.speed = 0;
    // A solid police wreck 9 m ahead on the car's own road.
    const fx = -Math.sin(p.angle), fz = -Math.cos(p.angle);
    const w = addWreck(s, { x: p.x + fx * 9, z: p.z + fz * 9, angle: p.angle + Math.PI / 2 }, 0);
    s.elapsed += 1;
    updateWrecks(s);
    const w0 = { x: w.x, z: w.z };
    if (useClear) assert.ok(s.useItem("clear").ok);
    const x0 = p.x, z0 = p.z;
    for (let i = 0; i < 90; i++) {
      s.police = [];
      s.destroyer = null;
      s.destroyerDueAt = Infinity;
      s.update(1 / 60, { up: true });
    }
    return { along: (p.x - x0) * fx + (p.z - z0) * fz, w, x0: w0.x, z0: w0.z, moved: s.wrecks.includes(w) ? Math.hypot(w.x - w0.x, w.z - w0.z) : 0 };
  };
  const blocked = drive(false), open = drive(true);
  console.log(`# 1.5 s from a standstill: ${blocked.along.toFixed(1)} m with the wreck in the way, ${open.along.toFixed(1)} m after CLEAR`);
  assert.ok(blocked.along < open.along * 0.7, `the wreck holds the car up (${blocked.along.toFixed(1)} m vs ${open.along.toFixed(1)} m)`);
  assert.ok(open.along > 20, `after CLEAR the car drives straight on (${open.along.toFixed(1)} m)`);
});

test("CLEAR in CITY CHAOS gives no score; works on PORT and MINE (nothing to sweep is still a use)", () => {
  const s = make("cityChaos");
  s.start();
  addWreck(s, { x: s.player.x + 5, z: s.player.z, angle: 0 }, 0);
  s.elapsed += 1;
  updateWrecks(s);
  const before = s.chaos.score;
  const r = s.useItem("clear");
  assert.equal(r.cleared.length, 1);
  assert.equal(s.chaos.score, before);
  for (const [m, map] of [["cargoRun", "port"], ["mineEscape", "mine"]]) {
    const q = make(m, map);
    q.start();
    const r2 = q.useItem("clear");
    assert.ok(r2.ok, map);
    assert.equal(q.items.clear.count, ITEM_CONFIG.start.clear - 1);
  }
});

test("HUD mission card: coins / cargo / escape time / target bar per map, with the clock", () => {
  const c = make("coinRush");
  c.start();
  let v = objectiveView(c);
  assert.equal(v.label, "BIG COIN");
  // (9th round: five BIG COINS in 75 s; was ten in 180 s.)
  assert.equal(v.value, "0 / 5");
  assert.ok(v.time && v.time.total === 75 && v.time.text === "01:15");
  const p = make("cargoRun", "port");
  p.start();
  v = objectiveView(p);
  assert.equal(v.value, "0 / 2");
  assert.equal(v.time.total, 90); // (9th round: two packages, 90 s; RC1 six, 5 min)
  const m = make("mineEscape", "mine");
  m.start();
  v = objectiveView(m);
  assert.equal(v.label, "탈출 남은 시간");
  assert.equal(v.value, "02:00");
  assert.ok(v.time && !v.bar);
  const t = make("targetHunt");
  t.start();
  v = objectiveView(t);
  assert.equal(v.label, "TARGET");
  assert.equal(v.bar.kind, "target");
  assert.equal(v.bar.share, 1);
  // (9th round: a 60 s clock; it had none.)
  assert.ok(v.time && v.time.total === 60 && v.time.text === "01:00");
  t.target.health = 40;
  assert.equal(objectiveView(t).bar.share, 0.4);
  const ch = make("cityChaos");
  ch.start();
  v = objectiveView(ch);
  assert.equal(v.label, "CITY CHAOS");
});
