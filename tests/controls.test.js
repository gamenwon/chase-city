// Control system comparison test (game/controls.js): A is exactly the
// original driving; B assists (slows in sharp turns, tighter when slow,
// less slide, quick settle) without steering by itself; C turns toward a
// screen-direction stick gradually and holds its course when let go. No
// car figure changes.
import test from "node:test";
import assert from "node:assert/strict";
import { Simulation } from "../src/game/simulation.js";
import { mapGenerator } from "../src/world/maps.js";
import { generateTraining } from "../src/world/training.js";
import { VEHICLES, PLAYER_LINEUP } from "../src/game/vehicles.js";
import { CONTROL_MODES, screenToHeading } from "../src/game/controls.js";
import { angleDelta } from "../src/game/config.js";
import { random } from "../scripts/autoplay.js";

const L = generateTraining();
const make = (mode, vehicle = "starter") => {
  const s = new Simulation(L, { mission: "trainDrive", vehicle, cityGenerator: mapGenerator, random: random(2), controlMode: mode });
  s.start();
  return s;
};
const script = (f) => ({ left: f % 90 < 30, right: f % 90 > 60 });

test("mode A is the original driving, step for step (and the default)", () => {
  const a = make("A"), d = make(undefined);
  for (let f = 0; f < 600; f++) {
    a.update(1 / 60, script(f));
    d.update(1 / 60, script(f));
  }
  assert.deepEqual([a.player.x, a.player.z, a.player.angle, a.player.speed], [d.player.x, d.player.z, d.player.angle, d.player.speed]);
  assert.equal(d.controlMode, "A");
});

test("switching mode mid-run keeps the run going (no restart)", () => {
  const s = make("A");
  for (let f = 0; f < 120; f++) s.update(1 / 60, {});
  const run = s.runNumber, t = s.elapsed, x = s.player.x;
  s.controlMode = "C";
  s.update(1 / 60, {});
  assert.equal(s.runNumber, run);
  assert.ok(s.elapsed > t && s.player.x !== undefined && s.result === null);
  void x;
});

test("mode B: slows gradually in a sharp turn, speeds up again; tighter, less slide; never steers by itself", () => {
  const a = make("A"), b = make("B");
  const top = b.vehicle.stats.topSpeed;
  let minB = Infinity, minA = Infinity, slideA = 0, slideB = 0, prev = b.player.speed;
  for (let f = 0; f < 120; f++) {
    a.update(1 / 60, { left: true });
    b.update(1 / 60, { left: true });
    minA = Math.min(minA, a.player.speed);
    minB = Math.min(minB, b.player.speed);
    assert.ok(prev - b.player.speed < 0.6, "gradual"); // no sudden braking
    prev = b.player.speed;
    const lat = (s) => Math.abs(s.player.vx * Math.cos(s.player.angle) - s.player.vz * Math.sin(s.player.angle));
    slideA += lat(a);
    slideB += lat(b);
  }
  assert.ok(minB < top * 0.9 && minA > minB, `B slows in the turn (${minB.toFixed(1)} of ${top})`);
  assert.ok(slideB < slideA, "less sideways slide");
  for (let f = 0; f < 240; f++) b.update(1 / 60, {});
  assert.ok(b.player.speed > top * 0.95, "back to speed when straight");
  // No input: B drives straight on (it never steers for the player).
  const c = make("B"), a0 = c.player.angle;
  for (let f = 0; f < 60; f++) c.update(1 / 60, {});
  assert.equal(c.player.angle, a0);
});

test("mode B: a tighter circle at low speed than A", () => {
  const radius = (mode) => {
    const s = make(mode);
    s.player.speed = 8;
    s.vehicle = { ...s.vehicle, stats: { ...s.vehicle.stats, topSpeed: 8 } }; // (a slow lap, this test only)
    let a = 0;
    for (let f = 0; f < 60; f++) {
      const before = s.player.angle;
      s.update(1 / 60, { left: true });
      a += Math.abs(angleDelta(s.player.angle, before));
    }
    return 8 / (a / 1); // speed / turn rate
  };
  assert.ok(radius("B") < radius("A") * 0.85, `${radius("B").toFixed(1)} vs ${radius("A").toFixed(1)}`);
});

test("mode C: turns gradually toward the stick's screen direction, holds course when let go", () => {
  const s = make("C");
  const cam = s.cameraRig.camera;
  // Screen up is the camera's forward on the ground.
  const up = screenToHeading(cam, 0, 1), right = screenToHeading(cam, 1, 0);
  assert.ok(Math.abs(Math.abs(angleDelta(right, up)) - Math.PI / 2) < 1e-6);
  const want = screenToHeading(cam, -1, 0); // screen left
  let prev = s.player.angle, maxStep = 0;
  for (let f = 0; f < 120; f++) {
    s.update(1 / 60, { stick: { x: -1, y: 0 } });
    maxStep = Math.max(maxStep, Math.abs(angleDelta(s.player.angle, prev)));
    prev = s.player.angle;
  }
  const car = s.vehicle.stats;
  assert.ok(maxStep <= car.turnRate * 2.01 / 60 + 1e-6, "never snaps (at most the car's own turn rate)");
  assert.ok(Math.abs(angleDelta(want, s.player.angle)) < 0.25, "facing the stick's way");
  // Let go: straight on (after the car's own steering response has
  // wound the wheel back).
  for (let f = 0; f < 10; f++) s.update(1 / 60, {});
  const a0 = s.player.angle, hits = s.player.wallContacts;
  for (let f = 0; f < 30; f++) s.update(1 / 60, {});
  assert.equal(s.player.wallContacts, hits);
  assert.ok(Math.abs(angleDelta(s.player.angle, a0)) < 0.02);
});

test("no car figures change, in any mode", () => {
  const before = JSON.stringify(PLAYER_LINEUP.map((id) => VEHICLES[id].stats));
  for (const m of Object.keys(CONTROL_MODES)) {
    const s = make(m, "monster");
    for (let f = 0; f < 300; f++) s.update(1 / 60, m === "C" ? { stick: { x: Math.sin(f / 40), y: Math.cos(f / 40) } } : script(f));
  }
  assert.equal(JSON.stringify(PLAYER_LINEUP.map((id) => VEHICLES[id].stats)), before);
});
