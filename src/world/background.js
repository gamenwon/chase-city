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
//   harbour   (PORT CITY) period vessels moored close by the playable
//             ships - brigs, schooners, fishing smacks, rowboats - at
//             random places, sizes, headings and kinds, a few small ones
//             pulling slowly to and fro; clear of the ships, their gangway
//             water, the lighthouse piers and the quays. No far shore.
//
// Other maps (DESERT MINE, a jungle later) register their own planner in
// BACKDROPS; none for now (they keep their own ground).
import { mulberry32 } from "./citygen.js";

// Building tints of the distant city (muted, so the playable city reads
// first).
export const BG_COLORS = Object.freeze([0xc9c2b6, 0xb8b2a8, 0xd2c7b2, 0x9fa8b0, 0xc4b59a, 0xaeb6a4, 0xbfae9e, 0x8f9aa5]);
export const VESSELS = Object.freeze(["brig", "schooner", "smack", "rowboat"]);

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

// PORT CITY (environment pass): no far shore any more - the harbour's
// own sea, and moored period vessels close by the two playable ships
// (alongside them, off a bow or a stern, at anchor a little further
// out), where the chase camera sees them. Drawn only: nothing collides,
// no car can reach one (they lie in the water, no gangway, no bridge).
// A rowboat or a fishing smack now and then pulls slowly to and fro in
// a short lane that stays clear of everything else.
export const NEAR_SIZE = Object.freeze({ brig: [30, 7.5], schooner: [22, 5.6], smack: [12, 4], rowboat: [5.5, 1.9] });
function harbourPlan(L, R) {
  const Q = L.quays?.[1] ?? 52, PH = L.frame?.half ?? L.ground?.x1 ?? 150;
  // Room each playable ship keeps: its hull, the bowsprit, the gangway
  // water between it and the quay.
  const keep = (L.ships || []).map((s) => {
    const bowE = s.stern === "west" ? 1 : -1;
    const x0 = Math.min(s.xW, s.xE) - (bowE < 0 ? 18 : 6), x1 = Math.max(s.xW, s.xE) + (bowE > 0 ? 18 : 6);
    // (Toward the quay: all the water up to it - the gangways cross it.)
    const zq = s.side * Q, zo = s.z + s.side * (s.beam + 3);
    return { x0, x1, z0: Math.min(zq, zo), z1: Math.max(zq, zo) };
  });
  for (const P of [L.pier, ...(L.piers || [])].filter(Boolean)) keep.push({ x0: P.plat.x0 - 10, x1: P.plat.x1 + 10, z0: Math.min(P.plat.z0, P.z0) - 10, z1: Math.max(P.plat.z1, P.z1) + 10 });
  const vessels = [];
  const fits = (v) => {
    const [len, beam] = NEAR_SIZE[v.type], hl = (len * v.scale) / 2 + 2, hb = (beam * v.scale) / 2 + 2;
    const along = Math.abs(Math.sin(v.ry)) > 0.7; // (bow toward +-x)
    const ex = along ? hl : hb, ez = along ? hb : hl;
    for (let t = 0; t <= (v.speed ? (2 * v.span) / v.speed : 0); t += 2) {
      const p = vesselAt(v, t, v.span);
      if (Math.abs(p.z) - ez < Q + 4 || Math.abs(p.x) > PH + 50 || Math.abs(p.z) > PH + 70) return false;
      if (keep.some((k) => p.x + ex > k.x0 && p.x - ex < k.x1 && p.z + ez > k.z0 && p.z - ez < k.z1)) return false;
      if (vessels.some((o) => {
        const [ol, ob] = NEAR_SIZE[o.type];
        return Math.hypot(o.x - p.x, o.z - p.z) < ((ol * o.scale) / 2 + hl) * 0.75 + (ob + beam) * 0.5 + 3;
      })) return false;
    }
    return true;
  };
  const add = (v) => {
    if (!fits(v)) return false;
    vessels.push(v);
    return true;
  };
  const pick = (list) => list[Math.floor(R() * list.length)];
  for (const s of L.ships || []) {
    const want = 2 + Math.floor(R() * 3); // 2-4 by each ship
    const sd = s.side, bowE = s.stern === "west" ? 1 : -1;
    let made = 0;
    for (let t = 0; t < 80 && made < want; t++) {
      const type = pick(made === 0 ? ["brig", "schooner", "schooner"] : ["brig", "schooner", "smack", "smack", "rowboat", "rowboat"]);
      const [len, beam] = NEAR_SIZE[type], scale = 0.85 + R() * 0.3, hl = (len * scale) / 2, hb = (beam * scale) / 2;
      const where = R();
      let v;
      if (where < 0.45) {
        // Alongside, moored parallel off the ship's outer side.
        const z = s.z + sd * (s.beam + 4 + R() * 12 + hb);
        const x = s.x + (R() * 2 - 1) * Math.max(0, s.len - hl);
        v = { x, z, ry: (R() < 0.5 ? 1 : -1) * (Math.PI / 2) };
      } else if (where < 0.75) {
        // Off the bow or the stern, in line or a little swung.
        const end = R() < 0.5 ? 1 : -1, reach = end === bowE ? 18 : 6;
        const x = s.x + end * (s.len + reach + 4 + R() * 10 + hl);
        v = { x, z: s.z + sd * (R() * 14), ry: Math.PI / 2 + (R() - 0.5) * 0.7 };
      } else {
        // At anchor a little further out, any heading.
        v = { x: s.x + (R() * 2 - 1) * (s.len + 30), z: s.z + sd * (s.beam + 22 + R() * 30), ry: R() * Math.PI * 2 };
      }
      Object.assign(v, { type, scale: +scale.toFixed(2), ship: s.id, color: Math.floor(R() * 3), bob: R() * Math.PI * 2, speed: 0, span: 0 });
      // (Small craft under way now and then: oars or a sail, slowly, in a
      // short lane of their own.)
      if ((type === "rowboat" || type === "smack") && R() < 0.5) Object.assign(v, { speed: type === "rowboat" ? 1.1 : 1.6, span: 26 + Math.round(R() * 14) });
      if (add(v)) made++;
    }
  }
  return { kind: "harbour", vessels, near: true };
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
export function vesselAt(v, t, span = v.span || LANE) {
  if (!v.speed) return { x: v.x, z: v.z, ry: v.ry };
  const d = (v.speed * t) % (2 * span);
  const dx = Math.sin(v.ry), dz = Math.cos(v.ry);
  // Back and forth across the lane so it never leaves the sea.
  const s = d < span ? d : 2 * span - d, back = d >= span;
  const ox = dx * (s - span / 2), oz = dz * (s - span / 2) * 0.15;
  return { x: v.x + ox, z: v.z + oz, ry: back ? v.ry + Math.PI : v.ry };
}
