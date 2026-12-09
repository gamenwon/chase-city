// Repair pickups: cartoon toolboxes on ordinary streets, picked up by
// driving past them (no button): magnetic, within the class's reach
// (vehicles.js PICKUP_TUNING healthRadius; magnet.js keeps it to the same
// surface, with nothing solid in between), each restoring the class's share
// (PICKUP_TUNING repair: BASIC 30 %, SPEED and MINI 50 %, MONSTER 25 %,
// ARMORED 20 %) of the car's own maximum durability, never above it, once
// per run. A handful per city, spread over the map, on drivable road only.
// An undamaged car drives past without using one up.
import { heal } from "./durability.js";
import { pickupTuning } from "./vehicles.js";
import { ItemGrid, attract, pull } from "./magnet.js";

export const REPAIRS = Object.freeze({ count: 6, spacing: 45 });

function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => ((s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0) / 4294967296);
}

export function placeRepairs(sim) {
  const L = sim.layout;
  const R = rng((L.seed || 1) * 4241 + 7);
  const roads = (L.graph?.edges || []).filter((e) => e.kind === "road" && !e.deck && e.pts?.length >= 2);
  const out = [];
  const clear = (x, z) =>
    Math.max(Math.abs(x), Math.abs(z)) < 100 &&
    !sim.staticSolids.some((q) => Math.abs(q.x - x) < q.w / 2 + 1.5 && Math.abs(q.z - z) < q.d / 2 + 1.5) &&
    (!sim.navigation?.allowed || sim.navigation.allowed({ x, z })) &&
    !(sim.layout.start && Math.hypot(sim.layout.start.x - x, sim.layout.start.z - z) < 25) &&
    !(sim.coins || []).some((c) => Math.hypot(c.x - x, c.z - z) < 6);
  for (let tries = 0; out.length < REPAIRS.count && tries < 400 && roads.length; tries++) {
    const e = roads[Math.floor(R() * roads.length)];
    const a = e.pts[0], b = e.pts[e.pts.length - 1];
    const t = 0.3 + R() * 0.4;
    const x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t;
    if (!clear(x, z) || out.some((q) => Math.hypot(q.x - x, q.z - z) < REPAIRS.spacing)) continue;
    out.push({ id: out.length, x, z, y: 1.1, taken: false });
  }
  return out;
}
export function resetRepairs(sim) {
  sim.repairs = sim.layout && sim.layout.repairs !== false ? placeRepairs(sim) : [];
  sim.repairFx = [];
  sim.repairGrid = new ItemGrid();
}
export function updateRepairs(sim) {
  if (!sim.repairs?.length || sim.result) return;
  if (sim.hp >= sim.maxHp) return; // a full car leaves them for later
  const r = attract(sim, (sim.repairGrid ||= new ItemGrid()), sim.repairs, "repair", sim.previousPlayer, (q) => !q.taken);
  if (!r) return;
  r.taken = true;
  pull(sim, r);
  const restored = heal(sim, pickupTuning(sim.vehicleId).repair);
  const p = sim.player;
  // (The burst at the car, once the toolbox has flown in: render/repairs.js.)
  sim.repairFx.push({ x: p.x, y: r.y, z: p.z, from: { x: r.x, z: r.z }, time: sim.elapsed, restored, id: r.id });
  if (sim.repairFx.length > 10) sim.repairFx.shift();
}
