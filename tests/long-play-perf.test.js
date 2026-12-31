// V2.0 4th round: long CHAOS play. The route search (heap A*, cached link
// checks), the node grid behind nearest() and the early out in
// resolveBuilding() are pure speed-ups: every answer must be the one the
// plain code gives. And a long run with wrecks piling up keeps its
// bookkeeping bounded (only the wrecks themselves, by design, stay).
import test from "node:test";
import assert from "node:assert/strict";
import { Simulation } from "../src/game/simulation.js";
import { mapGenerator } from "../src/world/maps.js";
import { random } from "../scripts/autoplay.js";
import { addWreck } from "../src/game/wrecks.js";
import { distance, RoadNavigation } from "../src/game/navigation.js";
import { resolveBuilding } from "../src/world/layout.js";
import { CHAOS_MISSIONS } from "../src/game/chaos-missions.js";
import { startMission } from "../src/game/chaos-run.js";

function withWrecks(map, n, mission = "cityChaos") {
  const s = new Simulation(mapGenerator(3, map), { mission, city: true, cityProfile: "mobile", cityGenerator: mapGenerator, random: random(3), seed: 3, stageMap: map, vehicle: "starter" });
  s.start();
  const rnd = random(17);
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

// The search as it was: the open list a Set scanned for the lowest f (the
// first added on a tie), every link checked with clearUncached().
function searchRef(nav, from, to, avoid = null) {
  const avoids = !avoid ? [] : Array.isArray(avoid) ? avoid : [avoid];
  const segD = (a, b, p) => {
    const vx = b.x - a.x, vz = b.z - a.z, len2 = vx * vx + vz * vz || 1;
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * vx + (p.z - a.z) * vz) / len2));
    return Math.hypot(a.x + vx * t - p.x, a.z + vz * t - p.z);
  };
  const open = new Set([from.id]), came = new Map(), g = new Map([[from.id, 0]]);
  const h = (n) => distance(n, to);
  while (open.size) {
    let id = -1, best = Infinity;
    for (const c of open) {
      const f = g.get(c) + h(nav.nodes[c]);
      if (f < best) (best = f), (id = c);
    }
    if (id === to.id) {
      const path = [to];
      while (came.has(id)) path.push(nav.nodes[(id = came.get(id))]);
      return path.reverse().map((n) => (n.level || n.foot ? { x: n.x, z: n.z, level: n.level || 0, op: n.op, foot: n.foot } : { x: n.x, z: n.z }));
    }
    open.delete(id);
    for (const next of nav.nodes[id].neighbors) {
      const a = nav.nodes[id], node = nav.nodes[next];
      if (a.dead || node.dead || !nav.clearUncached(a, node)) continue;
      let extra = 0;
      for (const v of avoids) if (v.segment ? segD(a, node, v) < v.radius : next !== to.id && distance(node, v) < v.radius) extra += v.penalty;
      const cost = g.get(id) + distance(a, node) + extra;
      if (cost < (g.get(next) ?? Infinity)) {
        came.set(next, id);
        g.set(next, cost);
        open.add(next);
      }
    }
  }
  return [];
}

for (const map of ["downtown", "port"])
  test(`route search: the same routes as the plain A* (${map}, 250 wrecks, with avoid spots)`, () => {
    const { s, rnd } = withWrecks(map, 250);
    const nav = s.navigation;
    const live = nav.nodes.filter((n) => !n.dead);
    let found = 0;
    for (let i = 0; i < 300; i++) {
      const a = live[Math.floor(rnd() * live.length)], b = live[Math.floor(rnd() * live.length)];
      const avoid = i % 3 === 0 ? { x: b.x + 5, z: b.z, radius: 16, penalty: 70 } : i % 3 === 1 ? [{ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, radius: 12, penalty: 40, segment: true }] : null;
      // (Fresh unreachable memo each time: the reference has none.)
      nav.unreachable = null;
      const got = nav.search(a, b, avoid);
      assert.deepEqual(got, searchRef(nav, a, b, avoid), `${a.id} -> ${b.id}`);
      if (got.length) found++;
    }
    assert.ok(found > 100, "most pairs are connected");
    // After the solids change (a new wreck) and after one is shoved (no
    // new list): the cached link answers follow.
    const w = addWreck(s, { x: live[10].x, z: live[10].z, angle: 0.3, level: 0 });
    w.born = s.elapsed - 2;
    w.solid = true;
    s.refreshNavigation();
    const moved = s.wrecks[3];
    moved.x += 6;
    nav.solidsMoved();
    const live2 = nav.nodes.filter((n) => !n.dead);
    for (let i = 0; i < 80; i++) {
      const a = live2[Math.floor(rnd() * live2.length)], b = live2[Math.floor(rnd() * live2.length)];
      nav.unreachable = null;
      assert.deepEqual(nav.search(a, b), searchRef(nav, a, b));
    }
  });

test("route search on the plain 10 m grid (ties everywhere): the scan's tie order is kept", () => {
  const nav = new RoadNavigation([{ x: 15, z: 15, w: 8, d: 8 }, { x: -45, z: 30, w: 12, d: 6 }]);
  const rnd = random(23);
  let differentRoutes = 0;
  for (let i = 0; i < 400; i++) {
    const a = nav.nodes[Math.floor(rnd() * nav.nodes.length)], b = nav.nodes[Math.floor(rnd() * nav.nodes.length)];
    const got = nav.search(a, b);
    assert.deepEqual(got, searchRef(nav, a, b));
    if (got.length > 3) differentRoutes++;
  }
  assert.ok(differentRoutes > 100);
});

test("nearest(): the grid gives the plain scan's node, near the map and far off it", () => {
  const { s, rnd } = withWrecks("port", 200);
  const nav = s.navigation;
  const span = (nav.bound || 106) + 60;
  for (let i = 0; i < 400; i++) {
    const p = { x: (rnd() * 2 - 1) * span, z: (rnd() * 2 - 1) * span, level: i % 17 === 0 ? 1 : 0 };
    assert.equal(nav.nearest(p), nav.nearestScan(p));
    assert.equal(nav.nearest(p, p, 0.7), nav.nearestScan(p, p, 0.7));
  }
  // A node exactly between two others (equal distances): node order wins.
  const n = nav.nodes.find((q) => !q.level && !q.dead);
  assert.equal(nav.nearest({ x: n.x, z: n.z }), nav.nearestScan({ x: n.x, z: n.z }));
  assert.equal(nav.nearest({ x: 3000, z: 3000 }), nav.nearestScan({ x: 3000, z: 3000 }));
});

test("resolveBuilding(): the early out changes no answer and no push", () => {
  // The test without the early out (the original body).
  const ref = (body, box, radius) => {
    const nx = Math.max(box.x - box.w / 2, Math.min(body.x, box.x + box.w / 2));
    const nz = Math.max(box.z - box.d / 2, Math.min(body.z, box.z + box.d / 2));
    let dx = body.x - nx, dz = body.z - nz;
    const dist = Math.hypot(dx, dz);
    if (dist >= radius) return false;
    if (dist === 0) {
      const sides = [
        { v: body.x - (box.x - box.w / 2), x: -1, z: 0 },
        { v: box.x + box.w / 2 - body.x, x: 1, z: 0 },
        { v: body.z - (box.z - box.d / 2), x: 0, z: -1 },
        { v: box.z + box.d / 2 - body.z, x: 0, z: 1 },
      ].sort((a, b) => a.v - b.v);
      body.x += sides[0].x * (sides[0].v + radius);
      body.z += sides[0].z * (sides[0].v + radius);
    } else {
      body.x += (dx / dist) * (radius - dist);
      body.z += (dz / dist) * (radius - dist);
    }
    return true;
  };
  const rnd = random(5);
  for (let i = 0; i < 20000; i++) {
    const box = { x: (rnd() - 0.5) * 200, z: (rnd() - 0.5) * 200, w: 0.5 + rnd() * 8, d: 0.5 + rnd() * 8 };
    const r = [1, 1.25, 0.95, 2.6][i % 4];
    // Bodies around the box, many right at the edge of reach.
    const edge = i % 2 ? box.w / 2 + r + (rnd() - 0.5) * 1e-5 : (rnd() - 0.5) * (box.w + 2 * r + 4);
    const a = { x: box.x + (i % 4 < 2 ? edge : -edge), z: box.z + (rnd() - 0.5) * (box.d + 2 * r + 2) };
    const b = { ...a };
    assert.equal(resolveBuilding(a, box, r), ref(b, box, r));
    assert.equal(a.x, b.x);
    assert.equal(a.z, b.z);
  }
});

test("a long CHAOS run: wrecks pile up, the bookkeeping stays bounded", () => {
  let seedR = 4242;
  const realRandom = Math.random;
  Math.random = () => ((seedR = (Math.imul(seedR, 1664525) + 1013904223) >>> 0) / 4294967296);
  try {
    const s = new Simulation(mapGenerator(3, "downtown"), { mission: "chaosMode", city: true, cityProfile: "pc", cityGenerator: mapGenerator, random: random(3), seed: 3, stageMap: "downtown", vehicle: "starter" });
    s.start();
    let mi = 0;
    // 170 s of game time: two police cars blown up every 3 s, a mission
    // forced every 20 s, the car kept alive and driving.
    // (12th round: 150 s before - WANTED 1 now calls a car every 5 s, not
    // every 4, and blasts the player did not make raise less heat, so the
    // same pile of 60 wrecks takes a little longer.)
    for (let i = 1; i <= 10200; i++) {
      const p = s.player;
      if (i % 180 === 0) for (const c of s.police.filter((q) => q.state === "active").slice(0, 2)) s.explodePolice(c);
      if (i % 1200 === 0) {
        const run = s.chaosRun, def = CHAOS_MISSIONS[mi++ % CHAOS_MISSIONS.length], data = def.available(s, run);
        if (data) {
          run.current?.def.stop?.(s, run, run.current.inst);
          run.current = null;
          startMission(s, run, def, data);
        }
      }
      const ph = Math.floor(i / 90) % 4;
      s.update(1 / 60, { up: true, left: ph === 0, right: ph === 2 });
      if (s.result) s.result = null;
      if (s.hp < s.maxHp * 0.5) s.hp = s.maxHp;
      s.arrest = 0;
      void p;
    }
    const nav = s.navigation;
    assert.ok(s.wrecks.length >= 60, `wrecks kept: ${s.wrecks.length}`);
    assert.ok(s.wrecks.every((w) => w.solid || w.flattened || s.elapsed - w.born < 1), "every wreck stays (and collides)");
    assert.ok(s.events.length <= 64);
    assert.ok(s.chaosRun.history.length <= 200);
    assert.ok(s.chaos.feed.length <= 6);
    // Route nodes: the graph's own plus at most four per wreck corner and
    // one per hole (never piling up from one refresh to the next).
    const solidWrecks = nav.solids.filter((b) => b.kind === "wreck").length;
    assert.ok(nav.nodes.length <= nav.baseNodeCount + 4 * solidWrecks + (nav.holes?.length || 0) + 6 * (nav.deckWrecks?.length || 0));
    // The link cache holds at most one answer per link of the graph now.
    const links = nav.nodes.reduce((k, n) => k + n.neighbors.length, 0);
    assert.ok(!nav.linkClear || nav.linkClear.ok.size <= links);
    assert.ok(!nav.unreachable || nav.unreachable.size <= nav.nodes.length);
  } finally {
    Math.random = realRandom;
  }
});

test("a refresh with nothing changed keeps the bypass graph; any change rebuilds it as from scratch", () => {
  const { s } = withWrecks("downtown", 120);
  const nav = s.navigation;
  const graph = () => JSON.stringify(nav.nodes.map((n) => [n.id, n.x, n.z, n.neighbors, !!n.dead]));
  const rebuilt = () => {
    nav.builtFor = null; // (forces the full strip and build)
    s.refreshNavigation();
    return graph();
  };
  const before = graph(), rev = nav.revision;
  s.refreshNavigation(); // a police car going up: its wreck not solid yet
  assert.equal(graph(), before);
  assert.equal(nav.revision, rev + 1, "still a new revision (routes replanned as before)");
  assert.equal(rebuilt(), before);
  // A wreck shoved, one added, a hole in a wall: each one rebuilds.
  const w = s.wrecks[5];
  w.x += 3;
  nav.solidsMoved();
  s.refreshNavigation();
  const shoved = graph();
  assert.equal(rebuilt(), shoved);
  const n = addWreck(s, { x: s.wrecks[9].x + 6, z: s.wrecks[9].z, angle: 1, level: 0 });
  n.born = s.elapsed - 2;
  n.solid = true;
  s.refreshNavigation();
  const added = graph();
  assert.notEqual(added, shoved);
  assert.equal(rebuilt(), added);
  nav.holes = [{ x: s.wrecks[2].x + 4, z: s.wrecks[2].z }];
  s.refreshNavigation();
  const holed = graph();
  assert.equal(rebuilt(), holed);
});

test("explosions up on a deck once the flying-chunk pool is full: no error, the pushed-out chunks land as debris", async () => {
  const THREE = await import("three");
  const { ExplosionEffects } = await import("../src/render/explosions.js");
  const scene = new THREE.Scene();
  const fx = new ExplosionEffects(scene);
  // Many blasts at once on the ground fill the chunk pool (500)...
  let id = 0;
  const events = [];
  for (let i = 0; i < 60; i++) events.push({ id: ++id, type: "explosion", x: i * 3, z: 0, time: 0, delay: 0, chainDepth: 2, cause: "gas" });
  fx.update(events, 0.01);
  assert.equal(fx.chunks.items.length, fx.chunks.capacity, "pool full");
  const debris = fx.debris.total;
  // ...then blasts on a raised surface (a ship's deck, the elevated road).
  for (let i = 0; i < 10; i++) events.push({ id: ++id, type: "explosion", x: i * 3, z: 20, y: 6.5, time: 0.02, delay: 0, chainDepth: 1, cause: "police" });
  assert.doesNotThrow(() => fx.update(events, 0.03));
  assert.ok(fx.debris.total > debris, "chunks pushed out landed in the debris field");
  assert.ok(fx.chunks.items.some((p) => p.y > 5), "the new chunks start up on the deck");
});
