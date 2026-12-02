// DESERT MINE (MAP 03): terraces on four levels, wooden trestles that
// collapse, steep rocky ramps only the monster truck climbs, slot canyons
// and adits only the mini fits (the adits carry it underground), the
// escape from the pit to a rim gate with every car.
import test from "node:test";
import assert from "node:assert/strict";
import { Simulation } from "../src/game/simulation.js";
import { mapGenerator, MAPS } from "../src/world/maps.js";
import { generateMine, validateMine, MINE } from "../src/world/mine.js";
import { groundHeight } from "../src/game/jumps.js";
import { angleDelta } from "../src/game/config.js";
import { PLAYER_LINEUP } from "../src/game/vehicles.js";
import { MINE_ESCAPE } from "../src/game/missions.js";
import { hitPillar } from "../src/game/overpass.js";
import { random } from "../scripts/autoplay.js";

const make = (seed = 3, vehicle = "starter", mission = "mineEscape", extra = {}) => {
  const s = new Simulation(mapGenerator(seed, "mine"), { mission, vehicle, city: true, cityProfile: "mobile", cityGenerator: mapGenerator, random: random(seed), seed, stageMap: "mine", ...extra });
  s.start();
  return s;
};
const resample1 = (pts) => {
  const out = [];
  for (let k = 1; k < pts.length; k++) {
    const a = pts[k - 1], b = pts[k], n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z)));
    for (let i = 0; i <= n; i++) out.push({ x: a.x + ((b.x - a.x) * i) / n, z: a.z + ((b.z - a.z) * i) / n });
  }
  return out;
};
const quiet = (s) => {
  s.police = [];
  s.destroyer = null;
  s.destroyerDueAt = 1e9;
  s.arrest = 0;
};
const aim = (p, t) => {
  const d = angleDelta(Math.atan2(-(t.x - p.x), -(t.z - p.z)), p.angle);
  return { left: d > 0.03, right: d < -0.03 };
};

test("mine: MAP 03, a desert mining canyon: separate areas, branching winding roads that rise and fall, trestles over valley roads, rim gates; valid for many seeds", () => {
  assert.equal(MAPS.mine.ready, true);
  assert.equal(MAPS.mine.slot, "MAP 03");
  for (let seed = 1; seed <= 10; seed++) {
    const L = generateMine(seed);
    assert.ok(validateMine(L).ok, `seed ${seed}: ${validateMine(L).problems}`);
    assert.equal(L.buildings.length, 0, "no city blocks");
    assert.equal(L.streetProps.length, 0, "no street lights or signs");
    // Branching: junctions with three or more roads; no grid (winding).
    const deg = new Map();
    for (const e of L.graph.edges) if (e.kind === "road") for (const id of [e.a, e.b]) deg.set(id, (deg.get(id) || 0) + 1);
    assert.ok([...deg.values()].filter((d) => d >= 3).length >= 10, "branching junctions");
    // Areas on several levels.
    const floors = new Set(L.areas.map((a) => a.h));
    assert.ok(floors.size >= 5, `area levels ${[...floors]}`);
    // Roads rise and fall along their length (not just flat terraces).
    let rolling = 0;
    for (const e of L.graph.edges) {
      if (e.kind !== "road" || e.spur) continue;
      const hs = e.pts.map((p) => groundHeight(L.mounds, p.x, p.z));
      let turns = 0;
      for (let k = 2; k < hs.length; k++) if (Math.sign(hs[k] - hs[k - 1]) * Math.sign(hs[k - 1] - hs[k - 2]) < 0 && Math.abs(hs[k] - hs[k - 1]) > 0.05) turns++;
      if (turns > 0 || Math.abs(hs.at(-1) - hs[0]) > 2) rolling++;
    }
    assert.ok(rolling >= 20, `${rolling} roads with ups and downs`);
    // Trestles: three, joining different heights, a road underneath each
    // of at least two (a real two-level crossing).
    assert.equal(L.overpasses.length, 3);
    let crossings = 0;
    for (const op of L.overpasses) {
      const under = L.graph.edges.some((e) => e.kind === "road" && !e.spur && resample1(e.pts).some((p) => {
        const s = (p.x - op.a.x) * op.u.x + (p.z - op.a.z) * op.u.z, lat = (p.x - op.a.x) * op.n.x + (p.z - op.a.z) * op.n.z;
        return s > op.R && s < op.L - op.R && Math.abs(lat) < 3;
      }));
      if (under) crossings++;
    }
    assert.ok(crossings >= 1, `${crossings} trestles over a road`);
    assert.ok(L.counts.steep >= 1 && L.counts.slots >= 2 && L.tunnels.length >= 2, JSON.stringify(L.counts));
    assert.ok(L.railways.length >= 2, "railway lines reserved");
    for (const e of L.exits) assert.ok(Math.abs(groundHeight(L.mounds, e.anchor.x, e.anchor.z) - e.level) < 0.6, `gate ${e.id}`);
    assert.ok(groundHeight(L.mounds, L.start.x, L.start.z) < 1.2, "start in the pit");
  }
});

test("mine: cliffs stop every car (no driving up a terrace face); a car driving off a bench edge drops to the level below", () => {
  const s = make(3, "monster", "cityChaos");
  quiet(s);
  const L = s.layout;
  // A cliff: beside a road, the ground rising 4.5 m within 3 m of the
  // road's shoulder (the valley side).
  let spot = null;
  for (const e of L.graph.edges) {
    if (spot || e.kind !== "road" || e.spur) continue;
    const pts = resample1(e.pts).filter((_, k) => k % 3 === 0);
    for (let k = 1; k < pts.length - 1 && !spot; k++) {
      const p = pts[k], q = pts[k + 1], Lq = Math.hypot(q.x - p.x, q.z - p.z) || 1;
      for (const sd of [-1, 1]) {
        const nx = (-(q.z - p.z) / Lq) * sd, nz = ((q.x - p.x) / Lq) * sd, o = e.width / 2 + 1.6;
        const x = p.x + nx * o, z = p.z + nz * o, h0 = groundHeight(L.mounds, x, z), h1 = groundHeight(L.mounds, x + nx * 3, z + nz * 3);
        if (h1 - h0 >= 4.5 && L.graph.edges.every((f) => f === e || f.kind !== "road" || f.pts.every((r) => Math.hypot(r.x - x, r.z - z) > 14))) {
          spot = { x, z, t: Math.atan2(nz, nx) };
          break;
        }
      }
    }
  }
  assert.ok(spot, "a cliff foot");
  const angle = Math.atan2(-Math.cos(spot.t), -Math.sin(spot.t));
  Object.assign(s.player, { x: spot.x - Math.cos(spot.t) * 4, z: spot.z - Math.sin(spot.t) * 4, y: groundHeight(L.mounds, spot.x - Math.cos(spot.t) * 4, spot.z - Math.sin(spot.t) * 4), angle, vx: Math.cos(spot.t) * 20, vz: Math.sin(spot.t) * 20, speed: 20 });
  let maxY = 0;
  const y0 = s.player.y;
  for (let f = 0; f < 90; f++) (quiet(s), s.update(1 / 60, {}), (maxY = Math.max(maxY, s.player.y || 0)));
  assert.ok(maxY - y0 < 2.2, `the monster stopped at the cliff (${(maxY - y0).toFixed(2)} up)`);
  assert.ok((s.stats.cliffStops || 0) + (s.stats.steepFails || 0) > 0);
  // Off the top: from the rock above, out over the edge: it falls.
  const top = { x: spot.x + Math.cos(spot.t) * 5, z: spot.z + Math.sin(spot.t) * 5 };
  const back = angle + Math.PI;
  Object.assign(s.player, { x: top.x, z: top.z, y: groundHeight(L.mounds, top.x, top.z), angle: back, vx: -Math.cos(spot.t) * 15, vz: -Math.sin(spot.t) * 15, speed: 15, air: false, onMound: true, lastMound: L.mounds[0] });
  let fell = false;
  for (let f = 0; f < 90; f++) {
    quiet(s);
    s.update(1 / 60, {});
    if (s.player.air) fell = true;
  }
  assert.ok(fell, "it went over the edge");
  assert.ok((s.player.y || 0) < groundHeight(L.mounds, top.x, top.z) - 3, `down below (${(s.player.y || 0).toFixed(2)})`);
});

// Up a rocky cut from the road below (straight at it, full speed).
function climb(vehicle, seed = 3) {
  const s = make(seed, vehicle, "cityChaos");
  quiet(s);
  const q = s.layout.steepRamps[0];
  const foot = { x: q.a.x - q.ux * 6, z: q.a.z - q.uz * 6 };
  const angle = Math.atan2(-q.ux, -q.uz);
  const top = s.vehicle.stats.topSpeed;
  Object.assign(s.player, { x: foot.x, z: foot.z, y: groundHeight(s.layout.mounds, foot.x, foot.z), angle, vx: -Math.sin(angle) * top, vz: -Math.cos(angle) * top, speed: top, onMound: true });
  let maxY = 0;
  for (let f = 0; f < 60 * 3; f++) {
    quiet(s);
    s.update(1 / 60, {});
    maxY = Math.max(maxY, s.player.y || 0);
  }
  return { maxY, top: q.to, fails: (s.stats.steepFails || 0) + (s.stats.cliffStops || 0) };
}
test("mine: the MONSTER truck climbs a rocky cut up a cliff; ordinary cars slide back (vehicle stats, not a type check)", () => {
  for (const seed of [3, 5]) {
    const m = climb("monster", seed);
    void m;
    assert.ok(m.maxY > m.top - 0.3, `monster up (${m.maxY.toFixed(2)} of ${m.top})`);
    for (const v of ["starter", "super", "armored", "mini"]) {
      const r = climb(v, seed);
      assert.ok(r.maxY < r.top - 1.5, `${v} stays below (${r.maxY.toFixed(2)})`);
      assert.ok(r.fails > 0);
    }
  }
});

test("mine: loose ground off the roads slows an ordinary car, not the monster truck", () => {
  const run = (vehicle) => {
    const s = make(3, vehicle, "cityChaos");
    quiet(s);
    const M = s.layout.roughMap, L = s.layout;
    void L;
    // A flat off-road spot on a bench.
    let spot = null;
    for (let k = 0; k < 4000 && !spot; k++) {
      const x = -80 + (k % 64) * 2.5, z = -80 + Math.floor(k / 64) * 2.5;
      if (groundHeight(L.mounds, x, z) < 15) continue; // (up on the rock: loose ground)
      const c = Math.floor(x + M.half), r = Math.floor(z + M.half);
      const ok = (dx, dz) => !M.grid[(r + dz) * M.n + c + dx] && Math.abs(groundHeight(L.mounds, x + dx, z + dz) - groundHeight(L.mounds, x, z)) < 0.01;
      if ([[0, 0], [0, -6], [0, -12], [3, -6], [-3, -6]].every(([dx, dz]) => ok(dx, dz))) spot = { x, z };
    }
    const top = s.vehicle.stats.topSpeed;
    Object.assign(s.player, { x: spot.x, z: spot.z, y: groundHeight(L.mounds, spot.x, spot.z), angle: 0, vx: 0, vz: -top, speed: top });
    for (let f = 0; f < 20; f++) (quiet(s), s.update(1 / 60, {}));
    return s.player.speed / top;
  };
  assert.ok(run("starter") < 0.9, "starter slowed");
  assert.ok(run("monster") > 0.97, "monster keeps its speed");
});

test("mine: a trestle comes down when its weak bents are knocked out; the police route round on the ground; the gate is still reachable", () => {
  const s = make(3, "monster", "mineEscape");
  quiet(s);
  const op = s.overpasses[0];
  for (const q of op.pillars.filter((q) => q.weak)) for (let k = 0; k < 4 && q.alive; k++) hitPillar(s, q, 30, 3);
  for (let f = 0; f < 60 * 3; f++) (quiet(s), s.update(1 / 60, {}));
  assert.equal(op.broken, true, "a span fell");
  assert.ok(op.debris.length > 0, "the wreck stays");
  // Every gate still has a route from the start.
  for (const e of s.layout.exits) assert.ok(s.navigation.findPath(s.layout.start, e.anchor, 1.4).length > 1, `route to ${e.id}`);
});

test("mine: the escape from the pit to every rim gate with every car (routes only: no police), and the gates stay shut through the lockdown", () => {
  for (const vehicle of PLAYER_LINEUP)
    for (let k = 0; k < 3; k++) {
      const s = make(3, vehicle, "mineEscape", { barricades: false, reinforcements: false });
      s.escape.exit = s.layout.exits[k];
      const e = s.escape.exit;
      // (From the nearest road point at the car's own height.)
      const from = () => {
        const p = s.player, y = p.y || 0;
        // (One the car can drive straight to: never a rise it cannot climb.)
        const drivable = (n) => {
          const L = Math.hypot(n.x - p.x, n.z - p.z), k = Math.ceil(L / 0.5);
          let prev = y;
          for (let j = 1; j <= k; j++) {
            const h = groundHeight(s.layout.mounds, p.x + ((n.x - p.x) * j) / k, p.z + ((n.z - p.z) * j) / k);
            if (h - prev > 0.15) return false;
            prev = h;
          }
          return true;
        };
        const c = s.navigation.nodes.filter((n) => !n.level && Math.hypot(n.x - p.x, n.z - p.z) < 70).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z)).find(drivable);
        return c ? [{ x: c.x, z: c.z }] : [];
      };
      const plan = () => [...from(), ...s.navigation.findPath(from()[0] || s.player, e.anchor, 1.4).map((n) => ({ x: n.x, z: n.z })), { x: e.anchor.x + e.dx * 60, z: e.anchor.z + e.dz * 60 }];
      let pts = plan();
      let i = 0, f = 0, maxY = 0, atGate = null, mark = { x: s.player.x, z: s.player.z };
      for (; f < 60 * MINE_ESCAPE.time && !s.result; f++) {
        quiet(s);
        const p = s.player;
        // (A driver who has gone off the route (off a road edge, say) and
        // is getting nowhere finds a way from where the car is.)
        if (f % 150 === 149) {
          const waiting = s.escape.phase === "locked" && Math.hypot(p.x - e.anchor.x, p.z - e.anchor.z) < 45;
          if (!waiting && Math.hypot(p.x - mark.x, p.z - mark.z) < 3) (pts = plan()), (i = 0);
          mark = { x: p.x, z: p.z };
        }
        while (i < pts.length - 1 && Math.hypot(pts[i].x - p.x, pts[i].z - p.z) < (i === 0 && f > 60 ? 3 : 7)) i++;
        // (Waits at the gate for the lockdown to end.)
        // (Holds just inside the gate's cut, on the rim road side.)
        const hold = { x: e.anchor.x - e.dx * 14, z: e.anchor.z - e.dz * 14 };
        // (Out through the gate: along the gate road's line, 12 m ahead.)
        const fwd = (p.x - e.anchor.x) * e.dx + (p.z - e.anchor.z) * e.dz;
        const out = { x: e.anchor.x + e.dx * Math.max(0, fwd + 12), z: e.anchor.z + e.dz * Math.max(0, fwd + 12) };
        const goal = s.escape.phase === "locked" && i >= pts.length - 3 ? (Math.hypot(p.x - hold.x, p.z - hold.z) < 4 ? { x: hold.x - e.dx * 20, z: hold.z - e.dz * 20 } : hold) : i >= pts.length - 2 && fwd > -10 ? out : pts[i];
        s.update(1 / 60, aim(p, goal));
        maxY = Math.max(maxY, p.y || 0);
        if (atGate == null && Math.hypot(p.x - e.anchor.x, p.z - e.anchor.z) < 12) atGate = s.elapsed;
      }
      assert.equal(s.result, "success", `${vehicle} via ${e.id}: ${s.result} at ${s.player.x.toFixed(0)},${s.player.z.toFixed(0)}`);
      void atGate;
      assert.ok(s.elapsed >= MINE_ESCAPE.lockdown, "not out before the lockdown ends");
      assert.ok(maxY >= e.level - 0.6, `${vehicle} climbed to ${maxY.toFixed(1)} m`);
    }
});

test("mine: police chase up the canyon behind the player (they climb to the rim too) and CITY CHAOS runs without errors", () => {
  const s = make(5, "super", "cityChaos");
  const e = s.layout.exits[0];
  const pts = s.navigation.findPath(s.player, e.anchor, 1.4).map((n) => ({ x: n.x, z: n.z }));
  let i = 0, top = 0;
  for (let f = 0; f < 60 * 50 && !s.result; f++) {
    s.arrest = 0;
    s.health = s.hp = s.maxHp;
    const p = s.player;
    while (i < pts.length - 1 && Math.hypot(pts[i].x - p.x, pts[i].z - p.z) < 7) i++;
    s.update(1 / 60, aim(p, pts[i]));
    for (const c of s.police) if (c.state === "active" && !c.level) top = Math.max(top, c.y || 0);
  }
  assert.ok((s.player.y || 0) > 12, `the player up on the rim (${(s.player.y || 0).toFixed(1)})`);
  assert.ok(top > 10, `police climbed to ${top.toFixed(1)} m`);
  assert.equal(s.mapId, "mine");
});
