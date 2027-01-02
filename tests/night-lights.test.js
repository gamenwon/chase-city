// 15th round: calmer vehicle lights at night (player feedback: head lamps
// and the police light bars were too strong and too busy). Picture only.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { NIGHT_LIGHTS, sirenRed } from "../src/render/night.js";

test("the light bar changes colour at most 3 times a second, lens and road wash in step", () => {
  assert.ok(NIGHT_LIGHTS.siren.rate <= 3);
  // (Over one second each car's lamp changes `rate` times.)
  for (const i of [0, 1, 5]) {
    let flips = 0;
    for (let t = 0; t < 1; t += 1 / 240) if (sirenRed(t, i) !== sirenRed(t + 1 / 240, i)) flips++;
    assert.ok(flips <= NIGHT_LIGHTS.siren.rate + 1, `car ${i}: ${flips}`);
    assert.ok(flips >= 1);
  }
  // (Neighbouring cars are out of step, as before.)
  assert.notEqual(sirenRed(0.01, 0), sirenRed(0.01, 1));
  // The lenses on the cars (scene.js) use the same clock as the road wash.
  const scene = readFileSync("src/render/scene.js", "utf8");
  assert.ok(scene.includes("sirenRed(sim.elapsed, i)"));
  assert.ok(!/elapsed \* 8 \+ i/.test(scene + readFileSync("src/render/night.js", "utf8")));
});

test("road wash and head lamp beams are fainter and smaller than before (0.75 / 0.85, 7 x 7.5 m; 0.55, 4.6 x 10 m)", () => {
  const { siren, beam } = NIGHT_LIGHTS;
  assert.ok(siren.red < 0.75 * 0.5 && siren.blue < 0.85 * 0.5);
  assert.ok(siren.size[0] < 7 && siren.size[1] < 7.5);
  assert.ok(beam.opacity < 0.55 * 0.5 && beam.opacity > 0);
  assert.ok(beam.size[0] <= 4.6 && beam.size[1] < 10 && beam.size[1] >= 6);
  // (Still there: a police car at night is still seen by its lights.)
  assert.ok(siren.red > 0.15 && siren.blue > 0.15);
});
