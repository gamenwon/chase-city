// Background environment plans (map diversity pass): what lies past the
// playable map, drawn only (render/background.js) - no collision, no
// physics, no destruction, no navigation, no mission use. A plan is plain
// data from the map's layout and seed, so it is tested without a GPU and
// changes with every map:
//
//   city      (DOWNTOWN) more city round the edge: a street grid of
//             distant blocks (heights rising toward a skyline further
//             out), parks with trees, the roads out of the four gates
//             carried on into it
//   harbour   (PORT CITY) offshore vessels in the open water - sailing
//             ships, fishing boats, cargo ships, small boats - at random
//             places, headings and kinds, some under way (slowly), clear of
//             the docked ships, the lighthouse pier and the quays; a far
//             shore of harbour buildings and cranes across the water
//
// Other maps (DESERT MINE, a jungle later) register their own planner in
// BACKDROPS; none for now (they keep their own ground).
import { mulberry32 } from "./citygen.js";

// Building tints of the distant city (muted, so the playable city reads
// first).
export const BG_COLORS = Object.freeze([0xc9c2b6, 0xb8b2a8, 0xd2c7b2, 0x9fa8b0, 0xc4b59a, 0xaeb6a4, 0xbfae9e, 0x8f9aa5]);
export const VESSELS = Object.freeze(["sailing", "fishing", "cargo", "small"]);

function cityPlan(L, R) {
  const H = L.raster?.half ?? 108;
  const IN = H + 16, OUT = H + 168;
  const step = 34 + Math.round(R() * 10); // distant block grid, 34-44 m
  const off = R() * step;
  const roadW = 8;
  const gates = (L.exits || []).map((e) => ({ dx: e.dx, dz: e.dz, c: e.dx ? e.anchor.z : e.anchor.x }));
  const onGate = (x, z, pad) => gates.some((g) => (g.dx ? Math.sign(x) === g.dx && Math.abs(x) > H - 2 && Math.abs(z - g.c) < 9 + pad : Math.sign(z) === g.dz && Math.abs(z) > H - 2 && Math.abs(x - g.c) < 9 + pad));
  const blocks = [], parks = [], trees = [], roads = [];
  // Roads: the grid lines (outside the playable square only) and the gate
  // roads carried out.
  const lines = [];
  for (let v = -OUT + off; v <= OUT; v += step) lines.push(v);
  for (const v of lines)
    for (const sd of [-1, 1]) {
      // A line x = v crossing the band north / south of the city (and the
      // same for z): only where |other| > IN.
      if (Math.abs(v) > IN) roads.push({ x: v, z: 0, w: roadW, d: 2 * OUT });
      else roads.push({ x: v, z: sd * (IN + OUT) / 2, w: roadW, d: OUT - IN });
      if (Math.abs(v) > IN) roads.push({ x: 0, z: v, w: 2 * OUT, d: roadW });
      else roads.push({ x: sd * (IN + OUT) / 2, z: v, w: OUT - IN, d: roadW });
    }
  // (Each pair above was pushed twice for |v| > IN: keep one.)
  const seen = new Set();
  const uniq = roads.filter((r) => {
    const k = `${r.x.toFixed(1)},${r.z.toFixed(1)},${r.w},${r.d}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  for (const g of gates) {
    const len = OUT - H;
    if (g.dx) uniq.push({ x: g.dx * (H + len / 2), z: g.c, w: len, d: 11 });
    else uniq.push({ x: g.c, z: g.dz * (H + len / 2), w: 11, d: len });
  }
  // Blocks between the grid lines, outside the playable square.
  for (let i = 0; i < lines.length - 1; i++)
    for (let j = 0; j < lines.length - 1; j++) {
      const x0 = lines[i] + roadW / 2 + 2, x1 = lines[i + 1] - roadW / 2 - 2, z0 = lines[j] + roadW / 2 + 2, z1 = lines[j + 1] - roadW / 2 - 2;
      if (x1 - x0 < 10 || z1 - z0 < 10) continue;
      const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, m = Math.max(Math.abs(cx), Math.abs(cz));
      if (Math.max(Math.abs(x0), Math.abs(x1)) < IN && Math.max(Math.abs(z0), Math.abs(z1)) < IN) continue;
      if (Math.min(Math.abs(x0), Math.abs(x1)) < IN && Math.min(Math.abs(z0), Math.abs(z1)) < IN && !(Math.abs(cx) > IN || Math.abs(cz) > IN)) continue;
      // (Clip the block to the band outside IN.)
      let bx0 = x0, bx1 = x1, bz0 = z0, bz1 = z1;
      if (Math.abs(cz) < IN && Math.abs(cx) >= IN) (cx > 0 ? (bx0 = Math.max(bx0, IN)) : (bx1 = Math.min(bx1, -IN)));
      else if (Math.abs(cx) < IN && Math.abs(cz) >= IN) (cz > 0 ? (bz0 = Math.max(bz0, IN)) : (bz1 = Math.min(bz1, -IN)));
      else if (Math.abs(cx) < IN + step && Math.abs(cz) < IN + step) {
        if (Math.abs(cx) >= Math.abs(cz)) cx > 0 ? (bx0 = Math.max(bx0, IN)) : (bx1 = Math.min(bx1, -IN));
        else cz > 0 ? (bz0 = Math.max(bz0, IN)) : (bz1 = Math.min(bz1, -IN));
      }
      if (bx1 - bx0 < 10 || bz1 - bz0 < 10) continue;
      if (onGate((bx0 + bx1) / 2, (bz0 + bz1) / 2, Math.max(bx1 - bx0, bz1 - bz0) / 2)) continue;
      const far = Math.min(1, (m - IN) / (OUT - IN));
      if (R() < 0.16) {
        // A park: lawn and a scatter of trees.
        parks.push({ x: (bx0 + bx1) / 2, z: (bz0 + bz1) / 2, w: bx1 - bx0, d: bz1 - bz0 });
        for (let k = 0, n = 4 + Math.floor(R() * 7); k < n; k++) trees.push({ x: bx0 + 2 + R() * (bx1 - bx0 - 4), z: bz0 + 2 + R() * (bz1 - bz0 - 4), s: 0.8 + R() * 0.6 });
        continue;
      }
      blocks.push({ x: (bx0 + bx1) / 2, z: (bz0 + bz1) / 2, w: bx1 - bx0, d: bz1 - bz0, far });
    }
  // Buildings: two or three per side of a block, taller further out (a
  // skyline), a tower now and then.
  const buildings = [];
  for (const b of blocks) {
    const nx = Math.max(1, Math.round(b.w / 14)), nz = Math.max(1, Math.round(b.d / 14));
    const cw = b.w / nx, cd = b.d / nz;
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < nz; j++) {
        if (R() < 0.12) continue;
        const w = cw * (0.72 + R() * 0.22), d = cd * (0.72 + R() * 0.22);
        const tower = R() < 0.08 + b.far * 0.18;
        const h = tower ? 28 + R() * 34 : 7 + R() * (10 + b.far * 18);
        buildings.push({ x: b.x - b.w / 2 + cw * (i + 0.5), z: b.z - b.d / 2 + cd * (j + 0.5), w, d, h: Math.round(h), c: Math.floor(R() * BG_COLORS.length) });
      }
  }
  // Street trees along the inner band's roads (a greener edge).
  for (const r of uniq)
    if (Math.max(Math.abs(r.x), Math.abs(r.z)) < IN + 70 && R() < 0.5) {
      const along = r.w > r.d, L = along ? r.w : r.d;
      for (let s = -L / 2 + 6; s < L / 2 - 6; s += 14 + R() * 6) {
        const x = along ? r.x + s : r.x + r.w / 2 + 1.5, z = along ? r.z + r.d / 2 + 1.5 : r.z + s;
        if (Math.max(Math.abs(x), Math.abs(z)) > IN && !onGate(x, z, 2)) trees.push({ x, z, s: 0.7 + R() * 0.3 });
      }
    }
  return { kind: "city", inner: IN, outer: OUT, roads: uniq, buildings, parks, trees };
}

function harbourPlan(L, R) {
  const Q = L.quays?.[1] ?? 52, X = (L.ground?.x1 ?? 150) + 60;
  const keep = [
    ...(L.ships || []).map((s) => ({ x0: s.x - s.len - 30, x1: s.x + s.len + 30, z0: s.z - s.beam - 26, z1: s.z + s.beam + 26 })),
    ...(L.pier ? [{ x0: L.pier.plat.x0 - 24, x1: L.pier.plat.x1 + 24, z0: Math.min(L.pier.plat.z0, L.pier.z0) - 24, z1: Math.max(L.pier.plat.z1, L.pier.z1) + 24 }] : []),
  ];
  const vessels = [];
  const SIZE = { sailing: 26, fishing: 11, cargo: 46, small: 6 };
  const want = 9 + Math.floor(R() * 7);
  for (let t = 0; t < 400 && vessels.length < want; t++) {
    const sd = R() < 0.5 ? -1 : 1;
    const type = VESSELS[Math.floor(R() * VESSELS.length)];
    // (Cargo ships keep to the open sea further out.)
    const zMin = Q + (type === "cargo" ? 110 : type === "sailing" ? 70 : 45);
    // (Short of the far shore across the water: its land starts at X + 30.)
    const z = sd * (zMin + R() * (X + 14 - zMin));
    const x = (R() * 2 - 1) * X;
    const len = SIZE[type];
    if (keep.some((k) => x > k.x0 - len && x < k.x1 + len && z > k.z0 - len && z < k.z1 + len)) continue;
    if (vessels.some((v) => Math.hypot(v.x - x, v.z - z) < (SIZE[v.type] + len) * 0.8 + 6)) continue;
    const heading = R() < 0.7 ? (R() < 0.5 ? 0 : Math.PI) + (R() - 0.5) * 0.6 : R() * Math.PI * 2;
    const moving = type !== "cargo" ? R() < 0.45 : R() < 0.3;
    const v = { type, x, z, ry: heading, len, speed: moving ? (type === "small" ? 2.2 : type === "fishing" ? 1.4 : 0.9) * (0.7 + R() * 0.6) : 0, bob: R() * Math.PI * 2, color: Math.floor(R() * 4) };
    // (A vessel under way keeps its whole lane clear of the docked ships,
    // the pier and the quays; otherwise it lies at anchor.)
    if (v.speed)
      for (let t = 0; t < (2 * LANE) / v.speed; t += 4) {
        const p = vesselAt(v, t);
        if (Math.abs(p.z) < zMin - 10 || Math.abs(p.z) > X + 22 || Math.abs(p.x) > X || keep.some((k) => p.x > k.x0 - len && p.x < k.x1 + len && p.z > k.z0 - len && p.z < k.z1 + len)) {
          v.speed = 0;
          break;
        }
      }
    vessels.push(v);
  }
  // The far shores across the water: harbour sheds, warehouses, cranes and
  // a church tower, on a low land strip either side.
  const shore = [], cranes = [];
  const SZ = X + 30;
  for (const sd of [-1, 1]) {
    for (let x = -SZ; x < SZ; ) {
      const w = 10 + R() * 18, gap = 2 + R() * 6;
      if (R() < 0.85) shore.push({ x: x + w / 2, z: sd * (SZ + 14 + R() * 10), w, d: 10 + R() * 12, h: 5 + R() * (R() < 0.15 ? 20 : 9), c: Math.floor(R() * BG_COLORS.length) });
      x += w + gap;
    }
    for (let k = 0, n = 2 + Math.floor(R() * 3); k < n; k++) cranes.push({ x: (R() * 2 - 1) * (SZ - 30), z: sd * (SZ + 4), ry: sd > 0 ? Math.PI : 0, h: 16 + R() * 8 });
  }
  return { kind: "harbour", vessels, shore, cranes, shoreZ: SZ, shoreX: SZ + 80 };
}

// Planners by map. (DESERT MINE, a jungle map: register here when their
// backdrops are made.)
export const BACKDROPS = Object.freeze({
  city: cityPlan,
  harbour: harbourPlan,
});
export function backdropKind(L) {
  if (!L || L.terrain || L.training || L.generated === false) return null;
  if (L.port) return "harbour";
  if (L.procedural) return "city";
  return null;
}
export function backgroundPlan(L) {
  const kind = backdropKind(L);
  if (!kind) return null;
  const R = mulberry32(((L.mapSeed ?? L.seed ?? 1) ^ 0x2c1b3c6d) >>> 0);
  return BACKDROPS[kind](L, R);
}
// Where a moving vessel is at time t (it sails on along its heading and
// comes round again within its lane: a loop of 2 * span metres).
export const LANE = 80; // (a vessel under way: back and forth along 80 m)
export function vesselAt(v, t, span = LANE) {
  if (!v.speed) return { x: v.x, z: v.z, ry: v.ry };
  const d = (v.speed * t) % (2 * span);
  const dx = Math.sin(v.ry), dz = Math.cos(v.ry);
  // Back and forth across the lane so it never leaves the sea.
  const s = d < span ? d : 2 * span - d, back = d >= span;
  const ox = dx * (s - span / 2), oz = dz * (s - span / 2) * 0.15;
  return { x: v.x + ox, z: v.z + oz, ry: back ? v.ry + Math.PI : v.ry };
}
