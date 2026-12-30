// 10th round (continuous play): the locations' shared piece geometries
// (preview/locations/parts.js) were cached by size for good. Every
// generated city brings sizes of its own, so the cache - and the heap -
// grew with every new run (~25 pieces, ~75 KB a run; 1,465 -> 3,850
// pieces over 110 runs). A piece no city has used since the one before is
// now forgotten when a city's locations are dropped.
import test from "node:test";
import assert from "node:assert/strict";

// (Canvas stubs for the modules that draw sign textures when built.)
const fake = new Proxy(function () {}, {
  get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : k === "width" || k === "height" ? 64 : k === "measureText" ? () => ({ width: 10 }) : k === "getImageData" ? (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) : k === "then" ? undefined : fake),
  apply: () => fake,
  set: () => true,
});
globalThis.document ||= { createElement: () => ({ width: 64, height: 64, getContext: () => fake, style: {} }) };
globalThis.window ||= { devicePixelRatio: 1, innerWidth: 800, innerHeight: 600, addEventListener() {} };
const THREE = await import("three");
const { B, cyl, ageGeometryCache, geometryCacheSize } = await import("../src/preview/locations/parts.js");
const { LocationsRuntime } = await import("../src/preview/locations/runtime.js");
const { setLocations } = await import("../src/preview/locations/layout-consts.js");
const { Simulation } = await import("../src/game/simulation.js");
const { mapGenerator } = await import("../src/world/maps.js");

test("a size no city used since the one before is dropped; sizes every city uses stay cached", () => {
  const g = new THREE.Group();
  ageGeometryCache();
  ageGeometryCache();
  const base = geometryCacheSize();
  const shared = B(g, 1.25, 2.5, 3.75, 0xffffff).geometry;
  B(g, 9.111, 1, 1, 0xffffff); // only "city 1"
  cyl(g, 0.31, 0.37, 4.441, 0xffffff);
  assert.equal(geometryCacheSize(), base + 3);
  ageGeometryCache(); // city 1 dropped
  assert.equal(B(g, 1.25, 2.5, 3.75, 0xffffff).geometry, shared, "city 2 reuses the shared piece");
  B(g, 7.777, 1, 1, 0xffffff); // only "city 2"
  ageGeometryCache(); // city 2 dropped: city 1's own pieces go
  assert.equal(geometryCacheSize(), base + 2);
  assert.equal(B(g, 1.25, 2.5, 3.75, 0xffffff).geometry, shared);
  ageGeometryCache();
  ageGeometryCache();
  assert.equal(geometryCacheSize(), base);
});

test("one city after another (as runs in a row): the piece cache does not keep growing", () => {
  const scene = new THREE.Scene();
  const s = new Simulation(mapGenerator(11, "downtown"), { mission: "targetHunt", city: true, cityProfile: "mobile", cityGenerator: mapGenerator, seed: 11, stageMap: "downtown", vehicle: "starter" });
  let rt = null;
  const sizes = [];
  for (let i = 0; i < 12; i++) {
    s.stageMap = i % 2 ? "port" : "downtown";
    s.reset(["targetHunt", "coinRush", "cargoRun", "survival60", "chaosMode"][i % 5], "starter", { seed: 300 + i });
    rt?.dispose();
    if (s.layout.locations) setLocations(s.layout.locations);
    const geo = new THREE.BoxGeometry(1, 1, 1).toNonIndexed();
    geo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 3).fill(0.5), 3));
    const world = { entries: s.layout.buildings.map((b, k) => ({ batchId: k, visualBounds: { max: { y: b.h } }, geometry: geo })), batch: { setVisibleAt() {} }, buildingMaterial: new THREE.MeshBasicMaterial() };
    rt = new LocationsRuntime(scene, s, { world }, s.layout);
    sizes.push(geometryCacheSize());
  }
  rt.dispose();
  // (Before: every city added its own sizes for good, 12 cities ~ +250.)
  const early = Math.max(...sizes.slice(0, 4)), late = Math.max(...sizes.slice(-4));
  assert.ok(late <= early + 60, `cache sizes ${sizes.join(" ")}`);
  assert.equal(scene.children.length, 0, "every city's locations were removed from the scene");
});
