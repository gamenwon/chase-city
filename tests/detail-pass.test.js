// PORT CITY detail pass + common fixes: overpass pillars left carrying no
// deck come down with it (and none of the neighbours); collapsible
// buildings drawn with their map's own building model, cut into their
// cells; the timber harbour crane comes down and stays down; the
// harbour kit props exist; the options popup has the weather and BGM
// rows.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as THREE from "three";
import { Simulation } from "../src/game/simulation.js";
import { generateCity } from "../src/world/citygen.js";
import { createLayout } from "../src/world/layout.js";
import { breakPillar, overpassGapAt, pillarSolids } from "../src/game/overpass.js";
import { generatePort, PIER, PORT } from "../src/world/port.js";
import { ACCESS } from "../src/world/port-access.js";
import { BuildingCellsRenderer } from "../src/render/cells.js";
import { createBuildingCells } from "../src/game/buildings.js";
import { Cranes } from "../src/preview/locations/cranes.js";
import { FLYERS } from "../src/preview/locations/furniture.js";
import { inWater } from "../src/game/water.js";

test("overpass collapse (all maps): a pillar left with no deck either side comes down with the span (solid gone, heap left); pillars still holding deck stand; no chain beyond", () => {
  let checked = 0;
  for (let seed = 1; seed < 60 && checked < 3; seed++) {
    const L = generateCity(seed);
    if (!L.overpasses[0] || L.overpasses[0].pillars.length < 4) continue;
    const s = new Simulation(createLayout(), { cityGenerator: generateCity, seed, reinforcements: false, barricades: false });
    s.start();
    s.police = [];
    const op = s.overpasses[0], ps = op.pillars;
    // Break two pillars with one between them: its deck goes on both sides.
    const [a, mid, b] = [ps[0], ps[1], ps[2]];
    breakPillar(s, a);
    assert.ok(mid.alive, "one span down: the next pillar still holds the next span");
    breakPillar(s, b);
    assert.ok(overpassGapAt(op, mid.s - 1) && overpassGapAt(op, mid.s + 1));
    assert.equal(mid.alive, false, "the pillar between two fallen spans came down too");
    assert.ok(!pillarSolids(s).includes(mid), "its solid is gone");
    // Pillars beyond the fallen spans still carry deck and stand.
    for (const q of ps.slice(3)) if (!overpassGapAt(op, q.s - 1) || !overpassGapAt(op, q.s + 1)) assert.ok(q.alive, `pillar ${q.id} holding deck stands`);
    s.update(1 / 60, {});
    assert.ok(!s.solids.includes(mid));
    checked++;
  }
  assert.ok(checked >= 1);
});

test("collapsible buildings (all maps) are drawn with their map's building model, sliced into their wall cells", () => {
  for (const L of [generatePort(4), generateCity(3)]) {
    const r = new BuildingCellsRenderer(new THREE.Scene());
    r.setLayout(L);
    const { cells } = createBuildingCells(L);
    assert.ok(cells.length > 0);
    assert.equal(r.pieces.length, cells.length);
    const verts = r.pieces.filter(Boolean).map((g) => g.attributes.position.count);
    assert.ok(verts.length >= cells.length * 0.9, "almost every cell has its slice");
    // Real building detail per cell (windows, trims, roof), not one box.
    assert.ok(verts.reduce((a, b) => a + b, 0) / verts.length > 60, `${(verts.reduce((a, b) => a + b, 0) / verts.length).toFixed(0)} vertices a cell`);
    // A slice stays inside its cell (or past the building's outer face).
    cells.forEach((c, i) => {
      const g = r.pieces[i];
      if (!g) return;
      g.computeBoundingBox();
      const bb = g.boundingBox, b = L.buildings[c.building];
      const inner = (lo, hi, c0, c1, b0, b1) => (Math.abs(c0 - b0) < 0.01 || lo >= c0 - 0.01) && (Math.abs(c1 - b1) < 0.01 || hi <= c1 + 0.01);
      assert.ok(inner(bb.min.x, bb.max.x, c.x - c.w / 2, c.x + c.w / 2, b.x - b.w / 2, b.x + b.w / 2));
      assert.ok(inner(bb.min.z, bb.max.z, c.z - c.d / 2, c.z + c.d / 2, b.z - b.d / 2, b.z + b.d / 2));
    });
    // The port's halls are historic (pitched roof above the walls).
    if (L.port) assert.ok(r.pieces.some((g) => g && g.boundingBox.max.y > L.buildings.find((b) => b.destructible).h + 1.5), "a pitched roof");
  }
});

test("harbour cranes (PORT CITY): timber cranes on their solid feet; a hard hit at a leg brings one down; the wreck stays; the other stands", () => {
  const L = generatePort(1);
  // (The two quay cranes, plus the shipyard's timber crane.)
  const all = L.features.filter((f) => f.kind === "harborCrane");
  const fs = all.filter((f) => !f.shipyard);
  assert.equal(fs.length, 2);
  assert.equal(all.length - fs.length, 1, "the shipyard crane");
  for (const f of fs) for (const s of f.solids) assert.ok(L.obstacles.some((o) => o.kind === "craneFoot" && o.x === s.x && o.z === s.z), "feet are solids");
  const rt = { blast() {}, fx: [], throwChunk() {}, pending: [] };
  const cr = new Cranes(new THREE.Scene(), L, rt);
  // (V2.0 expansion: the cargo yard's container gantry is a crane too.)
  const gantries = L.features.filter((f) => f.kind === "containers" && f.crane);
  assert.equal(gantries.length, 1, "the cargo yard gantry");
  assert.equal(cr.list.length, all.length + gantries.length);
  const sim = { elapsed: 0, player: { x: 0, z: 0, vx: 0, vz: 0 }, police: [], stats: {}, city: { events: [], eventId: 0, traffic: [] } };
  const quay = cr.list.filter((c) => c.harbor), a = quay[0], foot = a.feet[0];
  const car = { x: foot.x, z: foot.z - 1.6, vx: 0, vz: 16 };
  cr.touch(sim, car, 1.2, 1);
  assert.equal(a.state, "falling");
  for (let t = 0; t < 2; t += 0.05) {
    sim.elapsed = t;
    cr.step(sim, t);
  }
  assert.equal(a.state, "down");
  assert.ok(a.frame.position.y < a.H * 0.4, "the frame lies low");
  assert.ok(a.spreader.position.y < 0, "the crate went into the harbour");
  assert.equal(quay[1].state, "up", "the other crane stands");
});

test("harbour kit and dressing: barrels, crates, wooden railings, a capstan; market stalls on the waterfront; shops and kegs on the lighthouse platform", () => {
  for (const k of ["barrel", "woodCrate", "woodRail", "capstan", "ropeCoil"]) assert.ok(FLYERS[k], k);
  const L = generatePort(2);
  const fl = L.features.flatMap((f) => f.flyers || []);
  const count = (k) => fl.filter((f) => f.kind === k).length;
  assert.ok(count("barrel") >= 30 && count("woodCrate") >= 20 && count("woodRail") >= 40, `${count("barrel")} barrels, ${count("woodCrate")} crates, ${count("woodRail")} railings`);
  assert.equal(L.features.filter((f) => f.deck === "A" || f.deck === "B").flatMap((f) => f.flyers).filter((f) => f.kind === "depotFence").length, 0, "no modern fences on the ships");
  // (The fish market stalls on the waterfront.)
  const apronStalls = fl.filter((f) => (f.kind === "stall" || f.kind === "fishStall") && Math.abs(f.z) > PORT.quay - 6 && Math.abs(f.z) < PORT.quay); // (both quays)
  assert.ok(apronStalls.length >= 8, `${apronStalls.length} waterfront stalls`);
  const P = L.pier.plat;
  assert.equal(L.buildings.filter((b) => b.pier).length, 3, "three waterfront shops");
  const onPlat = fl.filter((f) => f.x > P.x0 && f.x < P.x1 && f.z > P.z0 && f.z < P.z1);
  assert.ok(onPlat.length >= 30, `${onPlat.length} props on the lighthouse platform`);
  // (Explosive kegs still on the platform, but spread out: since the CARGO
  // RUN refinement no two within ACCESS.lighthouseSpacing of each other and
  // none on the strip, the loop or a delivery zone - port-access.js.)
  const kegs = L.features.find((f) => f.deck === "P").hazards;
  assert.ok(kegs.length >= 2, `${kegs.length} explosive kegs on the platform`);
  for (const a of kegs) for (const b of kegs) if (a !== b) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) >= ACCESS.lighthouseSpacing, "platform kegs spread out");
  // (V2.0 expansion: the pier and its platform moved out 40 m with the
  // wider mainland, x -50 -> -90 on the south-west corner.)
  assert.equal(inWater(L, (P.x0 + P.x1) / 2, (P.z0 + P.z1) / 2), false, "the platform is dry ground");
  for (const b of L.buildings.filter((q) => q.pier)) assert.equal(inWater(L, b.x, b.z), false, `shop at ${b.x},${b.z} on dry ground`);
});

test("options popup: weather (auto, day, night, snow, rain) and BGM test rows", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const pop = html.slice(html.indexOf('id="options"'), html.indexOf('id="dev-panel"'));
  for (const w of ["auto", "day", "night", "snow", "rain"]) assert.ok(pop.includes(`data-wx="${w}"`), w);
  for (const b of ["original", "A", "B", "C"]) assert.ok(pop.includes(`data-bgm="${b}"`), b);
});
