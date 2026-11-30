// DESTROYER durability (game/destroyer.js): a boss's armour. Five police
// cars of health; about 9 clean rams with the strongest car and 18-20
// with the lightest; pushing against it counts once; a blast counts once
// however often it is reported; buildings and deck spans still hurt it.
import test from "node:test";
import assert from "node:assert/strict";
import { generateCity } from "../src/world/citygen.js";
import { createLayout } from "../src/world/layout.js";
import { Simulation } from "../src/game/simulation.js";
import { CONFIG } from "../src/game/config.js";
import { DESTROYER, placeDestroyer, blastDestroyer, hurtDestroyerEnv } from "../src/game/destroyer.js";
import { getVehicle } from "../src/game/vehicles.js";

const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
function arena(vehicle, seed = 3) {
  const s = new Simulation(createLayout(), { cityGenerator: generateCity, seed, vehicle, reinforcements: false, barricades: false, destroyer: true, destroyerFirstAt: 9999, helicopter: false });
  s.start();
  s.police = [];
  const ring = s.layout.graph.edges.filter((e) => e.ring && e.kind === "road");
  const R0 = Math.max(...ring.flatMap((e) => e.pts).map((q) => Math.abs(q.z)));
  const d = placeDestroyer(s, -R0 + 60, -R0, Math.atan2(-1, 0));
  return { s, p: s.player, d };
}
const hold = (s, d) => {
  if (d.state !== "wrecked") Object.assign(d, { state: "recover", stateAt: s.elapsed, charge: 0 });
};
// Ram it from the side at full speed, back off, again, until it goes up.
function ramsToKill(vehicle) {
  const { s, p, d } = arena(vehicle);
  const top = getVehicle(vehicle).stats.topSpeed;
  let hits = 0;
  for (let round = 0; round < 40 && d.state !== "wrecked"; round++) {
    const a0 = d.angle + Math.PI / 2;
    Object.assign(p, { x: d.x - Math.sin(a0) * 26, z: d.z - Math.cos(a0) * 26, vx: 0, vz: 0, speed: 0, level: 0, y: 0 });
    s.previousPlayer = { x: p.x, z: p.z };
    Object.assign(d, { vx: 0, vz: 0, speed: 0 });
    const h0 = s.destroyerStats.playerHits;
    for (let i = 0; i < 180; i++) {
      s.arrest = 0;
      s.hp = s.maxHp;
      const ang = Math.atan2(-(d.x - p.x), -(d.z - p.z));
      if (s.destroyerStats.playerHits === h0) Object.assign(p, { angle: ang, vx: -Math.sin(ang) * top, vz: -Math.cos(ang) * top, speed: top });
      hold(s, d);
      s.update(1 / 60, {});
      if (d.state === "wrecked" || (s.destroyerStats.playerHits > h0 && i > 20 && dist(p, d) > 6)) break;
    }
    hits += s.destroyerStats.playerHits - h0;
  }
  return { hits, wrecked: d.state === "wrecked" };
}

test("durability: five police cars of health", () => {
  assert.equal(DESTROYER.health, 5 * CONFIG.policeHealth);
  const { d } = arena("mini");
  assert.equal(d.health, d.maxHealth);
  assert.equal(d.maxHealth, 500);
});

test("durability: strongest car about 9 clean rams, lightest about 19", () => {
  const strong = ramsToKill("monster"), light = ramsToKill("mini");
  assert.ok(strong.wrecked && light.wrecked);
  assert.ok(strong.hits >= 8 && strong.hits <= 10, `monster ${strong.hits}`);
  assert.ok(light.hits >= 17 && light.hits <= 21, `mini ${light.hits}`);
});

test("durability: pushing against it for 3 s counts as one hit", () => {
  const { s, p, d } = arena("monster");
  const a0 = d.angle + Math.PI / 2;
  Object.assign(p, { x: d.x - Math.sin(a0) * 8, z: d.z - Math.cos(a0) * 8, vx: 0, vz: 0 });
  s.previousPlayer = { x: p.x, z: p.z };
  const top = getVehicle("monster").stats.topSpeed;
  for (let i = 0; i < 180; i++) {
    s.arrest = 0;
    s.hp = s.maxHp;
    const ang = Math.atan2(-(d.x - p.x), -(d.z - p.z));
    Object.assign(p, { angle: ang, vx: -Math.sin(ang) * top, vz: -Math.cos(ang) * top, speed: top }); // (keeps driving into it)
    hold(s, d);
    s.update(1 / 60, {});
  }
  assert.equal(s.destroyerStats.playerHits, 1);
  assert.ok(d.health > d.maxHealth * 0.85, `health ${d.health}`);
});

test("durability: a blast counts once; buildings and deck spans still hurt it, once each", () => {
  const { s, d } = arena("mini");
  const e = { id: 77, x: d.x + 3, z: d.z, cause: "fuel" };
  blastDestroyer(s, e, 12, 1.4, 34);
  const after = d.health;
  assert.ok(after < d.maxHealth, "a blast hurts it");
  blastDestroyer(s, e, 12, 1.4, 34);
  assert.equal(d.health, after, "the same blast again: nothing");
  assert.equal(hurtDestroyerEnv(s, 60, "building:4", "building"), 60);
  assert.equal(hurtDestroyerEnv(s, 60, "building:4", "building"), 0);
  assert.equal(hurtDestroyerEnv(s, 100, "deck:1:2", "collapse"), 100);
  assert.ok(Math.abs(d.health - (after - 160)) < 1e-6);
  assert.ok(d.health > 0, "it survives one building and one span");
});
