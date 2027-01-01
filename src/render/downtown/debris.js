// The shared pieces of everything broken in the new DOWNTOWN: a plate with a
// ragged edge and real thickness (walls, floors, roofs) and an irregular
// lump (concrete, brick). Any building's ruin is put together from these.
import * as THREE from "three";
import { BRICK, PLASTER } from "./kit.js";

export const dice = (s) => () => ((s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0) / 4294967296);
export const CONC = "#aaa294", CORE = "#8d8478", DUSTY = "#b3a48f";
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1);
const cross = (a, b, c) => { const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n) || 1; return n.map((v) => v / l); };
// (The camera never turns: what faces away from it is left out.)
const seen = (n) => n[0] * 0.5 + n[1] + n[2] * 0.8 > -0.05;
// A flat face, whichever way round its corners come; out: which way it looks.
function face(k, p, out, colour, o) {
  let n = cross(p[0], p[1], p[2]);
  if (n[0] * out[0] + n[1] * out[1] + n[2] * out[2] < 0) (p = [...p].reverse()), (n = n.map((v) => -v));
  if (seen(n)) k.poly(p, n, colour, o);
}
// pts: its outline [[u, v]…]; at(u, v, w): where that is, w from its front
// (0) to its back (thick); front: the way its front looks; edge: colour of
// the broken thickness; clean: outline sides not to draw (index).
export function plate(k, pts, at, front, thick, colour, { edge = CORE, o = {}, clean = () => false } = {}) {
  const P = pts.map(([u, v]) => at(u, v, 0)), B = pts.map(([u, v]) => at(u, v, thick));
  const tri = THREE.ShapeUtils.triangulateShape(pts.map(([x, y]) => new THREE.Vector2(x, y)), []);
  for (const t of tri) face(k, t.map((i) => P[i]), front, colour, o);
  const area = THREE.ShapeUtils.area(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  pts.forEach((a, i) => {
    if (clean(i)) return;
    const j = (i + 1) % pts.length, b = pts[j], s = Math.sign(area), du = (b[1] - a[1]) * s, dv = -(b[0] - a[0]) * s;
    const q = at(a[0] + du, a[1] + dv, 0), out = q.map((v, n) => v - P[i][n]);
    face(k, [P[i], P[j], B[j], B[i]], out, edge, { rough: 0.95, kind: PLASTER, shade: i % 2 ? 0.92 : 0.74 });
  });
}
// An edge that runs from (u0, v0) to (u1, v1) broken: how far it sticks out
// at each step, `lo`..`hi` metres, never the same step twice.
export function ragged(R, len, step, lo, hi) {
  const out = [];
  for (let s = 0; s < len; s += step * (0.6 + R() * 0.9)) out.push([s, lo + (hi - lo) * R() ** 1.5]);
  out.push([len, lo + (hi - lo) * R() * 0.6]);
  return out;
}
// A lump of w x h x d round a point: a crooked outline, chamfered above.
export function lump(k, w, h, d, x, y, z, turn, R, colour, { top = colour, tilt = 0.5, n = 6, o = {} } = {}) {
  M.compose(V.set(x, y, z), Q.setFromEuler(E.set((R() - 0.5) * tilt * 2, turn, (R() - 0.5) * tilt * 2)), ONE);
  const ring = (y, s) => Array.from({ length: n }, (_, i) => { const a = ((i + (R() - 0.5) * 0.55) / n) * Math.PI * 2, r = s * (0.82 + R() * 0.3); return V.set(Math.cos(a) * w * 0.5 * r, y + (R() - 0.5) * h * 0.18, Math.sin(a) * d * 0.5 * r).applyMatrix4(M).toArray(); });
  const lo = ring(-h * 0.5, 1), hi = ring(h * 0.34, 0.96), cap = V.set((R() - 0.5) * w * 0.2, h * 0.52, (R() - 0.5) * d * 0.2).applyMatrix4(M).toArray();
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, out = lo[i].map((v, a) => (v + lo[j][a] + hi[i][a] + hi[j][a]) / 4 - [x, y, z][a]), up = hi[i].map((v, a) => (v + hi[j][a] + cap[a]) / 3 - [x, y, z][a]);
    face(k, [lo[i], lo[j], hi[j]], out, colour, { rough: 0.95, kind: PLASTER, ...o, shade: 0.66 }), face(k, [lo[i], hi[j], hi[i]], out, colour, { rough: 0.95, kind: PLASTER, ...o, shade: 0.8 });
    face(k, [hi[i], hi[j], cap], up, top, { rough: 0.95, kind: PLASTER, ...o });
  }
}
// A slab of wall that came down whole: paint on its face, thickness round it.
export function slab(k, w, h, thick, x, y, z, rx, ry, rz, R, colour, { rect = null, crop = null, brick = true } = {}) {
  M.compose(V.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz)), ONE);
  const m = M.clone(), at = (u, v, t) => new THREE.Vector3(u, v, -t).applyMatrix4(m).toArray(), front = new THREE.Vector3(0, 0, 1).transformDirection(m).toArray();
  const pts = []; // (corners knocked off, sides crooked)
  for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const i = 0.12 + R() * 0.3, j = 0.12 + R() * 0.3, f = a * b > 0; const p = [a * (w / 2) * (1 - (f ? i : 0.04)), b * (h / 2) * (1 - (f ? 0.04 : j))], q = [a * (w / 2) * (1 - (f ? 0.04 : i)), b * (h / 2) * (1 - (f ? j : 0.04))]; pts.push(p, q); }
  plate(k, pts, at, front, thick, colour, { edge: brick ? "#9a5b45" : CORE, o: { kind: brick ? BRICK : PLASTER, rough: 0.92 } });
  if (rect) { const s = 0.3; k.quad([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => at(a * w * s, b * h * s, -0.012)), colour, { rect, crop, kind: brick ? BRICK : PLASTER }); }
}
