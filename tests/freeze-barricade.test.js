// Screen freeze after the 7th BIG COIN (v73-v74): COIN RUSH schedules its
// barricades from the boss level (e.g. at 63.4 s), and the barricade id
// was its time / 10 (6.34): no barrier for it in the renderer, so
// RoadEventsRenderer.update threw on every frame from then on and the
// picture stopped while the simulation ran on. Ids are now the slot in
// the schedule (1..n; the default 10..50 s schedule keeps 1..5).
// (9th round: the boss level comes with the 4th BIG COIN, two barricades.)
import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { Simulation } from "../src/game/simulation.js";
import { mapGenerator } from "../src/world/maps.js";
import { random } from "../scripts/autoplay.js";
import { RoadEventsRenderer } from "../src/render/road-events.js";
import { RUSH } from "../src/game/coinrush.js";

const make = (mission, seed) => {
  const s = new Simulation(mapGenerator(seed, "downtown"), { mission, city: true, cityProfile: "mobile", cityGenerator: mapGenerator, random: random(seed), seed });
  s.start();
  return s;
};
const calm = (s) => {
  s.arrest = 0;
  s.player.health = Math.max(s.player.health, 60);
};

test("COIN RUSH: from the boss level's BIG COIN (the 4th) the barricades come with ids 1..n and the road-events renderer draws them every frame without an error", () => {
  for (const seed of [3, 7, 11]) {
    const s = make("coinRush", seed);
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
    const view = new RoadEventsRenderer(scene);
    // Late in the run (as in play: the 4th coin after 40 s or so).
    for (let i = 0; i < 60 * 40; i++) {
      calm(s);
      s.update(1 / 60, {});
    }
    for (let i = 0; i < RUSH.levels[2]; i++) s.coins.push({ id: s.coins.length, x: 0, z: 0, y: 1.9, kind: "big", big: true, rush: true, value: 10, size: 3.2, taken: true });
    for (let i = 0; i < 60 * 30 && !s.result; i++) {
      calm(s);
      s.update(1 / 60, {});
      view.update(s, camera); // (threw from the first barricade on)
    }
    assert.ok(s.barricades.length >= 1, `seed ${seed}: barricades placed`);
    for (const b of s.barricades) {
      assert.ok(Number.isInteger(b.id) && b.id >= 1 && b.id <= RUSH.barricades.length, `seed ${seed}: id ${b.id}`);
      assert.equal(view.barriers[b.id - 1].visible, true);
    }
  }
});

test("the default barricade schedule keeps its ids 1..5 (other missions unchanged)", () => {
  const s = make("cargoRun", 3);
  for (let i = 0; i < 60 * 52 && !s.result; i++) {
    calm(s);
    s.update(1 / 60, {});
  }
  const placed = s.barricadeEvents.filter((e) => e.placed).map((e) => e.time / 10);
  assert.ok(placed.length >= 1, "barricades placed");
  assert.deepEqual(s.barricades.map((b) => b.id), placed);
  for (const id of placed) assert.ok([1, 2, 3, 4, 5].includes(id));
});
