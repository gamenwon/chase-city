// Magnetic pickups, shared by every map and vehicle class: road repair
// toolboxes (repairs.js) and CARGO RUN packages (cargo.js). An item is
// collected as soon as the car comes within its class's reach
// (vehicles.js PICKUP_TUNING) - no stopping, slowing or turning round -
// and flies to the car (the renderers animate item.pull).
//
// What the reach never crosses (elevation- and obstacle-aware):
// - another level: an elevated road's deck and the road under it
//   (surfaceOf level / deck), a ship's deck and the quay beside it, a cliff
//   top and its foot: the ground along the line from the car to the item
//   may not step more than a car climbs (the same rule as the police
//   routes: 0.42 m per metre), and the two ends may not be more than
//   MAGNET.maxRise apart;
// - anything solid standing between them: an intact building or wall, a
//   ship's bulwark, a pier wall (the solid boxes of sim.nearSolids, the
//   spatial grid every collision uses);
// A slope, a ramp or a gangway the car could drive up is fine.
//
// Fast cars: the test runs on the stretch the car covered since the last
// step (swept), so nothing is skipped between updates. Items sit in a
// coarse grid (16 m), rebuilt only when their list changes, so a step
// looks only at the cells along that stretch.
import { surfaceOf } from "./wrecks.js";
import { groundHeight } from "./jumps.js";
import { clearSegment } from "./navigation.js";
import { pickupTuning } from "./vehicles.js";
import { CONFIG } from "./config.js";

export const MAGNET = Object.freeze({
  cell: 16,
  maxRise: 1.6, // m between the car's surface and the item's
  grade: 0.42, // m of rise per m along the line (as navigation.level)
  pull: 0.28, // s the item takes to fly to the car (render)
  half: Object.freeze({ repair: 0.5, cargo: 0.6 }), // item half sizes, m
  sight: 0.15, // the line of sight's own half width, m
});

// How far (centre to centre) a class reaches for an item of this kind.
export function reachOf(sim, kind) {
  const t = pickupTuning(sim.vehicleId);
  const r = sim.vehicle?.stats?.radius ?? CONFIG.radius;
  return r + MAGNET.half[kind] + (kind === "cargo" ? t.cargoRadius : t.healthRadius);
}

// Bucket grid over a list of items (x, z); rebuilt when the list or its
// length changes, or when an item moves (call touch()).
export class ItemGrid {
  constructor() {
    this.list = null;
    this.n = -1;
    this.map = new Map();
    this.version = 0;
    this.built = -1;
  }
  touch() {
    this.version++;
  }
  sync(list) {
    if (list === this.list && list.length === this.n && this.built === this.version) return;
    this.list = list;
    this.n = list.length;
    this.built = this.version;
    this.map.clear();
    for (const it of list) {
      const k = this.key(Math.floor(it.x / MAGNET.cell), Math.floor(it.z / MAGNET.cell));
      if (!this.map.has(k)) this.map.set(k, []);
      this.map.get(k).push(it);
    }
  }
  key(i, j) {
    return i * 4096 + j;
  }
  // Items in the cells a swept circle (a -> b, radius r) can touch.
  near(a, b, r, out = []) {
    out.length = 0;
    const C = MAGNET.cell;
    const i0 = Math.floor((Math.min(a.x, b.x) - r) / C), i1 = Math.floor((Math.max(a.x, b.x) + r) / C);
    const j0 = Math.floor((Math.min(a.z, b.z) - r) / C), j1 = Math.floor((Math.max(a.z, b.z) + r) / C);
    for (let i = i0; i <= i1; i++)
      for (let j = j0; j <= j1; j++) {
        const cell = this.map.get(this.key(i, j));
        if (cell) for (const it of cell) out.push(it);
      }
    return out;
  }
}

// Closest point on the stretch a -> b to p.
function closest(a, b, p) {
  const vx = b.x - a.x, vz = b.z - a.z, L2 = vx * vx + vz * vz;
  const t = L2 > 1e-9 ? Math.max(0, Math.min(1, ((p.x - a.x) * vx + (p.z - a.z) * vz) / L2)) : 1;
  return { x: a.x + vx * t, z: a.z + vz * t, t };
}

// The surface an item rests on (cached: items do not move unless
// relocated, which clears it).
export function itemSurface(sim, item) {
  if (!item.surf || item.surf.x !== item.x || item.surf.z !== item.z) {
    const s = surfaceOf(sim, { x: item.x, z: item.z, level: item.level || 0 });
    item.surf = { x: item.x, z: item.z, y: s.y, level: s.level, op: s.op };
  }
  return item.surf;
}

// May the car (on `here`, its surface, at point q) reach the item? No
// reach across levels, steps or anything solid.
export function connected(sim, q, here, item) {
  const s = itemSurface(sim, item);
  if ((s.level || 0) !== (here.level || 0)) return false;
  const L = Math.hypot(item.x - q.x, item.z - q.z);
  if (s.level === 1) {
    // (Up on an elevated road: the same deck, and no wreck lying between.)
    if (s.op !== here.op || Math.abs(s.y - here.y) > MAGNET.maxRise) return false;
    return clearSegment(q, item, (sim.wrecks || []).filter((w) => w.level === 1 && w.op === s.op && w.w), MAGNET.sight);
  }
  // (On the ground - streets, slopes, decks, terrain: one height function
  // for both ends and the line between; no cliff, deck edge or wall top.)
  const mounds = sim.layout?.mounds || [];
  const g = sim.navigation?.ground || ((x, z) => groundHeight(mounds, x, z));
  const y0 = g(q.x, q.z), y1 = g(item.x, item.z);
  if (Math.abs(y1 - y0) > MAGNET.maxRise) return false;
  if (L > 0.3) {
    const n = Math.max(1, Math.ceil(L));
    let prev = y0;
    for (let k = 1; k <= n; k++) {
      const h = g(q.x + ((item.x - q.x) * k) / n, q.z + ((item.z - q.z) * k) / n);
      if (Math.abs(h - prev) > (MAGNET.grade * L) / n + 0.08) return false;
      prev = h;
    }
  }
  // (Nothing solid in between: buildings, walls, bulwarks.)
  const mx = (q.x + item.x) / 2, mz = (q.z + item.z) / 2;
  const solids = (sim.nearSolids ? sim.nearSolids(mx, mz, L / 2 + 2) : sim.solids || []).filter((b) => b.solid !== false && b.kind !== "hazard");
  return clearSegment(q, item, solids, MAGNET.sight);
}

// The first item the car reaches this step (swept from `from` to the car),
// or null. `ok(item)` filters (not taken, waiting...). Nearest along the
// stretch first.
export function attract(sim, grid, items, kind, from, ok) {
  if (!items?.length) return null;
  grid.sync(items);
  const p = sim.player, R = reachOf(sim, kind);
  // (A jump back onto the road - a rescue from the water, a reset - is not
  // a stretch driven: only where the car is now.)
  const a = from && Math.hypot(from.x - p.x, from.z - p.z) < 6 ? from : p;
  const cand = grid.near(a, p, R, sim.magnetScratch || (sim.magnetScratch = []));
  let best = null, bestT = Infinity;
  const here = surfaceOf(sim, p);
  for (const it of cand) {
    if (!ok(it)) continue;
    const c = closest(a, p, it);
    if (Math.hypot(it.x - c.x, it.z - c.z) > R) continue;
    if (c.t >= bestT) continue;
    if (!connected(sim, c, here, it)) continue;
    best = it;
    bestT = c.t;
  }
  return best;
}

// Mark an item as pulled to the car (the renderers fly it in).
export function pull(sim, item) {
  const s = itemSurface(sim, item);
  item.pull = { x: item.x, y: s.y + (item.y && item.y > s.y ? item.y - s.y : 0), z: item.z, at: sim.elapsed };
  sim.magnetStats = sim.magnetStats || { pulls: 0 };
  sim.magnetStats.pulls++;
}
