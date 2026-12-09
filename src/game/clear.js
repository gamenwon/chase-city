// CLEAR item: the debris round the car is swept away. Only what is already
// wreckage and lies about: burnt-out police wrecks, wrecked traffic and
// parked cars, knocked-down street props (fallen trees included, with their
// blocking box), the rubble heaps of broken building walls. Never intact
// buildings, live police or the boss, mission cargo or targets, coins,
// repair pickups, barricades, ship decks, bridges or terrain; no points,
// no explosions. Its collision and route-planner boxes go at once; the
// pieces are gone for good (nothing respawns them in this run). What was
// swept is listed in the item event so the renderer can push it outward
// and fade it (render/items.js), and drop its own landed fragments there.
import { PROPS } from "./city.js";
import { wreckOnLevel, surfaceOf } from "./wrecks.js";
import { CONFIG } from "./config.js";
import { sameSurfacePoint } from "./abilities.js";
import { DESTROYER } from "./destroyer.js";

// A box (x, z, w, d) touched by the circle.
const reaches = (x, z, r, o, half = 0) => Math.hypot(o.x - x, o.z - z) <= r + half;

export function clearDebris(sim, x, z, r) {
  const swept = [];
  let solidsChanged = false;
  // Police wrecks (sim.wrecks): data, collision box and on-screen wreck.
  const keep = [];
  for (const w of sim.wrecks) {
    // (Only on the car's own level: a wreck up on the elevated road is not
    // swept by a car on the street under it, nor the other way round.)
    if (w.born <= sim.elapsed && wreckOnLevel(w, sim.player) && reaches(x, z, r, w, Math.min(w.w, w.d) / 2)) {
      swept.push({ kind: "wreck", x: w.x, z: w.z, y: w.y || 0, angle: w.angle, w: 2.1, d: 3.6, color: 0x2a2826 });
      if (w.solid) solidsChanged = true;
    } else keep.push(w);
  }
  sim.wrecks = keep;
  // Police cars still lying there as wrecks are drawn as wrecks only until
  // the persistent wreck takes over; nothing to do for them here.
  const city = sim.city;
  if (city) {
    // Wrecked traffic and parked cars: out of the traffic for good (a
    // parked wreck's spot is not refilled).
    city.traffic = city.traffic.filter((t) => {
      if (t.state !== "wreck" || (t.level || 0) !== (sim.player.level || 0) || !reaches(x, z, r, t, 1)) return true;
      if (t.spot) {
        t.spot.cleared = true;
        t.spot.car = null;
        t.spot.wrecked = false;
      }
      swept.push({ kind: "car", x: t.x, z: t.z, y: surfaceOf(sim, t).y, angle: t.angle, w: 1.9, d: 4, color: t.burned ? 0x1c1b1a : 0x4a4641 });
      return false;
    });
    // Knocked-down props (lying on the ground): gone; a fallen tree's box
    // goes with it.
    for (const p of city.props) {
      if (p.state !== "down" || !reaches(x, z, r, p)) continue;
      p.state = "cleared";
      p.dirty = true;
      city.moving.delete(p);
      if (p.solidPending) p.solidPending = null;
      if (p.solidRef) {
        city.solids = city.solids.filter((s) => s !== p.solidRef);
        p.solidRef = null;
        p.solidId = null;
        solidsChanged = true;
      }
      const spec = PROPS[p.kind] || {};
      swept.push({ kind: "prop", prop: p.kind, x: p.x, z: p.z, angle: p.fallDir || 0, w: Math.max(0.5, (spec.r || 0.4) * 2), d: Math.max(0.8, spec.h || 1.6), color: 0x6d6a60 });
    }
  }
  // Rubble heaps of broken building walls (drivable, but in the way).
  const bc = sim.buildingCells;
  if (bc) {
    let n = 0;
    for (const c of bc.cells)
      if (!c.alive && !c.cleared && reaches(x, z, r, c, Math.min(c.w, c.d) / 2)) {
        c.cleared = true;
        n++;
        swept.push({ kind: "rubble", x: c.x, z: c.z, angle: 0, w: c.w * 0.9, d: c.d * 0.9, color: 0x9c968d });
      }
    if (n) bc.version = (bc.version || 0) + 1;
  }
  if (solidsChanged) {
    sim.solidGridFor = null;
    sim.refreshNavigation();
  }
  sim.stats.cleared = (sim.stats.cleared || 0) + swept.length;
  return { radius: r, cleared: swept };
}

// ---------------------------------------------------------------------------
// CLEAR's emergency escape: the same shockwave shoves the live police
// round the car outward (and the boss a little), so a boxed-in car has
// room to get away. Nothing is destroyed or damaged. Each car is pushed
// straight away from the player, starting when the ring reaches it (the
// renderer's ring: `wave` s, eased out), along its own surface only: the
// push is shortened to the farthest point it can really slide to (no
// building, wall, edge of the map, step up or down, other deck), and the
// slide itself goes through the normal collision (sim.move). Then a short
// recovery: it rolls to a stop and only then takes up the chase again.
const sameLayer = (a, b) =>
  (a.level || 0) === (b.level || 0) && (!(a.level || 0) || a.op == null || b.op == null || a.op === b.op) && Math.abs((a.y || 0) - (b.y || 0)) < 1.5;

// When the ring (radius 1 -> R over `wave` s, ease-out) gets to `d` m.
export const waveArrival = (d, R, wave) => wave * (1 - Math.sqrt(Math.max(0, 1 - Math.min(1, Math.max(0, d - 1) / Math.max(1e-6, R - 1)))));

function plan(sim, car, p, def, share, radius) {
  let dx = car.x - p.x, dz = car.z - p.z, d = Math.hypot(dx, dz);
  if (d > def.push) return null;
  if (d < 0.2) {
    // (Right on top: out to the side.)
    dx = Math.cos(p.angle || 0);
    dz = -Math.sin(p.angle || 0);
    d = 0.2;
  }
  const ax = dx / Math.hypot(dx, dz), az = dz / Math.hypot(dx, dz);
  const want = clampNum(def.gap - d, def.minShove, def.maxShove) * share;
  // Straight out first; against a wall, glancing off it (up to 60 degrees
  // off, still away from the player), whichever goes farthest.
  let best = { ux: ax, uz: az, dist: 0 };
  for (const turn of [0, 0.5, -0.5, 1.05, -1.05]) {
    const c = Math.cos(turn), sn = Math.sin(turn);
    const ux = ax * c - az * sn, uz = ax * sn + az * c;
    for (const f of [1, 0.8, 0.6, 0.4, 0.25]) {
      const L = want * f * (turn ? Math.cos(turn) : 1);
      if (L <= best.dist + 0.05) break;
      if (sameSurfacePoint(sim, car, car.x + ux * L, car.z + uz * L, radius)) {
        best = { ux, uz, dist: L };
        break;
      }
    }
    if (best.dist >= want * 0.8) break;
  }
  return { ...best, d };
}
const clampNum = (v, a, b) => Math.max(a, Math.min(b, v));

export function clearShove(sim, def) {
  const p = sim.player, now = sim.elapsed, out = [];
  const start = (car, kind, share, radius, recover) => {
    if (car === p || !sameLayer(car, p)) return;
    const s = plan(sim, car, p, def, share, radius);
    if (!s) return;
    const at = now + waveArrival(s.d, def.radius, def.wave);
    // (The slide: speed falling linearly to zero over `shoveTime`, so the
    // distance covered is `dist`.)
    car.shove = { at, until: at + def.shoveTime, ux: s.ux, uz: s.uz, v0: (2 * s.dist) / def.shoveTime, T: def.shoveTime, recoverUntil: at + def.shoveTime + recover, spin: (Math.random() < 0.5 ? -1 : 1) * def.spin * share };
    out.push({ kind, id: car.id ?? null, x: car.x, z: car.z, y: car.y || 0, ux: s.ux, uz: s.uz, dist: +s.dist.toFixed(2), at });
  };
  for (const c of sim.police) if (c.state === "active") start(c, "police", 1, CONFIG.policeRadius, def.recover);
  const b = sim.destroyer;
  if (b && b.state !== "wrecked") start(b, "boss", def.bossShare, DESTROYER.radius, def.bossRecover);
  sim.stats.shoved = (sim.stats.shoved || 0) + out.length;
  return out;
}

// One step of a shoved car (police and boss alike): during the slide its
// velocity is the push; during the recovery it brakes to a stop and does
// not steer. True while either lasts (the caller then skips its own
// steering this step).
export function shoveStep(sim, car, dt) {
  const s = car.shove;
  if (!s) return false;
  const now = sim.elapsed;
  if (now < s.at) return false; // (the ring is not there yet)
  if (now >= s.recoverUntil || car.state === "wreck" || car.state === "wrecked") {
    car.shove = null;
    car.routeTimer = 0;
    car.routeAt = -9;
    return false;
  }
  if (now < s.until) {
    const v = s.v0 * Math.max(0, 1 - (now - s.at) / s.T);
    car.vx = s.ux * v;
    car.vz = s.uz * v;
    car.angle += s.spin * dt * (1 - (now - s.at) / s.T);
  } else {
    const k = Math.exp(-5 * dt);
    car.vx *= k;
    car.vz *= k;
  }
  car.speed = 0;
  return true;
}
