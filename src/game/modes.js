// Shared game modes (V2.0 mission platform): the four STANDARD modes every
// main-stage map plays, the CHAOS MODE they unlock, and the map trophies.
// Data only (no DOM, no storage): progress.js keeps the records, menus.js
// and main.js show them.
//
//   STANDARD_MODES  mode id -> the mission entry that plays it (missions.js)
//   MODE_MAPS       the maps the shared mode set is built for. A new map
//                   (DESERT MINE, later ones) joins by being listed here
//                   once its spawns, routes and destinations exist: the
//                   missions read everything map-specific from its layout.
//   TROPHIES        per map: BRONZE 1 mode, SILVER 2, GOLD all 4 (any car;
//                   unlocks CHAOS MODE on that map), PLATINUM all 4 with
//                   all 5 cars (20 completions; mastery only, unlocks
//                   nothing)
//   TROPHY_REWARDS  future reward hooks (points, customization): recorded
//                   with the trophy, nothing is paid or unlocked by them yet
import { PLAYER_LINEUP } from "./vehicles.js";

export const STANDARD_MODES = Object.freeze([
  Object.freeze({ mode: "coin", label: "COIN RUSH", mission: "coinRush" }),
  Object.freeze({ mode: "cargo", label: "CARGO RUN", mission: "cargoRun" }),
  Object.freeze({ mode: "escape", label: "ESCAPE", mission: "survival60" }),
  Object.freeze({ mode: "target", label: "TARGET", mission: "targetHunt" }),
]);
export const MODE_IDS = Object.freeze(STANDARD_MODES.map((m) => m.mode));
export const MODE_MAPS = Object.freeze(["downtown", "port"]);
export const CHAOS_MISSION = "chaosMode";

export const modeOfMission = (missionId) => STANDARD_MODES.find((m) => m.mission === missionId)?.mode || null;
export const missionOfMode = (mode) => STANDARD_MODES.find((m) => m.mode === mode)?.mission || null;
export const modeLabel = (mode) => STANDARD_MODES.find((m) => m.mode === mode)?.label || mode;
export const hasModes = (mapId) => MODE_MAPS.includes(mapId);

export const TROPHIES = Object.freeze([
  Object.freeze({ id: "bronze", label: "BRONZE", color: "#c98a4b", need: 1, text: "스탠다드 미션 1종 클리어" }),
  Object.freeze({ id: "silver", label: "SILVER", color: "#b9c4cf", need: 2, text: "스탠다드 미션 2종 클리어" }),
  Object.freeze({ id: "gold", label: "GOLD", color: "#f2c230", need: 4, unlocks: "chaos", text: "스탠다드 미션 4종 클리어 · CHAOS MODE 해금" }),
  Object.freeze({ id: "platinum", label: "PLATINUM", color: "#9fe7ff", need: 4, allVehicles: true, text: "4종 미션 × 5대 차량 (20/20)" }),
]);
// Future rewards per trophy (no shop yet): kept on the earned record so a
// later version can pay them once.
export const TROPHY_REWARDS = Object.freeze({
  bronze: Object.freeze({ points: 0, customization: null }),
  silver: Object.freeze({ points: 0, customization: null }),
  gold: Object.freeze({ points: 0, customization: null }),
  platinum: Object.freeze({ points: 0, customization: null }),
});

// completions: { mode: { vehicleId: firstClearTime } } for one map.
export function mapCompletion(completions = {}, vehicles = PLAYER_LINEUP) {
  const modes = MODE_IDS.filter((m) => Object.keys(completions[m] || {}).length > 0);
  let pairs = 0;
  for (const m of MODE_IDS) for (const v of vehicles) if (completions[m]?.[v] != null) pairs++;
  return { modes, distinct: modes.length, total: MODE_IDS.length, pairs, pairsTotal: MODE_IDS.length * vehicles.length };
}
// The trophies a completion state qualifies for (ids, in order).
export function trophiesFor(completions = {}, vehicles = PLAYER_LINEUP) {
  const c = mapCompletion(completions, vehicles);
  return TROPHIES.filter((t) => (t.allVehicles ? c.pairs >= c.pairsTotal : c.distinct >= t.need)).map((t) => t.id);
}
