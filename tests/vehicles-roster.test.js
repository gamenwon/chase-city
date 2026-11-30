// The playable roster (vehicles.js): five cars, each with a reason to pick
// it; the vehicle page's figures come from the cars' own stats.
import test from "node:test";
import assert from "node:assert/strict";
import { PLAYER_LINEUP, VEHICLES, ARCHIVED_VEHICLES, RESERVED_VEHICLES, getVehicle, vehicleSpecs } from "../src/game/vehicles.js";
import { homeMissions } from "../src/ui/menus.js";

test("roster: five playable cars; muscle and ice cream archived; SUV and bulldozer reserved", () => {
  assert.deepEqual([...PLAYER_LINEUP], ["starter", "super", "mini", "monster", "armored"]);
  for (const id of ["muscle", "icecream"]) {
    assert.ok(!VEHICLES[id], `${id} not active`);
    assert.ok(ARCHIVED_VEHICLES[id], `${id} kept for reuse`);
  }
  for (const id of ["suv", "dozer"]) {
    assert.ok(RESERVED_VEHICLES[id]);
    assert.ok(!PLAYER_LINEUP.includes(id));
  }
});

test("roster: each car leads where it should", () => {
  const st = (id) => getVehicle(id).stats;
  const best = (k, pick = Math.max) => pick(...PLAYER_LINEUP.map((id) => st(id)[k] ?? 0));
  assert.equal(st("super").topSpeed, best("topSpeed"));
  assert.equal(st("super").accel, best("accel"));
  assert.equal(st("mini").steerResponse, best("steerResponse"));
  assert.equal(st("monster").impact, best("impact"));
  assert.ok(st("monster").climbs);
  assert.equal(st("armored").maxHp, best("maxHp"));
  assert.equal(st("armored").grip, best("grip"));
  assert.equal(st("armored").turnRate, best("turnRate")); // the tightest circle
});

test("vehicle page figures are read from the config", () => {
  const sp = vehicleSpecs(getVehicle("super"));
  assert.equal(sp.rows.find((r) => r.key === "speed").value, `${Math.round(getVehicle("super").stats.topSpeed * 3.6)} km/h`);
  assert.equal(sp.rows.find((r) => r.key === "speed").bar, 5);
  assert.equal(vehicleSpecs(getVehicle("armored")).rows.find((r) => r.key === "durability").value, "220 HP");
  for (const id of PLAYER_LINEUP) assert.ok(vehicleSpecs(getVehicle(id)).traits.length >= 1);
});

test("main screen missions: catalog missions enabled, planned maps disabled", () => {
  const list = homeMissions(["cityChaos", "survival60"]);
  assert.deepEqual(list.filter((m) => m.enabled).map((m) => m.id), ["cityChaos", "survival60"]);
  assert.ok(list.some((m) => !m.enabled), "a disabled entry");
});
