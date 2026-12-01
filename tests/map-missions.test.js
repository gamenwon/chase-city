// Map missions (main stage): COIN RUSH on DOWNTOWN (every gold coin
// before the clock runs out) and CARGO RUN on PORT CITY (every crate from
// ship 1 to ship 2 before the clock runs out), both with the police and
// the DESTROYER boss.
import test from "node:test";
import assert from "node:assert/strict";
import { Simulation } from "../src/game/simulation.js";
import { mapGenerator } from "../src/world/maps.js";
import { MISSIONS, COIN_RUSH, CARGO } from "../src/game/missions.js";
import { destroyerEnabled } from "../src/game/destroyer.js";
import { angleDelta } from "../src/game/config.js";
import { random } from "../scripts/autoplay.js";
import { PORT } from "../src/world/port.js";

const make = (mission, seed = 3, extra = {}) => {
  const s = new Simulation(mapGenerator(seed, MISSIONS[mission].mapId), { mission, city: true, cityProfile: "mobile", cityGenerator: mapGenerator, random: random(seed), seed, ...extra });
  s.start();
  return s;
};
const aim = (p, t) => {
  const d = angleDelta(Math.atan2(-(t.x - p.x), -(t.z - p.z)), p.angle);
  return { left: d > 0.03, right: d < -0.03 };
};

test("COIN RUSH (downtown): 32 gold coins in 8 groups spread over the city, the run's only coins; police and boss on; all collected = success, the clock = failure", () => {
  const s = make("coinRush");
  assert.equal(s.mapId, "downtown");
  assert.ok(s.policeEnabled !== false && s.police.length > 0, "police");
  assert.ok(destroyerEnabled(s), "the boss truck");
  assert.equal(MISSIONS.coinRush.timeLimit, 150);
  const rush = s.coins.filter((c) => c.rush);
  assert.equal(rush.length, COIN_RUSH.groups * COIN_RUSH.perGroup);
  assert.equal(s.coins.length, rush.length, "no other coins this run");
  // Spread: groups far apart, all inside the city.
  const groups = [];
  for (let k = 0; k < rush.length; k += COIN_RUSH.perGroup) groups.push(rush[k]);
  for (let i = 0; i < groups.length; i++) for (let j = i + 1; j < groups.length; j++) assert.ok(Math.hypot(groups[i].x - groups[j].x, groups[i].z - groups[j].z) > 20, "groups apart");
  // Reachable in time: a greedy route over the road graph, at 20 m/s.
  let at = s.player, total = 0;
  const left = [...groups];
  while (left.length) {
    left.sort((a, b) => Math.hypot(a.x - at.x, a.z - at.z) - Math.hypot(b.x - at.x, b.z - at.z));
    const g = left.shift();
    const path = s.navigation.findPath({ x: at.x, z: at.z }, { x: g.x, z: g.z }, 1.4);
    assert.ok(path.length > 0, "a road to every group");
    let d = Math.hypot(path[0].x - at.x, path[0].z - at.z);
    for (let k = 1; k < path.length; k++) d += Math.hypot(path[k].x - path[k - 1].x, path[k].z - path[k - 1].z);
    total += d;
    at = g;
  }
  assert.ok(total / 20 < MISSIONS.coinRush.timeLimit * 0.75, `route ${total.toFixed(0)} m`);
  // Success when all are taken; the guide points at the nearest left.
  const g = MISSIONS.coinRush.guide(s);
  assert.ok(g && rush.some((c) => c.x === g.x && c.z === g.z));
  for (const c of rush) c.taken = true;
  s.update(1 / 60, {});
  assert.equal(s.result, "success");
  // Out of time: failure.
  // (Out of time: the car parked, the police kept away for the test.)
  const t = make("coinRush", 4);
  for (let f = 0; f < 60 * 151 && !t.result; f++) {
    t.police = [];
    t.destroyer = null;
    t.arrest = 0;
    t.update(1 / 60, {});
  }
  assert.equal(t.result, "timeout");
});

test("CARGO RUN (port): six crates on ship 1's deck (north of the town), a drop zone on ship 2's (south); one crate at a time; the harbour takes the carried crate back to ship 1; all across = success", () => {
  const s = make("cargoRun");
  assert.equal(s.mapId, "port");
  assert.ok(destroyerEnabled(s) && s.police.length > 0);
  const [A, B] = s.layout.ships;
  assert.ok(A.z < s.layout.ground.z0 && B.z > s.layout.ground.z1, "ship 1 above the town, ship 2 below");
  assert.equal(CARGO.capacity, 1);
  const crates = s.pickups.filter((q) => q.cargo);
  assert.equal(crates.length, CARGO.count);
  for (const c of crates) {
    assert.ok(Math.abs(c.z - A.z) < A.beam && c.x > A.xW && c.x < A.xE, "on ship 1");
    assert.equal(c.y, A.deckH);
  }
  const drop = s.cargo.drop;
  assert.ok(drop.x > B.xW && drop.x < B.xE && Math.abs(drop.z - B.z) < B.beam, "the zone on ship 2");
  s.police = [];
  const p = s.player;
  const put = (x, z) => Object.assign(p, { x, z, y: A.deckH, vx: 0, vz: 0, speed: 0, level: 0 });
  // Two crates in reach: only one goes in.
  put(crates[0].x, crates[0].z);
  s.update(1 / 60, {});
  put(crates[1].x, crates[1].z);
  s.update(1 / 60, {});
  assert.equal(s.cargo.carried.length, 1);
  assert.equal(crates[1].taken, false, "full: the second stays");
  assert.equal(MISSIONS.cargoRun.guide(s).name, "하역 구역");
  // Into the water: it goes back to ship 1. (Moved off the crates first.)
  put((crates[0].x + crates[1].x) / 2, crates[0].z);
  s.events.push({ id: ++s.eventId, type: "splash", who: "player", x: 0, z: 60, time: s.elapsed });
  s.update(1 / 60, {});
  assert.equal(s.cargo.carried.length, 0);
  assert.ok(!crates[0].taken);
  // Six trips of one.
  for (let trip = 0; trip < CARGO.count; trip++) {
    const c = crates.find((q) => !q.taken);
    put(c.x, c.z);
    s.update(1 / 60, {});
    assert.equal(s.cargo.carried.length, 1);
    assert.equal(MISSIONS.cargoRun.guide(s).name, "하역 구역");
    put(drop.x, drop.z);
    s.update(1 / 60, {});
    assert.equal(s.cargo.carried.length, 0);
    assert.equal(s.cargo.delivered, trip + 1);
  }
  assert.equal(s.result, "success");
  assert.equal(s.pickups.filter((q) => q.delivered && !q.locked && !q.cargo).length, CARGO.count, "the crates stand on ship 2");
});

test("CARGO RUN: driven for real (no police), one crate from ship 1 across the town to ship 2 and back to ship 1; six such trips fit the clock", () => {
  // (No street traffic: the route timing, not a crash at the quay road.)
  const s = make("cargoRun", 2, { vehicle: "starter", city: false, barricades: false, reinforcements: false });
  s.police = [];
  s.destroyerOption = false;
  const [A, B] = s.layout.ships;
  const [a0, a1] = [...A.gangways].sort((x, y) => x - y), [b0] = [...B.gangways].sort((x, y) => x - y);
  const qN = -PORT.quayRoad, qS = PORT.quayRoad, zA = A.z + 7, zB = B.z - 7;
  // North up x = 26 to the north quay road, west to ship 1's east
  // gangway, up, west along its south lane to the nearest crate, round the
  // deck loop and back down; south down x = -14 across the town, east
  // along the south quay road, up ship 2's west gangway to the zone; then
  // back the same way to ship 1's gangway top.
  const toA = [{ x: -14, z: qN }, { x: a1, z: -PORT.quay + 6 }, { x: a1, z: zA }];
  const loop = [{ x: a1 - 9, z: zA }, { x: a0, z: zA }, { x: a0, z: zA - 14 }, { x: a1, z: zA - 14 }, { x: a1, z: zA }, { x: a1, z: -PORT.quay + 6 }, { x: a1, z: qN }];
  const across = [{ x: -14, z: qS }, { x: b0, z: qS }, { x: b0, z: PORT.quay - 6 }, { x: b0, z: zB }, { x: s.cargo.drop.x, z: zB }];
  const back = [{ x: b0, z: zB }, { x: b0, z: PORT.quay - 6 }, { x: b0, z: qS }, { x: -14, z: qS }, { x: -14, z: qN }, ...toA.slice(1)];
  const pts = [{ x: s.player.x, z: s.player.z }, { x: s.player.x, z: qN }, ...toA, ...loop, ...across, ...back];
  let i = 1, f = 0, delivered = -1, cycle = -1;
  for (; f < 60 * 140; f++) {
    const p = s.player;
    while (i < pts.length - 1 && Math.hypot(pts[i].x - p.x, pts[i].z - p.z) < 6) i++;
    s.arrest = 0;
    // (The route alone: no police, no boss truck.)
    s.police = [];
    s.destroyer = null;
    s.destroyerDueAt = Infinity;
    s.update(1 / 60, aim(p, pts[i]));
    if (s.cargo.carried.length && cycle < 0 && s.cargo.delivered === 0) cycle = f; // (first crate on board)
    if (s.cargo.delivered >= 1 && delivered < 0) delivered = f;
    if (delivered > 0 && i === pts.length - 1 && Math.hypot(pts[i].x - p.x, pts[i].z - p.z) < 5) break;
  }
  assert.ok(delivered > 0, `delivered ${s.cargo.delivered}, carried ${s.cargo.carried.length}, at ${s.player.x.toFixed(0)},${s.player.z.toFixed(0)} y ${(s.player.y || 0).toFixed(1)}`);
  assert.ok(f < 60 * 140 - 1, `back at ship 1 (at ${s.player.x.toFixed(0)},${s.player.z.toFixed(0)})`);
  // One full trip: crate on board, across, delivered, back on ship 1.
  const trip = (f - cycle) / 60;
  console.log(`# cargo trip ${trip.toFixed(1)} s, first delivery at ${(delivered / 60).toFixed(1)} s`);
  assert.ok(6 * trip < CARGO.time * 0.8, `six trips ${(6 * trip).toFixed(0)} s of ${CARGO.time}`);
});
