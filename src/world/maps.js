// Map management. Every map is one entry here: its own data (terrain and
// road layout, buildings and destructible objects, the road graph the
// navigation is built from, player / NPC / mission spawn points, escape
// gates, boundary) comes from its generator; everything else is shared by
// all maps: driving and controls, police and boss AI, collision and
// destruction, missions, audio, scoring and rewards.
//
// A map entry:
//   id, name, label    identity and the HUD district label
//   slot               menu order: "TRAINING", "MAP 01", "MAP 02", ...
//   stage              a main-stage map (CITY CHAOS can be played on it)
//   generate(seed)     its layout for a run (seeded where it is random)
//   createLayout()     the old fixed downtown grid (tests only)
//   city               street life (props, pedestrians, traffic) on/off
//   theme              colours the renderer reads (sky, fog, ground, road)
//   ready              false = announced but not built yet (not playable)
//
// Only the selected map is loaded: the simulation builds the layout of the
// run's map (Simulation.reset), the renderer drops the previous map's
// world, locations and per-map resources when the layout changes
// (CityRenderer.setLayout / attachLocations).
import { createLayout } from "./layout.js";
import { generateCity } from "./citygen.js";
import { generateTraining } from "./training.js";
import { generatePort } from "./port.js";
import { generateMine } from "./mine.js";
import { placeMonuments } from "./monuments.js";

const DOWNTOWN_THEME = Object.freeze({
  // Approved art direction: vivid colours, dark asphalt (art-district.html).
  sky: 0xa9c0d6,
  fogNear: 110,
  fogFar: 250,
  grass: 0x43a047,
  pavement: 0xbdbab3,
  road: 0x37363b,
  marking: 0xf2b705,
});

export const MAPS = Object.freeze({
  downtown: Object.freeze({
    id: "downtown",
    name: "다운타운",
    label: "DOWNTOWN / 01",
    slot: "MAP 01",
    stage: true,
    tagline: "자유롭게 달려. 오래 버텨.",
    createLayout,
    // V2.1: a new generated city every run (seeded).
    generate: (seed) => generateCity(seed),
    city: true,
    theme: DOWNTOWN_THEME,
    ready: true,
  }),
  // Training Mode: the compact driving practice ground (world/training.js),
  // the same every time. Same look and street pieces as downtown.
  training: Object.freeze({
    id: "training",
    name: "훈련장",
    label: "TRAINING / 00",
    slot: "TRAINING",
    tagline: "기본 조작과 미션을 연습하세요.",
    createLayout: () => generateTraining(),
    generate: () => generateTraining(),
    city: true,
    theme: DOWNTOWN_THEME,
    ready: true,
    training: true,
  }),
  port: Object.freeze({
    id: "port",
    name: "포트 시티",
    label: "PORT CITY / 02",
    slot: "MAP 02",
    stage: true,
    tagline: "옛 항구 마을, 범선과 등대까지 달려라.",
    // A new harbour every run (seeded): same quay, ships and gangways,
    // different yards, warehouses, gates and street life.
    generate: (seed) => generatePort(seed),
    createLayout: () => generatePort(1),
    city: true,
    theme: DOWNTOWN_THEME,
    ready: true,
  }),
  // DESERT MINE: a mesa island on two levels from the user's blueprint
  // (world/mine-terrain.js); the terrain is the same every run.
  mine: Object.freeze({
    id: "mine",
    name: "데저트 마인",
    label: "DESERT MINE / 03",
    slot: "MAP 03",
    stage: true,
    tagline: "사막 광산, 절벽과 갱도를 지나 탈출하라.",
    generate: (seed) => generateMine(seed),
    createLayout: () => generateMine(1),
    city: true,
    theme: Object.freeze({ ...DOWNTOWN_THEME, sky: 0xe9c9a0, fogNear: 120, fogFar: 270, grass: 0xc98d5a }),
    ready: true,
  }),
  suburb: Object.freeze({
    id: "suburb",
    name: "교외",
    label: "SUBURB / 04",
    slot: "MAP 04",
    stage: true,
    ready: false,
  }),
});

export const DEFAULT_MAP = "downtown";
// The main-stage maps in menu order (built or announced).
export const STAGE_MAPS = Object.freeze(Object.values(MAPS).filter((m) => m.stage).map((m) => m.id));

// The layout a run on this map plays on (the simulation's cityGenerator).
// (Bounded and reproducible: should a seed ever find no valid map in its
// own retries, the next session seeds are tried and the layout records the
// seed it came from - a session never fails to start.)
// (5th round: with the city's monuments - world/monuments.js.)
export function mapGenerator(seed, mapId = DEFAULT_MAP) {
  return placeMonuments(generateWithFallback(getMap(mapId).generate, seed), mapId);
}
export function generateWithFallback(generate, seed, tries = 4) {
  let last;
  for (let k = 0; k < tries; k++) {
    try {
      const L = generate(seed == null ? seed : (seed + k) >>> 0);
      if (k && L) L.fallbackFrom = seed;
      return L;
    } catch (e) {
      last = e;
      if (seed == null) break;
    }
  }
  throw last;
}

// A built main-stage map.
export function isStageMap(id) {
  return !!(MAPS[id]?.stage && MAPS[id].ready);
}

export function getMap(id = DEFAULT_MAP) {
  const map = MAPS[id];
  if (!map || !map.ready) throw new Error(`Map not available: ${id}`);
  return map;
}

// Layouts are built once per map and shared (they are read-only).
const layouts = new Map();
export function mapLayout(id = DEFAULT_MAP) {
  if (!layouts.has(id)) layouts.set(id, getMap(id).createLayout());
  return layouts.get(id);
}
