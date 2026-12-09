// CARGO RUN (PORT CITY, V2.0): six packages around the port - one on the
// lighthouse platform, five at random places on the mainland (the market,
// a warehouse, the shipyard, the distillery, the fountain plaza, the cargo
// yard, the café, the waterfront stalls), each on ground every vehicle
// class reaches by the roads (no mini passage needed). Three are for ship
// A, three for ship B. Any order, one at a time: drive into a package to
// load it, drive onto its ship and into the marked zone on the deck to
// unload it. Once loaded a package stays on the car until it is unloaded:
// no crash, police ram, blast or splash knocks it off (final polish:
// the drop mechanic was removed). Nothing destroys a package
// (blasts, CLEAR) and one a wreck lands on is moved clear beside it. All
// six delivered: the escape gate opens; through it before the clock runs
// out to finish.
import { reachGrid, inWater } from "../world/reach.js";
import { PORT } from "../world/port.js";
import { surfaceOf } from "./wrecks.js";
import { groundHeight } from "./jumps.js";
import { crossedExit } from "./escape.js";
import { shipZone, lighthouseZone, ACCESS } from "../world/port-access.js";
import { ItemGrid, attract, pull, connected, MAGNET } from "./magnet.js";
import { CONFIG } from "./config.js";

export const CARGO = Object.freeze({
  count: 6,
  perShip: 3,
  capacity: 1,
  time: 300, // (V2.0: 240 -> 300 s for the 39% bigger port; evaluated with automated runs)
  // (Picking up: magnetic, the class's reach - vehicles.js
  // PICKUP_TUNING cargoRadius, magnet.js.)
  dropRadius: 6, // round the zone's centre
  // Unloading: anywhere the car's body is over the zone's frame (13 x 8 m)
  // or this close to its edge - no lining up on the marker.
  dropMargin: 1,
  clearance: 1.8, // a spot every class reaches with room to spare
  spacing: 18, // packages at least this far apart
});
const TINT = { A: 0xf08a3c, B: 0x4f9be8 };

// Where packages may wait, by kind of place: anchor points on the layout.
function anchors(L) {
  const out = [];
  const push = (kind, x, z) => Number.isFinite(x) && Number.isFinite(z) && out.push({ kind, x, z });
  for (const m of L.modules || []) push(m.kind, m.x, m.z);
  for (const y of L.yards || []) push(y.kind, y.x ?? (y.x0 + y.x1) / 2, y.z ?? (y.z0 + y.z1) / 2);
  const wh = (L.buildings || []).filter((b) => b.warehouse || b.barrelStore);
  for (const b of wh) push("warehouse", b.x, b.z);
  const stalls = (L.features || []).flatMap((f) => f.flyers || []).filter((f) => f.kind === "fishStall" || (f.kind === "stall" && Math.abs(f.z) > PORT.quay - 8));
  for (const s of stalls) push("waterfront", s.x, s.z);
  return out;
}

// The nearest spot to (x, z) that the grid reaches and that is free:
// on dry mainland or the pier, not in a mini passage, not on a gangway.
function snap(L, grid, x, z, taken, max = 26, pier = false) {
  const on = (Q) => (px, pz) => !!Q && ((px > Q.plat.x0 - 2 && px < Q.plat.x1 + 2 && pz > Q.plat.z0 - 2 && pz < Q.plat.z1 + 2) || (Math.abs(px - Q.x) < Q.w && Math.abs(pz) > Math.min(Math.abs(Q.z0), Math.abs(Q.z1)) - 1));
  const onPier = on(L.pier);
  // (A second lighthouse pier, when there is one, holds no package: the
  // six stay one on the first lighthouse platform and five in the town.)
  const onOther = (L.piers || []).filter((Q) => Q !== L.pier).map(on);
  const ok = (px, pz) =>
    onPier(px, pz) === pier &&
    !onOther.some((f) => f(px, pz)) &&
    grid.reaches(px, pz, 0) &&
    !inWater(L, px, pz) &&
    (!L.ships?.length || Math.abs(pz) < PORT.quay + 30) &&
    !(L.miniPassages || []).some((q) => px > q.x0 - 2 && px < q.x1 + 2 && pz > q.z0 - 2 && pz < q.z1 + 2) &&
    !(L.mounds || []).some((m) => (m.deck || m.ramp) && Math.hypot(m.x - px, m.z - pz) < m.len + 3) &&
    // (Level ground only: a package waits at y 0, so never on a hill's
    // slope or crest, where a car passes over it metres up.)
    [[0, 0], [3, 0], [-3, 0], [0, 3], [0, -3]].every(([dx, dz]) => groundHeight(L.mounds || [], px + dx, pz + dz) < 0.25) &&
    taken.every((t) => Math.hypot(t.x - px, t.z - pz) >= CARGO.spacing);
  for (let r = 0; r <= max; r += 1)
    for (let k = 0, n = Math.max(1, Math.round(r * 2)); k < n; k++) {
      const a = (k / n) * Math.PI * 2, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
      if (ok(px, pz)) return { x: +px.toFixed(2), z: +pz.toFixed(2) };
    }
  return null;
}

// The six spots: the lighthouse platform's, then five places of different
// kinds picked at random (rng) - each reachable by a car of the largest
// player radius with clearance, so by all five classes.
export function cargoSpots(L, rng = Math.random, avoid = []) {
  const grid = reachGrid(L, CARGO.clearance);
  // (avoid: places already used, e.g. DOWNTOWN's delivery depots; a
  // package never waits in a delivery zone.)
  const taken = avoid.map((a) => ({ x: a.x, z: a.z }));
  const own = taken.length;
  const out = [];
  if (L.pier) {
    const [, b, c] = L.pier.loop;
    const s = snap(L, grid, (b[0] + c[0]) / 2, (b[1] + c[1]) / 2, taken, 14, true) || snap(L, grid, L.pier.x, (L.pier.z0 + L.pier.z1) / 2, taken, 10, true);
    if (s) taken.push(s), out.push({ ...s, kind: "lighthouse" });
  }
  const all = anchors(L);
  const kinds = [...new Set(all.map((a) => a.kind))];
  // (Shuffled kinds, one place each, then any place, until five.)
  for (let i = kinds.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [kinds[i], kinds[j]] = [kinds[j], kinds[i]];
  }
  const tryAt = (a) => {
    const s = snap(L, grid, a.x, a.z, taken);
    if (s) taken.push(s), out.push({ ...s, kind: a.kind });
    return !!s;
  };
  for (const k of kinds) {
    if (out.length >= CARGO.count) break;
    const of = all.filter((a) => a.kind === k);
    tryAt(of[Math.floor(rng() * of.length)]);
  }
  for (const a of all) {
    if (out.length >= CARGO.count) break;
    tryAt(a);
  }
  void own;
  return out.slice(0, CARGO.count);
}

// The destinations: ship A, ship B, lighthouse A and (where the harbour
// has a second one) lighthouse B; each a colour, a letter and a zone.
export const DESTS = Object.freeze({
  ship: [{ letter: "A", color: 0xf08a3c }, { letter: "B", color: 0x4f9be8 }],
  lighthouse: [{ letter: "LA", color: 0xd65db1 }, { letter: "LB", color: 0xe8c440 }],
  // DOWNTOWN (no ships, no lighthouse): two delivery depots on open yards.
  depot: [{ letter: "A", color: 0xf08a3c }, { letter: "B", color: 0x4f9be8 }],
  cap: { ship: 3, lighthouse: 2, depot: 3 }, // packages to one place at most (never all six)
});
// DOWNTOWN's depots: two open yards (depot, parking, construction, market,
// plaza) far apart, each with the zone's whole frame on ground every class
// reaches, level, and off the hills.
const DEPOT_KINDS = ["depot", "parking", "construction", "market", "plaza", "carwash"];
export const DEPOT = Object.freeze({ apart: 90, half: [6.5, 4] });
export function depotZones(L, rng = Math.random) {
  const grid = reachGrid(L, CARGO.clearance);
  const [hw, hd] = DEPOT.half;
  const fits = (x, z) =>
    [[0, 0], [hw, hd], [-hw, hd], [hw, -hd], [-hw, -hd], [hw, 0], [-hw, 0], [0, hd], [0, -hd]].every(([dx, dz]) => grid.reaches(x + dx, z + dz, 0) && groundHeight(L.mounds || [], x + dx, z + dz) < 0.25) &&
    !(L.miniPassages || []).some((q) => x > q.x0 - 8 && x < q.x1 + 8 && z > q.z0 - 8 && z < q.z1 + 8);
  const cands = [];
  for (const y of L.yards || []) {
    if (!DEPOT_KINDS.includes(y.kind)) continue;
    const cx = y.x ?? (y.x0 + y.x1) / 2, cz = y.z ?? (y.z0 + y.z1) / 2;
    if (!Number.isFinite(cx) || !Number.isFinite(cz)) continue;
    let spot = null;
    for (let r = 0; r <= 16 && !spot; r += 2)
      for (let k = 0, n = Math.max(1, r * 2); k < n && !spot; k++) {
        const a = (k / n) * Math.PI * 2, x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
        if (fits(x, z)) spot = { x: +x.toFixed(2), z: +z.toFixed(2), kind: y.kind };
      }
    if (spot) cands.push(spot);
  }
  for (let i = cands.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [cands[i], cands[j]] = [cands[j], cands[i]];
  }
  // The first pair (in that random order) a real drive apart; failing
  // that, the farthest pair.
  let best = null, bd = 0;
  for (let i = 0; i < cands.length && !(best && bd >= DEPOT.apart); i++)
    for (let j = i + 1; j < cands.length; j++) {
      const d = Math.hypot(cands[i].x - cands[j].x, cands[i].z - cands[j].z);
      if (d > bd) (best = { i, j }), (bd = d);
      if (d >= DEPOT.apart) break;
    }
  return [cands[best.i], cands[best.j]];
}
export function cargoDests(L, rng = Math.random) {
  const out = [];
  if (!(L.ships || []).length) {
    depotZones(L, rng).forEach((p, i) => out.push({ key: `D${"AB"[i]}`, kind: "depot", label: `DEPOT ${"AB"[i]}`, ...DESTS.depot[i], zone: { x: p.x, z: p.z, y: 0, sd: 1 } }));
    return out;
  }
  (L.ships || []).slice(0, 2).forEach((s, i) => out.push({ key: s.id, kind: "ship", label: `SHIP ${"AB"[i]}`, ...DESTS.ship[i], zone: shipZone(s) }));
  [L.pier, ...(L.piers || [])].filter(Boolean).slice(0, 2).forEach((P, i) => out.push({ key: DESTS.lighthouse[i].letter, kind: "lighthouse", label: `LIGHTHOUSE ${"AB"[i]}`, ...DESTS.lighthouse[i], zone: lighthouseZone(P), pier: i }));
  return out;
}
// Which package goes where (rng: the run's dice). Every destination gets
// at least one; the rest at random, at most DESTS.cap to one place; the
// package waiting on a lighthouse's platform never goes to that lighthouse.
export function planDeliveries(spots, dests, rng = Math.random) {
  const n = spots.length, count = Object.fromEntries(dests.map((d) => [d.key, 0]));
  const plan = [];
  for (const d of dests.slice(0, n)) plan.push(d.key), count[d.key]++;
  while (plan.length < n) {
    const open = dests.filter((d) => count[d.key] < DESTS.cap[d.kind]);
    const d = open[Math.floor(rng() * open.length)];
    plan.push(d.key), count[d.key]++;
  }
  for (let i = plan.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [plan[i], plan[j]] = [plan[j], plan[i]];
  }
  // (A platform's own package: swapped with one bound elsewhere.)
  const home = (s) => (s.kind === "lighthouse" ? dests.find((d) => d.kind === "lighthouse" && d.pier === (s.pier ?? 0))?.key : null);
  spots.forEach((s, i) => {
    if (plan[i] !== home(s)) return;
    const j = plan.findIndex((k, q) => q !== i && k !== home(s) && plan[i] !== home(spots[q]));
    if (j >= 0) [plan[i], plan[j]] = [plan[j], plan[i]];
  });
  return plan;
}

export function setupCargo(sim) {
  const L = sim.layout, ships = L.ships || [];
  sim.pickups = [];
  const rng = sim.random || Math.random;
  // (PORT: the two ships and the lighthouse(s); DOWNTOWN: two depots.)
  const list = ships.length >= 2 ? cargoDests(L) : !ships.length ? cargoDests(L, rng) : [];
  if (list.length < 2) {
    sim.cargo = { carried: [], delivered: 0, zones: {}, seen: 0, seenImpact: 0, drops: 0, relocations: 0 };
    return;
  }
  const spots = ships.length ? cargoSpots(L, rng) : cargoSpots(L, rng, list.map((d) => d.zone));
  const dests = Object.fromEntries(list.map((d) => [d.key, d]));
  const plan = planDeliveries(spots, list, rng);
  spots.forEach((s, i) => {
    const d = dests[plan[i]];
    sim.pickups.push({ id: sim.pickups.length, x: s.x, z: s.z, y: 0, level: 0, taken: false, cargo: true, ship: d.key, dest: d.kind, place: s.kind, tint: d.color, state: "waiting", home: { x: s.x, z: s.z, y: 0, level: 0 }, name: `CARGO → ${d.label}` });
  });
  const zones = {};
  for (const d of list) {
    const z = { ...d.zone, label: d.label };
    zones[d.key] = z;
    sim.pickups.push({ id: sim.pickups.length, x: z.x, z: z.z, y: z.y, taken: false, drop: true, locked: true, ship: d.key, dest: d.kind, name: `${d.label} 하역 구역` });
    // (A crate stands in the zone for each package delivered there.)
    const k0 = plan.filter((k) => k === d.key).length;
    for (let k = 0; k < k0; k++) sim.pickups.push({ id: sim.pickups.length, x: z.x - 2.5 * (k0 - 1) / 2 + k * 2.5, z: z.z + z.sd * (d.kind === "ship" ? 3.4 : d.kind === "depot" ? 5.5 : 2.2), y: z.y, taken: false, delivered: true, locked: true, ship: d.key, dest: d.kind });
  }
  const ids = ships.slice(0, 2).map((s) => s.id);
  sim.cargo = { carried: [], delivered: 0, zones, dests, plan, shipIds: ids, seen: sim.eventId || 0, seenImpact: sim.impactId || 0, drops: 0, relocations: 0, lastCheck: 0, log: [] };
}

const labelOf = (sim, key) => sim.cargo?.dests?.[key]?.label ?? `SHIP ${key}`;

// A free spot on the same surface as `at` (a deck, a street): not in the
// water, not inside anything solid, at most 0.5 m off its height.
function freeSpot(sim, at, prefer = []) {
  const ref = surfaceOf(sim, at);
  const fits = (x, z, room) => {
    if (inWater(sim.layout, x, z)) return false;
    const s = surfaceOf(sim, { x, z, y: ref.y, level: ref.level, op: ref.op });
    if (s.level !== ref.level || Math.abs(s.y - ref.y) > 0.5) return false;
    return !(sim.nearSolids?.(x, z, 4 + room) || []).some((b) => (b.solid !== false) && Math.abs(b.x - x) < b.w / 2 + room && Math.abs(b.z - z) < b.d / 2 + room);
  };
  // (Room to drive at it first - not hugging a hatch or a wall - and only
  // where there is none, any free spot.)
  for (const room of [CARGO.clearance, 0.9]) {
    for (const p of prefer) if (fits(p.x, p.z, room)) return { x: p.x, z: p.z, y: ref.y, level: ref.level };
    for (let r = 1; r <= 14; r += 0.75)
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2, x = at.x + Math.cos(a) * r, z = at.z + Math.sin(a) * r;
        if (fits(x, z, room)) return { x, z, y: ref.y, level: ref.level };
      }
  }
  return null;
}

function note(sim, text) {
  sim.cargo.note = { text, at: sim.elapsed };
}

// Is the car (on `here`) in a delivery zone? Its body over the zone's
// frame (13 x 8 m along the lane) or near its edge, or within dropRadius of
// its centre; on the zone's own surface (a ship's deck, not the quay below
// it; level ground round a lighthouse, not the water or another level) and
// with nothing solid between the car and the frame.
export function inZone(sim, z, here = surfaceOf(sim, sim.player)) {
  if (!z) return false;
  const p = sim.player, r = (sim.vehicle?.stats?.radius ?? CONFIG.radius) + CARGO.dropMargin;
  const hw = ACCESS.zone.W / 2, hd = ACCESS.zone.D / 2, cz = z.z + (z.frameShift ?? 0);
  const dx = Math.abs(p.x - z.x), dz = Math.abs(p.z - cz);
  const over = dx <= hw + r && dz <= hd + r;
  if (!over && Math.hypot(z.x - p.x, z.z - p.z) >= CARGO.dropRadius) return false;
  if ((here.level || 0) !== 0 || Math.abs(here.y - (z.y || 0)) > MAGNET.maxRise) return false;
  // (The nearest point of the frame: the car reaches it on the same ground.)
  const q = { x: Math.max(z.x - hw, Math.min(z.x + hw, p.x)), z: Math.max(cz - hd, Math.min(cz + hd, p.z)), level: 0 };
  return Math.hypot(q.x - p.x, q.z - p.z) < 0.05 || connected(sim, p, here, q);
}

export function updateCargo(sim) {
  const c = sim.cargo, p = sim.player;
  if (!c?.zones) return;
  // (Loaded stays loaded: crashes, police, blasts and the harbour leave
  // it on the car.)
  for (const e of sim.events) if (e.id > c.seen) c.seen = e.id;
  for (const im of sim.impacts || []) if (im.id > c.seenImpact) c.seenImpact = im.id;
  const here = surfaceOf(sim, p);
  // Pick up: magnetic, within the class's reach, on the same surface with
  // nothing solid between (magnet.js); swept over the stretch driven this
  // step, so a fast car does not skip it. One at a time: nothing more is
  // picked up while a package is on board.
  if (c.carried.length < CARGO.capacity) {
    c.items ||= sim.pickups.filter((q) => q.cargo);
    const item = attract(sim, (c.grid ||= new ItemGrid()), c.items, "cargo", sim.previousPlayer, (q) => !q.taken && q.state === "waiting");
    if (item) {
      item.taken = true;
      item.state = "carried";
      item.takenAt = sim.elapsed;
      pull(sim, item);
      c.carried.push(item);
      c.log.push({ t: sim.elapsed, type: "pickup", id: item.id, ship: item.ship });
      note(sim, `화물 적재 · DELIVER TO ${labelOf(sim, item.ship)}`);
      sim.events.push({ id: ++sim.eventId, type: "pickup", x: item.x, z: item.z, time: sim.elapsed });
    }
  }
  // Unload in the carried package's zone (up on that deck, round that
  // lighthouse) as soon as the car is over its frame.
  const item = c.carried[0];
  for (const q of sim.pickups) if (q.drop) q.locked = !item || item.ship !== q.ship;
  if (item && inZone(sim, c.zones[item.ship], here)) {
    const z = c.zones[item.ship];
    c.carried = [];
    item.state = "delivered";
    const slot = sim.pickups.find((q) => q.delivered && q.locked && q.ship === item.ship);
    if (slot) slot.locked = false;
    c.delivered++;
    c.log.push({ t: sim.elapsed, type: "deliver", ship: item.ship, dest: item.dest });
    note(sim, `하역 완료 · ${c.delivered}/${CARGO.count}`);
    sim.events.push({ id: ++sim.eventId, type: "pickup", x: z.x, z: z.z, time: sim.elapsed, drop: true });
  }
  // Never out of reach: a waiting package something solid
  // (a wreck, rubble) came down on is moved clear beside it.
  if (sim.elapsed - c.lastCheck > 0.5) {
    c.lastCheck = sim.elapsed;
    for (const q of sim.pickups) {
      if (!q.cargo || q.taken) continue;
      const covered = (sim.nearSolids?.(q.x, q.z, 4) || []).some((b) => b.solid !== false && Math.abs(b.x - q.x) < b.w / 2 + 0.5 && Math.abs(b.z - q.z) < b.d / 2 + 0.5);
      if (!covered) continue;
      const s = freeSpot(sim, q);
      if (s) {
        Object.assign(q, { x: s.x, z: s.z, y: s.y, level: s.level });
        c.grid?.touch();
        c.relocations++;
      }
    }
  }
  while (sim.events.length > 64) sim.events.shift();
}

// The mission's rules on top: all six delivered opens the gate; through it
// is the end.
export function cargoMissionUpdate(sim, complete) {
  updateCargo(sim);
  const c = sim.cargo;
  if (!c?.zones) return;
  if (c.delivered >= CARGO.count && sim.escape.phase === "locked") {
    sim.openEscape();
    sim.mission.status = "escape";
    note(sim, `${sim.escape.exit.name} 열림 · 탈출!`);
  }
  if (sim.escape.phase === "open" && c.delivered >= CARGO.count && crossedExit(sim.previousPlayer, sim.player, sim.escape.exit)) {
    sim.escape.phase = "escaped";
    complete(sim);
  }
}

export function cargoGuide(sim) {
  const c = sim.cargo;
  if (!c?.zones) return null;
  if (c.delivered >= CARGO.count && sim.escape?.phase === "open") {
    const e = sim.escape.exit;
    return { x: e.anchor.x + e.dx * 16, z: e.anchor.z + e.dz * 16, name: e.name, only: true, color: 0x4cd9a0 };
  }
  const item = c.carried[0];
  if (item) {
    const z = c.zones[item.ship];
    return { x: z.x, z: z.z, y: z.y, name: `DELIVER TO ${labelOf(sim, item.ship)}`, only: true, color: item.tint };
  }
  return null; // (the nearest package: the arrow picks it)
}

// The HUD's note under the count: what to do now.
export function cargoNote(sim) {
  const c = sim.cargo;
  if (!c) return null;
  if (c.delivered >= CARGO.count) return "탈출 게이트로!";
  if (c.carried.length) return `DELIVER TO ${labelOf(sim, c.carried[0].ship)}`;
  return "화물을 주우세요";
}
