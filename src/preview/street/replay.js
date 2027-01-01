// One drive, always the same: up the street into the garage's front, out
// through its side, round the park and into it again, with two police cars
// blown up on the crossing. Steering only through the game's own left and right keys.
import { HERO, CROSSING } from "./site.js";
export const REPLAY = { seconds: 13, from: { x: 57.5, z: 62, angle: 0 } };
export function replay(sim) {
  const b = sim.layout.buildings[HERO], E = b.x + b.w / 2, S = b.z + b.d / 2, keys = { left: false, right: false };
  const way = [[58, 31], [E - 1.8, S - 2], [E + 4, 5], [E + 15, 0], [84, 8], [76, 24], [E + 4, 17], [45, 12], [44, S + 4], [30, 25]];
  let at = 0;
  const p = sim.player;
  Object.assign(p, { ...REPLAY.from, y: 0, vx: 0, vz: 0, speed: 0, turn: 0 });
  const blow = [[3.4, 3, 2], [11.5, E + 1.6 - CROSSING.x, 12 - CROSSING.z]];
  let blown = 0;
  return (t) => {
    p.health = 100;
    if (at < way.length && Math.hypot(way[at][0] - p.x, way[at][1] - p.z) < 4.5) at++;
    const [x, z] = way[Math.min(at, way.length - 1)], want = Math.atan2(-(x - p.x), -(z - p.z)), off = Math.atan2(Math.sin(want - p.angle), Math.cos(want - p.angle));
    (keys.left = off > 0.05), (keys.right = off < -0.05);
    if (blown < blow.length && t > blow[blown][0]) {
      const c = sim.police.find((q) => q.state === "active");
      if (c) Object.assign(c, { x: CROSSING.x + blow[blown][1], z: CROSSING.z + blow[blown][2], vx: 0, vz: 0, y: 0, sparePlayer: true }), sim.explodePolice(c);
      blown++;
    }
    return keys;
  };
}
