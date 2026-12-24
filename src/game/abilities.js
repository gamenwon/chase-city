// Vehicle-exclusive items (slot 3) and the one lifecycle every timed item
// effect goes through.
//
//   EXCLUSIVE    which car carries which third item (BASIC keeps CLEAR)
//   slotsFor     the three HUD slots of a car: REPAIR, SHIELD, its own
//   startAbility / updateAbilities / endAbility / clearAbilities
//                the shared lifecycle: activation (start time, end time),
//                per-step update, expiry, and cleanup of everything an
//                effect changed (vehicle stats, the police's target, the
//                decoy car, the bombs) - on expiry, a new game, a map
//                change, the end of the run or the car being wrecked
//   vehicle overlay  GIANT (and later items) change the car's stats only
//                through a derived copy of its vehicle (sim.vehicle); the
//                car's own definition is never touched, and the copy goes
//                back to the original the moment the effect ends
//
// The effects themselves:
//   BOMB       (SPEED)    dropped behind the car on the surface it drives
//                         on; goes off after its fuse as an explosion of
//                         the shared blast system, limited to that surface
//   DECOY      (MINI)     a second MINI drives off along the roads; the
//                         pursuing police (and briefly the boss) chase it
//   GIANT      (MONSTER)  the truck grows: radius, wheels and power scaled
//   BULLDOZER  (ARMORED)  a front blade: frontal hits much stronger, wrecks
//                         in front pushed aside
// Times are the run's own clock (sim.elapsed): a paused game pauses them.
import { CONFIG, clamp, angleDelta } from "./config.js";
import { getVehicle } from "./vehicles.js";
import { surfaceOf } from "./wrecks.js";
import { resolveBuilding } from "../world/layout.js";
import { overpassLocal } from "./overpass.js";
import { updateJump, groundHeight } from "./jumps.js";

export const EXCLUSIVE = Object.freeze({ starter: "clear", super: "bomb", mini: "decoy", monster: "giant", armored: "bulldozer" });
export const exclusiveFor = (vehicleId) => EXCLUSIVE[vehicleId] || "clear";
export const slotsFor = (vehicleId) => Object.freeze(["repair", "shield", exclusiveFor(vehicleId)]);

const push = (sim, e) => {
  sim.events.push({ id: ++sim.eventId, time: sim.elapsed, ...e });
  if (sim.events.length > 64) sim.events.shift();
};
const fwdOf = (a) => ({ x: -Math.sin(a), z: -Math.cos(a) });
const ease = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

// ---------------------------------------------------------------------------
// Lifecycle
export function resetAbilities(sim) {
  clearAbilities(sim);
  sim.abilities = {};
  sim.bombs = [];
  sim.bombId = 0;
  sim.decoy = null;
  sim.vehicleScale = 1;
  sim.blade = null;
  sim.blastSlides = [];
}

export const abilityActive = (sim, id) => !!sim.abilities?.[id];
export function abilityRemaining(sim, id) {
  const a = sim.abilities?.[id];
  return a ? Math.max(0, a.until - sim.elapsed) : 0;
}

// Starts a timed effect (the item's own `start` has already checked it is
// possible). hooks: { update(sim, a, dt), end(sim, a, reason) }.
export function startAbility(sim, def, hooks, data = {}) {
  const a = { id: def.id, def, hooks, startedAt: sim.elapsed, until: sim.elapsed + def.duration, ...data };
  sim.abilities[def.id] = a;
  return a;
}

export function endAbility(sim, id, reason = "expired", quiet = false) {
  const a = sim.abilities?.[id];
  if (!a) return;
  delete sim.abilities[id];
  a.hooks.end?.(sim, a, reason);
  if (!quiet) push(sim, { type: "item", item: id, phase: "end", reason, x: sim.player.x, z: sim.player.z, y: sim.player.y || 0 });
  applyVehicleMods(sim);
}

// Everything back to normal at once (new game, map change, the car
// switched): no events, nothing left behind in the police or the stats.
export function clearAbilities(sim) {
  for (const id of Object.keys(sim.abilities || {})) endAbility(sim, id, "reset", true);
  for (const c of sim.police || []) if (c.lureUntil != null) delete c.lureUntil;
  if (sim.destroyer) delete sim.destroyer.lureUntil;
  sim.decoy = null;
  sim.bombs = [];
  sim.blade = null;
  sim.vehicleScale = 1;
  if (sim.vehicle?.giantOverlay) sim.vehicle = unwrap(sim.vehicle);
}

// Each simulation step, before the cars move.
export function updateAbilities(sim, dt) {
  for (const id of Object.keys(sim.abilities)) {
    const a = sim.abilities[id];
    if (sim.elapsed >= a.until) endAbility(sim, id, "expired");
    else a.hooks.update?.(sim, a, dt);
  }
  updateBombs(sim);
  updateBlastSlides(sim, dt);
  applyVehicleMods(sim);
}

// The run ended (success, arrest, the car wrecked): effects stop now.
export function endAllAbilities(sim, reason) {
  for (const id of Object.keys(sim.abilities || {})) endAbility(sim, id, reason);
  if (sim.bombs?.length) {
    for (const b of sim.bombs) push(sim, { type: "item", item: "bomb", phase: "defuse", bombId: b.id, x: b.x, z: b.z, y: b.y });
    sim.bombs = [];
  }
}

// The car's stats this step: its own, with the active effects' changes.
// (Only its own overlay is ever replaced: the car the run had when GIANT
// began - whatever set it - is what comes back afterwards.)
const unwrap = (v) => (v?.giantOverlay ? v.base : v);
function applyVehicleMods(sim) {
  const g = sim.abilities?.giant;
  if (!g) {
    if (sim.vehicle?.giantOverlay) sim.vehicle = sim.vehicle.base;
    sim.vehicleScale = 1;
    return;
  }
  const base = (g.baseVehicle ??= unwrap(sim.vehicle) || getVehicle(sim.vehicleId));
  const f = giantFactor(sim, g), d = g.def, s = base.stats;
  const k = 1 + (d.scale - 1) * f, pw = 1 + (d.power - 1) * f;
  sim.vehicleScale = k;
  sim.vehicle = {
    ...base,
    base,
    giantOverlay: true,
    stats: Object.freeze({
      ...s,
      radius: s.radius * k,
      wheelRadius: (s.wheelRadius || 0.9) * k,
      clearance: (s.clearance || 0.88) * k,
      wheelBase: (s.wheelBase || 2.2) * k,
      track: (s.track || 2.4) * k,
      mass: s.mass * (1 + (d.mass - 1) * f),
      impact: s.impact * pw,
      env: s.env * pw,
      // (Big tyres: less speed lost climbing debris; police crushed at a
      // much lower closing speed; climbs at the truck's own slope limit.)
      climbCap: d.climbCap,
      climbBite: d.climbBite,
      crushHit: 12 + (d.crushHit - 12) * f,
      crushClosing: 6 + (d.crushClosing - 6) * f,
      retain: Math.min(0.9, (s.retain || 0) + 0.2 * f),
      propRetain: Math.min(0.95, (s.propRetain || 0) + 0.15 * f),
    }),
  };
}

// ---------------------------------------------------------------------------
// Shared checks
const insideSolid = (sim, x, z, r, body) =>
  sim.nearSolids(x, z, r + 4).some((b) => !(body && sim.passesBarricade(body, b, false)) && (b.yMax == null || (body?.y || 0) < b.yMax - 0.35) && resolveBuilding({ x, z }, b, r));

// A point on the same driving surface as the car, reachable from it in a
// straight line (nothing solid between, no step up or down, same deck).
export function sameSurfacePoint(sim, p, x, z, r) {
  const lvl = p.level || 0;
  if (lvl === 1) {
    const at = surfaceOf(sim, { x, z, level: 1 });
    if (at.level !== 1 || at.op !== p.op) return null;
    const op = sim.overpasses?.[p.op];
    if (op && Math.abs(overpassLocal(op, x, z).lat) > op.W / 2 - r - 0.15) return null;
    return { x, z, y: at.y, level: 1, op: p.op };
  }
  const bound = sim.escape?.bound ?? 106;
  if (Math.max(Math.abs(x), Math.abs(z)) > bound - r - 0.5) return null;
  const y0 = p.y || 0;
  for (let k = 1; k <= 4; k++) {
    const qx = p.x + ((x - p.x) * k) / 4, qz = p.z + ((z - p.z) * k) / 4;
    if (insideSolid(sim, qx, qz, k === 4 ? r : 0.35, p)) return null;
    if (Math.abs(groundHeight(sim.layout?.mounds || [], qx, qz) - y0) > 0.9) return null;
  }
  return { x, z, y: groundHeight(sim.layout?.mounds || [], x, z), level: 0, op: null };
}

// ---------------------------------------------------------------------------
// BOMB
export function dropBomb(sim, def) {
  const p = sim.player, f = fwdOf(p.angle);
  // Straight back, or toward the closest pursuer right behind (within
  // `aimCone` degrees of straight back, `aimRange` m): a little farther
  // back toward it, so it meets the car that is on the player's tail.
  let ux = -f.x, uz = -f.z, back = def.back;
  let near = null, nd = def.aimRange;
  const cos = Math.cos((def.aimCone * Math.PI) / 180);
  const chasers = sim.police.filter((c) => c.state === "active");
  if (sim.destroyer && sim.destroyer.state !== "wrecked") chasers.push(sim.destroyer);
  for (const c of chasers) {
    if ((c.level || 0) !== (p.level || 0) || Math.abs((c.y || 0) - (p.y || 0)) > 1.5) continue;
    const dx = c.x - p.x, dz = c.z - p.z, d = Math.hypot(dx, dz);
    if (d < nd && d > 0.5 && -(dx * f.x + dz * f.z) / d >= cos) (near = c), (nd = d);
  }
  if (near) {
    ux = (near.x - p.x) / nd;
    uz = (near.z - p.z) / nd;
    back = clamp(nd * 0.55, def.back, def.backMax);
  }
  const spot = sameSurfacePoint(sim, p, p.x + ux * back, p.z + uz * back, 0.45) ||
    sameSurfacePoint(sim, p, p.x - f.x * def.back, p.z - f.z * def.back, 0.45) ||
    sameSurfacePoint(sim, p, p.x - f.x * def.back * 0.5, p.z - f.z * def.back * 0.5, 0.45) || { x: p.x, z: p.z, y: surfaceOf(sim, p).y, level: p.level || 0, op: p.level ? p.op : null };
  const gap = Math.hypot(spot.x - p.x, spot.z - p.z);
  const bomb = { id: ++sim.bombId, ...spot, placedAt: sim.elapsed, fuseAt: sim.elapsed + def.delay, armAt: sim.elapsed + def.arm, dropGap: gap, aimed: near ? (near === sim.destroyer ? "boss" : near.id) : null, def };
  sim.bombs.push(bomb);
  sim.itemStats.bombs = (sim.itemStats.bombs || 0) + 1;
  return { bombId: bomb.id, x: bomb.x, z: bomb.z, y: bomb.y, level: bomb.level, fuse: def.delay, aimed: bomb.aimed };
}

// A police car or the boss on the bomb's surface within `trigger` m.
function bombTripped(sim, b) {
  const r = b.def.trigger, L = { layer: { level: b.level, op: b.op, y: b.y } };
  for (const c of sim.police) if (c.state === "active" && Math.hypot(c.x - b.x, c.z - b.z) < r && onBlastLayer(L, c)) return true;
  const d = sim.destroyer;
  return !!(d && d.state !== "wrecked" && Math.hypot(d.x - b.x, d.z - b.z) < r + 0.5 && onBlastLayer(L, d));
}

function updateBombs(sim) {
  if (!sim.bombs.length) return;
  for (const b of [...sim.bombs]) {
    // (It lies where it was dropped; a deck that gave way under it drops it
    // to the street below, never leaves it floating.)
    if (b.level === 1) {
      const at = surfaceOf(sim, b);
      if (at.level !== 1) Object.assign(b, { level: 0, op: null, y: at.y });
    }
    const tripped = sim.elapsed + 1e-9 >= (b.armAt ?? b.fuseAt) && sim.elapsed + 1e-9 < b.fuseAt && bombTripped(sim, b);
    if (sim.elapsed + 1e-9 < b.fuseAt && !tripped) continue;
    sim.bombs.splice(sim.bombs.indexOf(b), 1);
    const d = b.def, strength = (d.radius / 8) ** 2;
    // (The player's car: hurt only when it went back toward the bomb.)
    const pd = Math.hypot(sim.player.x - b.x, sim.player.z - b.z);
    const selfHarm = b.dropGap == null || pd < b.dropGap - (d.selfMargin ?? 0);
    push(sim, {
      type: "explosion",
      cause: "bomb",
      bomb: true,
      attr: "player",
      strength,
      core: d.core,
      bossShare: d.bossShare,
      playerDamage: selfHarm ? d.player : 0,
      tripped,
      layer: { level: b.level, op: b.op, y: b.y },
      x: b.x,
      z: b.z,
      ...(b.y > 0.05 ? { y: b.y } : {}),
      angle: 0,
      delay: 0,
      chainDepth: 0,
      chainRoot: null,
      playerX: sim.player.x,
      playerZ: sim.player.z,
      bombId: b.id,
    });
    blastWrecks(sim, b, d);
    sim.stats.explosions++;
    sim.itemStats.bombBlasts = (sim.itemStats.bombBlasts || 0) + 1;
    if (tripped) sim.itemStats.bombTripped = (sim.itemStats.bombTripped || 0) + 1;
  }
}

// SPEED BOMB: the blast throws the wrecks and rubble round it outward (they
// stay in the world: CLEAR is the item that removes them). Each slides
// away from the bomb - further the closer it lay, up to def.push m - over a
// few tenths of a second, every step checked like the BULLDOZER's pushes
// (wreckSpot: never into a building, off the map, onto another wreck or
// onto another level / terrace); one that meets something stops there.
function blastWrecks(sim, b, def) {
  const reach = def.radius + (def.pushReach ?? 2), most = def.push ?? 0;
  if (!most) return;
  const lvl = b.level || 0;
  const list = lvl === 1 ? sim.wrecks.filter((w) => w.solid && w.level === 1 && w.op === b.op) : sim.nearSolids(b.x, b.z, reach + 3).filter((w) => (w.kind === "wreck" || w.kind === "rubble") && w.solid !== false && !w.level && Math.max(w.w, w.d) < 6);
  for (const w of list) {
    const dx = w.x - b.x, dz = w.z - b.z, r = Math.hypot(dx, dz);
    if (r > reach + Math.max(w.w, w.d) / 2) continue;
    if (Math.abs((w.y ?? 0) - (b.y ?? 0)) > 1.2) continue;
    const a = r > 0.3 ? Math.atan2(dz, dx) : sim.random() * Math.PI * 2;
    const dist = Math.max(1.2, most * (1 - Math.min(1, r / reach) * 0.6));
    const old = (sim.blastSlides ||= []).find((q) => q.w === w);
    if (old) Object.assign(old, { ux: Math.cos(a), uz: Math.sin(a), left: dist });
    else sim.blastSlides.push({ w, ux: Math.cos(a), uz: Math.sin(a), left: dist, v: def.pushSpeed ?? 16 });
  }
}
function updateBlastSlides(sim, dt) {
  if (!sim.blastSlides?.length) return;
  let moved = false;
  for (const q of [...sim.blastSlides]) {
    const w = q.w;
    const stepLen = Math.min(q.left, q.v * dt);
    let spot = null;
    // (Blocked: a shorter step; still blocked: it stops where it is.)
    for (const k of [1, 0.5, 0.25]) {
      spot = wreckSpot(sim, w, w.x + q.ux * stepLen * k, w.z + q.uz * stepLen * k);
      if (spot) {
        q.left -= stepLen * k;
        break;
      }
    }
    if (spot) {
      w.x = spot.x;
      w.z = spot.z;
      w.y = spot.y;
      w.blastedAt = sim.elapsed;
      moved = true;
    }
    q.v = Math.max(4, q.v * (1 - dt * 3));
    if (!spot || q.left <= 0.02 || !w.solid) {
      sim.blastSlides.splice(sim.blastSlides.indexOf(q), 1);
      sim.itemStats.wrecksBlasted = (sim.itemStats.wrecksBlasted || 0) + 1;
    }
  }
  if (moved) (sim.solidGridFor = null), sim.navigation?.solidsMoved?.(); // re-bin: physics (and route checks) see them at once
  // (Police routes: once they have all come to rest.)
  if (moved || !sim.blastSlides.length) {
    if (!sim.blastSlides.length && sim.blastNavPending) {
      sim.blastNavPending = false;
      sim.refreshNavigation();
    } else if (moved) sim.blastNavPending = true;
  }
}

// Is this object on the bomb's surface (blast.js)? Same level, the same
// deck, and not a different terrace far above or below.
export function onBlastLayer(e, o) {
  const L = e.layer;
  if (!L || !o) return true;
  if ((o.level || 0) !== L.level) return false;
  if (L.level === 1 && o.op != null && o.op !== L.op) return false;
  return Math.abs((o.y || 0) - L.y) < 3;
}

// ---------------------------------------------------------------------------
// DECOY
export function decoyBlocked(sim) {
  const p = sim.player;
  if (p.recover || p.tunnel || p.falling) return "busy";
  if (!sim.navigation?.nodes?.length) return "no-road";
  return null;
}

export function startDecoy(sim, def) {
  const p = sim.player, f = fwdOf(p.angle), r = { x: -f.z, z: f.x };
  const R = getVehicle("mini").stats.radius;
  // A free spot beside or behind the car on its own surface, else the
  // car's own spot (the decoy never collides with the player).
  const w = def.side ?? 3;
  // (Right beside it first: on the side with more room, so it can run
  // alongside; then a little behind; then straight behind.)
  const room = (k) => [1.5, 3, 5].filter((a) => sameSurfacePoint(sim, p, p.x + r.x * k * w * 1.6 + f.x * a, p.z + r.z * k * w * 1.6 + f.z * a, R)).length;
  const first = room(-1) > room(1) ? -1 : 1;
  const tries = [
    [r.x * w * first, r.z * w * first, first], [-r.x * w * first, -r.z * w * first, -first],
    [r.x * 2.4 - f.x * 2.5, r.z * 2.4 - f.z * 2.5, 0], [-r.x * 2.4 - f.x * 2.5, -r.z * 2.4 - f.z * 2.5, 0], [-f.x * 4, -f.z * 4, 0],
  ];
  let spot = null, side = 0;
  for (const [dx, dz, sd] of tries) if ((spot = sameSurfacePoint(sim, p, p.x + dx, p.z + dz, R + 0.15))) {
    side = sd;
    break;
  }
  spot ||= { x: p.x, z: p.z, y: surfaceOf(sim, p).y, level: p.level || 0, op: p.level ? p.op : null };
  const sp = Math.min(Math.hypot(p.vx || 0, p.vz || 0), def.speed);
  const d = {
    isDecoy: true,
    id: "decoy",
    x: spot.x,
    z: spot.z,
    y: spot.y,
    level: spot.level,
    op: spot.op,
    angle: p.angle,
    speed: sp,
    vx: f.x * sp,
    vz: f.z * sp,
    radius: R,
    route: [],
    noRamp: true,
    bornAt: sim.elapsed,
    netSpeed: sp,
    fleeSpeed: sp,
    groundSpeed: sp,
    effectiveEscapeSpeed: sp,
    contained: false,
    cordonActive: false,
    cordonCandidate: false,
    captureProgress: 0,
    heliTracked: false,
    plans: 0,
    lastProgress: { x: spot.x, z: spot.z, at: sim.elapsed },
    // Alongside the player for a moment (beside it only).
    side,
    sideGap: w,
    parallelUntil: side ? sim.elapsed + (def.parallel ?? 0) : sim.elapsed,
    split: { x: p.x, z: p.z, y: p.y || 0 },
  };
  sim.decoy = d;
  planDecoy(sim, d, def);
  // The police after the player (and close enough to see it) go for the
  // decoy; the boss for a shorter time.
  let lured = 0;
  for (const c of sim.police) {
    if (c.state !== "active" || c.blockState === "hold") continue;
    if (Math.hypot(c.x - p.x, c.z - p.z) > def.lureRange) continue;
    c.lureUntil = sim.elapsed + Math.min(def.police, def.duration);
    c.luredAt = sim.elapsed; // (the renderer marks the turn)
    c.routeTimer = 0;
    lured++;
  }
  const boss = sim.destroyer;
  if (boss && boss.state !== "wrecked" && Math.hypot(boss.x - p.x, boss.z - p.z) <= def.lureRange * 1.3) {
    boss.lureUntil = sim.elapsed + def.boss;
    boss.luredAt = sim.elapsed;
    boss.routeAt = -9;
  }
  startAbility(sim, def, { update: updateDecoy, end: endDecoy });
  sim.itemStats.lured = (sim.itemStats.lured || 0) + lured;
  return { x: d.x, z: d.z, y: d.y, angle: d.angle, lured, boss: !!boss?.lureUntil };
}

// A goal 35-90 m away along the roads, in a direction other than the
// player's (the more the better), reachable on the road network.
function planDecoy(sim, d, def) {
  const nav = sim.navigation, p = sim.player;
  d.plans++;
  const from = nav.nearest(d, d, d.radius) || nav.nearest(d);
  if (!from) return;
  const dist = new Map([[from.id, 0]]), queue = [from];
  for (let k = 0; k < queue.length && k < 600; k++)
    for (const id of queue[k].neighbors) {
      const m = nav.nodes[id];
      if (!m || m.dead) continue;
      const dd = dist.get(queue[k].id) + Math.hypot(m.x - queue[k].x, m.z - queue[k].z);
      if (dd > def.maxGoal + 30) continue;
      if (!dist.has(id) || dd < dist.get(id)) {
        if (!dist.has(id)) queue.push(m);
        dist.set(id, dd);
      }
    }
  const ph = p.angle, pf = fwdOf(ph);
  let best = null, bestScore = -Infinity;
  for (const [id, dd] of dist) {
    if (dd < def.minGoal || dd > def.maxGoal) continue;
    const n = nav.nodes[id];
    const away = Math.hypot(n.x - p.x, n.z - p.z);
    const dir = Math.atan2(-(n.x - d.x), -(n.z - d.z));
    const off = Math.abs(angleDelta(dir, ph)); // 0: where the player goes
    // (Not ahead of the player along its own road: elsewhere.)
    const ahead = (n.x - p.x) * pf.x + (n.z - p.z) * pf.z;
    const score = off * 18 + away * 0.6 - (ahead > 0 && off < 0.6 ? 80 : 0) - (n.id === d.lastGoal ? 50 : 0);
    if (score > bestScore) (bestScore = score), (best = n);
  }
  if (!best) return;
  d.lastGoal = best.id;
  d.goal = { x: best.x, z: best.z, level: best.level || 0, op: best.op };
  d.route = nav.findPath(d, d.goal, d.radius) || [];
  d.noRamp = !d.route.some((q) => q.level === 1);
}

function updateDecoy(sim, a, dt) {
  const d = sim.decoy, def = a.def;
  if (!d) return;
  // Gone off its road surface (a broken deck under it): it vanishes.
  if (d.falling) return endAbility(sim, "decoy", "lost");
  const nav = sim.navigation;
  if (sim.elapsed < d.parallelUntil && runAlongside(sim, d, dt)) return;
  if (d.parallelUntil > d.bornAt && !d.leftAt) {
    // (Done running alongside: its own road from here.)
    d.leftAt = sim.elapsed;
    d.route = [];
    planDecoy(sim, d, def);
  }
  // (A plan that found no road is retried every half second, not every
  // step: meanwhile it keeps its heading.)
  if ((!d.route.length || !d.goal || Math.hypot(d.x - d.goal.x, d.z - d.goal.z) < 4) && sim.elapsed >= (d.retryAt ?? -9)) {
    planDecoy(sim, d, def);
    if (!d.route.length) d.retryAt = sim.elapsed + 0.5;
  }
  while (d.route.length > 1 && Math.hypot(d.x - d.route[0].x, d.z - d.route[0].z) < 3) d.route.shift();
  if (d.route.length > 1 && (d.route[1].level || 0) === (d.level || 0) && nav.clear(d, d.route[1], d.radius + 0.2)) d.route.shift();
  const t = d.route[0] || d.goal || { x: d.x - Math.sin(d.angle) * 10, z: d.z - Math.cos(d.angle) * 10 };
  const head = Math.atan2(-(t.x - d.x), -(t.z - d.z));
  const err = angleDelta(head, d.angle);
  d.angle += clamp(err, -def.turn * dt, def.turn * dt);
  const want = def.speed * clamp(1 - Math.abs(err) * 0.5, 0.35, 1);
  d.speed += clamp(want - d.speed, -20 * dt, 11 * dt);
  const f = fwdOf(d.angle);
  d.vx = f.x * d.speed;
  d.vz = f.z * d.speed;
  const before = { x: d.x, z: d.z };
  const hit = sim.move(d, dt, d.radius);
  updateJump(sim, d, dt, 1);
  if (!d.air && (d.level || 0) === 0) d.y = groundHeight(sim.layout?.mounds || [], d.x, d.z);
  const moved = Math.hypot(d.x - before.x, d.z - before.z) / Math.max(dt, 1e-6);
  d.netSpeed = d.fleeSpeed = d.groundSpeed = d.effectiveEscapeSpeed = moved;
  if (hit) d.speed *= 0.8;
  // Not getting anywhere for a second: plan a new way.
  if (Math.hypot(d.x - d.lastProgress.x, d.z - d.lastProgress.z) > 3) d.lastProgress = { x: d.x, z: d.z, at: sim.elapsed };
  else if (sim.elapsed - d.lastProgress.at > 1) {
    d.route = [];
    d.lastProgress.at = sim.elapsed;
    planDecoy(sim, d, def);
  }
}

// The first moment: the decoy keeps pace beside the player, on the same
// heading, `side` m off to the side. Only where that spot is clear road on
// the same surface (sameSurfacePoint); the moment it is not (a wall, a
// parked car's box, the end of the deck), or it bumps into anything, it
// stops and takes its own road. False when it cannot run alongside.
function runAlongside(sim, d, dt) {
  const p = sim.player, f = fwdOf(p.angle), r = { x: -f.z, z: f.x };
  const pv = Math.hypot(p.vx || 0, p.vz || 0);
  const lead = Math.max(0.4, pv * dt * 3);
  const w = d.side * d.sideGap;
  const tx = p.x + r.x * w + f.x * lead, tz = p.z + r.z * w + f.z * lead;
  if (!sameSurfacePoint(sim, d, tx, tz, d.radius + 0.1)) {
    d.parallelUntil = sim.elapsed;
    return false;
  }
  // Toward the spot beside the player, at the player's pace.
  const sp = Math.max(pv, 6);
  let vx = (tx - d.x) / Math.max(dt, 1e-3), vz = (tz - d.z) / Math.max(dt, 1e-3);
  const v = Math.hypot(vx, vz), cap = sp * 1.25;
  if (v > cap) (vx *= cap / v), (vz *= cap / v);
  d.vx = vx;
  d.vz = vz;
  d.speed = Math.hypot(vx, vz);
  d.angle += clamp(angleDelta(p.angle, d.angle), -6 * dt, 6 * dt);
  const hit = sim.move(d, dt, d.radius);
  if (!d.air && (d.level || 0) === 0) d.y = groundHeight(sim.layout?.mounds || [], d.x, d.z);
  d.netSpeed = d.fleeSpeed = d.groundSpeed = d.effectiveEscapeSpeed = d.speed;
  d.lastProgress = { x: d.x, z: d.z, at: sim.elapsed };
  if (hit) d.parallelUntil = sim.elapsed;
  return true;
}

function endDecoy(sim, a, reason) {
  const d = sim.decoy;
  if (d && reason !== "reset") push(sim, { type: "item", item: "decoy", phase: "vanish", x: d.x, z: d.z, y: d.y || 0, angle: d.angle });
  sim.decoy = null;
  for (const c of sim.police)
    if (c.lureUntil != null) {
      delete c.lureUntil;
      c.route = [];
      c.routeTimer = 0;
    }
  if (sim.destroyer) delete sim.destroyer.lureUntil;
}

// The target a police car steers for this step: the decoy while lured.
export function policeTarget(sim, c) {
  if (c.lureUntil == null) return sim.player;
  if (!sim.decoy || sim.elapsed >= c.lureUntil) {
    delete c.lureUntil;
    c.route = [];
    c.routeTimer = 0;
    return sim.player;
  }
  return sim.decoy;
}
export function bossLure(sim, d) {
  if (d?.lureUntil == null) return null;
  if (!sim.decoy || sim.elapsed >= d.lureUntil) {
    delete d.lureUntil;
    d.routeAt = -9;
    return null;
  }
  return sim.decoy;
}

// ---------------------------------------------------------------------------
// GIANT
function giantFactor(sim, g) {
  const t = sim.elapsed - g.startedAt, left = g.until - sim.elapsed;
  return ease(Math.min(t / g.def.grow, left / g.def.grow, 1));
}

export function giantBlocked(sim, def) {
  const p = sim.player;
  if (p.recover || p.tunnel || p.falling || p.air) return "busy";
  const R = getVehicle(sim.vehicleId).stats.radius * def.scale;
  // Room for the big truck where it stands (else not used, not consumed).
  if (p.level === 1) {
    const op = sim.overpasses?.[p.op];
    if (op) {
      const loc = overpassLocal(op, p.x, p.z), k = R / 1.15;
      if (Math.abs(loc.lat) + Math.max(R, 2.15 * k) > op.W / 2 - 0.05) return "no-room";
    }
    for (const w of sim.wrecks) if (w.solid && w.level === 1 && w.op === p.op && resolveBuilding({ x: p.x, z: p.z }, w, R) && !sim.passesBarricade(p, w, false)) return "no-room";
    return null;
  }
  // (Against a wall it is pushed off it as it grows: room within that
  // much of where it stands is enough, on its own surface.)
  if (!insideSolid(sim, p.x, p.z, R + def.room, p)) return null;
  const grow = R - getVehicle(sim.vehicleId).stats.radius + 0.15;
  for (const k of [0.5, 1])
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2, x = p.x + Math.cos(ang) * grow * k, z = p.z + Math.sin(ang) * grow * k;
      if (!insideSolid(sim, x, z, R + def.room, p) && sameSurfacePoint(sim, p, x, z, 0.3)) return null;
    }
  return "no-room";
}

export function startGiant(sim, def) {
  startAbility(sim, def, {
    update: (s) => {
      s.player.giantScale = s.vehicleScale;
    },
    end: (s) => {
      s.player.giantScale = 1;
    },
  });
  sim.itemStats.giants = (sim.itemStats.giants || 0) + 1;
  return { scale: def.scale };
}

// ---------------------------------------------------------------------------
// BULLDOZER
export function startBulldozer(sim, def) {
  const a = startAbility(sim, def, {
    update: (s, ab, dt) => {
      s.blade = { power: def.power, cos: Math.cos((def.arc * Math.PI) / 180), deployed: ease((s.elapsed - ab.startedAt) / def.deploy) };
      if (s.blade.deployed >= 0.5) sweepWrecks(s, { blade: def.blade, reach: def.reach, sideStep: def.sideStep, minSpeed: 1.5, flatten: true, navEvery: def.navEvery }, dt);
    },
    end: (s) => {
      s.blade = null;
      if (s.bladeNavDirty) {
        s.bladeNavDirty = false;
        s.refreshNavigation();
      }
    },
  });
  sim.blade = { power: def.power, cos: Math.cos((def.arc * Math.PI) / 180), deployed: 0 };
  sim.itemStats.bulldozers = (sim.itemStats.bulldozers || 0) + 1;
  void a;
  return { power: def.power };
}

// ARMORED, 5th round (vehicles.js plow): it breaks through. Driving
// normally, wrecks and low rubble in its path are shoved aside as it comes
// at them (from plow.minSpeed; a heavier car than the coupe, lighter than
// the MONSTER, which climbs straight over them). With its power item
// (BULLDOZER) or SHIELD on, what can be destroyed in front of it - cars,
// police cars not holding it for an arrest, props, wrecks, low walls -
// gives way without stopping it: the blade's power head-on (shieldPower),
// and a wreck that cannot be pushed aside is flattened. Buildings that do
// not break, the map's edge and terrain stop it as before.
export const ARMOR_PLOW = Object.freeze({
  shieldPower: 3, // as the blade (items.js bulldozer.power)
  arc: 55, // deg either side of straight ahead
  // (normal: drag - the share of its speed lost each frame it shoves a
  // wreck, so it gets through clearly better than the coupe but not as
  // freely as the MONSTER over the top.)
  // (normal: car wrecks only - the concrete of a fallen elevated road
  // still stops it; with the power item or SHIELD, that too.)
  normal: Object.freeze({ blade: 1.5, reach: 0.9, sideStep: 0.16, minSpeed: 7, flatten: false, navEvery: 1, drag: 0.035, wrecksOnly: true }),
  strong: Object.freeze({ blade: 1.75, reach: 1.8, sideStep: 0.3, minSpeed: 1.5, flatten: true, navEvery: 1 }),
});
const ARC_COS = Math.cos((ARMOR_PLOW.arc * Math.PI) / 180);
const plows = (sim) => !!sim.vehicle?.stats?.plow;
const shieldOn = (sim) => sim.elapsed < (sim.shieldUntil ?? -Infinity);
// The power on a contact in direction (nx, nz) from the car: the blade's
// head-on; the ARMORED's under SHIELD; else 1.
export function plowFactor(sim, nx, nz) {
  const b = sim.blade ? bladeFactor(sim, nx, nz) : 1;
  if (b > 1 || !plows(sim) || !shieldOn(sim)) return b;
  const l = Math.hypot(nx, nz);
  if (l < 1e-6) return 1;
  const f = fwdOf(sim.player.angle);
  return (nx * f.x + nz * f.z) / l >= ARC_COS ? ARMOR_PLOW.shieldPower : 1;
}
// Each step for the ARMORED (simulation.js): its wreck sweep - normal, or
// strong under SHIELD (the BULLDOZER runs its own, with the blade).
export function armorPlow(sim, dt) {
  if (!plows(sim) || sim.blade) return;
  sweepWrecks(sim, shieldOn(sim) ? ARMOR_PLOW.strong : ARMOR_PLOW.normal, dt);
  // (The last push of a run: police routes brought up to date.)
  if (sim.bladeNavDirty && sim.elapsed - (sim.bladeNavAt ?? -9) > 1) {
    sim.bladeNavAt = sim.elapsed;
    sim.bladeNavDirty = false;
    sim.refreshNavigation();
  }
}

// The frontal factor for a contact in direction (nx, nz) from the car (the
// blade's arc only): the blade's power, else 1.
export function bladeFactor(sim, nx, nz) {
  const b = sim.blade;
  if (!b || b.deployed < 0.5) return 1;
  const l = Math.hypot(nx, nz);
  if (l < 1e-6) return 1;
  const f = fwdOf(sim.player.angle);
  return (nx * f.x + nz * f.z) / l >= b.cos ? b.power : 1;
}

// ARMORED: its armoured nose hits harder than its flanks. The car's
// `frontal` factor for something in the direction (nx, nz) from the car
// (within its frontArc of straight ahead), else 1. (Data: vehicles.js.)
// (what = "env": buildings and pillars, its frontalEnv factor.)
export function frontalFactor(sim, nx, nz, what = "car") {
  const st = sim.vehicle?.stats;
  const k = what === "env" ? st?.frontalEnv ?? st?.frontal : st?.frontal;
  if (!k || k === 1) return 1;
  const l = Math.hypot(nx, nz);
  if (l < 1e-6) return 1;
  const f = fwdOf(sim.player.angle);
  return (nx * f.x + nz * f.z) / l >= (st.frontArc ?? 0.7) ? k : 1;
}

// Wrecks and rubble in front of the car are pushed aside (and along, if
// the side is taken), each to a valid spot: never into a building, off a
// deck or the map, onto another wreck or another terrace. (BULLDOZER: the
// blade; ARMORED: its plow - ARMOR_PLOW.) def: blade (half width cleared),
// reach (m ahead), sideStep (m per frame), minSpeed, flatten (one that
// cannot be moved anywhere is flattened: still there, no longer solid).
function sweepWrecks(sim, def, dt) {
  const p = sim.player;
  if (p.air) return;
  // (Pressed against a wreck the car barely moves: the drive it is putting
  // in - its commanded speed - still pushes, so a pile it stopped at gives.)
  const sp = Math.max(Math.hypot(p.vx || 0, p.vz || 0), Math.min(Math.max(p.speed || 0, 0), 10) * 0.6);
  if (sp < def.minSpeed) return;
  const f = fwdOf(p.angle), lat = { x: -f.z, z: f.x }, R = sim.vehicle.stats.radius;
  const lvl = p.level || 0;
  const list = lvl === 1 ? sim.wrecks.filter((w) => w.solid && w.level === 1 && w.op === p.op) : sim.nearSolids(p.x, p.z, R + 7).filter((w) => (w.kind === "wreck" || (w.kind === "rubble" && !def.wrecksOnly)) && w.solid !== false && Math.max(w.w, w.d) < 6);
  let moved = false, flat = false, pushed = 0;
  for (const w of list) {
    const dx = w.x - p.x, dz = w.z - p.z;
    const fa = dx * f.x + dz * f.z, la = dx * lat.x + dz * lat.z;
    const half = Math.max(w.w, w.d) / 2;
    if (fa < 0 || fa > R + half + def.reach) continue;
    const clearLat = def.blade + half * 0.8;
    if (Math.abs(la) >= clearLat + 0.2) continue;
    if (Math.abs((w.y ?? groundHeight(sim.layout?.mounds || [], w.x, w.z)) - (p.y || 0)) > 0.8) continue;
    const side = la >= 0 ? 1 : -1;
    const ls = Math.min(def.sideStep * dt * 60, 0.5) * Math.min(1, sp / 10 + 0.4);
    const fs = Math.min(sp * dt * 1.05, 0.6);
    const tries = [
      [lat.x * side * ls + f.x * fs, lat.z * side * ls + f.z * fs],
      [lat.x * side * ls, lat.z * side * ls],
      [f.x * fs, f.z * fs],
      // (That side blocked - a wall, another wreck: the other side.)
      [-lat.x * side * ls + f.x * fs, -lat.z * side * ls + f.z * fs],
      [-lat.x * side * ls, -lat.z * side * ls],
    ];
    let done = false;
    for (const [mx, mz] of tries) {
      const spot = wreckSpot(sim, w, w.x + mx, w.z + mz);
      if (!spot) continue;
      w.x = spot.x;
      w.z = spot.z;
      w.y = spot.y;
      w.bladedAt = sim.elapsed;
      moved = done = true;
      pushed++;
      sim.itemStats.wrecksPushed = (sim.itemStats.wrecksPushed || 0) + 1;
      break;
    }
    // (Nowhere to push it - a pile-up across the road: flattened, driven
    // over. Only right in the car's path.)
    if (!done && def.flatten && fa < R + half + 0.6 && Math.abs(la) < def.blade + half * 0.5) {
      w.solid = false;
      w.flattened = true;
      w.bladedAt = sim.elapsed;
      moved = flat = true;
      sim.stats.wrecksFlattened = (sim.stats.wrecksFlattened || 0) + 1;
    }
  }
  // (Shoving costs the plain-driving ARMORED some speed.)
  if (pushed && def.drag) {
    const k = 1 - def.drag;
    p.vx *= k;
    p.vz *= k;
    p.speed = (p.speed || 0) * k;
  }
  // (A flattened one leaves the solids at once: physics would still meet
  // it this step.)
  if (flat) {
    sim.bladeNavAt = sim.elapsed;
    sim.bladeNavDirty = false;
    sim.refreshNavigation();
  } else if (moved) {
    sim.solidGridFor = null; // re-bin: physics sees them at once
    sim.navigation?.solidsMoved?.();
    sim.bladeNavDirty = true;
    // (Police routes and the deck wreck list: refreshed at most once a
    // second while pushing, and once more when the blade retracts.)
    if (sim.elapsed - (sim.bladeNavAt ?? -9) > def.navEvery) {
      sim.bladeNavAt = sim.elapsed;
      sim.bladeNavDirty = false;
      sim.refreshNavigation();
    }
  }
}

function wreckSpot(sim, w, x, z) {
  const hit = (q, px, pz) => Math.abs(q.x - px) < (q.w + w.w) / 2 - 0.05 && Math.abs(q.z - pz) < (q.d + w.d) / 2 - 0.05;
  // (A pile-up - wrecks already lying into each other - may be pulled
  // apart: one it already overlaps only blocks a move that goes deeper.)
  const overlaps = (q) => q !== w && q.solid !== false && hit(q, x, z) && !(hit(q, w.x, w.z) && Math.hypot(q.x - x, q.z - z) >= Math.hypot(q.x - w.x, q.z - w.z));
  if (w.level === 1) {
    const op = sim.overpasses?.[w.op];
    if (!op) return null;
    const at = surfaceOf(sim, { x, z, level: 1 });
    if (at.level !== 1 || at.op !== w.op) return null;
    if (Math.abs(overpassLocal(op, x, z).lat) > op.W / 2 - Math.max(w.w, w.d) / 2 - 0.2) return null;
    if (sim.wrecks.some((q) => q.solid && q.level === 1 && q.op === w.op && overlaps(q))) return null;
    return { x, z, y: at.y };
  }
  const bound = (sim.escape?.bound ?? 106) - 2;
  if (Math.max(Math.abs(x), Math.abs(z)) > bound) return null;
  if (sim.nearSolids(x, z, 6).some(overlaps)) return null;
  const g = (qx, qz) => groundHeight(sim.layout?.mounds || [], qx, qz);
  const y = g(x, z);
  if (Math.abs(y - (w.y ?? g(w.x, w.z))) > 0.5) return null;
  // (Not on top of a police car or the player.)
  if (Math.hypot(x - sim.player.x, z - sim.player.z) < sim.vehicle.stats.radius + Math.min(w.w, w.d) / 2 - 0.2) return null;
  return { x, z, y };
}

export const ABILITY_RADIUS = CONFIG.radius;
