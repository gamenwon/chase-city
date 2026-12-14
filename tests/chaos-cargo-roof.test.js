// V2.0 3rd round: CHAOS MODE's delivery box rides on the car's roof (the
// CARGO RUN crate, render/cargo-fx.js) from the pickup until it is
// delivered or the mission ends - exactly one crate.
import test from "node:test";
import assert from "node:assert/strict";
import { Simulation } from "../src/game/simulation.js";
import { random } from "../scripts/autoplay.js";
import { generateCity } from "../src/world/citygen.js";
import { createLayout } from "../src/world/layout.js";
import { chaosMission } from "../src/game/chaos-missions.js";
import { startMission } from "../src/game/chaos-run.js";
import { chaosCargo } from "../src/render/cargo-fx.js";

test("chaosCargo: the box from pickup to delivery only, for the running delivery mission", () => {
  const s = new Simulation(createLayout(), { cityGenerator: generateCity, seed: 3, mission: "chaosMode", random: random(7), vehicle: "starter" });
  s.start();
  const run = s.chaosRun;
  assert.ok(run, "a CHAOS run");
  run.current?.def.stop?.(s, run, run.current.inst);
  run.current = null;
  startMission(s, run, chaosMission("delivery"));
  const m = run.current.inst;
  assert.equal(chaosCargo(s), null, "not picked up yet");
  Object.assign(s.player, { x: m.box.x, z: m.box.z, vx: 0, vz: 0 });
  run.current.def.tick(s, run, m);
  assert.equal(m.carried, true);
  assert.equal(chaosCargo(s), m.box, "on the roof");
  assert.ok(m.box.pull && m.box.pull.at === s.elapsed, "the magnetic flight onto the roof");
  Object.assign(s.player, { x: m.drop.x, z: m.drop.z });
  run.current.def.tick(s, run, m);
  assert.equal(m.have, 1);
  assert.equal(chaosCargo(s), null, "delivered: gone");
  // Another mission (or none): nothing.
  run.current = null;
  assert.equal(chaosCargo(s), null);
  assert.equal(chaosCargo({}), null);
});
