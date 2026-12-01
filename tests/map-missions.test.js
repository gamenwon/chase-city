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

test("CARGO RUN (port): six crates on ship 1's deck, a drop zone on ship 2's; carry two at a time; the harbour takes what the car carries back to ship 1; all across = success", () => {
  const s = make("cargoRun");
  assert.equal(s.mapId, "port");
  assert.ok(destroyerEnabled(s) && s.police.length > 0);
  const [A, B] = s.layout.ships;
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
  // Three crates in reach: only two go in.
  put(crates[0].x, crates[0].z);
  s.update(1 / 60, {});
  put(crates[1].x, crates[1].z);
  s.update(1 / 60, {});
  put(crates[2].x, crates[2].z);
  s.update(1 / 60, {});
  assert.equal(s.cargo.carried.length, 2);
  assert.equal(crates[2].taken, false, "full: the third stays");
  // Into the water: both go back to ship 1. (Moved off the crates first.)
  put((crates[0].x + crates[1].x) / 2, crates[0].z);
  s.events.push({ id: ++s.eventId, type: "splash", who: "player", x: 0, z: 30, time: s.elapsed });
  s.update(1 / 60, {});
  assert.equal(s.cargo.carried.length, 0);
  assert.ok(!crates[0].taken && !crates[1].taken);
  // Three trips of two.
  for (let trip = 0; trip < 3; trip++) {
    for (const c of crates.filter((q) => !q.taken).slice(0, 2)) {
      put(c.x, c.z);
      s.update(1 / 60, {});
    }
    assert.equal(s.cargo.carried.length, 2);
    assert.equal(MISSIONS.cargoRun.guide(s).name, "하역 구역");
    put(drop.x, drop.z);
    s.update(1 / 60, {});
    assert.equal(s.cargo.carried.length, 0);
    assert.equal(s.cargo.delivered, (trip + 1) * 2);
  }
  assert.equal(s.result, "success");
  assert.equal(s.pickups.filter((q) => q.delivered && !q.locked && !q.cargo).length, CARGO.count, "the crates stand on ship 2");
});

test("CARGO RUN: driven for real (no police), one round trip of two crates takes well under a third of the clock", () => {
  // (No street traffic: the route timing, not a crash at the quay road.)
  const s = make("cargoRun", 2, { vehicle: "starter", city: false });
  s.police = [];
  s.destroyerOption = false;
  const [A, B] = s.layout.ships, H = A.deckH;
  const [a0, a1] = [...A.gangways].sort((x, y) => x - y), [b0] = [...B.gangways].sort((x, y) => x - y);
  const q = -18, zA = A.z - 7, zB = B.z - 7;
  // Up ship 1's east gangway, west along its north lane past two crates,
  // round and back down, east along the quay road, up ship 2's west
  // gangway, to the zone.
  const pts = [
    { x: s.player.x, z: s.player.z }, { x: s.player.x, z: q }, { x: a1, z: q }, { x: a1, z: -6 }, { x: a1, z: zA },
    { x: a0 + 9, z: zA }, { x: a0, z: zA }, { x: a0, z: zA + 14 }, { x: a1, z: zA + 14 }, { x: a1, z: zA }, { x: a1, z: -6 }, { x: a1, z: q },
    { x: b0, z: q }, { x: b0, z: -6 }, { x: b0, z: zB }, { x: s.cargo.drop.x, z: zB },
  ];
  let i = 1, f = 0;
  for (; f < 60 * 70 && s.cargo.delivered < 2; f++) {
    const p = s.player;
    while (i < pts.length - 1 && Math.hypot(pts[i].x - p.x, pts[i].z - p.z) < 6) i++;
    s.arrest = 0;
    s.update(1 / 60, aim(p, pts[i]));
  }
  assert.ok(s.cargo.delivered >= 2, `delivered ${s.cargo.delivered}, carried ${s.cargo.carried.length}, at ${s.player.x.toFixed(0)},${s.player.z.toFixed(0)} y ${(s.player.y || 0).toFixed(1)}`);
  assert.ok(f / 60 < CARGO.time / 3, `${(f / 60).toFixed(1)} s`);
  void H;
});
