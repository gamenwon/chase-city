// The city's own cars from one kit: a body and a cabin cut from flat planes,
// windows, wheels, lamps, bumpers, seats. A design (<id>/design.js) gives
// the lines, the colours and what is its own (kit). The player's cars' look:
// a stub of a bonnet, tall windows, small wheels. Modelling tool only.
// Metres, front is -z, wheels on y = 0.
import * as THREE from "three";
import { Sculpture, meshField, rmax, rmin, sdBox, mix, projector, strip, cut, softBox, lathe, tube, outline, at } from "../vehicles/sculpt.js";
import { BLACK, KIT, WELL, TYRE, CHROME, STEEL, HIDE, S, V3, prof, sect, plan, plane, solid, poly2, run, swellRound, swell, flat, box, M } from "../vehicles/planes.js";

const lines = (make, l) => l.slice(1).map((q, i) => make(...l[i], ...q));
export const hull = ({ prof: p = [], plan: l = [], sect: s = [], bottom, k = 0.045 }) => solid(k, ...lines(prof, p), ...lines(plan, l), ...lines(sect, s), plane([0, -1, 0], [0, bottom, 0]));
const seg = ([a0, b0, a1, b1]) => (b) => mix(a0, a1, (b - b0) / (b1 - b0));

// Steel wheel faces: "slots" (round holes), "five" (five spokes), "plain" (a deep dish).
function wheel({ r, width, face = "slots", rim = "rim", cap = CHROME, tread = 0 }) {
  const s = new Sculpture(), h = width / 2, on = (l) => l.map(([a, b]) => [a * r, b * h]);
  s.add(lathe(on([[0.62, -0.9], [0.9, -1], [0.975, -0.9], [1, -0.76], [1, -0.28], [0.965, -0.26], [0.965, -0.18], [1, -0.16], [1, 0.16], [0.965, 0.18], [0.965, 0.26], [1, 0.28], [1, 0.76], [0.975, 0.9], [0.9, 1], [0.78, 1], [0.74, 0.94], [0.71, 0.86]]), 36), TYRE, S.rubber);
  for (let i = 0; i < tread; i++) for (const e of [-1, 1]) { const a = ((i + (e > 0 ? 0.5 : 0)) / tread) * Math.PI * 2; s.add(at(softBox(h * 0.9, 0.05, ((Math.PI * 2) / tread) * r * 0.62, 0.012), e * h * 0.52, Math.cos(a) * r, Math.sin(a) * r, a), TYRE, S.rubber); }
  s.add(lathe(on([[0.71, 0.84], [0.725, 0.98], [0.695, 1.0], [0.67, 0.86], [0.64, 0.4], ...(face === "five" ? [[0.6, 0.1], [0.001, 0.1]] : [[0.6, 0.3], [0.52, 0.5], [0.34, 0.62], [0.26, 0.5], [0.001, 0.5]])]), 36), face === "five" ? KIT : rim, S.rim);
  if (face === "five") for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; s.add(at(at(softBox(h * 0.34, r * 0.56, r * 0.2, 0.012), 0, r * 0.37, 0, 0, 0, 0.12), h * 0.52, 0, 0, a), rim, S.rim); }
  else for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; s.add(at(lathe(on([[0.075, 0.4], [0.075, 0.6], [0.062, 0.615], [0.055, 0.55], [0.001, 0.55]]), 12), 0, Math.cos(a) * 0.47 * r, Math.sin(a) * 0.47 * r), WELL, S.well); }
  s.add(lathe(on([[0.25, 0.48], [0.25, 0.68], [0.22, 0.82], [0.13, 0.92], [0.001, 0.95]]), 22), cap, cap === CHROME ? S.chrome : S.rim);
  return s.geometry();
}

// o: { id, palette, body, cabin (hulls), side, screen, rear (the three glass
// planes, [a0, y0, a1, y1]), windows, wheels, flare, carve, zones, face,
// tail, trim, kit(s, h), low, bounds, lamps, seats, grille }
export function coach(o) {
  const lower = hull(o.body), cabin = hull({ k: 0.04, ...o.cabin }), W = o.wheels, sideX = seg(o.side), screenZ = seg(o.screen), rearZ = seg(o.rear), floor = o.floor ?? o.side[1] - 0.06;
  const arch = (w, g = 0) => { const R = w.r + 0.055 + g, p = [[w.z - R, -0.3]]; for (let i = 0; i <= 10; i++) { const a = Math.PI - (i / 10) * Math.PI; p.push([w.z + Math.cos(a) * R, w.r + 0.01 + Math.sin(a) * R]); } return [...p, [w.z + R, -0.3]]; };
  const arches = W.map((w) => ({ hole: poly2(arch(w), 0.02), lip: poly2(arch(w, o.flare?.wide ?? 0.055), 0.02), in: w.x - w.width / 2 - 0.09 }));
  const extra = o.solid || (() => 9), fx = o.flare?.x;
  const flares = (x, y, z) => { let d = 9; if (!fx) return d; for (const a of arches) { const p = a.lip(z, y); d = Math.min(d, rmax(rmax((p + (x - fx + 0.04)) * 0.7071, x - fx, 0.012), rmax(p, 0.5 - x, 0.01), 0.012)); } return rmax(d, (o.flare.y ?? 0.24) - y, 0.015); };
  const skin = (x, y, z) => Math.min(rmin(rmin(lower(x, y, z), flares(x, y, z), 0.02), cabin(x, y, z), 0.022), extra(x, y, z));
  const well = (x, y, z) => { let d = 9; for (const a of arches) d = Math.min(d, rmax(a.hole(z, y), a.in - x, 0.02)); return d; };
  const win = o.windows, F2 = (l) => (l || []).map((p) => poly2(p, 0.05)), fs = F2(win.side), ff = F2(win.screen), fr = F2(win.rear);
  const holes = (x, y, z) => {
    let d = 9;
    for (const f of fs) d = Math.min(d, Math.max(f(z, y), o.side[2] - 0.22 - x));
    for (const f of ff) d = Math.min(d, Math.max(f(x, y), z - o.screen[2] - 0.1));
    for (const f of fr) d = Math.min(d, Math.max(f(x, y), o.rear[0] - 0.1 - z));
    return Math.min(d, o.closed ? 9 : Math.min(Math.max(cabin(x, y, z) + 0.05, floor - y), sdBox(x, y, z, 0, floor - 0.1, ...(o.feet || [0.12]), o.side[0] - 0.2, 0.16, o.feet ? 0.4 : 0.7, 0.03)));
  };
  const CARVE = o.carve || [];
  const full = (x, y, z) => { let d = rmax(rmax(skin(x, y, z), -well(x, y, z), 0.01), -holes(x, y, z), 0.01); for (const b of CARVE) d = rmax(d, -sdBox(x, y, z, ...b), 0.008); return d; };
  const dark = (sx, y, z) => { const x = Math.abs(sx); let d = Math.min(holes(x, y, z) - 0.014, well(x, y, z) - 0.006, o.closed ? 9 : Math.max(cabin(x, y, z) + 0.03, floor + 0.04 - y)); for (const b of CARVE) d = Math.min(d, sdBox(x, y, z, ...b) - 0.006); return d; };
  const P = {
    right: projector(skin, [3, 0, 0], [0, 0, 1], [0, 1, 0], [-1, 0, 0]), left: projector(skin, [-3, 0, 0], [0, 0, -1], [0, 1, 0], [1, 0, 0]),
    front: projector(skin, [0, 0, -4], [1, 0, 0], [0, 1, 0], [0, 0, 1]), rear: projector(skin, [0, 0, 4], [1, 0, 0], [0, 1, 0], [0, 0, -1]), top: projector(skin, [0, 3.6, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0]),
  };
  const zb = o.body.prof, z0 = Math.min(...zb.map((p) => p[0])), z1 = Math.max(...zb.map((p) => p[0])), y1 = Math.max(...o.cabin.prof.map((p) => p[1])), x1 = Math.max(fx || 0, ...o.body.sect.map((p) => p[0]));
  const span = { x1: x1 + 0.05, y0: o.body.bottom - 0.03, y1: y1 + 0.05, z0: z0 - 0.05, z1: z1 + 0.05, ...o.span }, paint = o.gloss || [0.36, 0, 0.9, 0];
  // zones: [[slot, field]]: below zero, that slot instead of "paint".
  function dense() {
    const s = new Sculpture(), c = o.cell || 0.015, [inside, outside] = cut(meshField(full, { ...span, cell: [c, c, c] }), dark), parts = new Sculpture().add(inside, WELL, S.well);
    let rest = outside;
    for (const [slot, f, surf] of o.zones || []) { const [a, b] = cut(rest, f); if (a.index.count) parts.add(a, slot, surf || paint); rest = b; }
    if (rest.index.count) parts.add(rest, "paint", paint);
    s.parts.push(parts.geometry());
    return s;
  }
  const h = { P, S, M, box, at, run, strip, lathe, tube, V3, swell, swellRound, softBox, flat, outline, sideX, screenZ, rearZ, z0, z1, turn: (g, x, y, z) => at(at(g, 0, 0, 0, Math.PI), x, y, z) };
  h.line = (s, on, pts, w, color, surf, lift = 0.007, opt = on === "right" ? M : {}) => s.add(strip(P[on], run(pts, 0.05), w, { lift, round: lift * 0.4 }), color, surf, opt);
  h.seam = (s, on, pts, opt) => h.line(s, on, pts, 0.009, WELL, S.well, 0.003, opt);
  h.pipe = (s, pts, r, color, surf, opt = {}) => s.add(tube(pts.map((p) => V3(...p)), r, 8, Math.max(2, pts.length * 6)), color, surf, opt);
  // A round lamp, facing forward: bezel, lens.
  h.round = (s, x, y, z, r, opt = M, ring = CHROME) => { s.add(h.turn(lathe([[r + 0.012, -0.05], [r + 0.014, 0.02], [r - 0.004, 0.04], [r - 0.02, 0.034], [r - 0.026, 0.006], [0.001, 0.002]], 30, "z"), x, y, z), ring, ring === CHROME ? S.chrome : S.satin, opt), s.add(h.turn(lathe([[r - 0.024, 0.016], [r * 0.6, 0.036], [0.001, 0.052]], 26, "z"), x, y, z), 0xfff0c8, S.lens, opt); };
  h.square = (s, x, y, z, w, t, { ry = 0, color = 0xfff0c8, surf = S.lens, ring = KIT, opt = M } = {}) => { s.add(box(w + 0.05, t + 0.05, 0.06, x, y, z, 0.014, 0, ry), ring, ring === CHROME ? S.chrome : S.satin, opt), s.add(box(w, t, 0.05, x - Math.sin(ry) * 0.018, y, z - Math.sign(-z) * 0.018, 0.012, 0, ry), color, surf, opt); };
  function details() {
    const s = new Sculpture(), T = { ring: "chrome", ...o.trim }, chrome = T.ring === "chrome";
    const ring = (on, pts, opt) => { s.add(strip(P[on], swellRound(pts, 0.012), 0.038, { closed: true, lift: 0.006, round: 0.003 }), BLACK, S.kit, opt); if (chrome) s.add(strip(P[on], swellRound(pts, 0.036), 0.012, { closed: true, lift: 0.01, round: 0.004 }), CHROME, S.chrome, opt); };
    for (const p of win.side) ring("right", p, M);
    const both = (l) => (l.length && Math.min(...l[0].map((p) => p[0])) > 0 ? M : {});
    for (const p of win.screen) ring("front", p, both(win.screen));
    for (const p of win.rear || []) ring("rear", p, both(win.rear));
    for (const l of o.seams || []) h.seam(s, ...l);
    for (const w of W) { const l = arch(w, 0.03).slice(1, -1), low = o.flare?.y ?? o.body.bottom + 0.06; s.add(strip(P.right, run([[w.z - w.r - 0.085, low], ...l, [w.z + w.r + 0.085, low]], 0.04), 0.05, { lift: 0.008, round: 0.005 }), BLACK, S.kit, M); }
    // Mirrors.
    if (o.mirror) { const [x, y, z, w = 0.12, t = 0.17] = o.mirror; s.add(box(w, t, 0.09, x, y, z, 0.028), T.mirror || BLACK, S.satin, M), s.add(box(w - 0.03, t - 0.04, 0.01, x, y, z + 0.046, 0.003), CHROME, S.chrome, M), h.pipe(s, [[sideX(y) - 0.03, y - t * 0.3, z + 0.06], [x - w * 0.3, y - t * 0.3, z]], 0.013, BLACK, S.satin, M); }
    for (const [z, y] of o.handles || []) s.add(box(0.03, 0.028, 0.14, P.right(z, y, 0).p.x + 0.008, y, z, 0.008), chrome ? CHROME : BLACK, chrome ? S.chrome : S.satin, M);
    for (const p of win.screen) { const a = both(win.screen) === M ? [p[0][0] + 0.06, p[0][1] + 0.03] : null, y = p[0][1]; for (const x of a ? [a[0]] : [-0.42, 0.14]) s.add(strip(P.front, run([[x, y + 0.03], [x + 0.36, y + 0.13]], 0.06), 0.014, { lift: 0.03, round: 0.004 }), BLACK, S.kit, a ? M : {}); }
    if (o.grille) { // [y, half width, height, bars, z, colour]
      const [y, w, t, n, z, metal = "chrome"] = o.grille, c = metal === "chrome" ? CHROME : KIT, f = metal === "chrome" ? S.chrome : S.satin;
      s.add(box(w * 2 - 0.01, t - 0.01, 0.02, 0, y, z + 0.05, 0.004), WELL, S.well);
      for (let i = 0; i < n; i++) s.add(at(softBox(w * 2 - 0.03, 0.02, 0.045, 0.006), 0, y - t / 2 + (t * (i + 0.5)) / n, z + 0.012, -0.35), c, f);
      s.add(strip(P.front, swellRound([[-w, y - t / 2], [w, y - t / 2], [w, y + t / 2], [-w, y + t / 2]], 0.01), 0.026, { closed: true, lift: 0.012, round: 0.005 }), c, f);
    }
    for (const b of o.bumpers || []) s.add(box(...b.size, 0, b.y, b.z, b.r ?? 0.03), b.color ?? KIT, b.surf || S.satin); // (plain bars across)
    // Inside: floor of the cabin, two seats, a bench, dash and wheel.
    if (o.seats) {
      const { y, front: f, back: b, w: q = 0.32, color = HIDE, dash } = o.seats;
      for (const x of [-q, q]) s.add(box(0.42, 0.12, 0.4, x, y, f - 0.18, 0.035, -0.08), color, S.hide), s.add(box(0.42, 0.56, 0.11, x, y + 0.29, f, 0.04, 0.16), color, S.hide), s.add(box(0.24, 0.13, 0.08, x, y + 0.64, f + 0.06, 0.03, 0.16), color, S.hide);
      if (b) s.add(box(q * 3.8, 0.42, 0.14, 0, y + 0.24, b, 0.04, 0.16), color, S.hide);
      s.add(box(sideX(o.side[1]) * 1.6, 0.12, 0.2, 0, y + 0.18, dash, 0.03), BLACK, S.kit);
      const rim = new THREE.TorusGeometry(0.13, 0.013, 6, 24);
      rim.deleteAttribute("uv"), s.add(at(rim, -q, y + 0.3, dash + 0.2, -0.5), BLACK, S.satin), s.add(box(0.24, 0.022, 0.012, -q, y + 0.3, dash + 0.2, 0.004, -0.5), STEEL, S.steel);
    }
    o.kit?.(s, h);
    return s;
  }
  function glass() {
    const s = new Sculpture(), c = 0xffffff, g = 0.02, d = 0.022, [a, b, e] = [o.side, o.screen, o.rear], opt = (l) => (Math.min(...l[0].map((p) => p[0])) > 0 ? M : {});
    for (const p of win.side) s.add(flat(swell(p, g), (z, y) => [sideX(y) - d, y, z], [a[3] - a[1], a[0] - a[2], 0]), c, S.glass, M);
    for (const p of win.screen) s.add(flat(swell(p, g), (x, y) => [x, y, screenZ(y) + d], [0, b[2] - b[0], b[1] - b[3]]), c, S.glass, opt(win.screen));
    for (const p of win.rear || []) s.add(flat(swell(p, g), (x, y) => [x, y, rearZ(y) - d], [0, e[2] - e[0], e[1] - e[3]]), c, S.glass, opt(win.rear));
    if (!s.parts.length) s.add(box(0.05, 0.05, 0.05, 0, (o.side[1] + o.side[3]) / 2, 0, 0.01), c, S.glass); // (no windows: a speck inside, never seen)
    return s.geometry();
  }
  return {
    id: o.id, palette: o.palette, age: 0, bounds: o.bounds, budget: { panels: [9000, 0.0015], parts: [13000, 0.001], wheel: [1500, 0.0015], ...o.budget },
    high() {
      const wheels = W.map((w) => ({ x: w.x, y: w.r, z: w.z, geometry: wheel(w) }));
      return { dense: dense().occlude(full).parts, exact: details().occlude(full).geometry(), glass: glass(), wheels, lamps: o.lamps, plate: { rear: o.plate } };
    },
    low(fine) {
      const mirror = o.mirror && [{ at: o.mirror.slice(0, 3), size: [o.mirror[3] ?? 0.12, o.mirror[4] ?? 0.17, 0.09], color: "dark" }, { at: [(o.mirror[0] + sideX(o.mirror[1])) / 2, o.mirror[1] - 0.04, o.mirror[2] + 0.02], size: [0.14, 0.03, 0.03], color: "dark" }];
      return {
        shell: meshField((x, y, z) => rmax(skin(x, y, z), -well(x, y, z), 0.004), { ...span, cell: [0.02, 0.02, 0.02] }),
        parts: [...(mirror || []), ...(o.bumpers || []).map((b) => ({ at: [0, b.y, b.z], size: b.size })), ...(o.low?.(fine) || [])],
        hidden: (x, y, z) => well(Math.abs(x), y, z) < 0.012 && Math.abs(x) < x1 - 0.05,
        wheel: { r: W[0].r, width: W[0].width, front: 0.72 }, axles: W.map((w) => ({ x: w.x, y: w.r, z: w.z })), lamps: o.lamps, ...(o.beacons && { beacons: o.beacons }),
      };
    },
  };
}
