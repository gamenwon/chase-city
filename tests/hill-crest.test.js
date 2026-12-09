// Hill summits (KNOWN_ISSUES: "invisible obstruction at hill summits").
// Found by driving every hill street of DOWNTOWN and PORT CITY with all
// five cars, both ways, at game speed: over a crest the car is in the air
// for a moment (up to ~6 m over a tall hill's far side) and the car-to-car
// contacts compared only the road level, not the height - a civilian or
// police car just past the crest (hidden from the chase camera by the
// crest itself) stopped the player in mid air. Now a car flying clear
// above another one's roof passes over it; on the ground, as before.
import test from "node:test";
import assert from "node:assert/strict";
import { Simulation } from "../src/game/simulation.js";
import { mapGenerator } from "../src/world/maps.js";
import { random } from "../scripts/autoplay.js";
import { angleDelta } from "../src/game/config.js";
import { groundHeight, clearAbove, CAR_ROOF } from "../src/game/jumps.js";

function drive(map, seed, hill, dir, veh, place) {
  const L = mapGenerator(seed, map);
  const f = L.features.filter((q) => q.kind === "hillstreet")[hill];
  const a = f.segs[0].a, last = f.segs[f.segs.length - 1], b = { x: last.a.x + last.ux * last.L, z: last.a.z + last.uz * last.L };
  const len = Math.hypot(b.x - a.x, b.z - a.z), dx = ((b.x - a.x) / len) * dir, dz = ((b.z - a.z) / len) * dir, st = dir > 0 ? a : b;
  const s = new Simulation(L, { mission: "survival60", city: true, cityProfile: "mobile", cityGenerator: mapGenerator, random: random(seed), seed, stageMap: map, vehicle: veh });
  s.start();
  s.policeEnabled = false;
  s.police = [];
  s.city.traffic = [];
  s.city.parking = [];
  s.city.budget = { ...s.city.budget, traffic: 0 };
  const p = s.player;
  Object.assign(p, { x: st.x - dx * 35, z: st.z - dz * 35, y: 0, level: 0, angle: Math.atan2(-dx, -dz) });
  const log = [];
  let placed = false;
  for (let t = 0; t < 10; t += 1 / 60) {
    const fw = (p.x - st.x) * dx + (p.z - st.z) * dz;
    if (fw > len + 25) break;
    if (place && !placed && fw > place.f - 18) {
      // A car standing on the road where the player will be high in the air.
      s.city.traffic.push({ id: 999, x: st.x + dx * place.f, z: st.z + dz * place.f, angle: p.angle, vx: 0, vz: 0, parked: true, state: "parked", health: 100, color: 0xffffff });
      placed = true;
    }
    const d = angleDelta(Math.atan2(-(st.x + dx * (fw + 12) - p.x), -(st.z + dz * (fw + 12) - p.z)), p.angle);
    s.hp = s.maxHp;
    s.update(1 / 60, { left: d > 0.03, right: d < -0.03 });
    log.push({ f: (p.x - st.x) * dx + (p.z - st.z) * dz, above: (p.y || 0) - groundHeight(L.mounds, p.x, p.z), air: !!p.air, spd: Math.hypot(p.vx, p.vz) });
  }
  return { log, len, s };
}

test("hill crest: a car flying clear over a car past the summit is not stopped in mid air (tall hills, every car, both ways)", { timeout: 600000 }, () => {
  let checked = 0;
  for (const [map, seed] of [["downtown", 1], ["downtown", 2], ["port", 1]]) {
    const hills = mapGenerator(seed, map).features.filter((q) => q.kind === "hillstreet");
    for (const [hi, h] of hills.entries()) {
      if (!h.tall) continue;
      for (const dir of [1, -1])
        for (const veh of ["starter", "mini", "monster", "super", "armored"]) {
          // Where is it highest above the road (in the air), first without a car there.
          const free = drive(map, seed, hi, dir, veh);
          const top = free.log.filter((q) => q.air && q.f > 0 && q.f < free.len).sort((x, y) => y.above - x.above)[0];
          if (!top || top.above < CAR_ROOF + 0.6) continue;
          const run = drive(map, seed, hi, dir, veh, { f: top.f });
          const at = run.log.findIndex((q) => q.f >= top.f - 1);
          const before = run.log[Math.max(0, at - 3)].spd, after = run.log[Math.min(run.log.length - 1, at + 6)].spd;
          assert.ok(after > before * 0.9, `${map}:${seed} hill${hi} dir${dir} ${veh}: over the car at ${top.above.toFixed(1)} m (${before.toFixed(1)} -> ${after.toFixed(1)} m/s)`);
          assert.ok(run.log[run.log.length - 1].f > run.len, `${map}:${seed} hill${hi} dir${dir} ${veh}: over the hill`);
          checked++;
        }
    }
  }
  assert.ok(checked >= 10, `checked ${checked} drives`);
});

test("hill crest: cars on the ground still collide; a low jump onto a car still hits it", () => {
  const s = { layout: { mounds: [] } };
  const g = { x: 0, z: 0 };
  assert.equal(clearAbove(s, { x: 0, z: 0, y: 0 }, g), false, "both on the ground");
  assert.equal(clearAbove(s, { x: 0, z: 0, y: 0.9, air: true }, g), false, "a low hop lands on it");
  assert.equal(clearAbove(s, { x: 0, z: 0, y: CAR_ROOF + 0.5, air: true }, g), true, "clear over its roof");
});
