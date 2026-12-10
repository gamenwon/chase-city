// Usable items (shared by every map and mission): three slots on the HUD,
// REPAIR and SHIELD for every car, the third the car's own item (BASIC
// CLEAR, SPEED BOMB, MINI DECOY, MONSTER GIANT, ARMORED BULLDOZER; see
// abilities.js for the exclusive effects and their shared lifecycle). One
// system for all of them:
//
//   ITEMS        definitions: id, slot order, kind ("instant" or
//                "duration"), configurable values
//   ITEM_CONFIG  starting quantities (three of each a game) and the cap;
//                DEV_CONFIG.unlimitedItems (dev-config.js) makes every
//                slot unlimited for development and QA
//   resetItems   a new game: quantities back to the start, no effect on
//   useItem      activation: validation (can it do anything now?), the
//                effect, one consumed; an "item" event for the renderer
//                and the sound
//   itemView     what a slot shows: count, active, time left, usable
//
// Times are the run's own clock (sim.elapsed), so a paused game pauses
// every effect too. A new item is one more entry in ITEMS with its
// validate / apply (and, for a timed one, the effect read where it acts).
import { heal } from "./durability.js";
import { DEV_CONFIG } from "./dev-config.js";
import { clearDebris, clearShove } from "./clear.js";
import { slotsFor, resetAbilities, abilityActive, abilityRemaining, dropBomb, decoyBlocked, startDecoy, giantBlocked, startGiant, startBulldozer } from "./abilities.js";

export const ITEMS = Object.freeze({
  repair: Object.freeze({ id: "repair", label: "REPAIR", kind: "instant", share: 0.3 }),
  shield: Object.freeze({ id: "shield", label: "SHIELD", kind: "duration", duration: 5 }),
  // CLEAR: the debris within `radius` m swept away; the live police within
  // `push` m shoved straight out (to about `gap` m away, `minShove` to
  // `maxShove` m, only as far as their own surface allows) as the ring
  // reaches them, over `shoveTime` s, then `recover` s before they chase
  // again; the boss `bossShare` as far, `bossRecover` s. Nothing destroyed.
  clear: Object.freeze({ id: "clear", label: "CLEAR", kind: "instant", radius: 15, push: 12, gap: 13, minShove: 3, maxShove: 8, shoveTime: 0.4, recover: 1.1, bossShare: 0.35, bossRecover: 0.5, spin: 2.2, wave: 0.55 }),
  // SPEED: dropped `back` m behind the car (up to `backMax` m toward a
  // close pursuer), goes off after `delay` s, or sooner, once armed
  // (`arm` s), the moment a police car or the boss comes within `trigger`
  // m of it; police within `core` m are destroyed, further out damaged
  // with distance up to `radius`; the boss loses `bossShare` of its full
  // durability. The player's own car is hurt inside the radius (not under
  // SHIELD) only when it went back toward the bomb (`selfMargin` m closer
  // than where it dropped it): never for just having dropped it.
  bomb: Object.freeze({ id: "bomb", label: "BOMB", kind: "fuse", vehicle: "super", delay: 0.4, arm: 0.1, trigger: 3.6, radius: 8, core: 4, bossShare: 0.3, player: 14, back: 4.2, backMax: 6.5, aimRange: 16, aimCone: 40, selfMargin: 0.75, duration: 0.4, push: 5, pushReach: 2, pushSpeed: 16 }),
  // (push: the blast slides wrecks and rubble within radius + pushReach m
  // outward, up to push m, at pushSpeed m/s: abilities.js blastWrecks.)
  // MINI: a second MINI drives off for `duration` s; police within
  // `lureRange` chase it up to `police` s, the boss up to `boss` s. It
  // splits off `side` m beside the car and runs alongside it for
  // `parallel` s (only while the road there is clear), then takes its own
  // road away.
  decoy: Object.freeze({ id: "decoy", label: "DECOY", kind: "duration", vehicle: "mini", duration: 5, police: 5, boss: 2, lureRange: 70, speed: 21, turn: 3.2, minGoal: 35, maxGoal: 90, side: 3, parallel: 0.5 }),
  // MONSTER: `scale` x size (body, wheels, collision), `power` x destruction
  // for `duration` s, growing / shrinking over `grow` s.
  giant: Object.freeze({ id: "giant", label: "GIANT", kind: "duration", vehicle: "monster", duration: 5, scale: 1.5, power: 2, mass: 1.5, grow: 0.6, room: 0.1, climbCap: 0.85, climbBite: 0.95, crushHit: 5, crushClosing: 2 }),
  // ARMORED: a front blade for `duration` s: `power` x destruction within
  // `arc` degrees of straight ahead, wrecks in front pushed aside.
  bulldozer: Object.freeze({ id: "bulldozer", label: "BULLDOZER", kind: "duration", vehicle: "armored", duration: 8, power: 3, arc: 55, deploy: 0.45, blade: 1.75, reach: 1.6, sideStep: 0.22, navEvery: 1 }),
});
// The BASIC car's slots (every car: REPAIR, SHIELD, then its own item:
// slotsFor in abilities.js).
export const SLOT_ORDER = Object.freeze(["repair", "shield", "clear"]);
export { slotsFor };
// Start quantities (V2.0 balance): three of each common item and three of
// the car's own a game; `max`: never more than this many in a slot (a
// CHAOS MODE reward tops a slot up to it, never past it).
export const ITEM_CONFIG = Object.freeze({ start: Object.freeze({ repair: 3, shield: 3, clear: 3 }), exclusive: 3, max: 3 });

// A reward: one more of an item (up to ITEM_CONFIG.max). Returns the
// number added (0 when the slot is full or the car has no such slot).
export function grantItem(sim, id, amount = 1, config = sim.itemConfig || ITEM_CONFIG) {
  const slot = sim.items?.[id];
  if (!slot) return 0;
  // (The cap is on the free part: bought stock does not count.)
  const add = Math.max(0, Math.min(amount, (config.max ?? Infinity) - (slot.count - (slot.stock || 0))));
  slot.count += add;
  if (add) {
    sim.events.push({ id: ++sim.eventId, type: "itemGain", item: id, amount: add, x: sim.player.x, z: sim.player.z, time: sim.elapsed });
    if (sim.events.length > 64) sim.events.shift();
  }
  return add;
}

// What each item does. validate: null when it can be used, else why not
// (the item is then not consumed). apply: the effect; returns details for
// the event.
const EFFECTS = {
  repair: {
    validate: (sim) => (sim.hp >= sim.maxHp - 1e-6 ? "full" : null),
    apply: (sim, def) => ({ restored: heal(sim, def.share) }),
  },
  shield: {
    validate: (sim) => (shieldActive(sim) ? "active" : null),
    apply: (sim, def) => {
      sim.shieldUntil = sim.elapsed + def.duration;
      return { until: sim.shieldUntil };
    },
  },
  clear: {
    validate: () => null,
    apply: (sim, def) => ({ ...clearDebris(sim, sim.player.x, sim.player.z, def.radius), shoved: clearShove(sim, def) }),
  },
  bomb: {
    // (One bomb at a time: a second waits until the first has gone off.)
    validate: (sim) => (sim.bombs?.length ? "active" : sim.player.recover || sim.player.tunnel ? "busy" : null),
    apply: (sim, def) => dropBomb(sim, def),
  },
  decoy: {
    validate: (sim, def) => (abilityActive(sim, def.id) ? "active" : decoyBlocked(sim)),
    apply: (sim, def) => startDecoy(sim, def),
  },
  giant: {
    validate: (sim, def) => (abilityActive(sim, def.id) ? "active" : giantBlocked(sim, def)),
    apply: (sim, def) => startGiant(sim, def),
  },
  bulldozer: {
    validate: (sim, def) => (abilityActive(sim, def.id) ? "active" : sim.player.recover || sim.player.tunnel ? "busy" : null),
    apply: (sim, def) => startBulldozer(sim, def),
  },
};

export function resetItems(sim, config = sim.itemConfig || ITEM_CONFIG) {
  resetAbilities(sim);
  sim.slots = slotsFor(sim.vehicleId);
  sim.items = {};
  for (const [i, id] of sim.slots.entries()) sim.items[id] = { count: config.start[id] ?? (i === 2 ? config.exclusive ?? 0 : 0), stock: 0, used: 0, lastUsedAt: null };
  // (Development / QA: nothing is used up; see dev-config.js.)
  sim.itemsUnlimited = !!(config.unlimited ?? DEV_CONFIG.unlimitedItems);
  sim.shieldUntil = -Infinity;
  sim.itemStats = { used: 0, refused: 0 };
}

// Shop (economy.js): a game's own allowance (free: per slot position
// repair / shield / exclusive) plus the bought stock it may draw on. A slot
// holds count = free + stock; the free ones are used first.
export function applyAllowance(sim, free, stock = {}) {
  const kinds = ["repair", "shield", "exclusive"];
  for (const [i, id] of (sim.slots || []).entries()) {
    const slot = sim.items[id], kind = kinds[Math.min(i, 2)];
    if (!slot) continue;
    slot.stock = Math.max(0, stock[kind] || 0);
    slot.count = Math.max(0, free[kind] ?? 0) + slot.stock;
    slot.kind = kind;
  }
}

export const shieldActive = (sim) => sim.elapsed < (sim.shieldUntil ?? -Infinity);

// Can this item be used right now? null if yes, else the reason.
export function itemBlocked(sim, id) {
  const def = ITEMS[id], slot = sim.items?.[id];
  if (!def || !slot) return "unknown";
  if (!sim.started || sim.result) return "not-running";
  if (slot.count <= 0 && !sim.itemsUnlimited) return "empty";
  return EFFECTS[id].validate(sim, def);
}

export function useItem(sim, id) {
  const why = itemBlocked(sim, id);
  if (why) {
    if (sim.itemStats) sim.itemStats.refused++;
    return { ok: false, reason: why };
  }
  const def = ITEMS[id], slot = sim.items[id];
  const detail = EFFECTS[id].apply(sim, def) || {};
  let fromStock = false;
  if (!sim.itemsUnlimited) {
    // (Free first: once only bought ones are left, one of them.)
    fromStock = slot.count <= (slot.stock || 0);
    slot.count--;
    if (fromStock) {
      slot.stock--;
      sim.onStockUse?.(slot.kind || id);
    }
  }
  slot.used++;
  slot.lastUsedAt = sim.elapsed;
  sim.itemStats.used++;
  sim.events.push({ id: ++sim.eventId, type: "item", item: id, x: sim.player.x, z: sim.player.z, y: sim.player.y || 0, time: sim.elapsed, ...detail });
  if (sim.events.length > 64) sim.events.shift();
  return { ok: true, ...detail };
}

// A slot's state for the HUD.
export function itemView(sim, id) {
  const slot = sim.items?.[id] || { count: 0 };
  const def = ITEMS[id];
  // (Timed: SHIELD, the exclusive effects; BOMB counts down its fuse.)
  const bomb = id === "bomb" && sim.bombs?.length ? sim.bombs[sim.bombs.length - 1] : null;
  const active = id === "shield" ? shieldActive(sim) : id === "bomb" ? !!bomb : abilityActive(sim, id);
  const remaining = !active ? 0 : id === "shield" ? Math.max(0, sim.shieldUntil - sim.elapsed) : bomb ? Math.max(0, bomb.fuseAt - sim.elapsed) : abilityRemaining(sim, id);
  return {
    id,
    label: def?.label || id.toUpperCase(),
    count: slot.count,
    stock: slot.stock || 0,
    unlimited: !!sim.itemsUnlimited,
    active,
    remaining,
    duration: def?.duration || 0,
    usable: !itemBlocked(sim, id),
    reason: itemBlocked(sim, id),
  };
}
