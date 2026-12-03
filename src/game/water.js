// Water (maps with layout.water: PORT CITY). Shared handling for any car
// that ends up in it (off a deck, off a gangway, shoved over the edge):
//   player    a splash, the car sinks for a moment (no damage), then it is
//             put back on the nearest road point out of the water, facing
//             along the road, and drives on
//   police    a splash; the car is taken out and comes back by the road
//             network (as a car that lost the chase: it is put on the road
//             point nearest to where it fell, behind the player's view)
//   target    a splash; back on the nearest road and it re-plans its route
//   boss      the same as the target
//   traffic   a splash; the car is gone (street life refills itself)
// Maps without water: nothing here runs.
import { groundHeight } from "./jumps.js";
import { replanTarget } from "./target.js";

export const WATER = Object.freeze({ sinkTime: 1.1, depth: 2.6, surface: 0.3, rescueGrace: 2.5 });

export function inWater(layout, x, z) {
  const w = layout?.water;
  if (!w?.length) return false;
  if (!w.some((r) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1)) return false;
  // (Dry ground out in the water: PORT CITY's lighthouse pier.)
  if (layout.dry?.some((r) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1)) return false;
  // (On a gangway or a deck, even where it is still level with the quay:
  // not in the water.)
  for (const m of layout.mounds || []) {
    if (!m.cliff) continue;
    const dx = x - m.x, dz = z - m.z;
    if (Math.abs(dx * m.ux + dz * m.uz) < m.len && Math.abs(-dx * m.uz + dz * m.ux) < m.w + 0.4) return false;
  }
  return groundHeight(layout.mounds || [], x, z) < 0.05;
}
// The road point nearest to (x, z) that is out of the water.
function nearestDry(sim, x, z, far = 0) {
  let best = null, bd = Infinity;
  const nav = sim.navigation;
  for (const n of nav.nodes) {
    if (nav.baseNodeCount !== undefined && n.id >= nav.baseNodeCount) continue;
    if (inWater(sim.layout, n.x, n.z)) continue;
    const d = Math.hypot(n.x - x, n.z - z);
    if (d < far) continue;
    if (d < bd) (bd = d), (best = n);
  }
  return best;
}
function along(sim, n) {
  const m = n.neighbors?.length ? sim.navigation.nodes[n.neighbors[0]] : null;
  return m ? Math.atan2(-(m.x - n.x), -(m.z - n.z)) : 0;
}
function splash(sim, body, who, size = 1) {
  sim.events.push({ id: ++sim.eventId, type: "splash", who, x: body.x, z: body.z, size, time: sim.elapsed });
  sim.city?.events.push({ id: ++sim.city.eventId, type: "impact", x: body.x, z: body.z, strength: 9, sound: "thud" });
  sim.stats.splashes = (sim.stats.splashes || 0) + 1;
  (sim.stats.splashBy ||= {})[who] = (sim.stats.splashBy[who] || 0) + 1;
}
const wet = (sim, b) => !b.air && (b.y || 0) < WATER.surface && inWater(sim.layout, b.x, b.z);

// The player: sinking (no driving), then back on the road.
export function playerSinking(sim, dt) {
  const p = sim.player, s = p.sunk;
  if (!s) return false;
  s.t += dt;
  p.vx = p.vz = 0;
  p.speed = 0;
  p.y = -Math.min(WATER.depth, s.t * 3);
  if (s.t >= WATER.sinkTime) {
    const n = nearestDry(sim, s.x, s.z);
    if (n) {
      p.x = n.x;
      p.z = n.z;
      p.angle = along(sim, n);
      p.lastLegal = { x: n.x, z: n.z };
    }
    p.y = groundHeight(sim.layout.mounds || [], p.x, p.z);
    p.air = false;
    p.vy = p.jumpVy = 0;
    p.onMound = p.y > 0;
    p.sunk = null;
    p.rescueGrace = sim.elapsed + WATER.rescueGrace;
    sim.previousPlayer = { x: p.x, z: p.z };
    sim.events.push({ id: ++sim.eventId, type: "rescued", x: p.x, z: p.z, time: sim.elapsed });
  }
  return true;
}

export function updateWater(sim) {
  if (!sim.layout?.water?.length || sim.result) return;
  const p = sim.player;
  if (!p.sunk && wet(sim, p)) {
    p.sunk = { t: 0, x: p.x, z: p.z };
    splash(sim, p, "player", 1.2);
  }
  for (const c of sim.police) {
    if (c.state !== "active" || !wet(sim, c)) continue;
    splash(sim, c, "police");
    const n = nearestDry(sim, c.x, c.z, 25) || nearestDry(sim, c.x, c.z);
    if (n) Object.assign(c, { x: n.x, z: n.z, vx: 0, vz: 0, y: groundHeight(sim.layout.mounds || [], n.x, n.z), air: false, vy: 0, angle: along(sim, n), route: [], routeTimer: 0 });
  }
  for (const [b, who] of [[sim.target, "target"], [sim.destroyer, "boss"]]) {
    if (!b || b.state === "wrecked" || b.state === "waiting" || !wet(sim, b)) continue;
    splash(sim, b, who, 1.3);
    const n = nearestDry(sim, b.x, b.z);
    if (!n) continue;
    Object.assign(b, { x: n.x, z: n.z, vx: 0, vz: 0, y: groundHeight(sim.layout.mounds || [], n.x, n.z), air: false, vy: 0, angle: along(sim, n) });
    if (who === "target") replanTarget(sim, b);
  }
  if (sim.city?.traffic)
    sim.city.traffic = sim.city.traffic.filter((t) => {
      if (t.parked || !inWater(sim.layout, t.x, t.z)) return true;
      splash(sim, t, "traffic");
      return false;
    });
}
