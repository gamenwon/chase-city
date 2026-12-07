// Shared driving smarts for the NPC vehicles that are not police: the
// DESTROYER (destroyer.js) and the coin carrier / target (target.js). The
// police keep their own (police.js), unchanged.
//
//   look ahead     is the way just ahead clear for this car's width
//                  (buildings, crane feet, standing wrecks, a deck's
//                  ends, a collapsed span: the navigation's own solids,
//                  so it follows the city as it is destroyed)?
//   avoid          when it is not: the nearest clear heading toward where
//                  the car wants to go (it never keeps accelerating into
//                  the same obstacle)
//   stuck watch    hardly moving although it is trying to, or grinding a
//                  wall over and over: a recovery starts
//   recovery       reverse toward whichever side behind it is clear
//                  (straight back, back-left, back-right), the tail
//                  swinging that way; the spot is remembered so the next
//                  route goes round it. Never a jump or a teleport on
//                  screen (only the caller may bring a car back in, out of
//                  sight, after repeated failures).
//
// Debris that lies on the road (broken props, litter) is not solid and is
// simply driven over; standing wrecks and fallen trees are solids, which a
// car routes round (the DESTROYER alone shoves wrecks and ploughs through
// barricades: simulation.passesBarricade).
import { angleDelta } from "./config.js";
import { clearSegment } from "./navigation.js";

export const NPCNAV = Object.freeze({
  lookTime: 0.4, // s of travel checked ahead
  lookMin: 4, // m
  stuckSpeed: 2.2, // m/s: slower than this while pushing counts
  stuckTime: 0.6, // s of that before a recovery
  grindHits: 4, // wall contacts within grindWindow s
  grindWindow: 1.5,
  reverseTime: 0.75, // s of backing off
  avoidRadius: 7, // m round the stuck spot for the next routes
  avoidPenalty: 60,
  avoidTime: 5, // s
  grace: 1.4, // s after a recovery before slowness counts again (it has to pick up speed)
});

// Vehicle-specific traversal: `body.passes(solid)` names what this car
// can drive through (the DESTROYER: barricades, wrecks); everything else
// in the navigation's solids blocks it.
export function clearFor(sim, body, a, b, radius) {
  const nav = sim.navigation;
  if (!body.passes || (a.level || 0) || (b.level || 0)) return nav.clear(a, b, radius);
  if (!nav.allowed(a) || !nav.allowed(b)) return false;
  return clearSegment(a, b, nav.solids.filter((q) => !body.passes(q)), radius);
}
const along = (body, a, k) => ({ x: body.x - Math.sin(a) * k, z: body.z - Math.cos(a) * k, level: body.level, op: body.op });

export function aheadClear(sim, body, radius, speed) {
  return clearFor(sim, body, body, along(body, body.angle, Math.max(NPCNAV.lookMin, speed * NPCNAV.lookTime)), radius - 0.1);
}

// When the way ahead is blocked: a point on the nearest clear heading
// toward `t` (or null when ahead is clear).
export function avoidPoint(sim, body, t, radius, speed) {
  if (aheadClear(sim, body, radius, speed)) return null;
  const nav = sim.navigation;
  const toT = Math.atan2(-(t.x - body.x), -(t.z - body.z));
  const side = angleDelta(toT, body.angle) >= 0 ? 1 : -1;
  for (const off of [0.4, 0.8, 1.2, 1.6])
    for (const sgn of [side, -side]) {
      const q = along(body, body.angle + sgn * off, 4.5);
      if (clearFor(sim, body, body, q, radius - 0.1)) return q;
    }
  return along(body, body.angle, 1);
}

// Watch for a stall. `pushing`: the car is trying to get somewhere (not
// parked, not deliberately slow). `wall`: it hit something this step.
// Returns true when a recovery should start (and starts it on `body.recovery`).
export function watchStuck(sim, body, { pushing, wall, radius, dt }) {
  const now = sim.elapsed;
  const N = NPCNAV;
  // (Old contacts drop out every frame, not only when a new one comes: a
  // car that has come free and drives off is not grinding any more.)
  body.wallHits = (body.wallHits || []).filter((t) => now - t < N.grindWindow);
  if (wall) body.wallHits.push(now);
  if (body.recovery && now < body.recovery.until) return false;
  if (body.recovery) {
    body.recovery = null;
    body.recoverCheck = { x: body.x, z: body.z, t: now };
    body.graceUntil = now + N.grace;
  }
  if (now < (body.graceUntil ?? -1)) {
    body.slowFor = 0;
    return false;
  }
  const sp = Math.hypot(body.vx || 0, body.vz || 0);
  const grinding = (body.wallHits?.length || 0) >= N.grindHits;
  body.slowFor = pushing && (sp < N.stuckSpeed || grinding) ? (body.slowFor || 0) + dt : 0;
  if (body.slowFor <= N.stuckTime) return false;
  body.slowFor = 0;
  body.wallHits = [];
  body.recoveryTries = (body.recoveryTries || []).filter((t) => now - t < 10).concat(now);
  // Back off toward the open side.
  const nav = sim.navigation;
  let away = body.angle + Math.PI;
  for (const off of [0, 0.5, -0.5, 1.0, -1.0]) {
    const a = body.angle + Math.PI + off;
    if (clearFor(sim, body, body, along(body, a, 4), radius - 0.1)) {
      away = a;
      break;
    }
  }
  const back = along(body, away, 8);
  body.recovery = { until: now + N.reverseTime, tx: back.x, tz: back.z };
  body.avoid = { x: body.x, z: body.z, radius: N.avoidRadius, penalty: N.avoidPenalty, until: now + N.avoidTime };
  return true;
}
export function recovering(sim, body) {
  return !!(body.recovery && sim.elapsed < body.recovery.until);
}
// A route-avoid spot still in force (for navigation.findPath).
export function avoidSpot(sim, body) {
  return body.avoid && sim.elapsed < body.avoid.until ? body.avoid : null;
}
// Recovery bookkeeping: true once (when it has got 6 m clear within 3 s).
export function recoveredNow(sim, body) {
  const c = body.recoverCheck;
  if (!c) return false;
  if (Math.hypot(body.x - c.x, body.z - c.z) > 6) {
    body.recoverCheck = null;
    return true;
  }
  if (sim.elapsed - c.t > 3) body.recoverCheck = null;
  return false;
}
