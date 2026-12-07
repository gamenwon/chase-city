// PORT CITY (MAP 02): a harbour on the downtown frame, a third water;
// two ships with two gangways each, decks a car drives on and turns on;
// police, the target and the boss reach the decks by the same roads; cars
// that fall in the water are brought back; containers and loose pieces
// that fall in sink; CITY CHAOS runs on it unchanged.
import test from "node:test";
import assert from "node:assert/strict";
import { Simulation } from "../src/game/simulation.js";
import { mapGenerator, MAPS } from "../src/world/maps.js";
import { generatePort, validatePort, PORT, PORT_FRAME } from "../src/world/port.js";
import { generateCity } from "../src/world/citygen.js";
import { groundHeight } from "../src/game/jumps.js";
import { inWater } from "../src/game/water.js";
import { angleDelta } from "../src/game/config.js";
import { PLAYER_LINEUP } from "../src/game/vehicles.js";
import { resolveBuilding } from "../src/world/layout.js";
import { random } from "../scripts/autoplay.js";
import { BRANDS, SEA_BRANDS } from "../src/world/brands.js";

const make = (seed = 3, vehicle = "starter", mission = "cityChaos") =>
  new Simulation(mapGenerator(seed, "port"), { mission, vehicle, city: true, cityProfile: "mobile", cityGenerator: mapGenerator, random: random(seed), seed, stageMap: "port", destroyer: false, helicopter: false });
const aim = (p, t) => {
  const d = angleDelta(Math.atan2(-(t.x - p.x), -(t.z - p.z)), p.angle);
  return { left: d > 0.03, right: d < -0.03 };
};
// Drive a list of points with left/right only (pure pursuit).
function drive(s, pts, limit = 60 * 40, look = 7, each) {
  let i = 1;
  for (let f = 0; f < limit; f++) {
    const p = s.player;
    while (i < pts.length - 1 && Math.hypot(pts[i].x - p.x, pts[i].z - p.z) < look) i++;
    s.update(1 / 60, aim(p, pts[i]));
    s.police.forEach((c) => (c.state = c.state === "active" ? c.state : c.state));
    each?.(s, f);
    if (i === pts.length - 1 && Math.hypot(pts[i].x - p.x, pts[i].z - p.z) < 4) return f;
  }
  return -1;
}

test("port: MAP 02 on its own wider frame (V2.0: mainland 65-70% of DOWNTOWN's footprint), valid for many seeds", () => {
  assert.equal(MAPS.port.ready, true);
  assert.equal(MAPS.port.slot, "MAP 02");
  const city = generateCity(5);
  for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
    const L = generatePort(seed);
    assert.ok(validatePort(L).ok, `seed ${seed}: ${validatePort(L).problems}`);
    // V2.0 expansion: the mainland grew by 35-45% to 65-70% of DOWNTOWN's
    // footprint; the frame widened (150 m half) so the harbour, the ships
    // and the sea round them kept their size.
    assert.equal(L.raster.half, PORT_FRAME.half, "the port's own frame");
    assert.ok(L.raster.half > city.raster.half, "wider than downtown's");
    const land = ((L.ground.z1 - L.ground.z0) * (L.ground.x1 - L.ground.x0)) / (2 * city.raster.half) ** 2;
    assert.ok(land >= 0.65 && land <= 0.7, `mainland ${(land * 100).toFixed(1)}% of downtown's footprint`);
    const water = 1 - ((L.ground.z1 - L.ground.z0) * (L.ground.x1 - L.ground.x0)) / (2 * L.raster.half) ** 2;
    assert.ok(water > 0.45, `${(water * 100).toFixed(1)}% of the port frame is water (the ships are the big playground)`);
    assert.equal(L.ships.length, 2);
    for (const s of L.ships) assert.ok(s.gangways.length >= 2, "two ways on and off each ship");
    // The old town: historic houses, timber warehouses, the harbour cranes.
    assert.ok(L.buildings.filter((b) => b.warehouse && b.style === "historic").length >= 4);
    assert.ok(L.buildings.filter((b) => b.style === "historic" && !b.warehouse).length >= 15, "rows of historic houses");
    // (No downtown billboards or downtown giant sculptures; since the
    // environment pass, maritime rooftop landmarks only - a sea brand's own
    // fish, crab, lobster, octopus, shell, barrel or anchor.)
    assert.ok(L.buildings.every((b) => !b.billboard), "no billboards in the old town");
    assert.ok(L.buildings.every((b) => !b.sculpture || (b.landmark && SEA_BRANDS.includes(b.brand) && BRANDS[b.brand].sea.includes(b.sculpture))), "only maritime rooftop landmarks");
    // Decks twice the first ones (64 x 20 m): 80 x 32 m.
    for (const sh of L.ships) assert.ok(4 * sh.len * sh.beam >= 2 * 64 * 20, 'deck area doubled');
    // Every sailing ship: powder magazines, powder crates, oak kegs (all
    // explosive), two masts that topple, a deckhouse that breaks.
    for (const sh of L.ships) {
      const hz = L.features.find((f) => f.kind === 'hazards' && f.deck === sh.id).hazards;
      for (const t of ['magazine', 'powder', 'keg', 'mast', 'cabin']) assert.ok(hz.some((h) => h.type === t), `${sh.id} has ${t}`);
      assert.equal(hz.filter((h) => h.type === "mast").length, 2);
    }
    // The stone viaduct, the north strip's market / café / square sites,
    // mini passages, a hill street, the lighthouse pier; no court.
    // (Environment pass: now and then a second stone section - never more
    // than the composition asks for plus one.)
    assert.ok(L.overpasses.length >= 1 && L.overpasses.length <= Math.min(2, L.structure.wantViaducts + 1), `${L.overpasses.length} viaducts`);
    for (const op of L.overpasses) assert.equal(op.style, "stone");
    assert.ok(L.yards.some((y) => y.kind === "market") && L.yards.some((y) => y.kind === "cafe"));
    assert.ok(L.miniPassages.length >= 2, `mini passages ${L.miniPassages.length}`);
    assert.ok(L.mounds.some((m) => !m.ship), "a hill street");
    assert.ok(L.lighthouse && L.pier);
    assert.equal(L.locations.court, undefined);
    assert.equal(L.quayCranes.length, 2);
    // Gates with the NO ENTRY barrier on the three land sides.
    assert.equal(L.exits.length, 3);
  }
});

test("port: decks and gangways are heights the cars ride; the decks are wide enough to turn round", () => {
  const L = generatePort(2);
  for (const s of L.ships) {
    assert.equal(groundHeight(L.mounds, s.x, s.z), PORT.deckH);
    // (Ship 1 off the north quay, ship 2 off the south one.)
    const Q = s.side * PORT.quay;
    for (const g of s.gangways) {
      assert.ok(groundHeight(L.mounds, g, Q + s.side * 0.5) < 0.2, "gangway foot at the quay");
      const mid = groundHeight(L.mounds, g, (Q + s.zN) / 2);
      assert.ok(mid > 1 && mid < PORT.deckH - 0.5, "rising");
      assert.ok(groundHeight(L.mounds, g, s.zN + s.side * 0.2) > PORT.deckH - 0.05, "level with the deck at the top");
    }
    // Clear deck between the bulwarks: 2 x beam - bulwarks (> 16.4 m, the
    // widest turning circle in the lineup).
    assert.ok(2 * s.beam - 1.2 > 16.4);
    // Water all round the hull, not under the deck.
    assert.ok(!inWater(L, s.x, s.z));
    assert.ok(inWater(L, s.x, s.zS + s.side * 4));
  }
  const [A, B] = L.ships;
  assert.ok(A.z < L.ground.z0 && B.z > L.ground.z1, "ship 1 north of the town, ship 2 south");
});

for (const vehicle of PLAYER_LINEUP)
  test(`port: the ${vehicle} drives up a gangway, across the deck, turns round on it and back down`, () => {
    const s = make(4, vehicle);
    s.police = [];
    s.start();
    const A = s.layout.ships[0], [g0, g1] = A.gangways, sd = A.side, Q = sd * PORT.quay, QR = sd * PORT.quayRoad;
    // Start on the quay road under the first gangway.
    Object.assign(s.player, { x: g0, z: QR - sd * 8, angle: sd > 0 ? Math.PI : 0, vx: 0, vz: 0, speed: 8 });
    let maxY = 0, lowest = 99, splashes = 0;
    // Up the first gangway, a full lap of the deck loop (four turns, past
    // the containers and the explosive kit), and down the same gangway.
    const zA = A.z - sd * 7, zB = A.z + sd * 7;
    const path = [
      { x: g0, z: QR }, { x: g0, z: zA }, { x: g1, z: zA }, { x: g1, z: zB }, { x: g0, z: zB }, { x: g0, z: zA },
      { x: g0, z: A.zN - sd * 1 }, { x: g0, z: Q - sd * 2 }, { x: g0, z: QR },
    ];
    const f = drive(s, path, 60 * 60, 6, (sim) => {
      const p = sim.player;
      if (Math.abs(p.z - A.z) < 9 && p.x > g0 - 2 && p.x < g1 + 2) maxY = Math.max(maxY, p.y || 0);
      if (p.z > A.zMin + 2 && p.z < A.zMax - 2 && p.x > A.xW + 2 && p.x < A.xE - 2) lowest = Math.min(lowest, p.y || 0);
      splashes = sim.stats.splashes || 0;
    });
    assert.ok(f > 0, `${vehicle} did not get round (at ${s.player.x.toFixed(1)},${s.player.z.toFixed(1)})`);
    assert.ok(maxY > PORT.deckH - 0.2, `on the deck (${maxY.toFixed(2)})`);
    assert.ok(lowest > PORT.deckH - 0.2, "never dropped through the deck");
    assert.equal(splashes, 0, "never in the water");
  });

const SEEDS = (process.env.PORT_SEEDS || "1,2,3,4,5,6").split(",").map(Number);
test("port: police chase the player up the gangways and onto a deck (no one stuck at a ship entrance)", () => {
  let reached = 0;
  for (const seed of SEEDS) {
    const s = make(seed, "super");
    s.start();
    const A = s.layout.ships[seed % 2], [g0, g1] = A.gangways, sd = A.side, Q = sd * PORT.quay, QR = sd * PORT.quayRoad;
    Object.assign(s.player, { x: g0, z: QR - sd * 4, angle: sd > 0 ? Math.PI : 0, speed: 10 });
    // (The player is put here after the start: the police start a fair
    // way off along the quay road, not boxed in round the teleport spot.)
    s.police.forEach((c, k) => Object.assign(c, { x: Math.max(-86, Math.min(86, g0 + (k % 2 ? 1 : -1) * (34 + 6 * k))), z: QR, vx: 0, vz: 0 }));
    // Laps over the ship: up one gangway, across, down the other, round
    // the quay road, again.
    // (Lined up before each gangway, up and down: at full speed the
    // steering-only autopilot otherwise overshoots a 90-degree turn into a
    // 9 m gangway now and then and pins itself on a wall; the test is about
    // the police, not the autopilot's cornering.)
    const lap = [{ x: g0, z: QR }, { x: g0, z: Q - sd * 6 }, { x: g0, z: A.z - sd * 7 }, { x: g1 - 10, z: A.z - sd * 7 }, { x: g1, z: A.z - sd * 4 }, { x: g1, z: A.zN - sd * 2 }, { x: g1, z: QR }, { x: g0, z: QR }];
    const pts = [...lap, ...lap.slice(1), ...lap.slice(1), ...lap.slice(1)];
    const onDeck = new Set();
    const stuckAt = new Map();
    drive(s, pts, 60 * 70, 6, (sim, f) => {
      sim.health = sim.hp = sim.maxHp; // (the chase itself, not the damage)
      sim.result = null;
      sim.arrest = 0;
      for (const c of sim.police) {
        if (c.state !== "active") continue;
        if ((c.y || 0) > PORT.deckH - 0.3) onDeck.add(c.id);
        // At a gangway foot or top for more than 6 s without moving on.
        // (A car holding a roadblock or cordon slot, or standing off while
        // a cordon closes, is waiting on purpose, not stuck: the test keeps
        // the player from being arrested, so a cordon can stand as long as
        // the player is held.)
        const atEntrance = c.mode !== "block" && c.mode !== "standby" && A.gangways.some((g) => Math.abs(c.x - g) < 6 && (Math.abs(c.z - Q) < 4 || Math.abs(c.z - A.zN) < 4));
        if (f % 60 === 0) {
          const k = stuckAt.get(c.id);
          if (atEntrance && k && Math.hypot(c.x - k.x, c.z - k.z) < 1) k.n++;
          else stuckAt.set(c.id, { x: c.x, z: c.z, n: 0 });
          assert.ok((stuckAt.get(c.id)?.n || 0) < 6, `police ${c.id} stuck at a ship entrance`);
        }
      }
    });
    if (onDeck.size) reached++;
  }
  assert.ok(reached >= SEEDS.length - 1, `police reached a deck in ${reached} of ${SEEDS.length} chases`);
});

test("port: a car thrown off a deck (past the bulwark) falls in, splashes and is put back on the road; police too", () => {
  const s = make(5, "starter");
  s.police = [];
  s.start();
  const A = s.layout.ships[0];
  // On deck, heading out over the bow.
  const bowX = A.stern === "west" ? A.xE : A.xW, dir = A.stern === "west" ? 1 : -1;
  // (Thrown over the bow bulwark, as by a blast: just past it, at deck
  // height, still moving out.)
  Object.assign(s.player, { x: bowX + dir * 1.6, z: A.z, y: PORT.deckH, angle: Math.atan2(-dir, 0), vx: dir * 15, vz: 0, speed: 15, onMound: true, lastMound: s.layout.mounds.find((m) => m.deck && m.ship === A.id) });
  let splashed = false, sunkSeen = false;
  for (let f = 0; f < 60 * 4; f++) {
    s.update(1 / 60, {});
    if (s.player.sunk) sunkSeen = true;
    if (s.events.some((e) => e.type === "splash" && e.who === "player")) splashed = true;
  }
  assert.ok(splashed && sunkSeen, "fell in");
  assert.ok(!inWater(s.layout, s.player.x, s.player.z), "back on dry road");
  assert.equal(s.player.sunk, null);
  assert.equal(s.result, null, "no fail, no damage for it");
  // (No damage for the fall itself; put back on the deck lane by the bow
  // it may rub the bow bulwark as it rolls off: a scratch at most.)
  assert.ok(s.health > 98, `health ${s.health}`);
  // A police car in the water comes back on the road.
  const c = s.police[0] || null;
  void c;
  const s2 = make(6, "starter");
  s2.start();
  for (let f = 0; f < 30; f++) s2.update(1 / 60, {});
  const cop = s2.police.find((q) => q.state === "active");
  // (Open water off the quay: ships and the lighthouse platform move by
  // seed, so the first spot out there that really is water.)
  let spot = null;
  for (let k = 0; !spot && k < 40; k++) for (const sz of [1, -1]) if (!spot && inWater(s2.layout, -100 + k * 5, sz * 90)) spot = { x: -100 + k * 5, z: sz * 90 };
  assert.ok(spot, "open water");
  Object.assign(cop, { ...spot, y: 0, vx: 0, vz: 0 });
  s2.update(1 / 60, {});
  assert.ok(!inWater(s2.layout, cop.x, cop.z), "police out of the water");
  assert.ok(s2.stats.splashBy?.police >= 1);
});

test("port: CITY CHAOS runs a minute on the port (police, coins, destruction) without errors or anyone inside a solid", () => {
  for (const seed of [1, 2]) {
    const s = new Simulation(mapGenerator(seed, "port"), { mission: "cityChaos", vehicle: "monster", city: true, cityProfile: "mobile", cityGenerator: mapGenerator, random: random(seed), seed, stageMap: "port" });
    s.start();
    const nodes = s.navigation.nodes.filter((n) => !inWater(s.layout, n.x, n.z));
    let goal = nodes[0];
    for (let f = 0; f < 60 * 60 && !s.result; f++) {
      if (f % 240 === 0) goal = nodes[Math.floor(s.random() * nodes.length)];
      s.update(1 / 60, aim(s.player, goal));
      if (f % 30 === 0)
        for (const c of s.police.filter((q) => q.state === "active"))
          // (Up on the viaduct a car is clear of the ground's solids.)
          for (const b of c.level === 1 ? [] : s.nearSolids(c.x, c.z, 3)) assert.ok(!resolveBuilding({ x: c.x, z: c.z }, b, 0.5) || b.kind === "wreck", `police inside ${b.kind}`);
    }
    assert.equal(s.mapId, "port");
    assert.ok(s.police.length >= 1);
    assert.ok(s.chaos && s.elapsed > 5);
  }
});
