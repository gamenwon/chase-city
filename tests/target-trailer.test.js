// V2.0 3rd round: the CHAOS target truck's container trailer. It follows
// the tractor's hitch (straight behind on a straight, cutting inside a
// corner, never folding past the jackknife limit), a ram into it counts
// like one into the cab (same valid-hit and re-arm rules: three hits),
// and the takedown leaves the trailer's own wreck beside the cab's.
import test from "node:test";
import assert from "node:assert/strict";
import { Simulation } from "../src/game/simulation.js";
import { random } from "../scripts/autoplay.js";
import { generateCity } from "../src/world/citygen.js";
import { createLayout } from "../src/world/layout.js";
import { createTarget, resolveTargetContact, updateTarget, updateTrailer, TRAILER } from "../src/game/target.js";
import { CHAOS_MISSIONS } from "../src/game/chaos-missions.js";

const sim = (seed = 3) => {
  const s = new Simulation(createLayout(), { cityGenerator: generateCity, seed, mission: "cityChaos", random: random(42), vehicle: "starter" });
  s.start();
  for (const q of s.police) Object.assign(q, { x: 3000 + q.id * 10, z: 3000, vx: 0, vz: 0 });
  if (s.city) s.city.traffic = [];
  return s;
};
const fwd = (a) => ({ x: -Math.sin(a), z: -Math.cos(a) });

test("the CHAOS targetCar mission's truck has a trailer; other targets do not", () => {
  const s = sim();
  const def = CHAOS_MISSIONS.find((m) => m.id === "targetCar");
  const inst = def.start(s);
  assert.ok(inst?.t.trailer, "trailer on the mission truck");
  assert.ok(!createTarget(s, { min: 40, max: 80 }).trailer, "TARGET HUNT / carriers: none");
  const t = inst.t, tr = t.trailer, f = fwd(t.angle);
  // Straight behind: hitch + kingpin-to-centre.
  const back = (t.x - tr.x) * f.x + (t.z - tr.z) * f.z;
  assert.ok(Math.abs(back - (TRAILER.hitch + TRAILER.length / 2 - TRAILER.kingpin)) < 1e-6);
  assert.ok(Math.abs(tr.angle - t.angle) < 1e-9);
});

test("the trailer follows the hitch: it stays hitched, cuts inside a turn and never jackknifes past the limit", () => {
  const s = sim();
  const t = createTarget(s, { min: 40, max: 80, segments: 3, trailer: true });
  s.target = t;
  let maxFold = 0;
  for (let i = 0; i < 60 * 25; i++) {
    s.update(1 / 60, {});
    const tr = t.trailer, fa = fwd(t.angle), ft = fwd(tr.angle);
    const hx = t.x - fa.x * TRAILER.hitch, hz = t.z - fa.z * TRAILER.hitch;
    const kx = tr.x + ft.x * (TRAILER.length / 2 - TRAILER.kingpin), kz = tr.z + ft.z * (TRAILER.length / 2 - TRAILER.kingpin);
    assert.ok(Math.hypot(hx - kx, hz - kz) < 1e-6, "kingpin on the fifth wheel");
    const fold = Math.abs(Math.atan2(Math.sin(tr.angle - t.angle), Math.cos(tr.angle - t.angle)));
    maxFold = Math.max(maxFold, fold);
    assert.ok(fold <= TRAILER.jackknife + 1e-9);
  }
  assert.ok(t.state === "fleeing");
  assert.ok(t.turns > 0 && maxFold > 0.15, `it took corners and the trailer swung (${maxFold.toFixed(2)} rad)`);
  // Reversing hard: it folds, up to the limit only.
  for (let i = 0; i < 200; i++) {
    const f = fwd(t.angle);
    t.x -= f.x * 0.1 + Math.cos(t.angle) * 0.05;
    t.z -= f.z * 0.1 - Math.sin(t.angle) * 0.05;
    t.angle += 0.02;
    updateTrailer(t, 1 / 60);
  }
  const fold = Math.abs(Math.atan2(Math.sin(t.trailer.angle - t.angle), Math.cos(t.trailer.angle - t.angle)));
  assert.ok(fold <= TRAILER.jackknife + 1e-9);
});

test("a ram into the trailer counts like one into the cab: valid-hit speed, re-arm apart from the trailer, third hit wrecks; two wrecks", () => {
  const s = sim();
  const t = createTarget(s, { min: 40, max: 80, segments: 3, trailer: true });
  s.target = t;
  t.state = "fleeing";
  const tr = t.trailer, f = fwd(t.angle);
  // Behind the trailer's rear, closing at `v`.
  const rear = TRAILER.hitch + TRAILER.length - TRAILER.kingpin;
  const ram = (v) => {
    Object.assign(s.player, { x: t.x - f.x * (rear + 1.7), z: t.z - f.z * (rear + 1.7), angle: t.angle, vx: f.x * v, vz: f.z * v, level: 0 });
    Object.assign(t, { vx: 0, vz: 0, lastHitAt: -99, level: 0 });
    Object.assign(tr, { vx: 0, vz: 0 });
    return resolveTargetContact(s) > 0;
  };
  assert.equal(ram(3), false, "a slow nudge: no hit");
  assert.equal(t.hitPoints, 3);
  assert.equal(ram(16), true);
  assert.equal(t.hitPoints, 2, "one segment");
  // Still right behind the trailer (far from the cab): not re-armed.
  const fx = t.x - f.x * (rear + 1.9), fz = t.z - f.z * (rear + 1.9);
  Object.assign(s.player, { x: fx, z: fz, vx: 0, vz: 0 });
  t.lastHitAt = s.elapsed;
  updateTarget(s, 1 / 60);
  assert.equal(t.armed, false, "pressed against the trailer: no re-arm");
  t.armed = true;
  assert.equal(ram(16), true);
  t.armed = true;
  const wrecks0 = s.wrecks.length;
  assert.equal(ram(16), true);
  assert.equal(t.state, "wrecked");
  assert.equal(s.wrecks.length, wrecks0 + 2, "cab and trailer wrecks");
  const w = s.wrecks.at(-1);
  assert.equal(w.shape, "trailer");
  assert.ok(Math.max(w.w, w.d) > 6, "trailer-sized footprint");
});
