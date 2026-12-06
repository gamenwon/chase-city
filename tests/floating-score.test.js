// Floating scores (game/scorefx.js, render/floating-score.js): one popup per
// point award the HUD really counts, with that award's value, at the
// destroyed object's position and height; never a point more, never twice
// for one object; the renderer's pool bounded and emptied on a new run.
import test from "node:test";
import assert from "node:assert/strict";
import { Simulation } from "../src/game/simulation.js";
import { mapGenerator } from "../src/world/maps.js";
import { random } from "../scripts/autoplay.js";
import { awardCoins, COINS } from "../src/game/coins.js";
import { scorePopup, SCORE_FX } from "../src/game/scorefx.js";

const make = (mission, seed = 3) => {
  const s = new Simulation(mapGenerator(seed, "downtown"), { mission, city: true, cityProfile: "mobile", cityGenerator: mapGenerator, random: random(seed), seed });
  s.start();
  for (let i = 0; i < 30; i++) s.update(1 / 60, {});
  return s;
};
const blowUp = (s, c) => {
  c.lastDamageCause = "rammed";
  c.health = 0;
  s.explodePolice(c);
};

test("a police car blown up in a mission: one popup with exactly the coins added, at the car, above its height", () => {
  const s = make("coinRush");
  const c = s.police.find((c) => c.state === "active");
  c.y = 6.5; // (as on the elevated road)
  const before = s.runCoins, n0 = s.scoreFx.length;
  blowUp(s, c);
  const got = s.runCoins - before;
  assert.equal(got, COINS.reward.police);
  const fx = s.scoreFx.slice(n0);
  assert.equal(fx.length, 1);
  assert.equal(fx[0].value, got);
  assert.equal(fx[0].x, c.x);
  assert.equal(fx[0].z, c.z);
  assert.ok(fx[0].y > 6.5 && fx[0].y < 10, `y ${fx[0].y}`);
  assert.equal(fx[0].kind, "police");
});

test("the same object again: no points, no second popup; nothing when nothing is paid", () => {
  const s = make("coinRush");
  const n0 = s.scoreFx.length, c0 = s.runCoins;
  assert.equal(awardCoins(s, "car:test", "civilian", 10, 10, 0, 3), COINS.reward.civilian);
  assert.equal(awardCoins(s, "car:test", "civilian", 10, 10, 0, 3), 0);
  assert.equal(s.scoreFx.length - n0, 1);
  assert.equal(s.runCoins - c0, COINS.reward.civilian);
  // (A kind with no reward: no popup.)
  assert.equal(awardCoins(s, "x:none", "nothing", 0, 0), 0);
  assert.equal(s.scoreFx.length - n0, 1);
  // The per-run destruction cap reached: the popups stop with the points.
  for (let i = 0; i < 60; i++) awardCoins(s, `car:cap${i}`, "civilian", 0, 0);
  const paid = s.scoreFx.slice(n0).reduce((a, f) => a + f.value, 0);
  assert.equal(paid, s.coinStats.destruction);
  assert.ok(paid <= COINS.destructionCap);
});

test("CITY CHAOS: the popup is the SCORE the HUD counts (combo multiplier included), not the coins", () => {
  const s = make("cityChaos");
  const c = s.police.find((c) => c.state === "active") || s.police[0];
  if (c.state !== "active") c.state = "active";
  c.x = s.player.x + 4;
  c.z = s.player.z;
  const before = s.chaos.score, n0 = s.scoreFx.length;
  blowUp(s, c);
  const fx = s.scoreFx.slice(n0);
  assert.equal(fx.length, 1);
  assert.equal(fx[0].value, s.chaos.score - before);
  assert.ok(fx[0].value >= 150);
});

test("chain reaction: every blast its own popup at its own wreck", () => {
  const s = make("coinRush");
  const cars = s.police.filter((c) => c.state === "active").slice(0, 3);
  assert.ok(cars.length >= 2);
  const n0 = s.scoreFx.length;
  cars.forEach((c, i) => { c.blastDepth = i; blowUp(s, c); });
  const fx = s.scoreFx.slice(n0);
  assert.equal(fx.length, cars.length);
  fx.forEach((f, i) => {
    assert.equal(f.x, cars[i].x);
    assert.equal(f.z, cars[i].z);
  });
  assert.equal(new Set(fx.map((f) => f.id)).size, fx.length);
});

test("no y given: the ground under it (a ship's deck, a hill) plus a lift; the list stays bounded", () => {
  const sim = { elapsed: 1, layout: { mounds: [] } };
  const f = scorePopup(sim, 5, 1, null, 2, "prop");
  assert.equal(f.y, SCORE_FX.lift);
  assert.equal(scorePopup(sim, 0, 1, 1, 1), null);
  assert.equal(scorePopup(sim, -3, 1, 1, 1), null);
  for (let i = 0; i < 200; i++) scorePopup(sim, 1, i, 1, 0);
  assert.equal(sim.scoreFx.length, SCORE_FX.keep);
});
