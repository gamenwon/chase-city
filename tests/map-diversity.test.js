// Map diversity pass: every run (and every RETRY) of DOWNTOWN and PORT
// CITY draws a new seed and with it a new composition (Elevated-Road
// Dominant, Hill Dominant, Dense Urban, Open Road, Balanced Mixed, or a mix)
// and a new structure: road lines, widths and narrow lanes, avenues,
// elevated roads (count, place, length, height), hills, blocks, buildings,
// MINI passages; on the port the lighthouse pier and platform too. Every map
// is validated (reach for the widest class and the mini, a drive-through
// building, the composition's hills) before play, a bad one regenerated
// (bounded), and a seed always gives the same map. Past the playable edge a
// drawn-only background (distant city / offshore vessels and a far shore)
// that never touches the playable map.
import test from "node:test";
import assert from "node:assert/strict";
import { composition, PROFILES, RANGES } from "../src/world/composition.js";
import { generateCity, rampLength, overpassHeight } from "../src/world/citygen.js";
import { generatePort } from "../src/world/port.js";
import { playableProblems } from "../src/world/reach.js";
import { passageReport } from "../src/world/passages.js";
import { backgroundPlan, backdropKind, vesselAt, LANE, NEAR_SIZE } from "../src/world/background.js";
import { mapGenerator } from "../src/world/maps.js";
import { inWater } from "../src/game/water.js";

const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const city = new Map(), port = new Map();
const C = (s) => city.get(s) ?? city.set(s, generateCity(s)).get(s);
const P = (s) => port.get(s) ?? port.set(s, generatePort(s)).get(s);
const W = ["elevated", "hill", "dense", "open"];

test("composition: one of five tendencies (or a mix) by seed, weights inside the validated ranges, never dense and open both high; the same seed the same", () => {
  const labels = new Set();
  for (let s = 1; s <= 80; s++) {
    const c = composition(s);
    assert.deepEqual(composition(s), c, "reproducible");
    assert.ok(PROFILES.includes(c.label));
    labels.add(c.label);
    for (const k of W) assert.ok(c[k] >= RANGES.base[0] - 0.005 && c[k] <= 1, `${s} ${k} ${c[k]}`);
    if (c.label === "balanced") for (const k of W) assert.ok(c[k] >= RANGES.balanced[0] - 0.005 && c[k] <= RANGES.balanced[1] + 0.005);
    else {
      assert.ok(c[c.label] >= RANGES.lead[0] - 0.005, `${s}: the lead weight`);
      for (const k of W) assert.ok(k === c.label || c[k] <= RANGES.second[1] + 0.005, `${s}: ${k} under the lead`);
    }
    assert.ok(!(c.dense >= 0.75 && c.open >= 0.75), "dense and open pull against each other");
  }
  assert.equal(labels.size, 5, "all five tendencies turn up");
  // In-between maps: a lead with a second tendency rising.
  let mixed = 0;
  for (let s = 1; s <= 80; s++) {
    const c = composition(s);
    if (c.label !== "balanced" && W.some((k) => k !== c.label && c[k] >= RANGES.second[0])) mixed++;
  }
  assert.ok(mixed >= 15, `${mixed} mixed maps`);
});

test("DOWNTOWN: twelve seeds, twelve different structures (lines, avenues, widths, narrow lanes, elevated roads, hills, blocks, buildings); the same seed the same map", () => {
  const prints = new Set(), widths = new Set(), opCounts = new Set(), heights = new Set(), lines = new Set(), labels = new Set();
  const builtN = [], narrowM = [];
  for (const s of SEEDS) {
    const L = C(s), st = L.structure;
    labels.add(L.composition.label);
    lines.add(`${st.lines.x}x${st.lines.z}`);
    for (const e of L.graph.edges) if (e.kind === "road" && !e.foot) widths.add(e.width);
    opCounts.add(L.overpasses.length);
    for (const op of L.overpasses) heights.add(op.H.toFixed(1));
    builtN.push(L.buildings.length);
    narrowM.push(L.graph.edges.filter((e) => e.narrow).reduce((a, e) => a + Math.hypot(e.pts.at(-1).x - e.pts[0].x, e.pts.at(-1).z - e.pts[0].z), 0));
    prints.add(JSON.stringify([st.lines, st.avenues, st.narrowLanes, L.overpasses.map((op) => [Math.round(op.a.x), Math.round(op.a.z), Math.round(op.L)]), L.features.filter((q) => q.kind === "hillstreet").length, L.buildings.length]));
  }
  assert.equal(prints.size, SEEDS.length, "every seed its own structure");
  assert.ok(labels.size >= 4, `${labels.size} tendencies in twelve maps`);
  assert.ok(lines.size >= 4, `${[...lines].join(" ")} road line grids`);
  assert.ok([...widths].some((w) => w <= 7.5), "narrow single-lane streets");
  assert.ok([...widths].some((w) => w >= 14), "wide avenues");
  assert.ok(widths.size >= 6, `${[...widths].join(",")} road widths`);
  assert.ok(opCounts.size >= 2 && Math.max(...opCounts) >= 2, `elevated roads per map: ${[...opCounts]}`);
  assert.ok(heights.size >= 3, `deck heights ${[...heights]}`);
  assert.ok(Math.max(...builtN) - Math.min(...builtN) >= 15, `buildings ${Math.min(...builtN)}-${Math.max(...builtN)}`);
  assert.ok(narrowM.filter((m) => m > 0).length >= 3 && narrowM.some((m) => m === 0 || m < 100), "narrow lanes in some maps, not all");
  // Reproducible: the same seed, the same map.
  const again = generateCity(5);
  assert.deepEqual(JSON.stringify([again.buildings, again.graph, again.overpasses.map((o) => o.pts)]), JSON.stringify([C(5).buildings, C(5).graph, C(5).overpasses.map((o) => o.pts)]));
});

test("DOWNTOWN: the tendency shows - Elevated-Road Dominant maps get more elevated roads, Dense Urban more MINI passages and narrow lanes, Open Road wider streets", () => {
  const by = (pick) => {
    const g = {};
    for (let s = 1; s <= 40; s++) {
      const L = s <= 12 ? C(s) : generateCity(s);
      (g[L.composition.label] ||= []).push(pick(L));
    }
    return g;
  };
  const mean = (a = []) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
  const ops = by((L) => L.overpasses.length);
  const rest = Object.entries(ops).filter(([k]) => k !== "elevated").flatMap(([, v]) => v);
  assert.ok(mean(ops.elevated) >= mean(rest) + 0.5, `elevated ${mean(ops.elevated).toFixed(2)} vs ${mean(rest).toFixed(2)}`);
  const minis = by((L) => L.miniPassages.length);
  assert.ok(mean(minis.dense) > mean(minis.open), `minis dense ${mean(minis.dense).toFixed(1)} vs open ${mean(minis.open).toFixed(1)}`);
  const avgW = by((L) => mean(L.graph.edges.filter((e) => e.kind === "road" && !e.avenue && !e.ring && !e.foot).map((e) => e.width)));
  assert.ok(mean(avgW.open) > mean(avgW.dense) + 0.8, `street width open ${mean(avgW.open).toFixed(1)} vs dense ${mean(avgW.dense).toFixed(1)}`);
});

test("DOWNTOWN elevated roads: each 80 m+, 4.8-6.2 m high, ramps as long as the height needs (under 17 degrees), on avenue crossings, decks apart", () => {
  for (const s of SEEDS) {
    const L = C(s);
    for (const op of L.overpasses) {
      assert.ok(op.H >= 4.8 && op.H <= 6.2, `${s}: H ${op.H}`);
      assert.equal(op.R, rampLength(op.H));
      let steep = 0;
      for (let t = 0; t < op.R; t += 0.5) steep = Math.max(steep, (overpassHeight(op, t + 0.5) - overpassHeight(op, t)) / 0.5);
      assert.ok(Math.atan(steep) < (17 * Math.PI) / 180, `${s}: ramp slope ${steep.toFixed(2)}`);
      assert.ok(op.L >= 80 && op.L >= 2 * op.R + 6, `${s}: length ${op.L}`);
    }
    for (let i = 0; i < L.overpasses.length; i++)
      for (let j = i + 1; j < L.overpasses.length; j++) {
        const a = L.overpasses[i], b = L.overpasses[j];
        const d = Math.min(...a.pts.flatMap((p) => b.pts.map((q) => Math.hypot(p.x - q.x, p.z - q.z))));
        assert.ok(d >= 6, `${s}: decks ${i},${j} apart (${d.toFixed(1)} m)`);
      }
  }
});

test("validated before play: every DOWNTOWN and PORT map reachable for the widest class and the mini everywhere it should be, MINI passages mini-only, a drive-through building, bounded retries", () => {
  for (const s of SEEDS) {
    for (const L of [C(s), P(s)]) {
      assert.deepEqual(playableProblems(L), [], `${L.port ? "port" : "downtown"} ${s}`);
      assert.ok(L.attempts >= 1 && L.attempts <= 24, `attempts ${L.attempts}`);
      assert.ok(L.buildings.some((b) => b.destructible), "a drive-through building");
      for (const r of passageReport(L)) assert.ok(r.mini && r.shut && r.both, `${L.port ? "port" : "downtown"} ${s} passage ${r.id}`);
      assert.ok(L.genMs >= 0 && L.genMs < 4000, `generated in ${L.genMs} ms`);
    }
  }
});

test("PORT: twelve seeds, different town lattices, viaducts and lighthouse districts (corner, place along the waterfront, length, platform, entrance); always three shops and the loop on the graph", () => {
  const prints = new Set(), corners = new Set(), xs = new Set(), plats = new Set(), lens = new Set(), vias = new Set();
  for (const s of SEEDS) {
    const L = P(s), pr = L.pier;
    corners.add(`${pr.mx},${pr.mz}`);
    xs.add(Math.round(Math.abs(pr.x)));
    plats.add(`${Math.round(pr.plat.x1 - pr.plat.x0)}x${Math.round(pr.plat.z1 - pr.plat.z0)}`);
    lens.add(pr.len);
    vias.add(L.overpasses.length);
    for (const op of L.overpasses) assert.equal(op.style, "stone", "viaducts are stone");
    assert.ok(L.overpasses.length >= 1 && L.overpasses.length <= 2);
    // (Three waterfront shops on each lighthouse pier: a second pier, when
    // the environment pass gives one, has its own three.)
    assert.equal(L.buildings.filter((b) => b.pier).length, 3 * (1 + (L.piers?.length || 0)), `${s}: three waterfront shops a pier`);
    for (const [x, z] of pr.loop) assert.ok(L.graph.nodes.some((n) => n.x === x && n.z === z), "the loop on the road graph");
    assert.equal(inWater(L, pr.light.x, pr.light.z), false, "the lighthouse on dry ground");
    prints.add(JSON.stringify([L.structure, pr.x, pr.plat, L.ships.map((q) => Math.round(q.x))]));
  }
  assert.equal(prints.size, SEEDS.length, "every seed its own port");
  assert.ok(corners.size >= 3, `corners ${[...corners]}`);
  assert.ok(xs.size >= 6, `pier places ${[...xs]}`);
  assert.ok(plats.size >= 8, `platforms ${[...plats]}`);
  assert.ok(lens.size >= 5, `pier lengths ${[...lens]}`);
  assert.equal(vias.size, 2, "one or two viaducts");
});

test("background: drawn only past the playable edge (no solids, no roads in the map, the gates' roads carried on), a new one each map; PORT: nearby moored vessels (no far shore), clear of ships, piers and quays", () => {
  for (const s of SEEDS.slice(0, 6)) {
    const L = C(s), b = backgroundPlan(L);
    const H = L.raster.half;
    assert.equal(b.kind, "city");
    assert.ok(b.buildings.length >= 150, `${b.buildings.length} distant buildings`);
    assert.ok(b.parks.length >= 1 && b.trees.length >= 40);
    for (const q of b.buildings) assert.ok(Math.max(Math.abs(q.x) - q.w / 2, Math.abs(q.z) - q.d / 2) >= H + 8, `building at ${q.x.toFixed(0)},${q.z.toFixed(0)} outside the map`);
    // The roads out of the gates go on into the background.
    for (const e of L.exits) assert.ok(b.roads.some((r) => (e.dx ? Math.abs(r.z - e.anchor.z) < 1 && Math.sign(r.x) === e.dx : Math.abs(r.x - e.anchor.x) < 1 && Math.sign(r.z) === e.dz)), `gate ${e.id} road carried on`);
    // ...and nothing stands on them.
    for (const e of L.exits) for (const q of b.buildings) {
      const lat = e.dx ? Math.abs(q.z - e.anchor.z) - q.d / 2 : Math.abs(q.x - e.anchor.x) - q.w / 2;
      const out = e.dx ? Math.sign(q.x) === e.dx : Math.sign(q.z) === e.dz;
      assert.ok(!out || lat >= 5, `a building on gate ${e.id}'s road`);
    }
    assert.deepEqual(backgroundPlan(C(s)), b, "the same map, the same background");
  }
  assert.notDeepEqual(backgroundPlan(C(1)).buildings.slice(0, 20), backgroundPlan(C(2)).buildings.slice(0, 20));
  const kinds = new Set();
  let moving = 0;
  for (const s of SEEDS.slice(0, 8)) {
    const L = P(s), h = backgroundPlan(L);
    assert.equal(h.kind, "harbour");
    // (Environment pass: no far shore or mainland any more - period vessels
    // close by the two playable ships, where the chase camera sees them.)
    assert.ok(h.near && h.shore === undefined && h.cranes === undefined, "no far shore");
    assert.ok(h.vessels.length >= 4 && h.vessels.length <= 8, `${s}: ${h.vessels.length} vessels`);
    for (const q of L.ships) assert.ok(h.vessels.some((v) => v.ship === q.id), `${s}: vessels by ship ${q.id}`);
    const piers = L.piers || [L.pier];
    for (const v of h.vessels) {
      kinds.add(v.type);
      if (v.speed) moving++;
      const [len, beam] = NEAR_SIZE[v.type];
      for (let t = 0; t <= (2 * (v.span || LANE)) / Math.max(0.1, v.speed || 1); t += 5) {
        const p = vesselAt(v, t);
        // Close by: in the harbour water past the quays, within ~one map
        // half of the ship it keeps company with.
        assert.ok(Math.abs(p.z) > L.quays[1] + 4, `${s}: vessel ${v.type} past the quay (${p.x.toFixed(0)},${p.z.toFixed(0)})`);
        const own = L.ships.find((q) => q.id === v.ship);
        assert.ok(Math.hypot(p.x - own.x, p.z - own.z) < own.len + 90, `${s}: near its ship`);
        if (Math.abs(p.z) < (L.ground?.z1 ?? 52) + 120 && Math.abs(p.x) < (L.ground?.x1 ?? 150)) assert.ok(inWater(L, p.x, p.z), `${s}: in the harbour water`);
        // Never on a playable hull (nor its bowsprit) or a lighthouse pier.
        for (const q of L.ships) assert.ok(!(p.x > Math.min(q.xW, q.xE) - 4 && p.x < Math.max(q.xW, q.xE) + 4 && Math.abs(p.z - q.z) < q.beam + (beam * v.scale) / 2), `${s}: clear of ship ${q.id}`);
        for (const P2 of piers) {
          const pp = P2.plat;
          assert.ok(!(p.x > pp.x0 - 4 && p.x < pp.x1 + 4 && p.z > pp.z0 - 4 && p.z < pp.z1 + 4), "clear of the lighthouse platform");
        }
        assert.ok(len * v.scale < 40);
      }
    }
  }
  assert.equal(kinds.size, 4, `vessel kinds ${[...kinds]}`);
  assert.ok(moving >= 3, `${moving} vessels under way`);
  // Not on maps without a backdrop of their own yet.
  assert.equal(backdropKind(mapGenerator(3, "training")), null);
  assert.equal(backdropKind(mapGenerator(3, "mine")), null);
});

test("downtown: a tendency drawn at the top of its range still gives a valid map (eased within its lead range, same tendency)", () => {
  // (Seeds that once found no valid city in 24 tries: Open Road at 0.84-0.97.)
  for (const seed of [105, 252, 302, 457, 604, 1103]) {
    const drawn = composition(seed);
    const L = generateCity(seed);
    assert.equal(L.composition.label, drawn.label, `seed ${seed}: same tendency`);
    for (const k of ["elevated", "hill", "dense", "open"]) assert.ok(L.composition[k] <= drawn[k] && L.composition[k] >= Math.min(drawn[k], RANGES.lead[0]), `seed ${seed}: ${k} only eased, within range`);
    assert.deepEqual(playableProblems(L), [], `seed ${seed}`);
    assert.ok(L.attempts <= 48);
    assert.equal(generateCity(seed).mapSeed, L.mapSeed, `seed ${seed}: deterministic`);
  }
});

test("map generator: a seed whose map cannot be built falls back to the next seed (bounded, reproducible)", async () => {
  const { generateWithFallback } = await import("../src/world/maps.js");
  const calls = [];
  const gen = (seed) => { calls.push(seed); if (seed === 41) throw new Error("No valid city for seed 41"); return generateCity(seed); };
  const L = generateWithFallback(gen, 41);
  assert.deepEqual(calls, [41, 42]);
  assert.equal(L.fallbackFrom, 41);
  assert.equal(L.seed, 42);
  assert.equal(generateWithFallback(gen, 7).fallbackFrom, undefined);
  // Bounded: never more than four tries, then the error stands.
  calls.length = 0;
  assert.throws(() => generateWithFallback((s) => { calls.push(s); throw new Error("no"); }, 9), /no/);
  assert.deepEqual(calls, [9, 10, 11, 12]);
  assert.ok(mapGenerator(3, "port").ships.length >= 1);
});

test("generators: no random-comparator sorts (engine-dependent order; the same seed must give the same map in the browser and in Node)", async () => {
  const fs = await import("node:fs");
  const files = ["citygen.js", "port.js", "brands.js", "background.js", "composition.js", "reach.js", "passages.js"].map((f) => `src/world/${f}`).concat(["src/preview/locations/dunes.js"]);
  for (const f of files) {
    if (!fs.existsSync(f)) continue;
    const src = fs.readFileSync(f, "utf8");
    assert.ok(!/\.sort\(\s*\(\)\s*=>/.test(src), `${f}: a sort with a random comparator`);
  }
});
