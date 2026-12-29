// TARGET HUNT: the fleeing target car and how the player takes it down.
//
// The target drives the road grid junction to junction. At every junction
// it picks the next one to get away: far from the player, not towards
// him, and not a junction it passed recently (so it never settles into a
// loop), with a little randomness so it is not predictable. It steers
// smoothly through the corners (limited turn rate, slows for a turn),
// moves with the game's own collision code (it cannot pass through a
// building, a wall or a wreck) and, if it ever stalls against something,
// backs out and re-plans; it never jumps or teleports.
//
// Only real contact hurts it: the player's car and the target's body
// boxes touch, and the damage follows the closing speed of the impact.
// At zero durability it crashes and explodes, and the mission is won.
import { CONFIG, clamp, angleDelta } from "./config.js";
import { clearAbove, TRUCK_ROOF } from "./jumps.js";
import { policeContact } from "./police.js";
import { addWreck, blastHeight } from "./wrecks.js";
import { makePath, pointAt, project } from "./citygraph.js";
import { spillCoins, SPILL, dropBigCoin } from "./coins.js";
import { avoidPoint, watchStuck, recovering, recoveredNow } from "./npcnav.js";
import { pushHitFx } from "./durability.js";

export const TARGET = Object.freeze({
  health: 100,
  cruise: 19, // m/s on a straight (the player's car does 24)
  corner: 11.5, // m/s through a turn
  accel: 5.5, // m/s^2 (no instant acceleration)
  brake: 11,
  turnRate: 2.4, // rad/s
  radius: 1.25, // for walls and buildings
  laneOffset: 2.2, // keeps to the right of the road
  minHit: 2.5, // closing speed (m/s) below which a touch does nothing
  hitCooldown: 0.6, // one shove is one hit
  surge: 3, // m/s extra for a moment after a hit (it tries to break away)
  surgeTime: 1.8,
  // CITY CHAOS coin carrier: hit and escape.
  escapeBoost: 1.5, // x cruise speed right after a valid hit
  escapeTime: 1.75, // s of that boost
  carrierHits: 5, // reference-strength hits (a coupe ramming at ~14 m/s) to wreck it
  validHit: 5, // m/s closing speed a hit needs to count
  rearm: 6, // m apart (or rearmTime s) before the next hit can count
  rearmTime: 2.5,
  wreckCoins: 2, // big coins thrown out when it is finally wrecked (plus the CITY CHAOS reward)
  carrierFree: 0.6, // s out of contact before a COIN RUSH carrier re-arms by time
  carrierFlee: 70, // m: a COIN RUSH carrier runs from the player only this close
  memory: 10, // junctions remembered to avoid loops
  winDelay: 1.6, // s from the takedown to the result screen
});

// TARGET mode (9th round redesign): a short hunt, 60 s on the clock. The
// target starts close (on a road 40-55 m away, ahead first), cruises a
// little slower than before (a little faster for a faster car) and every
// valid ram takes a big, nearly fixed bite out of it: about 4 rams with the
// basic coupe, 3 with the hard-hitting heavy cars. After each ram it breaks
// away and the next one counts once the cars have come apart. (The CHAOS
// targets and the training lesson keep TARGET's own rules; only a target
// with `hunt` set uses these. COIN RUSH's vans share the breakaway from a
// car pressed against them: `breakFree`.)
export const HUNT = Object.freeze({
  timeLimit: 60,
  spawnMin: 40,
  spawnMax: 55,
  // Cruise: base + (the car's top speed - 24) * share: the coupe (24 m/s)
  // has 8 m/s on it, the 22.5 m/s cars 7.5, the super car (32.5) 10.5.
  cruise: 16,
  cruiseShare: 0.7,
  // After a valid ram it breaks away: up to breakSpeed m/s for hitBreak s
  // (over the coupe's top speed, under the super car's), then eases back.
  // Pressed against by the player's car for glue s (the car drives itself
  // forward: it cannot drop back for a run-up), it floors it to breakaway
  // m/s over that car's top speed for breakTime s. Either way: the gap for
  // the next ram.
  boost: 1.35,
  breakSpeed: 28,
  hitBreak: 3,
  glue: 0.5,
  breakaway: 3,
  breakTime: 1.2,
  rearm: 7, // m apart (centres), or rearmTime s, before the next ram counts
  rearmTime: 3,
  validHit: 3.5, // m/s closing speed a ram needs to count
  cooldown: 0.8, // s between two counted rams
  base: 26, // damage of a valid ram at the threshold (coupe)
  perMs: 1.2, // + per m/s of closing speed above it
  max: 34, // (coupe) the hardest ram
  // Car factor: impact ^ carExp (coupe 1, mini 0.90, super 0.98, armored
  // 1.18, monster 1.26): heavy cars still hit harder, but not 1.8x.
  carExp: 0.2,
});
export function huntCruise(sim) {
  const top = sim.vehicle?.stats?.topSpeed ?? CONFIG.playerSpeed;
  return HUNT.cruise + (top - CONFIG.playerSpeed) * HUNT.cruiseShare;
}
export function huntDamage(sim, closing) {
  const impact = sim.vehicle?.stats?.impact || 1;
  return clamp(HUNT.base + (closing - HUNT.validHit) * HUNT.perMs, HUNT.base, HUNT.max) * Math.pow(impact, HUNT.carExp);
}

// CHAOS mission truck (V2.0 3rd round): a container trailer on the
// tractor's fifth wheel. It follows the hitch like a real semi-trailer
// (its axle is dragged toward the kingpin, so it cuts a little inside the
// corners and folds when the tractor backs out of a stall), is solid to
// the player's car (a ram into it counts like one into the cab, by the
// same rules) and leaves its own burnt-out wreck. The target's AI and its
// collision with the world stay the tractor's own.
export const TRAILER = Object.freeze({
  hitch: 1.38, // m behind the tractor's centre: the fifth wheel
  kingpin: 0.4, // m from the trailer's front to its kingpin
  length: 6.2,
  width: 2.1,
  axle: 1.4, // m from its rear to the middle of the tandem axle
  jackknife: 1.25, // rad: the most it folds against the tractor
});
// (From the kingpin back to the trailer's centre, and from the centre back
// to its axle.)
const TRAILER_CENTRE = TRAILER.length / 2 - TRAILER.kingpin;
const TRAILER_AXLE = TRAILER.length / 2 - TRAILER.axle;

const SPACING = CONFIG.spacing;
const LINES = [-90, -60, -30, 0, 30, 60, 90];
const key = (n) => `${n.x},${n.z}`;
const segKey = (a, b) => `${key(a)}>${key(b)}`;
const fwd = (a) => ({ x: -Math.sin(a), z: -Math.cos(a) });
const headingTo = (fx, fz, tx, tz) => Math.atan2(-(tx - fx), -(tz - fz));

function neighbours(n) {
  const out = [];
  for (const [dx, dz] of [[SPACING, 0], [-SPACING, 0], [0, SPACING], [0, -SPACING]]) {
    const x = n.x + dx, z = n.z + dz;
    if (Math.abs(x) <= 90 && Math.abs(z) <= 90) out.push({ x, z });
  }
  return out;
}
const nearestNode = (x, z) => ({
  x: clamp(Math.round(x / SPACING) * SPACING, -90, 90),
  z: clamp(Math.round(z / SPACING) * SPACING, -90, 90),
});

// V2.1: the road network the target drives. Downtown: the 30 m grid.
// A generated city: its road graph (junctions joined by straight or
// curved streets); `lanePoint` then follows the real street.
let NET = null;
function useNet(sim) {
  const g = sim.layout?.graph;
  if (!g) return (NET = null);
  if (NET && NET.graph === g) return NET;
  const nodes = new Map(g.nodes.map((n) => [n.id, { x: n.x, z: n.z, id: n.id, ring: n.ring }]));
  const adj = new Map([...nodes.keys()].map((id) => [id, []]));
  const paths = new Map();
  for (const e of g.edges) {
    if ((e.kind !== "road" && e.kind !== "overpass") || e.a == null) continue;
    adj.get(e.a).push(nodes.get(e.b));
    adj.get(e.b).push(nodes.get(e.a));
    paths.set(`${e.a}>${e.b}`, Object.assign(makePath(e.pts), { width: e.width }));
    paths.set(`${e.b}>${e.a}`, Object.assign(makePath(e.pts.slice().reverse()), { width: e.width }));
  }
  return (NET = { graph: g, nodes, adj, paths });
}
const pathOf = (a, b) => NET?.paths.get(`${a.id}>${b.id}`);
const segLength = (a, b) => (NET ? pathOf(a, b)?.len ?? Math.hypot(b.x - a.x, b.z - a.z) : SPACING);
// Distance along the street from a to b reached by (x, z).
function progress(a, b, x, z) {
  const path = NET && pathOf(a, b);
  if (path) return project(path, x, z).s;
  return SPACING - Math.hypot(b.x - x, b.z - z);
}
function neighboursOf(n) {
  if (!NET) return neighbours(n);
  return NET.adj.get(n.id) || [];
}
function nearestOf(x, z) {
  if (!NET) return nearestNode(x, z);
  let best = null, bd = Infinity;
  for (const n of NET.nodes.values()) {
    const d = Math.hypot(n.x - x, n.z - z);
    if (d < bd && (NET.adj.get(n.id) || []).length) (bd = d), (best = n);
  }
  return best;
}
// Point on the right-hand lane of the road from a to b, `along` metres
// from a.
function lanePoint(a, b, along) {
  const path = NET && pathOf(a, b);
  if (path) {
    const q = pointAt(path, along);
    // On the wide avenue under the elevated road: the lane beside the ramps.
    const off = path.width >= 18 ? path.width / 2 - 2.6 : TARGET.laneOffset;
    return { x: q.x - q.uz * off, z: q.z + q.ux * off };
  }
  const dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz) || 1;
  const ux = dx / len, uz = dz / len;
  // Right of travel in this world (forward (-sin a, -cos a)): (-uz, ux)
  // matches the traffic lanes (city.js laneCenter).
  return {
    x: a.x + ux * along - uz * TARGET.laneOffset,
    z: a.z + uz * along + ux * TARGET.laneOffset,
  };
}

// Where to place the target at the start: a road segment 40-60 m from the
// player, preferably ahead of him, clear of solids; it starts driving away.
// (CITY CHAOS: a replacement target spawns further out, off screen:
// opts { min, max, hidden(point) }.)
export function createTarget(sim, opts = {}) {
  useNet(sim);
  const dMin = opts.min ?? 45, dMax = opts.max ?? 62;
  const p = sim.player,
    f = fwd(p.angle);
  const segs = [];
  const junctions = NET ? [...NET.nodes.values()] : LINES.flatMap((x) => LINES.map((z) => ({ x, z })));
  for (const { x, z, id } of junctions)
      for (const nb of neighboursOf(NET ? NET.nodes.get(id) : { x, z })) {
        const mid = { x: (x + nb.x) / 2, z: (z + nb.z) / 2 };
        const d = Math.hypot(mid.x - p.x, mid.z - p.z);
        if (d < dMin || d > dMax) continue;
        const ahead = ((mid.x - p.x) * f.x + (mid.z - p.z) * f.z) / d;
        // Leaving away from the player (it has a head start).
        const away = Math.hypot(nb.x - p.x, nb.z - p.z) > Math.hypot(x - p.x, z - p.z);
        if (!away) continue;
        // (opts.anywhere: any direction, at random: COIN RUSH's carriers.)
        segs.push({ from: NET ? NET.nodes.get(id) : { x, z }, to: nb, score: opts.anywhere ? sim.random() : ahead + sim.random() * 0.6 });
      }
  segs.sort((a, b) => b.score - a.score);
  let pick = segs[0];
  if (!pick) return null;
  for (const s of segs) {
    const pos = lanePoint(s.from, s.to, segLength(s.from, s.to) / 2);
    // (The spot itself within the distance band: on a bent or elevated
    // segment the lane's middle is not the chord's.)
    const dp = Math.hypot(pos.x - p.x, pos.z - p.z);
    if (dp < dMin || dp > dMax) continue;
    if (sim.navigation.allowed(pos) && !sim.nearSolids(pos.x, pos.z, 2).length && (!opts.hidden || opts.hidden(pos))) {
      pick = s;
      break;
    }
  }
  const pos = lanePoint(pick.from, pick.to, segLength(pick.from, pick.to) / 2);
  const t = {
    x: pos.x,
    z: pos.z,
    angle: headingTo(pick.from.x, pick.from.z, pick.to.x, pick.to.z),
    // Already rolling when the mission starts (no standing start).
    vx: 0,
    vz: 0,
    speed: TARGET.cruise,
    health: TARGET.health,
    state: "waiting", // waiting | fleeing | wrecked
    from: pick.from,
    to: pick.to,
    next: null,
    visited: [key(pick.from)],
    surge: 0,
    blocked: new Map(), // road -> until (found blocked: a fallen tree, a wreck)
    detour: [], // waypoints back to the road after backing out
    reverse: 0,
    lastHitAt: -10,
    hits: 0,
    hitPoints: opts.segments || TARGET.carrierHits,
    // CHAOS mission truck: a fixed number of valid hits (one bar segment
    // each) whatever the car or the impact; 0 for the older rules.
    segments: opts.segments || 0,
    armed: true,
    escapes: 0,
    recoveries: 0,
    recovered: 0,
    damageTaken: 0,
    biggestHit: 0,
    turns: 0,
    stuckFor: 0,
    replans: 0,
    anchor: { x: pos.x, z: pos.z, at: 0 },
    wreckedAt: null,
  };
  if (opts.trailer) t.trailer = makeTrailer(t);
  return t;
}

// The trailer: straight behind the tractor at first, then dragged by its
// hitch (see TRAILER).
function hitchOf(t) {
  const f = fwd(t.angle);
  return { x: t.x - f.x * TRAILER.hitch, z: t.z - f.z * TRAILER.hitch };
}
function placeTrailer(t, tr) {
  const h = hitchOf(t), f = fwd(tr.angle);
  tr.x = h.x - f.x * TRAILER_CENTRE;
  tr.z = h.z - f.z * TRAILER_CENTRE;
  tr.level = t.level || 0;
  tr.y = t.y;
  tr.air = t.air;
}
function makeTrailer(t) {
  const tr = { angle: t.angle, x: 0, z: 0, vx: 0, vz: 0 };
  placeTrailer(t, tr);
  return tr;
}
export function updateTrailer(t, dt) {
  const tr = t.trailer;
  if (!tr) return;
  const h = hitchOf(t), f = fwd(tr.angle);
  const ax = tr.x - f.x * TRAILER_AXLE, az = tr.z - f.z * TRAILER_AXLE;
  const heading = Math.hypot(h.x - ax, h.z - az) > 1e-6 ? headingTo(ax, az, h.x, h.z) : tr.angle;
  const ox = tr.x, oz = tr.z;
  tr.angle = t.angle + clamp(angleDelta(heading, t.angle), -TRAILER.jackknife, TRAILER.jackknife);
  placeTrailer(t, tr);
  if (dt > 0) {
    tr.vx = (tr.x - ox) / dt;
    tr.vz = (tr.z - oz) / dt;
  }
}
// Box against box (separating axes), each { x, z, angle } with half
// width/length: the push-out normal (from a to b) and depth, or null.
function boxContact(a, ahw, ahl, b, bhw, bhl) {
  const basis = (c) => [
    { x: Math.cos(c.angle), z: -Math.sin(c.angle) },
    { x: -Math.sin(c.angle), z: -Math.cos(c.angle) },
  ];
  const aa = basis(a), bb = basis(b), dx = b.x - a.x, dz = b.z - a.z;
  let depth = Infinity, normal = null;
  for (const axis of [...aa, ...bb]) {
    const ext = (ax, hw, hl) => Math.abs(axis.x * ax[0].x + axis.z * ax[0].z) * hw + Math.abs(axis.x * ax[1].x + axis.z * ax[1].z) * hl;
    const offset = dx * axis.x + dz * axis.z;
    const overlap = ext(aa, ahw, ahl) + ext(bb, bhw, bhl) - Math.abs(offset);
    if (overlap <= 0) return null;
    if (overlap < depth) {
      depth = overlap;
      const sign = offset >= 0 ? 1 : -1;
      normal = { x: axis.x * sign, z: axis.z * sign };
    }
  }
  return { depth, ...normal };
}
export function trailerContact(p, tr) {
  const k = p.giantScale || 1;
  return boxContact(p, 1.05 * k, 1.8 * k, tr, TRAILER.width / 2, TRAILER.length / 2);
}
// How far a point is from the trailer's box (0 inside).
function trailerGap(q, tr) {
  const c = Math.cos(tr.angle), s = Math.sin(tr.angle), dx = q.x - tr.x, dz = q.z - tr.z;
  const lx = Math.abs(dx * c - dz * s) - TRAILER.width / 2, lz = Math.abs(-dx * s - dz * c) - TRAILER.length / 2;
  return Math.hypot(Math.max(0, lx), Math.max(0, lz));
}

// Is the lane from a to b clear for the van (barricades, standing wrecks,
// fallen trees: the navigation's solids)? Checked in a few steps.
function laneOpen(sim, a, b) {
  const L = segLength(a, b), nav = sim.navigation;
  let prev = lanePoint(a, b, Math.min(6, L * 0.2));
  for (const f of [0.45, 0.7, 0.92]) {
    const q = lanePoint(a, b, L * f);
    if (!nav.clear(prev, q, TARGET.radius - 0.15)) return false;
    prev = q;
  }
  return true;
}
// The next junction after `cur`, coming from `prev`.
function chooseNext(sim, t, cur, prev) {
  const p = sim.player;
  // A road is open unless found blocked, and its lane is clear for the
  // van's width: a police barricade or a big wreck across it means another
  // road (it never drives over or through them).
  const open = (n) => !((t.blocked.get(segKey(cur, n)) ?? -1) > sim.elapsed) && laneOpen(sim, cur, n);
  let options = neighboursOf(cur).filter((n) => (!prev || key(n) !== key(prev)) && open(n));
  if (!options.length) options = neighboursOf(cur).filter(open);
  // (A road only marked after a stall, but physically clear, before one
  // with a barricade or wreck actually across its lane.)
  if (!options.length) options = neighboursOf(cur).filter((n) => laneOpen(sim, cur, n));
  if (!options.length) options = neighboursOf(cur).filter((n) => !((t.blocked.get(segKey(cur, n)) ?? -1) > sim.elapsed));
  if (!options.length) options = neighboursOf(cur);
  const toPlayer = { x: p.x - cur.x, z: p.z - cur.z };
  const dp = Math.hypot(toPlayer.x, toPlayer.z) || 1;
  const straight = prev ? { x: cur.x - prev.x, z: cur.z - prev.z } : null;
  const scored = [];
  for (const n of options) {
    const dx = n.x - cur.x, dz = n.z - cur.z;
    // Away from the player (the far end's distance), never straight at him.
    // (A COIN RUSH carrier only runs from a player who is after it, within
    // TARGET.carrierFlee m; further off it roams the city, so the three
    // vans stay spread out instead of all piling up at the far edge.)
    // (t.approach: COIN RUSH's vans further off than that drive back
    // towards the player instead, so a lost van comes round again.)
    const far = t.carrier && dp > (t.fleeRange ?? TARGET.carrierFlee);
    const flee = far ? (t.approach ? -t.approach : 0) : 0.9;
    let s = Math.hypot(n.x - p.x, n.z - p.z) * flee;
    if (!(far && t.approach)) s -= Math.max(0, (dx * toPlayer.x + dz * toPlayer.z) / ((Math.hypot(dx, dz) || 1) * dp)) * 28;
    // Recently visited junctions are avoided (no loops).
    const seen = t.visited.filter((k) => k === key(n)).length;
    s -= seen * 30;
    // Mostly keeps going, but turns are fine (no long predictable runs).
    if (straight && dx * straight.x + dz * straight.z > 0) s += 5;
    // Not into the map's edge corners (fewer ways out there).
    const ring = sim.layout?.frame?.ring ?? 90;
    if (Math.abs(n.x) === ring && Math.abs(n.z) === ring) s -= 12;
    s += sim.random() * 22; // not predictable
    scored.push({ n, s });
  }
  scored.sort((a, b) => b.s - a.s);
  // Now and then a juke: the second-best way when it is nearly as good.
  if (scored.length > 1 && scored[0].s - scored[1].s < 25 && sim.random() < 0.3) return scored[1].n;
  return scored[0].n;
}

// (t: the car to drive; sim.target by default, or one of COIN RUSH's
// three coin carriers, sim.carriers.)
export function updateTarget(sim, dt, t = sim.target) {
  if (!t || t.state === "wrecked") return;
  useNet(sim);
  if (t.state === "waiting") {
    if (!sim.started) return;
    t.state = "fleeing";
    t.anchor = { x: t.x, z: t.z, at: sim.elapsed };
  }
  // Plan one junction ahead so the corner can be taken smoothly.
  const toTo = Math.hypot(t.to.x - t.x, t.to.z - t.z);
  // (Not while it is still finding its way back onto the road.)
  const detouring = t.detour.length > 0;
  if (!detouring && !t.next && toTo < 26) t.next = chooseNext(sim, t, t.to, t.from);
  // Progress along the next road (from the junction), once it is chosen.
  const seg = { x: t.to.x - t.from.x, z: t.to.z - t.from.z };
  const segLen = Math.hypot(seg.x, seg.z) || 1;
  const past = ((t.x - t.to.x) * seg.x + (t.z - t.to.z) * seg.z) / (NET ? segLen * segLen / SPACING : SPACING);
  let into = -Infinity;
  if (t.next) {
    const nl = NET ? Math.hypot(t.next.x - t.to.x, t.next.z - t.to.z) || 1 : SPACING;
    const nx = (t.next.x - t.to.x) / nl, nz = (t.next.z - t.to.z) / nl;
    into = (t.x - t.to.x) * nx + (t.z - t.to.z) * nz;
  }
  // Reached the junction (onto the next road, or past it going straight):
  // move on.
  if (!detouring && t.next && ((into > 3.5 && toTo < 12) || past > -0.2 || toTo < 2)) {
    const turned = (t.next.x - t.to.x) * seg.x + (t.next.z - t.to.z) * seg.z <= 0;
    if (turned) t.turns++;
    t.from = t.to;
    t.to = t.next;
    t.next = null;
    t.visited.push(key(t.from));
    if (t.visited.length > TARGET.memory) t.visited.shift();
  }
  // Steering: aim along the lane ahead; near a junction where it turns,
  // aim into the next road, the aim sliding along it as the car comes
  // round, so it arcs through the corner.
  const d = Math.hypot(t.to.x - t.x, t.to.z - t.z);
  const turning =
    t.next && (t.next.x - t.to.x) * (t.to.x - t.from.x) + (t.next.z - t.to.z) * (t.to.z - t.from.z) <= 0;
  let aim;
  // Back to the road along a route after backing out of a stall.
  // (A point close by that it is already past or alongside counts as
  // reached too: at speed it would only circle it.)
  const by = (q) => {
    const dd = Math.hypot(q.x - t.x, q.z - t.z);
    return dd < 3 || (dd < 6 && Math.abs(angleDelta(headingTo(t.x, t.z, q.x, q.z), t.angle)) > 1.2);
  };
  while (t.detour.length && by(t.detour[0])) t.detour.shift();
  if (t.detour.length) aim = t.detour[0];
  else if (t.next && d < 10) {
    const nl = NET ? Math.hypot(t.next.x - t.to.x, t.next.z - t.to.z) || 1 : SPACING;
    const nx = (t.next.x - t.to.x) / nl, nz = (t.next.z - t.to.z) / nl;
    const along = Math.max(0, (t.x - t.to.x) * nx + (t.z - t.to.z) * nz);
    aim = lanePoint(t.to, t.next, along + 8);
  } else {
    const L = segLength(t.from, t.to);
    aim = lanePoint(t.from, t.to, clamp(progress(t.from, t.to, t.x, t.z) + 9, 0, L));
  }
  // Re-armed for the next hit once the player has dropped back.
  // (A COIN RUSH carrier: only after the cars have really come apart; the
  // time rule needs them out of contact too, so holding the bumper against
  // it never pays twice.)
  // (With a trailer: apart from it too - as far from its box as from the
  // cab's, the player's half length plus the same gap.)
  const apart = Math.hypot(sim.player.x - t.x, sim.player.z - t.z) > TARGET.rearm && (!t.trailer || trailerGap(sim.player, t.trailer) > TARGET.rearm - 1.8);
  const free = !t.carrier || sim.elapsed - (t.lastContactAt ?? -9) > TARGET.carrierFree;
  if (t.hunt) {
    if (!t.armed && (Math.hypot(sim.player.x - t.x, sim.player.z - t.z) > HUNT.rearm || sim.elapsed - t.lastHitAt > HUNT.rearmTime)) t.armed = true;
  } else if (!t.armed && (apart || (free && sim.elapsed - t.lastHitAt > TARGET.rearmTime))) t.armed = true;
  // Something solid right ahead (a wreck in the street, a collapsed span,
  // a corner): steer for the nearest clear heading and ease off; never
  // floor it into an obstacle, even escaping.
  const avoid = !t.detour.length && t.reverse <= 0 ? avoidPoint(sim, t, aim, TARGET.radius, Math.abs(t.speed)) : null;
  if (avoid) aim = avoid;
  let want = headingTo(t.x, t.z, aim.x, aim.z);
  if (recovering(sim, t)) {
    // Shared stall recovery (npcnav.js): back off toward the clear side.
    const back = headingTo(t.x, t.z, t.recovery.tx, t.recovery.tz) + Math.PI;
    t.angle += clamp(angleDelta(back, t.angle), -TARGET.turnRate * dt, TARGET.turnRate * dt) * 0.8;
    t.speed = Math.max(-5.5, t.speed - TARGET.brake * dt);
  } else if (t.reverse > 0) {
    // Backing out of a stall: reverse with the wheels turned to the aim.
    t.reverse -= dt;
    const back = angleDelta(want, t.angle);
    t.angle -= clamp(back, -TARGET.turnRate * dt, TARGET.turnRate * dt) * 0.8;
    t.speed = Math.max(-5, t.speed - TARGET.brake * dt);
  } else {
    const turn = angleDelta(want, t.angle);
    t.angle += clamp(turn, -TARGET.turnRate * dt, TARGET.turnRate * dt);
    // (t.cruise: a mission's own top speed for it, the same for every van
    // of that mission: COIN RUSH's carriers.)
    const cruise = t.cruise ?? TARGET.cruise;
    let target = cruise;
    if (turning && d < 16) target = TARGET.corner;
    if (Math.abs(turn) > 0.5) target = Math.min(target, TARGET.corner);
    if (t.surge > 0) {
      t.surge -= dt;
      // CITY CHAOS: the coin carrier breaks away at 150% for a moment.
      // (A COIN RUSH carrier too, after each coin it lets go.)
      target = sim.chaos || t.carrier ? Math.max(target, cruise * (t.escapeBoost ?? TARGET.escapeBoost)) : t.hunt ? Math.max(target, cruise * HUNT.boost) : target + TARGET.surge;
      if (Math.abs(turn) > 0.5) target = Math.min(target, TARGET.corner * 1.2);
    }
    if (avoid) target = Math.min(target, TARGET.corner);
    // (TARGET mode: breaking away from a car pressed against it.)
    if (t.breakT > 0) {
      t.breakT -= dt;
      target = Math.max(target, t.breakGlue ? (sim.vehicle?.stats?.topSpeed ?? CONFIG.playerSpeed) + HUNT.breakaway : HUNT.breakSpeed);
    }
    const rate = target > t.speed ? TARGET.accel : TARGET.brake;
    t.speed += clamp(target - t.speed, -rate * dt, rate * dt);
  }
  // Up a ramp only when its road is the elevated one.
  t.noRamp = !(NET && t.from.foot && t.to.foot);
  // Move: velocity eases to the heading (a shove from a hit dies away).
  const f = fwd(t.angle);
  const grip = 1 - Math.exp(-6 * dt);
  t.vx += (f.x * t.speed - t.vx) * grip;
  t.vz += (f.z * t.speed - t.vz) * grip;
  const wall = sim.move(t, dt, TARGET.radius);
  if (wall) t.speed *= 0.7;
  // Stalled (pressed into something, hit into a corner, grinding a wall):
  // the shared recovery backs it off toward the clear side; then it
  // re-plans from the nearest junction, round the blocked road.
  if (recoveredNow(sim, t)) t.recovered++;
  if (watchStuck(sim, t, { pushing: t.reverse <= 0, wall, radius: TARGET.radius, dt })) {
    t.recoveries++;
    replanTarget(sim, t);
  }
  // A police barricade across the road ahead: that road is shut; another
  // way, at once (before it ever reaches it).
  if (!t.detour.length && sim.elapsed - (t.barrierCheckAt ?? -9) > 0.4) {
    t.barrierCheckAt = sim.elapsed;
    const ax = t.x - Math.sin(t.angle) * 9, az = t.z - Math.cos(t.angle) * 9;
    if ((sim.barricades || []).some((b) => Math.abs(b.x - ax) < b.w / 2 + 2 && Math.abs(b.z - az) < b.d / 2 + 2)) {
      t.barrierTurns = (t.barrierTurns || 0) + 1;
      replanTarget(sim, t);
    }
  }
  // Civilian cars in the way get shoved (it does not stop for them).
  for (const c of sim.city?.traffic || []) {
    const dx = c.x - t.x, dz = c.z - t.z, dist = Math.hypot(dx, dz);
    if (dist > 2.5 || dist < 1e-6) continue;
    const push = (2.5 - dist) / 2;
    c.x += (dx / dist) * push;
    c.z += (dz / dist) * push;
    t.x -= (dx / dist) * push * 0.4;
    t.z -= (dz / dist) * push * 0.4;
  }
  updateTrailer(t, dt);
  // (Civilian cars against the trailer: pushed out sideways.)
  const tr = t.trailer;
  if (tr)
    for (const c of sim.city?.traffic || []) {
      if (Math.abs(c.x - tr.x) > 5 || Math.abs(c.z - tr.z) > 5) continue;
      const hit = boxContact(tr, TRAILER.width / 2, TRAILER.length / 2, { x: c.x, z: c.z, angle: c.angle || 0 }, 1, 1.9);
      if (!hit) continue;
      c.x += hit.x * hit.depth;
      c.z += hit.z * hit.depth;
    }
}

// The road it was on is blocked (a stall, a barricade ahead): block it for
// a while (both ways), pick another road from the nearest junction whose
// way in is clear, and get there along a real route round the obstacle.
export function replanTarget(sim, t) {
  t.replans++;
  const here = nearestOf(t.x, t.z);
  // (The road it is up against: from the nearest junction, the one it
  // faces - not simply the road it last chose, which after an earlier
  // replan is the way out, not the way that is shut.)
  const ax = t.x - Math.sin(t.angle) * 6 - here.x, az = t.z - Math.cos(t.angle) * 6 - here.z, al = Math.hypot(ax, az);
  let shut = [t.from, t.to];
  if (al > 3) {
    let best = 0.7;
    for (const n of neighboursOf(here)) {
      const nl = Math.hypot(n.x - here.x, n.z - here.z) || 1;
      const dot = ((n.x - here.x) * ax + (n.z - here.z) * az) / (nl * al);
      if (dot > best) (best = dot), (shut = [here, n]);
    }
  }
  t.blocked.set(segKey(shut[0], shut[1]), sim.elapsed + 25);
  t.blocked.set(segKey(shut[1], shut[0]), sim.elapsed + 25);
  t.from = here;
  t.to = chooseNext(sim, t, here, null);
  // (Not a road whose way in is itself blocked: a barricade, a wreck, a
  // fallen tree.)
  const blockedAt = (q) => sim.nearSolids(q.x, q.z, 3).some((b) => Math.abs(b.x - q.x) < b.w / 2 + TARGET.radius && Math.abs(b.z - q.z) < b.d / 2 + TARGET.radius);
  for (let k = 0; k < 3 && blockedAt(lanePoint(t.from, t.to, 6)); k++) {
    t.blocked.set(segKey(t.from, t.to), sim.elapsed + 25);
    t.to = chooseNext(sim, t, here, null);
  }
  t.next = null;
  const back = lanePoint(t.from, t.to, 6);
  t.detour = sim.navigation.findPath(t, back, TARGET.radius).slice(1);
  t.detour.push(back);
}

// The player rams the target: box contact, damage by closing speed.
export function resolveTargetContact(sim, t = sim.target) {
  const p = sim.player;
  if (!t || t.state !== "fleeing" || (t.level || 0) !== (p.level || 0)) return 0;
  // (Flying clear over the truck off a hill crest, or it over the car: no
  // contact; jumps.js.)
  if ((p.air || t.air) && clearAbove(sim, p, t, TRUCK_ROOF)) return 0;
  // (The cab first; then the trailer, if it has one: a ram into the
  // trailer counts the same, by the same rules.)
  let contact = policeContact(p, t), body = t;
  if (!contact && t.trailer) {
    contact = trailerContact(p, t.trailer);
    body = t.trailer;
  }
  if (!contact) {
    t.contactSince = null;
    return 0;
  }
  t.lastContactAt = sim.elapsed;
  // (TARGET mode, and COIN RUSH's vans (breakFree): pressed against it
  // for HUNT.glue s, it breaks away.)
  if (t.hunt || t.breakFree) {
    t.contactSince ??= sim.elapsed;
    if (sim.elapsed - t.contactSince > HUNT.glue && !(t.breakT > 0)) {
      t.breakT = HUNT.breakTime;
      t.breakGlue = true;
      t.speed = Math.max(t.speed, Math.hypot(t.vx, t.vz));
      t.contactSince = null;
      t.breakaways = (t.breakaways || 0) + 1;
    }
  }
  const { x: nx, z: nz, depth } = contact;
  const onTrailer = body !== t;
  // Separate (the target is a little lighter than the player's car; the
  // loaded trailer is not: the car takes the whole push-out).
  const give = onTrailer ? 1 : 0.45;
  p.x -= nx * depth * give;
  p.z -= nz * depth * give;
  if (!onTrailer) {
    t.x += nx * depth * 0.55;
    t.z += nz * depth * 0.55;
  }
  const closing = (p.vx - body.vx) * nx + (p.vz - body.vz) * nz;
  if (closing <= 0) return 0;
  // Momentum: the player loses some, the target is shoved along the hit
  // (less through the trailer).
  p.vx -= nx * closing * 0.55;
  p.vz -= nz * closing * 0.55;
  t.vx += nx * closing * (onTrailer ? 0.4 : 0.75);
  t.vz += nz * closing * (onTrailer ? 0.4 : 0.75);
  if (closing < (t.hunt ? HUNT.validHit : TARGET.minHit) || sim.elapsed - t.lastHitAt < (t.hunt ? HUNT.cooldown : TARGET.hitCooldown)) return 0;
  // CITY CHAOS: a hit counts only with real impact and after the cars
  // have come apart since the last one (no coin stream from contact).
  // (The same for a COIN RUSH carrier.)
  if ((sim.chaos || t.carrier) && (closing < TARGET.validHit || !t.armed)) return 0;
  // (TARGET mode: the next ram counts once the cars have come HUNT.rearm m
  // apart since the last one, or after HUNT.rearmTime s.)
  if (t.hunt && !t.armed) return 0;
  t.lastHitAt = sim.elapsed;
  t.armed = false;
  // Proportional to impact severity: a rear-end bump ~5-12, a hard ram
  // 20-30, a T-bone at full speed up to 34.
  // (A car with more impact power takes it down in fewer hits.)
  // CITY CHAOS: the target is the coin carrier: it cannot be destroyed;
  // every hit throws coins out round it. (TARGET HUNT: taking it down is
  // the mission, so there it takes damage as before.)
  // CITY CHAOS: the target is the coin carrier: every valid hit throws out
  // one big coin and it breaks away at speed; after about five
  // reference-strength hits (fewer from a heavy, hard-hitting car) it is
  // wrecked, with a final coin reward.
  // COIN RUSH carrier: its own rule (carrierHit): one BIG COIN a hit, the
  // fifth one blows it up; the car and how hard it hit do not matter.
  if (t.carrier) return carrierHit(sim, t, closing);
  if (t.segments) return segmentHit(sim, t, closing);
  const carrier = !!sim.chaos;
  const st = sim.vehicle?.stats || {};
  const damage = carrier ? 0 : t.hunt ? huntDamage(sim, closing) : clamp((closing - 2) * 3.2, 2, 34) * Math.sqrt(st.impact || 1);
  t.health = Math.max(0, t.health - damage);
  if (carrier) {
    spillCoins(sim, t.x, t.z, SPILL.count);
    const power = clamp(Math.sqrt((st.mass || 1) * (st.impact || 1)) * clamp(closing / 14, 0.6, 1.4), 0.6, 2.5);
    t.hitPoints -= power;
    t.lastPower = power;
    t.escapes++;
    t.next = null; // pick the next junction afresh, away from the player
    pushHitFx(sim, { kind: "coin", x: (p.x + t.x) / 2, z: (p.z + t.z) / 2 });
    if (t.hitPoints <= 0) t.health = 0;
  }
  t.hits++;
  t.damageTaken += damage;
  t.biggestHit = Math.max(t.biggestHit, closing);
  // Knocked about (its speed drops with the hit), then it floors it.
  t.speed *= clamp(1 - closing * 0.03, 0.5, 0.9);
  t.surge = TARGET.surgeTime;
  // (TARGET mode: it breaks away over the car's top speed, and picks its
  // next road afresh.)
  if (t.hunt) {
    t.breakT = HUNT.hitBreak;
    t.breakGlue = false;
    t.next = null;
  }
  sim.recordImpact?.(p, closing, "player-target");
  sim.events.push({ id: ++sim.eventId, type: "targetHit", x: (p.x + t.x) / 2, z: (p.z + t.z) / 2, strength: closing, damage, time: sim.elapsed });
  if (sim.events.length > 64) sim.events.shift();
  if (t.health <= 0) takedown(sim, t);
  return closing;
}

// COIN RUSH: a valid player hit on a coin carrier. It lets go of exactly
// one BIG COIN and breaks away at speed; from the third hit it shows
// damage (light smoke, then heavy); the fifth (its last coin) blows it up.
// Its driving is the same until then.
function carrierHit(sim, t, closing) {
  const c = t.carrier, p = sim.player;
  if (c.stock <= 0 || t.state !== "fleeing") return 0;
  t.lastHitAt = sim.elapsed;
  t.armed = false;
  c.stock--;
  c.hits++;
  c.damage = c.hits >= 4 ? 2 : c.hits >= 3 ? 1 : 0;
  dropBigCoin(sim, t, c.id);
  t.hits++;
  t.escapes++;
  t.biggestHit = Math.max(t.biggestHit, closing);
  t.next = null; // pick the next junction afresh, away from the player
  t.speed *= clamp(1 - closing * 0.03, 0.5, 0.9);
  t.surge = TARGET.surgeTime;
  pushHitFx(sim, { kind: "coin", x: (p.x + t.x) / 2, z: (p.z + t.z) / 2 });
  sim.recordImpact?.(p, closing, "player-target");
  sim.events.push({ id: ++sim.eventId, type: "targetHit", carrier: c.id, x: (p.x + t.x) / 2, z: (p.z + t.z) / 2, strength: closing, damage: 0, stock: c.stock, time: sim.elapsed });
  if (sim.events.length > 64) sim.events.shift();
  if (c.stock === 0) {
    t.health = 0;
    takedown(sim, t);
  }
  return closing;
}

// CHAOS mission truck: every valid hit takes exactly one segment off its
// bar (and throws out the usual coin); smoke from the second; the last
// segment wrecks it. Health follows the segments for the HUD and smoke.
function segmentHit(sim, t, closing) {
  const p = sim.player;
  t.hitPoints = Math.max(0, t.hitPoints - 1);
  t.health = (TARGET.health * t.hitPoints) / t.segments;
  t.lastPower = 1;
  t.hits++;
  t.escapes++;
  t.biggestHit = Math.max(t.biggestHit, closing);
  t.next = null; // pick the next junction afresh, away from the player
  t.speed *= clamp(1 - closing * 0.03, 0.5, 0.9);
  t.surge = TARGET.surgeTime;
  if (sim.chaos) spillCoins(sim, t.x, t.z, SPILL.count);
  pushHitFx(sim, { kind: "coin", x: (p.x + t.x) / 2, z: (p.z + t.z) / 2 });
  sim.recordImpact?.(p, closing, "player-target");
  sim.events.push({ id: ++sim.eventId, type: "targetHit", x: (p.x + t.x) / 2, z: (p.z + t.z) / 2, strength: closing, damage: 0, segments: t.hitPoints, time: sim.elapsed });
  if (sim.events.length > 64) sim.events.shift();
  if (t.hitPoints <= 0) {
    t.health = 0;
    takedown(sim, t);
  }
  return closing;
}

function takedown(sim, t = sim.target) {
  if (t.state === "wrecked") return;
  t.state = "wrecked";
  t.wreckedAt = sim.elapsed;
  t.speed = 0;
  sim.events.push({
    id: ++sim.eventId,
    type: "explosion",
    cause: t.carrier ? "carrier" : "target",
    carrier: t.carrier?.id,
    x: t.x,
    z: t.z,
    ...blastHeight(sim, t),
    angle: t.angle,
    time: sim.elapsed,
    delay: 0,
    chainDepth: 2,
    playerX: sim.player.x,
    playerZ: sim.player.z,
  });
  if (sim.events.length > 64) sim.events.shift();
  // The burnt-out shell stays where it stopped (and its trailer's).
  addWreck(sim, t);
  if (t.trailer) addWreck(sim, t.trailer, 0, { w: TRAILER.width, l: TRAILER.length, shape: "trailer" });
  // (CITY CHAOS coin carrier: a last shower of big coins; chaos.js adds
  // its takedown reward.)
  if (sim.chaos) spillCoins(sim, t.x, t.z, TARGET.wreckCoins);
}
