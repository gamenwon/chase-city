// The new DOWNTOWN's buildings (render/downtown): same places and sizes as
// the city's, light enough, and only on the test page.
import { ruin } from "../src/render/downtown/ruin.js";
import { assemble } from "../src/render/downtown/kit.js";
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { siteLayout, HERO, CROSSING } from "../src/preview/street/site.js";
import { mapGenerator, DEFAULT_MAP } from "../src/world/maps.js";
import { BRANDS } from "../src/world/brands.js";
import { RECTS, ATLAS, TALL } from "../src/render/downtown/art.js";
import { ordinaryGeometry, covered } from "../src/render/downtown/ordinary.js";
import { recordsGeometry, RECORDS } from "../src/render/downtown/records.js";
import { roadArt } from "../src/render/downtown/road.js";
import { junctionGeometry, crossings } from "../src/render/sidewalks.js";

const root = new URL("../src/", import.meta.url), read = (f) => fs.readFileSync(new URL(f, root), "utf8");
const QUARTER = JSON.parse(read("preview/street/quarter.js").match(/QUARTER = (\{[^}]*\})/)[1].replace(/(\d+):/g, '"$1":'));
const L = siteLayout(), tris = (g) => g.attributes.position.count / 3;
test("places, sizes and heights are the city's own", () => {
  const city = mapGenerator(3, DEFAULT_MAP);
  for (const i of [HERO, ...Object.keys(QUARTER)]) for (const k of ["x", "z", "w", "d", "h"]) assert.equal(L.buildings[i][k], city.buildings[i][k], `${i} ${k}`);
  const b = L.buildings[HERO];
  assert.ok(Math.abs(b.w - RECORDS.w) < 0.02 && Math.abs(b.d - RECORDS.d) < 0.02 && b.h === RECORDS.h);
});
test("ordinary buildings: on their plot, light, the same every time", () => {
  let all = 0;
  for (const [i, wear] of Object.entries(QUARTER)) {
    const b = L.buildings[i], make = (fine) => ordinaryGeometry(b, { wear, type: BRANDS[b.brand]?.type, fine, cover: covered(b, L.buildings) }), g = make(true);
    g.computeBoundingBox();
    const { min, max } = g.boundingBox;
    // (Awnings, stairs and signs hang over the pavement, never over the road.)
    assert.ok(min.x > -b.w / 2 - 0.5 && min.z > -b.d / 2 - 0.5 && max.x < b.w / 2 + 1.5 && max.z < b.d / 2 + 1.5, `${i} footprint`);
    assert.ok(max.y < b.h + 6 && min.y >= -0.5 && [...g.attributes.position.array].every(Number.isFinite), `${i} height`);
    assert.ok(tris(g) < 1900, `${i}: ${tris(g)} triangles`), assert.ok(tris(make(false)) <= tris(g));
    assert.deepEqual(make(true).attributes.position.array, g.attributes.position.array);
    all += tris(g);
  }
  assert.ok(all < 20000, `${all} triangles in all`);
});
test("any building of any seed can be made", () => {
  for (const seed of [1, 7]) { const M = mapGenerator(seed, DEFAULT_MAP); for (const b of M.buildings) if (!b.monument) assert.ok(tris(ordinaryGeometry(b, { type: BRANDS[b.brand]?.type, cover: covered(b, M.buildings) })) > 40); }
});
test("the shared picture: every piece inside it, none over another, every shop's sign", () => {
  const r = Object.entries(RECTS);
  for (const [k, [x, y, w, h]] of r) assert.ok(x >= 0 && y >= 0 && x + w <= ATLAS && y + h <= TALL, k);
  r.forEach(([a, [x, y, w, h]], i) => r.slice(i + 1).forEach(([b, [X, Y, W, H]]) => assert.ok(x + w <= X || X + W <= x || y + h <= Y || Y + H <= y, `${a} / ${b}`)));
  for (const k of Object.keys(BRANDS)) assert.ok(RECTS[`shop:${k}`], k);
});
test("the corner building breaks into the game's own cells without losing a piece", () => {
  const cells = [-1, 1].flatMap((x) => [-1, 1].map((z) => ({ x: (x * RECORDS.w) / 4, z: (z * RECORDS.d) / 4, w: RECORDS.w / 2, d: RECORDS.d / 2 })));
  const area = (g) => { const p = g.attributes.position.array; let s = 0; for (let i = 0; i < p.length; i += 9) { const [a, b, c, d, e, f] = [p[i + 3] - p[i], p[i + 4] - p[i + 1], p[i + 5] - p[i + 2], p[i + 6] - p[i], p[i + 7] - p[i + 1], p[i + 8] - p[i + 2]]; s += Math.hypot(b * f - c * e, c * d - a * f, a * e - b * d) / 2; } return s; };
  const cut = recordsGeometry(true, cells), whole = recordsGeometry(true);
  assert.equal(cut.userData.ranges.length, 4), assert.ok(Math.abs(area(cut) / area(whole) - 1) < 0.01);
});
test("road paint: flat, near the crossing, one small mesh", () => {
  const J = junctionGeometry(L), g = roadArt(L, J, crossings(L, J), CROSSING, 46);
  assert.ok(tris(g) > 100 && tris(g) < 1500);
  for (let i = 1, p = g.attributes.position.array; i < p.length; i += 3) assert.ok(p[i] < 0.42);
});
test("the game itself does not use any of it: off until it is approved", () => {
  for (const f of ["main.js", "render/scene.js", "render/world.js"]) assert.doesNotMatch(read(f), /from "[^"]*downtown\//);
});
const grid = (nx = 4, nz = 4) => Array.from({ length: nx * nz }, (_, i) => ({ c: { id: i, alive: true, hp: 70 }, w: RECORDS.w / nx, d: RECORDS.d / nz, x: (((i % nx) + 0.5) / nx - 0.5) * RECORDS.w, z: ((Math.floor(i / nx) + 0.5) / nz - 0.5) * RECORDS.d }));
test("a broken building: light, low enough to drive over, the same every time", () => {
  const make = (dead, o) => { const cells = grid(); for (const i of dead) Object.assign(cells[i].c, { alive: false, hp: 0 }); return assemble(ruin(cells, RECORDS, o), RECORDS); };
  const all = make([...Array(16).keys()]), part = make([15, 14, 11]), low = make([...Array(16).keys()], { fine: false });
  assert.ok(tris(all) < 5500 && tris(part) < 3000 && tris(low) < tris(all), `${tris(all)} ${tris(part)} ${tris(low)}`);
  all.computeBoundingBox(), assert.ok(all.boundingBox.max.y < 2.6, `heap ${all.boundingBox.max.y}`);
  for (const g of [all, part]) assert.ok([...g.attributes.position.array].every(Number.isFinite));
  assert.deepEqual(make([15, 14, 11]).attributes.position.array, part.attributes.position.array);
  assert.equal(ruin(grid(), RECORDS).parts.length, 0);
});
