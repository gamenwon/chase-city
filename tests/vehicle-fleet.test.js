// Every car of the city nobody drives, in the new look (render/fleet).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import * as THREE from "three";
import { HEAVY_POLICE } from "../src/game/police.js";
import { TRAFFIC_TYPES } from "../src/render/cartoon.js";
import { POLICE, TRAFFIC, FLEET_VEHICLES } from "../src/render/fleet/fleet.js";
import { PARKED, soot } from "../src/render/fleet/yard.js";
import { excavator, forklift } from "../src/render/fleet/site.js";
import { VEHICLES, VehicleSystem } from "../src/preview/locations/vehicles.js";
import { LOW_VEHICLES } from "../src/render/vehicles/low.js";

const root = new URL("../src/", import.meta.url), read = (f) => fs.readFileSync(new URL(f, root), "utf8");
const model = (id) => { const t = read(`render/fleet/${id}/low.js`); return JSON.parse(t.slice(t.indexOf('...{"') + 3, t.lastIndexOf("}") - 1)); };
test("every kind of car in the game has a new model", () => {
  assert.deepEqual(Object.keys(POLICE).sort(), ["patrol", ...Object.keys(HEAVY_POLICE)].sort());
  assert.equal(new Set(Object.values(POLICE)).size, 3);
  assert.deepEqual(Object.keys(TRAFFIC).sort(), Object.keys(TRAFFIC_TYPES).sort());
  assert.deepEqual([...Object.keys(PARKED), "excavator", "forklift"].sort(), Object.keys(VEHICLES).sort());
  for (const id of FLEET_VEHICLES) assert.ok(!LOW_VEHICLES.includes(id), "not for driving");
});
test("fleet models: light, no display model, and only the police carry lamps", () => {
  for (const id of FLEET_VEHICLES) {
    const m = model(id);
    assert.ok((m.body.i + m.wheel.i * m.axles.length * 2) / 3 <= (m.axles.length > 2 ? 1750 : 1500), `${id}: triangles`);
    assert.equal(!!m.beacons, Object.values(POLICE).includes(id), id);
    if (m.beacons) assert.ok(m.beacons.red.at[0] < 0 && m.beacons.blue.at[0] > 0);
    assert.equal(fs.existsSync(new URL(`render/fleet/${id}/high.js`, root)), false, id);
  }
});
test("parked vehicles: new look and back, same places, same stages", () => {
  const batch = () => { const b = { shown: [], geometry: (k, make) => (make(), k), instance: (g, v) => b.shown.push(v) - 1, visible: (i, v) => (b.shown[i] = v), color() {}, matrix() {} }; return b; };
  const old = batch(), own = batch(), specs = [{ kind: "sedan", x: 1, z: 2, ry: 0 }, { kind: "excavator", x: 5, z: 6, ry: 1 }];
  const box = () => { const g = new THREE.BoxGeometry(2, 2, 3).toNonIndexed(); return g.setAttribute("aSoot", new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(1), 1)); };
  const s = new VehicleSystem(old, specs, {}), on = (b) => b.shown.filter(Boolean).length;
  s.setStage(s.list[0], 1);
  s.setFleet({ yard: () => ({ geometry: box, material: null, flat: { excavator, forklift } }) }, () => own);
  assert.deepEqual([on(old), on(own), s.list[0].stage], [1, 1, 1], "each drawn once: the machine in the first batch, the car in its own");
  s.setStage(s.list[0], 2), assert.equal(on(own), 1);
  s.setFleet(null), assert.deepEqual([on(old), on(own), s.list[0].stage], [2, 0, 2]);
  s.reset(), assert.deepEqual([on(old), s.list[0].x], [2, 1]);
  assert.ok(Math.max(...soot(box(), 2).attributes.aSoot.array) < 0.5, "burnt");
});
// 13th round (integration, the user's decision): the game draws the new
// fleet by default, ?cars=classic the earlier cars. Still: the fleet's code
// is fetched only when it is used (main.js imports it lazily, scene.js never
// statically), and the classic switch is there.
test("the game sets the fleet lazily, by default; ?cars=classic keeps the earlier cars", () => {
  const main = read("main.js");
  assert.match(main, /import\("\.\/render\/fleet\/fleet\.js"\)/, "a lazy import");
  assert.doesNotMatch(main, /^import .*fleet\/fleet/m, "never a static import");
  assert.match(main, /params\.get\("cars"\) === "classic"/);
  assert.match(main, /if \(!CLASSIC_CARS\)\s*import\("\.\/render\/fleet/);
  assert.doesNotMatch(read("render/scene.js"), /from "\.\/fleet\/fleet\.js"/);
});
