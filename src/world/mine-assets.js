// DESERT MINE: the western mining settlement on the terrain from
// world/mine-terrain.js.
//
//   upper level   the town: false-front shops, a saloon, a hotel, a bank,
//                 cabins along the main street and the road north; the
//                 market on the square (stalls); the water tower and a
//                 lookout tower; the headframe yard (headframe, ore carts,
//                 the powder shed); the railway behind the town
//   lower level   excavation yards (ore heaps, carts, tools, crates), the
//                 timber warehouses with rust roofs, the ore mill at the
//                 cliff foot, the powder depot (magazines, powder crates,
//                 kegs, explosive carts), the railway across the dry wash,
//                 the ore conveyor up the cliff
//   everywhere    saguaros, sandstone rocks, fences, crates, barrels, signs
// Every building stands on a level pad (baseY), every loose thing at the
// ground's height. Nothing on a road, a chute, the crack, an adit mouth or
// a railway; the gates and the ramps stay clear.
import { mulberry32 } from "./citygen.js";
import { G, GN, LEVEL, fieldAt, resample, withLengths, at, WASHES } from "./mine-terrain.js";

const SIZES = {
  shop: { w: [7, 9.5], d: [10, 12], h: [4.6, 5.6] },
  saloon: { w: [10, 12], d: [12, 14], h: [7, 7.6] },
  hotel: { w: [11, 13], d: [11, 13], h: [7.4, 8.2] },
  bank: { w: [8, 9], d: [10, 11], h: [5.4, 6] },
  house: { w: [6.5, 8], d: [7, 8.5], h: [3.4, 4] },
  warehouse: { w: [12, 18], d: [10, 13], h: [6, 7.5] },
  mill: { w: [14, 16], d: [12, 14], h: [9, 10] },
};
const TOWN = ["shop", "saloon", "shop", "house", "bank", "shop", "hotel", "shop", "house", "shop", "house", "shop"];

export function placeMineAssets(T, ctx) {
  const { grid, base, roadMask, kindMap, byName, edges, tunnels, steep, slots, exits, sideOf } = T;
  const R = mulberry32((ctx.seed ^ 0xa55e7) >>> 0);
  const H = (x, z) => fieldAt(grid, x, z);
  const idx = (x, z) => {
    const c = Math.floor(x + G), r = Math.floor(z + G);
    return c < 0 || r < 0 || c >= GN || r >= GN ? -1 : r * GN + c;
  };
  // ---- keep-outs: the mini's and the monster's ways, the gates, the
  // railways and the conveyor (their own corridors).
  const keep = [];
  const keepSeg = (a, b, rad) => keep.push({ a, b, rad });
  for (const t of tunnels) for (const p of [t.a, t.b]) keepSeg(p, { x: p.x + p.nx * 9, z: p.z + p.nz * 9 }, 4.5);
  for (const q of steep) keepSeg({ x: q.a.x - q.ux * 5, z: q.a.z - q.uz * 5 }, { x: q.b.x + q.ux * 5, z: q.b.z + q.uz * 5 }, 5.5);
  for (const q of slots) keepSeg({ x: q.a.x, z: q.a.z - 5 }, { x: q.c.x, z: q.c.z + 5 }, 4);
  for (const e of exits) keepSeg(e.anchor, { x: e.anchor.x - e.dx * 18, z: e.anchor.z - e.dz * 18 }, 9);
  // (The start: nothing breakable or explosive where the run begins, nor
  // where the police come in behind it.)
  keepSeg({ x: byName.S.x, z: byName.S.z + 2 }, { x: byName.S.x, z: byName.S.z - 14 }, 12);
  const segDist = (p, a, b) => {
    const L2 = (b.x - a.x) ** 2 + (b.z - a.z) ** 2 || 1;
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.z - a.z) * (b.z - a.z)) / L2));
    return Math.hypot(p.x - a.x - (b.x - a.x) * t, p.z - a.z - (b.z - a.z) * t);
  };
  // ---- railways (on the ground; short trestles over the dry washes) and
  // the ore conveyor up the cliff: their lines first, so nothing is built
  // on them.
  const railways = [];
  const railLine = (pts, name) => {
    const P = resample(pts.map(([x, z]) => ({ x, z })), 2);
    const line = { name, pts: P.map((p) => ({ x: p.x, z: p.z, ground: H(p.x, p.z) })) };
    // The rail level: the ground, but across a dip (a wash) held level
    // between its two rims (a trestle there).
    const g = line.pts.map((p) => p.ground);
    // (Where it crosses a road: at grade, a level crossing.)
    const onRoad = line.pts.map((p) => {
      for (const [dx, dz] of [[0, 0], [2.5, 0], [-2.5, 0], [0, 2.5], [0, -2.5]]) {
        const i = idx(p.x + dx, p.z + dz);
        if (i >= 0 && (roadMask[i] === 1 || roadMask[i] === 3)) return true;
      }
      return false;
    });
    const y = g.slice();
    for (let k = 0; k < g.length; k++) {
      if (onRoad[k]) continue;
      // (Highest ground within 22 m both sides: bridge between them.)
      let lo = g[k], hi = g[k];
      for (let j = Math.max(0, k - 11); j < k; j++) lo = Math.max(lo, g[j]);
      for (let j = k + 1; j <= Math.min(g.length - 1, k + 11); j++) hi = Math.max(hi, g[j]);
      y[k] = Math.max(g[k], Math.min(lo, hi) - 0.2);
    }
    // (Smooth the rail level a little.)
    for (let pass = 0; pass < 3; pass++) for (let k = 1; k < y.length - 1; k++) if (!onRoad[k]) y[k] = Math.max(g[k], (y[k - 1] + 2 * y[k] + y[k + 1]) / 4);
    line.crossings = onRoad.filter(Boolean).length;
    line.pts.forEach((p, k) => (p.y = y[k] + 0.15));
    // Trestle spans: where the rails run more than 1.1 m over the ground.
    line.spans = [];
    let s0 = -1;
    for (let k = 0; k <= line.pts.length; k++) {
      const high = k < line.pts.length && line.pts[k].y - line.pts[k].ground > 1.1;
      if (high && s0 < 0) s0 = k;
      if (!high && s0 >= 0) {
        line.spans.push({ k0: Math.max(0, s0 - 1), k1: Math.min(line.pts.length - 1, k) });
        s0 = -1;
      }
    }
    railways.push(line);
    for (let k = 1; k < line.pts.length; k++) keepSeg(line.pts[k - 1], line.pts[k], 2.6);
    return line;
  };
  // (Upper: behind the north side of the main street from the headframe
  // yard west across the small wash. Lower: from the west excavation yard
  // across the big wash to the start yard and on to the east yard.)
  const T4 = byName.T4, W = byName.W, S = byName.S, E = byName.E;
  railLine([[T4.x + 12, T4.z - 16], [T4.x - 8, -86], [-6, -88], [-26, -90], [-52, -88], [-72, -84]], "town");
  railLine([[-78, 60], [-58, 64], [-36, 72], [-14, 94], [S.x + 18, 95], [E.x + 8, 93], [E.x + 22, E.z + 18]], "pit");
  // The conveyor: from the mill's yard below up over the cliff edge.
  const conveyor = (() => {
    // (Where the cliff is clear of roads, the chutes and the adits a good
    // way either side: the first such place along it.)
    const segDist2 = segDist;
    let best = null;
    for (const [si, t] of [[3, 0.6], [3, 0.75], [12, 0.25], [3, 0.45], [10, 0.1], [11, 0.15], [12, 0.6], [2, 0.5], [0, 0.6], [0, 0.4]]) {
      const seg = T.segs[si];
      const px = seg.a.x + (seg.b.x - seg.a.x) * t, pz = seg.a.z + (seg.b.z - seg.a.z) * t, L = Math.hypot(seg.b.x - seg.a.x, seg.b.z - seg.a.z);
      let nx = -(seg.b.z - seg.a.z) / L, nz = (seg.b.x - seg.a.x) / L;
      if (H(px + nx * 10, pz + nz * 10) < H(px - nx * 10, pz - nz * 10)) (nx = -nx), (nz = -nz);
      const lo = { x: px - nx * 15, z: pz - nz * 15 }, hi = { x: px + nx * 6.5, z: pz + nz * 6.5 };
      let ok = true;
      for (let u = 0; u <= 1 && ok; u += 0.04)
        for (const o of [-3, 0, 3]) {
          const i = idx(lo.x + (hi.x - lo.x) * u - nz * o, lo.z + (hi.z - lo.z) * u + nx * o);
          if (i < 0 || roadMask[i] === 1 || roadMask[i] === 3 || kindMap[i] >= 7) {
            if (ok && globalThis.__conv) globalThis.__conv.push([si, t, "road", (lo.x + (hi.x - lo.x) * u).toFixed(0), (lo.z + (hi.z - lo.z) * u).toFixed(0), roadMask[i], kindMap[i]]);
            ok = false;
          }
        }
      if (ok && globalThis.__conv && keep.some((k) => segDist2(lo, k.a, k.b) < k.rad + 1 || segDist2(hi, k.a, k.b) < k.rad + 1)) globalThis.__conv.push([si, t, "keep"]);
      if (ok && keep.some((k) => segDist2(lo, k.a, k.b) < k.rad + 1 || segDist2(hi, k.a, k.b) < k.rad + 1)) ok = false;
      if (ok) {
        best = { lo, hi, nx, nz };
        break;
      }
    }
    if (!best) return { pts: [], bents: [] };
    const { lo, hi, nx, nz } = best;
    const yLo = H(lo.x, lo.z) + 2.2, yHi = H(hi.x, hi.z) + 3.2;
    const n = 9, pts = [];
    for (let k = 0; k <= n; k++) {
      const u = k / n, x = lo.x + (hi.x - lo.x) * u, z = lo.z + (hi.z - lo.z) * u;
      pts.push({ x, z, y: yLo + (yHi - yLo) * u, ground: H(x, z) });
    }
    keepSeg(lo, hi, 4);
    return { pts, ux: nx, uz: nz };
  })();
  const blocked = (x, z, pad) => keep.some((k) => segDist({ x, z }, k.a, k.b) < k.rad + pad);
  // ---- buildings: along the roads, fronts to the street, on level pads.
  const buildings = [];
  const why = (globalThis.__mineWhy ||= {});
  let cur = null;
  const no = (k) => ((why[k] = (why[k] || 0) + 1), globalThis.__mineAll?.push([k, ...(cur || [])]), null);
  const fits = (x0, x1, z0, z1, lvl) => {
    cur = [x0.toFixed(0), x1.toFixed(0), z0.toFixed(0), z1.toFixed(0)];
    if (Math.max(Math.abs(x0), Math.abs(x1), Math.abs(z0), Math.abs(z1)) > 95) return no("edge");
    let lo = Infinity, hi = -Infinity;
    for (let z = z0 - 0.8; z <= z1 + 0.8; z += 1)
      for (let x = x0 - 0.8; x <= x1 + 0.8; x += 1) {
        const i = idx(x, z);
        if (i < 0) return no("out");
        const inner = x >= x0 && x <= x1 && z >= z0 && z <= z1;
        if (roadMask[i] === 1 || roadMask[i] === 3 || (inner && roadMask[i] === 2) || kindMap[i] >= 7) {
          if (globalThis.__mineTrace) globalThis.__mineTrace.push([x0, x1, z0, z1, x, z, roadMask[i]]);
          return no("road" + roadMask[i] + "k" + kindMap[i]);
        }
        if (sideOf[i] !== lvl) return no("side");
        const h = base[i];
        lo = Math.min(lo, h);
        hi = Math.max(hi, h);
      }
    if (hi - lo > 1.6) return no("slope");
    for (const b of buildings) {
      const gx = Math.max(b.x - b.w / 2 - x1, x0 - b.x - b.w / 2), gz = Math.max(b.z - b.d / 2 - z1, z0 - b.z - b.d / 2);
      // (Touching, or a real gap: never a slot a car wedges into.)
      // (Gaps under half a metre (no car gets in) or over 2.8 m.)
      const gap = Math.max(gx, gz);
      if (gap < -0.01 || (gap > 0.6 && gap < 2.4)) return no("gap");
    }
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    if (blocked(cx, cz, Math.max(x1 - x0, z1 - z0) / 2)) return no("keep");
    return { lo, hi };
  };
  const along = (e, plan, opts = {}) => {
    // Walk a road; at each side try the next building of the plan.
    const P = withLengths(e.pts), lvl = byName[e.names[0]].lvl === "u" ? 1 : -1;
    let k = 0;
    for (const sd of [-1, 1]) {
      let s = opts.from ?? 10;
      while (s < P.total - (opts.to ?? 10) && k < plan.length * 3) {
        const q = at(P, s);
        const axisX = Math.abs(q.dx) >= Math.abs(q.dz);
        if (Math.abs(axisX ? q.dz : q.dx) > 0.55) {
          no("bend");
          s += 3;
          continue;
        }
        const kind = plan[k % plan.length], z = SIZES[kind];
        const fw = z.w[0] + R() * (z.w[1] - z.w[0]), dd = z.d[0] + R() * (z.d[1] - z.d[0]), hh = z.h[0] + R() * (z.h[1] - z.h[0]);
        // The building's own axes: its width along the road.
        const nx = -q.dz * sd, nz = q.dx * sd;
        const w = axisX ? fw : dd, d = axisX ? dd : fw;
        // (Set back a little further where the road bends toward it.)
        let f = null, cx = 0, cz = 0;
        for (const extra of [0, 1.3, 2.6, 3.9]) {
          const off = e.width / 2 + 1.6 + extra + dd / 2;
          cx = q.x + nx * off;
          cz = q.z + nz * off;
          // (Squared to the axes: the building's own street line.)
          if (axisX) cx = q.x;
          else cz = q.z;
          f = fits(cx - w / 2, cx + w / 2, cz - d / 2, cz + d / 2, lvl);
          if (f) break;
        }
        if (!f) {
          s += 2.5;
          continue;
        }
        // Front: the face toward the road.
        const front = axisX ? (nz > 0 ? 1 : 0) : nx > 0 ? 3 : 2;
        const b = { x: cx, z: cz, w, d, h: Math.round(hh * 2) / 2, baseY: Math.round((f.hi + 0.05) * 20) / 20, style: "western", wkind: kind, front, warehouse: kind === "warehouse" || kind === "mill", district: kind === "warehouse" || kind === "mill" ? "industrial" : "residential", color: Math.floor(R() * 6), level: lvl > 0 ? "upper" : "lower" };
        b.street = [front === 0, front === 1, front === 2, front === 3];
        buildings.push(b);
        k++;
        // (Shops side by side; now and then a gap: an alley, a lot.)
        s += fw + (R() < 0.25 ? 4 + R() * 4 : 0.25);
      }
    }
  };
  const edge = (a, b) => edges.find((e) => (e.names[0] === a && e.names[1] === b) || (e.names[0] === b && e.names[1] === a));
  // The town: the main street (shops, the saloon, the hotel, the bank),
  // cabins on the roads off it.
  const town = [edge("T1", "T2"), edge("T2", "T3"), edge("T3", "T4")];
  let rot = 0;
  for (const e of town) along(e, TOWN.slice(rot).concat(TOWN.slice(0, rot)), { from: 12, to: 12 }), (rot += 3);
  along(edge("GW", "T1"), ["house", "shop", "house"], { from: 22, to: 10 });
  along(edge("T2", "GN"), ["house", "shop", "house", "house"], { from: 14, to: 26 });
  along(edge("T4", "GE"), ["warehouse", "house"], { from: 14, to: 24 });
  along(edge("RW", "RC"), ["house", "shop", "house"], { from: 10, to: 10 });
  along(edge("RC", "T3"), ["house", "shop", "house"], { from: 10, to: 10 });
  along(edge("T1", "RW"), ["house", "house"], { from: 10, to: 10 });
  along(edge("T1", "WS1"), ["house", "warehouse"], { from: 10, to: 10 });
  along(edge("WS1", "WS2"), ["house", "house"], { from: 8, to: 8 });
  along(edge("T4", "RE"), ["house", "warehouse"], { from: 10, to: 10 });
  // (A second pass on the main street with small fronts: fills the gaps.)
  for (const e of town) along(e, ["house", "shop"], { from: 8, to: 8 });
  // Below: warehouses round the yards, the ore mill at the cliff foot,
  // miners' cabins on the west.
  along(edge("SW", "S"), ["warehouse", "house", "warehouse"], { from: 12, to: 14 });
  along(edge("S", "SE"), ["warehouse", "warehouse"], { from: 14, to: 12 });
  along(edge("SE", "E"), ["warehouse", "house"], { from: 10, to: 12 });
  along(edge("C", "E"), ["warehouse", "house", "warehouse"], { from: 12, to: 12 });
  along(edge("W", "C"), ["house", "house", "warehouse"], { from: 10, to: 12 });
  along(edge("C", "NE"), ["mill", "warehouse"], { from: 10, to: 10 });
  along(edge("NE", "E"), ["warehouse"], { from: 8, to: 8 });
  along(edge("W", "SW"), ["house", "warehouse", "house"], { from: 8, to: 8 });
  for (const [a, b2] of [["SW", "S"], ["S", "SE"], ["C", "E"], ["W", "C"], ["SE", "E"]]) along(edge(a, b2), ["house", "warehouse"], { from: 8, to: 8 });
  // Round the yards: warehouses and sheds facing into them.
  for (const [name, plan] of [["E", ["warehouse", "warehouse", "house"]], ["S", ["warehouse", "house", "warehouse"]], ["W", ["house", "warehouse"]], ["NE", ["warehouse"]], ["T4", ["warehouse", "house"]], ["T2", ["shop", "hotel", "shop"]]]) {
    const q = T.areas.find((a2) => a2.name === name);
    if (!q) continue;
    const lvl = q.lvl === "u" ? 1 : -1;
    let k = 0;
    for (let a = R() * 6.28, n2 = 0; n2 < 16 && k < plan.length; n2++, a += 0.39) {
      const kind = plan[k], z2 = SIZES[kind];
      const fw = z2.w[0] + R() * (z2.w[1] - z2.w[0]), dd = z2.d[0] + R() * (z2.d[1] - z2.d[0]), hh = z2.h[0] + R() * (z2.h[1] - z2.h[0]);
      const ux = Math.cos(a), uz = Math.sin(a), axisX = Math.abs(uz) >= Math.abs(ux); // (front faces the yard)
      const off = q.r * 1.12 + 1.5 + dd / 2, cx = q.x + ux * off, cz = q.z + uz * off;
      const w = axisX ? fw : dd, d = axisX ? dd : fw;
      const f = fits(cx - w / 2, cx + w / 2, cz - d / 2, cz + d / 2, lvl);
      if (!f) continue;
      const front = axisX ? (uz > 0 ? 1 : 0) : ux > 0 ? 3 : 2;
      const b = { x: cx, z: cz, w, d, h: Math.round(hh * 2) / 2, baseY: Math.round((f.hi + 0.05) * 20) / 20, style: "western", wkind: kind, front, warehouse: kind === "warehouse" || kind === "mill", district: kind === "warehouse" ? "industrial" : "residential", color: Math.floor(R() * 6), level: lvl > 0 ? "upper" : "lower" };
      b.street = [front === 0, front === 1, front === 2, front === 3];
      buildings.push(b);
      k++;
    }
  }
  // Level pads: the ground under each building at its base.
  for (const b of buildings)
    for (let z = b.z - b.d / 2 - 0.5; z <= b.z + b.d / 2 + 0.5; z += 1)
      for (let x = b.x - b.w / 2 - 0.5; x <= b.x + b.w / 2 + 0.5; x += 1) {
        const i = idx(x, z);
        if (i < 0 || roadMask[i] === 1 || roadMask[i] === 3) continue;
        grid[i] = Math.max(grid[i], b.baseY - 0.05);
      }
  const solidBox = (b) => ({ x: b.x, z: b.z, w: b.w, d: b.d });
  // ---- loose things and the explosive kit (at the ground's height).
  const occupied = buildings.map(solidBox);
  const free = (x, z, r, lvl = 0) => {
    const i = idx(x, z);
    if (i < 0 || Math.abs(x) > 96 || Math.abs(z) > 96) return false;
    for (let dz = -r; dz <= r; dz += Math.max(0.5, r)) for (let dx = -r; dx <= r; dx += Math.max(0.5, r)) {
      const j = idx(x + dx, z + dz);
      if (j < 0 || roadMask[j] === 1 || kindMap[j] >= 7) return false;
      if (lvl && sideOf[j] !== lvl) return false;
    }
    if (blocked(x, z, r)) return false;
    // (Flat enough to stand on.)
    if (Math.abs(H(x + r, z) - H(x - r, z)) > 0.9 || Math.abs(H(x, z + r) - H(x, z - r)) > 0.9) return false;
    return !occupied.some((q) => Math.abs(q.x - x) < q.w / 2 + r + 0.3 && Math.abs(q.z - z) < q.d / 2 + r + 0.3);
  };
  const kit = { kind: "cargo", items: [], flyers: [], vehicles: [], solids: [], containers: [] };
  const hz = { kind: "hazards", items: [], flyers: [], vehicles: [], solids: [], hazards: [], deck: "M" };
  const FL = (kind, x, z, ry = 0, extra = {}) => kit.flyers.push({ kind, x, z, y: H(x, z) + 0.05, ry, ...extra });
  const FOOT = { magazine: [6.8, 3.0], powder: [6.1, 2.5], cart: [2.4, 1.6], oreCart: [2.4, 1.6] };
  const HZ = (type, x, z, ry = 0) => {
    const fp = FOOT[type];
    if (fp) {
      const al = Math.abs(Math.sin(ry)) > 0.5, box = { x, z, w: al ? fp[1] : fp[0], d: al ? fp[0] : fp[1] };
      if (!free(x, z, Math.max(box.w, box.d) / 2)) return false;
      hz.solids.push({ ...box, kind: "hazard", hazard: type, ship: "M" });
      occupied.push(box);
    } else if (!free(x, z, 0.9)) return false;
    hz.hazards.push({ id: hz.hazards.length, type, x, z, y: H(x, z) + 0.05, ry, ship: "M" });
    return true;
  };
  const cluster = (x, z, ry, k) => {
    if (!free(x, z, 1.2)) return false;
    const c = Math.cos(ry), sn = Math.sin(ry), P = (u, v) => [x + u * c + v * sn, z - u * sn + v * c];
    switch (k % 7) {
      case 0: for (const [u, v] of [[-0.5, 0], [0.4, -0.4], [0.4, 0.45]]) FL("barrel", ...P(u, v), R() * 3); break;
      case 1: {
        FL("woodCrate", ...P(-0.55, 0), ry);
        FL("woodCrate", ...P(0.55, 0), ry + 0.1);
        const [tx, tz] = P(0, 0);
        kit.flyers.push({ kind: "woodCrate", x: tx, z: tz, y: H(tx, tz) + 1.05, ry: ry + 0.3 });
        break;
      }
      case 2: FL("woodRail", ...P(-1.2, 0), ry); FL("woodRail", ...P(1.2, 0), ry); break;
      case 3: FL("ropeCoil", ...P(-0.6, 0)); FL("barrel", ...P(0.5, 0.2)); FL("woodCrate", ...P(0.4, -0.9), ry); break;
      case 4: FL("woodSign", ...P(0, 0), ry); FL("barrel", ...P(0.9, 0.3)); break;
      case 5: FL("sandRock", ...P(0, 0), R() * 6); FL("sandRock", ...P(0.9, 0.5), R() * 6, { s: 0.7 }); break;
      default: FL("pipe", ...P(0, 0), ry); FL("woodCrate", ...P(0, 1.3), ry);
    }
    occupied.push({ x, z, w: 2.6, d: 2.6 });
    return true;
  };
  // Along the town's boardwalks: barrels, crates, signs, fences, carts.
  let n = 0;
  for (const b of buildings) {
    const fr = [[0, 1], [0, -1], [1, 0], [-1, 0]][b.front];
    const ry = Math.atan2(fr[0], fr[1]);
    const side = b.wkind === "warehouse" || b.wkind === "mill" ? 2.6 : 1.4;
    for (const t of [-0.38, 0.38]) {
      if (R() < 0.35) continue;
      const along2 = fr[1] ? b.w : b.d, off = (fr[1] ? b.d : b.w) / 2 + side;
      const x = b.x + fr[0] * off + (fr[1] ? t * along2 : 0), z = b.z + fr[1] * off + (fr[0] ? t * along2 : 0);
      cluster(x, z, ry, n++);
    }
    // Behind and beside: fences and woodpiles (the side yards).
    const bx = b.x - fr[0] * ((fr[0] ? b.w : b.d) / 2 + 1.6), bz = b.z - fr[1] * ((fr[1] ? b.d : b.w) / 2 + 1.6);
    if (R() < 0.6) cluster(bx, bz, ry, 2 + (n++ % 2) * 4);
  }
  // The market on the town square (stalls in two loose rows) and its
  // crates.
  {
    const q = byName.T2;
    let made = 0;
    for (let r = 7; r <= 16 && made < 6; r += 3)
      for (let a = 0; a < 6.28 && made < 6; a += 0.45) {
        const x = q.x + Math.cos(a) * r, z = q.z + Math.sin(a) * r;
        if (!free(x, z, 1.3)) continue;
        const face = Math.atan2(q.x - x, q.z - z);
        FL("stall", x, z, face);
        FL(["crateRed", "crateOrange", "crateGreen"][made % 3], x - Math.sin(face) * 1.6, z - Math.cos(face) * 1.6, R());
        occupied.push({ x, z, w: 3.2, d: 3.2 });
        made++;
      }
  }
  // Town and yard signs on posts by the junctions.
  for (const name of ["T1", "T2", "T3", "T4", "S", "E", "W", "GW", "GE"]) {
    const q = byName[name];
    for (let a = R() * 6.28, k = 0; k < 14; k++, a += 0.45) {
      const r = 9 + (k % 3) * 2.5, x = q.x + Math.cos(a) * r, z = q.z + Math.sin(a) * r;
      if (!free(x, z, 0.6)) continue;
      FL("woodSign", x, z, Math.atan2(q.x - x, q.z - z));
      // (A couple of barrels by the post.)
      for (const [dx, dz] of [[1.1, 0.4], [1.0, -0.6]]) if (free(x + dx, z + dz, 0.4)) FL("barrel", x + dx, z + dz, R() * 3);
      occupied.push({ x, z, w: 1.4, d: 1.4 });
      break;
    }
  }
  // ---- big structures (cranes.js brings them down): the headframe in its
  // yard, the water tower and the lookout in town; ore carts and the
  // powder shed by the headframe.
  const big = [];
  const bigAt = (kind, x, z, ry, spec) => {
    const r = Math.max(spec.footU, spec.footV) + 1.6;
    if (!free(x, z, r)) return false;
    const cs = Math.cos(ry), sn = Math.sin(ry);
    const legs = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([u, v]) => [u * spec.footU, v * spec.footV]);
    const solids = legs.map(([u, v]) => ({ x: x + u * cs + v * sn, z: z - u * sn + v * cs, w: 1, d: 1, kind: "craneFoot" }));
    big.push({ kind, crane: { x, z, y: H(x, z), ry, ...spec }, block: { S: spec.S }, items: [], flyers: [], vehicles: [], solids });
    occupied.push({ x, z, w: 2 * r, d: 2 * r });
    return true;
  };
  const tryRing = (kind, c, spec, rad = [6, 10, 14, 18]) => {
    for (const r of rad)
      for (let a = 0; a < 6.28; a += 0.5) if (bigAt(kind, c.x + Math.cos(a) * r, c.z + Math.sin(a) * r, Math.round(R() * 3) * (Math.PI / 2), spec)) return true;
    return false;
  };
  tryRing("headframe", byName.T4, { h: 13, footU: 3.2, footV: 3, S: 6 }, [0, 4, 8, 12, 16, 20, 24]) || tryRing("headframe", byName.RE, { h: 13, footU: 3.2, footV: 3, S: 6 }, [10, 14, 18]);
  tryRing("waterTower", byName.T1, { h: 8, footU: 2.2, footV: 2.2, S: 4.4 }, [12, 15, 18]);
  tryRing("waterTower", byName.E, { h: 8, footU: 2.2, footV: 2.2, S: 4.4 }, [12, 16, 20]);
  tryRing("lookout", byName.RC, { h: 9, footU: 1.6, footV: 1.6, S: 3.6 }, [10, 13, 16]);
  tryRing("lookout", byName.W, { h: 8, footU: 1.6, footV: 1.6, S: 3.6 }, [14, 18, 22]);
  // ---- the explosive kit: the powder depot in the east yard (magazines,
  // powder crates, kegs, explosive carts), carts in every yard.
  const yard = (q, list) => {
    for (const [type, k] of list) {
      let placed = false;
      for (let tries = 0; tries < 30 && !placed; tries++) {
        const a = R() * 6.28, r = 4 + R() * (q.r ? q.r - 3 : 12);
        placed = HZ(type, q.x + Math.cos(a) * r, q.z + Math.sin(a) * r, Math.round(R() * 3) * (Math.PI / 2) + (k || 0));
      }
    }
  };
  const area = (name) => T.areas.find((a) => a.name === name) || byName[name];
  yard(area("E"), [["magazine"], ["magazine"], ["powder"], ["keg"], ["keg"], ["cart"], ["cart"], ["keg"], ["drums"], ["drums"]]);
  yard(area("W"), [["cart"], ["oreCart"], ["oreCart"], ["keg"], ["powder"], ["keg"], ["drums"]]);
  yard(area("S"), [["oreCart"], ["cart"], ["keg"], ["oreCart"]]);
  yard(area("NE"), [["oreCart"], ["oreCart"], ["keg"], ["cart"], ["drums"]]);
  yard(area("T4"), [["oreCart"], ["cart"], ["powder"], ["keg"], ["drums"]]);
  yard(area("T2"), [["keg"], ["drums"]]);
  // Carts standing on the railways (they go down with a trestle).
  for (const line of railways)
    for (const sp of line.spans) {
      const k = Math.round((sp.k0 + sp.k1) / 2), p = line.pts[k], q = line.pts[Math.min(line.pts.length - 1, k + 1)];
      sp.carts = [{ type: line.name === "pit" ? "cart" : "oreCart", x: p.x, z: p.z, y: p.y, ry: Math.atan2(q.x - p.x, q.z - p.z) + Math.PI / 2 }];
    }
  // Trestle bents (thick posts, X braces, down to the ground under each)
  // and the conveyor's: their legs are solid; a hard hit or a blast at one
  // brings its span down (preview/locations/railways.js).
  const benches = [];
  const bentsOf = (pts, k0, k1, every, half, minH, id) => {
    const out = [];
    for (let k = k0; k <= k1; k += every) {
      const p = pts[k], q = pts[Math.min(pts.length - 1, k + 1)], r = pts[Math.max(0, k - 1)];
      const dx = q.x - r.x, dz = q.z - r.z, L = Math.hypot(dx, dz) || 1, nx = -dz / L, nz = dx / L;
      const legs = [-1, 1].map((sd) => ({ x: p.x + nx * half * sd, z: p.z + nz * half * sd, ground: H(p.x + nx * half * sd, p.z + nz * half * sd) }));
      if (p.y - Math.min(...legs.map((l) => l.ground)) < minH) continue;
      const bent = { k, x: p.x, z: p.z, y: p.y, nx, nz, legs, span: id };
      out.push(bent);
      for (const l of legs) benches.push({ x: l.x, z: l.z, w: 0.7, d: 0.7, kind: "railBent", span: id, yMax: p.y - 0.3 });
    }
    return out;
  };
  let spanId = 0;
  for (const line of railways)
    for (const sp of line.spans) {
      sp.id = spanId++;
      sp.bents = bentsOf(line.pts, sp.k0, sp.k1, 2, 1.15, 0.8, sp.id);
    }
  conveyor.id = spanId++;
  conveyor.bents = bentsOf(conveyor.pts, 1, conveyor.pts.length - 1, 1, 0.95, 1.2, conveyor.id);
  // Ore heaps in the excavation yards (sandstone lumps you knock about),
  // tools, crates.
  for (const name of ["W", "S", "NE", "E"]) {
    const q = area(name);
    for (let k = 0; k < 7; k++) {
      const a = R() * 6.28, r = 3 + R() * ((q.r || 12) - 2);
      cluster(q.x + Math.cos(a) * r, q.z + Math.sin(a) * r, R() * 3, [5, 1, 0, 6, 3, 5, 4][k]);
    }
  }
  // ---- saguaros and rocks across both levels (off the roads), fences
  // and signs at the road sides.
  const trees = [];
  for (let k = 0; k < 1400 && trees.length < 95; k++) {
    const x = (R() - 0.5) * 186, z = (R() - 0.5) * 186;
    if (!free(x, z, 1.6)) continue;
    const i = idx(x, z);
    if (roadMask[i]) continue;
    trees.push({ x, z, cactus: true, y: H(x, z) });
    occupied.push({ x, z, w: 1.4, d: 1.4 });
    if (R() < 0.4) FL("sandRock", x + 1.6, z + 0.8, R() * 6, { s: 0.8 + R() * 0.5 });
  }
  for (let k = 0; k < 1200 && n < 260; k++) {
    const x = (R() - 0.5) * 186, z = (R() - 0.5) * 186, i = idx(x, z);
    if (i < 0 || roadMask[i] !== 2) continue;
    if (cluster(x, z, R() * 3, Math.floor(R() * 7))) n++;
  }
  // Split-rail fences along stretches of road (runs of panels; a car
  // smashes through), on the side away from the buildings' fronts.
  for (const e of edges) {
    if (e.ramp) continue;
    const P = withLengths(e.pts);
    for (const sd of [-1, 1]) {
      let s0 = 14 + R() * 10;
      while (s0 < P.total - 16) {
        const run = 4 + Math.floor(R() * 6);
        if (R() < 0.45) {
          for (let k = 0; k < run; k++) {
            const q = at(P, s0 + k * 2.45);
            const nx = -q.dz * sd, nz = q.dx * sd, off = e.width / 2 + 1.3;
            const x = q.x + nx * off, z = q.z + nz * off;
            if (!free(x, z, 0.5)) continue;
            FL("woodRail", x, z, Math.atan2(q.dx, q.dz) + Math.PI / 2);
          }
        }
        s0 += run * 2.45 + 8 + R() * 14;
      }
    }
  }
  // Sandstone rocks scattered over both levels (knocked about by cars).
  for (let k = 0, m = 0; k < 1400 && m < 110; k++) {
    const x = (R() - 0.5) * 186, z = (R() - 0.5) * 186;
    if (!free(x, z, 0.9)) continue;
    FL("sandRock", x, z, R() * 6, { s: 0.6 + R() * 0.9 });
    m++;
  }
  const features = [kit, hz, ...big];
  // (Buildings are solid by themselves; these are the rest.)
  const obstacles = [...hz.solids, ...big.flatMap((f) => f.solids), ...benches];
  return {
    buildings,
    obstacles,
    trees,
    streetProps: [],
    features,
    railways,
    conveyor,
    locations: {},
    counts: { buildings: buildings.length, upper: buildings.filter((b) => b.level === "upper").length, lower: buildings.filter((b) => b.level === "lower").length, hazards: hz.hazards.length, flyers: kit.flyers.length, cacti: trees.length, big: big.length, rails: railways.length, trestles: railways.reduce((s, l) => s + l.spans.length, 0) },
  };
}
void LEVEL;
void WASHES;
