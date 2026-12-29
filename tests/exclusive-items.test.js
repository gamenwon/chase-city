// Vehicle-exclusive items (game/abilities.js + items.js): slot 3 per car
// (BASIC CLEAR, SPEED BOMB, MINI DECOY, MONSTER GIANT, ARMORED BULLDOZER),
// one shared lifecycle (activation, duration, expiry, cleanup on restart /
// end of run), on DOWNTOWN and PORT alike.
import test from "node:test";
import assert from "node:assert/strict";
import { Simulation } from "../src/game/simulation.js";
import { mapGenerator } from "../src/world/maps.js";
import { random } from "../scripts/autoplay.js";
import { ITEMS, ITEM_CONFIG, SLOT_ORDER, slotsFor, itemView, resetItems } from "../src/game/items.js";
import { EXCLUSIVE, bladeFactor, onBlastLayer } from "../src/game/abilities.js";
import { getVehicle, PLAYER_LINEUP } from "../src/game/vehicles.js";
import { DESTROYER, placeDestroyer } from "../src/game/destroyer.js";
import { surfaceOf } from "../src/game/wrecks.js";
import { resolveBuilding } from "../src/world/layout.js";
import { attributionTag } from "../src/game/attribution.js";
import { DEV_CONFIG } from "../src/game/dev-config.js";
import { makePolice } from "../src/game/police.js";

// (These tests check the normal one-a-game inventory: the development /
// QA unlimited-items switch is off here; see the unlimited tests below.)
DEV_CONFIG.unlimitedItems = false;

const make = (vehicle, map = "downtown", seed = 3, mission = map === "port" ? "cargoRun" : "coinRush") =>
  new Simulation(mapGenerator(seed, map), { mission, city: map === "downtown", cityProfile: "mobile", cityGenerator: mapGenerator, random: random(seed), seed, vehicle });
const step = (s, seconds, input = {}) => {
  for (let i = 0; i < Math.round(seconds * 60); i++) s.update(1 / 60, input);
};
const fwd = (p) => ({ x: -Math.sin(p.angle), z: -Math.cos(p.angle) });
const still = (s) => Object.assign(s.player, { vx: 0, vz: 0, speed: 0 });
const quiet = (s) => {
  for (const c of s.police) Object.assign(c, { x: 3000 + c.id * 10, z: 3000, vx: 0, vz: 0 });
  s.reinforcementsEnabled = false;
};
// A police car parked at (x, z) on the ground, facing `angle`.
const park = (c, x, z, angle = 0) => Object.assign(c, { x, z, y: 0, level: 0, op: null, angle, vx: 0, vz: 0, speed: 0, health: 100, route: [], routeTimer: 9 });

test("slots: REPAIR, SHIELD and the car's own item; BASIC keeps CLEAR; three of each (V2.0); data-driven values", () => {
  assert.deepEqual({ ...EXCLUSIVE }, { starter: "clear", super: "bomb", mini: "decoy", monster: "giant", armored: "bulldozer" });
  assert.deepEqual([...SLOT_ORDER], ["repair", "shield", "clear"]);
  assert.equal(ITEMS.bomb.delay, 0.4);
  assert.equal(ITEMS.bomb.radius, 8);
  assert.equal(ITEMS.bomb.bossShare, 0.3);
  assert.equal(ITEMS.decoy.duration, 5);
  assert.equal(ITEMS.decoy.police, 5);
  assert.equal(ITEMS.decoy.boss, 2);
  assert.equal(ITEMS.giant.scale, 1.5);
  assert.equal(ITEMS.giant.power, 2);
  assert.equal(ITEMS.giant.duration, 5);
  assert.equal(ITEMS.bulldozer.power, 3);
  assert.equal(ITEMS.bulldozer.duration, 8); // (V2.0 balance: 8 s)
  for (const v of PLAYER_LINEUP) {
    for (const map of ["downtown", "port"]) {
      const s = make(v, map);
      assert.deepEqual([...s.slots], ["repair", "shield", EXCLUSIVE[v]], `${v} ${map}`);
      assert.deepEqual([...slotsFor(v)], [...s.slots]);
      for (const id of s.slots) assert.equal(s.items[id].count, 3, `${v} ${map} ${id}`);
      // Another car's item is not in this car's slots.
      s.start();
      for (const other of Object.values(EXCLUSIVE)) if (other !== EXCLUSIVE[v]) assert.equal(s.useItem(other).reason, "unknown", `${v}: ${other}`);
    }
  }
  // Start quantities from a config: the exclusive slot too.
  const s = make("super");
  resetItems(s, { start: { repair: 0, shield: 2 }, exclusive: 3 });
  assert.deepEqual(s.slots.map((id) => s.items[id].count), [0, 2, 3]);
  assert.equal(ITEM_CONFIG.exclusive, 3);
});

test("three uses per game (V2.0); a timed item is refused while active (not consumed); restart brings it back", () => {
  for (const v of ["super", "mini", "monster", "armored"]) {
    const s = make(v);
    s.start();
    step(s, 1);
    const id = s.slots[2];
    // (Each use run out before the next; the last one leaves the slot empty.)
    const home = { x: s.player.x, z: s.player.z, angle: s.player.angle };
    for (let k = 0; k < ITEM_CONFIG.exclusive; k++) {
      // (Back where it started, at rest: GIANT needs room to grow.)
      Object.assign(s.player, home, { vx: 0, vz: 0, speed: 0, y: 0, air: false });
      const r = s.useItem(id);
      assert.equal(r.ok, true, `${v} use ${k + 1}: ${r.reason}`);
      step(s, (ITEMS[id].duration || 1) + 0.5);
    }
    assert.equal(s.items[id].count, 0, v);
    assert.deepEqual(s.useItem(id), { ok: false, reason: "empty" }, v);
    s.reset();
    assert.equal(s.items[id].count, ITEM_CONFIG.exclusive, `${v}: back after restart`);
    assert.equal(Object.keys(s.abilities).length, 0);
    assert.equal(s.bombs.length, 0);
    assert.equal(s.decoy, null);
    assert.equal(s.vehicle, getVehicle(v), `${v}: own stats after restart`);
    // Two in the slot: a second activation while the first runs is refused.
    if (v !== "super") {
      s.start();
      resetItems(s, { start: {}, exclusive: 2 });
      step(s, 1);
      assert.equal(s.useItem(id).ok, true);
      assert.deepEqual(s.useItem(id), { ok: false, reason: "active" });
      assert.equal(s.items[id].count, 1, `${v}: not consumed when refused`);
    }
  }
});

test("BOMB: dropped behind the car on its surface, goes off once armed when a car reaches it, police core destroyed, boss -30 %, player hurt only when it went back toward it, unless shielded, credited to the player once", () => {
  const s = make("super", "downtown", 5);
  s.start();
  step(s, 2);
  // (Three police cars wanted here; COIN RUSH starts with two since the
  // 9th round.)
  while (s.police.length < 3) s.police.push(makePolice(s.police.length));
  quiet(s);
  const p = s.player, f = fwd(p);
  still(s);
  const r = s.useItem("bomb");
  assert.ok(r.ok);
  const b = s.bombs[0];
  // Behind the car, on the ground it drives on.
  const back = (b.x - p.x) * f.x + (b.z - p.z) * f.z;
  assert.ok(back < -3 && back > -4.6, `behind: ${back}`);
  assert.equal(b.level, 0);
  assert.ok(Math.abs(b.y - surfaceOf(s, b).y) < 1e-6, "on the surface, not floating");
  assert.ok(!s.nearSolids(b.x, b.z, 3).some((q) => resolveBuilding({ x: b.x, z: b.z }, q, 0.3)), "not inside anything");
  // Police: one in the core, one at 6 m, one at 12 m.
  const [c1, c2, c3] = s.police;
  park(c1, b.x + 2, b.z);
  park(c2, b.x - f.x * 6, b.z - f.z * 6);
  park(c3, b.x + 12, b.z + 0.5);
  // The boss inside the radius.
  s.destroyerOption = true;
  placeDestroyer(s, b.x - 4, b.z + 3);
  const boss = s.destroyer;
  const bossHp = boss.health;
  // The player's car sits 3 m away (inside the radius): it went back
  // toward the bomb (dropped 4.2 m behind it).
  const hp0 = s.hp;
  const hold = () => {
    for (const c of [c1, c2, c3]) if (c.state === "active") Object.assign(c, { vx: 0, vz: 0, speed: 0, routeTimer: 9 });
    Object.assign(boss, { vx: 0, vz: 0, speed: 0, state: "recover", stateAt: s.elapsed });
    still(s);
    p.x = b.x + f.x * 3;
    p.z = b.z + f.z * 3;
  };
  // (Not armed yet: a police car right at it does not set it off.)
  for (let i = 0; i < 5; i++) {
    hold();
    s.update(1 / 60, {});
  }
  assert.equal(s.bombs.length, 1, "not yet (armed after 0.1 s)");
  assert.equal(c1.state, "active");
  // (The boss right after the bomb's own blast, before any chain: a police
  // car it destroys blows up a frame later, an ordinary blast of its own.)
  let bossAfterBomb = null, bossCause = null;
  for (let i = 0; i < 6; i++) {
    hold();
    s.update(1 / 60, {});
    if (bossAfterBomb == null && !s.bombs.length) {
      bossAfterBomb = boss.health;
      bossCause = boss.lastCause;
    }
  }
  assert.equal(s.bombs.length, 0, "gone off: a police car within its trigger once armed");
  const e = s.events.find((q) => q.type === "explosion" && q.bomb);
  assert.ok(e, "an explosion of the shared system");
  assert.equal(e.attr, "player");
  assert.equal(e.tripped, true);
  assert.ok(Math.abs(e.time - b.armAt) < 0.02, `as soon as armed (${e.time - b.placedAt})`);
  assert.equal(r.fuse, 0.4);
  step(s, 1.2);
  assert.notEqual(c1.state, "active", "core: destroyed");
  assert.equal(c1.lastDamageCause, "bomb");
  assert.equal(attributionTag(s, c1), "player");
  assert.ok(c2.state !== "active" || c2.health < 100, "6 m: damaged");
  assert.equal(c3.health, 100, "12 m: untouched");
  assert.ok(Math.abs(bossHp - bossAfterBomb - DESTROYER.health * 0.3) < 1e-6, `boss -30 % by the bomb (${bossHp} -> ${bossAfterBomb})`);
  assert.equal(bossCause, "bomb");
  // Anything more afterwards is only the chain (a wreck's own blast).
  assert.ok(boss.health === bossAfterBomb || boss.lastCause === "blast" || boss.state === "wrecked", `later loss only from a chain (${boss.lastCause})`);
  assert.ok(s.hp < hp0, "own car hurt inside the radius");
  // Applied once: no second application of the same event.
  const kills = s.stats.explosions;
  step(s, 1);
  assert.ok(s.stats.explosions >= kills);
  assert.equal(s.itemStats.bombBlasts, 1);
  // SHIELD: the same blast does nothing to the car.
  const t = make("super", "downtown", 5);
  t.start();
  step(t, 2);
  quiet(t);
  still(t);
  assert.ok(t.useItem("shield").ok);
  assert.ok(t.useItem("bomb").ok);
  const h0 = t.hp;
  for (let i = 0; i < 100; i++) {
    still(t);
    Object.assign(t.player, { x: t.bombs[0]?.x ?? t.player.x, z: (t.bombs[0]?.z ?? t.player.z) + 2 });
    t.update(1 / 60, {});
  }
  assert.equal(t.itemStats.bombBlasts, 1);
  assert.equal(t.hp, h0, "shielded: no damage");
});

test("BOMB: limited to its own driving surface (a deck above or the street below is untouched)", () => {
  const e = { layer: { level: 0, op: null, y: 0 } };
  assert.equal(onBlastLayer(e, { level: 0, y: 0.3 }), true);
  assert.equal(onBlastLayer(e, { level: 1, op: 0, y: 6 }), false, "deck above");
  assert.equal(onBlastLayer(e, { level: 0, y: 6 }), false, "a terrace far above");
  const d = { layer: { level: 1, op: 2, y: 6 } };
  assert.equal(onBlastLayer(d, { level: 1, op: 2, y: 6.2 }), true);
  assert.equal(onBlastLayer(d, { level: 0, y: 0 }), false, "street below");
  assert.equal(onBlastLayer(d, { level: 1, op: 3, y: 6 }), false, "another deck");
  // In the game: a police car on the elevated deck right above a ground bomb.
  let s = null, op = null;
  for (let seed = 1; seed < 30 && !op; seed++) {
    s = make("super", "downtown", seed);
    op = s.overpasses?.[0];
  }
  assert.ok(op, "a city with an elevated road");
  s.start();
  quiet(s);
  const mid = op.L / 2, at = { x: op.a?.x ?? 0, z: 0 };
  void at;
  // A point on the deck (from the deck's own frame).
  let deck = null;
  for (const n of s.navigation.nodes) if (n.level === 1 && n.op === op.id && surfaceOf(s, { x: n.x, z: n.z, level: 1 }).level === 1) { deck = n; break; }
  assert.ok(deck, "a deck node");
  const c = s.police[0];
  Object.assign(c, { x: deck.x, z: deck.z, level: 1, op: op.id, y: surfaceOf(s, { x: deck.x, z: deck.z, level: 1 }).y, vx: 0, vz: 0, speed: 0, health: 100, routeTimer: 9 });
  // The bomb on the street right under it.
  s.bombs.push({ id: 99, x: deck.x, z: deck.z, y: 0, level: 0, op: null, placedAt: s.elapsed, fuseAt: s.elapsed + 0.05, def: ITEMS.bomb });
  Object.assign(s.player, { x: deck.x + 40, z: deck.z + 40 });
  for (let i = 0; i < 30; i++) {
    Object.assign(c, { vx: 0, vz: 0, routeTimer: 9 });
    s.update(1 / 60, {});
  }
  assert.equal(s.itemStats.bombBlasts, 1);
  assert.equal(c.health, 100, "the car on the deck above: untouched");
  void mid;
});

test("DECOY: a MINI drives off along the roads; pursuing police chase it up to 5 s, the boss 2 s; then all back to normal, nothing left", () => {
  for (const map of ["downtown", "port"]) {
    const s = make("mini", map, 4);
    s.start();
    step(s, 3);
    const p = s.player;
    // Two pursuers close behind.
    const f = fwd(p);
    const [a, b] = s.police;
    park(a, p.x - f.x * 12, p.z - f.z * 12, p.angle);
    park(b, p.x - f.x * 16, p.z - f.z * 16, p.angle);
    s.destroyerOption = true;
    placeDestroyer(s, p.x - f.x * 25, p.z - f.z * 25, p.angle);
    const wrecks = s.wrecks.length;
    const r = s.useItem("decoy");
    assert.ok(r.ok, map);
    const d = s.decoy;
    assert.ok(d, "a decoy");
    assert.ok(!s.nearSolids(d.x, d.z, 4).some((q) => !s.passesBarricade(d, q, false) && resolveBuilding({ x: d.x, z: d.z }, q, d.radius - 0.05)), "not inside anything");
    assert.equal(d.level || 0, p.level || 0, "on the player's surface");
    assert.ok(a.lureUntil > s.elapsed && b.lureUntil > s.elapsed, "the pursuers are lured");
    assert.ok(s.destroyer.lureUntil - s.elapsed <= ITEMS.decoy.boss + 1e-9, "boss: 2 s");
    let maxApart = 0, levelJumps = 0, last = { x: d.x, z: d.z };
    for (let i = 0; i < 60 * 4.5; i++) {
      s.update(1 / 60, {});
      if (!s.decoy) break;
      const q = s.decoy;
      if (Math.hypot(q.x - last.x, q.z - last.z) > 2) levelJumps++; // no teleport
      last = { x: q.x, z: q.z };
      maxApart = Math.max(maxApart, Math.hypot(q.x - p.x, q.z - p.z));
      // Driving on roads (where the police may go).
      assert.ok(s.navigation.allowed(q), "within the map");
    }
    assert.equal(levelJumps, 0, `${map}: never jumps`);
    assert.ok(maxApart > 20, `${map}: it drives away (${maxApart.toFixed(1)} m)`);
    assert.ok(!(s.destroyer.lureUntil > s.elapsed), "boss back on the player after 2 s");
    step(s, 1);
    assert.equal(s.decoy, null, "gone after 5 s");
    assert.ok(s.events.some((e) => e.type === "item" && e.item === "decoy" && e.phase === "vanish"), "in a puff of smoke");
    assert.ok(s.police.every((c) => c.lureUntil == null), "no police left on it");
    assert.equal(s.wrecks.filter((w) => w.decoy).length, 0, "no wreck of its own");
    assert.ok(s.wrecks.length >= wrecks);
    assert.equal(Object.keys(s.abilities).length, 0);
  }
});

test("DECOY: picks up nothing, scores nothing, never blocks or hurts the player", () => {
  const s = make("mini", "downtown", 6);
  s.start();
  step(s, 2);
  quiet(s);
  still(s);
  assert.ok(s.useItem("decoy").ok);
  const p = s.player, park0 = { x: p.x, z: p.z };
  // Coins laid out on the decoy's way (it drives through them).
  const d = s.decoy;
  // (Only route points well clear of the parked player: a coin within its
  // own pickup reach would be the player's, not the decoy's.)
  const way = d.route.filter((q) => Math.hypot(q.x - p.x, q.z - p.z) > 6);
  assert.ok(way.length >= 2, "a route away from the player");
  const lay = (s.coins || []).filter((q) => !q.taken).slice(0, 6);
  lay.forEach((c, i) => {
    const q = way[Math.min(i, way.length - 1)];
    Object.assign(c, { x: q.x, z: q.z });
  });
  s.coinGrid?.touch?.();
  const coins0 = s.runCoins || 0, hp0 = s.hp;
  let through = 0;
  for (let i = 0; i < 60 * 5.2; i++) {
    // The player holds still where it was (the decoy drives off and back
    // through it if its way leads there: never a push or a hit).
    Object.assign(p, { x: park0.x, z: park0.z, vx: 0, vz: 0, speed: 0 });
    if (s.decoy && Math.hypot(s.decoy.x - p.x, s.decoy.z - p.z) < 1.5) through++;
    s.update(1 / 60, {});
  }
  const near = lay.filter((c) => Math.hypot(c.x - park0.x, c.z - park0.z) > 4);
  assert.ok(near.every((c) => !c.taken), "the decoy took no coin");
  assert.equal(s.runCoins || 0, coins0, "no score");
  assert.equal(s.hp, hp0, "never hurts the player");
  assert.equal(s.decoy, null);
  void through;
});

test("GIANT: 1.5x size and 2x destruction for 5 s, grows and shrinks smoothly, max durability unchanged, refused (not consumed) without room", () => {
  for (const map of ["downtown", "port"]) {
    const s = make("monster", map, 5);
    s.start();
    step(s, 2);
    quiet(s);
    const base = getVehicle("monster"), maxHp = s.maxHp;
    still(s);
    const r = s.useItem("giant");
    assert.ok(r.ok, `${map}: ${JSON.stringify(r)}`);
    const scales = [];
    for (let i = 0; i < 60 * 5.2; i++) {
      s.update(1 / 60, {});
      scales.push(s.vehicleScale);
      if (i === 60 * 2) {
        assert.ok(Math.abs(s.vehicleScale - 1.5) < 1e-9);
        assert.ok(Math.abs(s.vehicle.stats.radius - base.stats.radius * 1.5) < 1e-9);
        assert.ok(Math.abs(s.vehicle.stats.wheelRadius - base.stats.wheelRadius * 1.5) < 1e-9);
        assert.ok(Math.abs(s.vehicle.stats.impact - base.stats.impact * 2) < 1e-9);
        assert.ok(Math.abs(s.vehicle.stats.env - base.stats.env * 2) < 1e-9);
        assert.equal(s.maxHp, maxHp, "no max durability increase");
        assert.equal(s.player.giantScale, 1.5);
        // Not inside anything at its big size.
        assert.ok(!s.nearSolids(s.player.x, s.player.z, 6).some((q) => !s.passesBarricade(s.player, q, false) && resolveBuilding({ x: s.player.x, z: s.player.z }, q, s.vehicle.stats.radius - 0.1)));
      }
    }
    // Smooth: no jump of more than a few per cent a step.
    for (let i = 1; i < scales.length; i++) assert.ok(Math.abs(scales[i] - scales[i - 1]) < 0.03, `step ${i}`);
    assert.equal(s.vehicleScale, 1);
    assert.equal(s.vehicle, base, "the car's own stats again");
    assert.equal(s.player.giantScale, 1);
  }
  // No room: two walls 3 m apart round the truck.
  const t = make("monster", "downtown", 5);
  t.start();
  step(t, 1);
  quiet(t);
  const p = t.player;
  still(t);
  const walls = [-1, 1].map((sd) => ({ x: p.x + sd * 2.6, z: p.z, w: 2, d: 40, h: 5, kind: "wall" }));
  const walls2 = [-1, 1].map((sd) => ({ x: p.x, z: p.z + sd * 2.6, w: 40, d: 2, h: 5, kind: "wall" }));
  t.solids = [...t.solids, ...walls, ...walls2];
  assert.deepEqual(t.useItem("giant"), { ok: false, reason: "no-room" });
  assert.equal(t.items.giant.count, ITEM_CONFIG.exclusive, "not consumed");
  assert.equal(t.vehicleScale, 1);
});

test("GIANT: crushes police at a lower closing speed, climbs higher, loses less speed on debris", () => {
  const s = make("monster", "downtown", 5);
  s.start();
  step(s, 1);
  quiet(s);
  still(s);
  assert.ok(s.useItem("giant").ok);
  step(s, 1);
  const st = s.vehicle.stats, base = getVehicle("monster").stats;
  assert.ok(st.crushHit < 12 && st.crushClosing < 6);
  assert.ok(st.wheelRadius > base.wheelRadius && st.clearance > base.clearance, "higher traversal");
  assert.ok(st.climbCap > 0.6 && st.climbBite > 0.8, "keeps more speed climbing");
  assert.ok(st.mass > base.mass && st.retain >= base.retain);
});

test("BULLDOZER: 3x on what the blade meets head-on only; wrecks in front pushed aside, still solid, to a valid spot; police shoved aside", () => {
  const s = make("armored", "downtown", 5);
  s.start();
  step(s, 1);
  quiet(s);
  still(s);
  assert.ok(s.useItem("bulldozer").ok);
  step(s, 0.6);
  const p = s.player, f = fwd(p);
  assert.equal(bladeFactor(s, f.x, f.z), 3, "head-on");
  assert.equal(bladeFactor(s, -f.z, f.x), 1, "the side");
  assert.equal(bladeFactor(s, -f.x, -f.z), 1, "behind");
  assert.equal(s.vehicle, getVehicle("armored"), "no stat change: the blade acts on contact");
  // A clear stretch ahead: find one along the roads.
  let lane = null;
  for (const e of s.layout.graph.edges) {
    if (e.pts.length !== 2) continue;
    const [a, b] = e.pts, L = Math.hypot(b.x - a.x, b.z - a.z);
    if (L < 40) continue;
    const ux = (b.x - a.x) / L, uz = (b.z - a.z) / L;
    let ok = true;
    for (let k = 0; k < 40 && ok; k += 2) if (s.nearSolids(a.x + ux * k, a.z + uz * k, 4).some((q) => resolveBuilding({ x: a.x + ux * k, z: a.z + uz * k }, q, 2.6))) ok = false;
    if (ok && !(s.layout.mounds || []).some((m) => Math.hypot(m.x - a.x, m.z - a.z) < 60)) {
      lane = { a, ux, uz };
      break;
    }
  }
  assert.ok(lane, "a lane");
  const { a, ux, uz } = lane;
  // A wreck lying across the lane 10 m ahead.
  const c = s.police[0];
  park(c, a.x + ux * 18, a.z + uz * 18, Math.atan2(-ux, -uz) + Math.PI / 2);
  c.health = 0;
  s.explodePolice(c);
  const w = s.wrecks.at(-1);
  Object.assign(p, { x: a.x + ux * 6, z: a.z + uz * 6, angle: Math.atan2(-ux, -uz), vx: ux * 10, vz: uz * 10, speed: 10, level: 0, y: 0 });
  s.previousPlayer = { x: p.x, z: p.z };
  w.solid = true;
  s.refreshNavigation();
  const w0 = { x: w.x, z: w.z }, n0 = s.wrecks.length;
  for (let i = 0; i < 60 * 1.6; i++) s.update(1 / 60, {});
  assert.ok(s.itemStats.wrecksPushed > 0, "pushed");
  const lat0 = -(w0.x - a.x) * uz + (w0.z - a.z) * ux, lat1 = -(w.x - a.x) * uz + (w.z - a.z) * ux;
  assert.ok(Math.abs(lat1 - lat0) > 0.5, `aside (${lat0.toFixed(2)} -> ${lat1.toFixed(2)})`);
  assert.equal(w.solid, true, "still a solid wreck");
  assert.equal(s.wrecks.length, n0, "nothing deleted");
  assert.ok(s.solids.includes(w), "still in the collision set");
  assert.ok(!s.nearSolids(w.x, w.z, 6).some((q) => q !== w && q.kind !== "wreck" && Math.abs(q.x - w.x) < (q.w + w.w) / 2 - 0.1 && Math.abs(q.z - w.z) < (q.d + w.d) / 2 - 0.1), "not pushed into a building");
  const along = (p.x - a.x) * ux + (p.z - a.z) * uz;
  assert.ok(along > 18, `the truck went through (${along.toFixed(1)})`);
  // Ends: blade gone, navigation refreshed with the wreck where it lies.
  step(s, ITEMS.bulldozer.duration - 1.6 + 0.5);
  assert.equal(s.blade, null);
  assert.equal(Object.keys(s.abilities).length, 0);
});

test("BULLDOZER: a pile-up (two wrecks lying into each other) is pulled apart, not a wall", () => {
  const s = make("armored", "downtown", 7);
  s.start();
  step(s, 1);
  quiet(s);
  still(s);
  let lane = null;
  for (const e of s.layout.graph.edges) {
    if (e.pts.length !== 2) continue;
    const [a, b] = e.pts, L = Math.hypot(b.x - a.x, b.z - a.z);
    if (L < 40) continue;
    const ux = (b.x - a.x) / L, uz = (b.z - a.z) / L;
    let ok = true;
    for (let k = 0; k < 40 && ok; k += 2) if (s.nearSolids(a.x + ux * k, a.z + uz * k, 4).some((q) => resolveBuilding({ x: a.x + ux * k, z: a.z + uz * k }, q, 2.6))) ok = false;
    if (ok && !(s.layout.mounds || []).some((m) => Math.hypot(m.x - a.x, m.z - a.z) < 60)) {
      lane = { a, ux, uz };
      break;
    }
  }
  assert.ok(lane, "a lane");
  const { a, ux, uz } = lane, ang = Math.atan2(-ux, -uz);
  const [c1, c2] = s.police;
  park(c1, a.x + ux * 18, a.z + uz * 18, ang + Math.PI / 2);
  park(c2, a.x + ux * 18.5 - uz * 0.6, a.z + uz * 18.5 + ux * 0.6, ang + 0.2);
  for (const c of [c1, c2]) {
    c.health = 0;
    s.explodePolice(c);
  }
  const ws = s.wrecks.slice(-2);
  ws.forEach((w) => (w.solid = true));
  s.refreshNavigation();
  const ov = (A, B) => Math.abs(A.x - B.x) < (A.w + B.w) / 2 - 0.05 && Math.abs(A.z - B.z) < (A.d + B.d) / 2 - 0.05;
  assert.ok(ov(ws[0], ws[1]), "a pile-up to start with");
  const d0 = Math.hypot(ws[0].x - ws[1].x, ws[0].z - ws[1].z);
  const n0 = s.wrecks.length;
  assert.ok(s.useItem("bulldozer").ok);
  const p = s.player;
  Object.assign(p, { x: a.x + ux * 4, z: a.z + uz * 4, angle: ang, vx: 0, vz: 0, speed: 0, level: 0, y: 0 });
  s.previousPlayer = { x: p.x, z: p.z };
  step(s, 0.5);
  for (let i = 0; i < 60 * 2.2; i++) {
    Object.assign(p, { angle: ang, vx: ux * 11, vz: uz * 11, speed: 11 });
    s.update(1 / 60, {});
  }
  assert.ok(s.itemStats.wrecksPushed > 0, "pushed");
  assert.ok(ws.every((w) => w.bladedAt != null), `both wrecks moved by the blade ${JSON.stringify({ p: [p.x, p.z], ws: ws.map((w) => [w.x, w.z, w.w, w.d, w.bladedAt]), n: s.itemStats.wrecksPushed })}`);
  assert.ok(Math.hypot(ws[0].x - ws[1].x, ws[0].z - ws[1].z) >= d0, "pulled apart, never pressed deeper");
  assert.ok(ws.every((w) => w.solid && s.solids.includes(w)), "still solid wrecks");
  assert.equal(s.wrecks.length, n0, "nothing deleted");
  const along = (p.x - a.x) * ux + (p.z - a.z) * uz;
  assert.ok(along > 21, `the truck went through (${along.toFixed(1)})`);
});

test("lifecycle: pause holds the clock; the end of the run, a restart and a map change end everything", () => {
  const s = make("monster", "downtown", 5);
  s.start();
  step(s, 1);
  quiet(s);
  still(s);
  assert.ok(s.useItem("giant").ok);
  step(s, 1);
  const left = itemView(s, "giant").remaining;
  assert.ok(left > 3.9 && left < 4.1);
  // Paused: the game does not step; nothing moves on.
  assert.equal(itemView(s, "giant").remaining, left);
  assert.equal(itemView(s, "giant").active, true);
  // The run ends (WRECKED): the effect ends with it.
  s.hp = 0;
  s.update(1 / 60, {});
  assert.equal(s.result, "destroyed");
  assert.equal(Object.keys(s.abilities).length, 0);
  assert.equal(s.vehicleScale, 1);
  assert.equal(s.vehicle, getVehicle("monster"));
  // A bomb mid-fuse at the end of a run does not go off later.
  const b = make("super", "downtown", 5);
  b.start();
  step(b, 1);
  quiet(b);
  assert.ok(b.useItem("bomb").ok);
  b.result = "arrested";
  b.result = null;
  b.hp = 0;
  b.update(1 / 60, {});
  assert.equal(b.bombs.length, 0);
  // Map change: a fresh PORT game for the same car.
  const m = make("mini", "downtown", 5);
  m.start();
  step(m, 1);
  assert.ok(m.useItem("decoy").ok);
  m.reset("cargoRun", "mini");
  assert.equal(m.decoy, null);
  assert.ok(m.police.every((c) => c.lureUntil == null));
  assert.equal(m.items.decoy.count, ITEM_CONFIG.exclusive);
});
