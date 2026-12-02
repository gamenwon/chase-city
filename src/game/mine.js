// DESERT MINE runtime (world/mine.js builds the map):
//
//   adits    old mine entrances in the cliff feet, joined underground in
//            pairs. Only the MINI fits: it drives into one, the steering is
//            taken over and the car is carried along the underground line
//            to the other (2-4 s by length, the mission clock running),
//            hidden under the terrain the whole way while the usual camera
//            follows it from above, then it comes out of the other adit,
//            facing away from the cliff, and the steering is back. No
//            teleport, no cut. Each adit pair rests a while after a ride
//            (no shuttling back and forth to shake the police for ever),
//            and the police are told where it came out.
//   rough    the mining yards and outcrop tops are loose rock and sand: an
//            ordinary car loses speed on them; the MONSTER truck's big tyres
//            do not (vehicle stats `offroad`). Steep rocky ramps: jumps.js
//            (`climb`).
// Every other map: nothing here runs (sim.mine is null).
import { groundHeight, moundAt } from "./jumps.js";

export const ADIT = Object.freeze({
  speed: 24, // m/s underground
  min: 2, // s
  max: 4, // s
  rest: 20, // s before the same pair takes the car again
  reach: 1.9, // how close to the cliff face the car must be
  half: 1.35, // half width of the opening
  deep: 2.6, // how far under the ground the line runs
  mouth: 3.2, // m into the rock at each end (the car disappears / appears)
  out: 11, // m/s as it comes out
});
const EXIT = 1.4; // m out of the cliff face where the steering comes back
export const ROUGH = Object.freeze({ drag: 0.9, floor: 0.55 });

export function resetMine(sim) {
  const L = sim.layout;
  sim.mine = L?.mine
    ? { tunnels: (L.tunnels || []).map((t) => ({ ...t, restUntil: -1 })), ride: null, rides: 0, lastRide: null }
    : null;
}

// The underground line from adit p to adit q: a little way into the rock
// at each end, the deepest point well under everything on the way.
function plan(sim, t, from, to, car) {
  // (From where the car is, to where it comes out: continuous both ends.)
  const P = [
    { x: car.x, z: car.z },
    { x: from.x, z: from.z },
    { x: from.x - from.nx * ADIT.mouth, z: from.z - from.nz * ADIT.mouth },
    { x: to.x - to.nx * ADIT.mouth, z: to.z - to.nz * ADIT.mouth },
    { x: to.x, z: to.z },
    { x: to.x + to.nx * EXIT, z: to.z + to.nz * EXIT },
  ];
  const cum = [0];
  for (let k = 1; k < P.length; k++) cum.push(cum[k - 1] + Math.hypot(P[k].x - P[k - 1].x, P[k].z - P[k - 1].z));
  const L = cum.at(-1);
  // Under everything along the way.
  let low = Infinity;
  for (let s = 0; s <= L; s += 2) {
    const p = at(P, cum, s);
    low = Math.min(low, groundHeight(sim.layout.mounds || [], p.x, p.z));
  }
  return { P, cum, L, deepY: Math.min(from.y, to.y, low) - ADIT.deep, seconds: Math.max(ADIT.min, Math.min(ADIT.max, L / ADIT.speed)) };
}
function at(P, cum, s) {
  let k = 1;
  while (k < P.length - 1 && cum[k] < s) k++;
  const d = cum[k] - cum[k - 1] || 1, u = Math.max(0, Math.min(1, (s - cum[k - 1]) / d));
  return { x: P[k - 1].x + (P[k].x - P[k - 1].x) * u, z: P[k - 1].z + (P[k].z - P[k - 1].z) * u, dx: (P[k].x - P[k - 1].x) / d, dz: (P[k].z - P[k - 1].z) / d };
}

// The player's car this step. Returns true while an adit carries it (the
// normal driving is skipped).
export function mineDrive(sim, dt) {
  const m = sim.mine, p = sim.player;
  if (!m) return false;
  if (m.ride) {
    ride(sim, m, p, dt);
    return true;
  }
  // Into an adit: the MINI only (others hit the rock face).
  if (!sim.vehicle?.stats?.slipsBarricade || p.air || p.level) return false;
  for (const t of m.tunnels) {
    if (sim.elapsed < t.restUntil) continue;
    for (const [from, to] of [[t.a, t.b], [t.b, t.a]]) {
      const dx = p.x - from.x, dz = p.z - from.z;
      const front = dx * from.nx + dz * from.nz, side = -dx * from.nz + dz * from.nx;
      if (front > ADIT.reach || front < -0.6 || Math.abs(side) > ADIT.half) continue;
      if (Math.abs((p.y || 0) - from.y) > 1.2) continue;
      // Heading into the rock.
      const into = -((p.vx || 0) * from.nx + (p.vz || 0) * from.nz);
      const facing = -(-Math.sin(p.angle) * from.nx - Math.cos(p.angle) * from.nz);
      if (into < 1.5 && facing < 0.5) continue;
      start(sim, m, t, from, to);
      return true;
    }
  }
  return false;
}
function start(sim, m, t, from, to) {
  const p = sim.player;
  const path = plan(sim, t, from, to, p);
  m.ride = { t: 0, tunnel: t, from, to, ...path, y0: p.y || 0 };
  m.rides++;
  p.tunnel = true;
  p.level = -1; // (under the ground: no contact with anything up there)
  p.air = false;
  p.recover = null;
  p.postEscape = null;
  p.wallStuck = null;
  p.wedge = null;
  sim.stats.tunnelRides = (sim.stats.tunnelRides || 0) + 1;
  sim.events.push({ id: ++sim.eventId, type: "adit", action: "in", x: from.x, z: from.z, time: sim.elapsed, seconds: path.seconds });
  // (A puff of dust at the mouth and a low thud: render/audio take it as a landing.)
  sim.city?.events.push({ id: ++sim.city.eventId, type: "jump", action: "land", x: from.x, z: from.z, strength: 7, sound: "thud", adit: true });
}
function ride(sim, m, p, dt) {
  const r = m.ride;
  r.t = Math.min(1, r.t + dt / r.seconds);
  // Eased a little at both ends (in from its own speed, out at ADIT.out).
  const u = r.t < 0.5 ? r.t : r.t;
  const s = u * r.L, q = at(r.P, r.cum, s);
  p.x = q.x;
  p.z = q.z;
  // Down into the rock over the first mouth, along deep, up the last.
  const s0 = r.cum[1], s1 = r.cum[r.cum.length - 2];
  const m0 = Math.max(0, Math.min(1, (s - s0) / ADIT.mouth)), m1 = Math.max(0, Math.min(1, (s1 - s) / ADIT.mouth));
  const depth = Math.min(m0, m1);
  const endY = s < r.L / 2 ? r.from.y : r.to.y;
  p.y = endY + (r.deepY - endY) * depth * depth * (3 - 2 * depth);
  p.angle = Math.atan2(-q.dx, -q.dz);
  const v = r.L / r.seconds;
  p.vx = q.dx * v;
  p.vz = q.dz * v;
  p.speed = v;
  p.steering = 0;
  p.turn = 0;
  if (r.t >= 1) finish(sim, m, p);
}
function finish(sim, m, p) {
  const r = m.ride, o = r.to;
  m.ride = null;
  p.tunnel = false;
  p.level = 0;
  // Out of the cliff face, facing away from it, onto the street.
  p.x = o.x + o.nx * EXIT;
  p.z = o.z + o.nz * EXIT;
  p.angle = Math.atan2(-o.nx, -o.nz);
  p.vx = o.nx * ADIT.out;
  p.vz = o.nz * ADIT.out;
  p.speed = ADIT.out;
  p.y = groundHeight(sim.layout.mounds || [], p.x, p.z);
  p.onMound = p.y > 0;
  p.lastMound = moundAt(sim.layout.mounds || [], p.x, p.z) || p.lastMound;
  p.jumpVy = 0;
  p.lastLegal = { x: p.x, z: p.z };
  sim.previousPlayer = { x: p.x, z: p.z };
  r.tunnel.restUntil = sim.elapsed + ADIT.rest;
  // Nothing parked across the mouth: police or traffic right in front are
  // shoved aside (no crash the player could not avoid).
  const ahead = { x: o.x + o.nx * 5, z: o.z + o.nz * 5 };
  for (const c of [...sim.police.filter((q) => q.state === "active"), ...(sim.city?.traffic || [])]) {
    const dx = c.x - ahead.x, dz = c.z - ahead.z;
    if (Math.hypot(dx, dz) > 5.5) continue;
    const side = -dx * o.nz + dz * o.nx >= 0 ? 1 : -1;
    c.x += -o.nz * side * 4.5;
    c.z += o.nx * side * 4.5;
  }
  m.lastRide = { at: sim.elapsed, id: r.tunnel.id, x: p.x, z: p.z };
  sim.events.push({ id: ++sim.eventId, type: "adit", action: "out", x: o.x, z: o.z, time: sim.elapsed });
  sim.city?.events.push({ id: ++sim.city.eventId, type: "jump", action: "land", x: o.x + o.nx, z: o.z + o.nz, strength: 7, sound: "thud", adit: true });
}

// Loose rock and sand (mining yards, outcrop tops): an ordinary car slows,
// the monster truck does not.
export function roughGround(sim, body, dt) {
  const L = sim.layout;
  if (!(L?.rough || L?.roughMap) || body.air || body.tunnel || body.level) return;
  const offroad = body === sim.player ? sim.vehicle?.stats?.offroad : body.isDestroyer;
  if (offroad) return;
  // (Off the haul roads and their shoulders: loose rock and sand.)
  const M = L.roughMap;
  if (M) {
    const c = Math.floor(body.x + M.half), r = Math.floor(body.z + M.half);
    if (c < 0 || r < 0 || c >= M.n || r >= M.n || M.grid[r * M.n + c]) return;
  } else if (!L.rough.some((r) => body.x > r.x0 && body.x < r.x1 && body.z > r.z0 && body.z < r.z1)) return;
  const top = body === sim.player ? sim.vehicle?.stats?.topSpeed || 22 : 20;
  const k = Math.exp(-ROUGH.drag * dt);
  if (body.speed != null && body.speed > top * ROUGH.floor) body.speed = Math.max(top * ROUGH.floor, body.speed * k);
  const v = Math.hypot(body.vx || 0, body.vz || 0);
  if (v > top * ROUGH.floor) {
    body.vx *= k;
    body.vz *= k;
  }
  if (body === sim.player) sim.stats.roughTime = (sim.stats.roughTime || 0) + dt;
}
