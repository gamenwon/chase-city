// The graphics test district (src/preview/street, in review): its building
// at three levels, cut into the game's wall cells without losing anything,
// the quality steps, and that the game itself knows nothing of it.
import { recordsGeometry, RECORDS } from "../src/render/downtown/records.js";
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { buildingGeometry, SIZE } from "../src/preview/street/building.js";
import { siteLayout, HERO } from "../src/preview/street/site.js";
import { Governor, TIERS } from "../src/preview/street/presets.js";
import { createBuildingCells } from "../src/game/buildings.js";
import { surroundings } from "../src/render/outskirts.js";
import { mapGenerator } from "../src/world/maps.js";

const area = (g) => {
  const p = g.attributes.position.array;
  let s = 0;
  for (let i = 0; i < p.length; i += 9) {
    const u = [p[i + 3] - p[i], p[i + 4] - p[i + 1], p[i + 5] - p[i + 2]], v = [p[i + 6] - p[i], p[i + 7] - p[i + 1], p[i + 8] - p[i + 2]];
    s += Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2;
  }
  return s;
};
const triangles = (g) => g.attributes.position.count / 3;

test("each level of the building is far lighter than the one above", () => {
  const [high, mid, low] = ["high", "mid", "low"].map((l) => triangles(buildingGeometry(l)));
  assert.ok(low < 260 && mid < 1500 && high < 9000 && low * 2 < mid && mid * 3 < high, `${high} / ${mid} / ${low}`);
});
test("cut into the game's wall cells, nothing is lost or doubled", () => {
  const L = siteLayout(), b = L.buildings[HERO], cells = createBuildingCells(L).cells.filter((c) => c.building === HERO).map((c) => ({ x: c.x - b.x, z: c.z - b.z, w: c.w, d: c.d }));
  assert.ok(Math.abs(b.w - SIZE.w) < 0.05 && Math.abs(b.d - SIZE.d) < 0.05 , "the first model (not shown at present) fits the plot");
  // The building shown now, in the game's own cells.
  assert.ok(Math.abs(b.w - RECORDS.w) < 0.05 && Math.abs(b.d - RECORDS.d) < 0.05 && b.h === RECORDS.h, "and so does the one shown, in the city's own height");
  const shown = recordsGeometry(true, cells);
  assert.ok(Math.abs(area(shown) / area(recordsGeometry(true)) - 1) < 0.01), assert.ok(shown.userData.ranges.every((r) => r[1] > 0));
  assert.ok(cells.length >= 12);
  for (const l of ["high", "mid", "low"]) {
    const cut = buildingGeometry(l, cells);
    assert.ok(Math.abs(area(cut) / area(buildingGeometry(l)) - 1) < 1e-3, l);
    assert.equal(cut.userData.ranges.reduce((a, r) => a + r[1], 0), cut.attributes.position.count);
    assert.ok(cut.userData.ranges.every((r) => r[1] > 0), "every cell has a piece to lose");
  }
});
test("only this page's own copy of the city is changed", () => {
  siteLayout();
  assert.equal(!!mapGenerator(3, "downtown").buildings[HERO].destructible, false);
});
test("the quality steps go down when slow, and never flutter", () => {
  for (const [name, n] of [["low", 3], ["standard", 3], ["high", 2]]) assert.equal(TIERS[name](true).length, n, name);
  const steps = TIERS.standard(true), moves = [], g = new Governor((at) => moves.push(at));
  for (let i = 1; i < steps.length; i++) assert.ok(steps[i].pr < steps[i - 1].pr && steps[i].shadow <= steps[i - 1].shadow);
  g.reset(steps.length);
  for (let i = 0; i < 60 * 60; i++) g.frame(1 / 60);
  assert.deepEqual(moves, [], "steady at full speed");
  for (let i = 0; i < 30 * 5; i++) g.frame(1 / 30);
  assert.equal(moves[0], 1);
  // (Fine at this step for minutes: it does not go back to the one that failed.)
  const at = g.at, n = moves.length;
  for (let i = 0; i < 60 * 90; i++) g.frame(1 / 60);
  assert.ok(moves.slice(n).every((m) => m < at) && g.at >= at - 1);
});
// (14th round, the user's decision: the game has the LOW / STANDARD / HIGH
// options, with C's numbers and finishing pass. So render/quality.js - and
// it alone - reads exactly presets.js and post.js; the rest of the district
// (its looks, houses, effects, the MID car) is still no part of the game.)
// What the game may read of the test page, file by file (14th round: the
// quality options' numbers and finishing pass; 15th round, integration: C's
// look, buildings, effects and street furniture, connected to the game by
// render/street-look.js). Each read must be there, exactly; anything else of
// the page - its site, its corner building, its drives, measuring and
// panel - stays out of the game.
const GAME_READS = {
  "/render/quality.js": ['from "../preview/street/presets.js"', 'from "../preview/street/post.js"'],
  "/render/street-look.js": ['from "../preview/street/presets.js"', 'from "../preview/street/look.js"', 'from "../preview/street/quarter.js"', 'from "../preview/street/fx.js"', 'from "../preview/street/set.js"'],
};
test("nothing of it is part of the game but the modules integration connects (quality, look, buildings, effects, furniture)", () => {
  const files = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(path.join(d, e.name)) : [path.join(d, e.name)])), root = new URL("../src/", import.meta.url).pathname;
  for (const f of files(root)) {
    if (!/\.js$/.test(f) || f.includes("/preview/street/") || f.endsWith("street-studio.js")) continue;
    let text = fs.readFileSync(f, "utf8");
    for (const [end, reads] of Object.entries(GAME_READS)) if (f.endsWith(end)) for (const r of reads) assert.ok(text.includes(r), r), (text = text.split(r).join(""));
    assert.ok(!/preview\/street|vehicles\/mid\.js|\.\/mid\.js"\).*LOW/.test(text), f);
  }
  // (The modules the game reads never reach back into the test page's site.)
  const street = new URL("../src/preview/street/", import.meta.url).pathname;
  for (const m of ["presets.js", "post.js", "fx.js"]) assert.ok(!/from "\.\/(site|replay|stress|bench|main|panel|block|hero|show|lineup)\.js"/.test(fs.readFileSync(street + m, "utf8")), m);
});
test("what stands outside the map stays outside it", () => {
  const L = siteLayout(), H = L.raster?.half ?? 108, before = JSON.stringify(L.buildings);
  for (const city of [false, true]) {
    const g = surroundings(L, city), geometry = g.geometry || g, p = geometry.attributes.position.array;
    let near = Infinity;
    for (let i = 0; i < p.length; i += 9) near = Math.min(near, Math.min(...[0, 3, 6].map((o) => Math.max(Math.abs(p[i + o]), Math.abs(p[i + o + 2])))));
    assert.ok(near >= H, `${near} < ${H}`);
    assert.ok(p.length / 9 < 12000, "one light mesh");
  }
  assert.equal(JSON.stringify(L.buildings), before);
});
