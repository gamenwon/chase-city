// Destruction attribution, shared by every map and every producer of
// wrecks and explosions (civilian traffic, police, the locations runtime).
//
// Whether a crash may destroy something is decided where the damage is
// done, from what was involved and where it happened - not from what the
// camera shows:
//   "player"  - the player hit it, or shoved something into it moments ago;
//   "pursuit" - a police car actively after the player, close to the
//               player (a pursuer ramming traffic, crashing into a wall or
//               another pursuer, setting off a barrel it ran into);
//   "near"    - it happened right by the player (whatever caused it, the
//               player is part of the scene);
//   "chain"   - a blast set it off (chains carry on from a linked blast,
//               on or off screen; the first link of every chain is itself
//               linked, since unlinked crashes never blow anything up);
//   null      - unrelated: a crash between cars that have nothing to do
//               with the chase, far from it. It still dents and shoves, but
//               never wrecks, burns or explodes anything.
// The same tag rides on explosion events (event.attr), for scoring modes
// that need to know whose destruction it was.
import { CONFIG } from "./config.js";

export const ATTRIBUTION = Object.freeze({
  // Anything within this of the player is part of the player's scene.
  near: 26,
  // A pursuing police car counts within this of the player.
  pursuit: 40,
  // Seconds a car stays "shoved by the player" after a player hit.
  shove: 2.5,
  // Police modes that are part of the chase (standby/patrol are not).
  modes: ["pursuit", "contain", "block"],
});

const dist2 = (a, x, z) => (a.x - x) * (a.x - x) + (a.z - z) * (a.z - z);

export function nearPlayer(sim, x, z, r = ATTRIBUTION.near) {
  const p = sim.player;
  return !!p && dist2(p, x, z) <= r * r;
}

// Recently hit (or shoved) by the player.
export function playerTouched(sim, car) {
  return !!car && sim.elapsed - (car.playerHitAt ?? -Infinity) < ATTRIBUTION.shove;
}

// A police car that is part of the chase right now.
export function policeLinked(sim, c) {
  if (!c || c.state !== "active") return false;
  if (playerTouched(sim, c)) return true;
  if (nearPlayer(sim, c.x, c.z)) return true;
  return ATTRIBUTION.modes.includes(c.mode || "pursuit") && nearPlayer(sim, c.x, c.z, ATTRIBUTION.pursuit);
}

// Attribution of a crash at (x, z) between `cars` (traffic, police or the
// player; any may be null). Returns the tag, or null for unrelated.
export function crashAttribution(sim, x, z, ...cars) {
  for (const c of cars) {
    if (!c) continue;
    if (c === sim.player || playerTouched(sim, c)) return "player";
  }
  for (const c of cars) if (c && c.role && policeLinked(sim, c)) return "pursuit";
  if (nearPlayer(sim, x, z)) return "near";
  return null;
}

// What destroyed a police car may destroy it: the player's hits, blasts and
// things falling on it always; its own crashes (into another car, a wall, a
// barricade) only when linked.
const CRASHES = new Set(["vehicle", "wall", "barricade", "unknown", undefined, null]);
export function policeDeathAllowed(sim, c) {
  if (!CRASHES.has(c.lastDamageCause)) return true;
  return policeLinked(sim, c);
}

// A police car taken to zero health by an unrelated crash keeps one point:
// it is battered (and still knocked about) but does not go up far from the
// chase. Returns true when the car may be destroyed.
export function gatePoliceDeath(sim, c) {
  if (c.health > 0) return true;
  if (policeDeathAllowed(sim, c)) return true;
  c.health = Math.min(1, CONFIG.policeHealth);
  sim.stats.unlinkedSpared = (sim.stats.unlinkedSpared || 0) + 1;
  return false;
}

export function attributionTag(sim, c) {
  if (c?.lastDamageCause === "blast") return "chain";
  // (The SPEED car's BOMB is the player's own.)
  if (["rammed", "crushed", "player", "bomb"].includes(c?.lastDamageCause) || playerTouched(sim, c)) return "player";
  if (policeLinked(sim, c)) return "pursuit";
  return nearPlayer(sim, c.x, c.z) ? "near" : "chain";
}
