// DESERT MINE (MAP 03), final layout: a western mining settlement on two
// big drivable levels (the town up top, the excavation yards below), three
// natural dirt ramps between them, two MONSTER-only rocky chutes, the
// MINI's crack and adits, railways with short wooden trestles and an ore
// conveyor that come down, the escape with every car.
import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { Simulation } from "../src/game/simulation.js";
import { mapGenerator, MAPS } from "../src/world/maps.js";
import { generateMine, validateMine, MINE } from "../src/world/mine.js";
import { groundHeight } from "../src/game/jumps.js";
import { angleDelta } from "../src/game/config.js";
import { PLAYER_LINEUP } from "../src/game/vehicles.js";
import { MINE_ESCAPE } from "../src/game/missions.js";
import { ADIT } from "../src/game/mine.js";
import { MineRails } from "../src/preview/locations/railways.js";
import { FLYERS } from "../src/preview/locations/furniture.js";
import { HAZARD } from "../src/preview/locations/hazards.js";
import { random } from "../scripts/autoplay.js";

const make = (seed = 3, vehicle = "starter", mission = "mineEscape", extra = {}) => {
  const s = new Simulation(mapGenerator(seed, "mine"), { mission, vehicle, city: true, cityProfile: "mobile", cityGenerator: mapGenerator, random: random(seed), seed, stageMap: "mine", ...extra });
  s.start();
  return s;
};
const quiet = (s) => {
  s.police = [];
  s.destroyer = null;
  s.destroyerDueAt = 1e9;
  s.arrest = 0;
};
const aim = (p, t) => {
  const d = angleDelta(Math.atan2(-(t.x - p.x), -(t.z - p.z)), p.angle);
  return { left: d > 0.04, right: d < -0.04 };
};
const H = (L, x, z) => groundHeight(L.mounds, x, z);
// Drive along points (an autopilot), quiet (no police); the furthest
// point reached and the highest and lowest heights.
function drive(s, pts, seconds = 40, reach = 5) {
  let i = 0, maxY = -Infinity, minY = Infinity;
  for (let f = 0; f < 60 * seconds && i < pts.length; f++) {
    quiet(s);
    const p = s.player;
    while (i < pts.length && Math.hypot(pts[i].x - p.x, pts[i].z - p.z) < reach) i++;
    if (i >= pts.length) break;
    s.update(1 / 60, { up: true, ...aim(p, pts[i]) });
    maxY = Math.max(maxY, p.y || 0);
    minY = Math.min(minY, p.y || 0);
  }
  return { reached: i >= pts.length, i, maxY, minY };
}
const put = (s, p, angle, speed = 0) => Object.assign(s.player, { x: p.x, z: p.z, y: H(s.layout, p.x, p.z), angle, vx: -Math.sin(angle) * speed, vz: -Math.cos(angle) * speed, speed, air: false, vy: 0, jumpVy: 0, onMound: true, lastMound: s.layout.mounds[0] });

test("mine: MAP 03 is two big drivable levels (town up top, excavation below), natural ramps, no road bridges; western buildings, mining kit, railways; valid for many seeds", () => {
  assert.equal(MAPS.mine.ready, true);
  assert.equal(MAPS.mine.slot, "MAP 03");
  for (let seed = 1; seed <= 8; seed++) {
    const L = generateMine(seed);
    assert.ok(validateMine(L).ok, `seed ${seed}: ${validateMine(L).problems}`);
    // Two levels, each with roads and open yards on it.
    const up = L.graph.nodes.filter((n) => n.lvl === "u"), low = L.graph.nodes.filter((n) => n.lvl === "l");
    assert.ok(up.length >= 10 && low.length >= 8, `${up.length} upper, ${low.length} lower junctions`);
    for (const n of up) assert.ok(Math.abs(H(L, n.x, n.z) - MINE.up) < 2.6, `upper junction ${n.id} at ${H(L, n.x, n.z).toFixed(1)}`);
    for (const n of low) assert.ok(Math.abs(H(L, n.x, n.z) - MINE.low) < 2.6, `lower junction ${n.id} at ${H(L, n.x, n.z).toFixed(1)}`);
    assert.ok(L.areas.some((a) => a.lvl === "u") && L.areas.filter((a) => a.lvl === "l").length >= 3);
    // No wooden road bridges: every road is the ground.
    assert.equal(L.overpasses.length, 0);
    // Three ramps down the cliff, gentle; two monster chutes, steep.
    assert.equal(L.ramps.length, 3);
    for (const r of L.ramps) {
      assert.ok(r.top.y - r.foot.y > 6, `${r.name}: ${r.top.y.toFixed(1)} over ${r.foot.y.toFixed(1)}`);
      assert.ok(r.grade < 0.22, `${r.name} grade ${r.grade.toFixed(2)}`);
    }
    assert.equal(L.steepRamps.length, 2);
    for (const q of L.steepRamps) assert.ok(q.slope > 0.45 && q.to - q.from > 6, `chute ${q.slope.toFixed(2)}`);
    // The mini's ways: the crack and two adits from the lower level up.
    assert.equal(L.slots.length, 1);
    assert.equal(L.tunnels.length, 2);
    for (const t of L.tunnels) assert.ok(Math.abs(t.b.y - t.a.y) > 6, "an adit joins the levels");
    // The settlement: western buildings on both levels, standing on pads.
    assert.ok(L.buildings.length >= 18, `${L.buildings.length} buildings`);
    assert.ok(L.buildings.every((b) => b.style === "western"));
    assert.ok(L.buildings.filter((b) => b.level === "upper").length >= 10 && L.buildings.filter((b) => b.level === "lower").length >= 5);
    const kinds = new Set(L.buildings.map((b) => b.wkind));
    for (const k of ["shop", "house", "warehouse"]) assert.ok(kinds.has(k), k);
    for (const b of L.buildings) assert.ok(Math.abs(H(L, b.x, b.z) - b.baseY) < 0.4, `building on its pad (${H(L, b.x, b.z).toFixed(2)} vs ${b.baseY})`);
    // Mining facilities, explosives, loose things, cacti.
    const big = L.features.filter((f) => f.crane).map((f) => f.kind);
    assert.ok(big.includes("headframe") && big.includes("waterTower"), big.join());
    const hz = L.features.flatMap((f) => f.hazards || []);
    assert.ok(hz.length >= 20 && hz.some((h) => h.type === "magazine") && hz.some((h) => h.type === "cart") && hz.some((h) => h.type === "oreCart"), `${hz.length} hazards`);
    const fl = L.features.flatMap((f) => f.flyers || []);
    assert.ok(fl.length >= 200, `${fl.length} loose props`);
    for (const k of ["barrel", "woodCrate", "woodRail", "stall", "sandRock", "woodSign"]) assert.ok(fl.some((f) => f.kind === k), k);
    assert.ok(L.trees.filter((t) => t.cactus).length >= 60);
    // Railways on the ground with short trestles over the washes, an ore
    // conveyor; their bents' legs solid; nothing on a road.
    assert.ok(L.railways.length >= 2);
    const spans = L.railways.flatMap((r) => r.spans);
    assert.ok(spans.length >= 2 && spans.every((sp) => sp.bents.length >= 2 && sp.k1 - sp.k0 <= 14), "short trestles");
    assert.ok(L.conveyor.bents.length >= 4);
    const M = L.roughMap;
    for (const o of L.obstacles.filter((q) => q.kind === "railBent")) assert.ok(M.grid[Math.floor(o.z + M.half) * M.n + Math.floor(o.x + M.half)] !== 1, "no bent on a road");
    for (const e of L.exits) assert.ok(H(L, e.anchor.x, e.anchor.z) > MINE.up - 2, `gate ${e.id} up top`);
    assert.ok(H(L, L.start.x, L.start.z) < MINE.low + 2.5, "start below");
  }
});

test("mine: every car drives up and down every ramp (natural dirt roads between the levels)", () => {
  const L0 = generateMine(3);
  for (const vehicle of PLAYER_LINEUP)
    for (const r of L0.ramps) {
      const s = make(3, vehicle, "cityChaos");
      const e = s.layout.graph.edges.find((q) => q.ramp === r.name);
      const pts = e.pts;
      const up = [...pts].reverse(); // (foot to top)
      put(s, { x: up[0].x, z: up[0].z }, Math.atan2(-(up[1].x - up[0].x), -(up[1].z - up[0].z)));
      const a = drive(s, up.slice(1), 25, 4);
      assert.ok(a.reached && a.maxY > r.top.y - 1.2, `${vehicle} up the ${r.name} ramp: ${a.i}/${up.length - 1}, ${a.maxY.toFixed(1)} m`);
      put(s, { x: pts[0].x, z: pts[0].z }, Math.atan2(-(pts[1].x - pts[0].x), -(pts[1].z - pts[0].z)));
      const b = drive(s, pts.slice(1), 25, 4);
      assert.ok(b.reached && (s.player.y || 0) < r.foot.y + 1.2, `${vehicle} down the ${r.name} ramp`);
    }
});

test("mine: the cliff between the levels stops every car, the monster too (no climbing arbitrary cliffs); driving off the top drops to the level below", () => {
  const s = make(3, "monster", "cityChaos");
  quiet(s);
  const L = s.layout;
  // Cliff spots: on the lower level 6 m from the cliff, away from the
  // ramps and chutes, facing it.
  const spots = [];
  for (let z = -40; z <= 60 && spots.length < 8; z += 3)
    for (let x = -90; x <= 90 && spots.length < 8; x += 3) {
      if (H(L, x, z) > MINE.low + 2) continue;
      for (const [dx, dz] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
        // (The cliff 7-14 m ahead, the upper level behind it.)
        if (H(L, x + dx * 4, z + dz * 4) > MINE.low + 2.5 || H(L, x + dx * 9, z + dz * 9) < MINE.up - 4 || H(L, x + dx * 16, z + dz * 16) < MINE.up - 2) continue;
        const foot = { x, z, a: Math.atan2(-dx, -dz) };
        if (L.steepRamps.some((q) => Math.hypot(q.a.x - x, q.a.z - z) < 16 || Math.hypot(q.b.x - x, q.b.z - z) < 16)) continue;
        if (L.graph.edges.some((e) => e.ramp && e.pts.some((p) => Math.hypot(p.x - x, p.z - z) < 18))) continue;
        if (L.tunnels.some((t) => Math.hypot(t.a.x - x, t.a.z - z) < 8)) continue;
        if (spots.some((q) => Math.hypot(q.x - x, q.z - z) < 20)) continue;
        spots.push(foot);
        break;
      }
    }
  assert.ok(spots.length >= 3, `${spots.length} cliff spots`);
  for (const v of ["monster", "starter", "armored"])
    for (const sp of spots.slice(0, 3)) {
      const t = make(3, v, "cityChaos");
      quiet(t);
      put(t, sp, sp.a, 18);
      const y0 = t.player.y;
      let maxY = 0;
      for (let f = 0; f < 90; f++) (quiet(t), t.update(1 / 60, { up: true }), (maxY = Math.max(maxY, t.player.y || 0)));
      assert.ok(maxY - y0 < 2.6, `${v} stopped at the cliff at ${sp.x},${sp.z.toFixed(0)} (${(maxY - y0).toFixed(2)} up)`);
    }
  // Off the top: from the upper level, out over the edge: it falls.
  const sp = spots[0], dx = -Math.sin(sp.a), dz = -Math.cos(sp.a);
  const top = { x: sp.x + dx * 18, z: sp.z + dz * 18 };
  put(s, top, sp.a + Math.PI, 15);
  let fell = false;
  for (let f = 0; f < 120; f++) (quiet(s), s.update(1 / 60, { up: true }), s.player.air && (fell = true));
  assert.ok(fell, "over the edge");
  assert.ok((s.player.y || 0) < MINE.low + 3, `down below (${(s.player.y || 0).toFixed(1)})`);
});

// Up a rocky chute from the level below (straight at it, full speed).
function chute(vehicle, k, seed = 3) {
  const s = make(seed, vehicle, "cityChaos");
  quiet(s);
  const q = s.layout.steepRamps[k];
  const foot = { x: q.a.x - q.ux * 4, z: q.a.z - q.uz * 4 };
  const angle = Math.atan2(-q.ux, -q.uz), top = s.vehicle.stats.topSpeed;
  put(s, foot, angle, top);
  let maxY = 0;
  for (let f = 0; f < 60 * 4; f++) (quiet(s), s.update(1 / 60, { up: true }), (maxY = Math.max(maxY, s.player.y || 0)));
  return { maxY, top: q.to };
}
test("mine: two MONSTER chutes: the monster truck climbs them, every other car slides back (vehicle stats, not a type check)", () => {
  for (const k of [0, 1]) {
    const m = chute("monster", k);
    assert.ok(m.maxY > m.top - 0.6, `monster up chute ${k} (${m.maxY.toFixed(2)} of ${m.top.toFixed(2)})`);
    for (const v of ["starter", "super", "armored", "mini"]) {
      const r = chute(v, k);
      assert.ok(r.maxY < r.top - 3, `${v} stays below on chute ${k} (${r.maxY.toFixed(2)})`);
    }
  }
});

test("mine: the MINI takes an adit from the cliff foot below up to the knoll in town: steering off, under the ground, 2-4 s, out facing away, steering back; other cars do not", () => {
  for (const k of [0, 1]) {
    const s = make(3, "mini", "cityChaos");
    quiet(s);
    const t = s.layout.tunnels[k], a = t.a;
    const at = { x: a.x + a.nx * 6, z: a.z + a.nz * 6 };
    put(s, at, Math.atan2(a.nx, a.nz), 8);
    let rode = 0, hidden = false;
    for (let f = 0; f < 60 * 8; f++) {
      quiet(s);
      s.update(1 / 60, { up: !s.mine?.ride });
      if (s.mine?.ride) {
        rode += 1 / 60;
        if ((s.player.y || 0) < groundHeight(s.layout.mounds, s.player.x, s.player.z) - 1) hidden = true;
      } else if (rode > 0) break;
    }
    assert.ok(rode >= ADIT.min - 0.05 && rode <= ADIT.max + 0.1, `ride ${rode.toFixed(2)} s`);
    assert.ok(hidden, "under the ground");
    assert.ok(Math.hypot(s.player.x - t.b.x, s.player.z - t.b.z) < 4, "out of the other adit");
    assert.ok((s.player.y || 0) > MINE.up - 2, `up on the upper level (${(s.player.y || 0).toFixed(1)})`);
    // A starter car at the same opening: a rock face.
    const o = make(3, "starter", "cityChaos");
    quiet(o);
    put(o, at, Math.atan2(a.nx, a.nz), 8);
    for (let f = 0; f < 60 * 4; f++) (quiet(o), o.update(1 / 60, { up: true }));
    assert.ok(!o.mine?.ride && (o.player.y || 0) < MINE.low + 3, "the starter stays below");
  }
});

test("mine: the crack through the butte: only the MINI gets through", () => {
  const through = (vehicle) => {
    const s = make(3, vehicle, "cityChaos");
    quiet(s);
    const q = s.layout.slots[0];
    const a = { x: q.a.x, z: q.a.z - 2 }, c = { x: q.c.x, z: q.c.z + 2 };
    put(s, a, Math.atan2(-(c.x - a.x), -(c.z - a.z)));
    const r = drive(s, [c], 12, 3);
    return r.reached;
  };
  assert.ok(through("mini"), "the mini gets through");
  for (const v of ["starter", "monster", "armored"]) assert.ok(!through(v), `${v} does not`);
});

test("mine: railway trestles and the conveyor: a hard hit on a bent brings the span down with its rails and carts (an explosive cart goes off); the stumps stay; a blast does it too", () => {
  const L = generateMine(3);
  for (const k of ["woodSign", "sandRock"]) assert.ok(FLYERS[k], k);
  assert.ok(HAZARD.oreCart?.inert && HAZARD.cart.strength > 0);
  const rt = { blast() {}, fx: [], throwChunk() {}, pending: [] };
  const scene = new THREE.Scene();
  const rails = new MineRails(scene, L, rt);
  assert.ok(rails.list.length >= 3, `${rails.list.length} spans`);
  const sim = { elapsed: 0, eventId: 0, events: [], player: { x: 0, z: 0, vx: 0, vz: 0, y: 0 }, police: [], stats: {}, city: { events: [], eventId: 0, traffic: [] } };
  const a = rails.list.find((q) => q.kind === "trestle" && q.carts.some((c) => c.type === "cart")) || rails.list[0];
  const foot = a.feet[0];
  const car = { x: foot.x, z: foot.z - 1.6, y: groundHeight(L.mounds, foot.x, foot.z), vx: 0, vz: 18 };
  rails.touch(sim, car, 1.2, 1);
  assert.equal(a.state, "falling");
  for (let t = 0; t < 2; t += 0.05) (sim.elapsed = t), rails.step(sim, t);
  assert.ok(!a.mesh.visible && a.wreck, "the span is down, its wreck stays");
  const deckPiece = a.wreck.parts.find((p) => p.fall != null);
  assert.ok(deckPiece.mesh.position.y < -0.5, "the deck dropped");
  if (a.carts.some((c) => c.type === "cart")) assert.ok(sim.events.some((e) => e.type === "explosion" && e.cause === "cart"), "the explosive cart went off");
  // The others stand; a blast beside a conveyor bent brings it down.
  const cv = rails.list.find((q) => q.kind === "conveyor");
  assert.equal(cv.state, "up");
  rails.blast(sim, { x: cv.feet[0].x + 1, z: cv.feet[0].z }, 8, 1);
  assert.equal(cv.state, "falling");
  // The legs stay solid (no new solid, no route closed).
  assert.ok(L.obstacles.filter((o) => o.kind === "railBent").length >= 8);
  rails.reset();
  assert.ok(rails.list.every((q) => q.state === "up" && q.mesh.visible));
});

test("mine: the escape from the lower level to every gate with every car (routes only: no police), and the gates stay shut through the lockdown", () => {
  for (const vehicle of PLAYER_LINEUP)
    for (let k = 0; k < 3; k++) {
      const s = make(3, vehicle, "mineEscape", { barricades: false, reinforcements: false });
      s.escape.exit = s.layout.exits[k];
      const e = s.escape.exit;
      const plan = () => [...s.navigation.findPath(s.player, e.anchor, 1.4).map((n) => ({ x: n.x, z: n.z })), { x: e.anchor.x + e.dx * 60, z: e.anchor.z + e.dz * 60 }];
      let pts = plan();
      let i = 0, f = 0, maxY = 0, mark = { x: s.player.x, z: s.player.z };
      for (; f < 60 * MINE_ESCAPE.time && !s.result; f++) {
        quiet(s);
        const p = s.player;
        if (f % 150 === 149) {
          const waiting = s.escape.phase === "locked" && Math.hypot(p.x - e.anchor.x, p.z - e.anchor.z) < 45;
          if (!waiting && Math.hypot(p.x - mark.x, p.z - mark.z) < 3) (pts = plan()), (i = 0);
          mark = { x: p.x, z: p.z };
        }
        while (i < pts.length - 1 && Math.hypot(pts[i].x - p.x, pts[i].z - p.z) < 7) i++;
        const hold = { x: e.anchor.x - e.dx * 14, z: e.anchor.z - e.dz * 14 };
        const fwd = (p.x - e.anchor.x) * e.dx + (p.z - e.anchor.z) * e.dz;
        const out = { x: e.anchor.x + e.dx * Math.max(0, fwd + 12), z: e.anchor.z + e.dz * Math.max(0, fwd + 12) };
        const goal = s.escape.phase === "locked" && i >= pts.length - 3 ? (Math.hypot(p.x - hold.x, p.z - hold.z) < 4 ? { x: hold.x - e.dx * 20, z: hold.z - e.dz * 20 } : hold) : i >= pts.length - 2 && fwd > -10 ? out : pts[i];
        s.update(1 / 60, aim(p, goal));
        maxY = Math.max(maxY, p.y || 0);
      }
      assert.equal(s.result, "success", `${vehicle} via ${e.id}: ${s.result} at ${s.player.x.toFixed(0)},${s.player.z.toFixed(0)}`);
      assert.ok(s.elapsed >= MINE_ESCAPE.lockdown, "not out before the lockdown ends");
      assert.ok(maxY >= MINE.up - 1.5, `${vehicle} climbed to ${maxY.toFixed(1)} m`);
    }
});

test("mine: police navigation knows the levels: routes from below to the town go by the ramps (never straight up a cliff), and the police follow the player up", () => {
  const s = make(5, "super", "cityChaos");
  const L = s.layout;
  // A route from the lower level to the town: every leg drivable (no
  // step steeper than a car climbs).
  const town = L.graph.nodes.find((n) => n.lvl === "u" && Math.abs(n.z + 58) < 8);
  const path = s.navigation.findPath(s.player, town, 1.4);
  assert.ok(path.length > 2);
  for (let k = 1; k < path.length; k++) assert.ok(s.navigation.level(path[k - 1], path[k]), `leg ${k} drivable`);
  // Nearest junction for a point below a cliff is one below it.
  const below = { x: L.tunnels[0].a.x + L.tunnels[0].a.nx * 6, z: L.tunnels[0].a.z + L.tunnels[0].a.nz * 6 };
  const n = s.navigation.nearest(below);
  assert.ok(Math.abs(H(L, n.x, n.z) - H(L, below.x, below.z)) < 3, "same level");
  // The chase: the player drives up to a gate; police climb after.
  const e = L.exits[0];
  const pts = s.navigation.findPath(s.player, e.anchor, 1.4).map((q) => ({ x: q.x, z: q.z }));
  let i = 0, top = 0, cliffBumps = 0;
  for (let f = 0; f < 60 * 50 && !s.result; f++) {
    s.arrest = 0;
    s.health = s.hp = s.maxHp;
    const p = s.player;
    while (i < pts.length - 1 && Math.hypot(pts[i].x - p.x, pts[i].z - p.z) < 7) i++;
    s.update(1 / 60, aim(p, pts[i]));
    for (const c of s.police) if (c.state === "active") (top = Math.max(top, c.y || 0)), c.hillBlocked && cliffBumps++;
  }
  assert.ok((s.player.y || 0) > MINE.up - 2, `the player up top (${(s.player.y || 0).toFixed(1)})`);
  assert.ok(top > MINE.up - 2, `police climbed to ${top.toFixed(1)} m`);
  assert.equal(s.mapId, "mine");
  void cliffBumps;
});
