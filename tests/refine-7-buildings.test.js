// V2.0 7th round: the "destroy N buildings" mission (and the other
// building targets) point only at buildings a car can actually ram.
//   - every building the marker picks has a face with a clear straight
//     run-up lane (ACCESS.run m long, ACCESS.lane m wide, a wider pocket
//     to swing in from) that meets the main road network - checked here
//     independently against the solids, the water and the map edge
//   - a building whose walls are all closed off is never picked
//   - the marker stays on its building while the car is at it (it used
//     to drop the building within 12 m of the car and jump to another)
//   - the building hit counts and damage are unchanged
import test from "node:test";
import assert from "node:assert/strict";
import { Simulation } from "../src/game/simulation.js";
import { mapGenerator } from "../src/world/maps.js";
import { random } from "../scripts/autoplay.js";
import { CHAOS_MISSION } from "../src/game/modes.js";
import { startMission } from "../src/game/chaos-run.js";
import { ACCESS, buildingAccess, accessible, breakable, chaosMission } from "../src/game/chaos-missions.js";
import { inWater } from "../src/game/water.js";
import { DESTRUCTION } from "../src/game/destruction.js";
import { buildingHits } from "../src/preview/locations/collapse-buildings.js";

function make(map, seed, vehicle = "starter") {
  const s = new Simulation(mapGenerator(seed, map), { mission: CHAOS_MISSION, city: true, cityProfile: "mobile", cityGenerator: mapGenerator, random: random(seed), seed, stageMap: map, vehicle });
  s.liveDestruction = true;
  s.start();
  s.police = [];
  return s;
}
function force(s, id) {
  const run = s.chaosRun;
  if (run.current) run.current.def.stop?.(s, run, run.current.inst);
  run.current = null;
  run.nextAt = 0;
  const d = chaosMission(id).available(s, run);
  if (!d) return null;
  assert.ok(startMission(s, run, chaosMission(id), d), id);
  return run.current;
}
// The rule, checked from scratch: the lane straight out from the face
// is clear of every solid but the building itself (wrecks aside), dry and
// on the map, and some point of it lies near a ground road node.
function laneOk(s, b, f) {
  const half = f.nx ? b.w / 2 : b.d / 2;
  const at = (t, w) => {
    const ox = f.x - b.x - f.nx * half, oz = f.z - b.z - f.nz * half;
    return f.nx ? [b.x + f.nx * (half + t), b.z + oz + w] : [b.x + ox + w, b.z + f.nz * (half + t)];
  };
  const bound = s.escape?.bound ?? 106;
  for (let t = 0.5; t <= ACCESS.run; t += 0.5) {
    const wide = t >= ACCESS.pocketFrom ? ACCESS.pocket / 2 : ACCESS.lane / 2;
    for (let w = -wide; w <= wide + 1e-6; w += 0.5) {
      const [x, z] = at(t, w);
      if (Math.abs(x) > bound || Math.abs(z) > bound) return `off the map at ${x.toFixed(1)},${z.toFixed(1)}`;
      if (inWater(s.layout, x, z)) return `water at ${x.toFixed(1)},${z.toFixed(1)}`;
      for (const q of s.solids) if (q !== b && q.solid !== false && q.kind !== "wreck" && Math.abs(q.x - x) < q.w / 2 && Math.abs(q.z - z) < q.d / 2) return `${q.kind || "building"} at ${x.toFixed(1)},${z.toFixed(1)}`;
    }
  }
  const base = s.navigation.baseNodeCount ?? s.navigation.nodes.length;
  const ground = s.navigation.nodes.filter((n) => n.id < base && !n.level && !n.foot);
  let near = Infinity;
  for (let t = 2; t <= ACCESS.run; t += 1) {
    const [x, z] = at(t, 0);
    for (const n of ground) near = Math.min(near, Math.hypot(n.x - x, n.z - z));
  }
  // (The rule links to the road between nodes; a node itself is at most
  // half a block further.)
  return near <= ACCESS.link + 20 ? null : `no road near (${near.toFixed(1)} m)`;
}

test("7th round: every building the buildings mission points at has a clear run-up lane to a wall (both maps, 6 seeds each)", () => {
  for (const map of ["downtown", "port"])
    for (let seed = 1; seed <= 6; seed++) {
      const s = make(map, seed);
      const m = force(s, "buildings");
      assert.ok(m, `${map} ${seed}: the mission is offered`);
      const seen = new Set();
      // The marker from points all over the map (the car moved about).
      const spots = s.navigation.nodes.filter((n) => !n.level && !n.foot).filter((_, i) => i % 9 === 0);
      for (const q of spots) {
        Object.assign(s.player, { x: q.x, z: q.z, vx: 0, vz: 0 });
        m.inst.focus = null;
        const mk = m.def.markers(s, s.chaosRun, m.inst)[0];
        if (!mk) continue;
        const b = s.layout.buildings.find((x) => x.x === mk.x && x.z === mk.z);
        assert.ok(b, "the marker is on a building");
        if (seen.has(b)) continue;
        seen.add(b);
        const faces = buildingAccess(s, b);
        assert.ok(faces.length > 0, `${map} ${seed}: building at ${b.x.toFixed(1)},${b.z.toFixed(1)} has a rammable face`);
        const why = faces.map((f) => laneOk(s, b, f));
        assert.ok(why.some((w) => w === null), `${map} ${seed}: building at ${b.x.toFixed(1)},${b.z.toFixed(1)}: ${why.join("; ")}`);
      }
      assert.ok(seen.size >= 5, `${map} ${seed}: ${seen.size} different targets`);
    }
});

test("7th round: a building with every wall closed off is never a target; the landmark and rum targets follow the same rule", () => {
  const s = make("downtown", 3);
  const m = force(s, "buildings");
  const p = s.player;
  const near = s.layout.buildings.filter((b) => breakable(b) && accessible(s, b)).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z));
  const b = near.find((q) => Math.hypot(q.x - p.x, q.z - p.z) > 20);
  // Walls round it (a ring of solids 1 m out), as rubble or a fence would.
  const ring = [
    { x: b.x, z: b.z + b.d / 2 + 1.5, w: b.w + 6, d: 1, kind: "test-wall" },
    { x: b.x, z: b.z - b.d / 2 - 1.5, w: b.w + 6, d: 1, kind: "test-wall" },
    { x: b.x + b.w / 2 + 1.5, z: b.z, w: 1, d: b.d + 6, kind: "test-wall" },
    { x: b.x - b.w / 2 - 1.5, z: b.z, w: 1, d: b.d + 6, kind: "test-wall" },
  ];
  s.solids.push(...ring);
  s.update(1 / 60, {});
  for (let k = 0; k < 4 * 60; k++) s.update(1 / 60, {}), (s.police = []);
  assert.equal(buildingAccess(s, b).length, 0, "closed off: no face");
  Object.assign(p, { x: b.x + b.w / 2 + 3, z: b.z, vx: 0, vz: 0 });
  m.inst.focus = null;
  const mk = m.def.markers(s, s.chaosRun, m.inst)[0];
  assert.ok(mk && !(mk.x === b.x && mk.z === b.z), "the marker goes to another building");
  // Landmark / rum warehouse: whatever they pick is rammable.
  for (const [map, id] of [["downtown", "landmark"], ["port", "landmark"], ["port", "rumWarehouse"]])
    for (let seed = 1; seed <= 4; seed++) {
      const t = make(map, seed);
      for (let k = 0; k < 10; k++) {
        const d = chaosMission(id).available(t, t.chaosRun);
        if (d) assert.ok(accessible(t, d.b), `${map} ${seed} ${id}`);
      }
    }
});

test("7th round: the marker stays on its building while the car is right at it", () => {
  for (const map of ["downtown", "port"]) {
    const s = make(map, 4);
    const m = force(s, "buildings");
    const mk = m.def.markers(s, s.chaosRun, m.inst)[0];
    const b = s.layout.buildings.find((x) => x.x === mk.x && x.z === mk.z);
    const f = buildingAccess(s, b)[0];
    // Up its lane to the wall: 10 m, 5 m, touching.
    for (const t of [10, 5, 1.8]) {
      Object.assign(s.player, { x: f.x + f.nx * t, z: f.z + f.nz * t, vx: 0, vz: 0 });
      const q = m.def.markers(s, s.chaosRun, m.inst)[0];
      assert.ok(q && q.x === b.x && q.z === b.z, `${map}: still the same building ${t} m from its wall`);
    }
  }
});

test("7th round: building hit counts and the hit rule are unchanged (no destruction retune)", () => {
  assert.equal(DESTRUCTION.min, 9);
  assert.equal(DESTRUCTION.small, 60);
  assert.equal(DESTRUCTION.mid, 90);
  assert.equal(DESTRUCTION.landmark, 4);
  assert.equal(buildingHits({ w: 7, d: 7, h: 7 }), 2);
  assert.equal(buildingHits({ w: 8.6, d: 8.6, h: 10.5 }), 3);
  assert.equal(buildingHits({ w: 10, d: 12, h: 20 }), 4);
  assert.equal(buildingHits({ w: 6, d: 6, h: 11, monument: true }), 4);
});
