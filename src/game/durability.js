// Player vehicle durability (restored). Each car has its own maximum HP
// and resistances (vehicles.js: maxHp, resist); everything that can hurt
// the player goes through hurt() with a category, so the damage rules live
// in one place:
//
//   prop      signs, chairs, lamps, trees, stalls, small props    0
//   shop      a storefront smashed                                0-1
//   civilian  a civilian car hit                                  1-3
//   police    a police car hit (head-on at speed: heavy, 5-8)     2-4
//   wall      a building wall at speed                            3-5
//   heavy     a falling container / sculpture / beam, a statue    4-6
//   blast     an explosion (distance, strength)                   5-10
//   fall      a bridge span coming down, a fall off a deck        8-12
//
// (HP for a 100 HP car; each car's resistance scales its category, so a
// bulldozer barely notices a civilian car; damage is in HP, the HUD shows
// the share of the car's own maximum.)
//
// Protection against unfair stacking:
//   - a minimum impact speed per category (scraping does nothing);
//   - a cooldown per source (the same car, wall or blast hurts once per
//     DAMAGE.cooldown: staying in contact never drains HP every frame);
//   - each explosion event hurts once;
//   - at most DAMAGE.windowCap HP (before resistance) within
//     DAMAGE.window seconds, so overlapping chain-reaction blasts are
//     dangerous but never an instant wreck.
export const DAMAGE = Object.freeze({
  cooldown: 1.0,
  window: 0.8,
  windowCap: 14,
  min: { civilian: 7, police: 6, wall: 14 },
  base: {
    civilian: (closing) => 1 + Math.min(2, (closing - 7) / 7),
    // (closing: relative speed; a ram of the player's own at 20 m/s or more
    // into a police car is a heavy head-on: hurtPolice.)
    police: (closing) => (closing < 10 ? 1 : 2 + Math.min(2, (closing - 10) / 7)),
    wall: (impact) => 3 + Math.min(2, (impact - 14) / 6),
  },
  received: 0.85, // a police car ramming the player hurts this much less
  // (Repair pickups restore a share per vehicle class: vehicles.js
  // PICKUP_TUNING.)
});

export function resetDurability(sim) {
  const s = sim.vehicle?.stats || {};
  sim.maxHp = s.maxHp || 100;
  sim.hp = sim.maxHp;
  sim.health = sim.healthWritten = 100;
  sim.damageLog = []; // { t, base } within the window
  sim.damageKeys = new Map(); // source -> last time
  sim.damageStats = { taken: 0, byKind: {}, blocked: 0, repairs: 0, repaired: 0 };
  sim.hitFx = []; // hit feedback for the renderer (render/hitfx.js)
  sim.hitFxId = 0;
}

// Hurt the player: kind (see above), base HP for a 100 HP car, key: the
// source (for the per-source cooldown), or null.
// cap: a window cap of its own (a DESTROYER's charged ram hits through
// whole).
export function hurt(sim, kind, base, key = null, cap = DAMAGE.windowCap) {
  if (!sim.hp || sim.result || !(base > 0) || sim.noDamage) return 0;
  const now = sim.elapsed;
  // SHIELD item (items.js): no damage of any kind while it lasts (the
  // hit itself still happens: bounce, shake, sound).
  if (now < (sim.shieldUntil ?? -Infinity)) {
    sim.damageStats.shielded = (sim.damageStats.shielded || 0) + 1;
    return 0;
  }
  if (key != null) {
    const last = sim.damageKeys.get(key);
    if (last != null && now - last < DAMAGE.cooldown) {
      sim.damageStats.blocked++;
      return 0;
    }
    sim.damageKeys.set(key, now);
    if (sim.damageKeys.size > 200) sim.damageKeys.clear();
  }
  sim.damageLog = sim.damageLog.filter((d) => now - d.t < DAMAGE.window);
  const used = sim.damageLog.reduce((a, d) => a + d.base, 0);
  const allowed = Math.max(0, cap - used);
  if (allowed <= 0) {
    sim.damageStats.blocked++;
    return 0;
  }
  base = Math.min(base, allowed);
  sim.damageLog.push({ t: now, base });
  // (A DESTROYER ram counts as a heavy hit for the car's resistance.)
  const resist = sim.vehicle?.stats.resist?.[kind === "destroyer" ? "heavy" : kind] ?? 1;
  const hp = base * resist;
  sim.hp = Math.max(0, sim.hp - hp);
  sim.health = sim.healthWritten = (sim.hp / sim.maxHp) * 100;
  sim.collisions++;
  sim.lastHitAt = now;
  sim.damageStats.taken += hp;
  sim.damageStats.byKind[kind] = (sim.damageStats.byKind[kind] || 0) + hp;
  // Feedback only for damage actually taken (after resistance): a red
  // flash and the HP lost; a DESTROYER ram is the big version.
  if (hp > 0.05) pushHitFx(sim, { kind: "player", hp, special: kind === "destroyer" && base >= 10, x: sim.player.x, z: sim.player.z });
  return hp;
}
// Impact-based categories: below the threshold nothing happens.
export function hurtImpact(sim, kind, speed, key) {
  if (speed < (DAMAGE.min[kind] ?? 0)) return 0;
  return hurt(sim, kind, DAMAGE.base[kind](speed), key);
}
// A police car contact: the player's own head-on ram at speed is heavy
// (5-8); being rammed hurts less than ramming.
export function hurtPolice(sim, closing, ownHit, key, scale = 1) {
  if (closing < DAMAGE.min.police) return 0;
  // (Just put back on the road after a fall in the water: a moment's grace,
  // the car could not get away while it sank.)
  if (sim.elapsed < (sim.player?.rescueGrace ?? -1)) return 0;
  // (scale: a heavy police car hits harder, CITY CHAOS.)
  let base = ownHit >= 20 ? 5 + Math.min(3, (ownHit - 20) / 5) : DAMAGE.base.police(closing);
  if (ownHit < closing * 0.5) base *= DAMAGE.received;
  return hurt(sim, "police", base * scale, key);
}
// Hit feedback queue (render/hitfx.js reads it): player damage, the
// player's own hits on the DESTROYER, the coin carrier, police cars.
export function pushHitFx(sim, fx) {
  if (!sim.hitFx) (sim.hitFx = []), (sim.hitFxId = 0);
  sim.hitFx.push({ ...fx, id: ++sim.hitFxId, t: sim.elapsed });
  if (sim.hitFx.length > 24) sim.hitFx.shift();
}
export function heal(sim, share) {
  const before = sim.hp;
  sim.hp = Math.min(sim.maxHp, sim.hp + sim.maxHp * share);
  sim.health = sim.healthWritten = (sim.hp / sim.maxHp) * 100;
  sim.damageStats.repairs++;
  sim.damageStats.repaired += sim.hp - before;
  return sim.hp - before;
}
