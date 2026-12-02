// DESERT MINE's ground (render side of world/mine.js): one height field
// mesh in 1 m cells over the map and its rim, the surface coloured by what
// is there (dirt streets, packed pavements, sand, red rock tops, the pit
// floor, the town's lots, the slot floors, the rocky ramps), and the
// vertical faces between cells of different heights drawn as cliffs in
// red sandstone strata (stone where a terrace carries houses). Flat runs
// of cells are merged, so it stays a few tens of thousands of triangles,
// one draw call, no textures, no lighting tricks. Plus the dashed centre
// lines on the streets (following their slopes), the timber frames of the
// old adits in the cliff feet, and the boulders.
import * as THREE from "three";
import { groundHeight } from "../game/jumps.js";

const SURF = [
  0xdca46a, // 0 sand (benches, rim)
  0xa8794e, // 1 haul road (packed dirt)
  0xc99a68, // 2 road shoulder
  0xb75c34, // 3 rock outcrop
  0xd2975e, // 4 pit floor
  0xa99178, // 5 (unused here)
  0x7a4e32, // 6 (unused here)
  0x9a4f30, // 7 rocky cut (monster)
];
const STRATA = [0xa9532f, 0xc46d3f, 0x94462a, 0xb85e36, 0xd07c48];
const STONE = [0x8f8a80, 0x9d968a];
const RIM_TOP = 0xb35e38;

function push(pos, col, c, ...pts) {
  for (const p of pts) {
    pos.push(p[0], p[1], p[2]);
    col.push(c.r, c.g, c.b);
  }
}

export function buildTerrain(layout) {
  const T = layout.terrain, mounds = layout.mounds || [];
  const N = T.N, half = layout.raster.half;
  const E = 132; // the drawn extent (the rim beyond is boxes)
  const S = 2 * E;
  const colOf = new Map();
  const C = (hex) => colOf.get(hex) || (colOf.set(hex, new THREE.Color(hex)), colOf.get(hex));
  // Surface class per cell (outside the map: rim rock, or an exit road).
  const surfAt = (x, z) => {
    if (Math.abs(x) < half && Math.abs(z) < half) {
      const c = Math.floor(x + half), r = Math.floor(z + half);
      return T.surf[r * N + c];
    }
    return null;
  };
  // (Past the map's edge: the exit roads, else the canyon rim.)
  const RM = layout.roughMap;
  const exitRoad = (x, z) => {
    if (!RM) return mounds.some((m) => m.exit && Math.abs(x - m.x) < (m.ux ? m.len : m.w) && Math.abs(z - m.z) < (m.uz ? m.len : m.w));
    const c = Math.floor(x + RM.half), r = Math.floor(z + RM.half);
    return c >= 0 && r >= 0 && c < RM.n && r < RM.n && RM.grid[r * RM.n + c] === 1;
  };
  // Corner heights per cell (sampled just inside the cell).
  const H = new Float32Array((S + 1) * (S + 1) * 4);
  const idx = (c, r) => (r * S + c) * 4;
  for (let r = 0; r < S; r++)
    for (let c = 0; c < S; c++) {
      const x0 = -E + c, z0 = -E + r, k = idx(c, r), e = 0.02;
      H[k] = groundHeight(mounds, x0 + e, z0 + e);
      H[k + 1] = groundHeight(mounds, x0 + 1 - e, z0 + e);
      H[k + 2] = groundHeight(mounds, x0 + e, z0 + 1 - e);
      H[k + 3] = groundHeight(mounds, x0 + 1 - e, z0 + 1 - e);
    }
  const pos = [], col = [];
  const cls = new Int16Array(S * S);
  for (let r = 0; r < S; r++)
    for (let c = 0; c < S; c++) {
      const x = -E + c + 0.5, z = -E + r + 0.5;
      let s = surfAt(x, z);
      if (s == null) s = exitRoad(x, z) ? 1 : 9;
      cls[r * S + c] = s;
    }
  // (Lower is a little darker: the levels read from the camera.)
  const shade = new Map();
  const colorOf = (s, h = 0) => {
    const key = s * 100 + Math.round(h * 2);
    let c = shade.get(key);
    if (!c) {
      // (DESERT MINE: each level its own ground tone, the pit floor darkest,
      // the canyon wall's top red rock.)
      const base = s === 9 ? RIM_TOP : T.field && (s === 0 || s === 4) ? (h > 18 ? 0xb9643a : h > 12.5 ? 0xe4b57c : h > 7.5 ? 0xd9a467 : h > 2.5 ? 0xcb9157 : 0xb57a4a) : SURF[s];
      c = C(base).clone().multiplyScalar(T.field ? 1 : 0.8 + 0.2 * Math.min(1, Math.max(0, h) / 14));
      shade.set(key, c);
    }
    return c;
  };
  // Tops: runs of flat cells of one class and height merged along x.
  for (let r = 0; r < S; r++) {
    let c = 0;
    while (c < S) {
      const k = idx(c, r), h = H[k], s = cls[r * S + c];
      const flat = (q) => Math.abs(H[q] - H[q + 1]) < 1e-3 && Math.abs(H[q] - H[q + 2]) < 1e-3 && Math.abs(H[q] - H[q + 3]) < 1e-3;
      if (flat(k)) {
        let c1 = c + 1;
        while (c1 < S && cls[r * S + c1] === s && flat(idx(c1, r)) && Math.abs(H[idx(c1, r)] - h) < 1e-3) c1++;
        const x0 = -E + c, x1 = -E + c1, z0 = -E + r, z1 = z0 + 1;
        push(pos, col, colorOf(s, h), [x0, h, z0], [x0, h, z1], [x1, h, z1], [x0, h, z0], [x1, h, z1], [x1, h, z0]);
        c = c1;
      } else {
        const x0 = -E + c, x1 = x0 + 1, z0 = -E + r, z1 = z0 + 1;
        push(pos, col, colorOf(s, (H[k] + H[k + 3]) / 2), [x0, H[k], z0], [x0, H[k + 2], z1], [x1, H[k + 3], z1], [x0, H[k], z0], [x1, H[k + 3], z1], [x1, H[k + 1], z0]);
        c++;
      }
    }
  }
  // Faces between neighbours of different heights (cliffs, retaining
  // walls, the sides of ramps), in strata by height.
  // A face along a cell edge from (x0, z0) to (x1, z1): this side's
  // heights a0, a1 at the two ends, the neighbour's b0, b1; in bands.
  const band = 1.3;
  const face = (x0, z0, x1, z1, a0, a1, b0, b1, stone) => {
    const lo0 = Math.min(a0, b0), hi0 = Math.max(a0, b0), lo1 = Math.min(a1, b1), hi1 = Math.max(a1, b1);
    if (hi0 - lo0 < 0.03 && hi1 - lo1 < 0.03) return;
    for (let y = Math.floor(Math.min(lo0, lo1) / band) * band; y < Math.max(hi0, hi1); y += band) {
      const p0 = Math.max(lo0, y), q0 = Math.max(p0, Math.min(hi0, y + band));
      const p1 = Math.max(lo1, y), q1 = Math.max(p1, Math.min(hi1, y + band));
      if (q0 - p0 < 1e-4 && q1 - p1 < 1e-4) continue;
      const k = Math.round(y / band);
      const c = C(stone ? STONE[((k % 2) + 2) % 2] : STRATA[((k % STRATA.length) + STRATA.length) % STRATA.length]);
      push(pos, col, c, [x0, p0, z0], [x1, p1, z1], [x1, q1, z1], [x0, p0, z0], [x1, q1, z1], [x0, q0, z0]);
    }
  };
  const stoneAt = (s1, s2) => s1 === 5 || s2 === 5;
  const same = (u, v) => Math.abs(u - v) < 1e-3;
  // Edges between columns c and c+1 (x = const), runs along z merged.
  for (let c = 0; c + 1 < S; c++) {
    let r = 0;
    while (r < S) {
      const k = idx(c, r), q = idx(c + 1, r), x = -E + c + 1;
      const a0 = H[k + 1], a1 = H[k + 3], b0 = H[q], b1 = H[q + 2];
      const st = stoneAt(cls[r * S + c], cls[r * S + c + 1]);
      let r1 = r + 1;
      if (same(a0, a1) && same(b0, b1) && !same(a0, b0))
        while (r1 < S) {
          const k2 = idx(c, r1), q2 = idx(c + 1, r1);
          if (!(same(H[k2 + 1], a0) && same(H[k2 + 3], a0) && same(H[q2], b0) && same(H[q2 + 2], b0) && stoneAt(cls[r1 * S + c], cls[r1 * S + c + 1]) === st)) break;
          r1++;
        }
      face(x, -E + r, x, -E + r1, a0, r1 > r + 1 ? a0 : a1, b0, r1 > r + 1 ? b0 : b1, st);
      r = r1;
    }
  }
  // Edges between rows r and r+1 (z = const), runs along x merged.
  for (let r = 0; r + 1 < S; r++) {
    let c = 0;
    while (c < S) {
      const k = idx(c, r), q = idx(c, r + 1), z = -E + r + 1;
      const a0 = H[k + 2], a1 = H[k + 3], b0 = H[q], b1 = H[q + 1];
      const st = stoneAt(cls[r * S + c], cls[(r + 1) * S + c]);
      let c1 = c + 1;
      if (same(a0, a1) && same(b0, b1) && !same(a0, b0))
        while (c1 < S) {
          const k2 = idx(c1, r), q2 = idx(c1, r + 1);
          if (!(same(H[k2 + 2], a0) && same(H[k2 + 3], a0) && same(H[q2], b0) && same(H[q2 + 1], b0) && stoneAt(cls[r * S + c1], cls[(r + 1) * S + c1]) === st)) break;
          c1++;
        }
      face(-E + c, z, -E + c1, z, a0, c1 > c + 1 ? a0 : a1, b0, c1 > c + 1 ? b0 : b1, st);
      c = c1;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  // Beyond the drawn field: the rim's rock out to the horizon (boxes),
  // gaps where the exit roads leave.
  const extra = [];
  const box = (x, y, z, w, h, d, hex) => {
    const b = new THREE.BoxGeometry(w, h, d);
    b.translate(x, y, z);
    paint(b, hex);
    extra.push(b.index ? b.toNonIndexed() : b);
  };
  const RIM = T.rimH ?? Math.max(...mounds.filter((m) => m.rim).map((m) => m.h), 0);
  const FAR = 260;
  const exits = layout.exits || [];
  for (const [sx, sz] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
    // A band from E to FAR on this side, cut at exits.
    const along = sx === 0 ? "x" : "z";
    const cuts = exits.filter((e) => e.dx === sx && e.dz === sz).map((e) => (along === "x" ? e.anchor.x : e.anchor.z)).sort((a, b) => a - b);
    let from = -FAR;
    for (const cut of [...cuts, FAR + 8.5]) {
      const a = from, b = cut - 8.5;
      if (b > a) {
        const mid = (a + b) / 2, len = b - a, o = (E + FAR) / 2, w = FAR - E;
        if (along === "x") box(mid, RIM / 2 - 1, sz * o, len, RIM + 2, w, RIM_TOP);
        else box(sx * o, RIM / 2 - 1, mid, w, RIM + 2, len, RIM_TOP);
      }
      from = cut + 8.5;
    }
    for (const e of exits.filter((q) => q.dx === sx && q.dz === sz)) {
      const h = groundHeight(mounds, e.anchor.x, e.anchor.z);
      const o = (E + FAR) / 2, w = FAR - E, v = along === "x" ? e.anchor.x : e.anchor.z;
      if (along === "x") box(v, h / 2 - 1, sz * o, 17, h + 2, w, SURF[1]);
      else box(sx * o, h / 2 - 1, v, w, h + 2, 17, SURF[1]);
    }
  }
  // (No painted lines: dirt haul roads. Their edges are the shoulders'
  // lighter dirt.)
  if (!T.field)
    for (const e of layout.graph.edges) {
      if (e.kind !== "road") continue;
      const a = e.pts[0], b = e.pts.at(-1), len = Math.hypot(b.x - a.x, b.z - a.z), ux = (b.x - a.x) / len, uz = (b.z - a.z) / len;
      for (let s2 = 9; s2 < len - 9; s2 += 4) {
        const x = a.x + ux * s2, z = a.z + uz * s2;
        const y0 = groundHeight(mounds, x - ux, z - uz), y1 = groundHeight(mounds, x + ux, z + uz);
        const m = new THREE.BoxGeometry(0.14, 0.03, 2.0);
        m.rotateX(-Math.atan2(y1 - y0, 2));
        m.rotateY(Math.atan2(ux, uz));
        m.translate(x, (y0 + y1) / 2 + 0.03, z);
        paint(m, layout.theme?.marking ?? 0xf3e2b8);
        extra.push(m.index ? m.toNonIndexed() : m);
      }
    }
  // The adits: a dark opening in the cliff foot with a timber frame (posts
  // and a lintel), a little spoil heap and an old rail stub. No sign.
  for (const t of layout.tunnels || [])
    for (const p of [t.a, t.b]) {
      const ry = Math.atan2(p.nx, p.nz);
      const G = new THREE.Group();
      const B = (w, h, d, x, y, z, hex) => {
        const q = new THREE.BoxGeometry(w, h, d);
        q.translate(x, y, z);
        paint(q, hex);
        return q.index ? q.toNonIndexed() : q;
      };
      const parts = [
        B(2.3, 2.0, 0.1, 0, 1.0, 0.06, 0x1a120c), // the opening
        B(0.3, 2.3, 0.3, -1.3, 1.15, 0.18, 0x6b4a2e),
        B(0.3, 2.3, 0.3, 1.3, 1.15, 0.18, 0x6b4a2e),
        B(3.0, 0.32, 0.36, 0, 2.35, 0.18, 0x5a3a22),
        B(1.4, 0.35, 1.0, 1.9, 0.17, 0.9, 0x8e5e3c),
        B(0.08, 0.05, 2.2, -0.45, 0.04, 1.1, 0x3a3836),
        B(0.08, 0.05, 2.2, 0.45, 0.04, 1.1, 0x3a3836),
      ];
      for (const q of parts) {
        q.rotateY(ry);
        q.translate(p.x, p.y, p.z);
        extra.push(q);
      }
      void G;
    }
  // Boulders (the small solid rocks): faceted lumps.
  for (const r of layout.rocks || []) {
    const q = new THREE.IcosahedronGeometry(0.75 * r.s, 0);
    q.scale(1.1, 0.7, 1);
    q.rotateY(r.x * 1.7);
    q.translate(r.x, r.y + 0.35 * r.s, r.z);
    paint(q, 0xa0583a);
    extra.push(q.index ? q.toNonIndexed() : q);
  }
  return { field: g, extra };
}
function paint(g, hex) {
  const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  g.setAttribute("color", new THREE.BufferAttribute(a, 3));
  if (g.attributes.uv) g.deleteAttribute("uv");
  return g;
}

// DESERT MINE phase 2: the canyon as an angular low-poly mesh (1.6 m
// facets, flat shaded) sampled from the height map, the rock vertices
// nudged a little so no straight rows show; colour per facet: dirt roads,
// their shoulders, the yards, the monster chutes and mini cracks by the
// ground's kind; elsewhere steep facets in sandstone layers by height,
// gentle ones in sand and red mesa tops. Beyond it, a ring of mesas to the
// horizon. One draw call.
const ROCK_LAYERS = [0xb4572f, 0xcc7140, 0x9c4728, 0xc0653a, 0xd98a52, 0xa9502d];
export function buildTerrainMesh(layout) {
  const T = layout.terrain, f = layout.mounds[0];
  const E = 148, STEP = 2.0, n = Math.round((2 * E) / STEP);
  const hAt = (x, z) => groundHeight(layout.mounds, x, z);
  const kindAt = (x, z) => {
    const c = Math.floor(x + T.half), r = Math.floor(z + T.half);
    return c < 0 || r < 0 || c >= T.n || r >= T.n ? 0 : T.kind[r * T.n + c];
  };
  const hash = (a, b) => {
    let h = (a * 374761393 + b * 668265263) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  // Vertices (shared by the facets, so no cracks).
  const V = new Float32Array((n + 1) * (n + 1) * 3);
  for (let r = 0; r <= n; r++)
    for (let c = 0; c <= n; c++) {
      let x = -E + c * STEP, z = -E + r * STEP;
      // (Rock only: a small nudge, the roads and yards stay true.)
      if (!kindAt(x, z) && c > 0 && r > 0 && c < n && r < n) {
        x += (hash(c, r) - 0.5) * 1.1;
        z += (hash(r + 7, c + 3) - 0.5) * 1.1;
      }
      const k = (r * (n + 1) + c) * 3;
      V[k] = x;
      V[k + 1] = hAt(x, z);
      V[k + 2] = z;
    }
  const pos = new Float32Array(n * n * 18), col = new Float32Array(n * n * 18);
  let p = 0;
  const cA = new THREE.Color(), tmp = new THREE.Color();
  // (Four readable kinds: dirt roads (one colour, slopes too), the
// monster's dark rocky chutes, light sand, red sandstone cliffs.)
  const KCOL = { 1: 0x96643c, 2: 0xc8986a, 3: 0xc79a66, 7: 0x553627, 8: 0x8a5a3a, 9: 0xb0623c };
  const facet = (a, b, c2) => {
    const ax = V[a], ay = V[a + 1], az = V[a + 2], bx = V[b], by = V[b + 1], bz = V[b + 2], cx = V[c2], cy = V[c2 + 1], cz = V[c2 + 2];
    const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, nl = Math.hypot(nx, ny, nz) || 1;
    const steep = Math.abs(ny / nl) < 0.62;
    const mx = (ax + bx + cx) / 3, my = (ay + by + cy) / 3, mz = (az + bz + cz) / 3;
    const kd = kindAt(mx, mz);
    let hex;
    if (layout.plan && my < 7) hex = my < 3 ? 0x2e2436 : 0x5a3a3a; // (below the island: dusk shadow)
    else if (kd === 9 && layout.plan) hex = steep ? ROCK_LAYERS[((Math.floor(my / 2.6) % ROCK_LAYERS.length) + ROCK_LAYERS.length) % ROCK_LAYERS.length] : my > 30 ? 0xd2784a : 0xc8693e;
    else if (kd && KCOL[kd] && (!steep || kd === 7 || kd === 1)) hex = KCOL[kd];
    else if (steep) hex = ROCK_LAYERS[((Math.floor(my / 2.6) % ROCK_LAYERS.length) + ROCK_LAYERS.length) % ROCK_LAYERS.length];
    else hex = layout.plan ? (my < 9 ? 0xb8764a : 0xe8c892) : my > 24 ? 0xc46e40 : my > 19 ? 0xd28451 : 0xdcaa72;
    cA.setHex(hex);
    // (The chutes: dark rock, broken by paler stones.)
    if (kd === 7 && hash(Math.round(mx * 2), Math.round(mz * 2)) > 0.82) cA.setHex(0x8a6a52);
    // (Sand with patches: redder gravel, paler drifts; a facet's own
    // small shade.)
    const patch = Math.sin(mx * 0.11 + Math.sin(mz * 0.07) * 2) * Math.cos(mz * 0.09 - mx * 0.03);
    if (!steep && !(kd && KCOL[kd])) cA.lerp(tmp.setHex(patch > 0.35 ? (layout.plan ? 0xdcb37c : 0xc98a5a) : patch < -0.4 ? 0xf0d6a4 : hex), Math.min(1, Math.abs(patch)) * (layout.plan ? 0.6 : 1));
    const j = steep ? 0.92 + hash(Math.round(mx * 3), Math.round(mz * 3)) * 0.16 : 0.97 + hash(Math.round(mx * 3), Math.round(mz * 3)) * 0.06;
    tmp.copy(cA).multiplyScalar(j);
    for (const q of [a, b, c2]) {
      pos[p] = V[q];
      pos[p + 1] = V[q + 1];
      pos[p + 2] = V[q + 2];
      col[p] = tmp.r;
      col[p + 1] = tmp.g;
      col[p + 2] = tmp.b;
      p += 3;
    }
  };
  for (let r = 0; r < n; r++)
    for (let c = 0; c < n; c++) {
      const i00 = (r * (n + 1) + c) * 3, i10 = i00 + 3, i01 = i00 + (n + 1) * 3, i11 = i01 + 3;
      // (The split alternates: no long straight seams.)
      if ((c + r) & 1) {
        facet(i00, i01, i11);
        facet(i00, i11, i10);
      } else {
        facet(i00, i01, i10);
        facet(i10, i01, i11);
      }
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  // Mesas and buttes to the horizon round it: irregular layered prisms
  // (a wide base, a narrower cap), no boxes.
  const extra = [];
  const mesa = (x, z, r, h, k) => {
    // (Three tiers, many-sided and lumpy: buttes, not boxes.)
    const sides = 9 + (k % 4);
    for (const [rr, y0, hh, hex] of [[r, -2, h * 0.45, 0xbf6a3d], [r * 0.82, h * 0.45 - 2, h * 0.35, 0xb05a35], [r * 0.6, h * 0.8 - 2, h * 0.2, 0xc4743f]]) {
      const q = new THREE.CylinderGeometry(rr * 0.88, rr, hh, sides, 1);
      const pos = q.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const a = Math.atan2(pos.getZ(i), pos.getX(i)), w = 1 + 0.25 * Math.sin(a * 3 + k) + 0.14 * Math.sin(a * 5 + k * 2) + 0.08 * Math.sin(a * 9 + k);
        pos.setX(i, pos.getX(i) * w);
        pos.setZ(i, pos.getZ(i) * w);
        if (pos.getY(i) > 0) pos.setY(i, pos.getY(i) + (hash(i, k) - 0.5) * hh * 0.25);
      }
      q.rotateY(k * 0.7);
      q.translate(x, y0 + hh / 2, z);
      paint(q, hex);
      extra.push(q.index ? q.toNonIndexed() : q);
    }
  };
  // (DESERT MINE's island (layout.plan) stands alone: no far mesas.)
  if (!layout.plan)
    for (let k = 0; k < 30; k++) {
      const a = (k / 30) * Math.PI * 2 + hash(k, 3) * 0.15, d = 215 + hash(k, 9) * 70;
      mesa(Math.cos(a) * d, Math.sin(a) * d, 30 + hash(k, 5) * 26, 18 + hash(k, 7) * 22, k);
    }
  // The adits: a dark opening in the cliff foot, a timber frame.
  for (const t of layout.tunnels || [])
    for (const pt of [t.a, t.b]) {
      const ry = Math.atan2(pt.nx, pt.nz);
      for (const [w, h, d, x, y, z, hex] of [[2.3, 2.0, 0.1, 0, 1.0, 0.06, 0x1a120c], [0.3, 2.3, 0.3, -1.3, 1.15, 0.18, 0x6b4a2e], [0.3, 2.3, 0.3, 1.3, 1.15, 0.18, 0x6b4a2e], [3.0, 0.32, 0.36, 0, 2.35, 0.18, 0x5a3a22]]) {
        const q = new THREE.BoxGeometry(w, h, d);
        q.translate(x, y, z);
        q.rotateY(ry);
        q.translate(pt.x, pt.y, pt.z);
        paint(q, hex);
        extra.push(q.index ? q.toNonIndexed() : q);
      }
    }
  void f;
  return { field: g, extra };
}
