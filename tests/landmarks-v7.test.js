// V2.0 7th round: the two new landmarks (DOWNTOWN's steel tower, PORT's
// memorial ship) behind the landmark-set switch. The default stays the six
// approved 5th/6th round monuments until the client's design review.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { Simulation } from "../src/game/simulation.js";
import { mapGenerator, generateWithFallback, getMap } from "../src/world/maps.js";
import { MONUMENTS, MONUMENTS_V7, LANDMARK_SETS, LANDMARK_SET_DEFAULT, landmarkSet, setLandmarkSet, placeMonuments } from "../src/world/monuments.js";
import { monumentGroup, monumentParts, shipFrame, MONUMENT_KINDS, MONUMENT_KINDS_V7 } from "../src/render/monuments.js";
import { coloredGeometry } from "../src/render/kit.js";
import { buildingHits, BuildingCollapse } from "../src/preview/locations/collapse-buildings.js";
import { DESTRUCTION } from "../src/game/destruction.js";
import { chaosMission } from "../src/game/chaos-missions.js";
import { startMission } from "../src/game/chaos-run.js";
import { chaosDestroyed } from "../src/game/chaos.js";
import { random } from "../scripts/autoplay.js";

after(() => setLandmarkSet(null));
const SEEDS = Array.from({ length: 16 }, (_, i) => i + 1);
const MAPS = ["downtown", "port"];
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

test("landmark switch: the default is the approved two (v7, one a city); v6 only by opt-in (setLandmarkSet, ?landmarks=v6, CHASE_LANDMARKS)", () => {
  assert.equal(LANDMARK_SET_DEFAULT, "v7");
  assert.equal(LANDMARK_SETS.v6, MONUMENTS);
  assert.equal(LANDMARK_SETS.v7, MONUMENTS_V7);
  setLandmarkSet(null);
  if (!process.env.CHASE_LANDMARKS) assert.equal(landmarkSet(), "v7");
  assert.equal(setLandmarkSet("v6"), "v6");
  assert.equal(setLandmarkSet("nonsense"), process.env.CHASE_LANDMARKS === "v6" ? "v6" : "v7", "an unknown set falls back");
  setLandmarkSet(null);
  // (The earlier six stay in the code, untouched, for the v6 comparison.)
  assert.deepEqual(MONUMENT_KINDS, ["crownSpire", "orbTower", "stepPyramid", "sailTower", "harborGate", "anchorColumn"]);
  for (const map of MAPS) {
    const L = placeMonuments(generateWithFallback(getMap(map).generate, 5), map, "v6");
    assert.ok(L.monuments.length >= 2);
    for (const b of L.monuments) assert.ok(MONUMENTS[map].some((m) => m.kind === b.monument));
    // A default layout gets the approved design, one a city.
    if (!process.env.CHASE_LANDMARKS) {
      const D = placeMonuments(generateWithFallback(getMap(map).generate, 5), map);
      assert.deepEqual(D.monuments.map((b) => b.monument), [MONUMENTS_V7[map][0].kind]);
    }
  }
});

test("v7 placement: exactly one landmark a city, its own design, on an ordinary lot that fits it; the lot's footprint unchanged", () => {
  for (const map of MAPS)
    for (const seed of SEEDS) {
      const plain = generateWithFallback(getMap(map).generate, seed);
      const before = plain.buildings.map((b) => ({ x: b.x, z: b.z, w: b.w, d: b.d }));
      const L = placeMonuments(plain, map, "v7");
      assert.equal(L.monuments.length, 1, `${map} ${seed}: one landmark`);
      const b = L.monuments[0], m = MONUMENTS_V7[map][0];
      assert.equal(b.monument, map === "downtown" ? "steelTower" : "shipMemorial");
      assert.equal(b.monumentName, m.name);
      assert.equal(b.h, m.h);
      assert.ok(Math.min(b.w, b.d) >= m.minSide, `${map} ${seed}: lot ${b.w}x${b.d}`);
      assert.ok(!b.destructible && !b.special && !b.sculpture && !b.brand && b.street.some(Boolean), "an ordinary street lot");
      // Footprint: every building (the landmark's lot too) where and as big
      // as it was - no route opens or closes.
      assert.equal(L.buildings.length, before.length);
      L.buildings.forEach((q, i) => assert.deepEqual({ x: q.x, z: q.z, w: q.w, d: q.d }, before[i]));
      // The destruction rule is the landmark's: 4 hits (coupe).
      assert.equal(buildingHits(b), DESTRUCTION.landmark);
    }
});

test("v7 size: natural next to the blocks round it (not two to four times taller like the old set); the model inside its lot", () => {
  for (const map of MAPS)
    for (const seed of SEEDS.slice(0, 8)) {
      const L = placeMonuments(generateWithFallback(getMap(map).generate, seed), map, "v7");
      const b = L.monuments[0];
      const hs = L.buildings.filter((q) => !q.monument && q.h).map((q) => q.h).sort((x, y) => x - y);
      const tallest = hs.at(-1), p90 = hs[Math.floor(hs.length * 0.9)];
      assert.ok(b.h <= tallest * 1.75 && b.h <= p90 * 2, `${map} ${seed}: ${b.h} m vs tallest ${tallest}, p90 ${p90}`);
      assert.ok(b.h < Math.min(...MONUMENTS[map].map((m) => m.h)) + (map === "downtown" ? 0 : 1), "lower than the old set");
      const g = coloredGeometry(monumentGroup(b), { dropDown: true });
      g.computeBoundingBox();
      const bb = g.boundingBox;
      assert.ok(bb.min.x >= -b.w / 2 - 0.02 && bb.max.x <= b.w / 2 + 0.02 && bb.min.z >= -b.d / 2 - 0.02 && bb.max.z <= b.d / 2 + 0.02, `${map} ${seed}: inside the lot`);
      assert.ok(bb.max.y <= b.h + 0.2, `${map} ${seed}: ${bb.max.y.toFixed(1)} m tall, h ${b.h}`);
      assert.ok(bb.max.y >= b.h * 0.75, "its height is its h");
      assert.ok(g.attributes.position.count / 3 < 4000, "a reasonable triangle count");
    }
  // The ship on any lot: along a long one, across the diagonal of a square one.
  for (const [w, d] of [[8, 18], [18, 8], [9, 9], [13, 13], [7.5, 12]]) {
    const f = shipFrame(w, d);
    assert.ok(f.Ls >= 6 && f.B >= 1.8 && f.B < f.Ls / 2.5, `${w}x${d}: ${f.Ls.toFixed(1)} x ${f.B.toFixed(1)}`);
  }
  assert.ok(shipFrame(9, 9).a > 0.3, "diagonal on a square lot");
  assert.equal(shipFrame(8, 18).a, Math.PI / 2, "along a long lot");
});

function chaos(map, seed) {
  setLandmarkSet("v7");
  const s = new Simulation(mapGenerator(seed, map), { mission: "chaosMode", city: true, cityProfile: "mobile", cityGenerator: mapGenerator, random: random(seed), seed, stageMap: map, vehicle: "starter" });
  s.start();
  s.liveDestruction = true;
  for (const q of s.police) Object.assign(q, { x: 3000 + q.id * 9, z: 3000, vx: 0, vz: 0 });
  return s;
}

test("v7 LANDMARK mission: with one landmark a city it is still offered near it, targets it, and its destruction completes it", () => {
  for (const map of MAPS) {
    const s = chaos(map, 3), r = s.chaosRun;
    assert.equal(s.layout.monuments.length, 1, `${map}: the run's own layout has the v7 set`);
    const b = s.layout.monuments[0];
    Object.assign(s.player, { x: b.x + 40, z: b.z, vx: 0, vz: 0 });
    if (r.current) r.current.def.stop?.(s, r, r.current.inst);
    r.current = null;
    assert.ok(startMission(s, r, chaosMission("landmark")), `${map}: offered`);
    const I = r.current.inst;
    assert.equal(I.b, b);
    assert.equal(I.label, b.monumentName);
    assert.equal(I.tag, "LANDMARK");
    const done = r.completed;
    chaosDestroyed(s, "building", `building:${s.layout.buildings.indexOf(b)}`, b.x, b.z, 0, true);
    for (let k = 0; k < 10; k++) s.update(1 / 60, {});
    assert.equal(r.completed, done + 1, `${map}: completed`);
    // Gone: not offered again this run (no other landmark in this city).
    for (let k = 0; k < 20; k++) assert.equal(chaosMission("landmark").available(s, r), null);
    // Far from it (out of the mission's reach): not offered either.
    const s2 = chaos(map, 3);
    Object.assign(s2.player, { x: b.x + 400, z: b.z });
    assert.equal(chaosMission("landmark").available(s2, s2.chaosRun), null);
  }
  setLandmarkSet(null);
});

test("v7 destruction: each landmark comes down in its own parts and settles near its lot (tower folds over, ship breaks its back)", () => {
  for (const map of MAPS) {
    const s = chaos(map, 3);
    setLandmarkSet(null);
    const L = s.layout, b = L.monuments[0], i = L.buildings.indexOf(b);
    const plan = monumentParts(b);
    assert.ok(plan, "a parts plan");
    const names = plan.parts.map((p) => p.name);
    assert.deepEqual(names, map === "downtown" ? ["base", "lower", "deck", "upper", "antenna"] : ["base", "cradleMid", "bow", "stern", "funnel", "foremast", "mainmast"]);
    for (const p of plan.parts) {
      assert.ok(p.geometry.attributes.position.count > 0, p.name);
      assert.ok(!p.parent || names.indexOf(p.parent) < names.indexOf(p.name), "a parent comes first");
    }
    assert.ok(plan.fall.end > plan.fall.land && plan.fall.cues.length >= 3);
    // The whole model is the parts (nothing drawn outside them).
    const whole = coloredGeometry(monumentGroup(b), { dropDown: true }).attributes.position.count;
    assert.equal(plan.parts.reduce((n, p) => n + p.geometry.attributes.position.count, 0), whole);
    // A headless collapse: a fake batch entry, the runtime's fx list.
    const scene = new THREE.Scene(), fx = [];
    const entries = L.buildings.map((q, k) => (k === i ? { batchId: 0, geometry: coloredGeometry(monumentGroup(b), { dropDown: true }).translate(b.x, 0, b.z), visualBounds: new THREE.Box3(new THREE.Vector3(), new THREE.Vector3(0, b.h, 0)) } : null));
    const world = { entries, batch: { setVisibleAt() {} }, buildingMaterial: new THREE.MeshStandardMaterial({ vertexColors: true }) };
    const rt = { renderer: { world }, fx, throwChunk() {}, blast() {} };
    const C = new BuildingCollapse(scene, L, rt);
    C.stateOf(i);
    C.collapse(s, i, 1, 0, s.player);
    const a = C.active[0];
    assert.equal(a.parts.length, names.length, "its parts, not one squashed copy");
    for (let t = 0; t <= 3; t += 1 / 30) C.step(s, a.t0 + t);
    assert.ok(a.done && a.landed);
    assert.ok(fx.some((f) => f.kind === "plume") && fx.some((f) => f.kind === "dust"), "smoke and dust");
    // Settled: everything within a few metres of the lot, on the ground,
    // and far lower than it stood.
    a.pivot.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(a.pivot);
    const reach = 5;
    assert.ok(box.min.x > b.x - b.w / 2 - reach && box.max.x < b.x + b.w / 2 + reach && box.min.z > b.z - b.d / 2 - reach && box.max.z < b.z + b.d / 2 + reach, `${map}: near the lot ${JSON.stringify(box)}`);
    const y0 = b.baseY || 0;
    assert.ok(box.min.y - y0 > -1.5, `${map}: not through the ground (${(box.min.y - y0).toFixed(2)})`);
    const part = (n) => a.parts.find((q) => q.name === n);
    const top = (n) => new THREE.Box3().setFromObject(part(n).pivot).max.y - y0;
    if (map === "downtown") {
      // The tower: down to a heap under a third of its height.
      assert.ok(box.max.y - y0 < b.h / 3, `down (${(box.max.y - y0).toFixed(1)} of ${b.h})`);
    } else {
      // The ship: broken in two - bow and stern pitched apart about the
      // break, the funnel and masts down.
      const ang = (n) => 2 * Math.acos(Math.min(1, Math.abs(part(n).pivot.quaternion.w)));
      assert.ok(ang("bow") > 0.2 && ang("stern") > 0.2, "both halves pitched");
      assert.ok(part("bow").pivot.position.distanceTo(part("stern").pivot.position) > 0.8, "a gap at the break");
      const g = new THREE.Group();
      for (const p of plan.parts) if (p.name === "funnel") g.add(new THREE.Mesh(p.geometry));
      const standing = new THREE.Box3().setFromObject(g).max.y;
      assert.ok(top("funnel") < standing - 1.2, `the funnel down (${top("funnel").toFixed(1)} from ${standing.toFixed(1)})`);
    }
    // The mission's world is told as for any building (structureFall).
    assert.equal(s.structureFall.x, b.x);
    C.reset();
    assert.equal(C.active.length, 0);
  }
});
