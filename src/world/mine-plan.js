// DESERT MINE: what the terrain keeps free for the content that comes
// after the terrain is approved (nothing here is built or drawn in the
// normal game; `?plan` draws it as a developer overlay, render/plan.js).
//
//   zones       building / facility plots on both levels: level enough to
//               pad, off every road (3 m clear), reached from a road, apart
//               from each other (room to drive round and for debris)
//   railways    mining railway routes on the ground (rock shelves, the
//               levels), each with a short gap over a dry wash for a
//               wooden trestle; level crossings where they meet a road
//   mini        a narrow passage between two rock outcrops; an adit pair
//               (an opening at the cliff foot below, one in a rock knoll up
//               top) with clear ground in front of each for the exit
//   candidates  spots for randomised content later: coins (on the roads),
//               repairs (road sides), police reinforcements (junctions
//               away from the start), barricades (only road stretches that
//               have a way round), boss arenas (wide junctions), escape
//               gates (where a road can leave the island), mission objects
//               (open ground beside roads)
//   area        the playable ground of each level (drivable, reachable
//               from the roads), m²
import { G, GN, LEVEL, fieldAt, resample, withLengths, at } from "./mine-terrain.js";

export function planMine(T, graph) {
  const { grid, roadMask, kindMap, sideOf, byName, edges } = T;
  const H = (x, z) => fieldAt(grid, x, z);
  const idx = (x, z) => {
    const c = Math.floor(x + G), r = Math.floor(z + G);
    return c < 0 || r < 0 || c >= GN || r >= GN ? -1 : r * GN + c;
  };
  const mid = (LEVEL.low + LEVEL.up) / 2;
  const levelOf = (x, z) => (H(x, z) > mid ? "upper" : "lower");
  // ---- the playable area: drivable ground reached from the roads (by a
  // car's climb), per level.
  const area = (() => {
    const n = GN, total = n * n, seen = new Uint8Array(total), q = new Int32Array(total);
    let h = 0, t = 0;
    for (let i = 0; i < total; i++) if (roadMask[i] === 1) (seen[i] = 1), (q[t++] = i);
    while (h < t) {
      const u = q[h++], c = u % n;
      for (const v of [u - 1, u + 1, u - n, u + n]) {
        if (v < 0 || v >= total || seen[v] || (v === u - 1 && c === 0) || (v === u + 1 && c === n - 1)) continue;
        if (sideOf[v] === 0 || Math.abs(grid[v] - grid[u]) > 0.36) continue;
        seen[v] = 1;
        q[t++] = v;
      }
    }
    let up = 0, low = 0, upRoad = 0, lowRoad = 0;
    for (let i = 0; i < total; i++) {
      if (!seen[i]) continue;
      const hi = grid[i] > mid;
      if (hi) up++;
      else low++;
      if (roadMask[i] === 1) hi ? upRoad++ : lowRoad++;
    }
    return { upper: up, lower: low, upperRoad: upRoad, lowerRoad: lowRoad, share: up / (up + low), reach: seen };
  })();
  const segDist = (p, a, b) => {
    const L2 = (b.x - a.x) ** 2 + (b.z - a.z) ** 2 || 1;
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.z - a.z) * (b.z - a.z)) / L2));
    return Math.hypot(p.x - a.x - (b.x - a.x) * t, p.z - a.z - (b.z - a.z) * t);
  };
  const keep = [];
  for (const q of T.steep) keep.push({ a: q.a, b: q.b, rad: 7 });
  for (const e of T.exits) keep.push({ a: e.anchor, b: { x: e.anchor.x - e.dx * 20, z: e.anchor.z - e.dz * 20 }, rad: 10 });
  const kept = (x, z, pad = 0) => keep.some((k) => segDist({ x, z }, k.a, k.b) < k.rad + pad);
  // ---- railways: on the ground, a short trestle gap over each wash.
  const railways = [];
  const railLine = (name, level, pts) => {
    const P = resample(pts.map(([x, z]) => ({ x, z })), 2);
    const line = { name, level, pts: P.map((p) => ({ x: p.x, z: p.z, ground: H(p.x, p.z) })), spans: [] };
    const g = line.pts.map((p) => p.ground), y = g.slice();
    const onRoad = line.pts.map((p) => roadMask[idx(p.x, p.z)] === 1);
    for (let k = 0; k < g.length; k++) {
      if (onRoad[k]) continue;
      let lo = g[k], hi = g[k];
      for (let j = Math.max(0, k - 9); j < k; j++) lo = Math.max(lo, g[j]);
      for (let j = k + 1; j <= Math.min(g.length - 1, k + 9); j++) hi = Math.max(hi, g[j]);
      y[k] = Math.max(g[k], Math.min(lo, hi) - 0.2);
    }
    line.pts.forEach((p, k) => (p.y = y[k] + 0.15));
    let s0 = -1;
    for (let k = 0; k <= line.pts.length; k++) {
      const high = k < line.pts.length && line.pts[k].y - line.pts[k].ground > 1.1;
      if (high && s0 < 0) s0 = k;
      if (!high && s0 >= 0) line.spans.push({ k0: Math.max(0, s0 - 1), k1: Math.min(line.pts.length - 1, k), length: (k - s0 + 1) * 2, height: Math.max(...line.pts.slice(s0, k).map((p) => p.y - p.ground)) }), (s0 = -1);
    }
    line.crossings = onRoad.filter(Boolean).length;
    railways.push(line);
    for (let k = 1; k < line.pts.length; k++) keep.push({ a: line.pts[k - 1], b: line.pts[k], rad: 3 });
  };
  railLine("upper west", "upper", [[-64, -55], [-44, -55], [-24, -56]]);
  railLine("upper east", "upper", [[24, -56], [44, -55], [64, -55]]);
  railLine("lower", "lower", [[-52, 58], [-30, 58], [-8, 54], [14, 52]]);
  // ---- MINI: the passage between the two lower outcrops, the adit pair.
  const oc = T.outcrops;
  const pa = oc[0], pb = oc[1];
  const mini = {
    passage: { x: (pa.x + pb.x) / 2, z: (pa.z + pb.z) / 2, a: { x: pa.x, z: pa.z }, b: { x: pb.x, z: pb.z }, level: "lower" },
    adits: [],
  };
  {
    // Below: the foot of the cliff (segment 3), facing out.
    const { a, b } = T.segs[3], t = 0.65, L = Math.hypot(b.x - a.x, b.z - a.z);
    const px = a.x + (b.x - a.x) * t, pz = a.z + (b.z - a.z) * t;
    let nx = -(b.z - a.z) / L, nz = (b.x - a.x) / L;
    if (H(px + nx * 14, pz + nz * 14) > H(px - nx * 14, pz - nz * 14)) (nx = -nx), (nz = -nz);
    let s = 0;
    while (s < 20 && H(px + nx * s, pz + nz * s) > LEVEL.low + 2.5) s += 0.5;
    const low = { x: px + nx * (s + 1.4), z: pz + nz * (s + 1.4), nx, nz, y: H(px + nx * (s + 3), pz + nz * (s + 3)), level: "lower" };
    // Up top: the knoll (the upper east outcrop), its south face.
    const k = oc[4];
    const up = { x: k.x - k.r * 1.3 - 0.8, z: k.z, nx: -1, nz: 0, y: H(k.x - k.r * 1.3 - 3, k.z), level: "upper" };
    mini.adits.push({ a: low, b: up, length: Math.hypot(up.x - low.x, up.z - low.z) });
    for (const p of [low, up]) keep.push({ a: p, b: { x: p.x + p.nx * 10, z: p.z + p.nz * 10 }, rad: 4 });
  }
  keep.push({ a: mini.passage.a, b: mini.passage.b, rad: 6 });
  // ---- building / facility zones.
  const zones = [];
  const fits = (x0, x1, z0, z1, lvl) => {
    let lo = Infinity, hi = -Infinity;
    for (let z = z0 - 3; z <= z1 + 3; z += 1)
      for (let x = x0 - 3; x <= x1 + 3; x += 1) {
        const i = idx(x, z);
        if (i < 0 || roadMask[i] === 1) return null;
        const inner = x >= x0 && x <= x1 && z >= z0 && z <= z1;
        if (!inner) continue;
        // (On its level's own ground: not in a cut, not on a cliff.)
        if (roadMask[i] || kindMap[i] >= 7 || sideOf[i] !== lvl || !area.reach[i] || Math.abs(grid[i] - (lvl > 0 ? LEVEL.up : LEVEL.low)) > 3.5) return null;
        lo = Math.min(lo, grid[i]);
        hi = Math.max(hi, grid[i]);
      }
    if (hi - lo > 2.6) return null;
    if (kept((x0 + x1) / 2, (z0 + z1) / 2, Math.max(x1 - x0, z1 - z0) / 2)) return null;
    for (const q of zones) if (x0 < q.x1 + 5 && x1 > q.x0 - 5 && z0 < q.z1 + 5 && z1 > q.z0 - 5) return null;
    // (A road within 10 m of it: it can be reached.)
    let near = false;
    for (let z = z0 - 10; z <= z1 + 10 && !near; z += 2)
      for (let x = x0 - 10; x <= x1 + 10 && !near; x += 2) {
        if (x > x0 - 3 && x < x1 + 3 && z > z0 - 3 && z < z1 + 3) continue;
        const i = idx(x, z);
        if (i >= 0 && roadMask[i] === 1) near = true;
      }
    return near ? { lo, hi } : null;
  };
  for (const [w, d] of [[36, 24], [30, 20], [24, 18], [20, 14], [16, 12]])
    for (const lvl of [1, -1])
      for (let z = -94; z <= 94 - d; z += 2)
        for (let x = -94; x <= 94 - w; x += 2) {
          const f = fits(x, x + w, z, z + d, lvl);
          if (!f) continue;
          zones.push({ x0: x, x1: x + w, z0: z, z1: z + d, x: x + w / 2, z: z + d / 2, w, d, level: lvl > 0 ? "upper" : "lower", ground: [f.lo, f.hi], m2: w * d });
        }
  // ---- candidate spots for randomised content.
  const inZone = (x, z, pad = 0) => zones.some((q) => x > q.x0 - pad && x < q.x1 + pad && z > q.z0 - pad && z < q.z1 + pad);
  const start = { x: byName.S.x, z: byName.S.z };
  const coins = [], repairs = [], objects = [];
  for (const e of edges) {
    const P = withLengths(e.pts);
    for (let s = 10; s < P.total - 6; s += 22) {
      const q = at(P, s);
      coins.push({ x: q.x, z: q.z, y: H(q.x, q.z), level: levelOf(q.x, q.z), slope: !!e.ramp });
    }
    for (let s = 30; s < P.total - 20; s += 60) {
      const q = at(P, s), side = s % 120 < 60 ? 1 : -1;
      const x = q.x - q.dz * side * (e.width / 2 + 2.5), z = q.z + q.dx * side * (e.width / 2 + 2.5);
      const i = idx(x, z);
      if (i < 0 || roadMask[i] === 1 || kindMap[i] >= 7 || !area.reach[i] || inZone(x, z, 1) || kept(x, z)) continue;
      (e.ramp ? objects : repairs).push({ x, z, y: H(x, z), level: levelOf(x, z) });
    }
  }
  // Junction degrees, bridges (a stretch with no way round).
  const deg = new Map(graph.nodes.map((n) => [n.id, 0]));
  const roadEdges = graph.edges.filter((e) => e.kind === "road");
  for (const e of roadEdges) (deg.set(e.a, deg.get(e.a) + 1), deg.set(e.b, deg.get(e.b) + 1));
  const connectedWithout = (skip) => {
    const adj = new Map(graph.nodes.map((n) => [n.id, []]));
    for (const e of roadEdges) if (e !== skip) (adj.get(e.a).push(e.b), adj.get(e.b).push(e.a));
    const seen = new Set([graph.nodes[0].id]), st = [graph.nodes[0].id];
    while (st.length) for (const m of adj.get(st.pop())) if (!seen.has(m)) seen.add(m), st.push(m);
    return seen.size === graph.nodes.length;
  };
  const barricades = [];
  for (const e of roadEdges) {
    if (!connectedWithout(e)) continue; // (a bridge: never blocked)
    const P = withLengths(e.pts), q = at(P, P.total / 2);
    barricades.push({ x: q.x, z: q.z, y: H(q.x, q.z), level: levelOf(q.x, q.z), edge: e.id, slope: !!e.ramp, ang: Math.atan2(q.dx, q.dz) });
  }
  const police = graph.nodes.filter((n) => Math.hypot(n.x - start.x, n.z - start.z) > 45 && Math.abs(n.x) < 100 && Math.abs(n.z) < 100).map((n) => ({ x: n.x, z: n.z, y: H(n.x, n.z), level: levelOf(n.x, n.z), node: n.id }));
  const boss = graph.nodes.filter((n) => deg.get(n.id) >= 3 && Math.hypot(n.x - start.x, n.z - start.z) > 60).map((n) => ({ x: n.x, z: n.z, y: H(n.x, n.z), level: levelOf(n.x, n.z), node: n.id }));
  // Gates: the three in use and other places a road meets the island edge.
  const gates = T.exits.map((e) => ({ x: e.anchor.x, z: e.anchor.z, dx: e.dx, dz: e.dz, level: levelOf(e.anchor.x, e.anchor.z), inUse: true, id: e.id }));
  for (const name of ["NW", "NE", "SW", "SE", "S"]) {
    const n = byName[name], dz = n.z < 0 ? -1 : 1;
    gates.push({ x: n.x, z: dz * 100, dx: 0, dz, level: levelOf(n.x, n.z), inUse: false, from: name });
  }
  const candidates = { coins, repairs, police, barricades, boss, gates, objects };
  return {
    area: { upper: area.upper, lower: area.lower, upperRoad: area.upperRoad, lowerRoad: area.lowerRoad, share: area.share },
    zones,
    railways,
    mini,
    candidates,
    levels: { low: LEVEL.low, up: LEVEL.up },
  };
}
