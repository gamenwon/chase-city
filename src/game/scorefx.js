// Floating score feedback (shared by every map and mission): one entry per
// point award the HUD score really gets from a destruction, at the
// destroyed object's own world position, height included (a car on the
// elevated road, a drum on a ship's deck, the top of a building), for the
// renderer (render/floating-score.js).
//
// Display only. It never adds, changes or repeats points: the scoring code
// calls scorePopup() right after it has added `value` to the score the HUD
// shows (COINS in the missions, SCORE in CITY CHAOS), once per award (the
// awards themselves are once per object).
import { groundHeight } from "./jumps.js";

export const SCORE_FX = Object.freeze({
  keep: 48, // entries kept for the renderer (it picks up new ones by id)
  lift: 2.4, // default height above the ground when the caller gives none
});

// The ground (hills, ship decks, gangways) under a point, plus a lift: for
// callers that know only x / z.
export function groundAnchor(sim, x, z, lift = SCORE_FX.lift) {
  return groundHeight(sim.layout?.mounds || [], x, z) + lift;
}

// `y`: the world height to show it at (just above the object), or null for
// the ground under x / z plus the default lift.
export function scorePopup(sim, value, x, y, z, kind = "prop") {
  const v = Math.round(value);
  if (!(v > 0) || !Number.isFinite(x) || !Number.isFinite(z)) return null;
  const fy = Number.isFinite(y) ? y : groundAnchor(sim, x, z);
  sim.scoreFx ||= [];
  sim.scoreFxId = (sim.scoreFxId || 0) + 1;
  const f = { id: sim.scoreFxId, value: v, x, y: fy, z, kind, time: sim.elapsed };
  sim.scoreFx.push(f);
  if (sim.scoreFx.length > SCORE_FX.keep) sim.scoreFx.shift();
  return f;
}
