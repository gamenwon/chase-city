// A test driver for CHAOS MODE's building missions that rams the way a
// player does (7th round): drive to the run-up point of the target's
// rammable face (chaos-missions.js buildingAccess), swing in square to
// the wall, hit it, drive back out along the lane and come again. Legal
// left / right steering only, like missionbot.js (the car drives itself
// forward); it never edits the game's state. With no building target it
// hands over to missionbot.js.
//
// It exists to tell the bot's own driving limits apart from the map's:
// where this driver fails at a target that buildingAccess passes, look at
// the map; where only the plain mission bot fails, it is the bot.
import { angleDelta } from "../src/game/config.js";
import { buildingAccess } from "../src/game/chaos-missions.js";
import { missionBot } from "./missionbot.js";

const steer = (p, x, z, dead = 0.05) => {
  const d = angleDelta(Math.atan2(-(x - p.x), -(z - p.z)), p.angle);
  return { left: d > dead, right: d < -dead };
};

export function ramBot(seedRandom = Math.random) {
  const base = missionBot(seedRandom);
  let target = null, face = null, phase = "approach", route = [], replanAt = 0, phaseAt = 0;
  let lastPos = null, lastMoveAt = 0, unstickUntil = -1, unstickDir = 1;
  const stats = { rams: 0, stalls: 0 };
  const drive = (sim) => {
    const p = sim.player, run = sim.chaosRun, m = run?.current;
    const mk = m && ["buildings", "landmark", "rumWarehouse", "hotdog"].includes(m.id) ? m.def.markers?.(sim, run, m.inst)?.[0] : null;
    const b = mk ? (sim.layout.buildings || []).find((q) => q.x === mk.x && q.z === mk.z) : null;
    if (!b) {
      target = null;
      return base(sim);
    }
    if (!lastPos || Math.hypot(p.x - lastPos.x, p.z - lastPos.z) > 3) (lastPos = { x: p.x, z: p.z }), (lastMoveAt = sim.elapsed);
    if (sim.elapsed - lastMoveAt > 2.2 && sim.elapsed > unstickUntil + 1.5) {
      unstickUntil = sim.elapsed + 1.1;
      unstickDir = seedRandom() < 0.5 ? 1 : -1;
      lastMoveAt = sim.elapsed;
      route = [];
      stats.stalls++;
      if (phase === "in") phase = "out";
    }
    if (sim.elapsed < unstickUntil) return { left: unstickDir > 0, right: unstickDir < 0 };
    if (b !== target) {
      target = b;
      const faces = buildingAccess(sim, b);
      face = faces.slice().sort((f, g) => Math.hypot(f.sx - p.x, f.sz - p.z) - Math.hypot(g.sx - p.x, g.sz - p.z))[0] || null;
      phase = "approach";
      route = [];
    }
    if (!face) return base(sim);
    const v = Math.hypot(p.vx || 0, p.vz || 0);
    // Where the car is in the face's lane: out from the wall, across it.
    const along = (p.x - face.x) * face.nx + (p.z - face.z) * face.nz;
    const side = Math.abs((p.x - face.x) * face.nz - (p.z - face.z) * face.nx);
    const half = (face.nx ? b.w : b.d) / 2;
    const radius = sim.vehicle?.stats?.radius || 1.15;
    if (phase === "approach") {
      if (Math.hypot(face.sx - p.x, face.sz - p.z) < 6 || (along > 5 && along < face.run + 4 && side < 2.5)) (phase = "in"), (phaseAt = sim.elapsed);
      else {
        if (sim.elapsed >= replanAt || !route.length) {
          route = [...(sim.navigation.findPath({ x: p.x, z: p.z, level: p.level }, { x: face.sx, z: face.sz }) || []), { x: face.sx, z: face.sz }];
          replanAt = sim.elapsed + 0.8;
        }
        while (route.length > 1 && Math.hypot(route[0].x - p.x, route[0].z - p.z) < 6) route.shift();
        const tg = route[0];
        return steer(p, tg.x, tg.z);
      }
    }
    if (phase === "in") {
      // At the wall (or stopped short of it): back out for another go.
      if (along < radius + 0.8 || (sim.elapsed - phaseAt > 1 && v < 3)) {
        stats.rams++;
        phase = "out";
        phaseAt = sim.elapsed;
      } else if (along > face.run + 14 || side > half + 8) phase = "approach";
      else return steer(p, face.x, face.z, 0.03);
    }
    if (phase === "out") {
      if (along >= face.run - 1 || sim.elapsed - phaseAt > 6) {
        phase = "in";
        phaseAt = sim.elapsed;
        return steer(p, face.x, face.z, 0.03);
      }
      return steer(p, face.sx + face.nx * 6, face.sz + face.nz * 6);
    }
    return base(sim);
  };
  drive.stats = stats;
  return drive;
}
