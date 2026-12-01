// Map management: one registry (TRAINING, MAP 01 downtown, MAP 02 port
// city, announced maps); each run loads only its map; CITY CHAOS follows
// the main-stage map chosen on the main screen; training stays on its own
// ground; switching back and forth gives clean, independent runs.
import test from "node:test";
import assert from "node:assert/strict";
import { Simulation } from "../src/game/simulation.js";
import { MAPS, STAGE_MAPS, mapGenerator, isStageMap } from "../src/world/maps.js";
import { homeMaps } from "../src/ui/menus.js";
import { random } from "../scripts/autoplay.js";

test("registry: training, MAP 01 downtown, MAP 02 port city, then announced maps", () => {
  assert.equal(MAPS.training.slot, "TRAINING");
  assert.equal(MAPS.downtown.slot, "MAP 01");
  assert.equal(MAPS.port.slot, "MAP 02");
  assert.deepEqual(STAGE_MAPS.slice(0, 2), ["downtown", "port"]);
  assert.ok(!MAPS.training.stage, "training is not a main stage (its own tab)");
  // Each map's CITY CHAOS card, then that map's own missions under it.
  const cards = homeMaps("downtown");
  assert.deepEqual(cards.slice(0, 4).map((c) => c.map || c.id), ["downtown", "coinRush", "port", "cargoRun"]);
  assert.equal(cards[0].current, true);
  assert.deepEqual(cards.slice(0, 4).map((c) => c.number), ["01", "01-A", "02", "02-A"]);
  for (const c of cards) if (c.map) assert.equal(c.enabled, !!MAPS[c.map].ready);
});

test("each run loads only its map; CITY CHAOS follows the chosen stage map; training keeps its own", () => {
  const s = new Simulation(mapGenerator(3, "downtown"), { mission: "cityChaos", city: true, cityProfile: "mobile", cityGenerator: mapGenerator, random: random(1), stageMap: "downtown" });
  assert.equal(s.mapId, "downtown");
  s.reset("trainParcels");
  assert.equal(s.mapId, "training");
  assert.equal(s.layout.id, "training");
  // A stage map that is not built is ignored (downtown instead).
  s.stageMap = "mountain";
  s.reset("cityChaos");
  assert.equal(s.mapId, "downtown");
  for (const id of STAGE_MAPS.filter(isStageMap)) {
    s.stageMap = id;
    s.reset("cityChaos");
    assert.equal(s.mapId, id);
    s.reset("trainDrive");
    assert.equal(s.mapId, "training", "training is never replaced by the stage map");
  }
});

test("switching maps back and forth: clean runs, nothing carried over", () => {
  const s = new Simulation(mapGenerator(3, "downtown"), { mission: "cityChaos", city: true, cityProfile: "mobile", cityGenerator: mapGenerator, random: random(4), stageMap: "downtown" });
  const seen = [];
  for (let k = 0; k < 6; k++) {
    s.reset(k % 2 ? "trainDrive" : "cityChaos");
    s.start();
    for (let f = 0; f < 120; f++) s.update(1 / 60, { left: f % 60 < 20 });
    seen.push({ map: s.mapId, police: s.police.length, nodes: s.navigation.nodes.length, solids: s.staticSolids.length });
    // The run's own map data only: the navigation graph is the layout's.
    assert.ok(s.navigation.nodes.every((n) => Math.max(Math.abs(n.x), Math.abs(n.z)) <= (s.layout.frame?.gate ?? 150) + 12));
    if (s.mapId === "training") {
      assert.equal(s.police.length, 0);
      assert.ok(s.navigation.nodes.length < 200, `${s.navigation.nodes.length} nav nodes`);
    }
  }
  assert.deepEqual([...new Set(seen.map((r) => r.map))].sort(), ["downtown", "training"]);
});
