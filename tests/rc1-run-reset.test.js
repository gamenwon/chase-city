// RC1: a run of another mode after a CARGO RUN starts without the CARGO
// RUN's state. sim.reset left sim.cargo (the depots / ships and their
// zones) from the last CARGO RUN in place; the renderer (render/cargo-fx.js)
// then drew that run's depot flags and frames in the new city, and in
// CHAOS MODE it took the stale zones for a CARGO RUN, so the delivery
// mission's crate never showed on the car's roof (sound.js also played
// the CARGO RUN pick-up / unload sounds for other modes' pickups).
import test from "node:test";
import assert from "node:assert/strict";
import { Simulation } from "../src/game/simulation.js";
import { mapGenerator } from "../src/world/maps.js";
import { random } from "../scripts/autoplay.js";

function sim(map, mission, seed = 4) {
  const s = new Simulation(mapGenerator(seed, map), { mission, city: true, cityProfile: "mobile", cityGenerator: mapGenerator, random: random(seed), seed, stageMap: map, vehicle: "starter" });
  s.start();
  return s;
}

for (const map of ["downtown", "port"])
  test(`${map}: after a CARGO RUN, the other modes start with no CARGO RUN state; CARGO RUN again sets up its own`, () => {
    const s = sim(map, "cargoRun");
    assert.ok(Object.keys(s.cargo?.zones || {}).length >= 2, "the CARGO RUN has its destinations");
    for (let i = 0; i < 30; i++) s.update(1 / 60, {});
    for (const mission of ["coinRush", "survival60", "targetHunt", "chaosMode"]) {
      s.reset("cargoRun", "starter", { seed: 5 });
      assert.ok(Object.keys(s.cargo.zones).length >= 2);
      s.reset(mission, "starter", { seed: 6 });
      s.start();
      assert.equal(s.cargo, null, `${mission}: no CARGO RUN zones left over`);
      for (let i = 0; i < 30; i++) s.update(1 / 60, {});
      assert.equal(s.cargo, null, `${mission}: still none after playing`);
    }
    s.reset("cargoRun", "starter", { seed: 7 });
    s.start();
    assert.ok(Object.keys(s.cargo.zones).length >= 2, "a new CARGO RUN sets up its own");
    assert.equal(s.cargo.delivered, 0);
  });
