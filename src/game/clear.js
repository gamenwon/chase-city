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
