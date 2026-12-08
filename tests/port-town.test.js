// PORT CITY redesign: the historic harbour town. Mini passages (the mini
// only), the stone viaduct (two levels, police included), hill streets,
// the lighthouse pier (dry ground out in the sea, a loop round the tower,
// a way back), the lighthouse's staged destruction, and the sailing
// ships' breakable kit. DOWNTOWN and TRAINING are untouched (their own
// tests).
import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { Simulation } from "../src/game/simulation.js";
import { mapGenerator } from "../src/world/maps.js";
import { generatePort, PIER, PORT, PORT_THEME } from "../src/world/port.js";
import { inWater } from "../src/game/water.js";
import { angleDelta } from "../src/game/config.js";
import { random } from "../scripts/autoplay.js";
import { Lighthouse, LIGHTHOUSE } from "../src/preview/locations/lighthouse.js";
import { DeckHazards } from "../src/preview/locations/hazards.js";

const make = (seed = 3, vehicle = "starter", mission = "cityChaos", extra = {}) =>
  new Simulation(mapGenerator(seed, "port"), { mission, vehicle, city: true, cityProfile: "mobile", cityGenerator: mapGenerator, random: random(seed), seed, stageMap: "port", destroyer: false, helicopter: false, ...extra });
const aim = (p, t) => {
  const d = angleDelta(Math.atan2(-(t.x - p.x), -(t.z - p.z)), p.angle);
  return { left: d > 0.03, right: d < -0.03 };
};
function drive(s, pts, limit, look = 6, each) {
  let i = 1;
  // (Reached: within the look radius - or a corner taken wide at speed
  // and left behind: near it and already nearer the next point than the
  // corner is, rather than circle it for ever.)
  const passed = (p) => {
    const a = pts[i], b = pts[i + 1], d = Math.hypot(a.x - p.x, a.z - p.z);
    return d < look || (d < 14 && Math.hypot(b.x - p.x, b.z - p.z) < Math.hypot(b.x - a.x, b.z - a.z) - 2);
  };
  for (let f = 0; f < limit; f++) {
    const p = s.player;
    while (i < pts.length - 1 && passed(p)) i++;
    s.arrest = 0;
    s.update(1 / 60, aim(p, pts[i]));
    each?.(s, f);
    if (i === pts.length - 1 && Math.hypot(pts[i].x - p.x, pts[i].z - p.z) < 4) return f;
  }
  return -1;
}

test("port town: mini passages between the houses, street to street; only the mini gets through; no road or traffic route uses them", () => {
  for (const seed of [1, 2, 3, 4]) {
    const L = generatePort(seed);
    assert.ok(L.miniPassages.length >= 2, `seed ${seed}: ${L.miniPassages.length}`);
    for (const q of L.miniPassages) {
      assert.ok(Math.abs((q.axis === "x" ? q.z1 - q.z0 : q.x1 - q.x0) - 1.9) < 0.01, "1.9 m wide");
      // (NPCs and traffic follow the road graph: no edge runs through.)
      for (const e of L.graph.edges) {
        if (!e.pts || e.a == null) continue;
        const a = e.pts[0], b = e.pts.at(-1);
        for (let t = 0; t <= 1; t += 0.05) {
          const x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t;
          const inside = q.axis === "x" ? x > q.x0 + 1 && x < q.x1 - 1 && z > q.z0 && z < q.z1 : x > q.x0 && x < q.x1 && z > q.z0 + 1 && z < q.z1 - 1;
          assert.ok(!inside, `edge ${e.id} through a mini passage`);
        }
      }
    }
  }
  // Driven (steering input, auto-forward), not shoved: up to a mouth
  // lined up, through, and out the other side. (Either direction of
  // passage: along z between houses, along x through a workshop.)
  const through = (vehicle) => {
    const s = make(3, vehicle);
    s.police = [];
    s.start();
    return s.layout.miniPassages.map((q) => {
      const p = s.player;
      const [e0, e1] = q.ends;
      const ux = Math.sign(e1.x - e0.x), uz = Math.sign(e1.z - e0.z);
      const from = { x: e0.x - ux * 2.5, z: e0.z - uz * 2.5 }, to = { x: e1.x + ux * 4, z: e1.z + uz * 4 };
      const angle = Math.atan2(-ux, -uz);
      Object.assign(p, { x: from.x, z: from.z, angle, vx: -Math.sin(angle) * 8, vz: -Math.cos(angle) * 8, speed: 8, level: 0, y: 0, recover: null, postEscape: null });
      s.previousPlayer = { x: p.x, z: p.z };
      p.lastLegal = { x: p.x, z: p.z };
      // (Through it: the car's centre inside the corridor itself, and out
      // past the far mouth; driving round the building does not count.)
      let inside = false;
      for (let i = 0; i < 260; i++) {
        s.arrest = 0;
        s.update(1 / 60, aim(p, to));
        if (p.x > q.x0 && p.x < q.x1 && p.z > q.z0 && p.z < q.z1) inside = true;
        if (inside && (p.x - e1.x) * ux + (p.z - e1.z) * uz > 1.5) return true;
      }
      return false;
    });
  };
  const n = generatePort(3).miniPassages.length;
  assert.deepEqual(through("mini"), Array(n).fill(true));
  assert.deepEqual(through("starter"), Array(n).fill(false));
  assert.deepEqual(through("monster"), Array(n).fill(false));
});

test("port town: the stone viaduct is driven on (5.2 m up) and under; police follow onto it", () => {
  const s = make(2, "super");
  s.start();
  const op = s.layout.overpasses[0];
  assert.equal(op.style, "stone");
  const y0 = op.a.z;
  Object.assign(s.player, { x: op.a.x - 26, z: y0, angle: -Math.PI / 2, vx: 6, vz: 0, speed: 6, level: 0, y: 0 });
  s.police.forEach((c, k) => Object.assign(c, { x: op.a.x - 50 - 8 * k, z: y0 + (k % 2 ? 3 : -3), vx: 0, vz: 0 }));
  let top = 0, policeUp = 0;
  const f = drive(s, [{ x: op.a.x - 26, z: y0 }, { x: op.a.x, z: y0 }, { x: op.end.x, z: y0 }, { x: op.end.x + 14, z: y0 }], 60 * 25, 6, (sim) => {
    sim.health = sim.hp = sim.maxHp;
    sim.result = null;
    if (sim.player.level === 1) top = Math.max(top, sim.player.y || 0);
    for (const c of sim.police) if (c.level === 1) policeUp++;
  });
  assert.ok(f > 0, `did not get across (at ${s.player.x.toFixed(1)},${s.player.z.toFixed(1)})`);
  assert.ok(top > 5, `up on the viaduct (${top.toFixed(2)} m)`);
  assert.ok(policeUp > 0, "police drove onto the viaduct too");
  // And under it: the avenue's lanes either side stay open at ground level.
  const g = make(2, "starter");
  g.police = [];
  g.start();
  const lane = y0 + 6.5;
  Object.assign(g.player, { x: op.a.x - 10, z: lane, angle: -Math.PI / 2, vx: 6, vz: 0, speed: 6, level: 0, y: 0 });
  const f2 = drive(g, [{ x: op.a.x - 10, z: lane }, { x: op.end.x + 10, z: lane }], 60 * 25, 6);
  assert.ok(f2 > 0, "drove under the viaduct along the avenue");
  assert.equal(g.player.level || 0, 0);
});

test("port town: hill streets roll up and down under every car (cobbled, the houses on stone bases)", () => {
  const L = generatePort(4);
  const hills = L.mounds.filter((m) => !m.ship);
  assert.ok(hills.length >= 1);
  assert.ok(Math.max(...hills.map((m) => m.h)) > 3, "a tall hill");
  assert.ok(L.features.some((f) => f.kind === "hillstreet" && f.road === PORT_THEME.road), "cobbled hill street");
  assert.ok(L.buildings.some((b) => b.baseY > 0), "houses on stone bases along it");
});

test("port town: the lighthouse pier is dry ground out in the sea; a car drives out, round the lighthouse loop and back, never in the water; police reach it", () => {
  // (Map diversity: the pier's place, length, platform and entrance vary
  // by seed; everything below is read from this run's own pier.)
  for (const seed of [1, 4]) {
    const L = generatePort(seed);
    const Pr = L.pier, mz = Pr.mz, P = Pr.plat;
    const near = mz > 0 ? PORT.quay : -PORT.quay; // (where the strip leaves the quay)
    const onStrip = (k) => near + mz * k;
    assert.equal(inWater(L, Pr.x, onStrip(4)), false, "the pier");
    assert.equal(inWater(L, Pr.light.x, Pr.light.z), false, "the platform");
    assert.equal(inWater(L, (P.x0 + P.x1) / 2, (P.z0 + P.z1) / 2), false, "the platform's middle");
    assert.equal(inWater(L, Pr.x + Pr.w / 2 + 4, onStrip(4)), true, "beside the pier");
    assert.equal(inWater(L, Pr.x - Pr.w / 2 - 4, onStrip(4)), true, "beside the pier (other side)");
    assert.equal(inWater(L, Pr.light.x, mz > 0 ? P.z1 + 4 : P.z0 - 4), true, "past the platform");
    // Roads: the pier and its loop are on the graph (police route there).
    const loop = Pr.loop.map(([x, z]) => L.graph.nodes.find((n) => n.x === x && n.z === z));
    assert.ok(loop.every(Boolean));
    for (const vehicle of seed === 1 ? ["starter", "monster", "mini"] : ["armored", "super"]) {
      const s = make(seed, vehicle);
      s.start();
      // From the quay road 34 m in toward the town, along the road graph to
      // the pier, round the loop and back.
      const quayZ = mz * PORT.quayRoad, inward = Pr.x < 0 ? 1 : -1;
      const from = s.navigation.nearest({ x: Pr.x + inward * 34, z: quayZ });
      const out = s.navigation.findPath(from, { x: loop[0].x, z: loop[0].z });
      assert.ok(out.length >= 2, `${vehicle}: a route out to the pier`);
      const [la, lb, lc, ld] = Pr.loop.map(([x, z]) => ({ x, z }));
      const path = [{ x: from.x, z: from.z }, ...out.map((q) => ({ x: q.x, z: q.z })), la, lb, lc, ld, la, ...[...out].reverse().map((q) => ({ x: q.x, z: q.z })), { x: from.x, z: from.z }];
      s.police.forEach((c, k) => Object.assign(c, { x: from.x + inward * (8 + 6 * k), z: from.z, vx: 0, vz: 0 }));
      const h0 = Math.atan2(-(path[1].x - path[0].x), -(path[1].z - path[0].z));
      Object.assign(s.player, { x: from.x, z: from.z, angle: h0, vx: 0, vz: 0, speed: 6 });
      let policeOut = 0;
      const f = drive(s, path, 60 * 75, 6, (sim) => {
        sim.health = sim.hp = sim.maxHp;
        sim.result = null;
        // (On the pier strip or out on the platform.)
        for (const q of sim.police) if (q.state === "active" && Math.abs(q.z) > PORT.quay + 2 && (Math.abs(q.x - Pr.x) < 6 || (q.x > P.x0 && q.x < P.x1))) policeOut++;
      });
      assert.ok(f > 0, `${vehicle}: did not get out and back (at ${s.player.x.toFixed(1)},${s.player.z.toFixed(1)})`);
      assert.equal(s.stats.splashes || 0, 0, `${vehicle}: never in the water`);
      if (vehicle === "starter") assert.ok(policeOut > 0, "police followed out along the pier");
    }
  }
});

// A stand-in for the locations runtime (chunks and flames only count).
const fakeRuntime = () => ({ chunks: 0, fx: [], throwChunk() { this.chunks++; } });
const fakeSim = () => ({ elapsed: 0, eventId: 0, events: [], player: { x: 0, z: 0 }, coins: 0, run: {}, stats: {} });

test("port town: the lighthouse takes damage in stages (cracks and the light out, fire, explosion), falls into the sea and leaves a stump on its footprint", () => {
  const L = generatePort(1);
  const scene = new THREE.Scene(), rt = fakeRuntime(), sim = fakeSim();
  const lh = new Lighthouse(scene, L, rt);
  const car = { x: L.lighthouse.x, z: L.lighthouse.z - 4.6, vx: 0, vz: 12, y: 0 };
  sim.player = car;
  const ram = () => {
    sim.elapsed += 0.6;
    lh.touch(sim, car, 1.3, 12);
    lh.step(sim);
  };
  ram();
  assert.equal(lh.stage, 0, "one knock: damaged, still standing");
  assert.ok(lh.hp > 0 && rt.chunks > 0, "stones knocked off");
  while (lh.stage < 1) ram();
  assert.equal(lh.glass.visible, false, "stage 1: the lantern is smashed");
  assert.ok(lh.cracks.visible);
  while (lh.stage < 2) ram();
  assert.ok(lh.soot.visible, "stage 2: on fire");
  sim.elapsed += 1.3;
  lh.step(sim);
  assert.ok(rt.fx.some((f) => f.kind === "burn"), "flames");
  while (lh.stage < 3) ram();
  const blasts = sim.events.filter((e) => e.type === "explosion" && e.lighthouse);
  assert.ok(blasts.length >= 1 && blasts[0].major && blasts[0].y > 10, "a big explosion high up");
  // The tower falls (toward the sea) and goes under; the stump stays.
  for (let t = 0; t < 7; t += 0.1) {
    sim.elapsed += 0.1;
    lh.step(sim);
  }
  assert.ok(rt.fx.some((f) => f.kind === "dust"), "dust where it lands");
  assert.equal(lh.pivot.visible, false, "the standing tower is gone");
  assert.ok(lh.wreck.visible, "its broken sections lie on the ground");
  assert.ok(lh.stump.visible, "the stump");
  // The footprint stays the one solid: the loop round it is unchanged.
  const solid = L.obstacles.find((o) => o.kind === "lighthouse");
  assert.ok(solid && solid.w <= 7.5);
  const lanes = L.pier.loop;
  for (const [x, z] of lanes) assert.ok(Math.hypot(x - solid.x, z - solid.z) > 12);
  // And a new run puts it back up.
  lh.reset();
  assert.equal(lh.stage, 0);
  assert.ok(lh.pivot.visible && lh.glass.visible && !lh.stump.visible);
  // Explosions nearby damage it too.
  sim.events.push({ id: ++sim.eventId, type: "explosion", strength: 3, x: L.lighthouse.x + 6, z: L.lighthouse.z, chainDepth: 0 });
  lh.seen = 0;
  lh.step(sim);
  assert.ok(lh.hp > 20, `blast damage ${lh.hp}`);
  void LIGHTHOUSE;
});

test("port town: sailing ships' kit: kegs and powder explode in a chain, masts topple (no explosion), the deckhouse breaks", () => {
  const L = generatePort(1);
  const scene = new THREE.Scene(), rt = fakeRuntime(), sim = fakeSim();
  const hz = new DeckHazards(scene, L, rt);
  const onA = hz.list.filter((h) => h.spec.ship === "A");
  const keg = onA.find((h) => h.spec.type === "keg" && h.spec.z === L.ships[0].z);
  // A knock sets off the keg in the middle row: an explosion event.
  const car = { x: keg.spec.x, z: keg.spec.z - 1.6, y: PORT.deckH, vx: 0, vz: 6 };
  sim.player = car;
  hz.touch(sim, car, 1.2, 6);
  assert.equal(keg.state, "gone");
  assert.ok(sim.events.some((e) => e.type === "explosion" && e.hazard === keg));
  // The blast topples the mast beside it, a moment later the chain.
  for (let t = 0; t < 4; t += 0.1) {
    sim.elapsed += 0.1;
    hz.step(sim);
  }
  const masts = onA.filter((h) => h.spec.type === "mast");
  assert.ok(masts.some((m) => m.state === "gone"), "a mast fell");
  assert.ok(!sim.events.some((e) => e.type === "explosion" && masts.includes(e.hazard)), "masts do not explode");
  const fallen = masts.find((m) => m.state === "gone");
  assert.ok(Math.abs(new THREE.Euler().setFromQuaternion(fallen.live.quaternion).x) > 1.2, "lying over");
  // The deckhouse: a ram breaks it to its frame.
  const cabin = onA.find((h) => h.spec.type === "cabin");
  const c2 = { x: cabin.spec.x, z: cabin.spec.z - 2.6, y: PORT.deckH, vx: 0, vz: 10 };
  hz.touch(sim, c2, 1.2, 10);
  assert.equal(cabin.state, "gone");
  assert.ok(cabin.wreck.visible && !cabin.live.visible);
  // Reset: all back.
  hz.reset();
  assert.ok(hz.list.every((h) => h.state === "intact" && h.live.visible));
});
