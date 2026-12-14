// Wreck identity and collision data belong to the run, not an officer or a
// renderer slot. Only Simulation.reset() discards them.
//
// A wreck lies on the driving surface the car was on when it was destroyed:
// the elevated road / PORT viaduct deck (level 1, `op`), or the ground
// height field under it (ship decks, gangways, hills, DESERT MINE terraces,
// flat streets; level 0). Its height `y` is that surface, never the car's
// momentary height (a car in the air over a ramp lands as a wreck on the
// ground under it). Level-1 wrecks collide only with cars on that deck;
// level-0 wrecks only with cars on the ground (simulation.js), as every
// other solid does with the two levels (overpass.js).
import { groundHeight } from "./jumps.js";
import { overpassLocal, overpassGapAt } from "./overpass.js";
import { overpassHeight } from "../world/citygen.js";

// The overpass deck a level-1 car is on (police / player carry `op`;
// traffic only `level` and `y`: the deck under it nearest its height).
function deckUnder(sim, car) {
  const ops = sim.overpasses || [];
  if (car.op != null) return ops.find((o) => o.id === car.op) || null;
  let best = null, gap = Infinity;
  for (const op of ops) {
    const { s, lat } = overpassLocal(op, car.x, car.z);
    if (s < -0.5 || s > op.L + 0.5 || Math.abs(lat) > op.W / 2 + 1) continue;
    const d = Math.abs(overpassHeight(op, Math.max(0, Math.min(op.L, s))) - (car.y || 0));
    if (d < gap) (gap = d), (best = op);
  }
  return best;
}

// The driving surface under a car (or a wreck) right now.
export function surfaceOf(sim, car) {
  if (car.level === 1) {
    const op = deckUnder(sim, car);
    if (op) {
      const loc = overpassLocal(op, car.x, car.z), s = Math.max(0, Math.min(op.L, loc.s));
      // (Only on the deck itself: between its parapets, where it stands.)
      if (Math.abs(loc.lat) <= op.W / 2 + 0.5 && !overpassGapAt(op, s)) return { y: overpassHeight(op, s), level: 1, op: op.id };
    }
  }
  return { y: groundHeight(sim.layout?.mounds || [], car.x, car.z), level: 0, op: null };
}

// (size: another footprint than a car's - the target truck's container
// trailer; shape tells the renderer.)
export function addWreck(sim, car, delay = 0, size = null) {
  const c = Math.abs(Math.cos(car.angle)),
    s = Math.abs(Math.sin(car.angle));
  const W = size?.w ?? 2.1, L = size?.l ?? 3.6;
  const at = surfaceOf(sim, car);
  const wreck = {
    id: ++sim.wreckId,
    x: car.x,
    z: car.z,
    y: at.y,
    level: at.level,
    op: at.op,
    angle: car.angle,
    w: W * c + L * s,
    d: L * c + W * s,
    kind: "wreck",
    // A staged chain-reaction wreck lands when its own explosion is shown.
    born: sim.elapsed + delay,
    solid: false,
  };
  if (size?.shape) wreck.shape = size.shape;
  wreck.sx = wreck.x;
  wreck.sz = wreck.z;
  sim.wrecks.push(wreck);
  return wreck;
}
export function updateWrecks(sim) {
  let changed = false;
  for (const wreck of sim.wrecks) {
    if (!wreck.solid && !wreck.flattened && sim.elapsed - wreck.born >= 0.9) {
      wreck.solid = true;
      changed = true;
    }
    // Shoved along (a ram, the DESTROYER), or the deck span under it came
    // down: it follows the surface it now lies on.
    if (wreck.level === 1 || wreck.x !== wreck.sx || wreck.z !== wreck.sz) {
      const at = surfaceOf(sim, wreck);
      if (at.level !== wreck.level) changed = true;
      Object.assign(wreck, { y: at.y, level: at.level, op: at.op, sx: wreck.x, sz: wreck.z });
    }
  }
  if (changed) sim.refreshNavigation();
}
// The same level as a car (the ground, or that car's own deck).
export const wreckOnLevel = (w, body) => ((w.level || 0) === 1 ? (body.level || 0) === 1 && (body.op == null || body.op === w.op) : (body.level || 0) === 0);
// An explosion event's height: on the surface the car was destroyed on
// (render/explosions.js draws every piece of it from there).
export function blastHeight(sim, car) {
  const y = surfaceOf(sim, car).y;
  return y > 0.05 ? { y } : {};
}
