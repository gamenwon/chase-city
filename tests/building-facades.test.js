// Building facades (v2.0 refine, 3rd pass): every ordinary building is
// drawn with its map's own detailed model (windows, doors, shopfronts,
// roof), the narrow ones too. PORT CITY's market arcades on small blocks
// and the sheds and houses a passage splits down to 1.6-4 m used to be
// drawn as plain boxes (world.js: "small annexes" branch).
import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { generateCity } from "../src/world/citygen.js";
import { generatePort } from "../src/world/port.js";
import { GeneratedWorld } from "../src/render/world.js";
import { K, historicGroup, buildingGroup, coloredGeometry } from "../src/render/kit.js";

const GLASS = [K.glass, 0x22303f, 0x3d5566].map((h) => new THREE.Color(h));
function glassTris(g) {
  const c = g.attributes.color.array;
  let n = 0;
  for (let i = 0; i < c.length; i += 9) if (GLASS.some((k) => Math.abs(k.r - c[i]) + Math.abs(k.g - c[i + 1]) + Math.abs(k.b - c[i + 2]) < 0.01)) n++;
  return n;
}
// Every building drawn in the batch: more than a box, with glass (windows,
// door fanlights, shop windows), except the giant-barrel special.
function plainBuildings(L) {
  const w = new GeneratedWorld(new THREE.Scene(), L, {});
  const plain = [];
  w.entries.forEach((e, i) => {
    if (e.destructible) return; // (cells.js: the same kit model, sliced)
    const b = L.buildings[i], tris = e.geometry.attributes.position.count / 3;
    if (tris < 60 || (!glassTris(e.geometry) && !b.special)) plain.push(`${b.w.toFixed(1)}x${b.d.toFixed(1)}`);
  });
  w.dispose();
  return plain;
}

test("PORT CITY: no building is drawn as a plain box (narrow market arcades, sheds and split houses get the full historic model)", () => {
  let narrow = 0;
  for (const seed of [1, 4, 6, 10]) {
    const L = generatePort(seed);
    narrow += L.buildings.filter((b) => !b.destructible && Math.min(b.w, b.d) <= 4).length;
    assert.deepEqual(plainBuildings(L), [], `port seed ${seed}`);
  }
  assert.ok(narrow >= 10, `the seeds checked have narrow buildings (${narrow})`);
});

test("DOWNTOWN: no building is drawn as a plain box", () => {
  for (const seed of [1, 2, 3]) assert.deepEqual(plainBuildings(generateCity(seed)), [], `downtown seed ${seed}`);
});

test("narrow bodies: the facade details stay on the body (nothing wider than a face sticks out sideways), windows on every one", () => {
  const cases = [
    { w: 2.5, d: 7.5, h: 8.5, street: [true, true, true, true] },
    { w: 7.4, d: 0.9, h: 4.6, market: true, street: [true, true, false, false] },
    { w: 1.6, d: 11.2, h: 10, warehouse: true, street: [true, true, false, true] },
    { w: 3.0, d: 9.0, h: 7, warehouse: true, street: [true, true, true, false] },
  ];
  for (const c of cases)
    for (let seed = 0; seed < 10; seed++) {
      const b = { x: 0, z: 0, style: "historic", ...c };
      const g = coloredGeometry(historicGroup(b, seed), { dropDown: true, flush: b });
      g.computeBoundingBox();
      const bb = g.boundingBox;
      assert.ok(glassTris(g) > 0, `windows on ${c.w}x${c.d} seed ${seed}`);
      // (Eaves and awnings reach out up to ~1.6 m, as on every house; the
      // narrow faces get nothing wider than that.)
      for (const [lo, hi, half] of [[bb.min.x, bb.max.x, b.w / 2], [bb.min.z, bb.max.z, b.d / 2]]) assert.ok(-lo < half + 1.7 && hi < half + 1.7, `${c.w}x${c.d} seed ${seed}: ${lo.toFixed(2)}..${hi.toFixed(2)}`);
      // Chimneys stand on the roof, not beside it.
      assert.ok(bb.max.y < 0.4 + b.h + 2 + 3, "no runaway roof");
    }
  // Downtown style, narrow: walls, windows, parapet; no roof plant past
  // the body.
  const b = { x: 0, z: 0, w: 3, d: 10, h: 10, street: [true, false, false, false] };
  const g = coloredGeometry(buildingGroup(b, 3, [0, 0]), { dropDown: true, flush: b });
  g.computeBoundingBox();
  assert.ok(glassTris(g) > 0);
  assert.ok(g.boundingBox.max.x <= b.w / 2 + 0.4 && g.boundingBox.min.x >= -b.w / 2 - 0.4, "nothing past the narrow sides");
});
