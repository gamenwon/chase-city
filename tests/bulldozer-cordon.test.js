// BULLDOZER vs the arrest cordon. The blade wrecks an ordinary police car
// head-on, but the cars of a cordon closing round the player follow the
// existing rules (as for the plain ARMORED). The cordon's cars drive as
// blockers (mode "block", not "contain"), so before the countdown had
// started the blade shoved and wrecked them - and the arrest's escape probe,
// driving the same blade on a copy, always found a way out: a sealed cordon
// never started the countdown and the truck drove through it.
import test from "node:test";
import assert from "node:assert/strict";
import { Simulation } from "../src/game/simulation.js";
import { makePolice } from "../src/game/police.js";
import { CONFIG } from "../src/game/config.js";
import { DEV_CONFIG } from "../src/game/dev-config.js";

const RELEASE = DEV_CONFIG.unlimitedItems;
test.after(() => (DEV_CONFIG.unlimitedItems = RELEASE));

// The player stopped in the open, four police cars parked broadside round
// it (a sealed cordon), the blade deployed or not.
function boxedIn(item) {
  DEV_CONFIG.unlimitedItems = true;
  const s = new Simulation({ buildings: [] }, { reinforcements: false, barricades: false, vehicle: "armored" });
  s.start();
  const p = s.player;
  const still = () => Object.assign(p, { x: 0, z: 0, angle: 0, vx: 0, vz: 0, speed: 0 });
  s.police = [];
  if (item) {
    assert.ok(s.useItem(item).ok);
    for (let i = 0; i < 40; i++) {
      still();
      s.update(1 / 60, {});
    }
    assert.ok(s.blade?.deployed >= 0.99, "blade down");
  }
  still();
  s.previousPlayer = { x: 0, z: 0 };
  s.cordonId = 1;
  s.cordon = { id: "cordon-1", x: 0, z: 0, born: s.elapsed, heldAt: s.elapsed, sealedAt: null, dismountedAt: null, slots: [] };
  s.police = [0, 1, 2, 3].map((i) => {
    const a = (i * Math.PI) / 2, x = -Math.sin(a) * 3.4, z = -Math.cos(a) * 3.4, angle = a + Math.PI / 2;
    return Object.assign(makePolice(i), { x, z, angle, speed: 0, blockId: "cordon-1", blockKind: "cordon", blockState: "hold", blockSlot: { x, z, angle } });
  });
  return s;
}
function run(s, seconds = CONFIG.arrestSeconds + 1.5) {
  let left = 0;
  for (let i = 0; i < seconds * 60 && !s.result; i++) {
    const held = s.police.map((c) => c.blockState);
    s.update(1 / 60, {});
    s.police.forEach((c, k) => (left += held[k] === "hold" && c.blockState !== "hold"));
  }
  return { result: s.result, left, active: s.police.filter((c) => c.state === "active").length, health: s.police.map((c) => c.health) };
}

test("BULLDOZER: a sealed police cordon is not shoved or wrecked by the blade; the truck is arrested exactly as without it", () => {
  const plain = run(boxedIn(null));
  assert.equal(plain.result, "arrested", "plain ARMORED: arrested");
  const s = boxedIn("bulldozer");
  const t0 = s.elapsed;
  const blade = run(s);
  assert.equal(blade.result, "arrested", `with the blade: arrested too ${JSON.stringify({ ...blade, p: [s.player.x, s.player.z] })}`);
  assert.ok(s.elapsed - t0 < CONFIG.arrestSeconds + 0.3, "no slower than the plain truck");
  assert.equal(blade.active, 4, "no cordon car wrecked");
  assert.equal(blade.left, 0, "no cordon car shoved off its slot");
  assert.ok(blade.health.every((h) => h === 100), `no damage to the cordon ${blade.health}`);
  assert.ok(!s.itemStats.bladeShoves, "the blade never shoved a cordon car");
});
