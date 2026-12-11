// V2.0 performance: police route checks over a pile of wrecks. The solid
// grid, the cached node spots and the heap in nearest() are pure speed-ups:
// every answer must be the one the plain scans give.
import test from "node:test";
import assert from "node:assert/strict";
import { Simulation } from "../src/game/simulation.js";
import { mapGenerator } from "../src/world/maps.js";
import { random } from "../scripts/autoplay.js";
import { addWreck } from "../src/game/wrecks.js";
import { clearSegment, distance } from "../src/game/navigation.js";
import { CONFIG } from "../src/game/config.js";

function withWrecks(map, n) {
  const s = new Simulation(mapGenerator(3, map), { mission: "cityChaos", city: true, cityProfile: "mobile", cityGenerator: mapGenerator, random: random(3), seed: 3, stageMap: map, vehicle: "starter" });
  s.start();
  const rnd = random(11);
  const nodes = s.navigation.nodes.filter((q) => !q.level);
  for (let i = 0; i < n; i++) {
    const o = nodes[Math.floor(rnd() * nodes.length)];
    const w = addWreck(s, { x: o.x + (rnd() - 0.5) * 10, z: o.z + (rnd() - 0.5) * 10, angle: rnd() * 6.28, level: 0 });
    w.born = s.elapsed - 2;
    w.solid = true;
  }
  s.refreshNavigation();
  return { s, rnd };
}

// The original nearest(): sort every node, test in order.
function nearestRef(nav, point, visibleFrom = null, radius = CONFIG.policeRadius - 0.02) {
  const level = point.level || 0;
  const gy = nav.ground ? nav.ground(point.x, point.z) : 0;
  const list = nav.nodes
    .filter((n) => !n.dead && (n.level || 0) === level)
    .map((n) => ({ n, d: distance(n, point) + (nav.ground && Math.abs(nav.ground(n.x, n.z) - gy) > 3 ? 400 : 0) }))
    .sort((a, b) => a.d - b.d);
  for (const { n } of list) if (nav.clearUncached(n, n) && (!visibleFrom || nav.clearUncached(visibleFrom, n, radius))) return n;
  return null;
}

for (const map of ["downtown", "port"])
  test(`navigation speed-ups give the plain answers (${map}, 150 wrecks)`, () => {
    const { s, rnd } = withWrecks(map, 150);
    const nav = s.navigation;
    const span = nav.bound || 106;
    const pt = () => ({ x: (rnd() * 2 - 1) * span, z: (rnd() * 2 - 1) * span });
    // Segment checks (short links, long sight lines, spots) at the radii
    // the game uses.
    for (let i = 0; i < 3000; i++) {
      const a = pt(), b = i % 5 === 0 ? a : i % 2 ? pt() : { x: a.x + (rnd() - 0.5) * 30, z: a.z + (rnd() - 0.5) * 30 };
      for (const r of [undefined, CONFIG.policeRadius - 0.02, 0.7]) {
        // (clear() also keeps to the map: both ends inside its bounds.)
        const want = nav.allowed(a) && nav.allowed(b) && (!nav.ground || nav.level(a, b)) && clearSegment(a, b, nav.solids, r ?? CONFIG.policeRadius + 0.25);
        assert.equal(nav.clear(a, b, r), want, JSON.stringify({ a, b, r }));
      }
    }
    // nearest(), with and without a line of sight.
    for (let i = 0; i < 150; i++) {
      const p = pt();
      assert.equal(nav.nearest(p), nearestRef(nav, p));
      assert.equal(nav.nearest(p, p, 0.7), nearestRef(nav, p, p, 0.7));
    }
    // A wreck shoved aside: route checks see it where it lies now.
    const w = s.wrecks.find((q) => q.solid);
    const from = { x: w.x + 12, z: w.z }, to = { x: w.x - 12, z: w.z };
    w.z += 40;
    s.navigation.solidsMoved();
    assert.equal(nav.clear(from, to), nav.allowed(from) && nav.allowed(to) && clearSegment(from, to, nav.solids));
    assert.equal(nav.clear({ x: w.x, z: w.z }, { x: w.x, z: w.z }), false, "found at its new place");
  });

test("a run with wrecks drives the same as before: the bypass graph and police routes", () => {
  const { s } = withWrecks("downtown", 60);
  const nav = s.navigation;
  // Every wreck corner node links to the nearest clear nodes (at most 12,
  // within 28 m), nearest first - as the full sort-and-filter made them.
  const base = nav.baseNodeCount;
  for (const n of nav.nodes.slice(base)) {
    if (n.level) continue;
    const before = nav.nodes.slice(0, n.id);
    const want = before
      .map((o) => ({ o, d: distance(n, o) }))
      .filter((v) => v.d < 28)
      .sort((a, b) => a.d - b.d)
      .filter((v) => nav.clearUncached(n, v.o))
      .slice(0, 12)
      .map((v) => v.o.id);
    const got = n.neighbors.filter((id) => id < n.id);
    assert.deepEqual(got.slice(0, want.length), want);
  }
});
