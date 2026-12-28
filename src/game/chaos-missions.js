// CHAOS MODE mission pool: short missions one after another (chaos-run.js
// picks, runs and rewards them). Data-driven: every mission is one entry
// here, and the same entries can serve a later DAILY MISSION list (pick
// by id instead of at random; nothing here knows how it was chosen).
//
// An entry:
//   id, category   "destroy" | "combat" | "collect" | "deliver" | "escape"
//   title          (inst) -> the HUD's mission name
//   quantity       [min, max] for counted missions (configurable)
//   maps           null = any map whose layout has what it needs
//   repeatable     may come again once done (counted, generated targets);
//                  a specific target (a gas station, a lighthouse) never
//                  comes back once destroyed: nothing is rebuilt
//   reward         the reward kind it prefers (chaos-run.js REWARDS)
//   available(sim, run)   null when it cannot be played now (no such
//                  target on this map, all destroyed, out of reach), else
//                  the data to start it with
//   start(sim, run, data) -> inst { need, have, ... }
//   event(sim, run, inst, ev)   a game event (player-made destruction,
//                  the boss down...): counts progress
//   tick(sim, run, inst)        polled progress (pickups, checkpoints)
//   valid(sim, run, inst)       still possible? (false: replaced at once,
//                  without penalty)
//   markers(sim, run, inst)     world markers [{ x, z, y?, label }]
//   stop(sim, run, inst)        clean up (its markers, its vehicles)
//
// Destruction is matched by what the game reports (chaos.js
// chaosDestroyed: kind, key, position; only destruction the player
// caused counts) against targets read from the map's layout.
import { createTarget } from "./target.js";
import { summonDestroyer } from "./destroyer.js";
import { bigTaken, RUSH } from "./coinrush.js";
import { groundHeight } from "./jumps.js";
import { overpassLocal } from "./overpass.js";
import { overpassHeight, overpassBase } from "../world/citygen.js";
import { inWater } from "./water.js";

export const POOL = Object.freeze({
  // A target this far away at most (no cross-map treks), at least this
  // close for a counted spot.
  reach: 170,
  checkpoint: Object.freeze({ min: 90, max: 165, radius: 8 }),
  delivery: Object.freeze({ pickMin: 45, pickMax: 120, dropMin: 70, dropMax: 150, pickRadius: 5.5, dropRadius: 7 }),
  // A destruction target's footprint margin for matching (m).
  margin: 4,
  bossCooldown: 150, // s between two BOSS missions
});

// The explosives of the "chain" mission (5th round): where they stand
// (from the car, then from each other), how close the car must come, how
// close a blast must go off to set one off, and its own blast (a strength
// like a fuel pump's: the cars round it go up in a chain).
export const EXPLOSIVE = Object.freeze({ min: 40, max: 130, apartMin: 30, apartMax: 90, touch: 3.2, caught: 7, strength: 2.6 });
function detonate(sim, m, b) {
  b.alive = false;
  b.goneAt = sim.elapsed;
  m.have = Math.min(m.need, m.have + 1);
  const p = sim.player;
  // (The player's: byPlayerCar - the blast does not hurt the car that set
  // it off, as a car it rams does not.)
  sim.events.push({ id: ++sim.eventId, type: "explosion", cause: "explosive", boom: b.id, byPlayerCar: true, strength: EXPLOSIVE.strength, x: b.x, z: b.z, y: b.y, time: sim.elapsed, delay: 0, chainDepth: 0, playerX: p.x, playerZ: p.z });
  if (sim.events.length > 64) sim.events.shift();
  if (sim.stats) sim.stats.explosions = (sim.stats.explosions || 0) + 1;
}

// V2.0 3rd round: every mission's difficulty numbers in one table, ready
// to be tuned per mission (and per stage of a run, below) after play
// testing. The values are the ones the missions always used: nothing
// plays differently until they are changed.
//   quantity   how many to destroy / collect: [min, max] picked at random
//              per mission, or a fixed number (1: a single target)
//   time       the mission's clock (s), run out = lost (chaos-run.js):
//              null = no clock; a number; { base, perMetre } (+ per metre
//              of the trip, straight line); { base, perCoin }
//   vehicles   mission vehicles it brings on: the target truck, the coin
//              van, the boss (only 1 is built for now: more than one
//              fleeing vehicle or boss at once is a later step)
//   repeat     may it come again in a run once done (a specific target
//              never does: nothing is rebuilt), and at most how many
//              times in one run (null: no cap)
//   + per mission: targetCar hits (bar segments) and spawn distance band.
// (6th round: buildings 3-5 -> 2-3 - each still takes 2-4 hits; the
// overpass at most twice a run - it had become a third of all missions.)
export const MISSION_TUNING = Object.freeze({
  hotdog: Object.freeze({ quantity: 1, time: null, vehicles: 0, repeat: Object.freeze({ allowed: false, maxPerRun: null }) }),
  rumWarehouse: Object.freeze({ quantity: 1, time: null, vehicles: 0, repeat: Object.freeze({ allowed: false, maxPerRun: null }) }),
  landmark: Object.freeze({ quantity: 1, time: null, vehicles: 0, repeat: Object.freeze({ allowed: false, maxPerRun: null }) }),
  gasStation: Object.freeze({ quantity: 1, time: null, vehicles: 0, repeat: Object.freeze({ allowed: false, maxPerRun: null }) }),
  lighthouse: Object.freeze({ quantity: 1, time: null, vehicles: 0, repeat: Object.freeze({ allowed: false, maxPerRun: null }) }),
  buildings: Object.freeze({ quantity: Object.freeze([2, 3]), time: null, vehicles: 0, repeat: Object.freeze({ allowed: true, maxPerRun: null }) }),
  overpass: Object.freeze({ quantity: 1, time: null, vehicles: 0, repeat: Object.freeze({ allowed: false, maxPerRun: 2 }) }),
  police: Object.freeze({ quantity: Object.freeze([2, 4]), time: null, vehicles: 0, repeat: Object.freeze({ allowed: true, maxPerRun: null }) }),
  boss: Object.freeze({ quantity: 1, time: null, vehicles: 1, repeat: Object.freeze({ allowed: true, maxPerRun: null }) }),
  // (5th round: real explosive drums on the road - quantity is how many;
  // see EXPLOSIVE below.)
  chain: Object.freeze({ quantity: Object.freeze([2, 3]), time: null, vehicles: 0, repeat: Object.freeze({ allowed: true, maxPerRun: null }) }),
  targetCar: Object.freeze({ quantity: 1, time: 75, vehicles: 1, hits: 3, spawn: Object.freeze({ min: 70, max: 120 }), repeat: Object.freeze({ allowed: true, maxPerRun: null }) }),
  bigCoins: Object.freeze({ quantity: Object.freeze([3, 5]), time: Object.freeze({ base: 20, perCoin: 15 }), vehicles: 1, repeat: Object.freeze({ allowed: true, maxPerRun: null }) }),
  delivery: Object.freeze({ quantity: 1, time: Object.freeze({ base: 20, perMetre: 0.15 }), vehicles: 0, repeat: Object.freeze({ allowed: true, maxPerRun: null }) }),
  checkpoint: Object.freeze({ quantity: 1, time: Object.freeze({ base: 12, perMetre: 0.15 }), vehicles: 0, repeat: Object.freeze({ allowed: true, maxPerRun: null }) }),
  // (Test mission, not in the pool yet: TEST_MISSIONS.)
  hiddenObject: Object.freeze({ quantity: 1, time: 120, vehicles: 0, spawn: Object.freeze({ min: 70, max: 170 }), findRadius: 3.5, repeat: Object.freeze({ allowed: true, maxPerRun: null }) }),
});
// Per-stage overrides, for later: [{ from: { missions: n } or { at: s },
// missions: { id: { ...fields of MISSION_TUNING to replace } } }], the
// last entry reached applies (by missions completed in the run, or the
// run's time). Empty: the table above as it is, all run long.
export const MISSION_STAGES = Object.freeze([]);

// V2.0 4th round, developer test panel (?dev): values tried in this page
// session only - never saved, never the release values. overrides: { id:
// { field: value } } on top of MISSION_TUNING; stages: a MISSION_STAGES
// list to try (null: the real one). A page reload clears both.
export const TUNING_SESSION = { overrides: {}, stages: null };
// Which of a mission's numbers its code reads (the rest of its row is
// documentation for now: vehicles; repeat.allowed is read once, when the
// mission list is built). maxPerRun: every mission (chaos-run.js capped).
export const TUNING_READS = Object.freeze({
  hotdog: ["maxPerRun"],
  rumWarehouse: ["maxPerRun"],
  landmark: ["maxPerRun"],
  gasStation: ["maxPerRun"],
  lighthouse: ["maxPerRun"],
  buildings: ["quantity", "maxPerRun"],
  overpass: ["maxPerRun"],
  police: ["quantity", "maxPerRun"],
  boss: ["maxPerRun"],
  chain: ["quantity", "maxPerRun"],
  targetCar: ["time", "hits", "spawn", "maxPerRun"],
  bigCoins: ["quantity", "time", "maxPerRun"],
  delivery: ["time", "maxPerRun"],
  checkpoint: ["time", "maxPerRun"],
  hiddenObject: ["quantity", "time", "spawn", "findRadius", "maxPerRun"],
});
const posInt = (v) => Number.isInteger(v) && v >= 1 && v <= 99;
const posNum = (v, max = 3600) => typeof v === "number" && Number.isFinite(v) && v > 0 && v <= max;
// Checks one field's value (null when fine, else why not).
export function tuningProblem(field, v) {
  switch (field) {
    case "quantity":
      return posInt(v) || (Array.isArray(v) && v.length === 2 && posInt(v[0]) && posInt(v[1]) && v[0] <= v[1]) ? null : "1-99 정수 또는 [최소, 최대]";
    case "time":
      if (v === null || posNum(v)) return null;
      if (v && typeof v === "object" && posNum(v.base) && (posNum(v.perMetre, 10) || posNum(v.perCoin, 600)) && Object.keys(v).length === 2) return null;
      return "null, 초(숫자), {base, perMetre} 또는 {base, perCoin}";
    case "hits":
      return posInt(v) && v <= 12 ? null : "1-12 정수";
    case "spawn":
      return v && posNum(v.min, 400) && posNum(v.max, 400) && v.min <= v.max && Object.keys(v).length === 2 ? null : "{min, max} (m)";
    case "findRadius":
      return posNum(v, 30) ? null : "0-30 m";
    case "maxPerRun":
      return v === null || posInt(v) ? null : "null 또는 1-99 정수";
    default:
      return "편집할 수 없는 항목";
  }
}
// Set (value) or clear (undefined) one session value. maxPerRun lives in
// repeat. Returns null, or the problem.
export function setTuningSession(id, field, value) {
  if (!MISSION_TUNING[id]) return "알 수 없는 미션";
  if (!TUNING_READS[id]?.includes(field)) return "이 미션에서 쓰지 않는 항목";
  const o = { ...(TUNING_SESSION.overrides[id] || {}) };
  if (value === undefined) {
    if (field === "maxPerRun") delete o.repeat;
    else delete o[field];
  } else {
    const why = tuningProblem(field, value);
    if (why) return why;
    if (field === "maxPerRun") o.repeat = Object.freeze({ ...MISSION_TUNING[id].repeat, maxPerRun: value });
    else o[field] = value;
  }
  if (Object.keys(o).length) TUNING_SESSION.overrides[id] = o;
  else delete TUNING_SESSION.overrides[id];
  return null;
}
// A stage list to try (validated): [{ from: { missions } | { at }, missions:
// { id: { field: value } } }]; null for the real one.
export function setTuningStages(list) {
  if (list === null) return (TUNING_SESSION.stages = null), null;
  if (!Array.isArray(list)) return "배열이어야 합니다";
  for (const [k, st] of list.entries()) {
    const f = st?.from;
    if (!f || typeof f !== "object" || !Object.keys(f).every((x) => (x === "missions" || x === "at") && Number.isFinite(f[x]) && f[x] >= 0))
      return `${k + 1}단계: from은 { missions: n } 또는 { at: 초 }`;
    if (!st.missions || typeof st.missions !== "object") return `${k + 1}단계: missions 객체가 필요합니다`;
    for (const [id, over] of Object.entries(st.missions)) {
      if (!MISSION_TUNING[id]) return `${k + 1}단계: 알 수 없는 미션 ${id}`;
      for (const [field, v] of Object.entries(over || {})) {
        const name = field === "repeat" ? "maxPerRun" : field;
        const val = field === "repeat" ? v?.maxPerRun : v;
        if (!TUNING_READS[id].includes(name)) return `${k + 1}단계 ${id}: 쓰지 않는 항목 ${field}`;
        const why = tuningProblem(name, val);
        if (why) return `${k + 1}단계 ${id}.${field}: ${why}`;
      }
    }
  }
  TUNING_SESSION.stages = list.map((st) => ({
    from: { ...st.from },
    missions: Object.fromEntries(
      Object.entries(st.missions).map(([id, over]) => [id, over.repeat ? { ...over, repeat: { ...MISSION_TUNING[id].repeat, ...over.repeat } } : { ...over }]),
    ),
  }));
  return null;
}
// Back to the release values.
export function resetTuningSession() {
  TUNING_SESSION.overrides = {};
  TUNING_SESSION.stages = null;
}
// What was changed, to paste into a report (only the changed values).
export function tuningSessionJson() {
  return JSON.stringify({ overrides: TUNING_SESSION.overrides, stages: TUNING_SESSION.stages }, null, 2);
}

// A mission's numbers now (the table, with the stage's overrides).
// (run.tuningStages: a run's own list instead - a test or a dev session
// trying stage values.)
export function missionTuning(id, run = null, elapsed = 0, stages = run?.tuningStages || TUNING_SESSION.stages || MISSION_STAGES) {
  const table = MISSION_TUNING[id];
  if (!table) return table;
  // (A developer test session's own values on top of the table.)
  const mine = TUNING_SESSION.overrides[id];
  const base = mine ? { ...table, ...mine } : table;
  if (!stages.length) return base;
  let over = null;
  for (const st of stages) {
    const f = st.from || {};
    const reached = (f.missions == null || (run?.completed || 0) >= f.missions) && (f.at == null || elapsed >= f.at);
    if (reached && st.missions?.[id]) over = st.missions[id];
  }
  return over ? { ...base, ...over } : base;
}
const tune = (sim, run, id) => missionTuning(id, run, sim?.elapsed || 0);
// How many: a [min, max] range picked at random, or a fixed number.
const quantityOf = (sim, q) => (Array.isArray(q) ? pickInt(sim, q) : q);
// A mission's clock (s) for a trip of so many metres / so many coins.
const timeOf = (t, { metres = 0, coins = 0 } = {}) => (t == null ? 0 : typeof t === "number" ? t : t.perMetre != null ? Math.round(t.base + t.perMetre * metres) : t.base + (t.perCoin || 0) * coins);


const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
// (The buildings mission: how much nearer another building must be before
// the marker moves to it.)
const MARKER_SWITCH = 25;
const pickInt = (sim, [a, b]) => a + Math.floor(sim.random() * (b - a + 1));
const pick = (sim, list) => list[Math.floor(sim.random() * list.length)];
// The car down at a spot (within `up` m of the ground there), not on the
// elevated road over it. (Against the spot's own ground: a road over a
// hill crest is higher than 3 m, and a crate or a checkpoint there must
// still be reachable.)
const atSpot = (sim, q, up) => (sim.player.y || 0) - groundHeight(sim.layout.mounds || [], q.x, q.z) <= up;
// A mission object's height: the ground (or a ship's deck, a hill street)
// where it stands - never buried in a hill or a ramp (5th round: ~4-9 % of
// the spots were up to 4.6 m above y = 0, drawn inside the hill).
export const groundAt = (sim, q) => groundHeight(sim.layout?.mounds || [], q.x, q.z);
// Under the elevated road's deck (still up): hidden from the top camera.
export function covered(sim, q, room = 2) {
  for (const op of sim.overpasses || []) {
    if (op.state === "down" || op.broken) continue;
    const l = overpassLocal(op, q.x, q.z);
    if (l.s < 0 || l.s > op.L || Math.abs(l.lat) > (op.W || 10) / 2 + room) continue;
    if (overpassHeight(op, l.s) - overpassBase(op, l.s) > 1.5) return true;
  }
  return false;
}
// A spot a mission object can stand on and be seen: free, not under the
// deck. (place: its y set to the ground there.)
const open = (sim, q, room = 2.2) => !blocked(sim, q, room) && !covered(sim, q);
export function place(sim, q) {
  q.y = groundAt(sim, q);
  return q;
}
const inFoot = (b, x, z, m = POOL.margin) => Math.abs(x - b.x) <= b.w / 2 + m && Math.abs(z - b.z) <= b.d / 2 + m;
const bKey = (b) => `${Math.round(b.x)},${Math.round(b.z)}`;

// A building the game can break: its shop fronts smash (storefronts.js)
// and it can come down (collapse-buildings.js). Not the drive-through
// low-rises, the western fronts or PORT's special ones.
export function breakable(b) {
  if (!b || b.destructible || b.style === "western" || b.special) return false;
  if (!b.street) return true;
  return (b.street[0] || b.street[1] ? b.w >= 5 : false) || (b.street[2] || b.street[3] ? b.d >= 5 : false);
}
// Already wrecked (by anything): a destruction reported on it.
const goneAt = (run, b) => run.gone.some((g) => g.kinds !== "point" && inFoot(b, g.x, g.z, 1.5) && ["shop", "building", "sculpture"].includes(g.kind));

// Road points the car can drive to from where it is now (ground level,
// the road graph's own junctions and bends; not up on the elevated road,
// not footways), with their road distance from the player.
export function reachableSpots(sim) {
  const nav = sim.navigation;
  if (!nav?.nodes?.length) return [];
  const p = sim.player;
  const base = nav.baseNodeCount ?? nav.nodes.length;
  // (6th round: up on the elevated road, from the deck and down its ramps -
  // the nearest ground node under the deck can be a pocket of its own, and
  // every mission spot looked unreachable while the car was up there.)
  // (8th round: a deck that came down is no way anywhere - its nodes are
  // dead - and a car left with its level up there is on the street.)
  const deck = !!p.level && nav.nodes.some((n) => n.id < base && n.level && !n.dead);
  const near = [];
  for (const n of nav.nodes) {
    if (n.id >= base || n.dead || (deck ? !n.level : n.level)) continue;
    near.push({ n, d: dist(n, p) });
  }
  if (!near.length) return [];
  near.sort((a, b) => a.d - b.d);
  // (8th round: the road network as a car can drive it now - a link cut
  // by a wreck or rubble, at a police car's width, is not taken: a goal must not
  // go into a pocket whose only way in is blocked (a span's rubble across
  // the lanes under a viaduct). And not from a stub of its own: the node
  // nearest the car can be a two-node piece of road cut off by a ramp, the
  // car beside it still on the network - the largest network among the
  // nodes within a few metres more of the nearest.)
  const grow = (start) => {
    const seen = new Set([start.id]), queue = [start];
    for (let k = 0; k < queue.length; k++)
      for (const id of queue[k].neighbors) {
        if (seen.has(id)) continue;
        const m = nav.nodes[id];
        if (!m || (m.level && !deck)) continue;
        if (nav.link && !nav.link(queue[k], m)) continue;
        seen.add(id);
        queue.push(m);
      }
    return queue;
  };
  let queue = [], tried = new Set();
  for (const { n, d } of near.slice(0, 8)) {
    if (d > near[0].d + REACH_SLACK) break;
    if (tried.has(n.id)) continue;
    const q = grow(n);
    for (const m of q) tried.add(m.id);
    if (q.length > queue.length) queue = q;
  }
  return queue.filter((n) => n.id < base && !n.foot && !n.level && !(nav.noSpawn?.(n))).map((n) => ({ x: n.x, z: n.z, id: n.id }));
}
// (reachableSpots: how much farther than the nearest node another may be
// and still be where the car starts from.)
const REACH_SLACK = 12;
// Covered by something solid now (a wreck, rubble, a fallen span)?
export function blocked(sim, q, room = 2.2) {
  return (sim.nearSolids?.(q.x, q.z, 6 + room) || sim.solids || []).some((b) => b.solid !== false && Math.abs(b.x - q.x) < b.w / 2 + room && Math.abs(b.z - q.z) < b.d / 2 + room);
}
function spotBetween(sim, from, min, max, avoid = []) {
  const all = reachableSpots(sim).filter((q) => open(sim, q) && avoid.every((a) => dist(a, q) > 25));
  const ok = all.filter((q) => dist(q, from) >= min && dist(q, from) <= max);
  const list = ok.length ? ok : all.filter((q) => dist(q, from) >= min * 0.6);
  return list.length ? pick(sim, list) : null;
}

// A mission object covered by rubble / a wreck (or under a deck that
// came to be over it): moved to the nearest open road point, its height
// with it. false: nowhere left.
function relocate(sim, run, q, room = 2.2, keep = () => true) {
  if (open(sim, q, room)) return true;
  const s = reachableSpots(sim).filter((r) => open(sim, r) && keep(r)).sort((a, b) => dist(a, q) - dist(b, q))[0];
  if (!s) return false;
  q.x = s.x;
  q.z = s.z;
  place(sim, q);
  run.relocated++;
  return true;
}

// Shops, buildings, the gas station and lighthouses break in the
// locations runtime, which reports through chaosDestroyed. A sim with
// no runtime (headless tools) can never see them break, so those
// missions are not offered there (and are replaced if it goes away).
const live = (sim) => !!sim.liveDestruction;

// 7th round: a building is a target only if a car can actually ram it.
// A wall counts as a face it can be hit on when, straight out from it,
// a lane `lane` m wide (a car and some) is clear for `run` m - a run-up
// long enough for a full-speed hit and room to turn into it and away
// again: no other building, wall, pillar, fence, rubble or big tree in
// it, not the water, not off the map - and the lane meets a road point
// the car can drive to (`link` m). Its outer part (from `pocketFrom` m)
// is clear over `pocket` m: open road or ground to swing in from, not a
// gap between two walls. (Before, any building in reach was pointed at:
// a building closed in by its neighbours whose only free wall faces a
// 6 m service alley, an overpass ramp or pillars, a crane's feet -
// measured over 12 seeds: 3.5 % of DOWNTOWN's breakable buildings (0-8 %
// a seed), 3.2 % of PORT's. And the marker left the building as the car
// got within 12 m of it - see markers below.)
export const ACCESS = Object.freeze({ lane: 3.4, run: 14, pocket: 7, pocketFrom: 6, link: 9, refresh: 3 });
const FACES = [[0, 1], [0, -1], [1, 0], [-1, 0]];
const ACCESS_CACHE = new WeakMap();
// (Computed once per building and kept while nothing solid is added or
// taken away; wrecks, pushed aside, do not count. The road network it
// links to is the city's main ground network - not the part the car
// happens to be in, so a car parked in a dead end does not make every
// target look out of reach.)
function mainGround(nav) {
  const base = nav.baseNodeCount ?? nav.nodes.length;
  const ok = (n) => n && n.id < base && !n.level && !n.foot;
  const seen = new Set();
  let best = [];
  for (const n of nav.nodes) {
    if (!ok(n) || seen.has(n.id)) continue;
    const comp = [n];
    seen.add(n.id);
    for (let k = 0; k < comp.length; k++)
      for (const id of comp[k].neighbors || []) {
        const m = nav.nodes[id];
        if (!ok(m) || seen.has(id)) continue;
        seen.add(id);
        comp.push(m);
      }
    if (comp.length > best.length) best = comp;
  }
  const ids = new Set(best.map((n) => n.id)), segs = [];
  for (const n of best) {
    let alone = true;
    for (const id of n.neighbors || [])
      if (ids.has(id)) {
        alone = false;
        if (id > n.id) segs.push([n.x, n.z, nav.nodes[id].x, nav.nodes[id].z]);
      }
    if (alone) segs.push([n.x, n.z, n.x, n.z]);
  }
  return segs;
}
function accessCache(sim) {
  let c = ACCESS_CACHE.get(sim);
  if (!c) ACCESS_CACHE.set(sim, (c = { at: -Infinity, key: -1, segs: null, trees: [], faces: new Map() }));
  const now = sim.elapsed || 0;
  if (now - c.at >= ACCESS.refresh || now < c.at) {
    c.at = now;
    let solid = 0;
    for (const q of sim.solids || []) if (q.solid !== false && q.kind !== "wreck") solid++;
    if (solid !== c.key) {
      c.key = solid;
      c.faces.clear();
      c.segs ??= sim.navigation?.nodes?.length ? mainGround(sim.navigation) : [];
      c.trees = (sim.city?.props || []).filter((q) => q.kind === "bigTree" && q.state === "stand");
    }
  }
  return c;
}
const segDist = (x, z, [ax, az, bx, bz]) => {
  const dx = bx - ax, dz = bz - az, l = dx * dx + dz * dz;
  const t = l > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l)) : 0;
  return Math.hypot(x - ax - dx * t, z - az - dz * t);
};
// The faces of building b a car can ram: [{ nx, nz, x, z, run, sx, sz }]
// - the outward normal, the lane's middle on the wall, its clear length
// and the run-up start (`run` m out).
export function buildingAccess(sim, b) {
  const c = accessCache(sim);
  let faces = c.faces.get(b);
  if (faces) return faces;
  const A = ACCESS, bound = (sim.escape?.bound ?? 106) - 1.5;
  faces = [];
  for (const [nx, nz] of FACES) {
    const span = nx ? b.d : b.w, half = nx ? b.w / 2 : b.d / 2;
    if (span < A.lane) continue;
    // What is round this side's lanes (wrecks are pushed aside).
    const cx = b.x + nx * (half + A.run / 2), cz = b.z + nz * (half + A.run / 2), reach = A.run / 2 + span / 2 + A.pocket;
    const solids = (sim.nearSolids?.(cx, cz, reach) || sim.solids || []).filter((q) => q !== b && q.solid !== false && q.kind !== "wreck");
    const trees = c.trees.filter((t) => Math.abs(t.x - cx) < reach + 2 && Math.abs(t.z - cz) < reach + 2);
    const segs = c.segs.filter((sg) => Math.min(sg[0], sg[2]) < cx + reach + A.link && Math.max(sg[0], sg[2]) > cx - reach - A.link && Math.min(sg[1], sg[3]) < cz + reach + A.link && Math.max(sg[1], sg[3]) > cz - reach - A.link);
    if (!segs.length) continue;
    // (Ground the car cannot be on: off the map, the water - sampled on
    // a 1 m grid; solids and big trees against the lane's rectangles
    // exactly. Not the city raster: PORT's piers are drivable ground
    // outside it.)
    const ground = (x, z) => Math.abs(x) <= bound && Math.abs(z) <= bound && !inWater(sim.layout, x, z);
    // A box of the lane: from t0 to t1 m out, `w` m wide, round offset o.
    const box = (o, t0, t1, w) => {
      const xa = nx ? b.x + nx * (half + t0) : b.x + o - w / 2, xb = nx ? b.x + nx * (half + t1) : b.x + o + w / 2;
      const za = nz ? b.z + nz * (half + t0) : b.z + o - w / 2, zb = nz ? b.z + nz * (half + t1) : b.z + o + w / 2;
      return [Math.min(xa, xb), Math.max(xa, xb), Math.min(za, zb), Math.max(za, zb)];
    };
    const clear = ([x0, x1, z0, z1]) => {
      for (const q of solids) if (q.x + q.w / 2 > x0 && q.x - q.w / 2 < x1 && q.z + q.d / 2 > z0 && q.z - q.d / 2 < z1) return false;
      for (const t of trees) if (Math.hypot(Math.max(x0 - t.x, 0, t.x - x1), Math.max(z0 - t.z, 0, t.z - z1)) < 0.8) return false;
      const n = Math.max(1, Math.ceil(x1 - x0)), m = Math.max(1, Math.ceil(z1 - z0));
      for (let i = 0; i <= n; i++) for (let k = 0; k <= m; k++) if (!ground(x0 + ((x1 - x0) * i) / n, z0 + ((z1 - z0) * k) / m)) return false;
      return true;
    };
    // Lanes across the wall a metre apart, the middle one first.
    const offs = [];
    for (let o = -span / 2 + A.lane / 2; o <= span / 2 - A.lane / 2 + 1e-6; o += 1) offs.push(o);
    offs.sort((p, q) => Math.abs(p) - Math.abs(q));
    for (const o of offs) {
      const at = (t, w) => (nx ? [b.x + nx * (half + t), b.z + o + w] : [b.x + o + w, b.z + nz * (half + t)]);
      if (!clear(box(o, 0.3, A.pocketFrom, A.lane)) || !clear(box(o, A.pocketFrom, A.run, A.pocket))) continue;
      let linked = false;
      for (let t = 2; !linked && t <= A.run + 1e-6; t += 1) {
        const [x, z] = at(t, 0);
        linked = segs.some((sg) => segDist(x, z, sg) <= A.link);
      }
      if (!linked) continue;
      const [x, z] = at(0, 0), [sx, sz] = at(A.run, 0);
      faces.push({ nx, nz, x, z, run: A.run, sx, sz });
      break;
    }
  }
  c.faces.set(b, faces);
  return faces;
}
export const accessible = (sim, b) => buildingAccess(sim, b).length > 0;
// A target building of a kind (brand / role) still standing and in reach
// (and, 7th round, one the car can ram: buildingAccess - asked last, and
// only until `enough` are found). near: also the ones within 12 m (a
// target already being worked on stays one).
function buildingTargets(sim, run, test, near = false, enough = Infinity) {
  const p = sim.player, out = [];
  for (const b of sim.layout.buildings || []) {
    if (!(test(b) && breakable(b) && !goneAt(run, b) && dist(b, p) <= POOL.reach && (near || dist(b, p) > 12))) continue;
    if (!accessible(sim, b)) continue;
    out.push(b);
    if (out.length >= enough) break;
  }
  return out;
}
function buildingMission({ id, title, test, reward = "exclusive", label = (b) => (b.brand ? b.brand.toUpperCase() : ""), tag = null }) {
  return Object.freeze({
    id,
    category: "destroy",
    title: (m) => (typeof title === "function" ? title(m) : title),
    repeatable: MISSION_TUNING[id].repeat.allowed,
    reward,
    available(sim, run) {
      if (!live(sim)) return null;
      const list = buildingTargets(sim, run, test);
      return list.length ? { b: pick(sim, list) } : null;
    },
    start: (sim, run, d) => ({ need: 1, have: 0, b: d.b, key: bKey(d.b), label: label(d.b), tag }),
    event(sim, run, m, ev) {
      if (ev.type === "destroyed" && ["shop", "building", "sculpture", "depot", "gas"].includes(ev.kind) && inFoot(m.b, ev.x, ev.z)) m.have = 1;
    },
    // (Wrecked by something the player did not do: impossible now.)
    valid: (sim, run, m) => m.have > 0 || (live(sim) && !run.gone.some((g) => !g.byPlayer && ["shop", "building"].includes(g.kind) && inFoot(m.b, g.x, g.z, 1.5) && g.at >= m.startedAt)),
    markers: (sim, run, m) => [{ x: m.b.x, z: m.b.z, y: (m.b.h || 8) + 2, label: m.tag || m.label || "TARGET" }],
  });
}

export const CHAOS_MISSIONS = Object.freeze([
  // ---- destruction ----
  Object.freeze({
    id: "gasStation",
    category: "destroy",
    title: () => "주유소 폭파",
    repeatable: MISSION_TUNING.gasStation.repeat.allowed,
    reward: "shield",
    available(sim, run) {
      const g = sim.layout.locations?.gas;
      if (!g || !live(sim) || dist(g, sim.player) > POOL.reach + 40) return null;
      if (run.gone.some((q) => q.kind === "gas" && dist(q, g) < 30)) return null;
      return { g };
    },
    start: (sim, run, d) => ({ need: 1, have: 0, g: d.g }),
    event(sim, run, m, ev) {
      if (ev.type === "destroyed" && ev.kind === "gas" && dist(ev, m.g) < 30) m.have = 1;
    },
    valid: (sim, run, m) => m.have > 0 || (live(sim) && !run.gone.some((q) => q.kind === "gas" && !q.byPlayer && dist(q, m.g) < 30 && q.at >= m.startedAt)),
    markers: (sim, run, m) => [{ x: m.g.x, z: m.g.z, y: 6, label: "GAS" }],
  }),
  buildingMission({ id: "rumWarehouse", title: "럼 창고 파괴", test: (b) => b.brand === "rum" || b.distillery || b.barrelStore, reward: "repair" }),
  // (5th round: the city's monuments - world/monuments.js - only. The
  // shops with a rooftop sculpture and PORT's landmark shops are shops.)
  buildingMission({ id: "landmark", title: (m) => `랜드마크 파괴 · ${m.label || ""}`.trim(), test: (b) => !!b.monument, reward: "shield", label: (b) => b.monumentName || "LANDMARK", tag: "LANDMARK" }),
  Object.freeze({
    id: "lighthouse",
    category: "destroy",
    title: () => "등대 무너뜨리기",
    repeatable: MISSION_TUNING.lighthouse.repeat.allowed,
    reward: "exclusive",
    available(sim, run) {
      if (!live(sim)) return null;
      const list = (sim.layout.lighthouses || (sim.layout.lighthouse ? [sim.layout.lighthouse] : [])).map((L, i) => ({ L, key: `lighthouse${L.idx ? L.idx : i ? i : ""}:3` })).filter((q) => q.L && !run.goneKeys.has(q.key) && dist(q.L, sim.player) <= POOL.reach + 60);
      return list.length ? pick(sim, list) : null;
    },
    start: (sim, run, d) => ({ need: 1, have: 0, L: d.L, key: d.key }),
    event(sim, run, m, ev) {
      if (ev.type === "destroyed" && ev.key === m.key) m.have = 1;
    },
    valid: (sim, run, m) => m.have > 0 || (live(sim) && !run.goneKeys.has(m.key)),
    markers: (sim, run, m) => [{ x: m.L.x, z: m.L.z, y: 16, label: "LIGHTHOUSE" }],
  }),
  Object.freeze({
    id: "buildings",
    category: "destroy",
    title: (m) => `건물 ${m.need}채 파괴`,
    quantity: MISSION_TUNING.buildings.quantity,
    repeatable: MISSION_TUNING.buildings.repeat.allowed,
    reward: "repair",
    available(sim, run) {
      if (!live(sim)) return null;
      const n = quantityOf(sim, tune(sim, run, "buildings").quantity);
      return buildingTargets(sim, run, () => true, false, n + 3).length >= n + 3 ? { n } : null;
    },
    start: (sim, run, d) => ({ need: d.n, have: 0, hit: new Set() }),
    event(sim, run, m, ev) {
      if (ev.type !== "destroyed" || !["shop", "building"].includes(ev.kind)) return;
      const b = (sim.layout.buildings || []).find((q) => inFoot(q, ev.x, ev.z, 1));
      const k = b ? bKey(b) : `${Math.round(ev.x)},${Math.round(ev.z)}`;
      if (m.hit.has(k)) return;
      m.hit.add(k);
      m.have = Math.min(m.need, m.have + 1);
    },
    valid: (sim, run, m) => m.have >= m.need || (live(sim) && buildingTargets(sim, run, () => true, true, m.need - m.have).length >= m.need - m.have),
    // (The nearest one that still stands - and it stays the one pointed
    // at while the player works on it: 6th round, the marker used to hop
    // between neighbouring buildings every frame as the car turned, so
    // the guide never settled. Another one takes over only once it is
    // MARKER_SWITCH m nearer.)
    // 7th round: the one pointed at stays while the car is at it (it
    // used to drop out of the list within 12 m of the car, so the marker
    // jumped to a neighbour just as the car arrived - measured: nearly
    // every marker change in a DOWNTOWN run), and only buildings with a
    // face the car can ram are pointed at (buildingAccess).
    markers(sim, run, m) {
      const p = sim.player;
      // (Nearest first: only as many buildings are checked as it takes.)
      const list = (sim.layout.buildings || []).filter((b) => breakable(b) && !m.hit.has(bKey(b)) && !goneAt(run, b) && dist(b, p) <= POOL.reach).sort((a, b) => dist(a, p) - dist(b, p));
      const near = list.find((b) => accessible(sim, b)) || null;
      const keep = m.focus && list.includes(m.focus) && accessible(sim, m.focus);
      if (!keep || (near && dist(near, p) + MARKER_SWITCH < dist(m.focus, p))) m.focus = near;
      return m.focus ? [{ x: m.focus.x, z: m.focus.z, y: (m.focus.h || 8) + 2, label: "BUILDING" }] : [];
    },
  }),
  Object.freeze({
    id: "overpass",
    category: "destroy",
    title: () => "고가도로 붕괴",
    repeatable: MISSION_TUNING.overpass.repeat.allowed,
    reward: "exclusive",
    available(sim) {
      const list = (sim.overpasses || []).flatMap((op) => (op.pillars || []).filter((q) => q.alive).map((q) => ({ op, q })));
      const near = list.filter((v) => dist(v.q, sim.player) <= POOL.reach);
      return near.length ? { op: pick(sim, near).op } : null;
    },
    start: (sim, run, d) => ({ need: 1, have: 0, op: d.op }),
    event(sim, run, m, ev) {
      if (ev.type === "destroyed" && ev.kind === "bridge") m.have = 1;
    },
    valid: (sim, run, m) => m.have > 0 || (m.op.pillars || []).some((q) => q.alive),
    markers(sim, run, m) {
      const p = sim.player;
      const q = (m.op.pillars || []).filter((x) => x.alive).sort((a, b) => dist(a, p) - dist(b, p))[0];
      return q ? [{ x: q.x, z: q.z, y: 9, label: "PILLAR" }] : [];
    },
  }),
  // ---- combat ----
  Object.freeze({
    id: "police",
    category: "combat",
    title: (m) => `경찰차 ${m.need}대 파괴`,
    quantity: MISSION_TUNING.police.quantity,
    repeatable: MISSION_TUNING.police.repeat.allowed,
    reward: "shield",
    available: (sim, run) => (sim.policeEnabled ? { n: quantityOf(sim, tune(sim, run, "police").quantity) } : null),
    start: (sim, run, d) => ({ need: d.n, have: 0 }),
    event(sim, run, m, ev) {
      if (ev.type === "destroyed" && ev.kind === "police") m.have = Math.min(m.need, m.have + 1);
    },
    valid: (sim) => sim.policeEnabled,
    markers(sim) {
      const p = sim.player;
      const c = sim.police.filter((q) => q.state === "active").sort((a, b) => dist(a, p) - dist(b, p))[0];
      return c ? [{ x: c.x, z: c.z, y: (c.y || 0) + 3.5, label: "POLICE", moving: true }] : [];
    },
  }),
  Object.freeze({
    id: "boss",
    category: "combat",
    title: () => "보스 트럭 격파",
    repeatable: MISSION_TUNING.boss.repeat.allowed,
    reward: "repair",
    available(sim, run) {
      if (!sim.policeEnabled || sim.elapsed < 60) return null;
      if (run.lastBossAt != null && sim.elapsed - run.lastBossAt < POOL.bossCooldown) return null;
      return {};
    },
    start(sim, run) {
      run.bossCalled = true;
      if (sim.pressure) sim.pressure.boss = true;
      summonDestroyer(sim, { reason: "chaos", in: 2 });
      return { need: 1, have: 0 };
    },
    event(sim, run, m, ev) {
      if (ev.type === "boss") m.have = 1;
    },
    valid: () => true,
    markers(sim) {
      const d = sim.destroyer;
      return d && d.state !== "wrecked" ? [{ x: d.x, z: d.z, y: (d.y || 0) + 5, label: "BOSS", moving: true }] : [];
    },
    stop(sim, run) {
      run.lastBossAt = sim.elapsed;
      run.bossCalled = false;
    },
  }),
  // 5th round: real explosives. Before, any chain explosion anywhere
  // counted while the marker pointed at the gas depot (often 90+ m away,
  // none at all on PORT), so the mission cleared with no target in sight.
  // Now: drums of explosives stand on the road; ramming one (or a blast
  // reaching it) sets it off - a big blast that takes the cars round it
  // with it. Each one gone counts; nothing else does.
  Object.freeze({
    id: "chain",
    category: "combat",
    title: (m) => `폭발물 ${m.need}개 폭파`,
    quantity: MISSION_TUNING.chain.quantity,
    repeatable: MISSION_TUNING.chain.repeat.allowed,
    reward: "exclusive",
    available(sim, run) {
      if (!sim.layout.graph) return null;
      const n = quantityOf(sim, tune(sim, run, "chain").quantity), spots = [];
      const E = EXPLOSIVE;
      for (let k = 0; k < n; k++) {
        const from = spots.at(-1) || sim.player;
        const q = spotBetween(sim, from, k ? E.apartMin : E.min, k ? E.apartMax : E.max, [...spots, ...(k ? [sim.player] : [])]);
        if (!q) return null;
        spots.push(q);
      }
      return { spots };
    },
    start(sim, run, d) {
      const bombs = d.spots.map((q, k) => place(sim, { id: `chaos-boom-${run.serial}-${k}`, x: q.x, z: q.z, y: 0, alive: true, goneAt: null }));
      sim.explosives = bombs;
      return { need: bombs.length, have: 0, bombs };
    },
    tick(sim, run, m) {
      const p = sim.player, E = EXPLOSIVE;
      for (const b of m.bombs) {
        if (!b.alive) continue;
        // The car into it (down at its level, not on the deck above).
        let hit = dist(b, p) <= E.touch && Math.abs((p.y || 0) - b.y) < 2.5;
        // A blast that reaches it (its own neighbour's, a car's).
        if (!hit)
          for (const e of sim.events)
            if (e.type === "explosion" && !e.dust && e.boom !== b.id && e.time >= (m.startedAt ?? 0) && sim.elapsed - e.time < 0.6 && dist(e, b) <= E.caught) hit = true;
        if (hit) detonate(sim, m, b);
      }
    },
    valid(sim, run, m) {
      for (const b of m.bombs) if (b.alive && !relocate(sim, run, b, 1.8, (r) => dist(r, sim.player) > 20)) return false;
      return true;
    },
    // (The nearest one still standing.)
    markers(sim, run, m) {
      const p = sim.player;
      const b = m.bombs.filter((q) => q.alive).sort((a, c) => dist(a, p) - dist(c, p))[0];
      return b ? [{ x: b.x, z: b.z, y: b.y + 2.6, ground: b.y, label: "BOOM", object: "explosive" }] : [];
    },
    stop(sim, run, m) {
      sim.explosives = (sim.explosives || []).filter((q) => !m.bombs.includes(q) || (!q.alive && sim.elapsed - q.goneAt < 1));
    },
  }),
  Object.freeze({
    id: "targetCar",
    category: "combat",
    title: () => "타깃 차량 처치",
    repeatable: MISSION_TUNING.targetCar.repeat.allowed,
    reward: "repair",
    available: (sim) => (sim.layout.graph ? {} : null),
    start(sim, run) {
      const T = tune(sim, run, "targetCar");
      const t = createTarget(sim, { min: T.spawn.min, max: T.spawn.max, segments: T.hits, trailer: true });
      if (!t) return null;
      t.serial = (sim.chaos.targetSerial = (sim.chaos.targetSerial || 0) + 1);
      sim.target = t;
      return { need: 1, have: 0, t, limit: timeOf(T.time) };
    },
    tick(sim, run, m) {
      if (m.t.state === "wrecked") m.have = 1;
    },
    valid: (sim, run, m) => m.have > 0 || sim.target === m.t,
    markers: (sim, run, m) => (m.t.state !== "wrecked" ? [{ x: m.t.x, z: m.t.z, y: (m.t.y || 0) + 3.5, label: "TARGET", moving: true }] : []),
    // (Its clock ran out or it was replaced: a truck still driving leaves
    // with its mission - no TARGET plate about with no mission. A wreck
    // stays: addWreck.)
    stop(sim, run, m) {
      if (m.t.state !== "wrecked" && sim.target === m.t) sim.target = null;
    },
  }),
  // ---- collection ----
  Object.freeze({
    id: "bigCoins",
    category: "collect",
    title: (m) => `BIG COIN ${m.need}개`,
    quantity: MISSION_TUNING.bigCoins.quantity,
    repeatable: MISSION_TUNING.bigCoins.repeat.allowed,
    reward: "repair",
    available: (sim, run) => (sim.layout.graph ? { n: quantityOf(sim, tune(sim, run, "bigCoins").quantity) } : null),
    start(sim, run, d) {
      const m = { need: d.n, have: 0, base: bigTaken(sim), van: null, limit: timeOf(tune(sim, run, "bigCoins").time, { coins: d.n }) };
      spawnVan(sim, run, m);
      return m.van ? m : null;
    },
    tick(sim, run, m) {
      m.have = Math.min(m.need, bigTaken(sim) - m.base);
      // (Its van gone and the coins it dropped not enough: another one.)
      const free = (sim.coins || []).filter((c) => c.big && !c.taken).length;
      if (m.have < m.need && m.van?.state === "wrecked" && m.have + free < m.need && sim.elapsed - (m.van.wreckedAt ?? 0) > 2) spawnVan(sim, run, m);
    },
    valid: (sim, run, m) => !!m.van,
    markers(sim, run, m) {
      const p = sim.player;
      const coin = (sim.coins || []).filter((c) => c.big && !c.taken).sort((a, b) => dist(a, p) - dist(b, p))[0];
      if (coin && dist(coin, p) < 60) return [{ x: coin.x, z: coin.z, y: 2.5, label: "BIG COIN" }];
      return m.van && m.van.state !== "wrecked" ? [{ x: m.van.x, z: m.van.z, y: (m.van.y || 0) + 3.5, label: "COIN VAN", moving: true }] : [];
    },
    stop(sim, run, m) {
      // (A van still driving leaves: no clutter of coin vans.)
      if (m.van && m.van.state !== "wrecked") sim.carriers = sim.carriers.filter((t) => t !== m.van);
    },
  }),
  // ---- delivery ----
  Object.freeze({
    id: "delivery",
    category: "deliver",
    title: (m) => (m.carried ? "화물 배달 · 목적지로" : "화물 배달 · 화물 픽업"),
    repeatable: MISSION_TUNING.delivery.repeat.allowed,
    reward: "shield",
    available(sim) {
      const D = POOL.delivery;
      const a = spotBetween(sim, sim.player, D.pickMin, D.pickMax);
      const b = a && spotBetween(sim, a, D.dropMin, D.dropMax, [sim.player]);
      return a && b ? { a, b } : null;
    },
    start(sim, run, d) {
      const box = place(sim, { id: `chaos-box-${run.serial}`, x: d.a.x, z: d.a.z, y: 0, taken: false, cargo: true, chaos: true, chaosCargo: true, tint: 0xf08a3c, state: "waiting", name: "CARGO" });
      const drop = place(sim, { id: `chaos-drop-${run.serial}`, x: d.b.x, z: d.b.z, y: 0, taken: false, drop: true, locked: true, chaos: true, tint: 0xf08a3c, name: "DROP" });
      sim.pickups.push(box, drop);
      return { need: 1, have: 0, box, drop, carried: false, limit: timeOf(tune(sim, run, "delivery").time, { metres: dist(sim.player, box) + dist(box, drop) }) };
    },
    tick(sim, run, m) {
      const p = sim.player, D = POOL.delivery;
      if (!m.carried && dist(m.box, p) <= D.pickRadius && atSpot(sim, m.box, 3)) {
        m.carried = true;
        m.box.taken = true;
        m.box.state = "carried";
        // (The crate flies onto the roof, as a CARGO RUN pickup does:
        // render/cargo-fx.js.)
        m.box.pull = { x: m.box.x, y: m.box.y || 0, z: m.box.z, at: sim.elapsed };
        m.drop.locked = false;
        sim.events.push({ id: ++sim.eventId, type: "pickup", x: m.box.x, z: m.box.z, time: sim.elapsed });
      } else if (m.carried && dist(m.drop, p) <= D.dropRadius && atSpot(sim, m.drop, 3)) {
        m.have = 1;
        m.drop.taken = true;
        sim.events.push({ id: ++sim.eventId, type: "pickup", x: m.drop.x, z: m.drop.z, time: sim.elapsed, drop: true });
      }
    },
    // (Rubble or a wreck on a spot: moved to the nearest free road point.)
    valid(sim, run, m) {
      for (const q of m.carried ? [m.drop] : [m.box, m.drop]) if (!relocate(sim, run, q)) return false;
      return true;
    },
    markers: (sim, run, m) => [m.carried ? { x: m.drop.x, z: m.drop.z, y: (m.drop.y || 0) + 3, ground: m.drop.y || 0, label: "DROP", object: "drop" } : { x: m.box.x, z: m.box.z, y: (m.box.y || 0) + 3, ground: m.box.y || 0, label: "CARGO", object: "cargo" }],
    stop(sim, run, m) {
      sim.pickups = sim.pickups.filter((q) => q !== m.box && q !== m.drop);
    },
  }),
  // ---- escape ----
  Object.freeze({
    id: "checkpoint",
    category: "escape",
    title: () => "체크포인트 돌파",
    repeatable: MISSION_TUNING.checkpoint.repeat.allowed,
    reward: "repair",
    available(sim) {
      const C = POOL.checkpoint;
      const a = spotBetween(sim, sim.player, C.min, C.max);
      return a ? { a } : null;
    },
    start(sim, run, d) {
      const cp = place(sim, { id: `chaos-cp-${run.serial}`, x: d.a.x, z: d.a.z, y: 0, taken: false, drop: true, chaos: true, tint: 0x4cd9a0, name: "CHECKPOINT" });
      sim.pickups.push(cp);
      return { need: 1, have: 0, cp, limit: timeOf(tune(sim, run, "checkpoint").time, { metres: dist(sim.player, cp) }) };
    },
    tick(sim, run, m) {
      const p = sim.player;
      if (atSpot(sim, m.cp, 4 - 1e-9) && dist(m.cp, p) <= POOL.checkpoint.radius) {
        m.have = 1;
        m.cp.taken = true;
      }
    },
    valid: (sim, run, m) => relocate(sim, run, m.cp, 2.2, (r) => dist(r, sim.player) > 50),
    markers: (sim, run, m) => [{ x: m.cp.x, z: m.cp.z, y: (m.cp.y || 0) + 3, ground: m.cp.y || 0, label: "CHECKPOINT", object: "checkpoint" }],
    stop(sim, run, m) {
      sim.pickups = sim.pickups.filter((q) => q !== m.cp);
    },
  }),
]);

// ---- test missions: playable on demand (chaosMission(id), the options
// panel's test button, ?chaosmission=), never picked by the CHAOS run ----

// HIDDEN OBJECT: a small golden piggy bank is hidden somewhere the car can
// reach (beside a road, off the lane, at ground level). Its picture is on
// the start card; the guide panel shows "?" and no direction or distance -
// the player explores. A proximity hint (options, HIDDEN_HINT) can say how
// close the car is.
//   mode  "off": no hint at all; "near": only when it is right there;
//         "warm": warmer and colder as the car gets closer
export const HIDDEN_HINT = { mode: "near", near: 20, warm: 45, far: 90 };
export const HIDDEN_HINT_MODES = Object.freeze(["off", "near", "warm"]);
export function hiddenHint(d, hint = HIDDEN_HINT) {
  if (hint.mode === "off") return "";
  if (d <= hint.near) return "바로 근처!";
  if (hint.mode !== "warm") return "";
  if (d <= hint.warm) return "가까워요";
  if (d <= hint.far) return "조금 멀어요";
  return "멀어요";
}
// A spot for it: a reachable road point in the distance band, then just
// off the lane (a kerb, a plaza, a car park) where the car can still get
// to it; the road point itself if nothing beside it is clear.
function hiddenSpot(sim, T, avoid = []) {
  const p = sim.player, nav = sim.navigation;
  const all = reachableSpots(sim).filter((q) => open(sim, q) && avoid.every((a) => dist(a, q) > 30));
  let list = all.filter((q) => dist(q, p) >= T.spawn.min && dist(q, p) <= T.spawn.max);
  if (!list.length) list = all.filter((q) => dist(q, p) >= T.spawn.min * 0.6);
  if (!list.length) return null;
  const q = pick(sim, list);
  const a0 = sim.random() * Math.PI * 2;
  for (const r of [6, 4.5])
    for (let k = 0; k < 8; k++) {
      const a = a0 + (k * Math.PI) / 4, c = { x: q.x + Math.cos(a) * r, z: q.z + Math.sin(a) * r };
      if (nav.allowed(c) && !blocked(sim, c, 1.4) && !covered(sim, c) && Math.abs(groundAt(sim, c) - groundAt(sim, q)) < 0.5 && nav.clear(q, c, 1.0)) return c;
    }
  return { x: q.x, z: q.z };
}
const HIDDEN_OBJECT = Object.freeze({
  id: "hiddenObject",
  category: "collect",
  title: (m) => (m.need > 1 ? `숨은 물건 찾기 ${m.need}개` : "숨은 물건 찾기"),
  quantity: MISSION_TUNING.hiddenObject.quantity,
  repeatable: MISSION_TUNING.hiddenObject.repeat.allowed,
  reward: "exclusive",
  test: true,
  available(sim, run) {
    const T = tune(sim, run, "hiddenObject");
    const n = quantityOf(sim, T.quantity), spots = [];
    for (let k = 0; k < n; k++) {
      const q = hiddenSpot(sim, T, spots);
      if (!q) return null;
      spots.push(q);
    }
    return { spots };
  },
  start(sim, run, d) {
    const T = tune(sim, run, "hiddenObject");
    const objs = d.spots.map((q, k) => place(sim, { id: `chaos-hidden-${run.serial}-${k}`, x: q.x, z: q.z, y: 0, found: false, foundAt: null }));
    sim.hiddenObjects = objs;
    return { need: objs.length, have: 0, objs, limit: timeOf(T.time) };
  },
  tick(sim, run, m) {
    const p = sim.player, R = tune(sim, run, "hiddenObject").findRadius;
    for (const o of m.objs) {
      if (o.found || dist(o, p) > R || !atSpot(sim, o, 3)) continue;
      o.found = true;
      o.foundAt = sim.elapsed;
      m.have++;
      sim.events.push({ id: ++sim.eventId, type: "hiddenFound", x: o.x, z: o.z, time: sim.elapsed });
      if (sim.events.length > 64) sim.events.shift();
    }
  },
  // (Rubble or a wreck over it: moved to the nearest clear road point.)
  valid(sim, run, m) {
    for (const o of m.objs) if (!o.found && blocked(sim, o, 1.2) && !relocate(sim, run, o, 1.2)) return false;
    return true;
  },
  // No world marker, no edge marker: it is hidden.
  markers: () => [],
  // The guide panel: "?" and the hint (no direction, no distance).
  guide(sim, run, m) {
    const p = sim.player;
    const left = m.objs.filter((o) => !o.found);
    const d = left.length ? Math.min(...left.map((o) => dist(o, p))) : Infinity;
    return { hidden: true, name: "숨은 물건", hint: hiddenHint(d) };
  },
  stop(sim, run, m) {
    // (A found one stays a moment for its pop: render/hidden-object.js.)
    sim.hiddenObjects = (sim.hiddenObjects || []).filter((o) => o.found);
  },
});
// 6th round: an ordinary shop (the hot dog stand, the ice-cream parlour...)
// is no destruction mission's target any more - it stays a building of the
// city, as breakable as ever. Its mission is kept for developer tests only.
const HOTDOG = buildingMission({ id: "hotdog", title: "핫도그 가게 파괴", test: (b) => b.brand === "hotdog", reward: "exclusive" });
export const TEST_MISSIONS = Object.freeze([HIDDEN_OBJECT, HOTDOG]);

export const chaosMission = (id) => CHAOS_MISSIONS.find((d) => d.id === id) || TEST_MISSIONS.find((d) => d.id === id) || null;

// A coin van for a BIG COIN mission (COIN RUSH's carrier, one of them).
function spawnVan(sim, run, m) {
  const t = createTarget(sim, { min: 45, max: 100, anywhere: true });
  if (!t) return;
  const color = RUSH.colors[(run.serial + (m.vans || 0)) % RUSH.colors.length];
  t.carrier = { id: 100 + run.serial * 4 + (m.vans || 0), color: color.id, stock: RUSH.perCarrier, hits: 0, damage: 0 };
  t.serial = t.carrier.id;
  t.cruise = RUSH.cruise;
  t.escapeBoost = RUSH.escapeBoost;
  t.speed = RUSH.cruise;
  // (Only the newest van drives on: a wrecked one stays as a wreck.)
  sim.carriers = sim.carriers.filter((q) => q.state === "wrecked").concat(t);
  m.van = t;
  m.vans = (m.vans || 0) + 1;
}

// Where a mission is played, for its start card: a short place name and
// how far its marker is now.
const PLACES = Object.freeze({
  gasStation: "주유소",
  hotdog: "핫도그 가게",
  rumWarehouse: "럼 창고",
  landmark: "랜드마크",
  lighthouse: "항구 등대",
  buildings: "주변 건물",
  overpass: "고가도로 기둥",
  police: "추격 중인 경찰차",
  boss: "도심 도로 · 보스 트럭",
  chain: "도로 위 폭발물",
  targetCar: "도주 중인 타깃 트럭",
  bigCoins: "코인 밴",
  delivery: "화물 픽업 지점",
  checkpoint: "체크포인트",
  hiddenObject: "도시 어딘가 · 직접 찾아보세요",
});
export function missionPlace(sim, run, m) {
  if (!m) return "";
  let name = PLACES[m.id] || "";
  if (m.id === "landmark" && m.inst.label) name = `랜드마크 · ${m.inst.label}`;
  const q = m.def.markers?.(sim, run, m.inst)?.[0];
  const d = q ? Math.round(dist(q, sim.player)) : null;
  return d != null ? `📍 ${name} · ${d} m` : name ? `📍 ${name}` : "";
}
