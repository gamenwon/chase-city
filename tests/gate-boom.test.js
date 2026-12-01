// Edge gate barriers: one shared model (render/gate-boom.js) with a NO
// ENTRY sign (red disc, white X on both faces) on every map; a closed gate
// stops every car (nothing passes or breaks it), on the training ground
// and downtown alike; police barricades never carry the sign.
import test from "node:test";
import assert from "node:assert/strict";
import { buildGateBoom, noEntrySign, GATE_BOOM } from "../src/render/gate-boom.js";
import { Simulation } from "../src/game/simulation.js";
import { mapGenerator } from "../src/world/maps.js";
import { PLAYER_LINEUP } from "../src/game/vehicles.js";
import { exitCoordinates } from "../src/game/escape.js";
import { angleDelta } from "../src/game/config.js";
import { random } from "../scripts/autoplay.js";
import { readFileSync } from "node:fs";

test("gate model: the boom as before, a NO ENTRY sign centred on it, X on both faces", () => {
  const { group, pivot, sign } = buildGateBoom();
  const segs = pivot.children.filter((o) => o.isMesh);
  assert.equal(segs.length, 6);
  assert.equal(sign.parent, pivot, "the sign rides on the boom");
  assert.ok(Math.abs(sign.position.x - GATE_BOOM.length / 2) < 1e-9);
  const discs = sign.children.filter((o) => o.geometry.type === "CylinderGeometry");
  assert.equal(discs.length, 2); // disc + rim
  const xs = sign.children.filter((o) => o.geometry.type === "BoxGeometry");
  assert.equal(xs.length, 4);
  assert.deepEqual([...new Set(xs.map((o) => Math.sign(o.position.z)))].sort(), [-1, 1], "both faces");
  // Big enough to read from the chase camera (2.3 m disc on a 12 m boom).
  assert.ok(GATE_BOOM.signRadius * 2 >= 2);
  assert.equal(group.children.filter((o) => o.isMesh).length, 1, "the post");
  // Shared parts: every gate uses the same geometry and materials.
  const other = noEntrySign();
  assert.equal(other.children[1].geometry, sign.children[1].geometry);
  // Police barricades are drawn elsewhere and never use it.
  for (const f of ["src/render/road-events.js"]) assert.ok(!readFileSync(f, "utf8").includes("gate-boom"));
});

for (const mapMission of ["trainDrive", "cityChaos"])
  test(`a closed gate stops every car (${mapMission === "trainDrive" ? "training ground" : "downtown"})`, () => {
    for (const vehicle of PLAYER_LINEUP) {
      const s = new Simulation(mapGenerator(11, "downtown"), { mission: mapMission, vehicle, city: true, cityProfile: "mobile", cityGenerator: mapGenerator, random: random(3), seed: 11, destroyer: false, helicopter: false });
      s.police = [];
      s.start();
      for (const e of s.layout.exits) {
        // Put the car on the exit road just inside, heading out.
        const back = (e.gate ?? 140) - 60;
        Object.assign(s.player, { x: e.anchor.x + e.dx * 4, z: e.anchor.z + e.dz * 4, angle: Math.atan2(-e.dx, -e.dz), vx: e.dx * 20, vz: e.dz * 20, speed: 20 });
        s.previousPlayer = { x: s.player.x, z: s.player.z };
        let far = -Infinity;
        for (let f = 0; f < 60 * 4; f++) {
          const want = Math.atan2(-e.dx, -e.dz), d = angleDelta(want, s.player.angle);
          s.update(1 / 60, { left: d > 0.02, right: d < -0.02 });
          far = Math.max(far, exitCoordinates(s.player, e).forward);
          s.police = [];
          s.health = s.hp = s.maxHp;
          s.result = null;
        }
        void back;
        assert.equal(s.escape.phase, "locked");
        assert.ok(far <= s.escape.bound + 0.01, `${vehicle} through the ${e.id} gate: ${far.toFixed(1)}`);
      }
    }
  });
