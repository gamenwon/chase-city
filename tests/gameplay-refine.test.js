// Gameplay refinement: the CHAOS target truck (three valid hits, one bar
// segment each), ARMORED's frontal power and push resistance, SPEED BOMB
// throwing wrecks outward, and the mission banner's own clock (the game
// holds while a card is up).
import test from "node:test";
import assert from "node:assert/strict";
import { Simulation } from "../src/game/simulation.js";
import { mapGenerator } from "../src/world/maps.js";
import { random } from "../scripts/autoplay.js";
import { ITEMS } from "../src/game/items.js";
import { frontalFactor } from "../src/game/abilities.js";
import { resolveBuilding } from "../src/world/layout.js";
import { DEV_CONFIG } from "../src/game/dev-config.js";
import { generateCity } from "../src/world/citygen.js";
import { createLayout } from "../src/world/layout.js";
import { createTarget, resolveTargetContact, TARGET } from "../src/game/target.js";
import { getVehicle } from "../src/game/vehicles.js";
import { BannerQueue, BANNER } from "../src/ui/mission-banner.js";

const RELEASE = DEV_CONFIG.unlimitedItems;
const limited = () => (DEV_CONFIG.unlimitedItems = false);
test.after(() => (DEV_CONFIG.unlimitedItems = RELEASE));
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


test("CHAOS target truck: each valid hit takes one of three segments, smoke-stage from the second, wrecked on the third whatever the car; contact without separating does not count", () => {
  for (const vehicle of ["mini", "armored"]) {
    const s = new Simulation(createLayout(), { cityGenerator: generateCity, seed: 3, mission: "cityChaos", random: random(42), vehicle });
    s.start();
    const t = createTarget(s, { min: 40, max: 80, segments: 3 });
    assert.ok(t);
    s.target = t;
    t.state = "fleeing";
    assert.equal(t.hitPoints, 3);
    const ram = () => {
      Object.assign(s.player, { x: t.x - 2.2, z: t.z, vx: 16, vz: 0, level: 0 });
      Object.assign(t, { vx: 0, vz: 0, lastHitAt: -99, level: 0 });
      return resolveTargetContact(s) > 0;
    };
    const coins0 = s.coins.length;
    assert.equal(ram(), true);
    assert.equal(t.hitPoints, 2, `${vehicle}: one segment`);
    assert.equal(ram(), false, "still in contact: no second hit");
    assert.equal(t.hitPoints, 2);
    assert.ok(s.coins.length > coins0, "the usual coin per hit");
    t.armed = true;
    assert.equal(ram(), true);
    assert.equal(t.hitPoints, 1);
    assert.ok(t.health < TARGET.health / 2, "smoke stage after the second hit");
    assert.equal(t.state, "fleeing");
    t.armed = true;
    assert.equal(ram(), true);
    assert.equal(t.hitPoints, 0);
    assert.equal(t.state, "wrecked", `${vehicle}: wrecked on the third`);
    assert.ok(s.events.some((e) => e.type === "explosion" && e.cause === "target"));
  }
});

test("ARMORED: its nose hits police harder than its flank and than before; police shoving it move it less; BULLDOZER head-on wrecks an ordinary police car outright", () => {
  limited();
  const st = getVehicle("armored").stats;
  assert.ok(st.frontal > 1 && st.pushResist > 0 && !st.climbs && !st.climbsWrecks, "frontal power, no climbing");
  assert.ok(st.topSpeed < getVehicle("starter").stats.topSpeed, "still the slow one");
  const s = make("armored");
  s.player.angle = 0; // facing -z
  assert.equal(frontalFactor(s, 0, -1), st.frontal);
  assert.equal(frontalFactor(s, 1, 0), 1);
  assert.equal(frontalFactor(make("monster"), 0, -1), 1, "MONSTER: no frontal factor");
  // Head-on vs flank, same speed: police damage.
  const hit = (veh, side, item) => {
    const r = make(veh);
    const ln = lane(r), at = { x: ln.a.x + ln.ux * 20, z: ln.a.z + ln.uz * 20 };
    place(r, at, ln, 0);
    if (item) assert.ok(r.useItem(item).ok);
    step(r, 45, () => place(r, at, ln, 0));
    const c = r.police[0];
    const lx = -ln.uz, lz = ln.ux;
    if (side) park(r.police[0], at.x + ln.ux * 0.6 + lx * 2.2, at.z + ln.uz * 0.6 + lz * 2.2, 0);
    else park(c, at.x + ln.ux * 4, at.z + ln.uz * 4, Math.atan2(ln.uz, -ln.ux));
    // (Side: the car slides sideways into it.)
    place(r, at, ln, 0);
    if (side) Object.assign(r.player, { vx: lx * 14, vz: lz * 14, speed: 0 });
    else Object.assign(r.player, { vx: ln.ux * 14, vz: ln.uz * 14, speed: 14 });
    for (let i = 0; i < 40 && c.state === "active" && c.health === 100; i++) r.update(1 / 60, {});
    return { loss: 100 - c.health, c };
  };
  const front = hit("armored", false), flank = hit("armored", true);
  assert.ok(front.loss > 0, `head-on hurts (${front.loss})`);
  assert.ok(front.loss > flank.loss * 1.3, `nose ${front.loss.toFixed(0)} vs flank ${flank.loss.toFixed(0)}`);
  const blade = hit("armored", false, "bulldozer");
  assert.ok(blade.c.health <= 0 || blade.c.state !== "active", "blade: destroyed at once");
  assert.equal(ITEMS.bulldozer.duration, 8, "8 s kept");
  // Pushed by a police car driving into it: ARMORED loses less speed
  // than it would without the resistance.
  const shove = (resist) => {
    const r = make("armored");
    r.vehicle = { ...r.vehicle, stats: Object.freeze({ ...r.vehicle.stats, pushResist: resist }) };
    const ln = lane(r), at = { x: ln.a.x + ln.ux * 20, z: ln.a.z + ln.uz * 20 };
    place(r, at, ln, 0);
    const c = r.police[0];
    park(c, at.x - ln.ux * 3.2, at.z - ln.uz * 3.2, Math.atan2(-ln.ux, -ln.uz), { vx: ln.ux * 14, vz: ln.uz * 14, speed: 14 });
    let v = 0;
    for (let i = 0; i < 10; i++) {
      r.update(1 / 60, {});
      v = Math.max(v, Math.hypot(r.player.vx, r.player.vz));
    }
    return v;
  };
  const shoved0 = shove(0), shoved1 = shove(st.pushResist);
  assert.ok(shoved1 < shoved0, `pushed to ${shoved1.toFixed(2)} m/s (without resistance ${shoved0.toFixed(2)})`);
});

test("SPEED BOMB: wrecks round the blast slide outward and stay in the world, never into a building, off the map or onto another level; police routes refreshed", () => {
  limited();
  const s = make("super");
  const ln = lane(s), at = { x: ln.a.x + ln.ux * 30, z: ln.a.z + ln.uz * 30 };
  place(s, at, ln, 0);
  // Two wrecks behind the car (where the bomb drops).
  const mk = (k, off) => {
    const c = s.police[k];
    park(c, at.x - ln.ux * (6 + off), at.z - ln.uz * (6 + off) + 0, Math.atan2(ln.uz, -ln.ux), { health: 0 });
    s.explodePolice(c);
  };
  mk(0, 0);
  mk(1, 3.5);
  step(s, 90, () => place(s, at, ln, 0));
  const wrecks = s.wrecks.filter((w) => w.solid).slice(-2);
  assert.equal(wrecks.length, 2);
  const n0 = s.wrecks.length;
  place(s, at, ln, 0);
  assert.ok(s.useItem("bomb").ok);
  const b = { ...s.bombs[0] };
  const d0 = wrecks.map((w) => Math.hypot(w.x - b.x, w.z - b.z));
  let refreshed = 0;
  const orig = s.refreshNavigation.bind(s);
  s.refreshNavigation = () => (refreshed++, orig());
  step(s, 90, () => place(s, at, ln, 0));
  const d1 = wrecks.map((w) => Math.hypot(w.x - b.x, w.z - b.z));
  for (let i = 0; i < 2; i++) {
    if (d0[i] > ITEMS.bomb.radius + ITEMS.bomb.pushReach + 3) continue;
    assert.ok(d1[i] > d0[i] + 1, `wreck ${i}: ${d0[i].toFixed(1)} -> ${d1[i].toFixed(1)} m from the blast`);
  }
  assert.ok(s.wrecks.length >= n0, "the wrecks are still there");
  for (const w of wrecks) {
    assert.ok(w.solid, "still solid (CLEAR removes, the bomb only moves)");
    const inside = s.nearSolids(w.x, w.z, 6).some((q) => q !== w && q.kind !== "wreck" && q.kind !== "rubble" && q.solid !== false && Math.abs(q.x - w.x) < (q.w + w.w) / 2 - 0.1 && Math.abs(q.z - w.z) < (q.d + w.d) / 2 - 0.1);
    assert.ok(!inside, "not inside a building");
    assert.ok(Math.max(Math.abs(w.x), Math.abs(w.z)) < (s.escape?.bound ?? 106), "inside the map");
    assert.ok(!w.level, "same level");
  }
  assert.ok(refreshed > 0, "navigation refreshed after they settled");
  assert.ok((s.itemStats.wrecksBlasted || 0) >= 1);
});

test("mission banner: runs on the clock it is given (the game holds while a card is up)", () => {
  const sim = { elapsed: 5, maxHp: 100, chaosRun: { completed: 0, current: { id: "targetCar", def: { title: () => "타깃 차량 처치" }, inst: {}, serial: 1 }, flash: null } };
  const q = new BannerQueue();
  // Game time frozen at 5 s; the banner's own clock moves on.
  let c = q.update(sim, 0);
  assert.equal(c.kind, "start");
  assert.equal(c.mission, "targetCar");
  assert.equal(BANNER.start, 2.5);
  c = q.update(sim, 2.4);
  assert.ok(c, "still up at 2.4 s");
  assert.equal(q.update(sim, 2.6), null, "gone after 2.5 s, with game time still at 5 s");
});
