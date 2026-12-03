// Usable items (shared by every map and mission): three slots on the HUD,
// REPAIR, SHIELD and CLEAR. One system for all of them:
//
//   ITEMS        definitions: id, slot order, kind ("instant" or
//                "duration"), configurable values
//   ITEM_CONFIG  starting quantities (test build: one of each a game)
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
import { clearDebris } from "./clear.js";

export const ITEMS = Object.freeze({
  repair: Object.freeze({ id: "repair", label: "REPAIR", kind: "instant", share: 0.3 }),
  shield: Object.freeze({ id: "shield", label: "SHIELD", kind: "duration", duration: 5 }),
  clear: Object.freeze({ id: "clear", label: "CLEAR", kind: "instant", radius: 15 }),
});
export const SLOT_ORDER = Object.freeze(["repair", "shield", "clear"]);
export const ITEM_CONFIG = Object.freeze({ start: Object.freeze({ repair: 1, shield: 1, clear: 1 }) });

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
    apply: (sim, def) => clearDebris(sim, sim.player.x, sim.player.z, def.radius),
  },
};

export function resetItems(sim, config = sim.itemConfig || ITEM_CONFIG) {
  sim.items = {};
  for (const id of SLOT_ORDER) sim.items[id] = { count: config.start[id] ?? 0, used: 0, lastUsedAt: null };
  sim.shieldUntil = -Infinity;
  sim.itemStats = { used: 0, refused: 0 };
}

export const shieldActive = (sim) => sim.elapsed < (sim.shieldUntil ?? -Infinity);

// Can this item be used right now? null if yes, else the reason.
export function itemBlocked(sim, id) {
  const def = ITEMS[id], slot = sim.items?.[id];
  if (!def || !slot) return "unknown";
  if (!sim.started || sim.result) return "not-running";
  if (slot.count <= 0) return "empty";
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
  slot.count--;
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
  const active = id === "shield" && shieldActive(sim);
  return {
    id,
    count: slot.count,
    active,
    remaining: active ? Math.max(0, sim.shieldUntil - sim.elapsed) : 0,
    duration: def.duration || 0,
    usable: !itemBlocked(sim, id),
    reason: itemBlocked(sim, id),
  };
}
