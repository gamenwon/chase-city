// Destruction balance (6th round: by hits, src/game/destruction.js):
// buildings and the lighthouse take a number of fresh hits that grows with
// their size; a hit counts a little more at speed, for a heavier, more
// destructive car (about one hit fewer) and with the destruction items
// (BULLDOZER, GIANT: one hit); a lighter car needs about one more, never
// several times as many. Slow touches, pressing against a wall and
// scraping along it do nothing.
import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { Simulation } from "../src/game/simulation.js";
import { mapGenerator } from "../src/world/maps.js";
import { generatePort } from "../src/world/port.js";
import { random } from "../scripts/autoplay.js";
import { getVehicle, structurePower } from "../src/game/vehicles.js";
import { BuildingCollapse, COLLAPSE, buildingHp, buildingHits, hitDamage } from "../src/preview/locations/collapse-buildings.js";
import { DESTRUCTION, carFactor, speedFactor } from "../src/game/destruction.js";
import { Lighthouse, LIGHTHOUSE } from "../src/preview/locations/lighthouse.js";

const powerOf = (id) => structurePower(getVehicle(id).stats.mass, getVehicle(id).stats.env);

test("destruction balance: hits grow with size, a hit with speed and the car's power; slow hits do nothing", () => {
  const small = buildingHits({ w: 7, d: 6, h: 6 }), mid = buildingHits({ w: 8, d: 9, h: 10 }), tall = buildingHits({ w: 8, d: 9, h: 18 }), wide = buildingHits({ w: 16, d: 18, h: 8 });
  assert.deepEqual([small, mid, tall], [2, 3, 4]);
  assert.ok(wide > mid, "a big warehouse is tougher than a mid-rise shop");
  assert.equal(buildingHits({ w: 40, d: 40, h: 40 }), 4, "capped");
  assert.equal(buildingHits({ w: 6, d: 6, h: 5, monument: "orbTower" }), DESTRUCTION.landmark, "a landmark: fixed, not by size");
  assert.ok(buildingHp({ w: 40, d: 40, h: 40 }) <= COLLAPSE.hp * COLLAPSE.cap + 1e-9, "size measure capped");
  assert.equal(hitDamage(COLLAPSE.min - 0.01, 3, 3), 0);
  assert.equal(hitDamage(5, 3, 3), 0);
  assert.ok(hitDamage(24, 1, 1) > hitDamage(16, 1, 1) && hitDamage(16, 1, 1) > hitDamage(12, 1, 1));
  assert.ok(speedFactor(24) <= DESTRUCTION.speedHigh + 1e-9 && speedFactor(40) <= DESTRUCTION.speedHigh + 1e-9, "speed counts a little, capped");
  assert.ok(hitDamage(16, 2.5, 2.2) > hitDamage(16, 1, 1));
  // The coupe is the reference; the order of the cars stays (MONSTER >
  // ARMORED > coupe > SPEED > MINI), the spread is narrow.
  assert.equal(powerOf("starter"), 1);
  assert.ok(powerOf("monster") > powerOf("armored") && powerOf("armored") > powerOf("starter") && powerOf("starter") > powerOf("super") && powerOf("super") > powerOf("mini"));
  const f = (id) => carFactor(getVehicle(id).stats.mass, getVehicle(id).stats.env);
  assert.ok(f("monster") / f("mini") < 2, `spread ${f("monster") / f("mini")}`);
  assert.ok(f("monster") > f("armored") && f("armored") > f("starter") && f("starter") > f("super") && f("super") > f("mini"));
});

// The game's simulation, with the building-collapse system wired as the
// locations runtime wires it (its renderer side stubbed).
function world(vehicle, seed = 1) {
  const s = new Simulation(mapGenerator(seed, "downtown"), { mission: "cityChaos", city: true, cityProfile: "mobile", cityGenerator: mapGenerator, random: random(seed), seed, stageMap: "downtown", vehicle, destroyer: false, helicopter: false });
  s.start();
  s.noDamage = true;
  const geo = new THREE.BoxGeometry(1, 1, 1).toNonIndexed();
  geo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 3).fill(0.5), 3));
  const entries = s.layout.buildings.map((b, i) => ({ batchId: i, visualBounds: { max: { y: b.h } }, geometry: geo }));
  const rt = { sim: s, fx: [], throwChunk() {}, renderer: { world: { entries, batch: { setVisibleAt() {} }, buildingMaterial: new THREE.MeshBasicMaterial() } } };
  const bc = new BuildingCollapse(new THREE.Scene(), s.layout, rt);
  const tick = () => {
    // (Read each step: GIANT grows the car's stats while it lasts.)
    const st = s.vehicle.stats;
    s.update(1 / 60, {});
    for (const c of s.police) (c.state = "wreck"), (c.x = c.z = 9999);
    s.police.length = 0;
    bc.touch(s, s.player, st.radius, st.mass, st.env);
    bc.step(s, s.elapsed);
  };
  return { s, bc, tick };
}
const NORMALS = [[0, 1], [0, -1], [1, 0], [-1, 0]];
// A building of a kind with a street face clear of anything solid in front.
function target(s, test) {
  const r = s.vehicle.stats.radius;
  for (const [i, b] of s.layout.buildings.entries()) {
    if (b.destructible || b.special || b.baseY || !test(b) || Math.hypot(b.x - s.player.x, b.z - s.player.z) < 25) continue;
    for (const [k, n] of NORMALS.entries()) {
      if (b.street && !b.street[k]) continue;
      const half = n[0] ? b.w / 2 : b.d / 2;
      let clear = true;
      for (let d = 0.6; d <= 8 && clear; d += 0.5)
        for (const lat of [-1.2, 0, 1.2]) {
          const x = b.x + n[0] * (half + d) + (n[0] ? 0 : lat), z = b.z + n[1] * (half + d) + (n[1] ? 0 : lat);
          if (s.nearSolids(x, z, 4).some((q) => q !== b && q.solid !== false && Math.abs(q.x - x) < q.w / 2 + r && Math.abs(q.z - z) < q.d / 2 + r)) clear = false;
        }
      if (clear) return { i, b, n };
    }
  }
  return null;
}
// Put the car `gap` m off the face, heading straight in at v.
function place(s, { b, n }, v, gap, along = 0) {
  const r = s.vehicle.stats.radius, half = n[0] ? b.w / 2 : b.d / 2;
  Object.assign(s.player, {
    x: b.x + n[0] * (half + r + gap) + (n[0] ? 0 : along),
    z: b.z + n[1] * (half + r + gap) + (n[1] ? 0 : along),
    y: 0, level: 0, angle: Math.atan2(n[0], n[1]), speed: v, vx: -n[0] * v, vz: -n[1] * v, steering: 0, wallStuck: null, postEscape: null,
  });
}
// Ram the face at v (held until contact), back off, again: hits to bring
// it down (or cap).
function ramsToCollapse(vehicle, test, v, cap = 14) {
  const { s, bc, tick } = world(vehicle);
  const t = target(s, test);
  assert.ok(t, "a target building");
  let hits = 0;
  while (hits < cap && !bc.state.get(t.i)?.collapsing) {
    place(s, t, v, 2);
    let touched = false;
    for (let f = 0; f < 40; f++) {
      const p = s.player, half = t.n[0] ? t.b.w / 2 : t.b.d / 2;
      const off = Math.abs(t.n[0] ? p.x - t.b.x : p.z - t.b.z) - half - s.vehicle.stats.radius;
      if (off > 0.05 && !touched) Object.assign(p, { speed: v, vx: -t.n[0] * v, vz: -t.n[1] * v });
      else touched = true;
      tick();
    }
    hits++;
    for (let f = 0; f < 45; f++) place(s, t, 0, 6), tick();
  }
  return { hits: bc.state.get(t.i)?.collapsing ? hits : Infinity, b: t.b, st: bc.state.get(t.i) };
}
const small = (b) => b.h <= 7.5 && b.w * b.d <= 60;
const tall = (b) => b.h >= 15;

test("destruction balance: a small building falls in 2 hits at speed, a tall one in 4; a heavy truck needs fewer, the MINI at most two more", () => {
  const top = (id) => getVehicle(id).stats.topSpeed;
  const coupe = ramsToCollapse("starter", small, 24);
  assert.equal(coupe.hits, 2, `coupe on a small building: ${coupe.hits}`);
  const coupeTall = ramsToCollapse("starter", tall, 24);
  assert.ok(coupeTall.hits >= coupe.hits + 1 && coupeTall.hits <= 4, `coupe on a tall building: ${coupeTall.hits}`);
  const monster = ramsToCollapse("monster", small, top("monster"));
  assert.ok(monster.hits >= 1 && monster.hits <= coupe.hits, `monster on a small building: ${monster.hits}`);
  const monsterTall = ramsToCollapse("monster", tall, top("monster"));
  assert.ok(monsterTall.hits < coupeTall.hits && monsterTall.hits >= 2, `monster on a tall building: ${monsterTall.hits}`);
  // Every car brings a tall building down in a handful of hits.
  for (const id of ["super", "mini", "armored"]) {
    const r = ramsToCollapse(id, tall, top(id));
    assert.ok(r.hits <= coupeTall.hits + 2 && r.hits >= monsterTall.hits, `${id} on a tall building: ${r.hits}`);
  }
  // Slower hits take more.
  const slow = ramsToCollapse("starter", small, 12);
  assert.ok(slow.hits > coupe.hits, `coupe at 12 m/s: ${slow.hits}`);
});

test("destruction balance: BULLDOZER head-on and GIANT bring an ordinary building down in one hit", () => {
  for (const [vehicle, item] of [["armored", "bulldozer"], ["monster", "giant"]]) {
    const { s, bc, tick } = world(vehicle);
    s.itemsUnlimited = true;
    s.policeEnabled = false;
    const t = target(s, (b) => buildingHits(b) === 3);
    assert.ok(t, "a mid building");
    assert.equal(s.useItem(item).ok, true, item);
    for (let f = 0; f < 40; f++) tick();
    const v = getVehicle(vehicle).stats.topSpeed;
    place(s, t, v, 2);
    let touched = false;
    for (let f = 0; f < 60 && !bc.state.get(t.i)?.collapsing; f++) {
      const p = s.player, half = t.n[0] ? t.b.w / 2 : t.b.d / 2;
      const off = Math.abs(t.n[0] ? p.x - t.b.x : p.z - t.b.z) - half - s.vehicle.stats.radius;
      if (off > 0.05 && !touched) Object.assign(p, { speed: v, vx: -t.n[0] * v, vz: -t.n[1] * v, angle: Math.atan2(t.n[0], t.n[1]) });
      else touched = true;
      tick();
    }
    assert.ok(bc.state.get(t.i)?.collapsing, `${vehicle} ${item}: one hit (${bc.state.get(t.i)?.hp} left)`);
  }
});

test("destruction balance: slow touches do nothing, even for the heaviest truck", () => {
  for (const vehicle of ["starter", "monster", "armored"]) {
    const r = ramsToCollapse(vehicle, small, 7, 8);
    assert.equal(r.hits, Infinity, vehicle);
    assert.ok(!r.st || r.st.hp === buildingHits(r.b), `${vehicle}: no damage at 7 m/s`);
  }
});

test("destruction balance: pressing against a wall or scraping along it does no more than the first hit", () => {
  for (const vehicle of ["starter", "monster"]) {
    // Pressed against the wall (auto-forward drive into it) for 3 s.
    {
      const { s, bc, tick } = world(vehicle);
      const t = target(s, tall);
      place(s, t, 10, 0.3);
      for (let f = 0; f < 180; f++) {
        s.player.angle = Math.atan2(t.n[0], t.n[1]);
        s.player.postEscape = null;
        tick();
      }
      const st = bc.state.get(t.i);
      const lost = st ? buildingHits(t.b) - st.hp : 0;
      assert.ok((st?.hits || 0) <= 1, `${vehicle} pressing: ${st?.hits} hits`);
      assert.ok(lost <= hitDamage(10, s.vehicle.stats.mass, s.vehicle.stats.env) + 1e-6, `${vehicle} pressing: ${lost} hits`);
    }
    // Scraping along the facade at speed (15 degrees into it).
    {
      const { s, bc, tick } = world(vehicle);
      const t = target(s, tall);
      const v = s.vehicle.stats.topSpeed, half = t.n[0] ? t.b.d / 2 : t.b.w / 2, along = [t.n[1], -t.n[0]];
      place(s, t, v, 0.2);
      const a = (15 * Math.PI) / 180, dir = [along[0] * Math.cos(a) - t.n[0] * Math.sin(a), along[1] * Math.cos(a) - t.n[1] * Math.sin(a)];
      Object.assign(s.player, { x: s.player.x - along[0] * (half + 2), z: s.player.z - along[1] * (half + 2), angle: Math.atan2(-dir[0], -dir[1]), vx: dir[0] * v, vz: dir[1] * v });
      for (let f = 0; f < 90; f++) tick();
      const st = bc.state.get(t.i);
      assert.ok(!st || st.hp === buildingHits(t.b), `${vehicle} scraping: ${st && buildingHits(t.b) - st.hp} hits`);
    }
  }
});

const fakeRuntime = () => ({ fx: [], throwChunk() {} });
const fakeSim = (vehicle = "starter") => ({ elapsed: 0, eventId: 0, events: [], player: null, vehicle: getVehicle(vehicle), run: {}, stats: {} });

test("destruction balance: the lighthouse falls to fresh rams (one more for the MINI), never to a car scraping round its base", () => {
  const L = generatePort(1);
  const rams = (vehicle, v) => {
    const lh = new Lighthouse(new THREE.Scene(), L, fakeRuntime()), sim = fakeSim(vehicle);
    const r = getVehicle(vehicle).stats.radius, at = { x: L.lighthouse.x, z: L.lighthouse.z - LIGHTHOUSE.r - r - 0.2 };
    let n = 0;
    while (lh.stage < 3 && n < 20) {
      // Approach (a step away, off it), then the hit.
      sim.player = { x: at.x, z: at.z - 3, vx: 0, vz: v, y: 0 };
      lh.touch(sim, sim.player, r);
      sim.elapsed += 1 / 60;
      Object.assign(sim.player, at);
      lh.touch(sim, sim.player, r);
      n++;
      sim.elapsed += 1;
    }
    return n;
  };
  const coupe = rams("starter", 24), monster = rams("monster", getVehicle("monster").stats.topSpeed);
  assert.ok(coupe >= 3 && coupe <= 5, `coupe: ${coupe}`);
  assert.ok(monster >= 2 && monster < coupe, `monster: ${monster}`);
  const mini = rams("mini", getVehicle("mini").stats.topSpeed);
  assert.ok(mini >= coupe && mini <= coupe + 2, `mini: ${mini}`);
  assert.equal(rams("monster", 5.5), 20, "a slow bump does nothing");
  // Circling the tower right at its wall, at speed, for 4 s.
  for (const vehicle of ["starter", "monster"]) {
    const lh = new Lighthouse(new THREE.Scene(), L, fakeRuntime()), sim = fakeSim(vehicle);
    const r = getVehicle(vehicle).stats.radius, rad = LIGHTHOUSE.r + r + 0.3, v = 20;
    sim.player = { y: 0 };
    for (let f = 0; f < 240; f++) {
      const ang = (v / rad) * (f / 60);
      Object.assign(sim.player, { x: L.lighthouse.x + Math.sin(ang) * rad, z: L.lighthouse.z + Math.cos(ang) * rad, vx: Math.cos(ang) * v, vz: -Math.sin(ang) * v });
      lh.touch(sim, sim.player, r);
      sim.elapsed += 1 / 60;
    }
    assert.equal(lh.hp, 0, `${vehicle}: scraping round the base`);
  }
});
