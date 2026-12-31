// The test district: one crossing of the seed 3 city, as generated. Only in
// this page's own copy of the layout is its corner building breakable, by
// the game's own rules; its place, size and height are the city's.
import { mapGenerator, DEFAULT_MAP } from "../../world/maps.js";

export const SEED = 3;
export const HERO = 9; // the corner building the camera sees from its street sides
export const CROSSING = { x: 57, z: 25 };
export const START = { x: 57.5, z: 36, angle: 0 };
export function siteLayout() {
  const L = mapGenerator(SEED, DEFAULT_MAP), b = L.buildings[HERO];
  // (Level ground: the two hill streets that meet here are left out.)
  const here = (f) => f.kind === "hillstreet" && f.mounds.some((m) => Math.hypot(m.x - CROSSING.x, m.z - CROSSING.z) < 26);
  const gone = new Set(L.features.filter(here).flatMap((f) => f.mounds.map((m) => m.edge)));
  L.mounds = L.mounds.filter((m) => !gone.has(m.edge));
  L.features = L.features.filter((f) => !here(f));
  for (const e of L.graph.edges) if (gone.has(e.id)) e.hill = false;
  for (const q of L.buildings) if (q.baseY && Math.abs(q.z - 24.5) < 45 && q.x > -20) delete q.baseY;
  b.destructible = true;
  return L;
}
