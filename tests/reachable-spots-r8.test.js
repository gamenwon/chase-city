// V2.0 8th round: CHAOS mission spots (reachableSpots) - where the car can
// drive to now. Three cases seeded PORT towns (13, 5) met in the mission
// stability tests (chaos-stability.test.js), which failed there in some
// runs only (Math.random in blasts / coin spills / shoves changes what is
// wrecked where in the shared sim) and always when run on their own:
//  - the node nearest the car a two-node stub of road cut off by a ramp:
//    every spot looked unreachable (2 spots), the car still on the network;
//  - a span's rubble across the only way into a pocket under the viaduct:
//    a checkpoint put there had no route (the graph without the solids);
//  - a car whose level is still "up" after the deck came down: its dead
//    deck nodes no start (with the links checked as they are now, none
//    of them leads anywhere: no spots at all).
import test from "node:test";
import assert from "node:assert/strict";
import { Simulation } from "../src/game/simulation.js";
import { random } from "../scripts/autoplay.js";
import { mapGenerator } from "../src/world/maps.js";
import { reachableSpots } from "../src/game/chaos-missions.js";

const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
function mk(map, seed) {
  const s = new Simulation(mapGenerator(seed, map), { mission: "chaosMode", city: true, cityProfile: "mobile", cityGenerator: mapGenerator, random: random(seed), seed, stageMap: map, vehicle: "starter" });
  s.start();
  return s;
}
const at = (s, x, z, level = 0) => Object.assign(s.player, { x, z, vx: 0, vz: 0, y: 0, level });
// Every spot has a route from the car's road point (as the stability test
// checks a goal), with the solids as they are now.
function routed(s, spots) {
  const from = spots.slice().sort((a, b) => dist(a, s.player) - dist(b, s.player))[0];
  return spots.filter((q) => {
    const path = s.navigation.findPath(from, q, 1);
    return !(path.length && dist(path.at(-1), q) < 7);
  });
}

test("reachable spots: not from a stub of road cut off by a ramp beside the car", () => {
  const s = mk("port", 13);
  at(s, s.layout.start?.x ?? 0, s.layout.start?.z ?? 0);
  const all = reachableSpots(s).length;
  assert.ok(all > 100, `the network: ${all}`);
  // (Nearest node (11.3, -10.4): a two-node piece of the road under the
  // ramp at (6.8, -4); the street at (30, -20) 15 m off.)
  at(s, 14.6, -19.1);
  const n = reachableSpots(s).length;
  assert.equal(n, all, `beside the stub: ${n} of ${all}`);
});

test("reachable spots: a pocket whose only way in is blocked by rubble is not offered; every spot has a route", () => {
  // (PORT 5: lanes either side of the viaduct's pillars, (52..61, -9.4)
  // and (52..61, 3.4), joined to the street only at (43, -3).)
  const s = mk("port", 5);
  at(s, -42, -19.5);
  const goal = { x: 61, z: -9.4 };
  assert.ok(reachableSpots(s).some((q) => dist(q, goal) < 1), "the pocket is reachable before");
  // (A span of the viaduct came down: its end chunks at the deck's sides.)
  for (const z of [-6.9, 0.9]) s.wrecks.push({ kind: "rubble", x: 51.6, z, w: 1.4, d: 1.4, solid: true });
  s.refreshNavigation();
  const spots = reachableSpots(s);
  assert.ok(spots.length > 100);
  assert.ok(!spots.some((q) => dist(q, goal) < 1), "the cut-off pocket offered");
  assert.deepEqual(routed(s, spots), []);
});

test("reachable spots: the car's level still up after its deck came down - the street's spots", () => {
  const s = mk("port", 13);
  at(s, -42, -19.5);
  const all = reachableSpots(s).length;
  for (const op of new Set(s.navigation.nodes.filter((n) => n.level).map((n) => n.op))) s.navigation.killOverpass(op);
  at(s, 18.6, -5.8, 1);
  const n = reachableSpots(s).length;
  assert.ok(n > 100, `${n} of ${all}`);
});
