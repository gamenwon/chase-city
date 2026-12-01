// Dirt-ramp jumps (destruction pass: the large construction site). No
// button: a mound is a height field; a car driving up its slope rises
// with it (its upward speed is its forward speed times the slope), and
// when the ground falls away past the crest it simply keeps going on a
// ballistic arc, lands, and drives on. Faster cars fly further; heavier
// ones a little lower. Steering stays as it is. Everything solid still
// collides in the air (no clipping through buildings); the loose things
// on the ground (fences, pallets, signs) are flown over.
//
// Mound: { x, z, ux, uz (its axis), len (half length), w (half width),
// h (height), smooth? }: a ridge across the axis, slopes both ways (usable
// from either side), soft side edges. The hill road's hills are smooth.
// maxClimb: the steepest rise a car drives up (height per metre moved);
// steeper (a hill street's side, its retaining wall) stops it like a wall.
export const JUMP = Object.freeze({ gravity: 21, maxVy: 8.5, side: 1.4, land: 0.05, maxClimb: 1.0, climbStep: 0.12 });

export function mountHeight(m, x, z) {
  const dx = x - m.x, dz = z - m.z;
  const a = Math.abs(dx * m.ux + dz * m.uz), b = Math.abs(-dx * m.uz + dz * m.ux);
  if (a >= m.len || b >= m.w + JUMP.side) return 0;
  // (smooth: a rolling road, a cosine hill with flat ends and a round
  // crest; otherwise a ramp with a sharp crest.)
  // (crest: a hill street, easing in from the flat and firm over the top,
  // so a fast car takes off there; smooth: a cosine hill; otherwise a
  // ramp with a sharp crest.)
  // (PORT CITY: deck, a flat top over its whole length; ramp, a one-way
  // gangway rising toward +axis, eased at both ends.)
  let along;
  if (m.deck) along = m.h;
  else if (m.ramp) {
    const t = Math.max(0, Math.min(1, ((dx * m.ux + dz * m.uz) / m.len + 1) / 2));
    along = m.h * t * t * (3 - 2 * t);
  } else along = m.crest ? m.h * Math.pow(1 - a / m.len, m.pow ?? 1.7) : m.smooth ? m.h * (0.5 + 0.5 * Math.cos((Math.PI * a) / m.len)) : m.h * (1 - a / m.len);
  return b <= m.w ? along : along * (1 - (b - m.w) / JUMP.side);
}
// On the steep side band of the highest mound there (past its top width).
function onSide(mounds, x, z) {
  const m = moundAt(mounds, x, z);
  if (!m) return false;
  const dx = x - m.x, dz = z - m.z;
  return Math.abs(-dx * m.uz + dz * m.ux) > m.w;
}
// The mound under a point (the highest), for its take-off speed.
export function moundAt(mounds, x, z) {
  let best = null, h = 0;
  for (const m of mounds) {
    if (Math.abs(x - m.x) > m.len + m.w + 2 || Math.abs(z - m.z) > m.len + m.w + 2) continue;
    const y = mountHeight(m, x, z);
    if (y > h) (h = y), (best = m);
  }
  return best;
}
export function groundHeight(mounds, x, z) {
  let h = 0;
  for (const m of mounds) {
    if (Math.abs(x - m.x) > m.len + m.w + 2 || Math.abs(z - m.z) > m.len + m.w + 2) continue;
    h = Math.max(h, mountHeight(m, x, z));
  }
  return h;
}

// One body, after it has moved this step. mass: its weight (1 = a car).
export function updateJump(sim, body, dt, mass = 1) {
  const mounds = sim.layout?.mounds;
  if (!mounds?.length || body.level === 1 || body.falling) return;
  const h = groundHeight(mounds, body.x, body.z);
  if (!body.air && h <= 0 && !body.onMound) return; // nowhere near a ramp
  if (!body.air) {
    const y0 = body.y || 0;
    // Too steep to drive up (a hill street's side, past its pavement):
    // back to where it was, bounced off, the ground height kept. Driving
    // along the street over the hill is far gentler. (A car put down on
    // the street's surface itself, by a recovery, just settles on it.)
    const rise = h - y0, moved = Math.hypot(body.vx || 0, body.vz || 0) * dt;
    if (rise > JUMP.climbStep && rise > JUMP.maxClimb * Math.max(moved, 0.05) && !body.recover && onSide(mounds, body.x, body.z)) {
      body.x -= (body.vx || 0) * dt;
      body.z -= (body.vz || 0) * dt;
      body.vx = -(body.vx || 0) * 0.25;
      body.vz = -(body.vz || 0) * 0.25;
      if (body.speed != null) body.speed *= 0.3;
      body.hillBlocked = sim.elapsed;
      if (body === sim.player && !(body.hillThudAt > sim.elapsed - 0.4)) {
        body.hillThudAt = sim.elapsed;
        sim.city?.events.push({ id: ++sim.city.eventId, type: "impact", x: body.x, z: body.z, strength: 8, sound: "thud" });
      }
      return;
    }
    // Off the edge of a ship's deck or gangway (cliff mounds): the ground
    // falls away under it, it drops (PORT CITY; other mounds as before).
    if (body.lastMound?.cliff && h < y0 - 0.45) {
      body.air = true;
      body.vy = Math.min(0, body.jumpVy || 0);
      body.y = y0;
      body.jumpFrom = { x: body.x, z: body.z, t: sim.elapsed };
      body.onMound = false;
      return;
    }
    // Where its own upward speed would carry it this step: if the ground
    // drops away below that (past a crest), it is airborne.
    const vy0 = Math.min(JUMP.maxVy, (body.jumpVy || 0) / (0.85 + 0.15 * mass));
    const carried = y0 + vy0 * dt - 0.5 * JUMP.gravity * dt * dt;
    // (Hill streets need more speed over the crest than a dirt ramp.)
    const takeoff = body.lastMound?.takeoff ?? 1.5;
    if (vy0 > takeoff && h < carried - 0.005) {
      body.air = true;
      body.vy = vy0 - JUMP.gravity * dt;
      body.y = carried;
      body.jumpFrom = { x: body.x, z: body.z, t: sim.elapsed };
      sim.stats.jumps = (sim.stats.jumps || 0) + 1;
      if (body === sim.player) sim.stats.playerJumps = (sim.stats.playerJumps || 0) + 1;
      sim.city?.events.push({ id: ++sim.city.eventId, type: "jump", action: "takeoff", x: body.x, z: body.z, strength: 10, sound: "whoosh" });
      return;
    } else {
      body.jumpVy = (h - y0) / dt; // rising (or settling) with the ground
      if (h > 0) body.lastMound = moundAt(mounds, body.x, body.z) || body.lastMound;
      body.y = h;
      body.onMound = h > 0;
      body.vy = 0;
      return;
    }
  }
  // In the air.
  body.vy -= JUMP.gravity * dt;
  body.y = (body.y || 0) + body.vy * dt;
  if (body.y <= h) {
    const hit = -body.vy;
    body.y = h;
    body.air = false;
    body.vy = 0;
    body.jumpVy = 0;
    body.onMound = h > 0;
    const dist = body.jumpFrom ? Math.hypot(body.x - body.jumpFrom.x, body.z - body.jumpFrom.z) : 0;
    if (body === sim.player) sim.stats.longestJump = Math.max(sim.stats.longestJump || 0, dist);
    // A firm landing: dust, a thud, a little speed lost (never stopped).
    if (body === sim.player && hit > 9) body.speed = (body.speed || 0) * 0.92;
    sim.city?.events.push({ id: ++sim.city.eventId, type: "jump", action: "land", x: body.x, z: body.z, strength: Math.min(15, 6 + hit), sound: "thud", dist });
  }
}
// A car's nose-up angle for drawing (positive: nose up).
export function jumpPitch(body) {
  const sp = Math.hypot(body.vx || 0, body.vz || 0) || 1;
  if (body.air) return Math.max(-0.45, Math.min(0.45, Math.atan2(body.vy || 0, sp)));
  if (body.onMound) return Math.max(-0.45, Math.min(0.45, Math.atan2(body.jumpVy || 0, sp)));
  return 0;
}
