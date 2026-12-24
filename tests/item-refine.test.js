// Exclusive item refinement (game/clear.js, abilities.js, items.js): CLEAR
// shoves the police round the car out of the way, BOMB goes off on the
// pursuers right behind, the DECOY runs alongside then away, GIANT and the
// BULLDOZER blade measurably stronger than the plain truck, and the
// development / QA unlimited-items switch (dev-config.js).
import test from "node:test";
import assert from "node:assert/strict";
import { Simulation } from "../src/game/simulation.js";
import { mapGenerator } from "../src/world/maps.js";
import { random } from "../scripts/autoplay.js";
import { ITEMS, ITEM_CONFIG, itemView } from "../src/game/items.js";
import { bladeFactor } from "../src/game/abilities.js";
import { waveArrival } from "../src/game/clear.js";
import { DESTROYER, placeDestroyer } from "../src/game/destroyer.js";
import { surfaceOf } from "../src/game/wrecks.js";
import { resolveBuilding } from "../src/world/layout.js";
import { PLAYER_LINEUP } from "../src/game/vehicles.js";
import { DEV_CONFIG } from "../src/game/dev-config.js";

const RELEASE = DEV_CONFIG.unlimitedItems;
const limited = () => (DEV_CONFIG.unlimitedItems = false);
const make = (vehicle, map = "downtown", seed = 5, mission = map === "port" ? "cargoRun" : "coinRush") => {
  const s = new Simulation(mapGenerator(seed, map), { mission, city: map === "downtown", cityProfile: "mobile", cityGenerator: mapGenerator, random: random(seed), seed, vehicle });
  s.start();
  for (let i = 0; i < 30; i++) s.update(1 / 60, {});
  s.reinforcementsEnabled = false;
  s.destroyerOption = false;
  for (const q of s.police) Object.assign(q, { x: 3000 + q.id * 10, z: 3000, vx: 0, vz: 0 });
  if (s.city) s.city.traffic = []; // (no civilian car wandering into a measurement)
  return s;
};
const step = (s, n, hold) => {
  for (let i = 0; i < n; i++) {
    s.update(1 / 60, {});
    hold?.();
  }
};
const park = (c, x, z, angle = 0, extra = {}) =>
  Object.assign(c, { state: "active", x, z, y: 0, level: 0, op: null, angle, vx: 0, vz: 0, speed: 0, health: 100, route: [], routeTimer: 9, mode: "pursuit", blockState: null, ...extra });
const inSolid = (s, c, r = 1.2) => s.nearSolids(c.x, c.z, 4).some((b) => (b.yMax == null || (c.y || 0) < b.yMax - 0.35) && b.solid !== false && resolveBuilding({ x: c.x, z: c.z }, b, r));

// A long straight clear lane (as the item captures use).
function lane(s) {
  const L = s.layout, out = [];
  const near = (x, z, r) => s.nearSolids(x, z, r + 4).some((b) => Math.abs(b.x - x) < b.w / 2 + r && Math.abs(b.z - z) < b.d / 2 + r && b.solid !== false);
  for (const e of L.graph?.edges || []) {
    if (e.pts.length !== 2) continue;
    const [a, b] = e.pts, l0 = Math.hypot(b.x - a.x, b.z - a.z);
    if (l0 < 8) continue;
    const ux = (b.x - a.x) / l0, uz = (b.z - a.z) / l0;
    let len = 0;
    for (let k = 0; k < 140; k += 2) {
      const x = a.x + ux * k, z = a.z + uz * k;
      if (near(x, z, 3) || (L.mounds || []).some((m) => Math.hypot(m.x - x, m.z - z) < (m.len || 20) + 8) || !s.navigation.allowed({ x, z })) break;
      len = k;
    }
    if (len >= 70) out.push({ a, ux, uz, len });
  }
  out.sort((A, B) => B.len - A.len);
  return out[0];
}
const place = (s, at, dir, v = 0) => {
  const p = s.player;
  Object.assign(p, { x: at.x, z: at.z, y: 0, level: 0, op: null, angle: Math.atan2(-dir.ux, -dir.uz), vx: dir.ux * v, vz: dir.uz * v, speed: v, steering: 0, air: false });
  s.previousPlayer = { x: at.x, z: at.z };
  p.lastLegal = { x: at.x, z: at.z };
};

// ---------------------------------------------------------------------------
test("unlimited items (development / QA switch): every slot of every car stays, the HUD shows infinity, effects and refusals unchanged; off again: the normal inventory (3 of each, V2.0)", () => {
  DEV_CONFIG.unlimitedItems = true;
  try {
    for (const v of PLAYER_LINEUP) {
      const s = make(v, "downtown", 3);
      for (const id of s.slots) {
        const view = itemView(s, id);
        assert.equal(view.unlimited, true, `${v} ${id}`);
        assert.equal(view.count, id === s.slots[2] ? ITEM_CONFIG.exclusive : ITEM_CONFIG.start[id]);
      }
      // REPAIR needs damage; SHIELD and the exclusive item: use, refused
      // while running (no stacking, no second decoy / giant / blade), used
      // again once over.
      s.hp = s.maxHp * 0.5;
      for (let k = 0; k < 3; k++) {
        s.hp = Math.min(s.hp, s.maxHp * 0.5);
        assert.equal(s.useItem("repair").ok, true, `${v} repair ${k}`);
      }
      const own = s.slots[2];
      const ln = lane(s), at = { x: ln.a.x + ln.ux * 30, z: ln.a.z + ln.uz * 30 };
      for (let round = 0; round < 3; round++) {
        // (Back on an open road each round: GIANT needs room to grow.)
        place(s, at, ln, 0);
        assert.equal(s.useItem("shield").ok, true, `${v} shield round ${round}`);
        assert.deepEqual(s.useItem("shield"), { ok: false, reason: "active" });
        const r = s.useItem(own);
        assert.equal(r.ok, true, `${v} ${own} round ${round}: ${r.reason}`);
        if (own !== "clear") assert.deepEqual(s.useItem(own), { ok: false, reason: "active" }, `${v} ${own}: no stacking`);
        if (own === "decoy") assert.ok(s.decoy, "one decoy");
        if (own === "bomb") assert.equal(s.bombs.length, 1, "one bomb at a time");
        // Run it out (the timed effects last 5 s - the bulldozer 8 s - the bomb 0.4 s).
        step(s, 60 * (Math.max(5, ITEMS[own].duration || 0) + 0.3), () => s.player.recover && (s.player.recover = null));
        assert.equal(Object.keys(s.abilities).length, 0, `${v}: over`);
        assert.equal(s.bombs.length, 0);
        assert.equal(s.vehicleScale || 1, 1, "back to normal size");
      }
      for (const id of s.slots) assert.equal(s.items[id].count, id === s.slots[2] ? ITEM_CONFIG.exclusive : ITEM_CONFIG.start[id], `${v} ${id}: never used up`);
      assert.ok(s.items[own].used >= 3);
    }
    // The switch off: the normal inventory again (V2.0: three a game).
    limited();
    const t = make("super", "downtown", 3);
    assert.equal(itemView(t, "bomb").unlimited, false);
    for (let k = 0; k < ITEM_CONFIG.exclusive; k++) {
      assert.equal(t.useItem("bomb").ok, true, `bomb ${k + 1}`);
      step(t, 40);
    }
    assert.deepEqual(t.useItem("bomb"), { ok: false, reason: "empty" });
    assert.equal(t.items.bomb.count, 0);
  } finally {
    DEV_CONFIG.unlimitedItems = RELEASE;
  }
});

test("dev switch: off in the release build (V2.0: unlimited items only as a dev / QA option), one flag, read at each new game", () => {
  assert.equal(RELEASE, false);
  DEV_CONFIG.unlimitedItems = false;
  const s = make("starter");
  assert.equal(s.itemsUnlimited, false);
  DEV_CONFIG.unlimitedItems = true;
  const t = make("starter");
  assert.equal(t.itemsUnlimited, true);
  DEV_CONFIG.unlimitedItems = RELEASE;
});

// ---------------------------------------------------------------------------
test("CLEAR escape: police boxing the car in are shoved straight out with the ring (no damage), held back a moment; the boss less; never into a building", () => {
  limited();
  for (const [map, seed] of [["downtown", 5], ["port", 4]]) {
    const s = make("starter", map, seed);
    const ln = lane(s), at = { x: ln.a.x + ln.ux * 30, z: ln.a.z + ln.uz * 30 };
    place(s, at, ln);
    const ring = s.police.slice(0, 4);
    ring.forEach((c, k) => {
      const a = (k / ring.length) * Math.PI * 2 + 0.4;
      park(c, at.x + Math.cos(a) * 4.5, at.z + Math.sin(a) * 4.5, a);
    });
    s.destroyerOption = true;
    placeDestroyer(s, at.x - ln.uz * 6, at.z + ln.ux * 6, 0);
    const boss = s.destroyer, b0 = { x: boss.x, z: boss.z }, bossHp = boss.health;
    Object.assign(boss, { state: "recover", stateAt: s.elapsed });
    const hold = () => Object.assign(s.player, { x: at.x, z: at.z, vx: 0, vz: 0, speed: 0 });
    const r = s.useItem("clear");
    assert.equal(r.ok, true);
    const bossEnd = boss.shove?.recoverUntil;
    assert.ok(bossEnd > s.elapsed, "boss pushed too");
    assert.equal(r.shoved.filter((q) => q.kind === "police").length, ring.length, `${map}: every car round it`);
    // Starts when the ring gets there.
    for (const q of r.shoved) assert.ok(Math.abs(q.at - s.elapsed - waveArrival(Math.hypot(q.x - at.x, q.z - at.z), ITEMS.clear.radius, ITEMS.clear.wave)) < 1e-6);
    step(s, 48, hold); // 0.8 s
    const gaps = ring.map((c) => Math.hypot(c.x - at.x, c.z - at.z));
    assert.ok(Math.min(...gaps) > 7.5, `${map}: room to get away (${gaps.map((g) => g.toFixed(1))})`);
    for (const c of ring) {
      assert.equal(c.state, "active", "not destroyed");
      assert.equal(c.health, 100, "not damaged");
      assert.ok(!inSolid(s, c), "not inside anything");
    }
    // Still out of the way a second later (the recovery), then chasing.
    // The boss's push and recovery end inside this second: CLEAR did it no
    // harm (later, once everyone chases again, ordinary contact may).
    let bossDone = null;
    step(s, 36, () => { hold(); if (bossDone == null && s.elapsed >= bossEnd) bossDone = boss.health; });
    assert.equal(bossDone, bossHp, "boss not damaged by the push");
    assert.ok(Math.min(...ring.map((c) => Math.hypot(c.x - at.x, c.z - at.z))) > 6.5, `${map}: not straight back`);
    step(s, 60, hold);
    assert.ok(ring.every((c) => !c.shove), "recovered");
    // The boss: a shorter push, no damage.
    const bd = Math.hypot(boss.x - b0.x, boss.z - b0.z);
    const bq = r.shoved.find((q) => q.kind === "boss");
    assert.ok(bq && bq.dist > 0 && bq.dist <= ITEMS.clear.maxShove * ITEMS.clear.bossShare + 1e-6, `boss shove ${bq?.dist}`);
    assert.ok(bd < 6, `boss moved ${bd.toFixed(1)}`);
    assert.equal(s.player.x, at.x);
  }
});

test("CLEAR escape: only the car's own surface (a deck above / the street below untouched), the push stopped short of walls and the map edge", () => {
  limited();
  let s = null, deck = null;
  for (let seed = 1; seed < 30 && !deck; seed++) {
    s = make("starter", "downtown", seed);
    const op = s.overpasses?.[0];
    if (!op) continue;
    for (const n of s.navigation.nodes) if (n.level === 1 && n.op === op.id && surfaceOf(s, { x: n.x, z: n.z, level: 1 }).level === 1) { deck = n; break; }
  }
  assert.ok(deck, "a city with an elevated road");
  const su = surfaceOf(s, { x: deck.x, z: deck.z, level: 1 });
  // The player on the street right under the deck; one police car up on
  // the deck above it, one beside the player on the street.
  const [up, low] = s.police;
  park(up, deck.x + 2, deck.z, 0, { level: 1, op: su.op, y: su.y });
  Object.assign(s.player, { x: deck.x, z: deck.z, y: 0, level: 0, op: null, vx: 0, vz: 0, speed: 0 });
  park(low, deck.x - 3, deck.z + 1);
  const r = s.useItem("clear");
  assert.ok(!r.shoved.some((q) => q.id === up.id), "deck above: not shoved");
  step(s, 30, () => Object.assign(s.player, { vx: 0, vz: 0, speed: 0 }));
  assert.equal(up.level, 1, "still on its deck");
  // On the deck: a police car beside the player stays on the deck (between
  // its parapets).
  Object.assign(s.player, { x: deck.x, z: deck.z, level: 1, op: su.op, y: su.y, vx: 0, vz: 0 });
  park(up, deck.x + 2.5, deck.z + 0.5, 0, { level: 1, op: su.op, y: su.y });
  s.items.clear.count = 1;
  const r2 = s.useItem("clear");
  assert.ok(r2.shoved.some((q) => q.id === up.id), "same deck: shoved");
  step(s, 60, () => Object.assign(s.player, { x: deck.x, z: deck.z, vx: 0, vz: 0, speed: 0 }));
  assert.equal(surfaceOf(s, up).level, 1, "still on the deck");
  // Against a building: the push is shortened, never through it.
  const t = make("starter", "downtown", 5);
  // (A building with open road east of it: the police spot 3 m off its
  // face and the player's 7.5 m off both free.)
  const free = (x, z) => !inSolid(t, { x, z, y: 0 }, 1.6) && t.navigation.allowed({ x, z });
  const b = t.layout.buildings.find((q) => !q.destructible && q.w > 8 && q.d > 8 && free(q.x + q.w / 2 + 3, q.z) && free(q.x + q.w / 2 + 7.5, q.z) && free(q.x + q.w / 2 + 5, q.z));
  assert.ok(b, "a building beside a road");
  const px = b.x + b.w / 2 + 7.5, pz = b.z;
  Object.assign(t.player, { x: px, z: pz, y: 0, level: 0, op: null, vx: 0, vz: 0, speed: 0 });
  const c = t.police[0];
  park(c, b.x + b.w / 2 + 3, pz);
  const r3 = t.useItem("clear");
  const q = r3.shoved.find((o) => o.id === c.id);
  assert.ok(q, "shoved");
  step(t, 60, () => Object.assign(t.player, { x: px, z: pz, vx: 0, vz: 0, speed: 0 }));
  assert.ok(c.x > b.x + b.w / 2 + 0.5, `outside the building (${(c.x - b.x - b.w / 2).toFixed(2)})`);
  assert.ok(!inSolid(t, c), "not inside");
  // A ship's deck (PORT): the quay 4 m below is another surface.
  const u = make("starter", "port", 3);
  const ship = u.layout.ships[0];
  const zN = ship.z - ship.side * ship.beam, x = (ship.gangways[0] + ship.gangways[1]) / 2;
  Object.assign(u.player, { x, z: zN + ship.side * 1.5, level: 0, op: null, y: ship.deckH, vx: 0, vz: 0, speed: 0 });
  const quay = u.police[0];
  park(quay, x, zN - ship.side * 2.5);
  const r4 = u.useItem("clear");
  assert.ok(!r4.shoved.some((o) => o.id === quay.id), "quay below the deck: not shoved");
});

// ---------------------------------------------------------------------------
test("BOMB: short fuse, dropped toward the pursuer on the car's tail; goes off on it at any speed; no damage to a car that keeps driving", () => {
  limited();
  assert.ok(ITEMS.bomb.delay >= 0.3 && ITEMS.bomb.delay <= 0.5, "0.3-0.5 s");
  assert.equal(ITEMS.bomb.radius, 8, "radius unchanged");
  for (const v of [0, 12, 26]) for (const gap of [5, 10, 14]) {
    const s = make("super", "downtown", 5);
    const ln = lane(s), at = { x: ln.a.x + ln.ux * 30, z: ln.a.z + ln.uz * 30 };
    place(s, at, ln, v);
    const c = s.police[0], cv = v + 3;
    park(c, at.x - ln.ux * gap, at.z - ln.uz * gap, Math.atan2(-ln.ux, -ln.uz), { vx: ln.ux * cv, vz: ln.uz * cv, speed: cv, routeTimer: 0 });
    const hp0 = s.hp;
    const r = s.useItem("bomb");
    assert.ok(r.ok);
    assert.equal(r.fuse, ITEMS.bomb.delay);
    assert.equal(r.aimed, c.id, "toward the pursuer");
    const b = s.bombs[0], back = Math.hypot(b.x - at.x, b.z - at.z);
    assert.ok(back >= ITEMS.bomb.back - 0.3 && back <= ITEMS.bomb.backMax + 0.3, `placed ${back.toFixed(1)} m back`);
    let t = 0;
    for (; t < 1 && s.bombs.length; t += 1 / 60) {
      Object.assign(s.player, { vx: ln.ux * v, vz: ln.uz * v, speed: v, angle: Math.atan2(-ln.ux, -ln.uz) });
      s.update(1 / 60, {});
    }
    assert.ok(t <= ITEMS.bomb.delay + 0.02, `went off by its fuse (${t.toFixed(2)} s)`);
    step(s, 40, () => Object.assign(s.player, { vx: ln.ux * v, vz: ln.uz * v, speed: v }));
    assert.notEqual(c.state, "active", `v ${v} gap ${gap}: the pursuer destroyed`);
    assert.equal(s.hp, hp0, `v ${v} gap ${gap}: own car unhurt`);
  }
});

test("BOMB: armed after a moment, then set off by a car reaching it; backing into it still hurts; one bomb at a time even with unlimited items", () => {
  limited();
  const s = make("super", "downtown", 5);
  const ln = lane(s), at = { x: ln.a.x + ln.ux * 30, z: ln.a.z + ln.uz * 30 };
  place(s, at, ln, 0);
  s.useItem("bomb");
  const b = s.bombs[0];
  const c = s.police[0];
  // A car parked 9 m off: nothing until its fuse (0.4 s).
  park(c, b.x + 9, b.z);
  step(s, 15, () => place(s, at, ln, 0));
  assert.equal(s.bombs.length, 1);
  // It rolls up to it: gone off at once.
  Object.assign(c, { x: b.x + ITEMS.bomb.trigger - 0.5 });
  step(s, 1, () => place(s, at, ln, 0));
  assert.equal(s.bombs.length, 0);
  assert.equal(s.events.find((e) => e.bomb).tripped, true);
  // Backing into a bomb: hurt (it is avoidable).
  const t = make("super", "downtown", 5);
  place(t, at, ln, 0);
  t.useItem("bomb");
  const tb = t.bombs[0], hp0 = t.hp;
  step(t, 30, () => Object.assign(t.player, { x: tb.x + (at.x - tb.x) * 0.3, z: tb.z + (at.z - tb.z) * 0.3, vx: 0, vz: 0, speed: 0 }));
  assert.ok(t.hp < hp0, "backed into it: hurt");
  // Unlimited: still one at a time.
  DEV_CONFIG.unlimitedItems = true;
  try {
    const u = make("super", "downtown", 5);
    place(u, at, ln, 0);
    assert.ok(u.useItem("bomb").ok);
    assert.deepEqual(u.useItem("bomb"), { ok: false, reason: "active" });
    step(u, 30, () => place(u, at, ln, 0));
    assert.ok(u.useItem("bomb").ok, "again after it went off");
  } finally {
    DEV_CONFIG.unlimitedItems = RELEASE;
  }
});

// ---------------------------------------------------------------------------
test("DECOY: splits off beside the car, runs alongside about 0.5 s where the road allows, then its own way; the police it pulls marked; never inside anything", () => {
  limited();
  for (const [map, seed] of [["downtown", 3], ["downtown", 9], ["port", 4]]) {
    const s = make("mini", map, seed);
    const ln = lane(s), at = { x: ln.a.x + ln.ux * 20, z: ln.a.z + ln.uz * 20 };
    place(s, at, ln, 14);
    const c = s.police[0];
    park(c, at.x - ln.ux * 15, at.z - ln.uz * 15, Math.atan2(-ln.ux, -ln.uz));
    const r = s.useItem("decoy");
    assert.ok(r.ok);
    const d = s.decoy;
    assert.ok(d.side !== 0, `${map} ${seed}: beside the car`);
    assert.ok(Math.abs(Math.hypot(d.x - at.x, d.z - at.z) - ITEMS.decoy.side) < 0.3, "3 m off");
    assert.equal(c.luredAt, s.elapsed, "the police car it pulls: when");
    // Alongside: the same heading, beside the player, for 0.5 s.
    let along = 0;
    for (let i = 0; i < 60 * 3 && s.decoy; i++) {
      const p = s.player;
      Object.assign(p, { vx: ln.ux * 14, vz: ln.uz * 14, speed: 14, angle: Math.atan2(-ln.ux, -ln.uz), steering: 0 });
      s.update(1 / 60, {});
      if (s.elapsed < d.parallelUntil) {
        along += 1 / 60;
        const fx = -Math.sin(p.angle), fz = -Math.cos(p.angle);
        const lat = (d.x - p.x) * -fz + (d.z - p.z) * fx, lon = (d.x - p.x) * fx + (d.z - p.z) * fz;
        assert.ok(Math.abs(Math.abs(lat) - ITEMS.decoy.side) < 0.6 && Math.abs(lon) < 2, `alongside (${lat.toFixed(2)}, ${lon.toFixed(2)})`);
      }
      assert.ok(!inSolid(s, d, d.radius - 0.15), "never inside anything (beyond the collision margin)");
    }
    assert.ok(along >= 0.4 && along <= ITEMS.decoy.parallel + 0.02, `${map} ${seed}: alongside ${along.toFixed(2)} s`);
    // Then away: well apart from the player by the end.
    assert.ok(Math.hypot(d.x - s.player.x, d.z - s.player.z) > 15, "its own way");
  }
  // Boxed in beside (a wall right there): no running alongside into it.
  const t = make("mini", "downtown", 5);
  const b = t.layout.buildings.find((q) => q.w > 8 && q.d > 8 && t.navigation.allowed({ x: q.x + q.w / 2 + 2.2, z: q.z }));
  Object.assign(t.player, { x: b.x + b.w / 2 + 2.2, z: b.z, y: 0, level: 0, op: null, angle: 0, vx: 0, vz: -10, speed: 10 });
  t.useItem("decoy");
  const d = t.decoy;
  for (let i = 0; i < 40; i++) {
    t.update(1 / 60, {});
    assert.ok(d.x > b.x + b.w / 2 - 0.05, "not into the building");
  }
});

// ---------------------------------------------------------------------------
// The same collisions, plain truck vs the item.
function ram(veh, item, setupTarget, V = 18, secs = 1.4) {
  const s = make(veh, "downtown", 5);
  const ln = lane(s), at = { x: ln.a.x + ln.ux * 20, z: ln.a.z + ln.uz * 20 };
  place(s, at, ln, 0);
  if (item) assert.ok(s.useItem(item).ok);
  step(s, 45, () => place(s, at, ln, 0));
  const target = setupTarget(s, at, ln);
  place(s, at, ln, V);
  let before = V, minAfter = Infinity, hitAt = null, minAll = V;
  const hp0 = s.hp;
  for (let i = 0; i < secs * 60; i++) {
    const sp0 = Math.hypot(s.player.vx, s.player.vz);
    s.update(1 / 60, {});
    const sp = Math.hypot(s.player.vx, s.player.vz);
    if (hitAt == null && sp < sp0 - 1.2) (hitAt = i), (before = sp0);
    if (hitAt != null && i - hitAt < 20) minAfter = Math.min(minAfter, sp);
    minAll = Math.min(minAll, sp);
  }
  return { s, target, keep: hitAt == null ? 1 : minAfter / before, hpLoss: hp0 - s.hp, minAll };
}
const policeAhead = (s, at, ln) => {
  const c = s.police[0];
  park(c, at.x + ln.ux * 12, at.z + ln.uz * 12, Math.atan2(ln.uz, -ln.ux));
  return c;
};
const wreckAhead = (s, at, ln) => {
  const c = s.police[0];
  park(c, at.x + ln.ux * 12, at.z + ln.uz * 12, Math.atan2(ln.uz, -ln.ux), { health: 0 });
  s.explodePolice(c);
  step(s, 70, () => place(s, at, ln, 0));
  const w = s.wrecks[s.wrecks.length - 1];
  return { w, x: w.x, z: w.z };
};

test("GIANT vs plain MONSTER: crushes police with no speed lost, throws the cars round it back, over wrecks without slowing, breaks walls the plain truck cannot", () => {
  limited();
  const g0 = ram("monster", null, policeAhead), g1 = ram("monster", "giant", policeAhead);
  assert.notEqual(g1.target.state, "active");
  assert.ok(g1.keep > g0.keep && g1.keep > 0.95, `speed kept ${g0.keep.toFixed(2)} -> ${g1.keep.toFixed(2)}`);
  assert.ok(g1.hpLoss < g0.hpLoss, `own damage ${g0.hpLoss.toFixed(1)} -> ${g1.hpLoss.toFixed(1)}`);
  // The stomp: two police cars beside the one it crushes are thrown back.
  const st = ram("monster", "giant", (s, at, ln) => {
    const c = policeAhead(s, at, ln);
    park(s.police[1], c.x - ln.uz * 3.2, c.z + ln.ux * 3.2);
    return c;
  });
  assert.ok(st.s.itemStats.stomped >= 1, "neighbours thrown back");
  assert.ok(Math.hypot(st.s.police[1].x - st.target.x, st.s.police[1].z - st.target.z) > 4.5, "thrown clear of it");
  assert.notEqual(st.s.police[1].lastDamageCause, "crushed", "a shove, not a crush");
  assert.ok(st.s.events.some((e) => e.type === "item" && e.item === "giant" && e.phase === "hit"), "an effect on screen");
  // Wrecks: climbed with almost no speed lost.
  const w0 = ram("monster", null, wreckAhead), w1 = ram("monster", "giant", wreckAhead);
  assert.ok(w1.keep > w0.keep && w1.keep > 0.9, `wreck: ${w0.keep.toFixed(2)} -> ${w1.keep.toFixed(2)}`);
  assert.ok(w1.s.stats.wreckClimbs > 0);
  // Size and power really applied.
  const s = make("monster");
  s.useItem("giant");
  step(s, 45, () => Object.assign(s.player, { vx: 0, vz: 0, speed: 0 }));
  assert.ok(Math.abs(s.vehicleScale - ITEMS.giant.scale) < 1e-6);
  assert.ok(Math.abs(s.vehicle.stats.impact / s.vehicle.base.stats.impact - ITEMS.giant.power) < 1e-6);
  assert.ok(Math.abs(s.vehicle.stats.env / s.vehicle.base.stats.env - ITEMS.giant.power) < 1e-6);
});

test("BULLDOZER vs plain ARMORED: head-on police destroyed and the truck keeps its speed; wrecks shoved aside; no blade force on side or rear hits", () => {
  limited();
  const a0 = ram("armored", null, policeAhead), a1 = ram("armored", "bulldozer", policeAhead);
  assert.equal(a0.target.state, "active", "plain: survives");
  assert.ok(a0.target.health < 100);
  assert.notEqual(a1.target.state, "active", "blade: destroyed");
  assert.ok(a1.keep > a0.keep + 0.1 && a1.keep > 0.85, `speed kept ${a0.keep.toFixed(2)} -> ${a1.keep.toFixed(2)}`);
  assert.ok(a1.hpLoss <= a0.hpLoss + 1e-9, "its own blast does not hurt the truck more");
  assert.ok(a1.s.events.some((e) => e.type === "item" && e.item === "bulldozer" && e.phase === "hit"), "sparks where it strikes");
  const w0 = ram("armored", null, wreckAhead), w1 = ram("armored", "bulldozer", wreckAhead);
  const moved = (r) => Math.hypot(r.target.w.x - r.target.x, r.target.w.z - r.target.z);
  // (5th round: the plain ARMORED shoves a wreck aside too - abilities.js
  // ARMOR_PLOW - losing speed on it; the blade pushes it further and keeps
  // the truck's speed.)
  assert.ok(moved(w1) > 3 && moved(w1) > moved(w0), `wreck shoved ${moved(w0).toFixed(1)} -> ${moved(w1).toFixed(1)}`);
  assert.ok(w1.keep > 0.85 && w1.minAll > w0.minAll + 2, `wreck: lowest speed ${w0.minAll.toFixed(1)} -> ${w1.minAll.toFixed(1)} m/s`);
  assert.ok(!inSolid(w1.s, w1.target.w, 0.3) || w1.target.w.solid, "the wreck lies at a valid spot");
  // Side and rear: the blade does nothing.
  const s = make("armored");
  s.useItem("bulldozer");
  step(s, 40, () => Object.assign(s.player, { vx: 0, vz: 0, speed: 0 }));
  const f = { x: -Math.sin(s.player.angle), z: -Math.cos(s.player.angle) };
  assert.equal(bladeFactor(s, f.x, f.z), ITEMS.bulldozer.power, "head-on");
  assert.equal(bladeFactor(s, -f.z, f.x), 1, "side");
  assert.equal(bladeFactor(s, f.z, -f.x), 1, "other side");
  assert.equal(bladeFactor(s, -f.x, -f.z), 1, "rear");
});

test("walls: GIANT and the blade break a low-rise wall at a speed where the plain trucks only bounce off", () => {
  limited();
  // A destructible building with a clear run-up (6 m) to one of its walls.
  const s0 = make("monster", "downtown", 7);
  const cells = s0.buildingCells.cells;
  let pick = null;
  for (const b of new Set(cells.map((c) => c.building))) {
    const cs = cells.filter((c) => c.building === b);
    const x0 = Math.min(...cs.map((c) => c.x - c.w / 2)), x1 = Math.max(...cs.map((c) => c.x + c.w / 2));
    const z0 = Math.min(...cs.map((c) => c.z - c.d / 2)), z1 = Math.max(...cs.map((c) => c.z + c.d / 2));
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    for (const [ux, uz, half] of [[1, 0, (x1 - x0) / 2], [-1, 0, (x1 - x0) / 2], [0, 1, (z1 - z0) / 2], [0, -1, (z1 - z0) / 2]]) {
      const st = { x: cx + ux * (half + 6), z: cz + uz * (half + 6) };
      let ok = s0.navigation.allowed(st);
      for (let k = 0; k <= 5.4 && ok; k += 0.6) {
        const x = st.x - ux * k, z = st.z - uz * k;
        ok = !s0.nearSolids(x, z, 4).some((q) => q.solid !== false && q.building !== b && Math.abs(q.x - x) < q.w / 2 + 2.4 && Math.abs(q.z - z) < q.d / 2 + 2.4);
      }
      if (ok) {
        pick = { at: st, ln: { ux: -ux, uz: -uz }, b };
        break;
      }
    }
    if (pick) break;
  }
  assert.ok(pick, "a wall with a run-up");
  const broken = (veh, item, V) => {
    const s = make(veh, "downtown", 7);
    place(s, pick.at, pick.ln, 0);
    if (item) s.useItem(item);
    step(s, 45, () => place(s, pick.at, pick.ln, 0));
    place(s, pick.at, pick.ln, V);
    for (let i = 0; i < 120; i++) {
      s.update(1 / 60, {});
      if (s.player.lastImpact > 0.5 || Math.hypot(s.player.vx, s.player.vz) < V - 1.2) break;
      Object.assign(s.player, { vx: pick.ln.ux * V, vz: pick.ln.uz * V, speed: V });
    }
    step(s, 30);
    return s.buildingCells.cells.filter((c) => c.building === pick.b && !c.alive).length;
  };
  assert.equal(broken("monster", null, 7), 0, "plain MONSTER at 7 m/s: bounces off");
  assert.ok(broken("monster", "giant", 7) > 0, "GIANT at 7 m/s: through");
  assert.equal(broken("armored", null, 7.5), 0, "plain ARMORED at 7.5 m/s: bounces off");
  assert.ok(broken("armored", "bulldozer", 7.5) > 0, "BULLDOZER at 7.5 m/s: through");
});

// 6th round: the ARMORED breaks through - head-on its nose keeps more of
// its speed through a police car (frontRetain 0.8: 0.80 kept; measured 0.72 with the
// 5th round's retain alone). The police car still survives one plain ram;
// the BULLDOZER keeps clearly more and wrecks it (above).
test("6th round: plain ARMORED head-on keeps more speed through a police car than before; the car survives the plain ram", () => {
  limited();
  const a = ram("armored", null, policeAhead);
  assert.equal(a.target.state, "active", "plain ARMORED: a police car survives one ram");
  assert.ok(a.keep >= 0.78, `kept ${a.keep.toFixed(2)}`);
});
