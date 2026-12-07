// Reachability on a map's ground for a car of a given size (any map):
// a fine grid over the frame, every cell a car's centre cannot be on
// blocked (inside any solid grown by the car's radius, in the water, out
// of the frame), and a flood fill from where the car starts. Used by the
// generators' and the tests' checks: mini passages (open to the mini,
// shut to the rest by their width alone), the ways onto the ships for
// every vehicle class, cargo spots every class can reach, and what still
// connects with a gangway or a road blocked.
//
// Ground level only (an elevated road's deck is extra, not counted).
// Pushable and breakable pieces (containers, crates, barrels, stalls) do
// not block: any car moves them.
import { gapFillers } from "./layout.js";

export const REACH_CELL = 0.25;

// Is (x, z) on water a car would sink in (PORT CITY's harbour)?
export function inWater(L, x, z) {
  if (!L.water?.length) return false;
  if (!L.water.some((w) => x > w.x0 && x < w.x1 && z > w.z0 && z < w.z1)) return false;
  if ((L.dry || []).some((d) => x >= d.x0 && x <= d.x1 && z >= d.z0 && z <= d.z1)) return false;
  // (Ship decks and gangways: mounds over the water.)
  for (const m of L.mounds || []) {
    if (!m.deck && !m.ramp) continue;
    const dx = x - m.x, dz = z - m.z;
    if (Math.abs(dx * m.ux + dz * m.uz) <= m.len && Math.abs(-dx * m.uz + dz * m.ux) <= m.w) return false;
  }
  return true;
}

// The static solids a car meets on the ground (as the simulation builds
// them: buildings, obstacles, trees, the gap fillers between buildings).
export function groundSolids(L, extra = []) {
  return [
    ...L.buildings,
    ...(L.obstacles || []),
    ...(L.trees || []).map((t) => ({ x: t.x, z: t.z, w: 1.2, d: 1.2, kind: "tree" })),
    ...gapFillers(L.buildings, undefined, L.miniPassages || []),
    ...extra,
  ];
}

// The grid for a car of `radius`. opts.block: extra solids (a wreck, a
// barrier across a gangway); opts.solids: replace the static set.
export function reachGrid(L, radius, opts = {}) {
  const half = L.frame?.half ?? L.raster?.half ?? 108;
  const bound = L.frame?.bound ?? half - 2;
  const C = REACH_CELL, n = Math.round((2 * half) / C);
  const blocked = new Uint8Array(n * n);
  const wx = (c) => -half + (c + 0.5) * C;
  const cellOf = (v) => Math.floor((v + half) / C);
  // Frame and water.
  for (let r = 0; r < n; r++) {
    const z = wx(r);
    for (let c = 0; c < n; c++) {
      const x = wx(c);
      if (Math.abs(x) > bound - radius || Math.abs(z) > bound - radius || inWater(L, x, z)) blocked[r * n + c] = 1;
    }
  }
  // Solids, grown by the radius (rounded corners: a circle against a box).
  const solids = [...(opts.solids || groundSolids(L)), ...(opts.block || [])];
  for (const q of solids) {
    if (q.w == null || q.d == null) continue;
    const hw = q.w / 2, hd = q.d / 2;
    const c0 = Math.max(0, cellOf(q.x - hw - radius)), c1 = Math.min(n - 1, cellOf(q.x + hw + radius));
    const r0 = Math.max(0, cellOf(q.z - hd - radius)), r1 = Math.min(n - 1, cellOf(q.z + hd + radius));
    for (let r = r0; r <= r1; r++) {
      const dz = Math.max(0, Math.abs(wx(r) - q.z) - hd);
      for (let c = c0; c <= c1; c++) {
        const dx = Math.max(0, Math.abs(wx(c) - q.x) - hw);
        if (dx * dx + dz * dz < radius * radius) blocked[r * n + c] = 1;
      }
    }
  }
  const seen = new Uint8Array(n * n);
  const idx = (x, z) => {
    const c = cellOf(x), r = cellOf(z);
    return c < 0 || r < 0 || c >= n || r >= n ? -1 : r * n + c;
  };
  // The nearest open cell to (x, z) within `snap` m (a spot given on a
  // kerb or a pickup beside a wall).
  const openNear = (x, z, snap = 1.5) => {
    const i = idx(x, z);
    if (i >= 0 && !blocked[i]) return i;
    const k = Math.ceil(snap / C);
    let best = -1, bd = Infinity;
    const c0 = cellOf(x), r0 = cellOf(z);
    for (let dr = -k; dr <= k; dr++)
      for (let dc = -k; dc <= k; dc++) {
        const r = r0 + dr, c = c0 + dc;
        if (c < 0 || r < 0 || c >= n || r >= n || blocked[r * n + c]) continue;
        const d = dr * dr + dc * dc;
        if (d < bd) (bd = d), (best = r * n + c);
      }
    return best;
  };
  const fill = (x, z) => {
    seen.fill(0);
    const s = openNear(x, z, 3);
    if (s < 0) return 0;
    const q = new Int32Array(n * n);
    let h = 0, t = 0, count = 0;
    q[t++] = s;
    seen[s] = 1;
    while (h < t) {
      const i = q[h++];
      count++;
      const r = (i / n) | 0, c = i - r * n;
      if (c > 0 && !seen[i - 1] && !blocked[i - 1]) (seen[i - 1] = 1), (q[t++] = i - 1);
      if (c < n - 1 && !seen[i + 1] && !blocked[i + 1]) (seen[i + 1] = 1), (q[t++] = i + 1);
      if (r > 0 && !seen[i - n] && !blocked[i - n]) (seen[i - n] = 1), (q[t++] = i - n);
      if (r < n - 1 && !seen[i + n] && !blocked[i + n]) (seen[i + n] = 1), (q[t++] = i + n);
    }
    return count;
  };
  const from = opts.from || L.start;
  const area = fill(from.x, from.z);
  return {
    n, cell: C, half, radius, area: area * C * C,
    open: (x, z) => {
      const i = idx(x, z);
      return i >= 0 && !blocked[i];
    },
    // Reachable from the start (within `snap` m of the spot).
    reaches: (x, z, snap = 1.5) => {
      const i = idx(x, z);
      if (i >= 0 && seen[i]) return true;
      const k = Math.ceil(snap / C), c0 = cellOf(x), r0 = cellOf(z);
      for (let dr = -k; dr <= k; dr++)
        for (let dc = -k; dc <= k; dc++) {
          if (dr * dr + dc * dc > k * k) continue;
          const r = r0 + dr, c = c0 + dc;
          if (c >= 0 && r >= 0 && c < n && r < n && seen[r * n + c]) return true;
        }
      return false;
    },
  };
}

// Before play (map diversity pass): every vehicle class can do the
// mission on this layout. The widest class (1.2 m) reaching a spot from
// the start means every narrower one does too, so one fill covers all
// five: every road node (ground streets, gangways, decks, the lighthouse
// pier's loop), every exit gate; and the mini (0.69 m) gets into every
// mini passage. (Elevated decks are extra: the ground under them is
// checked.) Returns the problems found (empty: playable).
export const WIDEST_CLASS = 1.2, MINI_CLASS = 0.69;
export function playableProblems(L) {
  const out = [];
  // (Every map keeps at least one drive-through building that breaks open.
  // Checked first: it needs no reach grid.)
  if (!(L.buildings || []).some((b) => b.destructible)) return ["no drive-through building"];
  const g = reachGrid(L, WIDEST_CLASS);
  const nodes = (L.graph?.nodes || []).filter((n) => !n.foot);
  let miss = 0;
  for (const n of nodes) if (!g.reaches(n.x, n.z, 3.5)) (miss++, miss <= 3 && out.push(`node ${n.id} at ${n.x.toFixed(1)},${n.z.toFixed(1)} out of reach`));
  for (const e of L.exits || []) if (!g.reaches(e.anchor.x + e.dx * 8, e.anchor.z + e.dz * 8, 3.5)) out.push(`exit ${e.id} out of reach`);
  for (const P of [L.pier, ...(L.piers || [])].filter(Boolean)) for (const [x, z] of P.loop) if (!g.reaches(x, z, 3.5)) out.push(`lighthouse loop ${x},${z} out of reach`);
  for (const s of L.ships || []) if (!g.reaches(s.x, s.z, 4)) out.push(`ship ${s.id} deck out of reach`);
  if ((L.miniPassages || []).length) {
    const m = reachGrid(L, MINI_CLASS);
    for (const q of L.miniPassages) if (!m.reaches((q.x0 + q.x1) / 2, (q.z0 + q.z1) / 2, 1.2)) out.push(`mini passage at ${q.x.toFixed?.(1) ?? q.x0},${(q.z ?? q.z0).toFixed?.(1)} out of reach`);
  }
  return out;
}
