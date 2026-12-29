// V2.0 4th round: the developer test panel's world set-ups (?dev only;
// ui/dev-test-panel.js). They use the game's own rules: a wreck is the
// same permanent, solid wreck a destroyed car leaves (wrecks.js addWreck:
// solid after its landing time, in the route grid from then on), and a
// building is brought down by the game's own collapse (collapse-buildings.js
// BuildingCollapse.collapse: rubble, the route grid unchanged, CHAOS
// reports). Nothing here is used in normal play.
import { addWreck } from "./wrecks.js";
import { breakable } from "./chaos-missions.js";

const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
// A small seeded generator (the game's own random source is left alone, so
// a set-up never shifts what the run picks next).
function rng(seed) {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Wreck pile-up: n wrecks on ground road points between near and far m
// from the car, at least gap m from each other and from the car (no car or
// police is boxed in on the spot). Every trailerEvery-th one is a target
// truck's container trailer. Returns how many were placed.
export function devAddWrecks(sim, n, { near = 20, far = 260, gap = 7, trailerEvery = 5, seed = null } = {}) {
  const nav = sim?.navigation;
  if (!nav?.nodes?.length || !(n > 0)) return 0;
  const r = rng(seed ?? (sim.layout?.seed ?? 1) * 31 + sim.wrecks.length);
  const p = sim.player;
  const base = nav.baseNodeCount ?? nav.nodes.length;
  const keep = [p, ...sim.police, ...sim.wrecks];
  const spots = nav.nodes.filter((q) => q.id < base && !q.dead && !(q.level > 0) && !q.foot && dist(q, p) >= near && dist(q, p) <= far && nav.clear(q, q, 1.6));
  // (A random order, then the spacing test.)
  for (let i = spots.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [spots[i], spots[j]] = [spots[j], spots[i]];
  }
  let placed = 0;
  for (const q of spots) {
    if (placed >= n) break;
    if (keep.some((o) => dist(o, q) < gap)) continue;
    const car = { x: q.x, z: q.z, angle: r() * Math.PI * 2, level: 0 };
    const trailer = trailerEvery > 0 && (sim.wrecks.length + 1) % trailerEvery === 0;
    const w = addWreck(sim, car, 0, trailer ? { w: 2.1, l: 6.2, shape: "trailer" } : null);
    keep.push(w);
    placed++;
  }
  return placed;
}

// Building destruction: the n nearest standing buildings the game can
// bring down (CHAOS's breakable ones, between near and far m), collapsed
// by the game's own collapse. Not counted as the player's (no score, no
// mission progress). Returns how many came down.
export function devCollapseBuildings(sim, collapser, n, { near = 15, far = 300 } = {}) {
  const L = sim?.layout?.buildings, entries = collapser?.world?.entries;
  if (!L || !entries || !(n > 0)) return 0;
  const p = sim.player;
  const list = [];
  for (let i = 0; i < L.length; i++) {
    const b = L[i], e = entries[i];
    if (!breakable(b) || e?.batchId == null || e.gone || collapser.state.get(i)?.collapsing) continue;
    const d = dist(b, p);
    if (d >= near && d <= far) list.push({ i, d, b });
  }
  list.sort((a, b) => a.d - b.d);
  let done = 0;
  for (const { i, b } of list.slice(0, n)) {
    collapser.stateOf(i);
    const dx = b.x - p.x, dz = b.z - p.z, l = Math.hypot(dx, dz) || 1;
    collapser.collapse(sim, i, dx / l, dz / l, null);
    done++;
  }
  return done;
}

// The test conditions now, to paste into a report.
export function devConditions(sim, extra = {}) {
  const run = sim?.chaosRun;
  return {
    map: sim?.stageMap ?? sim?.mapId,
    seed: sim?.layout?.seed ?? null,
    vehicle: sim?.vehicleId ?? null,
    mode: sim?.missionId,
    elapsed: Math.round((sim?.elapsed || 0) * 10) / 10,
    mission: run?.current?.id ?? null,
    stage: run ? run.stage.index + 1 : null,
    // (9th round: the CHAOS run's length, s; 0 = no clock.)
    chaosLength: run ? run.length : null,
    police: { onRoad: sim?.police?.filter((q) => q.state === "active").length ?? 0, total: sim?.police?.length ?? 0 },
    boss: sim?.destroyer && sim.destroyer.state !== "wrecked" ? 1 : 0,
    wrecks: sim?.wrecks?.length ?? 0,
    trailerWrecks: sim?.wrecks?.filter((w) => w.shape === "trailer").length ?? 0,
    buildingsCollapsed: sim?.stats?.buildingsCollapsed || 0,
    completed: run?.completed ?? 0,
    failed: run?.failed ?? 0,
    ...extra,
  };
}
