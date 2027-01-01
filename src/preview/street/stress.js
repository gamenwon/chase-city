// The hard test: 60 seconds through the whole city, not only the corner of
// the test district. Eight police cars at once with the boss truck, chain
// explosions beside the player every few seconds, low-rises brought down
// one after another, and nothing cleared away. The game's own rules and
// limits (CONFIG.maxPolice, debris budgets) stay as they are; only this
// page's copy of the map has more breakable low-rises than the real one
// (2), so that the worst case is worse than the game.
import { CHAOS_DEV } from "../../game/chaos-run.js";
import { blastWalls } from "../../game/buildings.js";

export const STRESS = { seconds: 60, extra: 8, first: 9, blast: 4.5 };
// Made breakable before the game starts: small, plain, spread out.
export function weaken(L) {
  const spots = [[-50, -50], [0, -50], [50, 0], [-50, 0], [-50, 50], [0, 50], [60, 60], [60, -40]], took = [];
  for (const [x, z] of spots) {
    const b = L.buildings.filter((q) => !q.destructible && !q.special && !q.landmark && !q.monument && q.w < 16 && q.d < 16 && q.h < 14).sort((a, c) => Math.hypot(a.x - x, a.z - z) - Math.hypot(c.x - x, c.z - z))[0];
    if (b) (b.destructible = true), (b.h = Math.min(b.h, 8.6)), took.push(b);
  }
  return took;
}
export function stress(sim) {
  Object.assign(CHAOS_DEV, { police: 8, boss: 1, length: 0, missions: false });
  const p = sim.player, keys = { left: false, right: false }, nav = sim.navigation, L = sim.layout;
  Object.assign(p, { x: 57.5, z: 62, angle: 0, y: 0, vx: 0, vz: 0, speed: 0, turn: 0 });
  // Round the city by the breakable buildings, in a loop.
  const marks = L.buildings.filter((b) => b.destructible).sort((a, b) => Math.atan2(a.z, a.x) - Math.atan2(b.z, b.x));
  let to = 0, path = [], at = 0, plan = 0, blow = STRESS.first, still = 0, last = { x: p.x, z: p.z };
  const travelled = { seconds: 0, metres: 0, police: 0, cells: new Set() };
  const run = (t) => {
    p.health = 100, (travelled.police = Math.max(travelled.police, sim.police.filter((c) => c.state === "active").length));
    const goal = marks[to % marks.length];
    if (Math.hypot(goal.x - p.x, goal.z - p.z) < 13) (to++, (path = [])), (plan = 0);
    if (t >= plan) (path = nav.findPath(p, marks[to % marks.length], 1.6) || []), (at = path.length > 1 ? 1 : 0), (plan = t + 2.5);
    while (at < path.length && Math.hypot(path[at].x - p.x, path[at].z - p.z) < 6) at++;
    const q = path[at] || goal, want = Math.atan2(-(q.x - p.x), -(q.z - p.z)), off = Math.atan2(Math.sin(want - p.angle), Math.cos(want - p.angle));
    // (Stuck in wrecks or against a wall: out into the road again.)
    const moved = Math.hypot(p.x - last.x, p.z - last.z);
    (travelled.metres += Math.min(moved, 2)), (last = { x: p.x, z: p.z }), travelled.cells.add(`${Math.floor(p.x / 20)},${Math.floor(p.z / 20)}`);
    still = moved < 0.05 ? still + 1 : 0;
    if (still > 50) { const n = nav.nearest(p, p, 1.6) || L.graph.nodes[0], m = L.graph.nodes.filter((k) => Math.hypot(k.x - n.x, k.z - n.z) > 20).sort((a, b) => Math.hypot(a.x - n.x, a.z - n.z) - Math.hypot(b.x - n.x, b.z - n.z))[0]; Object.assign(p, { x: m.x, z: m.z, vx: 0, vz: 0 }), (still = plan = 0); }
    (keys.left = off > 0.06), (keys.right = off < -0.06);
    if (t > blow) {
      blow += STRESS.blast;
      // Three cars bumper to bumper beside the player: the first sets off the
      // rest; the walls round them take the blast as in the game.
      const near = sim.police.filter((c) => c.state === "active").sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z)).slice(0, 3), sx = -Math.sin(p.angle), sz = -Math.cos(p.angle);
      near.forEach((c, i) => Object.assign(c, { x: p.x + sx * (7 + i * 3), z: p.z + sz * (7 + i * 3), vx: 0, vz: 0, y: 0, health: 12, sparePlayer: true }));
      if (near[0]) sim.explodePolice(near[0]);
      const b = marks.map((m) => [Math.hypot(m.x - p.x, m.z - p.z), m]).sort((a, c) => a[0] - c[0])[0];
      if (b[0] < 30) blastWalls(sim, { x: b[1].x, z: b[1].z }, 14, 3);
    }
    return keys;
  };
  return Object.assign(run, { travelled });
}
