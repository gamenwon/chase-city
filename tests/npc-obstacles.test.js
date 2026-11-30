// Vehicle-specific obstacle rules: the coin carrier never passes a police
// barricade (it turns off and takes another road, escape boost or not);
// the DESTROYER smashes through one; neither drives through buildings.
import test from "node:test";
import assert from "node:assert/strict";
import { generateCity } from "../src/world/citygen.js";
import { createLayout } from "../src/world/layout.js";
import { Simulation } from "../src/game/simulation.js";
import { placeDestroyer } from "../src/game/destroyer.js";

const barricadeAhead = (s, body, ahead) => {
  const a = body.angle, x = body.x - Math.sin(a) * ahead, z = body.z - Math.cos(a) * ahead;
  const vertical = Math.abs(Math.cos(a)) > Math.abs(Math.sin(a)); // driving along z: it spans x
  const b = { id: 1, kind: "barricade", x, z, w: vertical ? 16 : 1.2, d: vertical ? 1.2 : 16, vertical, road: { x, z }, roadHalf: 5.5, forward: { x: 0, z: 0 }, born: s.elapsed, expires: Infinity };
  s.barricades.push(b);
  s.refreshNavigation();
  return b;
};
const inside = (b, p, r) => Math.abs(p.x - b.x) < b.w / 2 + r - 0.3 && Math.abs(p.z - b.z) < b.d / 2 + r - 0.3;

test("coin carrier: a barricade across its road is never passed; it turns off and keeps going (also while escaping)", () => {
  for (const seed of [3, 5]) {
    const s = new Simulation(createLayout(), { cityGenerator: generateCity, seed, vehicle: "starter", mission: "cityChaos", destroyer: false, helicopter: false });
    s.start();
    s.police = [];
    const t = s.target;
    t.state = "fleeing";
    s.player.x += 300; // (far away: no hits, no arrest)
    for (let i = 0; i < 30; i++) s.update(1 / 60, {});
    const b = barricadeAhead(s, t, 16);
    t.surge = 1.75; // escaping at 150%
    const start = { x: t.x, z: t.z };
    let crossed = false, far = 0;
    for (let i = 0; i < 60 * 10; i++) {
      s.arrest = 0;
      s.update(1 / 60, {});
      if (inside(b, t, 1.25)) crossed = true;
      far = Math.max(far, Math.hypot(t.x - start.x, t.z - start.z));
    }
    assert.equal(crossed, false, `seed ${seed}: never through the barricade`);
    assert.ok(far > 25, `seed ${seed}: it found another way (${far.toFixed(0)} m)`);
    assert.ok(s.barricades.includes(b), "the barricade is still there");
  }
});

test("DESTROYER: smashes a barricade in its way (gone, the truck slowed), as it chases", () => {
  const s = new Simulation(createLayout(), { cityGenerator: generateCity, seed: 3, vehicle: "starter", reinforcements: false, barricades: false, destroyer: true, destroyerFirstAt: 9999 });
  s.start();
  s.police = [];
  const p = s.player, a = p.angle;
  const d = placeDestroyer(s, p.x + Math.sin(a) * 26, p.z + Math.cos(a) * 26, a);
  const b = barricadeAhead(s, d, 8);
  for (let i = 0; i < 60 * 4 && s.barricades.includes(b); i++) {
    Object.assign(p, { vx: 0, vz: 0, speed: 0 });
    s.arrest = 0;
    s.update(1 / 60, {});
  }
  assert.equal(s.barricades.includes(b), false, "smashed");
  assert.equal(s.destroyerStats.barricadesSmashed, 1);
});
