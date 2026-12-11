import { spawnView, inspectSpawn } from "./spawning.js";
import { CONFIG } from "./config.js";
import { nearChoke } from "./chokepoints.js";
export const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
// Swept circle uses conservative expanded AABBs; no route can cut a building.
function segmentDistance(a, b, p) {
  const vx = b.x - a.x,
    vz = b.z - a.z,
    len2 = vx * vx + vz * vz || 1;
  const t = Math.max(
    0,
    Math.min(1, ((p.x - a.x) * vx + (p.z - a.z) * vz) / len2),
  );
  return Math.hypot(a.x + vx * t - p.x, a.z + vz * t - p.z);
}
// Does `box` (grown by radius) meet the segment a-b? The slab test of
// clearSegment for one box.
function boxBlocks(a, b, box, radius, minX, maxX, minZ, maxZ) {
  if (
    maxX < box.x - box.w / 2 ||
    minX > box.x + box.w / 2 ||
    maxZ < box.z - box.d / 2 ||
    minZ > box.z + box.d / 2
  )
    return false;
  let near = 0,
    far = 1;
  for (const key of ["x", "z"]) {
    const half = (key === "x" ? box.w : box.d) / 2 + radius,
      lo = box[key] - half,
      hi = box[key] + half,
      d = b[key] - a[key];
    if (Math.abs(d) < 1e-9) {
      if (a[key] < lo || a[key] > hi) {
        near = 2;
        break;
      }
      continue;
    }
    let u = (lo - a[key]) / d,
      v = (hi - a[key]) / d;
    if (u > v) [u, v] = [v, u];
    near = Math.max(near, u);
    far = Math.min(far, v);
    if (near > far) break;
  }
  return near <= far && near <= 1 && far >= 0;
}
export function clearSegment(
  a,
  b,
  solids,
  radius = CONFIG.policeRadius + 0.25,
) {
  const minX = Math.min(a.x, b.x) - radius,
    maxX = Math.max(a.x, b.x) + radius,
    minZ = Math.min(a.z, b.z) - radius,
    maxZ = Math.max(a.z, b.z) + radius;
  for (const box of solids) if (boxBlocks(a, b, box, radius, minX, maxX, minZ, maxZ)) return false;
  return true;
}
// Points along a polyline at most `step` apart (both ends included).
export function resample(pts, step) {
  const out = [{ x: pts[0].x, z: pts[0].z }];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], len = Math.hypot(b.x - a.x, b.z - a.z);
    const n = Math.max(1, Math.ceil(len / step));
    for (let k = 1; k <= n; k++) out.push({ x: a.x + ((b.x - a.x) * k) / n, z: a.z + ((b.z - a.z) * k) / n });
  }
  return out;
}
// A 10 m grid over the solids for route checks: a segment is tested only
// against the boxes in the cells its swept box touches. Exactly the same
// answer as testing the whole list (clearSegment rejects every box whose
// AABB misses the swept box; those are the only ones the grid leaves out),
// without walking every building and wreck of the map for each link.
const CELL = 10;
class SolidGrid {
  constructor(solids) {
    this.solids = solids;
    this.cells = new Map();
    this.mark = new Uint32Array(solids.length);
    this.stamp = 0;
    solids.forEach((b, i) => {
      const x0 = Math.floor((b.x - b.w / 2) / CELL), x1 = Math.floor((b.x + b.w / 2) / CELL);
      const z0 = Math.floor((b.z - b.d / 2) / CELL), z1 = Math.floor((b.z + b.d / 2) / CELL);
      for (let gx = x0; gx <= x1; gx++)
        for (let gz = z0; gz <= z1; gz++) {
          const k = gx * 4096 + gz;
          let list = this.cells.get(k);
          if (!list) this.cells.set(k, (list = []));
          list.push(i);
        }
    });
  }
  // clearSegment(a, b, solids, radius) with the same answer, testing only
  // the boxes in the cells the swept segment passes through (every box it
  // can meet lies in one of them), nearest the start first so a line
  // blocked close by is answered at once.
  clear(a, b, radius) {
    const minX = Math.min(a.x, b.x) - radius, maxX = Math.max(a.x, b.x) + radius;
    const minZ = Math.min(a.z, b.z) - radius, maxZ = Math.max(a.z, b.z) + radius;
    const c0 = Math.floor(minX / CELL), c1 = Math.floor(maxX / CELL);
    if (!Number.isFinite(c0 + c1 + minZ + maxZ) || c1 - c0 > 4096) return clearSegment(a, b, this.solids, radius);
    if (++this.stamp === 0xffffffff) (this.mark.fill(0), (this.stamp = 1));
    const dx = b.x - a.x, dz = b.z - a.z, e = 1e-6;
    const step = dx < 0 ? -1 : 1;
    for (let gx = step > 0 ? c0 : c1; step > 0 ? gx <= c1 : gx >= c0; gx += step) {
      // The part of the segment whose swept square reaches this column.
      let t0 = 0, t1 = 1;
      if (Math.abs(dx) > 1e-12) {
        const u = (gx * CELL - radius - e - a.x) / dx, v = ((gx + 1) * CELL + radius + e - a.x) / dx;
        t0 = Math.max(0, Math.min(u, v));
        t1 = Math.min(1, Math.max(u, v));
        if (t0 > t1) continue;
      }
      const za = a.z + dz * t0, zb = a.z + dz * t1;
      const r0 = Math.floor((Math.min(za, zb) - radius - e) / CELL), r1 = Math.floor((Math.max(za, zb) + radius + e) / CELL);
      const rs = dz < 0 ? -1 : 1;
      for (let gz = rs > 0 ? r0 : r1; rs > 0 ? gz <= r1 : gz >= r0; gz += rs) {
        const list = this.cells.get(gx * 4096 + gz);
        if (!list) continue;
        for (const i of list) {
          if (this.mark[i] === this.stamp) continue;
          this.mark[i] = this.stamp;
          if (boxBlocks(a, b, this.solids[i], radius, minX, maxX, minZ, maxZ)) return false;
        }
      }
    }
    return true;
  }
}
// list.filter(ok).slice(0, k), in place, without testing the rest once k
// have passed (ok has no side effects: the same links either way).
function firstClear(list, k, ok) {
  let kept = 0;
  for (let i = 0; i < list.length && kept < k; i++) if (ok(list[i])) list[kept++] = list[i];
  list.length = kept;
  return list;
}
export class RoadNavigation {
  // graph: a generated city's road graph (world/citygen.js): nodes along
  // every road, alley and exit stub. Without it, the downtown grid.
  // frame: the map's frame ({ bound, gate }; downtown 106 / 140 when left
  // out): where a car may be, and how far out an exit road's gate is.
  constructor(solids, graph = null, frame = null) {
    this.solids = solids;
    this.bound = frame?.bound ?? 106;
    // (DESERT MINE: the ground's height; a straight line up or down a
    // cliff or a steep chute is no way for a police car.)
    this.ground = frame?.ground || null;
    this.nodes = [];
    this.map = new Map();
    this.searches = 0;
    this.revision = 0;
    if (graph) {
      this.buildFromGraph(graph);
      return;
    }
    for (let x = -90; x <= 90; x += 10)
      for (let z = -90; z <= 90; z += 10) {
        const node = { x, z, id: this.nodes.length, neighbors: [] };
        if (
          (x % 30 === 0 || z % 30 === 0) &&
          clearSegment(node, node, solids)
        ) {
          this.nodes.push(node);
          this.map.set(`${x},${z}`, node);
        }
      }
    for (const n of this.nodes)
      for (const [dx, dz] of [
        [10, 0],
        [-10, 0],
        [0, 10],
        [0, -10],
      ]) {
        const other = this.map.get(`${n.x + dx},${n.z + dz}`);
        if (other && this.clear(n, other)) n.neighbors.push(other.id);
      }
  }
  buildFromGraph(graph) {
    const add = (x, z) => {
      const k = `${x},${z}`;
      let n = this.map.get(k);
      if (n) return n;
      n = { x, z, id: this.nodes.length, neighbors: [] };
      if (!this.allowed(n) || !this.solidGrid().clear(n, n, CONFIG.policeRadius + 0.25)) return null;
      this.nodes.push(n);
      this.map.set(k, n);
      return n;
    };
    const link = (a, b) => {
      if (!a || !b || a === b || a.neighbors.includes(b.id) || !this.clear(a, b)) return;
      a.neighbors.push(b.id);
      b.neighbors.push(a.id);
    };
    const edges = [...graph.edges.filter((e) => e.kind === "road"), ...graph.edges.filter((e) => e.kind !== "road")];
    let opId = 0;
    for (const e of edges) {
      const made = [];
      let prev = null;
      if (e.kind === "overpass") {
        // V2.1: deck nodes on level 1 (above the ground solids), joined to
        // the ground only at the two ramp feet.
        const id = opId++;
        const pts = resample(e.pts, 9);
        pts.forEach((p, k) => {
          let n;
          if (k === 0 || k === pts.length - 1) {
            n = add(p.x, p.z);
            if (n) Object.assign(n, { foot: true, op: id });
          } else {
            n = { x: p.x, z: p.z, id: this.nodes.length, neighbors: [], level: 1, op: id };
            this.nodes.push(n);
            this.map.set(`${p.x},${p.z}|1`, n);
          }
          if (n && prev) link(prev, n);
          prev = n;
        });
        continue;
      }
      // On a wide road whose middle is taken (a ramp or pillars of the
      // elevated road), nodes go to the lanes either side instead.
      const pts = resample(e.pts, 9);
      let prevSet = [];
      pts.forEach((p, k) => {
        let set = [];
        const n = add(p.x, p.z);
        if (n) set = [n];
        else if (e.width >= 14) {
          const a = pts[Math.max(0, k - 1)], b = pts[Math.min(pts.length - 1, k + 1)], L = Math.hypot(b.x - a.x, b.z - a.z) || 1;
          const nx = -(b.z - a.z) / L, nz = (b.x - a.x) / L, o = e.width / 2 - 2.6;
          for (const sg of [1, -1]) {
            const m = add(p.x + nx * o * sg, p.z + nz * o * sg);
            if (m) set.push(m);
          }
        }
        for (const m of set) for (const q of prevSet) link(q, m);
        made.push(...set);
        if (set.length) prevSet = set;
      });
      prev = made.at(-1) || null;
      for (const n of made) n.edge ??= e.id;
      // Alleys and exit stubs join the roads at their ends.
      if (e.kind !== "road" && made.length)
        for (const end of [made[0], made.at(-1)]) {
          const near = this.nodes
            .filter((o) => o !== end && !made.includes(o))
            .map((o) => ({ o, d: distance(o, end) }))
            .filter((v) => v.d < 11)
            .sort((a, b) => a.d - b.d)
            .slice(0, 3);
          for (const { o } of near) link(end, o);
        }
    }
    this.graph = graph;
  }
  stripBypasses() {
    this.selfClear = null; // (node ids are about to be reused)
    this.baseNodeCount ??= this.nodes.length;
    this.nodes.length = this.baseNodeCount;
    for (const n of this.nodes)
      n.neighbors = n.neighbors.filter((id) => id < this.baseNodeCount);
  }
  buildBypasses() {
    // V2.1: holes broken through low-rise buildings become nodes linked to
    // what they can see, so a corridor through a building is a route.
    for (const h of this.holes || []) {
      const n = { x: h.x, z: h.z, id: this.nodes.length, neighbors: [] };
      if (!this.clear(n, n)) continue;
      const links = this.nodes
        .filter((o) => !o.level)
        .map((o) => ({ o, d: distance(n, o) }))
        .filter((v) => v.d < 14 && v.d > 0.5)
        .sort((a, b) => a.d - b.d);
      firstClear(links, 8, (v) => this.clear(n, v.o));
      if (!links.length) continue;
      this.nodes.push(n);
      for (const { o } of links) {
        n.neighbors.push(o.id);
        o.neighbors.push(n.id);
      }
    }
    // (The nodes within 28 m of a corner: from a 28 m bucket grid of the
    // nodes instead of measuring to every node; sorted by distance, ties in
    // node order, as a stable sort of the whole list gives.)
    const R = 28, buckets = new Map(), key = (gx, gz) => gx * 65536 + gz;
    const file = (o) => {
      const k = key(Math.floor(o.x / R), Math.floor(o.z / R));
      let list = buckets.get(k);
      if (!list) buckets.set(k, (list = []));
      list.push(o);
    };
    const wrecks = this.solids.filter((b) => b.kind === "wreck");
    if (wrecks.length) for (const o of this.nodes) file(o);
    for (const w of wrecks)
      for (const x of [w.x - w.w / 2 - 1.8, w.x + w.w / 2 + 1.8])
        for (const z of [w.z - w.d / 2 - 1.8, w.z + w.d / 2 + 1.8]) {
          const n = { x, z, id: this.nodes.length, neighbors: [] };
          if (!this.clear(n, n)) continue;
          const links = [];
          const gx = Math.floor(x / R), gz = Math.floor(z / R);
          for (let i = gx - 1; i <= gx + 1; i++)
            for (let j = gz - 1; j <= gz + 1; j++)
              for (const o of buckets.get(key(i, j)) || []) {
                const d = distance(n, o);
                if (d < R) links.push({ o, d });
              }
          links.sort((a, b) => a.d - b.d || a.o.id - b.o.id);
          firstClear(links, 12, (v) => this.clear(n, v.o));
          if (!links.length) continue;
          this.nodes.push(n);
          file(n);
          for (const { o } of links) {
            n.neighbors.push(o.id);
            o.neighbors.push(n.id);
          }
        }
  }
  // Wrecks on an elevated deck: lane nodes up there beside each, so a deck
  // with a wreck on one side is still a way on the other (one across the
  // whole deck shuts it).
  buildDeckBypasses() {
    for (const w of this.deckWrecks || []) {
      const op = (this.decks || []).find((o) => o.id === w.op);
      if (!op?.pts?.length || op.curved) continue;
      const a = op.pts[0], b = op.pts.at(-1), L = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const ux = (b.x - a.x) / L, uz = (b.z - a.z) / L, s = (w.x - a.x) * ux + (w.z - a.z) * uz;
      const lane = (op.W ?? 8.6) / 2 - CONFIG.policeRadius - 0.3;
      const reach = Math.max(w.w, w.d) / 2 + 3;
      for (const side of [-1, 1])
        for (const ds of [-reach, 0, reach]) {
          const t = s + ds;
          if (t < (op.R ?? 28) || t > L - (op.R ?? 28)) continue;
          const n = { x: a.x + ux * t - uz * side * lane, z: a.z + uz * t + ux * side * lane, id: this.nodes.length, neighbors: [], level: 1, op: w.op };
          if (!this.clear(n, n)) continue;
          const links = this.nodes.filter((o) => o.level === 1 && o.op === w.op && !o.dead && distance(n, o) < 16 && distance(n, o) > 0.5 && this.clear(n, o));
          if (!links.length) continue;
          this.nodes.push(n);
          for (const o of links) {
            n.neighbors.push(o.id);
            o.neighbors.push(n.id);
          }
        }
    }
  }
  setSolids(solids) {
    this.stripBypasses();
    this.solids = solids;
    this.buildBypasses();
    this.buildDeckBypasses();
    this.revision++;
  }
  addExit(exit) {
    this.stripBypasses();
    this.exit = exit;
    const gate = exit.gate ?? 140;
    for (let forward = gate - 40; forward <= gate + 10; forward += 10) {
      const x = exit.dx ? exit.dx * forward : exit.x,
        z = exit.dz ? exit.dz * forward : exit.z,
        key = `${x},${z}`;
      if (this.map.has(key)) continue;
      const n = { x, z, id: this.nodes.length, neighbors: [] };
      this.nodes.push(n);
      this.map.set(key, n);
      const prev = this.map.get(`${x - exit.dx * 10},${z - exit.dz * 10}`);
      if (prev) {
        n.neighbors.push(prev.id);
        prev.neighbors.push(n.id);
      }
    }
    this.baseNodeCount = this.nodes.length;
    this.buildBypasses();
    this.buildDeckBypasses();
    this.revision++;
  }
  allowed(point) {
    if (Math.abs(point.x) <= this.bound && Math.abs(point.z) <= this.bound) return true;
    if (!this.exit) return false;
    const e = this.exit,
      gate = e.gate ?? 140,
      forward = point.x * e.dx + point.z * e.dz,
      lateral = (point.x - e.x) * e.dz - (point.z - e.z) * e.dx;
    return forward >= gate - 46 && forward <= gate + 14 && Math.abs(lateral) <= 8;
  }
  // V2.1: the overpass came down: its deck leaves the network.
  killOverpass(id) {
    (this.deadOps ||= new Set()).add(id);
    for (const n of this.nodes) if (n.op === id && n.level === 1) n.dead = true;
    this.revision++;
  }
  // The solids' grid, rebuilt when the list is replaced or a box in it
  // was moved (solidsMoved(): a shoved wreck - its box must be found where
  // it lies now, as a scan of the list would).
  solidGrid() {
    if (!this.grid || this.grid.solids !== this.solids || this.grid.size !== this.solids.length) {
      this.grid = new SolidGrid(this.solids);
      this.grid.size = this.solids.length;
    }
    return this.grid;
  }
  solidsMoved() {
    this.grid = null;
  }
  clear(a, b, radius) {
    if (a.dead || b.dead) return false;
    // A node's own spot (is it clear at all?): the same answer until the
    // solids change or move, so it is worked out once per node.
    if (a === b && radius === undefined && !a.level && a.id != null && this.nodes[a.id] === a) {
      const grid = this.solidGrid();
      let c = this.selfClear;
      if (!c || c.grid !== grid || c.revision !== this.revision || c.ok.length < this.nodes.length) c = this.selfClear = { grid, revision: this.revision, ok: new Int8Array(this.nodes.length + 64) };
      const known = c.ok[a.id];
      if (known) return known === 1;
      const ok = this.clearUncached(a, b, radius);
      c.ok[a.id] = ok ? 1 : 2;
      return ok;
    }
    return this.clearUncached(a, b, radius);
  }
  clearUncached(a, b, radius) {
    if (a.dead || b.dead) return false;
    const la = a.level || 0, lb = b.level || 0;
    if (la === 1 || lb === 1) {
      // On the deck there is nothing in the way (its parapets keep cars
      // on it); level changes only at a ramp foot.
      const op = a.op ?? b.op;
      if (this.deadOps?.has(op)) return false;
      // (Wrecks lying on this deck are in the way up there.)
      if (la === lb) return !this.deckWrecks?.length || clearSegment(a, b, this.deckWrecks.filter((w) => w.op === op), radius);
      return !!(a.foot || b.foot) && distance(a, b) < 10;
    }
    if (!this.allowed(a) || !this.allowed(b)) return false;
    if (this.ground && !this.level(a, b)) return false;
    const r = radius === undefined ? CONFIG.policeRadius + 0.25 : radius;
    return this.solidGrid().clear(a, b, r);
  }
  // No step steeper than an ordinary car climbs along the straight line.
  level(a, b) {
    const L = distance(a, b), n = Math.max(1, Math.ceil(L / 1.5));
    let prev = this.ground(a.x, a.z);
    for (let k = 1; k <= n; k++) {
      const h = this.ground(a.x + ((b.x - a.x) * k) / n, a.z + ((b.z - a.z) * k) / n);
      if (Math.abs(h - prev) > (0.42 * L) / n + 0.05) return false;
      prev = h;
    }
    return true;
  }
  nearest(point, visibleFrom = null, radius = CONFIG.policeRadius - 0.02) {
    const level = point.level || 0;
    // (DESERT MINE: a junction on the same level as the point first; one
    // up or down a cliff only when there is none.)
    const gy = this.ground ? this.ground(point.x, point.z) : 0;
    // Nodes in order of distance (ties: node order), taken one at a time
    // from a heap until one is clear - the answer is usually among the
    // first few, so the whole list is never sorted.
    const cand = [], ds = [];
    for (const n of this.nodes)
      if (!n.dead && (n.level || 0) === level) {
        cand.push(n);
        ds.push(distance(n, point) + (this.ground && Math.abs(this.ground(n.x, n.z) - gy) > 3 ? 400 : 0));
      }
    const m = cand.length, heap = new Int32Array(m);
    for (let i = 0; i < m; i++) heap[i] = i;
    const less = (i, j) => ds[i] < ds[j] || (ds[i] === ds[j] && i < j);
    const down = (k, size) => {
      for (;;) {
        const l = 2 * k + 1, r = l + 1;
        let top = k;
        if (l < size && less(heap[l], heap[top])) top = l;
        if (r < size && less(heap[r], heap[top])) top = r;
        if (top === k) return;
        const t = heap[k];
        heap[k] = heap[top];
        heap[top] = t;
        k = top;
      }
    };
    for (let k = (m >> 1) - 1; k >= 0; k--) down(k, m);
    for (let size = m; size > 0; ) {
      const n = cand[heap[0]];
      heap[0] = heap[--size];
      down(0, size);
      if (this.clear(n, n) && (!visibleFrom || this.clear(visibleFrom, n, radius))) return n;
    }
    return null;
  }
  // `avoid` ({x, z, radius, penalty}) adds cost near a point so V1.8 front
  // blockers can take a parallel street around the player instead of queuing
  // behind it on the same road.
  // (avoid may be a list: a front blocker's detour, a chokepoint that is
  // full, the spot a car was stuck at.)
  findPath(start, goal, radius, avoid = null) {
    // (No junction in a clear line for a police car's width - a car out on
    // a quay strip between the stalls: one seen through a narrower gap.)
    const from = this.nearest(start, start, radius) || this.nearest(start, start, 0.7),
      to = this.nearest(goal);
    if (!from || !to) return [];
    const path = this.search(from, to, avoid);
    if (path.length) return path;
    // The node nearest the goal may be cut off from this part of the graph
    // (a dead-end yard lane beyond a wall): try the next nearest ones that
    // see the goal in a clear line, at most three.
    const level = goal.level || 0;
    const others = this.nodes
      .filter((n) => n !== to && !n.dead && (n.level || 0) === level && distance(n, goal) < 30)
      .sort((a, b) => distance(a, goal) - distance(b, goal));
    let tried = 0;
    for (const n of others) {
      if (tried >= 3) break;
      if (!this.clear(n, n) || !this.clear(n, goal)) continue;
      tried++;
      const alt = this.search(from, n, avoid);
      if (alt.length) return alt;
    }
    return [];
  }
  search(from, to, avoid = null) {
    this.searches++;
    const avoids = !avoid ? [] : Array.isArray(avoid) ? avoid : [avoid];
    // A goal found unreachable from this part of the graph (the player
    // boxed in by wrecks, say) stays so until the solids change: answer at
    // once instead of walking the whole graph again for every police car.
    const miss = this.unreachable?.get(to.id);
    if (miss && miss.revision === this.revision && miss.explored.has(from.id)) return [];
    const open = new Set([from.id]),
      came = new Map(),
      g = new Map([[from.id, 0]]);
    const h = (n) => distance(n, to);
    while (open.size) {
      let id = -1,
        best = Infinity;
      for (const candidate of open) {
        const f = g.get(candidate) + h(this.nodes[candidate]);
        if (f < best) {
          best = f;
          id = candidate;
        }
      }
      if (id === to.id) {
        const path = [to];
        while (came.has(id)) {
          id = came.get(id);
          path.push(this.nodes[id]);
        }
        return path.reverse().map((n) => (n.level || n.foot ? { x: n.x, z: n.z, level: n.level || 0, op: n.op, foot: n.foot } : { x: n.x, z: n.z }));
      }
      open.delete(id);
      for (const next of this.nodes[id].neighbors) {
        if (!this.clear(this.nodes[id], this.nodes[next])) continue;
        const node = this.nodes[next];
        // avoid.segment: penalise a road stretch that passes the avoid point
        // (not just nodes near it) - nodes are far apart on a long block.
        let extra = 0;
        for (const a of avoids)
          if (a.segment ? segmentDistance(this.nodes[id], node, a) < a.radius : next !== to.id && distance(node, a) < a.radius) extra += a.penalty;
        const cost =
          g.get(id) +
          distance(this.nodes[id], node) +
          extra;
        if (cost < (g.get(next) ?? Infinity)) {
          came.set(next, id);
          g.set(next, cost);
          open.add(next);
        }
      }
    }
    // Every node reachable from `from` was explored: remember it.
    (this.unreachable ||= new Map()).set(to.id, { revision: this.revision, explored: new Set(g.keys()) });
    return [];
  }
  spawn(player, fleet, id, generation = 0, camera = null) {
    const view = spawnView(camera);
    if (!view) return null;
    const heading = Number.isFinite(player.angle)
      ? player.angle
      : Math.atan2(-player.vx, -player.vz);
    const fx = -Math.sin(heading),
      fz = -Math.cos(heading);
    const candidates = this.nodes.filter((n) => {
      const d = distance(n, player),
        forward = (n.x - player.x) * fx + (n.z - player.z) * fz;
      return (
        (this.baseNodeCount === undefined || n.id < this.baseNodeCount) &&
        !n.level &&
        this.clear(n, n) &&
        // (Never on a chokepoint - a gangway, the pier, a ramp - or at
        // its mouths: a car arriving there would jam it.)
        !(this.chokes || []).some((k) => nearChoke(k, n)) &&
        // (Nor up on a ship's deck or round a lighthouse's loop: the ways
        // there are the narrow ones; a car arrives by them, one at a time.)
        !this.noSpawn?.(n) &&
        d >= 45 &&
        d <= 115 &&
        forward <= -12 &&
        fleet.every((c) => c.state !== "active" || distance(n, c) > 9) &&
        inspectSpawn(view, n, 0).outside &&
        inspectSpawn(view, n, Math.PI / 2).outside
      );
    });
    candidates.sort((a, b) => {
      const score = (n) =>
        distance(n, player) +
        Math.abs((n.x - player.x) * fz - (n.z - player.z) * fx) * 0.22;
      return score(a) - score(b) || a.id - b.id;
    });
    if (!candidates.length) return null;
    const shift = (id + generation) % Math.min(4, candidates.length);
    // At most four route searches a call: when the player cannot be reached
    // at all (boxed in by wrecks), each search walks the whole graph.
    for (let i = 0; i < Math.min(4, candidates.length); i++) {
      const n = candidates[(i + shift) % candidates.length],
        route = this.findPath(n, player);
      if (route.length < 2) continue;
      const next = route[1],
        length = distance(n, next),
        vx = ((next.x - n.x) / length) * 18,
        vz = ((next.z - n.z) / length) * 18;
      const angle = Math.atan2(-vx, -vz),
        visibility = inspectSpawn(view, n, angle);
      if (!visibility.outside) continue;
      return {
        x: n.x,
        z: n.z,
        angle,
        vx,
        vz,
        route,
        spawnProof: {
          ...visibility,
          distance: distance(n, player),
          forward: (n.x - player.x) * fx + (n.z - player.z) * fz,
          road: true,
          routeLength: route.length,
        },
      };
    }
    return null;
  }
}
