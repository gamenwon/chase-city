// MONSTER wreck climbing (V2.0 vehicle pass). The monster truck's big
// wheels roll up onto a wreck lying in the road (a burnt-out police car, a
// wrecked civilian car) or a low chunk of fallen rubble, over it and back
// down: the front wheels climb first and the body pitches up, the rear
// wheels follow, it settles back onto the road. It is slowed while a wheel
// is up there and steers as ever. Nothing is moved, removed or switched
// off: the wreck stays where it lies and stays a solid obstacle for every
// other car and for the police (only this truck's own collision passes it,
// and only while the obstacle is low enough for its wheels and frame).
//
// Never: an intact building, a wall or a big structure, a bridge pillar,
// the map edge, a live police car (those keep their collisions); a wreck
// on another driving surface (the deck above, the street below, a ship's
// deck from the quay: `surface` must match).
//
// Its height is a profile, not a jump: each wheel's contact point reads
// the height of what is under it (the obstacle's top, eased up over its
// outer `edge`); the body sits on the four, pitched and rolled to them,
// and rises and settles at a limited rate (no vertical speed of its own:
// it cannot be launched or flipped by it).
import { wreckOnLevel } from "./wrecks.js";

export const CLIMB = Object.freeze({
  // Heights (m) of what lies in the road, above the surface it lies on.
  wreckTop: 1.15, // a wrecked police or civilian car (crushed, on its roof)
  rubbleTop: 0.9, // a fallen chunk of an elevated road's deck
  edge: 0.8, // how far in from an obstacle's side its full height is reached
  // Same surface: a wreck whose surface is this far above / below the
  // truck's is on another one (a ship's deck seen from the quay).
  surface: 0.6,
  rise: 6, // m/s the body may rise (settles faster, never drops through)
  fall: 6,
  tilt: 9, // pitch / roll response (1/s)
  speedCap: 0.6, // share of top speed while a wheel is up on something
  bite: 0.8, // speed kept the moment the front wheels meet it (at most the cap)
});

// The highest obstacle this car's wheels and frame take (m): a wheel rolls
// up a step a bit higher than its radius; the frame must clear it.
export function climbLimit(stats) {
  if (!stats?.climbsWrecks) return 0;
  return Math.min(stats.wheelRadius * 1.5, stats.clearance + stats.wheelRadius * 0.5);
}

// The top of a solid this kind of truck may climb (Infinity: never).
function topOf(b) {
  if (b.kind === "wreck") return b.top ?? CLIMB.wreckTop;
  if (b.kind === "rubble") return b.top ?? CLIMB.rubbleTop;
  return Infinity;
}

// May the player's car drive up onto this solid (simulation.js collision)?
export function canClimb(sim, body, b) {
  if (body !== sim.player) return false;
  const s = sim.vehicle?.stats;
  if (!s?.climbsWrecks || b.solid === false) return false;
  const top = topOf(b);
  if (!(top <= climbLimit(s))) return false;
  if (b.kind === "wreck" && !wreckOnLevel(b, body)) return false;
  return Math.abs((b.y || 0) - (body.y || 0)) < CLIMB.surface;
}
// A wrecked civilian car (city.js traffic): climbed, not shoved.
export function canClimbCar(sim, body, t) {
  const s = sim.vehicle?.stats;
  if (body !== sim.player || !s?.climbsWrecks || t.state !== "wreck") return false;
  if ((t.level || 0) !== (body.level || 0)) return false;
  if (!((t.top ?? CLIMB.wreckTop) <= climbLimit(s))) return false;
  return Math.abs((t.y || 0) - (body.y || 0)) < CLIMB.surface;
}

// Obstacle boxes under the truck this step (reused: no allocation per
// frame). Each: centre, axes, half sizes, top.
const BOXES = Array.from({ length: 24 }, () => ({ x: 0, z: 0, c: 1, s: 0, hw: 0, hd: 0, top: 0 }));
let count = 0;
function addBox(x, z, angle, hw, hd, top) {
  if (count >= BOXES.length) return;
  const q = BOXES[count++];
  q.x = x;
  q.z = z;
  q.c = Math.cos(angle);
  q.s = Math.sin(angle);
  q.hw = hw;
  q.hd = hd;
  q.top = top;
}
// The height under a point: the highest obstacle there, eased up at its
// sides. (pad: widens each box, for a tyre's own width.)
function heightAt(x, z, pad = 0) {
  let h = 0;
  for (let i = 0; i < count; i++) {
    const q = BOXES[i], dx = x - q.x, dz = z - q.z;
    // (Local axes: a car's length lies along its heading, -sin / -cos.)
    const lx = dx * q.c - dz * q.s, lz = dx * q.s + dz * q.c;
    const inside = Math.min(q.hw + pad - Math.abs(lx), q.hd + pad - Math.abs(lz));
    if (inside <= 0) continue;
    const t = Math.min(1, inside / CLIMB.edge);
    h = Math.max(h, q.top * t * t * (3 - 2 * t));
  }
  return h;
}
// A wheel's height: what its tyre touches, a little ahead of and behind
// its axle (a big wheel meets a step before its axle is over it).
// (The truck's heading this step, in a typed array: a module-level number
// variable would box a fresh heap number on every write.)
const FWD = new Float64Array(2);
function wheelAt(x, z, r, pad) {
  const a = r * 0.55, fx = FWD[0], fz = FWD[1];
  return Math.max(heightAt(x, z, pad), heightAt(x + fx * a, z + fz * a, pad), heightAt(x - fx * a, z - fz * a, pad));
}

// Gather the climbable obstacles near the truck: a spatial query of the
// solids grid (police wrecks and rubble on the ground), the elevated
// road's few deck wrecks, the wrecked civilian cars close by. Never all
// the wrecks of the map.
let stamp = 0;
function gather(sim, p, reach) {
  count = 0;
  stamp++;
  if ((p.level || 0) === 1) {
    const deck = sim.navigation?.deckWrecks;
    for (let i = 0; deck && i < deck.length; i++) {
      const w = deck[i];
      if (Math.abs(w.x - p.x) < reach && Math.abs(w.z - p.z) < reach && canClimb(sim, p, w))
        addBox(w.x, w.z, w.angle || 0, 1.05, 1.8, topOf(w));
    }
  } else {
    if (sim.solidGridFor !== sim.solids || sim.solidGridLength !== sim.solids.length) sim.nearSolids(p.x, p.z, 1); // (builds the grid)
    const grid = sim.solidGrid;
    for (let gx = Math.floor((p.x - reach) / 10); gx <= Math.floor((p.x + reach) / 10); gx++)
      for (let gz = Math.floor((p.z - reach) / 10); gz <= Math.floor((p.z + reach) / 10); gz++) {
        const cell = grid?.get(gx * 1000 + gz);
        if (!cell) continue;
        for (let j = 0; j < cell.length; j++) {
          const b = sim.solids[cell[j]];
          if (!b || b.climbStamp === stamp) continue;
          b.climbStamp = stamp;
          if ((b.kind !== "wreck" && b.kind !== "rubble") || Math.abs(b.x - p.x) > reach || Math.abs(b.z - p.z) > reach) continue;
          if (!canClimb(sim, p, b)) continue;
          if (b.kind === "wreck") addBox(b.x, b.z, b.angle || 0, 1.05, 1.8, topOf(b));
          else addBox(b.x, b.z, 0, b.w / 2, b.d / 2, topOf(b));
        }
      }
  }
  const traffic = sim.city?.traffic;
  for (let i = 0; traffic && i < traffic.length; i++) {
    const t = traffic[i];
    if (t.state === "wreck" && Math.abs(t.x - p.x) < reach && Math.abs(t.z - p.z) < reach && canClimbCar(sim, p, t))
      addBox(t.x, t.z, t.angle || 0, 0.95, 2.0, t.top ?? CLIMB.wreckTop);
  }
}

// One step for the player's car, after it has moved (drivePlayer).
export function updateClimb(sim, p, dt) {
  const s = sim.vehicle?.stats;
  if (!s?.climbsWrecks) {
    if (p.climbY) p.climbY = p.climbPitch = p.climbRoll = 0;
    return;
  }
  gather(sim, p, 6);
  const fx = (FWD[0] = -Math.sin(p.angle)), fz = (FWD[1] = -Math.cos(p.angle));
  const rx = -fz, rz = fx; // right
  const hb = (s.wheelBase || 2.2) / 2, ht = (s.track || 2.4) / 2, wr = s.wheelRadius || 0.9, pad = 0.36;
  let fl = 0, fr = 0, rl = 0, rr = 0, belly = 0;
  if (count) {
    fl = wheelAt(p.x + fx * hb - rx * ht, p.z + fz * hb - rz * ht, wr, pad);
    fr = wheelAt(p.x + fx * hb + rx * ht, p.z + fz * hb + rz * ht, wr, pad);
    rl = wheelAt(p.x - fx * hb - rx * ht, p.z - fz * hb - rz * ht, wr, pad);
    rr = wheelAt(p.x - fx * hb + rx * ht, p.z - fz * hb + rz * ht, wr, pad);
    // (Straddling it between the wheels: the frame rides up on it.)
    belly = Math.max(heightAt(p.x, p.z), heightAt(p.x + fx * hb, p.z + fz * hb), heightAt(p.x - fx * hb, p.z - fz * hb));
  }
  let target = Math.max((fl + fr + rl + rr) / 4, belly - (s.clearance || 0.9) * 0.5);
  // In the air (a ramp, the hop over a police car it crushes): the jump
  // already carries it up; the wreck under it adds only what the jump
  // does not, never a second lift on top (no double bounce). On the
  // ground, the height it drives on is noted as the jump's base.
  if (p.air) target = Math.max(0, target - Math.max(0, (p.y || 0) - (p.climbBase || 0)));
  else p.climbBase = p.y || 0;
  const y = p.climbY || 0;
  p.climbY = Math.max(0, y + Math.max(-CLIMB.fall * dt, Math.min(CLIMB.rise * dt, target - y)));
  const k = 1 - Math.exp(-CLIMB.tilt * dt);
  const pitch = Math.atan2((fl + fr) / 2 - (rl + rr) / 2, hb * 2);
  const roll = Math.atan2((fl + rl) / 2 - (fr + rr) / 2, ht * 2);
  p.climbPitch = (p.climbPitch || 0) + (pitch - (p.climbPitch || 0)) * k;
  p.climbRoll = (p.climbRoll || 0) + (roll - (p.climbRoll || 0)) * k;
  const up = Math.max(fl, fr, rl, rr, belly) > 0.05;
  // (GIANT: its own, gentler caps: abilities.js.)
  const cap = (s.topSpeed || 20) * (s.climbCap ?? CLIMB.speedCap), bite = s.climbBite ?? CLIMB.bite;
  if (up && !p.climbing && !p.air) {
    // The front wheels meet it: a bite of speed (down to the climbing
    // pace), a crunch, counted once.
    const v = Math.hypot(p.vx || 0, p.vz || 0), to = Math.min(v * bite, cap);
    if (v > to) {
      p.vx *= to / v;
      p.vz *= to / v;
    }
    p.speed = Math.min((p.speed || 0) * bite, cap);
    sim.stats.wreckClimbs = (sim.stats.wreckClimbs || 0) + 1;
    sim.city?.events.push({ id: ++sim.city.eventId, type: "impact", x: p.x + fx * hb, z: p.z + fz * hb, strength: 5, sound: "thud" });
  }
  p.climbing = up;
  if (up) {
    sim.stats.climbTime = (sim.stats.climbTime || 0) + dt;
    if (p.speed > cap) p.speed += (cap - p.speed) * (1 - Math.exp(-6 * dt));
  }
}
