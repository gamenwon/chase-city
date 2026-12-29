// CARGO RUN (V2.0, 9th round: a short run). Two packages, two
// destinations - on PORT CITY ship A and ship B (up their gangways, into
// the marked zone on deck), on DOWNTOWN two delivery depots on open
// yards - one package for each. One at a time, any order: drive into a
// package to load it, drive into its destination's zone to unload it. The
// second delivery is the clear (no escape stage after it).
//
// Where the packages wait is chosen per run by REAL DRIVING distance
// (the road graph's route length, not a straight line): the first a short
// drive from the start, each package a medium drive from its destination,
// the second package a short drive on from the first destination, and the
// whole round trip about one minute at a chase. Only places on the town's
// level ground every class reaches by the roads (no mini passage, no
// lighthouse platform, no hill, no deck) - nothing behind a one-way detour.
//
// Once loaded a package stays on the car until it is unloaded: no crash,
// police ram, blast or splash knocks it off. Nothing destroys a package
// (blasts, CLEAR) and one a wreck lands on is moved clear beside it.
import { reachGrid, inWater } from "../world/reach.js";
import { PORT } from "../world/port.js";
import { surfaceOf } from "./wrecks.js";
import { groundHeight } from "./jumps.js";
import { shipZone, ACCESS } from "../world/port-access.js";
import { ItemGrid, attract, pull, connected, MAGNET } from "./magnet.js";
import { CONFIG } from "./config.js";
import { routeLength, fleetAt } from "./escape.js";

export const CARGO = Object.freeze({
  count: 2, // (V2.0 up to RC1: 6, then the escape gate)
  capacity: 1,
  time: 90, // (RC1: 300 s)
  // The clear's reward, paid on every clear (RC1: 800 for the 300 s run;
  // 130: about 180 coins a minute with the run's own coins, measured).
  reward: 130,
  // The police: a mission's own pressure (sim.pressure; RC1: 4 at the
  // start, one more every 10 s up to 8 at 40 s), [from s, cars]. The boss
  // truck as before (destroyer.js: 30-60 s in).
  police: 3,
  fleet: Object.freeze([[0, 3], [20, 4], [40, 5], [60, 6]]),
  // (Picking up: magnetic, the class's reach - vehicles.js
  // PICKUP_TUNING cargoRadius, magnet.js.)
  dropRadius: 6, // round the zone's centre
  // Unloading: anywhere the car's body is over the zone's frame (13 x 8 m)
  // or this close to its edge - no lining up on the marker.
  dropMargin: 1,
  clearance: 1.8, // a spot every class reaches with room to spare
  spacing: 18, // packages at least this far apart (and from a zone)
  // The run's legs by route length (m along the road graph): start ->
  // package 1, package 1 -> its zone, that zone -> package 2, package 2 ->
  // its zone; and the four together. A plan inside every band is drawn at
  // random; failing that, the nearest one.
  legs: Object.freeze({
    first: Object.freeze([50, 150]),
    carry: Object.freeze([190, 330]),
    between: Object.freeze([90, 260]),
    total: Object.freeze([760, 960]),
  }),
  // A ship's zone is up a gangway: a leg to or from one counts this many
  // metres more against its band (the slow climb and turn on the deck).
  deckExtra: 30,
});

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

// The nearest spot to (x, z) that the grid reaches and that is free: on
// dry mainland level ground, not on a lighthouse pier, not in a mini
// passage, not on a gangway or a hill.
function snap(L, grid, x, z, taken, max = 26) {
  const on = (Q) => (px, pz) => !!Q && ((px > Q.plat.x0 - 2 && px < Q.plat.x1 + 2 && pz > Q.plat.z0 - 2 && pz < Q.plat.z1 + 2) || (Math.abs(px - Q.x) < Q.w && Math.abs(pz) > Math.min(Math.abs(Q.z0), Math.abs(Q.z1)) - 1));
  const piers = [L.pier, ...(L.piers || [])].filter(Boolean).map(on);
  const ok = (px, pz) =>
    !piers.some((f) => f(px, pz)) &&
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

// Every place a package may wait on this layout (one per anchor, apart,
// clear of `avoid` - the delivery zones), each reachable by a car of the
// largest player radius with clearance, so by all five classes.
export function cargoSpots(L, avoid = []) {
  const grid = reachGrid(L, CARGO.clearance);
  const taken = avoid.map((a) => ({ x: a.x, z: a.z }));
  const out = [];
  for (const a of anchors(L)) {
    const s = snap(L, grid, a.x, a.z, taken);
    if (s) taken.push(s), out.push({ ...s, kind: a.kind });
  }
  return out;
}

// The destinations: PORT ship A and ship B; DOWNTOWN (no ships) two
// delivery depots on open yards. Each a colour, a letter and a zone.
export const DESTS = Object.freeze({
  ship: [{ letter: "A", color: 0xf08a3c }, { letter: "B", color: 0x4f9be8 }],
  depot: [{ letter: "A", color: 0xf08a3c }, { letter: "B", color: 0x4f9be8 }],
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
  return out;
}

export { routeLength };
const outside = ([lo, hi], v) => (v < lo ? lo - v : v > hi ? v - hi : 0);
// The run's plan: which spot holds package 1 (for dests[first]) and which
// package 2 (for the other), by route length from `from` (the start).
// Package 1 is the nearer of the two from the start, by road and in a
// straight line (the HUD arrow points at the nearest waiting package), so
// the run plays start -> 1 -> its zone -> 2 -> its zone. Returns
// { spots: [s1, s2], dests: [d1, d2], legs: [4 lengths], off } (off: metres
// outside the bands, 0 for a plan inside them all; a leg to or from a
// ship's deck weighed CARGO.deckExtra m longer).
export function planCargo(nav, from, spots, dests, rng = Math.random, prune = true) {
  const B = CARGO.legs, deck = (d) => (d.kind === "ship" ? CARGO.deckExtra : 0);
  const first = rng() < 0.5 ? 0 : 1, order = [dests[first], dests[1 - first]];
  // (A route is never shorter than the straight line: with `prune`, one
  // that cannot be inside its band is not searched for.)
  const len = (a, b, max) => (prune && Math.hypot(a.x - b.x, a.z - b.z) > max ? Infinity : routeLength(nav, a, b));
  const info = spots.map((s) => ({ s, start: len(from, s, B.first[1]), straight: Math.hypot(s.x - from.x, s.z - from.z), to: order.map((d) => len(s, d.zone, B.carry[1])) }));
  const ok = [], all = [];
  for (const a of info) {
    if (!Number.isFinite(a.start) || !Number.isFinite(a.to[0])) continue;
    for (const b of info) {
      if (b === a || !Number.isFinite(b.to[0]) || !Number.isFinite(b.to[1])) continue;
      if (!(a.straight < b.straight && !(b.start <= a.start))) continue;
      // (Zone 1 -> package 2: the same roads as package 2 -> zone 1.)
      const legs = [a.start, a.to[0], b.to[0], b.to[1]];
      const e = [0, deck(order[0]), deck(order[0]), deck(order[1])], w = legs.map((v, i) => v + e[i]);
      const total = w[0] + w[1] + w[2] + w[3];
      const off = outside(B.first, w[0]) + outside(B.carry, w[1]) + outside(B.between, w[2]) + outside(B.carry, w[3]) + outside(B.total, total);
      const p = { spots: [a.s, b.s], dests: order, legs: legs.map(Math.round), off };
      all.push(p);
      if (off === 0) ok.push(p);
    }
  }
  if (ok.length) return ok[Math.min(ok.length - 1, Math.floor(rng() * ok.length))];
  if (!all.length && prune) return planCargo(nav, from, spots, dests, () => first / 2 + 0.25, false);
  return all.sort((p, q) => p.off - q.off)[0] || null;
}

export function setupCargo(sim) {
  const L = sim.layout, ships = L.ships || [];
  sim.pickups = [];
  const rng = sim.random || Math.random;
  // (PORT: the two ships; DOWNTOWN: two depots.)
  const list = ships.length >= 2 || !ships.length ? cargoDests(L, rng) : [];
  const empty = () => (sim.cargo = { carried: [], delivered: 0, zones: {}, seen: 0, seenImpact: 0, drops: 0, relocations: 0 });
  if (list.length < 2) return empty();
  const spots = cargoSpots(L, list.map((d) => d.zone));
  const plan = planCargo(sim.navigation, sim.player, spots, list, rng);
  if (!plan) return empty();
  const dests = Object.fromEntries(list.map((d) => [d.key, d]));
  plan.spots.forEach((s, i) => {
    const d = plan.dests[i];
    sim.pickups.push({ id: sim.pickups.length, x: s.x, z: s.z, y: 0, level: 0, taken: false, cargo: true, ship: d.key, dest: d.kind, place: s.kind, tint: d.color, state: "waiting", home: { x: s.x, z: s.z, y: 0, level: 0 }, name: `CARGO → ${d.label}` });
  });
  const zones = {};
  for (const d of list) {
    const z = { ...d.zone, label: d.label };
    zones[d.key] = z;
    sim.pickups.push({ id: sim.pickups.length, x: z.x, z: z.z, y: z.y, taken: false, drop: true, locked: true, ship: d.key, dest: d.kind, name: `${d.label} 하역 구역` });
    // (A crate stands in the zone for the package delivered there.)
    sim.pickups.push({ id: sim.pickups.length, x: z.x, z: z.z + z.sd * (d.kind === "ship" ? 3.4 : 5.5), y: z.y, taken: false, delivered: true, locked: true, ship: d.key, dest: d.kind });
  }
  const ids = ships.slice(0, 2).map((s) => s.id);
  sim.pressure = { level: 0, fleet: fleetAt(CARGO.fleet, 0), boss: true };
  sim.cargo = { carried: [], delivered: 0, zones, dests, plan: plan.dests.map((d) => d.key), legs: plan.legs, legsOff: plan.off, shipIds: ids, seen: sim.eventId || 0, seenImpact: sim.impactId || 0, drops: 0, relocations: 0, lastCheck: 0, log: [] };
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

// The mission's rules on top: the last package delivered is the clear.
export function cargoMissionUpdate(sim, complete) {
  if (sim.pressure) sim.pressure.fleet = fleetAt(CARGO.fleet, sim.elapsed);
  updateCargo(sim);
  const c = sim.cargo;
  if (!c?.zones) return;
  if (c.delivered >= CARGO.count) complete(sim);
}

export function cargoGuide(sim) {
  const c = sim.cargo;
  if (!c?.zones) return null;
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
  if (c.delivered >= CARGO.count) return "운송 완료!";
  if (c.carried.length) return `DELIVER TO ${labelOf(sim, c.carried[0].ship)}`;
  return "화물을 주우세요";
}
