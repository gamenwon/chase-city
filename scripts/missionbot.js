// A test driver for the shared modes and CHAOS MODE: legal left / right
// steering only (the car drives itself forward), along the road graph to
// what the mission points at - its guide (the HUD arrow's target), else
// the escape gate once open, a waiting pickup, the fleeing target. With no
// goal it wanders to random road points. It never edits the game's state;
// a test that wants it to survive says so itself.
import { angleDelta } from "../src/game/config.js";

// The escape gate: to the road end inside it first, then straight on out.
function gateGoal(sim) {
  const e = sim.escape.exit, p = sim.player;
  const rx = p.x - e.anchor.x, rz = p.z - e.anchor.z;
  const along = rx * e.dx + rz * e.dz, side = Math.abs(rx * e.dz - rz * e.dx);
  // (At or past the road end and lined up: on out along the gate's centre
  // line, steering back onto it, until the line is crossed.)
  const out = along > -12 && side < 12;
  return out ? { x: e.anchor.x + e.dx * (along + 40), z: e.anchor.z + e.dz * (along + 40), gate: true, moving: true } : { x: e.anchor.x, z: e.anchor.z, gate: true };
}
export function missionGoal(sim) {
  const p = sim.player;
  // (A BIG COIN knocked out nearby: pick it up before the next target.)
  let coin = null, cd = 40;
  for (const c of sim.coins || []) {
    if (c.taken || !c.big) continue;
    const d = Math.hypot(c.x - p.x, c.z - p.z);
    if (d < cd) (cd = d), (coin = { x: c.x, z: c.z, moving: d < 22 });
  }
  if (coin) return coin;
  const g = sim.mission?.definition?.guide?.(sim);
  if (g && Number.isFinite(g.x)) {
    // (An escape gate: drive on through it, past the line.)
    if (sim.escape?.phase === "open" && sim.escape.exit && g.name === sim.escape.exit.name) return gateGoal(sim);
    return { x: g.x, z: g.z };
  }
  if (sim.escape?.phase === "open") return gateGoal(sim);
  let best = null, bd = Infinity;
  for (const q of sim.pickups || []) {
    if (q.taken || q.locked || q.delivered || q.drop) continue;
    const d = Math.hypot(q.x - p.x, q.z - p.z);
    if (d < bd) (bd = d), (best = { x: q.x, z: q.z });
  }
  if (best) return best;
  const t = sim.target;
  if (t && t.state === "fleeing") return { x: t.x, z: t.z, moving: true };
  return null;
}

export function missionBot(seedRandom = Math.random) {
  let goal = null, route = [], replanAt = 0, wander = null, lastMoveAt = 0, lastPos = null, unstickUntil = -1, unstickDir = 1, sinceT = 0;
  return (sim) => {
    const p = sim.player;
    if (sim.elapsed < sinceT) (lastMoveAt = 0), (unstickUntil = -1), (lastPos = null);
    sinceT = sim.elapsed;
    if (!lastPos || Math.hypot(p.x - lastPos.x, p.z - lastPos.z) > 3) (lastPos = { x: p.x, z: p.z }), (lastMoveAt = sim.elapsed);
    // (Pressed against something for a while: a hard turn one way, then
    // the route afresh.)
    if (sim.elapsed - lastMoveAt > 2.2 && sim.elapsed > unstickUntil + 1.5) {
      unstickUntil = sim.elapsed + 1.1;
      unstickDir = seedRandom() < 0.5 ? 1 : -1;
      route = [];
      lastMoveAt = sim.elapsed;
    }
    if (sim.elapsed < unstickUntil) return { left: unstickDir > 0, right: unstickDir < 0 };
    goal = missionGoal(sim);
    if (!goal) {
      if (!wander || Math.hypot(wander.x - p.x, wander.z - p.z) < 12 || sim.elapsed - lastMoveAt > 4) {
        const nodes = sim.navigation?.nodes || [];
        for (let k = 0; k < 30; k++) {
          const n = nodes[Math.floor(seedRandom() * nodes.length)];
          if (n && !n.level && Math.hypot(n.x - p.x, n.z - p.z) > 50) {
            wander = { x: n.x, z: n.z };
            break;
          }
        }
      }
      goal = wander;
    }
    if (!goal) return {};
    const close = Math.hypot(goal.x - p.x, goal.z - p.z);
    // (Moving goals and the last stretch: straight at it.)
    if (close < 22 || goal.moving) route = [goal];
    else if (sim.elapsed >= replanAt || !route.length) {
      route = [...(sim.navigation.findPath({ x: p.x, z: p.z, level: p.level }, goal) || []), goal];
      replanAt = sim.elapsed + 0.8;
    }
    while (route.length > 1 && Math.hypot(route[0].x - p.x, route[0].z - p.z) < 6) route.shift();
    const tg = route[0] || goal;
    const d = angleDelta(Math.atan2(-(tg.x - p.x), -(tg.z - p.z)), p.angle);
    return { left: d > 0.05, right: d < -0.05 };
  };
}
