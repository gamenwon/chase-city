// Vehicle recovery balance and magnetic pickups (V2.0): per-class repair
// shares and reaches from one table (vehicles.js PICKUP_TUNING), road repair
// toolboxes and CARGO RUN packages collected within that reach at any
// speed and from any side, never across a wall or between levels, and the
// delivery zone taken as soon as the car is over its frame.
import test from "node:test";
import assert from "node:assert/strict";
import { Simulation } from "../src/game/simulation.js";
import { mapGenerator } from "../src/world/maps.js";
import { random } from "../scripts/autoplay.js";
import { PICKUP_TUNING, pickupTuning, PLAYER_LINEUP, VEHICLES } from "../src/game/vehicles.js";
import { MAGNET, reachOf, attract, ItemGrid, connected } from "../src/game/magnet.js";
import { surfaceOf } from "../src/game/wrecks.js";
import { CARGO, inZone } from "../src/game/cargo.js";
import { ACCESS } from "../src/world/port-access.js";
import { ITEMS } from "../src/game/items.js";
import { groundHeight } from "../src/game/jumps.js";
import { hurt } from "../src/game/durability.js";
import { makePolice } from "../src/game/police.js";

const CLASSES = { starter: "BASIC", super: "SPEED", mini: "MINI", monster: "MONSTER", armored: "ARMORED" };
function make(map, vehicle = "starter", seed = 3, mission = "cityChaos") {
  const s = new Simulation(mapGenerator(seed, map), { mission, city: true, cityProfile: "mobile", cityGenerator: mapGenerator, random: random(seed), seed, stageMap: map, vehicle });
  s.start();
  s.police = [];
  s.policeEnabled = false;
  return s;
}
const quiet = (s) => {
  s.arrest = 0;
  s.police = [];
  s.destroyer = null;
  s.destroyerDueAt = Infinity;
  if (s.player.captureProgress) s.player.captureProgress = 0;
};
const park = (s, x, z, angle = 0, v = 0) => {
  Object.assign(s.player, { x, z, angle, vx: -Math.sin(angle) * v, vz: -Math.cos(angle) * v, speed: v, steering: 0 });
  s.player.y = surfaceOf(s, s.player).y;
  s.previousPlayer = { x, z };
};
// A direction from the item along which the ground is open (no solid, no
// step) for `len` m: where to come from.
function openDir(s, it, len) {
  const here = surfaceOf(s, it);
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2, ux = Math.cos(a), uz = Math.sin(a);
    let ok = true;
    for (let d = 1; d <= len && ok; d += 1) {
      const q = { x: it.x + ux * d, z: it.z + uz * d };
      if (s.nearSolids(q.x, q.z, 3).some((b) => b.solid !== false && Math.abs(b.x - q.x) < b.w / 2 + 1.4 && Math.abs(b.z - q.z) < b.d / 2 + 1.4)) ok = false;
      else if (!connected(s, q, here, it)) ok = false;
    }
    if (ok) return { ux, uz };
  }
  return null;
}

test("pickup tuning: one table, the given values for the five classes; never more than the car's own maximum", () => {
  assert.deepEqual(Object.keys(PICKUP_TUNING).sort(), [...PLAYER_LINEUP].sort());
  const want = { starter: [0.3, 2, 3], super: [0.5, 4, 5], mini: [0.5, 4, 5], monster: [0.25, 2, 3], armored: [0.2, 2, 3] };
  for (const [id, [repair, h, c]] of Object.entries(want)) assert.deepEqual({ ...PICKUP_TUNING[id] }, { repair, healthRadius: h, cargoRadius: c }, CLASSES[id]);
  assert.equal(pickupTuning("suv"), PICKUP_TUNING.starter, "other classes: BASIC values");
  // (Durability itself untouched; the inventory REPAIR item keeps its share.)
  assert.deepEqual(PLAYER_LINEUP.map((id) => VEHICLES[id].stats.maxHp), [100, 100, 100, 170, 220]);
  assert.equal(ITEMS.repair.share, 0.3);
});

test("repair toolboxes, five classes: the class share of the car's own maximum, at the class reach (in just inside, out just outside), capped, not used when full, once", () => {
  for (const id of PLAYER_LINEUP) {
    const s = make("downtown", id);
    const R = reachOf(s, "repair");
    assert.ok(Math.abs(R - (s.vehicle.stats.radius + MAGNET.half.repair + PICKUP_TUNING[id].healthRadius)) < 1e-9);
    const r = s.repairs.find((q) => openDir(s, q, R + 2));
    assert.ok(r, `${id}: a toolbox with open ground round it`);
    const { ux, uz } = openDir(s, r, R + 2);
    // Full: parked inside the reach, not used.
    park(s, r.x + ux * (R - 0.4), r.z + uz * (R - 0.4));
    s.update(1 / 60);
    assert.equal(r.taken, false, `${id}: full car leaves it`);
    // Just outside the reach: not taken.
    s.hp = s.maxHp * 0.4;
    park(s, r.x + ux * (R + 0.4), r.z + uz * (R + 0.4));
    s.update(1 / 60);
    assert.equal(r.taken, false, `${id}: outside ${R.toFixed(2)} m`);
    // Just inside: taken, the class share of its own maximum.
    const before = s.hp;
    park(s, r.x + ux * (R - 0.4), r.z + uz * (R - 0.4));
    s.update(1 / 60);
    assert.equal(r.taken, true, `${id}: inside`);
    assert.ok(Math.abs(s.hp - before - s.maxHp * PICKUP_TUNING[id].repair) < 1e-6, `${id}: +${(s.hp - before).toFixed(1)} of ${s.maxHp}`);
    assert.ok(r.pull && Math.abs(r.pull.x - r.x) < 1e-9, "flies to the car from where it stood");
    const hp = s.hp, n = s.damageStats.repairs;
    for (let k = 0; k < 30; k++) s.update(1 / 60);
    assert.equal(s.damageStats.repairs, n, `${id}: once`);
    assert.ok(s.hp <= hp);
    // Capped at the maximum.
    const r2 = s.repairs.find((q) => !q.taken && openDir(s, q, R + 1));
    if (r2) {
      const d = openDir(s, r2, R + 1);
      s.hp = s.maxHp - 3;
      park(s, r2.x + d.ux * (R - 0.4), r2.z + d.uz * (R - 0.4));
      s.update(1 / 60);
      assert.equal(r2.taken, true);
      assert.equal(s.hp, s.maxHp, `${id}: capped`);
    }
  }
});

test("repair toolboxes at top speed, from several sides: picked up driving past, no slowing down (swept, no skipping between steps)", () => {
  for (const id of PLAYER_LINEUP) {
    const s = make("downtown", id);
    const R = reachOf(s, "repair"), top = s.vehicle.stats.topSpeed;
    let tried = 0;
    for (const r of s.repairs) {
      const d = openDir(s, r, 3);
      if (!d) continue;
      // A pass at top speed, the car's line R - 0.3 m to the side, the
      // stretch of one step straddling the toolbox (the worst case: the
      // car is never within the reach at the start or end of the step).
      const step = top / 60, nx = -d.uz, nz = d.ux;
      const lat = Math.min(R - 0.3, 2.5);
      const ax = r.x + nx * lat - d.ux * step * 0.5, az = r.z + nz * lat - d.uz * step * 0.5;
      if (!connected(s, { x: ax, z: az }, surfaceOf(s, { x: ax, z: az }), r)) continue;
      s.hp = s.maxHp * 0.5;
      const ang = Math.atan2(-d.ux, -d.uz);
      Object.assign(s.player, { x: ax + d.ux * step, z: az + d.uz * step, angle: ang, vx: d.ux * top, vz: d.uz * top, speed: top });
      s.previousPlayer = { x: ax, z: az };
      // (The sweep itself, as the step's end runs it:)
      const got = attract(s, s.repairGrid, s.repairs, "repair", s.previousPlayer, (q) => !q.taken);
      assert.equal(got, r, `${id}: swept pass at ${top.toFixed(1)} m/s`);
      tried++;
      if (tried >= 3) break;
    }
    assert.ok(tried >= 2, `${id}: ${tried} approaches`);
  }
});

test("repair toolbox driven past for real at full throttle, all five classes: collected, speed kept", () => {
  for (const id of PLAYER_LINEUP) {
    const s = make("downtown", id);
    s.hp = s.maxHp * 0.5;
    const R = reachOf(s, "repair");
    let done = false;
    for (const r of s.repairs) {
      const d = openDir(s, r, 40);
      if (!d) continue;
      const nx = -d.uz, nz = d.ux, lat = R - 0.6;
      // Come in from 36 m along that open line, offset to the side.
      const sx = r.x + d.ux * 36 + nx * lat, sz = r.z + d.uz * 36 + nz * lat;
      if (!connected(s, { x: sx, z: sz }, surfaceOf(s, { x: sx, z: sz }), { x: r.x + nx * lat, z: r.z + nz * lat })) continue;
      const ang = Math.atan2(d.ux, d.uz); // heading back toward the toolbox
      const v = s.vehicle.stats.topSpeed * 0.9;
      park(s, sx, sz, ang, v);
      let vBefore = 0, vAfter = 0, f = 0;
      for (; f < 120 && !r.taken; f++) {
        quiet(s);
        vBefore = Math.hypot(s.player.vx, s.player.vz);
        s.update(1 / 60, { up: true });
      }
      if (!r.taken) continue;
      vAfter = Math.hypot(s.player.vx, s.player.vz);
      // (The pickup itself costs no speed: the step it happens on.)
      assert.ok(vAfter >= vBefore - 0.5, `${id}: speed through the pickup ${vBefore.toFixed(1)} -> ${vAfter.toFixed(1)}`);
      assert.ok(vBefore > 8, `${id}: at speed (${vBefore.toFixed(1)} m/s)`);
      done = true;
      break;
    }
    assert.ok(done, `${id}: collected at speed`);
  }
});

test("no pickup through a wall: a thin solid wall between car and toolbox (inside the reach) blocks it; removed, the same spot collects", () => {
  const s = make("downtown", "super");
  s.hp = 40;
  const R = reachOf(s, "repair");
  const r = s.repairs.find((q) => openDir(s, q, R + 1));
  const { ux, uz } = openDir(s, r, R + 1);
  const wall = { x: r.x + ux * 1.6, z: r.z + uz * 1.6, w: Math.abs(ux) > 0.7 ? 0.4 : 6, d: Math.abs(ux) > 0.7 ? 6 : 0.4, h: 4, kind: "test-wall" };
  s.solids.push(wall);
  park(s, r.x + ux * (R - 0.5), r.z + uz * (R - 0.5));
  s.update(1 / 60);
  assert.equal(r.taken, false, "through a wall");
  s.solids.splice(s.solids.indexOf(wall), 1);
  park(s, r.x + ux * (R - 0.5), r.z + uz * (R - 0.5));
  s.update(1 / 60);
  assert.equal(r.taken, true, "without it");
});

test("no pickup between levels: an elevated road and the street under it, either way round", () => {
  const s = make("downtown", "mini");
  const op = s.overpasses[0];
  assert.ok(op, "an elevated road");
  // A point up on its deck.
  let top = null;
  for (let k = 2; k < op.pts.length - 2 && !top; k++) {
    const q = { x: op.pts[k].x, z: op.pts[k].z, level: 1 };
    const su = surfaceOf(s, q);
    if (su.level === 1 && su.y > 4) top = { ...q, su };
  }
  if (!top) {
    const m = op.pts[Math.floor(op.pts.length / 2)];
    top = { x: m.x, z: m.z, level: 1, su: surfaceOf(s, { x: m.x, z: m.z, level: 1 }) };
  }
  assert.equal(top.su.level, 1, "on the deck");
  const grid = new ItemGrid();
  // Car up on the deck, toolbox on the street right below it.
  const below = [{ id: 90, x: top.x + 1, z: top.z, y: 1.1, level: 0, taken: false }];
  Object.assign(s.player, { x: top.x, z: top.z, level: 1, op: top.su.op, y: top.su.y });
  assert.equal(attract(s, grid, below, "repair", null, (q) => !q.taken), null, "deck -> street");
  // Car on the street below, toolbox up on the deck.
  const above = [{ id: 91, x: top.x + 1, z: top.z, y: top.su.y + 1, level: 1, taken: false }];
  Object.assign(s.player, { x: top.x, z: top.z, level: 0, op: null, y: 0 });
  assert.equal(attract(s, new ItemGrid(), above, "repair", null, (q) => !q.taken), null, "street -> deck");
  // Same level: picked up.
  Object.assign(s.player, { x: top.x, z: top.z, level: 1, op: top.su.op, y: top.su.y });
  assert.equal(attract(s, new ItemGrid(), above, "repair", null, (q) => !q.taken), above[0], "deck -> deck");
});

test("no pickup between a ship's deck and the quay beside it; on the deck and up a slope it works", () => {
  const s = make("port", "super", 3, "cargoRun");
  const L = s.layout, ship = L.ships[0];
  const zN = ship.z - ship.side * ship.beam; // the quay-side hull line
  const x = (ship.gangways[0] + ship.gangways[1]) / 2;
  // Car on the deck 1.5 m inside the hull, package on the quay 2 m outside it.
  const onDeck = { x, z: zN + ship.side * 1.5 }, onQuay = { x, z: zN - ship.side * 2 };
  assert.ok(Math.abs(groundHeight(L.mounds, onDeck.x, onDeck.z) - ship.deckH) < 0.6, "deck height");
  assert.ok(groundHeight(L.mounds, onQuay.x, onQuay.z) < 0.6, "quay height");
  assert.ok(Math.hypot(onDeck.x - onQuay.x, onDeck.z - onQuay.z) < reachOf(s, "cargo"), "within the reach on the map");
  const item = [{ id: 1, x: onQuay.x, z: onQuay.z, y: 0, level: 0, cargo: true, state: "waiting", taken: false }];
  Object.assign(s.player, { ...onDeck, level: 0, y: ship.deckH });
  assert.equal(attract(s, new ItemGrid(), item, "cargo", null, (q) => !q.taken), null, "deck -> quay");
  Object.assign(s.player, { ...onQuay, level: 0, y: 0 });
  const up = [{ id: 2, x: onDeck.x, z: onDeck.z, y: ship.deckH, level: 0, cargo: true, state: "waiting", taken: false }];
  assert.equal(attract(s, new ItemGrid(), up, "cargo", null, (q) => !q.taken), null, "quay -> deck");
  // On the deck, both: fine.
  Object.assign(s.player, { x: onDeck.x + 3, z: onDeck.z + ship.side * 2, level: 0, y: ship.deckH });
  assert.equal(attract(s, new ItemGrid(), up, "cargo", null, (q) => !q.taken), up[0], "deck -> deck");
  // A gangway: the car partway up, the package further up the same slope.
  const g = L.mounds.find((m) => m.ramp && m.ship);
  const along = (k) => ({ x: g.x + g.ux * k * g.len, z: g.z + g.uz * k * g.len });
  const a = along(-0.2), b = along(0.25);
  const slope = [{ id: 3, x: b.x, z: b.z, y: groundHeight(L.mounds, b.x, b.z), level: 0, cargo: true, state: "waiting", taken: false }];
  Object.assign(s.player, { x: a.x, z: a.z, level: 0, y: groundHeight(L.mounds, a.x, a.z) });
  if (Math.hypot(a.x - b.x, a.z - b.z) < reachOf(s, "cargo")) assert.equal(attract(s, new ItemGrid(), slope, "cargo", null, (q) => !q.taken), slope[0], "up the gangway slope");
});

test("hill streets: a toolbox up the slope is reached from lower on the same slope", () => {
  const s = make("downtown", "starter");
  const hill = (s.layout.mounds || []).find((m) => m.hill && m.len > 10);
  assert.ok(hill, "a hill street");
  const at = (k) => ({ x: hill.x + hill.ux * k * hill.len, z: hill.z + hill.uz * k * hill.len });
  const a = at(-0.35), b = at(-0.35 + 2.4 / hill.len);
  const ya = groundHeight(s.layout.mounds, a.x, a.z), yb = groundHeight(s.layout.mounds, b.x, b.z);
  assert.ok(yb > ya + 0.05, `a slope (${ya.toFixed(2)} -> ${yb.toFixed(2)})`);
  Object.assign(s.player, { x: a.x, z: a.z, level: 0, y: ya });
  const it = [{ id: 1, x: b.x, z: b.z, y: yb + 1.1, level: 0, taken: false }];
  assert.equal(attract(s, new ItemGrid(), it, "repair", null, (q) => !q.taken), it[0]);
});

test("cargo, five classes: magnetic at the class reach, flies onto the car, nothing more while one is on board; the package rules unchanged", () => {
  for (const id of PLAYER_LINEUP) {
    const s = make("port", id, 3, "cargoRun");
    const c = s.cargo, R = reachOf(s, "cargo");
    assert.ok(Math.abs(R - (s.vehicle.stats.radius + MAGNET.half.cargo + PICKUP_TUNING[id].cargoRadius)) < 1e-9);
    assert.equal(s.pickups.filter((q) => q.cargo).length, CARGO.count);
    const items = s.pickups.filter((q) => q.cargo && openDir(s, q, R + 1));
    assert.ok(items.length >= 2, `${id}: open packages`);
    const [a, b] = items;
    const d = openDir(s, a, R + 1);
    park(s, a.x + d.ux * (R + 0.4), a.z + d.uz * (R + 0.4));
    quiet(s);
    s.update(1 / 60);
    assert.equal(a.taken, false, `${id}: outside`);
    park(s, a.x + d.ux * (R - 0.4), a.z + d.uz * (R - 0.4));
    quiet(s);
    s.update(1 / 60);
    assert.equal(a.state, "carried", `${id}: inside`);
    assert.deepEqual(c.carried, [a]);
    assert.ok(a.pull && Math.abs(a.pull.x - a.x) < 1e-9, "fly-in recorded from where it waited");
    // Another one right beside: left where it is while one is on board.
    const d2 = openDir(s, b, R);
    park(s, b.x + d2.ux * 1.5, b.z + d2.uz * 1.5);
    quiet(s);
    s.update(1 / 60);
    assert.equal(b.taken, false, `${id}: one at a time`);
    assert.equal(c.carried.length, 1);
    assert.equal(c.log.filter((e) => e.type === "pickup").length, 1, "one pickup logged");
  }
});

test("cargo stays on board through police hits, crashes and blasts", () => {
  const s = make("port", "mini", 4, "cargoRun");
  const c = s.cargo, item = s.pickups.find((q) => q.cargo);
  Object.assign(item, { taken: true, state: "carried", takenAt: s.elapsed });
  c.carried = [item];
  const p = s.player;
  for (let k = 0; k < 6; k++) {
    hurt(s, "police", 6, "cop" + k);
    // (A police car blown up right beside it.)
    const cop = Object.assign(makePolice(k), { x: p.x + 3, z: p.z, health: 0, lastDamageCause: "blast" });
    s.police.push(cop);
    s.explodePolice(cop);
    quiet(s);
    s.update(1 / 60);
  }
  assert.deepEqual(c.carried, [item]);
  assert.equal(item.state, "carried");
});

test("delivery: taken as soon as the car is over the zone's frame (corner, edge, centre; both ships), once; not from the quay below a deck", () => {
  let lights = 0;
  for (const seed of [3, 5, 7]) {
    const s = make("port", "starter", seed, "cargoRun");
    const c = s.cargo, r = s.vehicle.stats.radius + CARGO.dropMargin;
    for (const [key, d] of Object.entries(c.dests)) {
      const z = c.zones[key];
      const hw = ACCESS.zone.W / 2, hd = ACCESS.zone.D / 2;
      const y = (x, zz) => groundHeight(s.layout.mounds, x, zz);
      // The frame's corner, just inside the car's reach of it: in (well
      // outside the old 6 m radius round the centre).
      const cx = z.x + hw + r - 0.3, cz = z.z + z.sd * (hd + r - 0.3);
      Object.assign(s.player, { x: cx, z: cz, level: 0, y: y(cx, cz) });
      const here = surfaceOf(s, s.player);
      if (Math.abs(here.y - z.y) < 0.5) {
        assert.ok(Math.hypot(cx - z.x, cz - z.z) > CARGO.dropRadius, "beyond the old radius");
        assert.equal(inZone(s, z, here), true, `seed ${seed} ${key}: frame corner`);
      }
      // Well outside: no.
      Object.assign(s.player, { x: z.x + hw + r + 1.5, z: z.z, y: y(z.x + hw + r + 1.5, z.z) });
      assert.equal(inZone(s, z), false, `seed ${seed} ${key}: outside`);
      if (d.kind === "ship") {
        // (The quay sits well off the zone - the hull's beam beyond it - so
        // horizontally nothing below reaches; the height rule is what keeps
        // a car on another surface under the same spot out: inside the
        // frame on plan, at quay level or up on another level: no.)
        Object.assign(s.player, { x: z.x, z: z.z, level: 0, y: 0 });
        assert.equal(inZone(s, z, { y: 0, level: 0, op: null }), false, `seed ${seed} ${key}: from quay level`);
        assert.equal(inZone(s, z, { y: z.y, level: 1, op: 0 }), false, `seed ${seed} ${key}: from another level`);
        // (And the nearest quay point beside the hull is beyond the frame's reach.)
        const ship = s.layout.ships.find((q) => q.id === key);
        const qz = ship.z - ship.side * (ship.beam + 1.5);
        Object.assign(s.player, { x: z.x, z: qz, level: 0, y: 0 });
        assert.equal(inZone(s, z), false, `seed ${seed} ${key}: from the quay beside the hull`);
      } else lights++;
      // A real delivery from the centre: once.
      const item = s.pickups.find((q) => q.cargo && q.ship === key && !q.taken);
      if (!item) continue;
      Object.assign(item, { taken: true, state: "carried", takenAt: s.elapsed });
      c.carried = [item];
      const n0 = c.delivered, l0 = c.log.filter((e) => e.type === "deliver").length;
      Object.assign(s.player, { x: z.x - hw + 0.5, z: z.z, y: z.y, vx: 0, vz: 0, speed: 0 });
      s.previousPlayer = { x: s.player.x, z: s.player.z };
      quiet(s);
      s.update(1 / 60);
      for (let k = 0; k < 20; k++) {
        quiet(s);
        s.update(1 / 60);
      }
      assert.equal(c.delivered, n0 + 1, `seed ${seed} ${key}: delivered once at the frame's end`);
      assert.equal(c.log.filter((e) => e.type === "deliver").length, l0 + 1, "logged once");
    }
  }
  // (9th round: CARGO RUN delivers to the two ships only, no lighthouse.)
  assert.equal(lights, 0, "ship zones only");
});

test("ordinary coins are not magnetic; COIN RUSH's BIG COINS are (9th round), through the shared reach rule (no wall or level between)", async () => {
  // (Until the 9th round no BIG COIN was magnetic; the redesign asked for
  // easier BIG COIN pickups. coinrush.test.js tests the pull itself.)
  const src = await import("node:fs").then((fs) => fs.readFileSync(new URL("../src/game/coinrush.js", import.meta.url), "utf8"));
  assert.ok(/connected\(sim, p, here, c\)/.test(src), "the shared reachability check");
  const coins = await import("node:fs").then((fs) => fs.readFileSync(new URL("../src/game/coins.js", import.meta.url), "utf8"));
  assert.ok(!/magnet/.test(coins));
});
