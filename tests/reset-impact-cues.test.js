// 9th round: a restart clears the building hit/collapse cues that the
// impact effects read (render/impact-fx.js compares their time).
import test from "node:test";
import assert from "node:assert/strict";
import { Simulation } from "../src/game/simulation.js";

test("reset clears the building hit and collapse cues", () => {
  const sim = new Simulation({ buildings: [] }, { reinforcements: false, barricades: false });
  sim.reset("chaosMode");
  sim.structureHit = { at: 80, x: 0, z: 0, left: 0.5, hitsLeft: 2, strength: 1 };
  sim.structureFall = { at: 81, x: 0, z: 0, h: 8, byPlayer: true, item: false };
  sim.reset("coinRush");
  assert.equal(sim.structureHit, null);
  assert.equal(sim.structureFall, null);
});
