// V2.0 PORT CITY expansion: the wider mainland and its outer ring road,
// the mini passages, two ways onto every ship, the police at chokepoints
// (gangways, the pier, ramps), wrecks on the right level in their routes,
// and DOWNTOWN left exactly as it was.
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { generatePort, PORT, PORT_FRAME } from "../src/world/port.js";
import { generateCity } from "../src/world/citygen.js";
import { mapGenerator } from "../src/world/maps.js";
import { reachGrid } from "../src/world/reach.js";
import { passageReport, PASSAGE } from "../src/world/passages.js";
import { Simulation } from "../src/game/simulation.js";
import { CONFIG } from "../src/game/config.js";
import { steerPolice } from "../src/game/police.js";
import { findChokepoints, chokeTraffic, chokeGate, nearChoke } from "../src/game/chokepoints.js";
import { random } from "../scripts/autoplay.js";

const SEEDS = [1, 2, 3, 4, 5];
const RADII = { mini: 0.69, standard: CONFIG.radius, armored: 1.2, police: CONFIG.policeRadius };
const make = (seed, opts = {}) =>
  new Simulation(mapGenerator(seed, opts.map || "port"), { mission: "cityChaos", vehicle: "starter", city: true, cityProfile: "mobile", cityGenerator: mapGenerator, random: random(seed), seed, stageMap: opts.map || "port", destroyer: false, helicopter: false, ...opts });

// Before the expansion (commit 5e75853, seeds 1-5): the mainland was 216 x
// 104 m = 22,464 m2, of it 19,324-19,405 m2 a car could drive on.
const BEFORE = { ground: 22464, usable: 19405 };

test("expansion: the mainland grew by 35-45% (65-70% of DOWNTOWN's footprint); usable driving area grew with it", () => {
  for (const seed of SEEDS) {
    const L = generatePort(seed);
    const ground = (L.ground.x1 - L.ground.x0) * (L.ground.z1 - L.ground.z0);
    assert.ok(ground >= BEFORE.ground * 1.35 && ground <= BEFORE.ground * 1.45, `seed ${seed}: ground ${ground} m2 (+${((ground / BEFORE.ground - 1) * 100).toFixed(1)}%)`);
    const share = ground / (2 * 108) ** 2;
    assert.ok(share >= 0.65 && share <= 0.7, `seed ${seed}: ${(share * 100).toFixed(1)}% of downtown`);
    // The ships and the harbour keep their size (the frame widened instead).
    for (const s of L.ships) assert.ok(4 * s.len * s.beam >= 2 * 64 * 20, "ship decks as big as before");
    const g = reachGrid(L, CONFIG.radius);
    assert.ok(g.area > BEFORE.usable * 1.25, `seed ${seed}: ${g.area.toFixed(0)} m2 reachable by a car`);
  }
});

test("expansion: a wide outer ring road on both town edges, joined to the quay roads; nothing parked or standing on it", () => {
  for (const seed of SEEDS) {
    const L = generatePort(seed);
    const ring = L.graph.edges.filter((e) => e.kind === "road" && e.width >= PORT_FRAME.ringWidth - 0.01 && e.pts.every((p) => Math.abs(Math.abs(p.x) - PORT_FRAME.ring) < 0.5));
    for (const side of [-1, 1]) {
      const zs = ring.filter((e) => Math.sign(e.pts[0].x) === side).flatMap((e) => e.pts.map((p) => p.z));
      // (Quay to quay: from one quay road to the other - a quay road that
      // carries the viaduct sits 3 m inland, its outer kerb unmoved.)
      const qz = L.graph.edges.filter((e) => e.quay).map((e) => e.pts[0].z);
      assert.ok(Math.min(...qz) <= -PORT.quayRoad + 3 && Math.max(...qz) >= PORT.quayRoad - 3, `seed ${seed}: quay roads ${Math.min(...qz)}..${Math.max(...qz)}`);
      assert.ok(zs.length && Math.min(...zs) <= Math.min(...qz) + 0.5 && Math.max(...zs) >= Math.max(...qz) - 0.5, `seed ${seed}: ring road x=${side * PORT_FRAME.ring} runs quay to quay`);
    }
    // Low obstacle density: no parked car, prop or tree on the ring's lanes.
    const lane = (q) => Math.abs(Math.abs(q.x) - PORT_FRAME.ring) < PORT_FRAME.ringWidth / 2 - 0.5 && Math.abs(q.z) < PORT.quayRoad - 8;
    const onRing = [...L.obstacles, ...(L.trees || []), ...(L.parked || [])].filter(lane);
    assert.deepEqual(onRing.map((q) => `${q.kind}@${q.x.toFixed(0)},${q.z.toFixed(0)}`), [], `seed ${seed}`);
    // Reachable all along at speed: a standard car's grid is open every 4 m.
    const g = reachGrid(L, CONFIG.radius);
    for (const side of [-1, 1]) for (let z = -PORT.quayRoad + 4; z <= PORT.quayRoad - 4; z += 4) assert.ok(g.reaches(side * PORT_FRAME.ring, z, 2), `seed ${seed}: ring open at ${side * PORT_FRAME.ring},${z}`);
  }
});

test("passages: mini passages in the houses, the market, a warehouse, the shipyard and the distillery; each open to the mini, shut to every other car by its width alone, and joined at both ends", () => {
  const kinds = new Set();
  for (const seed of SEEDS) {
    const L = generatePort(seed);
    const rep = passageReport(L);
    assert.ok(rep.length >= 8, `seed ${seed}: ${rep.length} passages`);
    for (const r of rep) {
      kinds.add(r.kind);
      assert.ok(r.mini, `seed ${seed} #${r.id} ${r.kind}: the mini gets through`);
      assert.ok(r.shut, `seed ${seed} #${r.id} ${r.kind}: a standard car cannot`);
      assert.ok(r.both, `seed ${seed} #${r.id} ${r.kind}: not a dead end`);
    }
    for (const q of L.miniPassages) assert.ok(Math.abs(q.width - PASSAGE.width) < 0.01, "1.9 m wall to wall");
    // (Nothing invisible: no filler solid stands in any passage.)
  }
  for (const k of ["houses", "market", "warehouse", "shipyard", "distillery"]) assert.ok(kinds.has(k), `a ${k} passage`);
});

test("ships: two gangways each, 9 m clear (two cars pass), straight off a cross street; every class reaches every deck, still with one gangway shut or a wreck on one", () => {
  for (const seed of SEEDS) {
    const L = generatePort(seed);
    for (const ship of L.ships) {
      const ways = L.mounds.filter((m) => m.ramp && m.ship === ship.id);
      assert.equal(ways.length, 2, `seed ${seed} ship ${ship.id}: two gangways`);
      assert.ok(Math.abs(ways[0].x - ways[1].x) > 20, "at the two ends of the ship (independent)");
      for (const m of ways) {
        assert.ok(2 * m.w >= 2 * 2 * CONFIG.policeRadius + 1, `${2 * m.w} m: two police cars side by side`);
        // A straight run onto it: a road node on its axis on the quay side.
        assert.ok(L.graph.nodes.some((n) => Math.abs(n.x - m.x) < 0.5 && Math.abs(n.z) < Math.abs(m.z)), `gangway x=${m.x} meets a road straight on`);
      }
      const deck = { x: ship.x, z: ship.z };
      for (const [cls, r] of Object.entries(RADII)) {
        assert.ok(reachGrid(L, r).reaches(deck.x, deck.z, 3), `seed ${seed} ${ship.id}: ${cls} reaches the deck`);
        for (const m of ways) {
          const plug = { x: m.x, z: m.z, w: 2 * m.w + 3, d: 0.8 };
          assert.ok(reachGrid(L, r, { block: [plug] }).reaches(deck.x, deck.z, 3), `seed ${seed} ${ship.id}: ${cls} with gangway x=${m.x} shut`);
        }
      }
      // A wreck lying on one side of a gangway: the other side is still a
      // way past it for a standard car.
      const m = ways[0];
      const wreck = { x: m.x + 2.2, z: m.z, w: 2.2, d: 4.4, kind: "wreck" };
      assert.ok(reachGrid(L, CONFIG.radius, { block: [wreck, { x: ways[1].x, z: ways[1].z, w: 2 * ways[1].w + 3, d: 0.8 }] }).reaches(deck.x, deck.z, 3), `seed ${seed} ${ship.id}: past a wreck on the only open gangway`);
    }
  }
});

test("chokepoints: gangways, the pier and the viaduct ramps are found; police give way at a mouth, wait while one is full or a car comes the other way", () => {
  const s = make(1);
  s.start();
  const kinds = s.chokes.map((c) => c.kind);
  assert.equal(kinds.filter((k) => k === "gangway").length, 4);
  // (One mouth per lighthouse pier: seed 1 has a second pier since the
  // environment pass.)
  assert.equal(kinds.filter((k) => k === "pier").length, 1 + (s.layout.piers?.length || 0));
  assert.equal(s.layout.lighthouses.length, 1 + (s.layout.piers?.length || 0));
  assert.equal(kinds.filter((k) => k === "ramp").length, 2);
  for (const c of s.chokes) assert.ok(c.lanes >= 1 && c.capacity >= c.lanes);
  // A synthetic gangway along +z, mouths at z = -10.6 and +10.6.
  const [g] = findChokepoints({ mounds: [{ x: 0, z: 0, ux: 0, uz: 1, len: 8.6, w: 4.5, ramp: true }] });
  const car = (id, x, z, vz) => ({ id, state: "active", x, z, vx: 0, vz, angle: vz > 0 ? Math.PI : 0, level: 0 });
  const player = { x: 0, z: 40 };
  // Two converging on the south mouth: the farther one gives way.
  const a = car(0, 0, -12, 12), b = car(1, 2, -17, 14);
  let t = chokeTraffic([g], [a, b]);
  assert.equal(chokeGate(a, [g], t, player), null, "the nearer car goes");
  const gb = chokeGate(b, [g], t, player);
  assert.ok(gb && gb.why === "yield" && gb.cap < 14, "the other yields");
  // Full: four going the same way on it already.
  const inside = [0, 1, 2, 3].map((k) => car(10 + k, k % 2 ? 2 : -2, -6 + k * 4, 10));
  t = chokeTraffic([g], [a, ...inside]);
  assert.equal(chokeGate(a, [g], t, player)?.why, "full");
  // Oncoming through it (the player is not on it): wait at the mouth.
  t = chokeTraffic([g], [a, car(20, 0, 2, -10)]);
  assert.equal(chokeGate(a, [g], t, player)?.why, "oncoming");
});

test("chokepoints: reinforcements never spawn on or beside a gangway, the pier or a ramp; heavy pursuit through the port leaves no long jam at one", () => {
  for (const seed of [1, 3]) {
    const s = make(seed);
    s.start();
    const drive = [];
    // Laps of the quay roads and the ring (heavy pursuit builds up).
    const R = PORT_FRAME.ring, Q = PORT.quayRoad;
    const loop = [[R, Q], [R, -Q], [-R, -Q], [-R, Q]];
    let i = 0;
    for (let f = 0; f < 60 * 70; f++) {
      const p = s.player, t = { x: loop[i % 4][0], z: loop[i % 4][1] };
      if (Math.hypot(t.x - p.x, t.z - p.z) < 10) i++;
      const d = Math.atan2(-(t.x - p.x), -(t.z - p.z)) - p.angle;
      const e = Math.atan2(Math.sin(d), Math.cos(d));
      s.arrest = 0;
      s.update(1 / 60, { left: e > 0.03, right: e < -0.03 });
      s.health = s.hp = s.maxHp;
      s.result = null;
      drive.push(s.police.filter((c) => c.state === "active").length);
    }
    for (const e of s.spawnEvents) assert.ok(!s.chokes.some((c) => nearChoke(c, e)), `seed ${seed}: ${e.kind} at ${e.x.toFixed(0)},${e.z.toFixed(0)}`);
    assert.ok(Math.max(...drive) >= 4, "a real pursuit");
    // No officer queued for more than 8 s straight at one mouth.
    for (const c of s.police) assert.ok(!(c.chokeWait > 8), `seed ${seed}: car ${c.id} waited ${c.chokeWait}`);
  }
});

test("police unstick: a car with no headway for 2.5 s backs off (its own driving, no teleport) and plans again round the spot", () => {
  // A wall right ahead (+z blocked), the way back clear.
  const nav = {
    revision: 0,
    bound: 150,
    allowed: () => true,
    clear: (a, b) => (b.z ?? a.z) <= a.z + 0.01,
    nearest: () => ({ id: 1 }),
    findPath: (c, goal, r, avoid) => ((nav.lastAvoid = avoid), [{ x: c.x, z: c.z + 20 }, { x: goal.x, z: goal.z }]),
  };
  const c = { id: 1, state: "active", x: 0, z: 0, vx: 0, vz: 0, angle: Math.PI, speed: 22, effectiveSpeed: 22, health: 100 };
  const player = { x: 0, z: 60, vx: 0, vz: 0, angle: 0, netSpeed: 0 };
  let elapsed = 0, maxStep = 0, prev = { x: 0, z: 0 }, backed = false;
  for (let f = 0; f < 60 * 5; f++) {
    elapsed += 1 / 60;
    steerPolice(c, 0, player, 1 / 60, nav, [c], elapsed);
    c.x += c.vx / 60;
    c.z += c.vz / 60;
    maxStep = Math.max(maxStep, Math.hypot(c.x - prev.x, c.z - prev.z));
    prev = { x: c.x, z: c.z };
    if (c.unstickUntil > elapsed && c.vz < -1) backed = true;
  }
  assert.ok(c.unsticks >= 1, "unstuck");
  assert.ok(backed, "reversed away from the wall");
  assert.ok(maxStep < 0.6, "moved by driving only");
  assert.ok(Array.isArray(nav.lastAvoid) && nav.lastAvoid.some((a) => a.radius === 5), "the stuck spot penalised in the next plan");
});

test("wrecks on the right level: a wreck on an elevated deck is in the way of routes up there (not below); one on one side leaves a way past; CLEAR re-opens it", () => {
  // (Map diversity: not every city has an elevated road, and some are
  // curved; the first seed from 2 up with a straight one - the points
  // below are measured along a straight deck.)
  let seed = 2;
  while (!generateCity(seed).overpasses.some((o) => !o.curved)) seed++;
  const s = make(seed, { map: "downtown" });
  s.start();
  const op = s.overpasses.find((o) => !o.curved);
  const a = op.pts[0], b = op.pts.at(-1), L = Math.hypot(b.x - a.x, b.z - a.z), ux = (b.x - a.x) / L, uz = (b.z - a.z) / L;
  const at = (t, lat = 0) => ({ x: a.x + ux * t - uz * lat, z: a.z + uz * t + ux * lat, level: 1, op: op.id });
  const p0 = at(L / 2 - 14), p1 = at(L / 2 + 14);
  const nav = s.navigation;
  assert.ok(nav.clear(p0, p1), "an open deck");
  // Across the whole deck.
  const across = { ...at(L / 2), w: Math.abs(uz) > 0.5 ? op.W + 1 : 4.4, d: Math.abs(uz) > 0.5 ? 4.4 : op.W + 1, kind: "wreck", level: 1, op: op.id, solid: true };
  s.wrecks.push(across);
  s.refreshNavigation();
  assert.equal(nav.deckWrecks.length, 1);
  assert.equal(nav.clear(p0, p1), false, "the deck is shut up there");
  assert.ok(!s.solids.includes(across), "not a solid on the ground");
  const r = nav.findPath(p0, p1);
  assert.ok(!r.length || r.some((q) => !q.level), "no way along the deck past it");
  // On one side only: lane nodes beside it make a way.
  across.solid = false;
  const side = { ...at(L / 2, op.W / 2 - 1.2), w: 2.2, d: 2.2, kind: "wreck", level: 1, op: op.id, solid: true };
  s.wrecks.push(side);
  s.refreshNavigation();
  const r2 = nav.findPath(p0, p1);
  assert.ok(r2.length >= 2 && r2.every((q) => q.level === 1), "past it on the deck");
  // CLEAR (wrecks no longer solid): back to the plain deck.
  side.solid = false;
  s.refreshNavigation();
  assert.equal(nav.deckWrecks.length, 0);
  assert.ok(nav.clear(p0, p1));
});

test("DOWNTOWN: a seed always makes the same layout (reproducible), and every seed its own (seeds 1-8)", () => {
  // (The PORT expansion left DOWNTOWN as it was; the map diversity pass
  // then changed DOWNTOWN on purpose: every run a new structure. So the
  // hashes pinned at commit 5e75853 no longer hold; what must hold is that
  // a seed reproduces its layout exactly and that seeds differ.)
  const hash = (seed) => {
    const L = generateCity(seed);
    const j = JSON.stringify({ b: L.buildings, o: L.obstacles, g: L.graph, p: L.miniPassages, r: L.raster?.half, t: L.trees, e: L.exits });
    return createHash("sha1").update(j).digest("hex").slice(0, 12);
  };
  const a = [1, 2, 3, 4, 5, 6, 7, 8].map(hash), b = [1, 2, 3, 4, 5, 6, 7, 8].map(hash);
  assert.deepEqual(a, b, "the same seed, the same layout");
  assert.equal(new Set(a).size, 8, "each seed its own layout");
  // Downtown passages: mini only, by width alone (no filler solid).
  for (const seed of [1, 2, 3]) for (const r of passageReport(generateCity(seed))) assert.ok(r.mini && r.shut && r.both, `downtown ${seed} #${r.id}`);
});
