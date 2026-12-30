// 10th round (continuous play): the renderer's template geometries by size
// (render/kit.js: boxes, roof ridge tubes, arch heads) were cached for
// good. Buildings take sizes from each generated city, so the caches - and
// the page's heap - grew with every new run (+8,134 BoxGeometry over 25
// RETRYs in a real page, ~0.4 MB a run). The renderer now ages them when a
// new city replaces the old one (CityRenderer.setLayout -> ageKitCache).
import test from "node:test";
import assert from "node:assert/strict";

const fake = new Proxy(function () {}, {
  get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : k === "width" || k === "height" ? 64 : k === "measureText" ? () => ({ width: 10 }) : k === "getImageData" ? (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) : k === "then" ? undefined : fake),
  apply: () => fake,
  set: () => true,
});
globalThis.document ||= { createElement: () => ({ width: 64, height: 64, getContext: () => fake, style: {} }) };
globalThis.window ||= { devicePixelRatio: 1, innerWidth: 800, innerHeight: 600, addEventListener() {} };
const THREE = await import("three");
const { B, ageKitCache, kitCacheSize } = await import("../src/render/kit.js");
const { GeneratedWorld } = await import("../src/render/world.js");
const { mapGenerator, MAPS } = await import("../src/world/maps.js");

test("kit template pieces: a size no city used since the one before is dropped, shared sizes stay", () => {
  const g = new THREE.Group();
  ageKitCache();
  ageKitCache();
  const base = kitCacheSize();
  const shared = B(g, 1.5, 2.5, 3.5, 0xffffff).geometry;
  B(g, 8.123, 1, 1, 0xffffff);
  assert.equal(kitCacheSize(), base + 2);
  ageKitCache();
  assert.equal(B(g, 1.5, 2.5, 3.5, 0xffffff).geometry, shared);
  ageKitCache();
  assert.equal(kitCacheSize(), base + 1);
  ageKitCache();
  ageKitCache();
  assert.equal(kitCacheSize(), base);
  // (A mesh built earlier keeps its geometry after it leaves the cache.)
  assert.ok(g.children[1].geometry.attributes.position.count > 0);
});

test("one generated city after another (as runs in a row): the template cache does not keep growing", () => {
  const scene = new THREE.Scene();
  const sizes = [];
  let world = null;
  for (let i = 0; i < 10; i++) {
    const map = i % 2 ? "port" : "downtown";
    world?.dispose();
    ageKitCache();
    world = new GeneratedWorld(scene, mapGenerator(500 + i, map), MAPS[map].theme);
    sizes.push(kitCacheSize());
  }
  world.dispose();
  const early = Math.max(...sizes.slice(0, 4)), late = Math.max(...sizes.slice(-4));
  assert.ok(late <= early * 1.15, `cache sizes ${sizes.join(" ")}`);
});
