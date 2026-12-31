// What a broken building of the new DOWNTOWN looks like, in the same style
// and the same material, all from the shared pieces of debris.js: thick
// ragged walls and floors where a part has gone, simple storeys behind them,
// heaps of lumps where one came down, a dent and cracks where it was only
// hit. Built when something breaks, never by the frame.
import { Kit, BRICK, PLASTER, TAR } from "./kit.js";
import { C } from "./art.js";
import { dice, plate, ragged, lump, slab, CONC, CORE, DUSTY } from "./debris.js";

const DUST = "#8d7a69", RUST = "#7a3f26", INK = "#1d1519", T = 0.46, DEEP = 1.45;
const ROOMS = ["#6d5c4c", "#5d7f79", "#9a7257", "#7d7686"];
// The building it is made for: its walls, shop walls, roof, floor heights,
// and pictures for the larger pieces.
export const RECORDS_WEAR = { wall: "#a94833", dark: "#87392a", shop: C.deep, roof: "#4a4650", floors: [4.05, 7.1, 10.15], mural: "mural", sign: "sign", blade: "blade" };

// A run of standing parts laid bare on one side. face "x": the opening is on
// their +x side, the run goes along z from u0 to u1; "z": the other way.
function section(k, f, u0, u1, at, size, W, seed) {
  const R = dice(seed * 977 + 13), P = (u, y, out) => (f === "z" ? [u, y, at + out] : [at + out, y, u]), H = size.h, F = [0, ...W.floors, H], edge = f === "z" ? size.w / 2 : size.d / 2, S = f === "z" ? [1, 0, 0] : [0, 0, 1];
  const face = (q, colour, o) => k.quad(f === "z" ? q : [q[1], q[0], q[3], q[2]], colour, o);
  for (let i = 0; i + 1 < F.length; i++) {
    const a = F[i], b = F[i + 1];
    // The storey behind: a back wall and a side wall, nothing more.
    face([P(u0, a, -DEEP), P(u1, a, -DEEP), P(u1, b, -DEEP), P(u0, b, -DEEP)], ROOMS[(i + seed) % 4], { kind: PLASTER, rough: 0.95, shade: [0.95, 0.95, 0.42, 0.42] });
    { const p = [P(u0, a, 0), P(u0, a, -DEEP), P(u0, b, -DEEP), P(u0, b, 0)]; k.quad(f === "z" ? p : [p[1], p[0], p[3], p[2]], ROOMS[(i + seed) % 4], { kind: PLASTER, rough: 0.95, shade: f === "z" ? [0.8, 0.6, 0.36, 0.42] : [0.6, 0.8, 0.42, 0.36] }); }
    // The floor above it (or the roof), broken off unevenly.
    const roof = i === F.length - 2, top = roof ? H - 0.03 : b, rim = ragged(R, u1 - u0, 0.5, 0.1, roof ? 0.5 : 0.85), pts = [[u0, -DEEP], ...rim.map(([s, e]) => [u0 + s, e]), [u1, -DEEP]];
    plate(k, pts, (u, e, t) => P(u, top - t, e), [0, 1, 0], roof ? 0.5 : 0.4, roof ? W.roof : DUSTY, { edge: CONC, o: { kind: roof ? TAR : PLASTER, rough: 0.95 }, clean: (j) => j === pts.length - 1 });
    for (let j = 0; j < 2; j++) { const u = u0 + 0.2 + R() * (u1 - u0 - 0.4), l = 0.5 + R() * 0.5, y = top - 0.2; face([P(u, y, 0.3), P(u + 0.06, y, 0.3), P(u + 0.1 + R() * 0.2, y - 0.25, 0.5 + l), P(u + 0.04, y - 0.25, 0.5 + l)], RUST, { rough: 0.7 }); }
  }
  // The outer walls end in a thick crooked edge.
  for (const [u, s] of [[u0, -1], [u1, 1]]) {
    if (Math.abs(Math.abs(u) - edge) > 0.1) continue;
    for (const [a, b, colour, kind] of [[0, F[1], W.shop, PLASTER], [F[1], H, W.wall, BRICK]]) {
      const rim = ragged(R, b - a, 0.5, 0.06, 0.85), pts = [[-0.02, a], ...rim.map(([y, e]) => [e, a + y]), [-0.02, b]];
      // (The near wall shows its street side, the far one its inside.)
      plate(k, pts, (e, y, t) => P(u - s * (s > 0 ? t : T - t), y, e), S, T, s > 0 ? colour : kind === BRICK ? "#8c6a58" : DUST, { edge: kind === BRICK ? "#9b6350" : CORE, o: { kind, rough: 0.92 }, clean: (j) => j === pts.length - 1 });
    }
  }
}
// Where a part came down. deep: how many of its neighbours are gone too (0
// to 8): the more, the higher it lies. Low enough to drive over.
function heap(k, q, size, W, seed, deep) {
  const R = dice(seed * 613 + 7), { x, z, w, d } = q, any = () => R() * 6.3, tall = 0.62 + deep * 0.07, X = size.w / 2, Z = size.d / 2, right = x + w / 2 > X - 0.1, front = z + d / 2 > Z - 0.1;
  const n = 8, ring = (r, y, wob) => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2, s = r * (0.86 + R() * 0.28); return [x + Math.sin(a) * w * s, y + R() * wob, z + Math.cos(a) * d * s]; }), rim = ring(0.72, 0.02, 0), top = ring(0.36, tall * 0.62, tall * 0.35);
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; k.quad([rim[i], rim[j], top[j], top[i]], i % 3 ? DUST : "#8a5b49", { rough: 1, kind: PLASTER, shade: [0.55, 0.55, 1, 1] }), k.poly([[x, tall, z], top[i], top[j]], [0, 1, 0], i % 2 ? DUST : "#9c8874", { rough: 1, kind: PLASTER }); }
  const spot = (r) => { const a = any(), s = Math.sqrt(R()) * r; return [x + Math.cos(a) * s * w * 0.62, Math.max(0.06, tall * (1 - s * 0.85)), z + Math.sin(a) * s * d * 0.62]; };
  // Large, middling, small: about one, four and nine.
  for (let i = 0; i < 1 + (deep > 5); i++) { const [a, b, c] = spot(0.7), s = 1.15 + R() * 0.6; lump(k, s, s * 0.5, s * 0.8, a, b, c, any(), R, i ? "#8a5344" : CONC, { top: i ? "#9d6b59" : DUSTY, tilt: 0.45, n: 7 }); }
  for (let i = 0; i < 4; i++) { const [a, b, c] = spot(1), s = 0.5 + R() * 0.4; lump(k, s * 1.2, s * 0.7, s, a, b + 0.05, c, any(), R, [CONC, "#8f4a38", "#955a48", CORE][i], { n: 5 }); }
  for (let i = 0; i < 9 && (k.fine || i < 5); i++) { const [a, b, c] = spot(1.25), s = 0.17 + R() * 0.2; lump(k, s * 1.7, s, s * 1.1, a, b, c, any(), R, ["#944a3a", "#74392d", CONC, "#a3654f", C.cream][(R() * 5) | 0], { n: 4 }); }
  // Walls and floors that came down in one piece.
  { const [a, b, c] = spot(0.8); slab(k, 1.5 + R() * 0.7, 1.1 + R() * 0.5, 0.3, a, b + 0.24, c, -0.85 - R() * 0.5, R() * 1.2 - 0.3, R() * 0.8 - 0.4, R, R() > 0.4 ? W.wall : W.dark, right && W.mural ? { rect: W.mural, crop: [R() * 0.7, 0.3 + R() * 0.45, 0.25, 0.18] } : {}); }
  if (seed % 2) { const [a, b, c] = spot(0.9); slab(k, 1.6 + R() * 0.6, 1.0, 0.28, a, b + 0.15, c, -1.35 + R() * 0.3, any(), R() * 0.5 - 0.25, R, DUSTY, { brick: false }); }
  { const [a, b, c] = spot(0.9), t = any(), l = 1.0 + R() * 0.6, y = b + 0.3; k.quad([[a, y, c], [a + 0.07, y, c + 0.05], [a + Math.cos(t) * l + 0.07, y + 0.45, c + Math.sin(t) * l + 0.05], [a + Math.cos(t) * l, y + 0.45, c + Math.sin(t) * l]], RUST, { rough: 0.7 }); }
  if (front && right && W.blade) k.quad(tipped(x + 0.5, tall + 0.3, z + 0.6, 1.1, 3.7, 0.75), C.ink, { rect: W.blade });
  if (front && !right && x < 0 && x > -1.5 && W.sign) k.quad(tipped(x, tall + 0.25, z + 0.7, 3.2, 0.95, -0.2), W.shop, { rect: W.sign, crop: [0.18, 0, 0.44, 1] });
}
// A sign lying on a heap, turned about.
function tipped(x, y, z, w, h, turn) { const c = Math.cos(turn), s = Math.sin(turn); return [[-w / 2, h / 2], [w / 2, h / 2], [w / 2, -h / 2], [-w / 2, -h / 2]].map(([a, b]) => [x + a * c + b * s, y - b * 0.12, z - a * s + b * c]); }
// Hit but standing: a crooked hole in the outer skin showing what is under
// it, cracks running from it, what fell out lying at its foot. Above the
// awnings, where the camera can see it.
function dent(k, q, size, W, hurt, seed) {
  const R = dice(seed * 331 + 5), sides = [q.z + q.d / 2 > size.d / 2 - 0.1 && ["z", q.x, q.w, size.d / 2, 1], q.x + q.w / 2 > size.w / 2 - 0.1 && ["x", q.z, q.d, size.w / 2, -1]].filter(Boolean);
  for (const [f, mid, w, at, s] of sides) {
    const P = (u, y, e) => (f === "z" ? [u, y, at + e] : [at + e, y, u]), N = f === "z" ? [0, 0, 1] : [1, 0, 0], u = mid + (R() - 0.5) * w * 0.25, y = W.floors[0] + 1 + R() * 0.7, r = 0.45 + hurt * 0.85;
    const shape = (m) => Array.from({ length: 9 }, (_, i) => { const a = (i / 9) * Math.PI * 2, l = r * m * (0.7 + R() * 0.5); return [u + Math.cos(a) * l, Math.max(0.1, y + Math.sin(a) * l * 1.15)]; });
    plate(k, shape(1.25), (a, b, t) => P(a, b, 0.33 - t), N, 0.03, CONC, { o: { kind: PLASTER } }), plate(k, shape(0.72), (a, b, t) => P(a, b, 0.36 - t), N, 0.02, "#35272a");
    for (let i = 0; i < 3 + hurt * 5; i++) { const a = R() * 6.3, c = P(u + Math.cos(a) * r * 0.95, y + Math.sin(a) * r, 0.3), m = 0.2 + R() * 0.25; lump(k, m * 1.5, m, m, ...c, R() * 6, R, R() > 0.5 ? W.wall : CONC, { n: 4 }); }
    for (let i = 0; i < 3 + hurt * 6; i++) { const m = 0.16 + R() * 0.3; lump(k, m * 1.5, m, m, ...P(u + (R() - 0.5) * 2.4, m * 0.4, 0.4 + R() * 1.1), R() * 6, R, [W.wall, W.dark, CONC][i % 3], { n: 4 }); }
    for (let i = 0; i < 3 + Math.round(hurt * 3); i++) {
      let a = (i / 5) * 6.3 + R(), U = u + Math.cos(a) * r, Y = y + Math.sin(a) * r;
      for (let j = 0, t = 0.1 + hurt * 0.08; j < 5; j++, t *= 0.78) {
        const l = 0.35 + R() * 0.4, V = U + Math.cos(a) * l, B = Math.max(0.1, Y + Math.sin(a) * l), sx = -Math.sin(a) * t * 0.5, sy = Math.cos(a) * t * 0.5, e = 0.2, c = [P(U - sx, Y - sy, e), P(V - sx, B - sy, e), P(V + sx, B + sy, e), P(U + sx, Y + sy, e)];
        k.quad(s > 0 ? c : [c[1], c[0], c[3], c[2]], INK, { rough: 1 }), (U = V), (Y = B), (a += (R() - 0.5) * 1.3);
      }
    }
  }
}
// cells: [{ c (the game's own: alive, hp, id, cleared), x, z, w, d }].
// only: the heaps of just these; skip: every heap but these.
export function ruin(cells, size, { wear = RECORDS_WEAR, only = null, skip = null, fine = true } = {}) {
  const k = new Kit(fine), near = (q, dx, dz) => cells.find((o) => Math.abs(o.x - q.x - dx * q.w) < 0.1 && Math.abs(o.z - q.z - dz * q.d) < 0.1), gone = (q, dx, dz) => near(q, dx, dz)?.c.alive === false;
  for (const q of only || cells) if (!q.c.alive && !q.c.cleared && !skip?.has(q)) heap(k, q, size, wear, q.c.id, [-1, 0, 1].flatMap((a) => [-1, 0, 1].map((b) => (a || b) && gone(q, a, b))).filter(Boolean).length);
  if (only) return k;
  for (const q of cells) {
    if (!q.c.alive) continue;
    const hurt = 1 - Math.max(0, q.c.hp) / 70;
    if (hurt > 0.02) dent(k, q, size, wear, hurt, q.c.id);
    // Neighbours in one line, all open on the same side, are one section.
    for (const [f, dx, dz] of [["x", 1, 0], ["z", 0, 1]]) {
      const open = (o) => o?.c.alive && gone(o, dx, dz);
      if (!open(q) || open(near(q, -dz, -dx))) continue;
      let last = q;
      for (let o = near(last, dz, dx); open(o); o = near(last, dz, dx)) last = o;
      f === "x" ? section(k, "x", q.z - q.d / 2, last.z + last.d / 2, q.x + q.w / 2, size, wear, q.c.id) : section(k, "z", q.x - q.w / 2, last.x + last.w / 2, q.z + q.d / 2, size, wear, q.c.id + 50);
    }
  }
  return k;
}
