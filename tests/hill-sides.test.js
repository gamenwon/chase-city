// Hill streets (jumps.js): a car drives over the hill along the street,
// but cannot climb the steep side of the tall hill from beside it.
import test from "node:test";
import assert from "node:assert/strict";
import { generateCity } from "../src/world/citygen.js";
import { createLayout } from "../src/world/layout.js";
import { Simulation } from "../src/game/simulation.js";
import { groundHeight } from "../src/game/jumps.js";

function setup(seed) {
  const s = new Simulation(createLayout(), { cityGenerator: generateCity, seed, reinforcements: false, barricades: false, helicopter: false });
  s.start();
  s.police = [];
  const m = s.layout.mounds.find((q) => q.hill && q.tall) || s.layout.mounds.filter((q) => q.hill).sort((a, b) => b.h - a.h)[0];
  return { s, p: s.player, m };
}
const drive = (s, p, ang, sp, n) => {
  for (let i = 0; i < n; i++) {
    s.arrest = 0;
    Object.assign(p, { angle: ang, vx: -Math.sin(ang) * sp, vz: -Math.cos(ang) * sp, speed: sp });
    s.update(1 / 60, {});
  }
};

for (const seed of [3, 5]) {
  test(`hill sides (seed ${seed}): driving at the tall hill from beside it, the car stays at street level`, () => {
    const { s, p, m } = setup(seed);
    assert.ok(m && m.h > 3, "a tall hill");
    const nx = -m.uz, nz = m.ux; // across the street
    const d = m.w + 6;
    Object.assign(p, { x: m.x + nx * d, z: m.z + nz * d, y: 0, level: 0 });
    s.previousPlayer = { x: p.x, z: p.z };
    const ang = Math.atan2(nx, nz); // facing -n: toward the hill
    drive(s, p, ang, 14, 90);
    assert.ok((p.y || 0) < 1.6, `climbed to ${p.y}`);
    assert.ok(groundHeight(s.layout.mounds, p.x, p.z) < 2 || (p.y || 0) < 1.6);
  });
  test(`hill street (seed ${seed}): along the street the car still goes over the top`, () => {
    const { s, p, m } = setup(seed);
    Object.assign(p, { x: m.x - m.ux * (m.len + 6), z: m.z - m.uz * (m.len + 6), y: 0, level: 0 });
    s.previousPlayer = { x: p.x, z: p.z };
    const ang = Math.atan2(-m.ux, -m.uz);
    let top = 0;
    for (let i = 0; i < 150; i++) {
      s.arrest = 0;
      Object.assign(p, { angle: ang, vx: -Math.sin(ang) * 12, vz: -Math.cos(ang) * 12, speed: 12 });
      s.update(1 / 60, {});
      top = Math.max(top, p.y || 0);
    }
    assert.ok(top > m.h * 0.8, `top ${top} of ${m.h}`);
  });
}
