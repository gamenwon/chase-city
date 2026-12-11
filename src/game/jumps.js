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
// sideWall: a hill street's side band is a wall (too steep to drive up from
// beside it) only on a hill at least this high; an ordinary low hill is
// driven onto from an alley, car park or plaza beside it like a kerb ramp.
export const JUMP = Object.freeze({ gravity: 21, maxVy: 8.5, side: 1.4, land: 0.05, maxClimb: 1.0, climbStep: 0.12, climb: 0.36, sideWall: 2.4 });

// (DESERT MINE: the whole ground as one height map, 1 m cells, bilinear.)
export function fieldHeight(m, x, z) {
  const g = m.grid, n = m.n, fx = x + m.half - 0.5, fz = z + m.half - 0.5;
  const c = Math.max(0, Math.min(n - 2, Math.floor(fx))), r = Math.max(0, Math.min(n - 2, Math.floor(fz)));
  const u = Math.max(0, Math.min(1, fx - c)), v = Math.max(0, Math.min(1, fz - r));
  const i = r * n + c;
  return (g[i] * (1 - u) + g[i + 1] * u) * (1 - v) + (g[i + n] * (1 - u) + g[i + n + 1] * u) * v;
}
const fields = new WeakMap();
export function fieldOf(mounds) {
  let f = fields.get(mounds);
  if (f === undefined) fields.set(mounds, (f = mounds.find((m) => m.field) || null));
  return f;
}
export function mountHeight(m, x, z) {
  if (m.field) return fieldHeight(m, x, z);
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
    // (DESERT MINE: a ramp between two terrace heights, from -> h.)
    const f = m.from || 0;
    along = f + (m.h - f) * (m.linear ? t : t * t * (3 - 2 * t));
  } else along = m.crest ? m.h * Math.pow(1 - a / m.len, m.pow ?? 1.7) : m.smooth ? m.h * (0.5 + 0.5 * Math.cos((Math.PI * a) / m.len)) : m.h * (1 - a / m.len);
  return b <= m.w ? along : along * (1 - (b - m.w) / JUMP.side);
}
// On the steep side band of the highest mound there (past its top width).
// Returns that mound, or null.
function onSide(mounds, x, z) {
  const m = moundAt(mounds, x, z);
  if (!m) return null;
  const dx = x - m.x, dz = z - m.z;
  return Math.abs(-dx * m.uz + dz * m.ux) > m.w ? m : null;
}
// The mound under a point (the highest), for its take-off speed.
// (DESERT MINE: `over` mounds (roads, junctions, steep ramps) are the
// ground wherever they are, whatever terrace lies under them.)
const overs = new WeakMap();
function hasOvers(mounds) {
  let v = overs.get(mounds);
  if (v === undefined) overs.set(mounds, (v = mounds.some((m) => m.over)));
  return v;
}
function overAt(mounds, x, z) {
  let best = null, h = -1;
  for (const m of mounds) {
    if (!m.over || Math.abs(x - m.x) > m.len + m.w + 2 || Math.abs(z - m.z) > m.len + m.w + 2) continue;
    const dx = x - m.x, dz = z - m.z;
    if (Math.abs(dx * m.ux + dz * m.uz) >= m.len || Math.abs(-dx * m.uz + dz * m.ux) > m.w) continue;
    const y = mountHeight(m, x, z);
    if (y > h) (h = y), (best = m);
  }
  return best ? { m: best, h } : null;
}
export function moundAt(mounds, x, z) {
  if (hasOvers(mounds)) {
    const o = overAt(mounds, x, z);
    if (o) return o.h > 0 ? o.m : null;
  }
  let best = null, h = 0;
  for (const m of mounds) {
    if (m.over) continue;
    if (Math.abs(x - m.x) > m.len + m.w + 2 || Math.abs(z - m.z) > m.len + m.w + 2) continue;
    const y = mountHeight(m, x, z);
    if (y > h) (h = y), (best = m);
  }
  return best;
}
export function groundHeight(mounds, x, z) {
  if (hasOvers(mounds)) {
    const o = overAt(mounds, x, z);
    if (o) return Math.max(0, o.h);
  }
  let h = 0;
  for (const m of mounds) {
    if (m.over) continue;
    if (Math.abs(x - m.x) > m.len + m.w + 2 || Math.abs(z - m.z) > m.len + m.w + 2) continue;
    h = Math.max(h, mountHeight(m, x, z));
  }
  return h;
}

// A car flying over another one: clear of it when its underside is above
// the other car's roof. (Over a hill street's crest the player is in the
// air for a moment, up to 2 m above the road beyond; the car contacts
// compared only the road level, so a car just past the crest - hidden
// from the chase camera by the crest itself - stopped the player in mid
// air. Cars on the ground are compared as before.)
export const CAR_ROOF = 1.35;
// (roof: how tall b stands, for a flying over it - the TARGET's semi truck
// and the DESTROYER ram truck are TRUCK_ROOF tall; b flying over a clears
// a car's roof.)
export const TRUCK_ROOF = 3.0;
export function clearAbove(sim, a, b, roof = CAR_ROOF) {
  if (!a.air && !b.air) return false;
  const mounds = sim.layout?.mounds || [];
  const ya = a.air ? a.y || 0 : a.y ?? groundHeight(mounds, a.x, a.z);
  const yb = b.air ? b.y || 0 : b.y ?? groundHeight(mounds, b.x, b.z);
  return ya - yb > roof || yb - ya > CAR_ROOF;
}
// A wreck lying on the street (a burnt-out police car, the target's or
// the boss truck's wreck): a car flying clear above its roof, off a hill
// crest, passes over it. Its box was solid at any height, so a wreck just
// past the summit stopped the car up in the air - up to 7 m above it on a
// tall hill. On the ground, or a low hop onto it, it blocks as before.
export function overWreck(body, b) {
  return !!body.air && b.kind === "wreck" && (body.y || 0) - (b.y || 0) > CAR_ROOF;
}

// One body, after it has moved this step. mass: its weight (1 = a car).
export function updateJump(sim, body, dt, mass = 1) {
  const mounds = sim.layout?.mounds;
  if (!mounds?.length || body.level === 1 || body.falling) return;
  const h = groundHeight(mounds, body.x, body.z);
  // (DESERT MINE: the height map's slopes. Steeper ahead than the car can
  // climb (a cliff, a rocky shortcut too steep for it): it is stopped and
  // pushed back, as by a wall; the monster truck's big tyres climb more.)
  const fm = !body.air && !body.recover && fieldOf(mounds);
  if (fm) {
    const v = Math.hypot(body.vx || 0, body.vz || 0);
    if (v > 0.3) {
      const ux = body.vx / v, uz = body.vz / v, ahead = fieldHeight(fm, body.x + ux * 0.7, body.z + uz * 0.7);
      const g = (ahead - h) / 0.7, y0 = body.y || 0;
      if (g > climbOf(sim, body) + 0.02 && ahead - y0 > 0.15) {
        body.x -= (body.vx || 0) * dt * 1.2;
        body.z -= (body.vz || 0) * dt * 1.2;
        body.vx = -(body.vx || 0) * 0.3;
        body.vz = -(body.vz || 0) * 0.3;
        if (body.speed != null) body.speed *= 0.3;
        body.hillBlocked = sim.elapsed;
        if (g < 1.2) {
          if (body === sim.player) sim.stats.steepFails = (sim.stats.steepFails || 0) + 1;
        } else if (body === sim.player) sim.stats.cliffStops = (sim.stats.cliffStops || 0) + 1;
        if (body === sim.player && !(body.hillThudAt > sim.elapsed - 0.4)) {
          body.hillThudAt = sim.elapsed;
          sim.city?.events.push({ id: ++sim.city.eventId, type: "impact", x: body.x, z: body.z, strength: 6, sound: "thud" });
        }
        return;
      }
      if (g > 0.34 && body === sim.player) sim.stats.steepClimbs = (sim.stats.steepClimbs || 0) + dt;
    }
  }
  if (!body.air && h <= 0 && !body.onMound) return; // nowhere near a ramp
  if (!body.air) {
    const y0 = body.y || 0;
    // Too steep to drive up (a hill street's side, past its pavement):
    // back to where it was, bounced off, the ground height kept. Driving
    // along the street over the hill is far gentler. (A car put down on
    // the street's surface itself, by a recovery, just settles on it.)
    const rise = h - y0, moved = Math.hypot(body.vx || 0, body.vz || 0) * dt;
    // Which hill street's own surface the car is on (or last was, while it
    // is still on that street's side band). A car that slid or was knocked
    // off the street's edge onto the side band drives back up onto the
    // street: the band is only a wall to cars coming at it from beside.
    // (Without this, a car that drifted off the edge on a tall hill was
    // bounced back by an invisible wall every step, trapped beside the
    // kerb.)
    const top = h > 0 ? moundAt(mounds, body.x, body.z) : null;
    const side = top && Math.abs(-(body.x - top.x) * top.uz + (body.z - top.z) * top.ux) > top.w ? top : null;
    const wall = side && (!side.hill || side.h >= JUMP.sideWall);
    if (!top) body.hillStreet = null;
    else if (!side) body.hillStreet = top;
    if (rise > JUMP.climbStep && wall && side !== body.hillStreet && rise > JUMP.maxClimb * Math.max(moved, 0.05) && !body.recover) {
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
    // (DESERT MINE: a steep rocky ramp. A car whose `climb` is less than
    // its slope cannot drive up it: it slides back. The monster truck's
    // big tyres take it; going down, anyone can.)
    if (rise > 0.01 && hasOvers(mounds) && !body.recover) {
      const m = moundAt(mounds, body.x, body.z);
      if (m?.steep && climbOf(sim, body) < m.slope) {
        body.x -= (body.vx || 0) * dt * 1.5;
        body.z -= (body.vz || 0) * dt * 1.5;
        body.vx = -(body.vx || 0) * 0.3;
        body.vz = -(body.vz || 0) * 0.3;
        if (body.speed != null) body.speed *= 0.25;
        body.y = groundHeight(mounds, body.x, body.z);
        body.hillBlocked = sim.elapsed;
        if (body === sim.player) sim.stats.steepFails = (sim.stats.steepFails || 0) + 1;
        if (body === sim.player && !(body.hillThudAt > sim.elapsed - 0.4)) {
          body.hillThudAt = sim.elapsed;
          sim.city?.events.push({ id: ++sim.city.eventId, type: "impact", x: body.x, z: body.z, strength: 6, sound: "thud" });
        }
        return;
      }
      if (m?.steep && body === sim.player) sim.stats.steepClimbs = (sim.stats.steepClimbs || 0) + dt;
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
// How steep a slope a body drives up (DESERT MINE's rocky ramps): the
// player's car by its stats (the monster truck's big tyres), the boss
// truck a little more than a police car.
export function climbOf(sim, body) {
  if (body === sim.player) return sim.vehicle?.stats?.climb ?? JUMP.climb;
  return body.isDestroyer ? 0.45 : JUMP.climb;
}
// A car's nose-up angle for drawing (positive: nose up).
export function jumpPitch(body) {
  const sp = Math.hypot(body.vx || 0, body.vz || 0) || 1;
  if (body.air) return Math.max(-0.45, Math.min(0.45, Math.atan2(body.vy || 0, sp)));
  if (body.onMound) return Math.max(-0.45, Math.min(0.45, Math.atan2(body.jumpVy || 0, sp)));
  return 0;
}
