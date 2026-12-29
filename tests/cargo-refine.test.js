// V2.0 CARGO RUN refinement: destruction attribution (no unrelated far
// wrecks or explosions), the ship gangway mouths (nothing drawn across the
// way on), hills, PORT explosive density, lighthouse access and the
// randomized CARGO RUN destinations.
import test from "node:test";
import assert from "node:assert/strict";
import { Simulation } from "../src/game/simulation.js";
import { mapGenerator } from "../src/world/maps.js";
import { random } from "../scripts/autoplay.js";
import { ATTRIBUTION, policeLinked, crashAttribution, gatePoliceDeath } from "../src/game/attribution.js";
import { CONFIG } from "../src/game/config.js";
import { collidePolice } from "../src/game/police.js";
import { PortRenderer } from "../src/render/port.js";
import { generatePort, PORT } from "../src/world/port.js";
import { groundHeight } from "../src/game/jumps.js";

const ad = (a, b) => { let d = a - b; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
function citySim(map, seed, vehicle = "starter", mission = "cityChaos") {
  const s = new Simulation(mapGenerator(seed, map), { mission, city: true, cityProfile: "mobile", cityGenerator: mapGenerator, random: random(seed), seed, stageMap: map, vehicle });
  s.start();
  return s;
}

// ------------------------------------------------------------ attribution --
test("attribution: a police car is linked only when it is part of the chase near the player", () => {
  const s = citySim("downtown", 2);
  const p = s.player, c = s.police.find((q) => q.state === "active") || s.police[0];
  c.state = "active";
  Object.assign(c, { x: p.x + 20, z: p.z, mode: "pursuit" });
  assert.equal(policeLinked(s, c), true, "pursuer at 20 m");
  Object.assign(c, { x: p.x + ATTRIBUTION.pursuit + 5 });
  assert.equal(policeLinked(s, c), false, "pursuer beyond the pursuit radius");
  Object.assign(c, { x: p.x + 35, mode: "standby" });
  assert.equal(policeLinked(s, c), false, "a car on standby 35 m away is not in the chase");
  Object.assign(c, { x: p.x + ATTRIBUTION.near - 2 });
  assert.equal(policeLinked(s, c), true, "anything right by the player is in the scene");
  Object.assign(c, { x: p.x + 200, mode: "pursuit", playerHitAt: s.elapsed });
  assert.equal(policeLinked(s, c), true, "just hit by the player");
  assert.equal(crashAttribution(s, p.x + 200, p.z, { x: p.x + 200, z: p.z }, { x: p.x + 201, z: p.z }), null, "two far civilians: unrelated");
  assert.equal(crashAttribution(s, p.x + 5, p.z, { x: p.x + 5, z: p.z }), "near");
});

test("attribution: an unrelated police crash far from the chase never blows a car up; a pursuer crash near the player does", () => {
  const s = citySim("downtown", 3);
  const p = s.player;
  const c = s.police[0];
  c.state = "active";
  Object.assign(c, { x: p.x + 150, z: p.z + 150, mode: "standby", health: 0, lastDamageCause: "vehicle" });
  assert.equal(gatePoliceDeath(s, c), false);
  assert.ok(c.health > 0, "kept one point of health");
  Object.assign(c, { x: p.x + 12, z: p.z, mode: "pursuit", health: 0, lastDamageCause: "vehicle" });
  assert.equal(gatePoliceDeath(s, c), true);
  // Blasts (chains) and the player's own hits destroy it anywhere.
  for (const cause of ["blast", "rammed", "crushed", "gas", "building"]) {
    Object.assign(c, { x: p.x + 150, z: p.z + 150, mode: "standby", health: 0, lastDamageCause: cause });
    assert.equal(gatePoliceDeath(s, c), true, cause);
  }
});

test("attribution: a head-on police pair crash far from the player wrecks nobody; near the player it still does", () => {
  for (const [far, expectWreck] of [[true, false], [false, true]]) {
    const s = citySim("downtown", 4);
    s.policeEnabled = true;
    const p = s.player;
    const [a, b] = s.police;
    const ox = far ? p.x + 160 : p.x + 8, oz = far ? p.z + 160 : p.z + 8;
    for (const c of s.police) if (c !== a && c !== b) Object.assign(c, { state: "wreck", x: p.x - 400, z: p.z - 400 });
    Object.assign(a, { state: "active", x: ox - 1.2, z: oz, vx: 18, vz: 0, speed: 18, angle: -Math.PI / 2, mode: far ? "standby" : "pursuit", health: CONFIG.policeHealth, level: 0, y: 0 });
    Object.assign(b, { state: "active", x: ox + 1.2, z: oz, vx: -18, vz: 0, speed: 18, angle: Math.PI / 2, mode: far ? "standby" : "pursuit", health: CONFIG.policeHealth, level: 0, y: 0 });
    // The real pair contact (police.js), then the simulation's step decides.
    const dmg = collidePolice(a, b);
    assert.ok(dmg >= CONFIG.policeHealth, "the crash was a lethal one");
    s.update(1 / 60, {});
    const wrecked = [a, b].filter((c) => c.state === "wreck").length;
    if (expectWreck) assert.ok(wrecked >= 1, "near the player the crash wrecks them");
    else assert.equal(wrecked, 0, "far from the chase both survive, battered");
  }
});

test("attribution: in headless pursuits every civilian wreck and every police crash explosion is tied to the chase", { timeout: 600000 }, () => {
  let civ = 0, unrelated = 0, crashBooms = 0, farCrash = 0, spared = 0;
  for (const [map, seed] of [["downtown", 1], ["downtown", 3], ["port", 3], ["port", 4]]) {
    const s = citySim(map, seed);
    const rng = random(seed * 31 + 7), nodes = s.layout.graph?.nodes || [];
    let goal = null, route = [], replan = 0, seenS = 0, seenC = 0;
    const pick = () => { for (let k = 0; k < 30; k++) { const n = nodes[Math.floor(rng() * nodes.length)]; if (n && Math.hypot(n.x - s.player.x, n.z - s.player.z) > 60) return { x: n.x, z: n.z, level: 0 }; } return null; };
    while (s.elapsed < 45 && !s.result) {
      const p = s.player;
      if (!goal || Math.hypot(goal.x - p.x, goal.z - p.z) < 12) { goal = pick(); route = []; }
      if (goal && (s.elapsed >= replan || !route.length)) { route = [...(s.navigation.findPath({ x: p.x, z: p.z, level: p.level }, goal) || []), goal]; replan = s.elapsed + 1; }
      while (route.length > 1 && Math.hypot(route[0].x - p.x, route[0].z - p.z) < 5) route.shift();
      const tg = route[0] || goal || p, d = ad(Math.atan2(-(tg.x - p.x), -(tg.z - p.z)), p.angle);
      s.update(1 / 60, { left: d > 0.04, right: d < -0.04 });
      for (const e of s.events) {
        if (e.id <= seenS) continue; seenS = e.id;
        if (e.type === "explosion" && ["vehicle", "wall", "barricade"].includes(e.cause)) { crashBooms++; if (Math.hypot(e.x - p.x, e.z - p.z) > ATTRIBUTION.pursuit + 2) farCrash++; }
      }
      for (const e of s.city?.events || []) {
        if (e.id <= seenC) continue; seenC = e.id;
        if (e.type === "traffic" && e.action === "wreck") { civ++; if (!e.attr) unrelated++; }
      }
    }
    spared += (s.city?.stats.unlinkedSpared || 0) + (s.stats.unlinkedSpared || 0);
  }
  assert.ok(civ > 0, "there were civilian wrecks to look at");
  assert.equal(unrelated, 0, "no civilian wreck without attribution");
  assert.equal(farCrash, 0, `no police crash explosion beyond the pursuit radius (of ${crashBooms})`);
  assert.ok(spared > 0, "unrelated crashes did happen and were spared");
});

// ---------------------------------------------------------- gangway mouth --
test("ship gangways: nothing is drawn across the way on at either ship (24 seeds)", () => {
  const R = Object.create(PortRenderer.prototype);
  let mouths = 0;
  for (let seed = 1; seed <= 24; seed++) {
    const L = generatePort(seed);
    for (const s of L.ships) {
      const list = [];
      R.buildShip(list, s, L);
      const ramps = L.mounds.filter((q) => q.ramp && q.ship === s.id);
      for (const m of ramps) R.buildGangway(list, m, L.mounds);
      for (const m of ramps) {
        mouths++;
        const zN = s.z - s.side * s.beam;
        const x0 = m.x - m.w + 0.25, x1 = m.x + m.w - 0.25, za = m.z - m.uz * m.len, zb = zN + s.side * 2.5, z0 = Math.min(za, zb), z1 = Math.max(za, zb);
        let above = 0;
        for (const g of list) {
          const q = g.attributes.position.array;
          for (let k = 0; k < q.length; k += 9) {
            const cx = (q[k] + q[k + 3] + q[k + 6]) / 3, cy = (q[k + 1] + q[k + 4] + q[k + 7]) / 3, cz = (q[k + 2] + q[k + 5] + q[k + 8]) / 3;
            if (cx < x0 || cx > x1 || cz < z0 || cz > z1) continue;
            if (cy >= Math.max(groundHeight(L.mounds, cx, cz), 0.6) + 0.15) above++;
          }
        }
        assert.equal(above, 0, `seed ${seed} ship ${s.id} gangway at x ${m.x.toFixed(1)}: ${above} triangles above the driving surface`);
      }
    }
  }
  assert.ok(mouths >= 48, `checked ${mouths} gangway mouths`);
});

// ------------------------------------------------------------------ hills --
const FIVE = ["starter", "mini", "super", "monster", "armored"];
function hillSim(map, seed, vehicle) {
  const s = citySim(map, seed, vehicle);
  s.police = []; s.policeEnabled = false;
  s.city.traffic = []; s.city.pedestrians = [];
  return s;
}
test("hills: a car knocked off a tall hill street's edge drives straight back onto it - no invisible wall (all five)", () => {
  for (const veh of FIVE) {
    const s = hillSim("downtown", 1, veh);
    const m = s.layout.mounds.find((q) => q.hill && q.tall);
    assert.ok(m, "a tall hill");
    const p = s.player, nx = -m.uz, nz = m.ux, k = -0.5;
    const x0 = m.x + m.ux * k * m.len, z0 = m.z + m.uz * k * m.len;
    Object.assign(p, { x: x0, z: z0, y: groundHeight(s.layout.mounds, x0, z0), angle: Math.atan2(-m.ux, -m.uz), vx: 0, vz: 0, speed: 0, level: 0, onMound: true });
    s.previousPlayer = { x: x0, z: z0 };
    const lat = () => (p.x - m.x) * nx + (p.z - m.z) * nz;
    // Shoved sideways off the street (as by a police car), onto the side band.
    for (let i = 0; i < 120 && lat() < m.w + 0.7; i++) { p.x += nx * 0.12; p.z += nz * 0.12; p.vx = nx * 5; p.vz = nz * 5; s.update(1 / 60, { brake: true }); }
    assert.ok(lat() > m.w + 0.2, `${veh}: off the edge (${lat().toFixed(2)} > ${m.w})`);
    let blocks = 0, last = -1;
    for (let i = 0; i < 240 && lat() > m.w - 1.5; i++) {
      const al = (p.x - m.x) * m.ux + (p.z - m.z) * m.uz, tx = m.x + m.ux * (al + 7), tz = m.z + m.uz * (al + 7);
      const da = ad(Math.atan2(-(tx - p.x), -(tz - p.z)), p.angle);
      s.update(1 / 60, { left: da > 0.05, right: da < -0.05 });
      if (p.hillBlocked === s.elapsed && last !== s.elapsed) (blocks++, (last = s.elapsed));
    }
    assert.equal(blocks, 0, `${veh}: bounced ${blocks} times on the way back`);
    assert.ok(lat() <= m.w - 1.5, `${veh}: back on the street`);
  }
});

test("hills: an ordinary hill street is driven onto from beside it (an alley, a car park) at its crest; the tall hill's side still stops every car", () => {
  for (const veh of FIVE) for (const tall of [false, true]) {
    const s = hillSim("downtown", 2, veh);
    s.layout.buildings = []; s.staticSolids = []; s.solids = []; s.solidGridFor = null; s.city.props = []; s.city.grid?.clear?.();
    const m = s.layout.mounds.filter((q) => q.hill && !!q.tall === tall).sort((a, b) => b.h - a.h)[0];
    assert.ok(m, `a ${tall ? "tall" : "ordinary"} hill`);
    const p = s.player, nx = -m.uz, nz = m.ux;
    const x0 = m.x + nx * (m.w + 4), z0 = m.z + nz * (m.w + 4);
    Object.assign(p, { x: x0, z: z0, y: 0, angle: Math.atan2(nx, nz), vx: -nx * 9, vz: -nz * 9, speed: 9, level: 0, onMound: false });
    s.previousPlayer = { x: x0, z: z0 };
    let blocks = 0, last = -1;
    for (let i = 0; i < 60; i++) { s.update(1 / 60, {}); if (p.hillBlocked === s.elapsed && last !== s.elapsed) (blocks++, (last = s.elapsed)); }
    const lat = (p.x - m.x) * nx + (p.z - m.z) * nz;
    if (tall) assert.ok(blocks > 0 && lat > m.w, `${veh}: the tall hill's side (${m.h} m) is a wall`);
    else {
      assert.equal(blocks, 0, `${veh}: onto an ordinary hill (${m.h.toFixed(2)} m) from beside`);
      assert.ok(lat < m.w, `${veh}: up on the street`);
    }
  }
});

test("hills: every car drives over every hill street both ways, at an angle, and pulls away after stopping on the slope (DOWNTOWN and PORT)", { timeout: 600000 }, () => {
  for (const [map, seed] of [["downtown", 3], ["port", 2]]) for (const veh of FIVE) {
    const L0 = mapGenerator(seed, map);
    for (const m of L0.mounds.filter((q) => q.crest && q.hill)) for (const dir of [1, -1]) for (const [ang, k0] of [[0, -1], [0.3, -1], [0, -0.45]]) {
      const s = hillSim(map, seed, veh);
      const ux = m.ux * dir, uz = m.uz * dir, nx = -uz, nz = ux;
      const back = k0 === -1 ? m.len + 12 : -k0 * m.len;
      const sx = m.x - (Math.cos(ang) * ux - Math.sin(ang) * nx) * back, sz = m.z - (Math.cos(ang) * uz - Math.sin(ang) * nz) * back;
      const p = s.player, y = groundHeight(s.layout.mounds, sx, sz);
      Object.assign(p, { x: sx, z: sz, y, angle: Math.atan2(-(m.x - sx), -(m.z - sz)), vx: 0, vz: 0, speed: 0, level: 0, onMound: y > 0 });
      s.previousPlayer = { x: sx, z: sz };
      if (k0 !== -1) for (let i = 0; i < 30; i++) s.update(1 / 60, { brake: true });
      const tx = m.x + ux * (m.len + 10), tz = m.z + uz * (m.len + 10);
      let blocks = 0, last = -1, done = false;
      for (let i = 0; i < 60 * 12 && !done; i++) {
        const da = ad(Math.atan2(-(tx - p.x), -(tz - p.z)), p.angle);
        s.update(1 / 60, { left: da > 0.05, right: da < -0.05 });
        if (p.hillBlocked === s.elapsed && last !== s.elapsed) (blocks++, (last = s.elapsed));
        done = (p.x - m.x) * ux + (p.z - m.z) * uz > m.len + 4;
      }
      assert.ok(done && !blocks, `${map} ${seed} ${veh} hill ${m.x},${m.z} dir ${dir} angle ${ang} start ${k0}: done ${done}, ${blocks} blocks`);
    }
  }
});

// ------------------------------------------- PORT explosives and access --
import { ACCESS, PORT_SIZES, EXPLOSIVE, accessAreas, inAccess, lighthouseArea, lighthouseZone } from "../src/world/port-access.js";
import { findChokepoints } from "../src/game/chokepoints.js";
import { reachGrid } from "../src/world/reach.js";
const HALF = { magazine: [3.4, 1.5], powder: [3.05, 1.25], keg: [0.9, 0.9], drums: [0.9, 0.9], barrels: [1.7, 0.9], tank: [3.4, 1.5], hazmat: [3.05, 1.25], still: [1.1, 1.1], pump: [0.8, 1.7], cart: [1.2, 0.8] };

test("port access: the access module's port sizes are the port's own", () => {
  for (const k of Object.keys(PORT_SIZES)) assert.equal(PORT_SIZES[k], PORT[k], k);
});

test("port explosives (20 seeds): none on a gangway, a deck mouth or loop lane, a lighthouse strip, mouth or loop, or a delivery zone; lighthouse ones 12 m apart; optional deck ones kept", () => {
  let lh = 0, lights = 0;
  for (let seed = 1; seed <= 20; seed++) {
    const L = generatePort(seed);
    const piers = [L.pier, ...(L.piers || [])];
    lights += piers.length;
    const areas = accessAreas(L.ships, piers);
    const hz = L.features.flatMap((f) => f.hazards || []).filter((h) => EXPLOSIVE.has(h.type));
    for (const h of hz) {
      const a = inAccess(areas, h, HALF[h.type]);
      assert.equal(a, null, `seed ${seed}: ${h.type} at ${h.x.toFixed(1)},${h.z.toFixed(1)} on the ${a?.kind}`);
    }
    const inLh = (h) => piers.some((P) => lighthouseArea(P).some((r) => h.x > r.x0 && h.x < r.x1 && h.z > r.z0 && h.z < r.z1));
    const near = hz.filter(inLh);
    lh += near.length;
    for (let i = 0; i < near.length; i++) for (let j = i + 1; j < near.length; j++) assert.ok(Math.hypot(near[i].x - near[j].x, near[i].z - near[j].z) >= ACCESS.lighthouseSpacing, `seed ${seed}: lighthouse explosives in a cluster`);
    for (const s of L.ships) {
      const own = hz.filter((h) => h.ship === s.id);
      assert.ok(own.length >= 4, `seed ${seed}: ship ${s.id} keeps its optional explosives (${own.length})`);
      assert.ok(own.some((h) => h.type === "magazine" || h.type === "powder"), `seed ${seed}: ship ${s.id} keeps a big one`);
    }
    // Their solids went with them: every hazard solid has its hazard.
    const ids = new Set(L.features.flatMap((f) => f.hazards || []).map((h) => `${h.x.toFixed(2)},${h.z.toFixed(2)}`));
    for (const q of L.obstacles.filter((q) => q.kind === "hazard")) assert.ok(ids.has(`${q.x.toFixed(2)},${q.z.toFixed(2)}`), `seed ${seed}: an orphan hazard solid`);
  }
  assert.ok(lh / lights <= 3, `at most 3 explosives per lighthouse district on average (${(lh / lights).toFixed(2)})`);
});

test("lighthouse access (20 seeds): a 12 m strip and 12 m loop - in the solids, the nav graph and the chokepoints - reached by the widest car", () => {
  for (let seed = 1; seed <= 20; seed++) {
    const L = generatePort(seed);
    const piers = [L.pier, ...(L.piers || [])];
    const g = reachGrid(L, 1.2);
    const chokes = findChokepoints(L);
    for (const P of piers) {
      assert.equal(P.w, ACCESS.pierW);
      // The parapets either side of the strip are 12 m apart.
      const near = Math.min(Math.abs(P.plat.z0), Math.abs(P.plat.z1));
      const walls = L.obstacles.filter((q) => q.kind === "pierWall" && q.z * P.mz > 0 && q.d > q.w && Math.abs(q.x - P.x) < P.w && Math.abs(q.z) + q.d / 2 <= near + 0.01 && Math.abs(q.z) > PORT.quay);
      const inner = walls.map((q) => Math.abs(q.x - P.x) - q.w / 2);
      assert.ok(inner.length >= 2 && inner.every((v) => v >= ACCESS.pierW / 2 - 0.01), `seed ${seed}: parapets ${inner}`);
      // The nav graph's ways round the loop are 12 m.
      const loopEdges = L.graph.edges.filter((e) => e.pier && e.onDeck && e.pts.every((q) => P.loop.some(([x, z]) => Math.abs(x - q.x) < 0.01 && Math.abs(z - q.z) < 0.01)));
      assert.equal(loopEdges.length, 4);
      for (const e of loopEdges) assert.equal(e.width, ACCESS.loopW);
      // A chokepoint for the strip (police take it a few at a time).
      assert.ok(chokes.some((c) => c.kind === "pier" && Math.abs(c.x - P.x) < 1), `seed ${seed}: the strip is a chokepoint`);
      // The zone: on the loop, at ground level, reached by the widest car.
      const z = lighthouseZone(P);
      assert.ok(g.reaches(z.x, z.z, 1), `seed ${seed}: zone reached`);
      assert.equal(groundHeight(L.mounds, z.x, z.z), 0);
    }
  }
});

test("police congestion: reinforcements never spawn on a ship's deck or a lighthouse platform", () => {
  const s = citySim("port", 4, "starter", "cargoRun");
  const nav = s.navigation;
  assert.equal(typeof nav.noSpawn, "function");
  const deckNodes = nav.nodes.filter((n) => s.layout.ships.some((q) => Math.abs(n.x - q.x) < q.len && Math.abs(n.z - q.z) < q.beam));
  assert.ok(deckNodes.length > 0 && deckNodes.every((n) => nav.noSpawn(n)));
  const P = s.layout.pier;
  for (const [x, z] of P.loop) assert.ok(nav.noSpawn({ x, z }), "lighthouse loop corner");
  assert.equal(nav.noSpawn({ x: 0, z: 0 }), false, "the town square");
});

// ---------------------------------------------- CARGO RUN destinations --
// (9th round: two packages, one to each destination, placed by route
// length; the RC1 tests of six packages over ships and lighthouses -
// lighthouse destinations, the platform package, the 6-package plan caps -
// are replaced by these.)
import { CARGO, cargoSpots, cargoDests, planCargo, routeLength } from "../src/game/cargo.js";
import { MISSIONS } from "../src/game/missions.js";
test("CARGO RUN destinations (24 seeds, PORT and DOWNTOWN): one package to each of the two destinations; seeded, varied; every leg inside its route-length band", () => {
  const B = CARGO.legs, within = ([lo, hi], v) => v >= lo && v <= hi;
  for (const map of ["port", "downtown"]) {
    const plans = new Set(), firsts = new Set();
    let inBand = 0;
    for (let seed = 1; seed <= 24; seed++) {
      const a = citySim(map, seed, "starter", "cargoRun"), b = citySim(map, seed, "starter", "cargoRun");
      const pa = a.pickups.filter((q) => q.cargo), pb = b.pickups.filter((q) => q.cargo);
      assert.deepEqual(pa.map((q) => [q.x, q.z, q.ship]), pb.map((q) => [q.x, q.z, q.ship]), `${map} ${seed}: the same seed, the same plan`);
      plans.add(pa.map((q) => `${q.place}@${Math.round(q.x)},${Math.round(q.z)}>${q.ship}`).join());
      firsts.add(pa[0].ship);
      const keys = Object.keys(a.cargo.zones);
      assert.equal(keys.length, 2, `${map} ${seed}: two destinations`);
      assert.deepEqual(pa.map((q) => q.ship).sort(), [...keys].sort(), `${map} ${seed}: one package each`);
      // Package 1 (the first listed) is the nearer from the start, by road and in a straight line.
      const st = a.layout.start, [p1, p2] = pa;
      assert.ok(Math.hypot(p1.x - st.x, p1.z - st.z) < Math.hypot(p2.x - st.x, p2.z - st.z), `${map} ${seed}: package 1 nearer`);
      const L = a.cargo.legs;
      // (A leg to or from a ship's deck weighs CARGO.deckExtra more.)
      const deck = (k) => (a.cargo.dests[k].kind === "ship" ? CARGO.deckExtra : 0), [k1, k2] = a.cargo.plan;
      const W = [L[0], L[1] + deck(k1), L[2] + deck(k1), L[3] + deck(k2)], total = W.reduce((x, y) => x + y, 0);
      // The legs are real route lengths.
      assert.ok(Math.abs(L[0] - routeLength(a.navigation, a.player, p1)) < 1, `${map} ${seed}: leg 1`);
      assert.ok(Math.abs(L[1] - routeLength(a.navigation, p1, a.cargo.zones[p1.ship])) < 1, `${map} ${seed}: leg 2`);
      if (within(B.first, W[0]) && within(B.carry, W[1]) && within(B.between, W[2]) && within(B.carry, W[3]) && within(B.total, total)) inBand++;
      // (When no pair of places fits every band, the nearest plan: never far out.)
      assert.ok(a.cargo.legsOff <= 40, `${map} ${seed}: legs ${L} ${a.cargo.legsOff.toFixed(0)} m outside the bands`);
      // Clear of the zones, apart.
      for (const q of pa) for (const z of Object.values(a.cargo.zones)) assert.ok(Math.hypot(q.x - z.x, q.z - z.z) >= CARGO.spacing - 0.01, `${map} ${seed}: a package by a zone`);
      assert.ok(Math.hypot(p1.x - p2.x, p1.z - p2.z) >= CARGO.spacing - 0.01);
    }
    assert.ok(inBand >= 18, `${map}: ${inBand}/24 plans inside every band`);
    assert.ok(plans.size >= 20, `${map}: varied plans: ${plans.size}`);
    assert.equal(firsts.size, 2, `${map}: either destination first`);
  }
});

test("CARGO RUN: a package is unloaded only in its own destination's zone (not the other's); HUD reads DELIVER TO; one delivered is not yet the clear", () => {
  for (const map of ["port", "downtown"]) {
    const s = citySim(map, 1, "starter", "cargoRun");
    s.police = []; s.policeEnabled = false; s.destroyer = null; s.destroyerDueAt = Infinity;
    const q = s.pickups.find((x) => x.cargo);
    const put = (x, z, y = 0) => Object.assign(s.player, { x, z, y, vx: 0, vz: 0, speed: 0, level: 0 });
    put(q.x, q.z);
    s.update(1 / 60, {});
    assert.equal(s.cargo.carried[0], q);
    const d = s.cargo.dests[q.ship];
    assert.equal(MISSIONS.cargoRun.guide(s).name, `DELIVER TO ${d.label}`);
    assert.match(MISSIONS.cargoRun.hud(s), new RegExp(`운송 0 / 2 · DELIVER TO ${d.label}`));
    for (const k of Object.keys(s.cargo.zones).filter((k) => k !== q.ship)) {
      const z = s.cargo.zones[k];
      put(z.x, z.z, z.y);
      s.update(1 / 60, {});
      assert.equal(s.cargo.delivered, 0, `${map}: not at ${k}`);
    }
    const z = s.cargo.zones[q.ship];
    put(z.x, z.z, z.y);
    s.update(1 / 60, {});
    assert.equal(s.cargo.delivered, 1);
    assert.equal(q.state, "delivered");
    assert.equal(s.cargo.carried.length, 0);
    assert.equal(s.result, null, `${map}: one of two`);
  }
});

test("CARGO RUN plan: inside the bands when the places allow; package 1 always the nearer; the nearest plan when nothing fits", () => {
  // A straight road: the route length is the distance.
  const nav = { findPath: (a, b) => [{ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }] };
  const from = { x: 0, z: 0 };
  const dests = [{ key: "A", zone: { x: 200, z: 0 } }, { key: "B", zone: { x: -200, z: 0 } }];
  const spots = [];
  for (let x = -240; x <= 240; x += 40) for (let z = -240; z <= 240; z += 40) spots.push({ x, z, kind: "grid" });
  for (let r = 1; r <= 60; r++) {
    const p = planCargo(nav, from, spots, dests, random(r));
    const [a, b] = p.spots;
    assert.ok(Math.hypot(a.x, a.z) < Math.hypot(b.x, b.z), "package 1 nearer the start");
    assert.notEqual(p.dests[0].key, p.dests[1].key);
    assert.equal(p.off, 0, `seed ${r}: in the bands ${p.legs}`);
  }
  // Nothing in the bands (all far): still a plan, the nearest.
  const far = [{ x: 900, z: 0 }, { x: 950, z: 10 }, { x: -900, z: 0 }];
  const p = planCargo(nav, from, far, dests, random(1));
  assert.ok(p && p.off > 0 && p.spots.length === 2);
});

test("CARGO RUN places: every spot off the lighthouse platforms and piers, on level ground, apart (20 seeds)", () => {
  for (let seed = 1; seed <= 20; seed++) {
    const L = mapGenerator(seed, "port");
    const spots = cargoSpots(L, cargoDests(L).map((d) => d.zone));
    assert.ok(spots.length >= 12, `seed ${seed}: ${spots.length} places`);
    for (const P of [L.pier, ...(L.piers || [])].filter(Boolean))
      for (const q of spots) assert.ok(!(q.x > P.plat.x0 - 2 && q.x < P.plat.x1 + 2 && q.z > P.plat.z0 - 2 && q.z < P.plat.z1 + 2), `seed ${seed}: ${q.kind} on a platform`);
    for (const q of spots) assert.ok(groundHeight(L.mounds || [], q.x, q.z) < 0.25);
  }
});
