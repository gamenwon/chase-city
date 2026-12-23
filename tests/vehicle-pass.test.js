// V2.0 vehicle pass: street furniture never holds a car (MINI first), the
// MONSTER rolls up over wrecks and low rubble (and nothing else), every
// other car is still stopped by them.
import test from "node:test";
import assert from "node:assert/strict";
import { Simulation } from "../src/game/simulation.js";
import { createLayout } from "../src/world/layout.js";
import { generateCity, overpassHeight } from "../src/world/citygen.js";
import { mapGenerator } from "../src/world/maps.js";
import { random } from "../scripts/autoplay.js";
import { PROPS, playerBreakAt } from "../src/game/city.js";
import { getVehicle, PLAYER_LINEUP } from "../src/game/vehicles.js";
import { CLIMB, canClimb, climbLimit, updateClimb } from "../src/game/climb.js";
import { overpassLocal } from "../src/game/overpass.js";
import { clearDebris } from "../src/game/clear.js";

const FIVE = ["starter", "super", "mini", "monster", "armored"];
const X = -40, Z = -40;
// An open patch of a generated city (its buildings and furniture taken
// away), so only what a test puts there is in the way.
function open(vehicle) {
  const s = new Simulation(createLayout(), { cityGenerator: generateCity, seed: 3, vehicle, reinforcements: false, barricades: false, city: true });
  s.start();
  s.police = [];
  s.city.traffic = [];
  s.city.pedestrians = [];
  s.city.props = [];
  s.city.grid.clear();
  s.layout.buildings = [];
  s.layout.obstacles = [];
  s.staticSolids = [];
  s.wrecks = [];
  s.refreshNavigation();
  s.solidGridFor = null;
  s.navigation.allowed = () => true;
  return s;
}
let pid = 90000;
function prop(s, kind, x, z) {
  const q = { id: ++pid, kind, x, z, angle: 0, state: "stand", wobble: 0, fall: 0, fallDir: 0, y: 0, vx: 0, vz: 0, vy: 0 };
  s.city.props.push(q);
  const k = s.city.key(x, z);
  if (!s.city.grid.has(k)) s.city.grid.set(k, []);
  s.city.grid.get(k).push(q);
  return q;
}
function wreck(s, x, z, angle, extra = {}) {
  const c = Math.abs(Math.cos(angle)), n = Math.abs(Math.sin(angle));
  const w = { id: ++s.wreckId, x, z, y: 0, level: 0, op: null, angle, w: 2.1 * c + 3.6 * n, d: 3.6 * c + 2.1 * n, kind: "wreck", born: -10, solid: true, ...extra };
  w.sx = w.x;
  w.sz = w.z;
  s.wrecks.push(w);
  s.refreshNavigation();
  s.solidGridFor = null;
  return w;
}
// Drive (no steering: the car always drives forward) from 14 m short of
// (X, Z) heading -z (angle a), and report how it went.
function drive(s, { speed, a = 0, x0 = 0, z0 = 14, seconds = 3, input = {} } = {}) {
  const p = s.player, v = speed ?? s.vehicle.stats.topSpeed;
  Object.assign(p, { x: X + x0, z: Z + z0, angle: a, vx: -Math.sin(a) * v, vz: -Math.cos(a) * v, speed: v, level: 0, y: 0 });
  s.previousPlayer = { x: p.x, z: p.z };
  const r = { minV: v, maxLift: 0, maxPitch: 0, minPitch: 0, air: false, maxRise: 0, passLat: null, passV: null, passT: null };
  let t = 0, y0 = 0;
  for (let i = 0; i < seconds * 60; i++) {
    s.update(1 / 60, input);
    t += 1 / 60;
    const sp = Math.hypot(p.vx, p.vz), y = p.climbY || 0;
    r.minV = Math.min(r.minV, sp);
    r.maxLift = Math.max(r.maxLift, y);
    r.maxRise = Math.max(r.maxRise, Math.abs(y - y0) * 60);
    y0 = y;
    r.maxPitch = Math.max(r.maxPitch, p.climbPitch || 0);
    r.minPitch = Math.min(r.minPitch, p.climbPitch || 0);
    r.air ||= !!p.air || !!p.falling;
    const along = (p.x - X - x0) * -Math.sin(a) + (p.z - Z - z0) * -Math.cos(a);
    const lat = (p.x - X - x0) * Math.cos(a) - (p.z - Z - z0) * Math.sin(a);
    if (r.passT == null && along > z0 + 6) Object.assign(r, { passT: t, passLat: lat, passV: sp });
    if (r.passT != null && t > r.passT + 0.5) break;
  }
  r.turn = Math.abs(((p.angle - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
  return r;
}

// ------------------------------------------------- street furniture (VA-1)

test("street furniture gives way to all five cars: a nudge knocks a sign, lamp or street tree over; police and traffic keep the hard hit", () => {
  for (const veh of FIVE) {
    const env = getVehicle(veh).stats.env;
    for (const kind of ["trash", "hydrant", "sign", "lamp", "tree"]) assert.ok(playerBreakAt({ kind }, env) <= PROPS[kind].give + 1e-9, `${veh} ${kind}`);
    // (A park tree is a large tree that blocks on purpose: breakAt.)
    assert.equal(playerBreakAt({ kind: "bigTree" }, env), PROPS.bigTree.breakAt / env);
  }
  assert.equal(PROPS.lamp.breakAt, 9);
  assert.equal(PROPS.tree.breakAt, 11);
});

test("MINI (and every car) drives through a pavement of lamps, trees, signs, bins and hydrants without being held, keeping most of its speed", () => {
  const ROW = [["lamp", 0, 0], ["trash", 0, -6], ["tree", 0, -12], ["sign", 0, -18], ["hydrant", 0, -24]];
  for (const veh of ["mini", ...FIVE.filter((v) => v !== "mini")]) {
    // Head-on, a glancing touch, a slow nudge, and down the row.
    for (const [name, props, opts, keep] of [
      ["lamp head-on", [["lamp", 0, 0]], {}, 0.8],
      ["tree head-on", [["tree", 0, 0]], {}, 0.75],
      ["lamp glancing", [["lamp", 0.9, 0]], {}, 0.88],
      ["lamp nudged at 5 m/s", [["lamp", 0, 0]], { speed: 5, z0: 2.6 }, 0.95],
      ["tree nudged at 5 m/s", [["tree", 0.3, 0]], { speed: 5, z0: 2.6 }, 0.95],
      ["lamp and tree 2.6 m apart, slowly", [["lamp", -1.3, 0], ["tree", 1.3, 0]], { speed: 6, z0: 3 }, 0.95],
      ["the row", ROW, { seconds: 4 }, 0.6],
    ]) {
      const s = open(veh);
      for (const [k, dx, dz] of props) prop(s, k, X + dx, Z + dz);
      const v0 = opts.speed ?? s.vehicle.stats.topSpeed;
      const r = drive(s, opts);
      assert.ok(r.passT != null, `${veh} ${name}: got through`);
      assert.ok(Math.abs(r.passLat) < 1.5 && r.turn < 0.35, `${veh} ${name}: kept its line (lat ${r.passLat?.toFixed(2)}, turned ${(r.turn * 57.3).toFixed(0)} deg)`);
      assert.ok(r.minV >= v0 * keep - 1e-6, `${veh} ${name}: kept ${((r.minV / v0) * 100).toFixed(0)} % of its speed`);
      // No blocking geometry left behind (a felled tree is debris).
      assert.equal(s.city.solids.length, 0, `${veh} ${name}: no box left`);
      assert.ok(!s.solids.some((b) => b.kind === "fallen-tree"));
    }
  }
});

test("each contact counts once: a car pressed on a post is not hit again and again", () => {
  const s = open("mini");
  prop(s, "tree", X + 0.3, Z);
  drive(s, { speed: 5, z0: 2.6 });
  assert.equal(s.city.stats.propHits, 1);
  assert.equal(s.city.stats.propsBroken, 1);
});

test("a big park tree still stops a slow car (a tree that blocks on purpose); MINI slides off along it instead of turning round", () => {
  for (const veh of FIVE.filter((v) => v !== "monster")) {
    const s = open(veh);
    const q = prop(s, "bigTree", X + 0.3, Z);
    const r = drive(s, { speed: 5, z0: 2.8 });
    assert.equal(q.state, "stand", veh);
    assert.ok(Math.hypot(s.player.x - q.x, s.player.z - q.z) > PROPS.bigTree.r + s.vehicle.stats.radius - 0.05, `${veh}: not inside it`);
    assert.ok(r.turn < Math.PI * 0.6, `${veh}: slid off it (turned ${(r.turn * 57.3).toFixed(0)} deg), did not turn round`);
  }
});

test("MINI keeps its weight, size and toughness; police still shove it more than the classic car", () => {
  const mini = getVehicle("mini").stats, base = getVehicle("starter").stats;
  assert.equal(mini.mass, 0.8);
  assert.equal(mini.radius, 0.69);
  assert.equal(mini.maxHp, 100);
  assert.equal(mini.propRetain, 0);
  assert.equal(mini.knockResist, 0);
  const shove = (veh) => {
    const s = open(veh);
    const p = s.player;
    Object.assign(p, { x: 0, z: 0, vx: 0, vz: 0, speed: 0, angle: 0 });
    const c = { ...s.policeTemplate, id: 1, state: "active", health: 100, mass: 1.9, heavy: "suv", x: 0, z: -2.1, vx: 0, vz: 12, angle: Math.PI, mode: "pursuit" };
    s.police = [Object.assign(s.police[0] || {}, c)];
    s.hitCooldown = 0;
    s.resolvePlayerPolice();
    return Math.hypot(p.vx, p.vz);
  };
  assert.ok(shove("mini") > shove("starter"), "mini is knocked harder");
  assert.ok(base.mass > mini.mass);
});

// ---------------------------------------------------- MONSTER climb (VA-2)

test("MONSTER rolls up over a police wreck lying across the road, from any angle: front wheels first, body pitched, back down; never launched; the wreck stays put and solid", () => {
  for (const ang of [Math.PI / 2, 0, 0.7, -1.1]) {
    const s = open("monster");
    const w = wreck(s, X, Z, ang);
    const at = { x: w.x, z: w.z };
    const r = drive(s);
    assert.ok(r.passT != null && Math.abs(r.passLat) < 0.5, `angle ${ang}: straight over it (lat ${r.passLat})`);
    assert.ok(r.maxLift > 0.5 && r.maxLift <= CLIMB.wreckTop + 1e-6, `angle ${ang}: up on it (${r.maxLift.toFixed(2)} m)`);
    if (Math.abs(Math.sin(ang)) > 0.5) assert.ok(r.maxPitch > 0.15 && r.minPitch < -0.1, `angle ${ang}: nose up then down (${r.maxPitch.toFixed(2)}, ${r.minPitch.toFixed(2)})`);
    assert.equal(r.air, false, "no jump");
    assert.ok(r.maxRise <= CLIMB.rise + 1e-6, "rises at a limited rate");
    assert.ok(r.minV < s.vehicle.stats.topSpeed * CLIMB.speedCap + 0.5, "slowed while on it");
    assert.equal(s.player.climbY, 0, "back on the road");
    assert.deepEqual({ x: w.x, z: w.z }, at, "the wreck is not moved");
    assert.ok(s.wrecks.includes(w) && s.solids.includes(w), "nor removed: still an obstacle");
    assert.equal(s.stats.wreckClimbs, 1);
  }
});

test("MONSTER in the air over a wreck (the hop over a police car it crushes): the climb adds no second lift on top of the jump", () => {
  const s = open("monster");
  wreck(s, X, Z, Math.PI / 2);
  const p = s.player;
  Object.assign(p, { x: X, z: Z + 3, angle: 0, vx: 0, vz: -13, speed: 13, level: 0, y: 0, air: true, vy: 4.2, jumpFrom: { x: X, z: Z + 3, t: s.elapsed } });
  let peakJump = 0, peak = 0;
  for (let i = 0; i < 90; i++) {
    s.update(1 / 60, {});
    peakJump = Math.max(peakJump, p.y || 0);
    peak = Math.max(peak, (p.y || 0) + (p.climbY || 0));
  }
  // (Never above the higher of the two: the jump's own arc, the wreck's top.)
  assert.ok(peakJump > 0.2, `it did jump (${peakJump.toFixed(2)} m)`);
  assert.ok(peak <= Math.max(peakJump, CLIMB.wreckTop) + 0.05, `peak ${peak.toFixed(2)} m over jump ${peakJump.toFixed(2)} m / wreck ${CLIMB.wreckTop} m`);
  assert.equal(p.air, false);
  assert.equal(p.climbY, 0, "back on the road");
});

test("the other three light cars are stopped by the same wreck (it blocks them, and the police routes); ARMORED (5th round) shoves it aside - no climbing, slower than the MONSTER over it", () => {
  for (const veh of FIVE.filter((v) => v !== "monster" && v !== "armored")) {
    const s = open(veh);
    const w = wreck(s, X, Z, Math.PI / 2);
    const r = drive(s);
    assert.ok(r.passT == null || Math.abs(r.passLat) > 2.5, `${veh}: went round it or stopped (lat ${r.passLat})`);
    assert.equal(r.maxLift, 0);
    assert.equal(canClimb(s, s.player, w), false);
  }
  {
    // (ARMORED: through, the wreck pushed off its line - not climbed, and
    // it costs the truck speed: the MONSTER keeps more.)
    const a = open("armored");
    const wa = wreck(a, X, Z, Math.PI / 2), at = { x: wa.x, z: wa.z };
    const ra = drive(a);
    const m = open("monster");
    wreck(m, X, Z, Math.PI / 2);
    const rm = drive(m);
    assert.ok(ra.passT != null && Math.abs(ra.passLat) < 1, `armored: through on its line (lat ${ra.passLat})`);
    assert.equal(ra.maxLift, 0, "armored: no climbing");
    assert.ok(Math.hypot(wa.x - at.x, wa.z - at.z) > 1, "the wreck was shoved aside");
    assert.ok(ra.passT > rm.passT, `slower through than the MONSTER (${ra.passT?.toFixed(2)} s vs ${rm.passT?.toFixed(2)} s)`);
  }
  const s = open("monster");
  const w = wreck(s, X, Z, Math.PI / 2);
  assert.equal(s.navigation.clear({ x: X, z: Z + 6 }, { x: X, z: Z - 6 }, 0.5), false, "routes still go round it");
  // Only the player's truck: a police car is never let through.
  assert.equal(canClimb(s, { x: X, z: Z, level: 0, y: 0 }, w), false);
});

test("MONSTER over a pile of wrecks, and over a wrecked civilian car (climbed, not shoved)", () => {
  const s = open("monster");
  const ws = [wreck(s, X, Z, Math.PI / 2), wreck(s, X + 0.8, Z - 4.5, 0.3), wreck(s, X - 0.6, Z - 9, Math.PI / 2)];
  const r = drive(s, { seconds: 4 });
  assert.ok(r.passT != null && Math.abs(r.passLat) < 0.8);
  assert.ok(ws.every((w) => w.x === w.sx && w.z === w.sz && s.solids.includes(w)));
  assert.equal(r.air, false);
  const c = open("monster");
  const car = { id: 7, x: X, z: Z, vx: 0, vz: 0, angle: Math.PI / 2, state: "wreck", parked: false, level: 0, y: 0, health: 0, lane: { axis: "x", line: 0, dir: 1 } };
  c.city.traffic.push(car);
  const rc = drive(c);
  assert.ok(rc.passT != null && Math.abs(rc.passLat) < 0.5, "straight over it");
  assert.ok(rc.maxLift > 0.5);
  assert.ok(Math.hypot(car.x - X, car.z - Z) < 0.01, "the wrecked car is not shoved");
  // The classic car shoves it as ever.
  const k = open("starter");
  const car2 = { ...car, id: 8 };
  k.city.traffic.push(car2);
  drive(k);
  assert.ok(Math.hypot(car2.x - X, car2.z - Z) > 0.3);
});

test("MONSTER: too high, a building, a pillar, a live police car - all still stop it", () => {
  const tall = open("monster");
  wreck(tall, X, Z, Math.PI / 2, { top: 2.2 });
  const r = drive(tall);
  assert.ok(r.passT == null || Math.abs(r.passLat) > 2.5, "a wreck higher than its wheels and frame take");
  assert.equal(r.maxLift, 0);
  assert.ok(climbLimit(tall.vehicle.stats) < 2.2 && climbLimit(tall.vehicle.stats) >= CLIMB.wreckTop);
  for (const kind of ["building", "bcell", "pillar", "edge-wall", "barricade-post", "fallen-tree"]) {
    const s = open("monster");
    const b = { x: X, z: Z, w: 4, d: 2, kind };
    s.staticSolids = [b];
    s.refreshNavigation();
    s.solidGridFor = null;
    const q = drive(s);
    assert.ok(q.passT == null || Math.abs(q.passLat) > 2, `${kind}: not driven over`);
    assert.equal(q.maxLift, 0, kind);
  }
  // A live police car in the way: the existing rules (a cordon is never
  // climbed) - the wreck climb does not touch them.
  const s = open("monster");
  assert.equal(canClimb(s, s.player, { kind: "police", x: X, z: Z, w: 2, d: 4 }), false);
  // Other cars never climb.
  for (const veh of FIVE.filter((v) => v !== "monster")) assert.equal(climbLimit(getVehicle(veh).stats), 0, veh);
});

test("climbing keeps to its own driving surface: a deck wreck for a truck on the deck, a street wreck for one on the street; never across levels", () => {
  const s = new Simulation(mapGenerator(3, "port"), { mission: "cityChaos", city: true, cityProfile: "mobile", cityGenerator: mapGenerator, random: random(3), seed: 3, stageMap: "port", vehicle: "monster", destroyer: false, helicopter: false });
  s.start();
  s.police = [];
  const op = s.overpasses[0];
  assert.ok(op);
  for (const q of op.pillars) q.health = q.maxHealth = 1e9;
  let pt = null;
  for (let k = 0.4; k <= 0.6 && !pt; k += 0.01) {
    const sx = op.L * k, x = op.a.x + op.u.x * sx, z = op.a.z + op.u.z * sx;
    if (Math.abs(overpassLocal(op, x, z).lat) < 0.5) pt = { x, z, s: sx };
  }
  const deckY = overpassHeight(op, pt.s);
  const ang = Math.atan2(-op.u.x, -op.u.z);
  const deck = { id: ++s.wreckId, x: pt.x, z: pt.z, y: deckY, level: 1, op: op.id, angle: ang + Math.PI / 2, w: 3.6, d: 3.6, kind: "wreck", born: -10, solid: true };
  deck.sx = deck.x;
  deck.sz = deck.z;
  s.wrecks.push(deck);
  s.refreshNavigation();
  const onDeck = { x: pt.x, z: pt.z, level: 1, op: op.id, y: deckY };
  const below = { x: pt.x, z: pt.z, level: 0, op: null, y: 0 };
  s.player = Object.assign(s.player, onDeck);
  assert.equal(canClimb(s, s.player, deck), true, "on the deck: climbs the deck wreck");
  updateClimb(s, s.player, 1 / 60);
  assert.ok(s.player.climbing, "its wheels are on it");
  Object.assign(s.player, below, { climbY: 0, climbing: false });
  assert.equal(canClimb(s, s.player, deck), false, "from the street below: not its surface");
  for (let i = 0; i < 30; i++) updateClimb(s, s.player, 1 / 60);
  assert.equal(s.player.climbY, 0);
  assert.equal(s.player.climbing, false);
  // A ground wreck under the deck: not for a truck up on the deck.
  const ground = { id: ++s.wreckId, x: pt.x, z: pt.z, y: 0, level: 0, op: null, angle: 0, w: 2.1, d: 3.6, kind: "wreck", born: -10, solid: true };
  assert.equal(canClimb(s, Object.assign({}, s.player, onDeck), ground), false);
  // Same level, another height (a ship's deck seen from the quay): no.
  assert.equal(canClimb(s, s.player, { ...ground, y: 3.4 }), false);
  assert.equal(canClimb(s, s.player, { ...ground, y: 0.3 }), true, "a hill's gentle rise is the same surface");
  // CLEAR from the deck still sweeps the deck wreck.
  Object.assign(s.player, onDeck);
  assert.equal(clearDebris(s, deck.x, deck.z, 15).cleared.filter((d) => d.kind === "wreck").length, 1);
});

test("MONSTER on a ship's deck: up over a wreck lying there, back onto the deck", () => {
  const s = new Simulation(mapGenerator(3, "port"), { mission: "cityChaos", city: true, cityProfile: "mobile", cityGenerator: mapGenerator, random: random(3), seed: 3, stageMap: "port", vehicle: "monster", destroyer: false, helicopter: false });
  s.start();
  s.police = [];
  const deckMound = s.layout.mounds.find((m) => m.deck);
  assert.ok(deckMound, "a ship's deck");
  // On the deck, along its axis: a wreck across the way.
  const m = deckMound, ux = m.ux, uz = m.uz, a = Math.atan2(-ux, -uz);
  // (A lane along the deck clear of its masts and deck houses.)
  const clearAt = (l) => {
    for (let k = -12; k <= 10; k += 0.5) {
      const x = m.x + ux * k - uz * l, z = m.z + uz * k + ux * l;
      if (s.nearSolids(x, z, 3).some((b) => Math.abs(b.x - x) < b.w / 2 + 1.6 && Math.abs(b.z - z) < b.d / 2 + 1.6)) return false;
    }
    return true;
  };
  const lat = [0, 2, -2, 4, -4, 6, -6].find(clearAt);
  assert.ok(lat != null, "a clear lane on the deck");
  const start = { x: m.x - ux * 10 - uz * lat, z: m.z - uz * 10 + ux * lat };
  const p = s.player;
  Object.assign(p, { x: start.x, z: start.z, angle: a, level: 0, y: deckMound.h, vx: -Math.sin(a) * 10, vz: -Math.cos(a) * 10, speed: 10, onMound: true, lastMound: deckMound, air: false });
  s.previousPlayer = { x: p.x, z: p.z };
  const at = { x: start.x + ux * 9, z: start.z + uz * 9 };
  const w = { id: ++s.wreckId, ...at, y: deckMound.h, level: 0, op: null, angle: a + Math.PI / 2, w: 3.6, d: 3.6, kind: "wreck", born: -10, solid: true };
  w.sx = w.x;
  w.sz = w.z;
  s.wrecks.push(w);
  s.refreshNavigation();
  let lift = 0, air = false;
  for (let i = 0; i < 90; i++) {
    s.update(1 / 60, {});
    lift = Math.max(lift, p.climbY || 0);
    air ||= !!p.air;
  }
  assert.ok(lift > 0.5, `up on the wreck on the deck (${lift.toFixed(2)})`);
  assert.equal(air, false);
  assert.equal(p.climbY, 0, "back on the deck");
  assert.ok(Math.abs(p.y - m.h) < 0.05, "still on the deck's surface");
  assert.equal(w.x, at.x);
  assert.equal(w.z, at.z);
  assert.ok(s.wrecks.includes(w));
});

test("climbing looks only at what is near: it never walks the map's whole wreck list", () => {
  const s = open("monster");
  for (let i = 0; i < 300; i++) wreck(s, 60 + (i % 20) * 5, 60 + Math.floor(i / 20) * 5, 0);
  wreck(s, X, Z, Math.PI / 2);
  let walked = 0;
  const list = s.wrecks;
  s.wrecks = new Proxy(list, {
    get(t, k) {
      if (k === Symbol.iterator || k === "forEach" || k === "filter" || k === "some" || k === "find") walked++;
      return Reflect.get(t, k);
    },
  });
  Object.assign(s.player, { x: X, z: Z + 1.5, angle: 0, level: 0, y: 0 });
  for (let i = 0; i < 20; i++) updateClimb(s, s.player, 1 / 60);
  assert.equal(walked, 0);
  assert.ok(s.player.climbing);
});

test("roster: the climb is MONSTER's alone; the select card says so", () => {
  for (const id of PLAYER_LINEUP) assert.equal(!!getVehicle(id).stats.climbsWrecks, id === "monster", id);
});

test("SPEED: +10 % top speed and +10 % acceleration, the only cars changed; quicker back from a knock; still stopped by a wreck", () => {
  const sp = getVehicle("super").stats;
  assert.ok(Math.abs(sp.topSpeed - 29.5 * 1.1) < 0.01, `top ${sp.topSpeed}`);
  assert.ok(Math.abs(sp.accel - 3.4 * 1.1) < 0.01, `accel ${sp.accel}`);
  // (Nothing else about it: no climbing, no shoving, keeps no speed in a
  // car crash, mass and wall damage as before.)
  assert.equal(sp.climbsWrecks, false);
  assert.equal(sp.climbs, false);
  assert.equal(sp.breakBlocks, false);
  assert.equal(sp.retain, 0);
  assert.equal(sp.mass, 0.8);
  assert.equal(sp.resist.wall, 1.1);
  // The rest of the lineup keeps its numbers.
  const was = { starter: [24, 2], mini: [22.5, 2.7], monster: [22.5, 2], armored: [22.5, 1.3] };
  for (const [id, [top, acc]] of Object.entries(was)) {
    assert.equal(getVehicle(id).stats.topSpeed, top, id);
    assert.equal(getVehicle(id).stats.accel, acc, id);
  }
  // Knocked down to 40 % of its top speed: back to 90 % sooner than the
  // old tune (0.62 s), still not at once.
  const s = open("super");
  drive(s, { seconds: 0.5 });
  const p = s.player;
  p.speed *= 0.4; p.vx *= 0.4; p.vz *= 0.4;
  let t = 0;
  while (Math.hypot(p.vx, p.vz) < 0.9 * sp.topSpeed && t < 3) { s.update(1 / 60, {}); t += 1 / 60; }
  assert.ok(t < 0.6 && t > 0.3, `recovered in ${t.toFixed(2)} s`);
  // A wreck across the road still stops it dead in its lane.
  const s2 = open("super");
  const w = wreck(s2, X, Z, Math.PI / 2);
  const r = drive(s2, {});
  assert.equal(r.maxLift, 0);
  assert.ok(Math.abs(s2.player.x - X) > 1.5 || s2.player.z > Z, "never through the wreck");
  assert.ok(s2.solids.includes(w));
});

test("MONSTER over a real chunk of a collapsed elevated road: rides over it in its lane; the others are stopped and turned aside; the chunk stays", async () => {
  const { breakPillar } = await import("../src/game/overpass.js");
  const out = {};
  for (const vehicle of ["monster", "starter", "armored"]) {
    const s = new Simulation(mapGenerator(3, "downtown"), { mission: "cityChaos", city: true, cityProfile: "mobile", cityGenerator: mapGenerator, random: random(3), seed: 3, stageMap: "downtown", vehicle });
    s.start();
    s.policeEnabled = false;
    s.police.forEach((q, k) => Object.assign(q, { x: 2000 + k * 9, z: 2000 }));
    const op = s.overpasses[0];
    breakPillar(s, op.pillars[Math.floor(op.pillars.length / 2)]);
    for (let i = 0; i < 180; i++) {
      Object.assign(s.player, { vx: 0, vz: 0, speed: 0 });
      s.update(1 / 60, {});
    }
    const chunks = op.debris.filter((d) => d.solid);
    assert.ok(chunks.length > 0, "the collapse left solid chunks");
    // A chunk with a clear 20 m run-up and run-out (nothing else solid).
    let found = null;
    for (const d of chunks)
      for (let k = 0; k < 16 && !found; k++) {
        const a = (k / 16) * 2 * Math.PI, ux = -Math.sin(a), uz = -Math.cos(a);
        let ok = true;
        for (let t = -14; t <= 6 && ok; t += 0.5) {
          const x = d.x + ux * t, z = d.z + uz * t;
          if (s.nearSolids(x, z, 3).some((b) => b !== d && b.solid !== false && Math.abs(b.x - x) < b.w / 2 + 1.7 && Math.abs(b.z - z) < b.d / 2 + 1.7)) ok = false;
          if (!s.navigation.allowed({ x, z, level: 0 })) ok = false;
        }
        if (ok) found = { d, a, ux, uz };
      }
    assert.ok(found, "a clear approach to a chunk");
    const { d, a, ux, uz } = found, p = s.player, v = s.vehicle.stats.topSpeed;
    Object.assign(p, { x: d.x - ux * 14, z: d.z - uz * 14, angle: a, vx: ux * v, vz: uz * v, speed: v, level: 0, y: 0 });
    s.previousPlayer = { x: p.x, z: p.z };
    let lift = 0, minV = v, air = false;
    for (let i = 0; i < 90; i++) {
      s.update(1 / 60, {});
      lift = Math.max(lift, p.climbY || 0);
      minV = Math.min(minV, Math.hypot(p.vx, p.vz));
      air ||= !!(p.air || p.falling);
    }
    out[vehicle] = { lift, minV, air, lat: -(p.x - d.x) * uz + (p.z - d.z) * ux, along: (p.x - d.x) * ux + (p.z - d.z) * uz };
    assert.ok(s.solids.includes(d), `${vehicle}: the chunk is still there and solid`);
    assert.equal(d.x, found.d.x);
  }
  const m = out.monster;
  assert.ok(m.lift > 0.1 && m.lift < 1, `monster rides up over it (${m.lift.toFixed(2)})`);
  assert.equal(m.air, false);
  assert.ok(Math.abs(m.lat) < 0.5 && m.along > 8, `monster kept its lane past it (lat ${m.lat.toFixed(1)})`);
  assert.ok(m.minV > 9, `monster slowed, not stopped (${m.minV.toFixed(1)})`);
  for (const id of ["starter", "armored"]) {
    assert.equal(out[id].lift, 0, id);
    assert.ok(out[id].minV < 7 && Math.abs(out[id].lat) > 3, `${id}: stopped and turned aside (min ${out[id].minV.toFixed(1)}, lat ${out[id].lat.toFixed(1)})`);
  }
});
