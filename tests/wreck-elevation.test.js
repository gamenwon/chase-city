// Wrecks lie on the driving surface the car was destroyed on (wrecks.js):
// the PORT viaduct / elevated road deck, a ship's deck, a hill, the street.
// Their height and level go with them: drawn there, colliding only with
// cars on that level, swept by CLEAR only from that level.
import test from "node:test";
import assert from "node:assert/strict";
import { Simulation } from "../src/game/simulation.js";
import { mapGenerator } from "../src/world/maps.js";
import { random } from "../scripts/autoplay.js";
import { groundHeight } from "../src/game/jumps.js";
import { overpassLocal } from "../src/game/overpass.js";
import { overpassHeight } from "../src/world/citygen.js";
import { clearDebris } from "../src/game/clear.js";

const make = (map, seed = 3) => {
  const s = new Simulation(mapGenerator(seed, map), { mission: "cityChaos", city: true, cityProfile: "mobile", cityGenerator: mapGenerator, random: random(seed), seed, stageMap: map, destroyer: false, helicopter: false });
  s.start();
  for (let i = 0; i < 20; i++) s.update(1 / 60, {});
  return s;
};
const blow = (s, c) => {
  c.lastDamageCause = "rammed";
  c.health = 0;
  s.explodePolice(c);
  return s.wrecks.at(-1);
};
const deckPoint = (op, k = 0.5) => {
  const s = op.L * k;
  return { s, x: op.a.x + op.u.x * s, z: op.a.z + op.u.z * s };
};

test("PORT viaduct: a police car destroyed up on the deck leaves its wreck on the deck, at the deck's height", () => {
  const s = make("port");
  assert.equal(s.mapId, "port");
  const op = s.overpasses[0];
  assert.ok(op, "the port has its viaduct");
  // (Sturdy pillars here: the blast must not bring this span down; a span
  // coming down under a wreck is the next test.)
  for (const q of op.pillars) q.health = q.maxHealth = 1e9;
  // A point in the middle of the deck (on its centre line).
  let pt = null;
  for (let k = 0.45; k <= 0.55 && !pt; k += 0.01) {
    const d = deckPoint(op, k);
    if (d.x != null && Math.abs(overpassLocal(op, d.x, d.z).lat) < 0.5) pt = d;
  }
  const deckY = overpassHeight(op, overpassLocal(op, pt.x, pt.z).s);
  assert.ok(deckY > 3, `deck ${deckY}`);
  const c = s.police.find((c) => c.state === "active");
  Object.assign(c, { x: pt.x, z: pt.z, level: 1, op: op.id, y: deckY, vx: 0, vz: 0 });
  const w = blow(s, c);
  assert.equal(w.level, 1);
  assert.equal(w.op, op.id);
  assert.ok(Math.abs(w.y - deckY) < 0.05, `wreck ${w.y} deck ${deckY}`);
  const e = s.events.at(-1);
  assert.ok(Math.abs(e.y - deckY) < 0.05, "the blast is drawn on the deck");
  // Solid after its landing: not in the ground solids (a car on the street
  // under the deck drives through), but a car on the deck runs into it.
  for (let i = 0; i < 70; i++) s.update(1 / 60, {});
  assert.ok(w.solid);
  assert.ok(!s.solids.includes(w), "not a ground obstacle");
  const under = { x: w.x, z: w.z, vx: 0, vz: 0, angle: 0, level: 0, y: 0 };
  s.constrain(under, 1.15, { x: w.x, z: w.z });
  assert.ok(Math.hypot(under.x - w.x, under.z - w.z) < 0.01, "the street under it is not blocked");
  const on = { x: w.x + 0.3, z: w.z, vx: 0, vz: 0, angle: 0, level: 1, op: op.id, y: deckY };
  s.constrain(on, 1.15, { x: on.x, z: on.z });
  assert.ok(Math.hypot(on.x - w.x, on.z - w.z) > 1, "a car on the deck is pushed out of it");
  // CLEAR from the street under it: stays; from the deck: swept.
  Object.assign(s.player, { x: w.x, z: w.z, level: 0, op: null, y: 0 });
  assert.equal(clearDebris(s, w.x, w.z, 15).cleared.filter((d) => d.kind === "wreck").length, 0);
  assert.ok(s.wrecks.includes(w));
  Object.assign(s.player, { level: 1, op: op.id, y: deckY });
  const swept = clearDebris(s, w.x, w.z, 15).cleared.filter((d) => d.kind === "wreck");
  assert.equal(swept.length, 1);
  assert.ok(Math.abs(swept[0].y - deckY) < 0.05);
  assert.ok(!s.wrecks.includes(w));
});

test("the deck span under a wreck comes down: the wreck drops to the street below", () => {
  const s = make("port");
  const op = s.overpasses[0];
  const c = s.police.find((c) => c.state === "active");
  const x = op.a.x + op.u.x * op.L * 0.5, z = op.a.z + op.u.z * op.L * 0.5;
  for (const q of op.pillars) q.health = q.maxHealth = 1e9;
  Object.assign(c, { x, z, level: 1, op: op.id, y: overpassHeight(op, op.L * 0.5), vx: 0, vz: 0 });
  const w = blow(s, c);
  assert.equal(w.level, 1);
  op.gaps.push({ id: 0, s0: 0, s1: op.L, state: "down" });
  s.update(1 / 60, {});
  assert.equal(w.level, 0);
  assert.ok(Math.abs(w.y - groundHeight(s.layout.mounds || [], w.x, w.z)) < 0.05);
});

test("PORT ship deck: the wreck lies on the deck (4 m up), not on the water below", () => {
  const s = make("port");
  const deck = s.layout.mounds.find((m) => m.deck);
  const c = s.police.find((c) => c.state === "active");
  Object.assign(c, { x: deck.x, z: deck.z, y: deck.h, level: 0, vx: 0, vz: 0 });
  const w = blow(s, c);
  assert.equal(w.level, 0);
  assert.ok(Math.abs(w.y - deck.h) < 0.05, `wreck ${w.y}`);
  assert.ok(Math.abs(s.events.at(-1).y - deck.h) < 0.05);
});

test("destroyed in the air or on a slope: on the ground under it, never a fixed offset", () => {
  const s = make("mine");
  const c = s.police.find((c) => c.state === "active");
  const ground = groundHeight(s.layout.mounds, c.x, c.z);
  Object.assign(c, { y: ground + 3.5, vx: 0, vz: 0, level: 0 }); // (mid-jump)
  const w = blow(s, c);
  assert.ok(Math.abs(w.y - ground) < 0.05, `wreck ${w.y} ground ${ground}`);
  assert.equal(c.y, w.y, "the crash animation hands over at the same height");
});

test("flat street: unchanged (0); a shoved wreck follows the surface", () => {
  const s = make("downtown");
  const c = s.police.find((c) => c.state === "active");
  const w = blow(s, c);
  assert.equal(w.level, 0);
  assert.ok(Math.abs(w.y - groundHeight(s.layout.mounds || [], w.x, w.z)) < 1e-9);
  w.x += 1;
  s.update(1 / 60, {});
  assert.equal(w.sx, w.x);
});

test("the player's car driving along the viaduct deck into a wreck there is stopped by it (never drives through it)", () => {
  const s = make("port");
  const op = s.overpasses[0];
  for (const q of op.pillars) q.health = q.maxHealth = 1e9;
  const sw = op.L * 0.5, x = op.a.x + op.u.x * sw, z = op.a.z + op.u.z * sw;
  const c = s.police.find((c) => c.state === "active");
  Object.assign(c, { x, z, level: 1, op: op.id, y: overpassHeight(op, sw), vx: 0, vz: 0, angle: Math.atan2(-op.u.z, op.u.x) });
  const w = blow(s, c);
  for (let i = 0; i < 70; i++) { s.arrest = 0; s.update(1 / 60, {}); }
  assert.ok(w.solid && w.level === 1);
  const p = s.player, s0 = sw - 12;
  Object.assign(p, { x: op.a.x + op.u.x * s0, z: op.a.z + op.u.z * s0, level: 1, op: op.id, y: overpassHeight(op, s0), angle: Math.atan2(-op.u.x, -op.u.z), vx: op.u.x * 12, vz: op.u.z * 12, speed: 12, air: false, falling: false });
  let min = Infinity, past = -Infinity;
  for (let f = 0; f < 240; f++) {
    s.arrest = 0;
    s.health = 100;
    s.update(1 / 60, {});
    min = Math.min(min, Math.hypot(w.x - p.x, w.z - p.z));
    past = Math.max(past, (p.x - w.x) * op.u.x + (p.z - w.z) * op.u.z);
  }
  // (Wreck 3.6 m long across its half 1.05 m wide here, the car's radius 1.15.)
  assert.ok(min >= 2.1, `closest ${min}`);
  assert.ok(past < 0, `got past it: ${past}`);
});

test("a car flagged as on the deck but outside its parapets: the ground under it, never a wreck floating beside the deck", () => {
  const s = make("port");
  const op = s.overpasses[0];
  for (const q of op.pillars) q.health = q.maxHealth = 1e9;
  const sw = op.L * 0.5;
  const x = op.a.x + op.u.x * sw - op.u.z * (op.W / 2 + 3), z = op.a.z + op.u.z * sw + op.u.x * (op.W / 2 + 3);
  const c = s.police.find((c) => c.state === "active");
  Object.assign(c, { x, z, level: 1, op: op.id, y: overpassHeight(op, sw), vx: 0, vz: 0 });
  const w = blow(s, c);
  assert.equal(w.level, 0);
  assert.ok(Math.abs(w.y - groundHeight(s.layout.mounds || [], x, z)) < 0.05);
});
