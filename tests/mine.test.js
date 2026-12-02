// DESERT MINE (MAP 03), final layout: a western mining settlement on two
// big drivable levels (the town up top, the excavation yards below), three
// natural dirt ramps between them, two MONSTER-only rocky chutes, the
// MINI's crack and adits, railways with short wooden trestles and an ore
// conveyor that come down, the escape with every car.
import test from "node:test";
import assert from "node:assert/strict";
import { Simulation } from "../src/game/simulation.js";
import { mapGenerator, MAPS } from "../src/world/maps.js";
import { generateMine, validateMine, MINE } from "../src/world/mine.js";
import { groundHeight } from "../src/game/jumps.js";
import { angleDelta } from "../src/game/config.js";
import { PLAYER_LINEUP } from "../src/game/vehicles.js";
import { MINE_ESCAPE } from "../src/game/missions.js";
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

test("mine: MAP 03 terrain reset: two big playable levels (about half each, ~18 m apart), three natural slopes, two monster chutes, no road bridges; space reserved for later content on both levels", () => {
  assert.equal(MAPS.mine.ready, true);
  assert.equal(MAPS.mine.slot, "MAP 03");
  for (let seed = 1; seed <= 8; seed++) {
    const L = generateMine(seed);
    assert.ok(validateMine(L).ok, `seed ${seed}: ${validateMine(L).problems}`);
    const P = L.plan;
    // Two levels, each about half the playable ground.
    assert.ok(P.area.share > 0.42 && P.area.share < 0.58, `upper share ${(P.area.share * 100).toFixed(1)}%`);
    assert.ok(P.area.upper > 12000 && P.area.lower > 12000, `${P.area.upper} / ${P.area.lower} m2`);
    assert.ok(MINE.up - MINE.low >= 17 && MINE.up - MINE.low <= 24);
    const up = L.graph.nodes.filter((n) => n.lvl === "u"), low = L.graph.nodes.filter((n) => n.lvl === "l");
    for (const n of up) assert.ok(Math.abs(H(L, n.x, n.z) - MINE.up) < 2.6, `upper junction at ${H(L, n.x, n.z).toFixed(1)}`);
    for (const n of low) assert.ok(Math.abs(H(L, n.x, n.z) - MINE.low) < 2.6, `lower junction at ${H(L, n.x, n.z).toFixed(1)}`);
    // Roads leave room: under half of each level.
    assert.ok(P.area.upperRoad / P.area.upper < 0.5 && P.area.lowerRoad / P.area.lower < 0.5, "roads leave room");
    assert.equal(L.overpasses.length, 0, "no road bridges");
    assert.equal(L.ramps.length, 3);
    for (const r of L.ramps) {
      assert.ok(r.top.y - r.foot.y > 15, `${r.name}: ${r.top.y.toFixed(1)} over ${r.foot.y.toFixed(1)}`);
      assert.ok(r.grade < 0.2, `${r.name} grade ${r.grade.toFixed(3)}`);
    }
    assert.equal(L.steepRamps.length, 2);
    for (const q of L.steepRamps) assert.ok(q.slope > 0.45 && q.to - q.from > 15, `chute ${q.slope}`);
    // This phase: terrain only (no buildings, props, tunnels or railways built).
    assert.equal(L.buildings.length, 0);
    assert.equal(L.features.length, 0);
    assert.equal(L.tunnels.length, 0);
    // Reserved: building zones on both levels, off the roads.
    const M = L.roughMap;
    for (const lv of ["upper", "lower"]) {
      const z = P.zones.filter((q) => q.level === lv);
      assert.ok(z.length >= 4 && z.reduce((s2, q) => s2 + q.m2, 0) >= 1400, `${lv}: ${z.length} zones`);
    }
    for (const q of P.zones)
      for (let x = q.x0; x <= q.x1; x += 2) for (let z = q.z0; z <= q.z1; z += 2) assert.notEqual(M.grid[Math.floor(z + M.half) * M.n + Math.floor(x + M.half)], 1, "zone on a road");
    // Railway routes with short trestle gaps; MINI passage and adit pair;
    // candidate spots for randomised content.
    assert.equal(P.railways.length, 3);
    for (const r of P.railways) for (const sp of r.spans) assert.ok(sp.length <= 20 && sp.height < 4.5, `trestle gap ${sp.length} m, ${sp.height.toFixed(1)} m`);
    assert.ok(P.railways.filter((r) => r.spans.length).length >= 2);
    assert.equal(P.mini.adits.length, 1);
    assert.ok(P.mini.adits[0].b.y - P.mini.adits[0].a.y > 15, "adit pair joins the levels");
    const C = P.candidates;
    assert.ok(C.coins.length >= 30 && C.police.length >= 8 && C.barricades.length >= 8 && C.boss.length >= 3 && C.gates.length >= 5);
    for (const lv of ["upper", "lower"]) assert.ok(C.coins.some((c) => c.level === lv) && C.police.some((c) => c.level === lv), lv);
    for (const e of L.exits) assert.ok(H(L, e.anchor.x, e.anchor.z) > MINE.up - 2.5, `gate ${e.id} up top`);
    assert.ok(H(L, L.start.x, L.start.z) < MINE.low + 2.5, "start below");
  }
});

test("mine: every car drives up and down every ramp (natural dirt roads between the levels)", () => {
  const L0 = generateMine(3);
  for (const vehicle of PLAYER_LINEUP)
    for (const r of L0.ramps) {
      const s = make(3, vehicle, "cityChaos");
      const e = s.layout.graph.edges.find((q) => q.ramp === r.name);
      // (Foot to top, whichever way the road was drawn.)
      const up = H(s.layout, e.pts[0].x, e.pts[0].z) < H(s.layout, e.pts.at(-1).x, e.pts.at(-1).z) ? [...e.pts] : [...e.pts].reverse();
      const pts = [...up].reverse();
      put(s, { x: up[0].x, z: up[0].z }, Math.atan2(-(up[1].x - up[0].x), -(up[1].z - up[0].z)));
      const a = drive(s, up.slice(1), 25, 4);
      assert.ok(a.reached && a.maxY > r.top.y - 1.2 && a.minY < r.foot.y + 1.5, `${vehicle} up the ${r.name} ramp: ${a.i}/${up.length - 1}, ${a.maxY.toFixed(1)} m`);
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
        if (H(L, x + dx * 4, z + dz * 4) > MINE.low + 2.5 || H(L, x + dx * 10, z + dz * 10) < MINE.low + 6 || H(L, x + dx * 22, z + dz * 22) < MINE.up - 2.5) continue;
        const foot = { x, z, a: Math.atan2(-dx, -dz) };
        if (L.steepRamps.some((q) => Math.hypot(q.a.x - x, q.a.z - z) < 16 || Math.hypot(q.b.x - x, q.b.z - z) < 16)) continue;
        if (L.graph.edges.some((e) => e.ramp && e.pts.some((p) => Math.hypot(p.x - x, p.z - z) < 18))) continue;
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
  const top = { x: sp.x + dx * 26, z: sp.z + dz * 26 };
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
  const town = L.graph.nodes.find((n) => n.lvl === "u" && Math.abs(n.x) < 5 && n.z < -60 && n.z > -90);
  const path = s.navigation.findPath(s.player, town, 1.4);
  assert.ok(path.length > 2);
  for (let k = 1; k < path.length; k++) assert.ok(s.navigation.level(path[k - 1], path[k]), `leg ${k} drivable`);
  // Nearest junction for a point below a cliff is one below it.
  const ad = L.plan.mini.adits[0].a;
  const below = { x: ad.x + ad.nx * 6, z: ad.z + ad.nz * 6 };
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
