// DESTROYER: a hostile ram truck (CITY CHAOS). Not a police car: it never
// arrests, blocks or joins a cordon; it hunts the player's car and tries to
// wreck it by ramming.
//
// Cycle
//   chase    drives at the player (straight when the way is clear, along
//            the road graph otherwise)
//   charge   within DESTROYER.range of the player, same level, nothing
//            solid in between: the gauge fills over chargeSeconds; out of
//            range (or the view blocked) it drops to zero at once
//   attack   full: a lunge at 150% acceleration toward where the player is
//            heading; only a real hit hurts (the player can still dodge)
//   recover  recoverSeconds slow and harmless, then chase again
//
// The player fights back with the car itself: a hit's force (speed toward
// the truck, the car's mass and impact, a side or rear hit counts more)
// takes its health; a hard enough hit breaks its charge. Blasts, police
// cars it smashes into, walls and a collapsing deck hurt it too. Wrecked:
// a big explosion, a wreck left in the street, a coin reward (once), and
// a new one later. At most one at a time. Every number is in DESTROYER.
import { CONFIG, clamp, angleDelta } from "./config.js";
import { hurt, pushHitFx } from "./durability.js";
import { addWreck, blastHeight } from "./wrecks.js";
import { spawnView, inspectSpawn } from "./spawning.js";
import { updateJump, clearAbove, TRUCK_ROOF } from "./jumps.js";
import { chaosReward } from "./chaos.js";
import { hitProps } from "./city.js";
import { spillCoins } from "./coins.js";
import { bossLure, frontalFactor } from "./abilities.js";
import { shoveStep } from "./clear.js";
import { avoidPoint, watchStuck, recovering, avoidSpot, recoveredNow, clearFor } from "./npcnav.js";

export const DESTROYER = Object.freeze({
  max: 1,
  firstAt: [30, 60], // s into the run
  respawn: [45, 60], // s after one is wrecked
  range: 11, // m: about 2.5 car lengths
  chargeSeconds: 2,
  recoverSeconds: 3,
  attackSeconds: 2.0, // the lunge gives up after this long
  attackAccel: 1.5, // x its normal acceleration
  attackDamage: 17, // HP for a 100 HP car, before the car's resistance
  attackCap: 20, // (the damage window lets this one hit through whole)
  touchDamage: 2.5, // ordinary contact (not a charged ram), at most once a second
  // Pursuit (as the police drive, sharper): faster than a patrol car (22,
  // 27.5 sprinting) but no catch-up boost; it wins by its route choice.
  accel: 15,
  topSpeed: 28,
  attackTop: 32,
  turnRate: 3.8, // rad/s (as the police)
  attackTurn: 0.85, // it can only correct a little once it lunges
  grip: 8, // how quickly its velocity follows its heading (police 7)
  radius: 1.45, // its collider: the police routes' clearance fits it
  lead: 1.3, // s: furthest it aims ahead of the player (intercept)
  replan: 0.4, // s between route plans
  mass: 2.6,
  // A boss: five police cars' worth, and armour that shrugs off most of
  // what is not a clean hit (see the ram and resist values below).
  health: 5 * CONFIG.policeHealth,
  // A player ram: ramBase x speed (full at ramFull m/s over the threshold)
  // x the car's punch (0.5 + 0.5 sqrt(mass x impact): a monster truck
  // about twice a mini, not four times) x the side it was hit on. About 9
  // clean hits with the strongest car, 18-20 with the lightest.
  ramBase: 25.5,
  ramMin: 5, // m/s into it: below this a touch, no damage
  ramFull: 16, // m/s over ramMin for the full blow
  hitGap: 0.6, // s between counted hits, and only on a fresh contact
  resist: Object.freeze({ wall: 0.5, police: 0.25, blast: 0.35 }),
  bossCoins: 12, // spilled on the street when it goes up (besides the reward)
  interruptHit: 14, // damage from one player hit that breaks the charge
  reward: { coins: 20, score: 2000, heat: 30 },
  spawnMin: 45,
  spawnMax: 90,
});

const rand = (sim, [a, b]) => a + (b - a) * sim.random();
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const p0 = (sim) => sim.player;
// What the DESTROYER drives through (smashing or shoving it): never a building.
const destroyerPasses = (q) => q.kind === "barricade" || q.kind === "wreck";

export function destroyerEnabled(sim) {
  if (sim.destroyerOption === false) return false;
  // (A mission's own pressure brings the boss in later: COIN RUSH.)
  if (sim.pressure && !sim.pressure.boss) return false;
  // (A mission can bring the boss too: rules.boss, the map missions.)
  return !!(sim.chaos || sim.destroyerOption || sim.mission?.definition?.rules?.boss) && sim.policeEnabled !== false;
}
export function resetDestroyer(sim) {
  sim.destroyer = null;
  sim.destroyerDueAt = null;
  sim.destroyerSerial = 0;
  sim.destroyerStats = { spawns: 0, charges: 0, resets: 0, attacks: 0, hits: 0, misses: 0, interrupts: 0, playerHits: 0, damageToPlayer: 0, damageTaken: 0, kills: 0, recalls: 0, recoveries: 0, recovered: 0, replans: 0 };
}

// A road node out of sight, DESTROYER.spawnMin-spawnMax m from the player,
// from which the player can be reached.
function spawnPoint(sim) {
  const nav = sim.navigation, p = sim.player;
  const view = spawnView(sim.cameraRig?.camera);
  const cands = nav.nodes.filter((n) => {
    const d = dist(n, p);
    return !n.dead && !n.level && !n.foot && (nav.baseNodeCount === undefined || n.id < nav.baseNodeCount) && d >= DESTROYER.spawnMin && d <= DESTROYER.spawnMax && nav.clear(n, n, DESTROYER.radius) && (!view || inspectSpawn(view, n, 0, 10).outside);
  });
  // Nearest first (it should arrive, not wander), a few route checks.
  cands.sort((a, b) => dist(a, p) - dist(b, p));
  for (const n of cands.slice(0, 6)) {
    const route = nav.findPath(n, p, CONFIG.policeRadius);
    if (route.length >= 2) return { n, route };
  }
  // (No route found from any of them right now: the nearest clear one
  // anyway; it routes again as it drives.)
  return cands.length ? { n: cands[0], route: [] } : null;
}
function spawn(sim) {
  const s = spawnPoint(sim);
  if (!s) return null;
  const { n, route } = s;
  const next = route[1] || p0(sim);
  const angle = Math.atan2(-(next.x - n.x), -(next.z - n.z));
  sim.destroyerStats.spawns++;
  // (CHAOS MODE: a share of its durability for a 90 s run's fight.)
  const health = DESTROYER.health * (sim.chaosRun?.bossHealth ?? 1);
  const d = {
    id: ++sim.destroyerSerial,
    x: n.x, z: n.z, y: 0, angle, vx: 0, vz: 0, speed: 0, level: 0,
    health, maxHealth: health,
    state: "chase", stateAt: sim.elapsed, charge: 0, route, routeAt: sim.elapsed,
    hitThisAttack: false, spawnedAt: sim.elapsed, isDestroyer: true, passes: destroyerPasses,
  };
  sim.destroyer = d;
  chaosReward(sim, { text: "DESTROYER 출현!", kind: "destroyer" });
  return d;
}

// Within range, on the same level, nothing solid in between.
export function inStrikeRange(sim, d) {
  const p = sim.player;
  if ((d.level || 0) !== (p.level || 0) || d.falling || p.falling) return false;
  if (dist(d, p) > DESTROYER.range) return false;
  return sim.navigation.clear(d, p, 0.3);
}

function setState(sim, d, state) {
  d.state = state;
  d.stateAt = sim.elapsed;
}

// Driving toward a point: heading turns at `turn` rad/s, braking for a
// sharp turn; speed eases to `want` (negative: reversing); the velocity
// follows the heading with grip (a shove or knock-back carries it a moment).
function drive(d, tx, tz, want, accel, turn, dt, reverse = false) {
  const head = Math.atan2(-(tx - d.x), -(tz - d.z));
  // (Reversing: the tail swings toward the point, the nose away.)
  const err = angleDelta(reverse ? head + Math.PI : head, d.angle);
  d.angle += clamp(err, -turn * dt, turn * dt);
  if (!reverse) want *= clamp(1 - Math.abs(err) * 0.55, 0.3, 1);
  d.speed += clamp(want - d.speed, -accel * 1.8 * dt, accel * dt);
  const fx = -Math.sin(d.angle), fz = -Math.cos(d.angle), k = Math.min(1, DESTROYER.grip * dt);
  d.vx += (fx * d.speed - d.vx) * k;
  d.vz += (fz * d.speed - d.vz) * k;
}

// Where to head for: the point the player will be at by the time it gets
// there (up to `lead` s ahead, walked back until it is on a road), on the
// player's level.
function interceptPoint(sim, d, maxLead) {
  const p = sim.player, nav = sim.navigation;
  const close = dist(d, p), pv = Math.hypot(p.vx || 0, p.vz || 0);
  const lead = clamp(close / Math.max(10, DESTROYER.topSpeed - pv * 0.4), 0, maxLead);
  let q = null;
  for (let t = lead; t > 0.05 && !q; t -= 0.2) {
    const a = { x: p.x + (p.vx || 0) * t, z: p.z + (p.vz || 0) * t };
    if (nav.allowed(a) && (p.level || 0) === 0) q = a;
  }
  q ??= { x: p.x, z: p.z };
  if (p.level) Object.assign(q, { level: p.level, op: p.op });
  return q;
}

// Next point to steer at: straight when the swept corridor to the target
// is clear for its whole width; otherwise the road route (re-planned
// often, at once when the map or the goal changes, round a spot where it
// got stuck), skipping a waypoint only through a clear corridor.
function steerPoint(sim, d, goal) {
  const nav = sim.navigation, now = sim.elapsed, R = DESTROYER.radius;
  const sameLevel = (d.level || 0) === (goal.level || 0);
  if (sameLevel && dist(d, goal) < 30 && clearFor(sim, d, d, goal, R)) {
    d.route = [];
    d.direct = true;
    return goal;
  }
  d.direct = false;
  const node = nav.nearest(goal);
  if (!d.route?.length || now - d.routeAt > DESTROYER.replan || d.goalId !== node?.id || d.navRev !== nav.revision) {
    const avoid = avoidSpot(sim, d);
    d.route = nav.findPath(d, goal, undefined, avoid);
    d.routeAt = now;
    d.goalId = node?.id;
    d.navRev = nav.revision;
    sim.destroyerStats.replans++;
  }
  while (d.route.length > 1 && dist(d, d.route[0]) < 2.5) d.route.shift();
  while (d.route.length > 1 && clearFor(sim, d, d, d.route[1], R)) d.route.shift();
  if (d.route[0]) return d.route[0];
  // No route from here (pushed off the road, boxed in by a wreck pile):
  // back to the nearest road point it can see, never through a building.
  const back = nav.nearest(d, d, R);
  return back && dist(back, d) > 1 ? back : goal;
}
export function updateDestroyer(sim, dt) {
  if (!sim.destroyerStats) resetDestroyer(sim);
  if (!destroyerEnabled(sim) || sim.result) return;
  const now = sim.elapsed;
  // (CHAOS MODE: soon after its stage opens, chaos-run.js CHAOS_RUN.boss.)
  if (sim.destroyerDueAt == null && !sim.destroyer) sim.destroyerDueAt = now + (sim.destroyerFirstAt ?? sim.chaosRun?.bossDelay ?? rand(sim, DESTROYER.firstAt));
  let d = sim.destroyer;
  if ((!d || d.state === "wrecked") && sim.destroyerDueAt != null && now >= sim.destroyerDueAt) {
    if (spawn(sim)) sim.destroyerDueAt = null;
    else sim.destroyerDueAt = now + 1; // no hidden spot yet: try again
    d = sim.destroyer;
  }
  if (!d || d.state === "wrecked") return;
  const p = sim.player, S = sim.destroyerStats;
  const D = DESTROYER;
  // The police are closing in for an arrest: it holds off (no charging),
  // so a cordon and a ram never land together.
  const arresting = sim.arrest > 0 || p.contained || sim.pin?.trapped;
  // (Lured by a DECOY for a moment: it goes for the decoy, no charging.)
  const lure = bossLure(sim, d);
  const strike = !arresting && !lure && inStrikeRange(sim, d);
  if (d.state === "chase" || d.state === "charge") {
    if (strike) {
      if (d.state === "chase") {
        setState(sim, d, "charge");
        S.charges++;
      }
      // (CHAOS MODE: its own, shorter charge - chaos-run.js CHAOS_RUN.boss.)
      d.charge = Math.min(1, d.charge + dt / (sim.chaosRun?.bossCharge ?? D.chargeSeconds));
      if (d.charge >= 1) {
        // Full: lunge at where the player is heading.
        setState(sim, d, "attack");
        d.charge = 0;
        d.flashAt = now;
        d.hitThisAttack = false;
        d.aim = { x: p.x + (p.vx || 0) * 0.35, z: p.z + (p.vz || 0) * 0.35 };
        // (It jumps forward: at least the player's pace plus a kick.)
        d.speed = Math.max(d.speed, Math.hypot(p.vx || 0, p.vz || 0)) + 4;
        S.attacks++;
      }
    } else if (d.state === "charge") {
      // Escaped: the gauge is gone at once.
      d.charge = 0;
      setState(sim, d, "chase");
      S.resets++;
    }
  }
  // Driving. (Shoved by CLEAR: it slides back a little and stops a moment.)
  const shoved = shoveStep(sim, d, dt);
  d.noRamp = !(p.level === 1 || d.route?.some((q) => q.level === 1));
  const pv = Math.hypot(p.vx || 0, p.vz || 0);
  if (shoved) {
    // (no steering this step)
  } else if (recovering(sim, d)) {
    // Stuck recovery: back off, the tail swinging toward the way round,
    // then plan again (round this spot).
    drive(d, d.recovery.tx, d.recovery.tz, -7, D.accel, D.turnRate * 0.8, dt, true);
  } else if (d.state === "chase" || d.state === "charge") {
    const close = dist(d, p);
    // Charging: it holds close (a little ahead of where the player goes),
    // matching its pace; chasing: full speed toward the intercept point.
    const goal = lure ? { x: lure.x, z: lure.z, level: lure.level || 0, op: lure.op } : interceptPoint(sim, d, d.state === "charge" ? 0.45 : D.lead);
    let t = steerPoint(sim, d, goal);
    let want = d.state === "charge" ? clamp(pv + (close - 4.5) * 1.6, 0, D.topSpeed) : D.topSpeed;
    // Look ahead: something solid right in front (a corner it is cutting,
    // a crane foot, a wreck pile): ease off, steer for the nearest clear
    // heading toward its target, and plan again, rather than hit it.
    const av = avoidPoint(sim, d, t, D.radius, Math.hypot(d.vx, d.vz));
    if (av) {
      want = Math.min(want, 7);
      d.routeAt = -9;
      t = av;
    }
    drive(d, t.x, t.z, want, D.accel, D.turnRate, dt);
  } else if (d.state === "attack") {
    // Locked on its aim, a little correction toward the player.
    d.aim.x += (p.x - d.aim.x) * Math.min(1, dt * 0.6);
    d.aim.z += (p.z - d.aim.z) * Math.min(1, dt * 0.6);
    drive(d, d.aim.x, d.aim.z, D.attackTop, D.accel * D.attackAccel, D.attackTurn, dt);
    const fx = -Math.sin(d.angle), fz = -Math.cos(d.angle);
    const past = (p.x - d.x) * fx + (p.z - d.z) * fz < -3;
    if (d.hitThisAttack || past || now - d.stateAt > D.attackSeconds) {
      if (!d.hitThisAttack) S.misses++;
      setState(sim, d, "recover");
    }
  } else if (d.state === "recover" || d.state === "stagger") {
    // Harmless for a moment: it slows and turns back along the road toward
    // the player (no charging), so the next round comes soon.
    let t = steerPoint(sim, d, interceptPoint(sim, d, 0.3));
    t = avoidPoint(sim, d, t, D.radius, Math.hypot(d.vx, d.vz)) || t;
    drive(d, t.x, t.z, d.state === "stagger" ? 3 : 9, D.accel, D.turnRate * 0.8, dt);
    if (now - d.stateAt > (d.state === "stagger" ? 1 : D.recoverSeconds)) setState(sim, d, "chase");
  }
  // Move (walls, levels, ramps, jumps, a broken deck: as every car).
  const before = { x: d.x, z: d.z };
  const wall = sim.move(d, dt, D.radius);
  updateJump(sim, d, dt, D.mass);
  // (Its own scrapes along walls barely dent it; a real smash does.)
  if (wall && (d.lastImpact || 0) > 16) {
    d.health -= (d.lastImpact - 16) * 0.8 * DESTROYER.resist.wall;
    d.lastCause = "wall";
  }
  if (wall) d.speed *= 0.7;
  // Stuck: hardly moving although it wants to (or hitting walls over and
  // over): reverse a moment, the tail toward the open side, then plan a
  // route round the spot. Only after several failed tries, and only out of
  // sight, is it brought back in on a fresh road (never on screen).
  const pushing = (d.state === "chase" || d.state === "charge") && dist(d, p) > 6;
  if (watchStuck(sim, d, { pushing, wall, radius: D.radius, dt })) {
    S.recoveries++;
    d.speed = Math.min(d.speed, 0);
    d.routeAt = -9;
    const view = spawnView(sim.cameraRig?.camera);
    if (d.recoveryTries.length >= 4 && (!view || dist(d, p) > 60 || inspectSpawn(view, d, 0, 6).outside)) {
      const s2 = spawnPoint(sim);
      if (s2) {
        Object.assign(d, { x: s2.n.x, z: s2.n.z, vx: 0, vz: 0, speed: 0, route: s2.route, routeAt: now, state: "chase", charge: 0, recovery: null, recoveryTries: [] });
        S.recalls++;
      }
    }
  }
  if (recoveredNow(sim, d)) S.recovered++;
  void before;
  contactPlayer(sim, d);
  contactOthers(sim, d, dt);
  if (d.health <= 0) wreckDestroyer(sim, d);
}

// The truck and the player's car touching: they push apart (by weight);
// a charged lunge hurts (once), ordinary contact a little; the player's own
// hit hurts the truck.
function contactPlayer(sim, d) {
  const p = sim.player;
  if ((d.level || 0) !== (p.level || 0) || p.falling || d.falling) return;
  // (Flying clear over the truck off a hill crest: no contact; jumps.js.)
  if ((p.air || d.air) && clearAbove(sim, p, d, TRUCK_ROOF)) return;
  const pr = sim.vehicle?.stats.radius || CONFIG.radius;
  const dx = p.x - d.x, dz = p.z - d.z, dd = Math.hypot(dx, dz), reach = pr + DESTROYER.radius;
  if (dd >= reach + 0.25) d.touching = false; // (apart again: the next contact is a fresh hit)
  if (dd >= reach || dd < 1e-6) return;
  const fresh = !d.touching;
  d.touching = true;
  const nx = dx / dd, nz = dz / dd;
  const st = sim.vehicle?.stats || {};
  const pm = st.mass || 1, dm = DESTROYER.mass;
  // Separate by weight.
  const over = reach - dd, share = dm / (pm + dm);
  p.x += nx * over * share;
  p.z += nz * over * share;
  d.x -= nx * over * (1 - share);
  d.z -= nz * over * (1 - share);
  // Speeds along the line between them.
  const pv = (p.vx || 0) * nx + (p.vz || 0) * nz, dv = d.vx * nx + d.vz * nz;
  const closing = dv - pv;
  if (closing <= 0) {
    if (fresh) d.touching = false; // (a graze it drove away from)
    return;
  }
  // Momentum exchange (a little bounce).
  const j = (1.25 * closing) / (1 / pm + 1 / dm);
  p.vx += (nx * j) / pm;
  p.vz += (nz * j) / pm;
  d.vx -= (nx * j) / dm;
  d.vz -= (nz * j) / dm;
  d.speed *= 0.4;
  const S = sim.destroyerStats, now = sim.elapsed;
  // Who drove into whom: the truck's speed toward the car, the car's toward
  // the truck.
  const truckHit = Math.max(0, dv), carHit = Math.max(0, -pv);
  if (d.state === "attack" && !d.hitThisAttack && truckHit > 6) {
    d.hitThisAttack = true;
    const hp = hurt(sim, "destroyer", DESTROYER.attackDamage, `destroyer:${d.id}:atk:${S.attacks}`, DESTROYER.attackCap);
    S.hits++;
    S.damageToPlayer += hp;
    d.lastRamHp = hp;
    if (hp > 0) {
      // A heavy blow: thrown along the hit, a big crunch.
      p.vx += nx * 7 / Math.max(0.8, pm);
      p.vz += nz * 7 / Math.max(0.8, pm);
      sim.city?.events.push({ id: ++sim.city.eventId, type: "jump", action: "land", x: p.x, z: p.z, strength: 15, sound: "thud" });
      sim.city?.events.push({ id: ++sim.city.eventId, type: "impact", x: p.x, z: p.z, strength: 15, sound: "collision" });
    }
  } else if (truckHit > 6 && d.state !== "recover") {
    const hp = hurt(sim, "destroyer", DESTROYER.touchDamage, `destroyer:${d.id}:touch`);
    S.damageToPlayer += hp;
  }
  // The player's hit: speed into the truck, the car's mass and punch, more
  // from the side or the back than head-on into the ram.
  // (One hit per contact, and only a fresh one: pushing against it, or
  // grinding along it, counts once; at most every hitGap s.)
  const D = DESTROYER;
  if (fresh && carHit > D.ramMin && !(now - (d.lastHitAt ?? -9) < D.hitGap)) {
    const fx = -Math.sin(d.angle), fz = -Math.cos(d.angle);
    const front = -(nx * fx + nz * fz); // 1: the car hit its nose
    const dir = front > 0.6 ? 0.6 : front < -0.4 ? 1.3 : 1.1;
    // (Weight and punch count, compressed: the heaviest cars hit about
    // twice as hard as the lightest.)
    // (ARMORED head-on: its armoured nose counts frontal x - frontalFactor.)
    const punch = (0.5 + 0.5 * Math.sqrt(pm * (st.impact || 1))) * frontalFactor(sim, d.x - p.x, d.z - p.z);
    const dmg = D.ramBase * Math.min(1, (carHit - D.ramMin) / D.ramFull) * punch * dir;
    d.health -= dmg;
    d.lastCause = "rammed";
    S.playerHits++;
    S.damageTaken += dmg;
    d.lastHitAt = now;
    d.lastHitDamage = dmg;
    pushHitFx(sim, { kind: "destroyer", hp: dmg, x: (p.x + d.x) / 2, z: (p.z + d.z) / 2 });
    if (dmg >= DESTROYER.interruptHit && (d.state === "charge" || d.state === "attack")) {
      d.charge = 0;
      S.interrupts++;
      setState(sim, d, "stagger");
    }
  }
}

// Police cars and traffic in its way: shoved; police cars smashed (it does
// not tell them apart from obstacles), the truck a little dented; street
// props flattened.
function contactOthers(sim, d, dt) {
  for (const c of sim.police) {
    if (c.state !== "active" || (c.level || 0) !== (d.level || 0)) continue;
    const dx = c.x - d.x, dz = c.z - d.z, dd = Math.hypot(dx, dz), reach = CONFIG.policeRadius + DESTROYER.radius;
    if (dd >= reach || dd < 1e-6) continue;
    const nx = dx / dd, nz = dz / dd, over = reach - dd;
    c.x += nx * over * 0.7;
    c.z += nz * over * 0.7;
    d.x -= nx * over * 0.3;
    d.z -= nz * over * 0.3;
    const closing = (d.vx - c.vx) * nx + (d.vz - c.vz) * nz;
    // (Either shoved by CLEAR: they bump, no damage; clear.js.)
    if (closing > 5 && !(c.destroyerHitAt > sim.elapsed - 0.6) && !c.shove && !d.shove) {
      c.destroyerHitAt = sim.elapsed;
      c.health -= closing * 3.2;
      c.lastDamageCause = "destroyer";
      d.health -= closing * 0.4 * DESTROYER.resist.police;
      d.lastCause = "police";
      c.vx += nx * closing * 0.8;
      c.vz += nz * closing * 0.8;
    }
  }
  for (const t of sim.city?.traffic || []) {
    if (t.parked && t.state === "wreck") continue;
    const dx = t.x - d.x, dz = t.z - d.z, dd = Math.hypot(dx, dz), reach = 1.3 + DESTROYER.radius;
    if (dd >= reach || dd < 1e-6 || (t.level || 0) !== (d.level || 0)) continue;
    const nx = dx / dd, nz = dz / dd, over = reach - dd;
    t.x += nx * over;
    t.z += nz * over;
  }
  // Wrecks in its way: shoved aside along its push (never into anything
  // solid).
  let shoved = false;
  for (const w of sim.wrecks) {
    if (!w.solid || (d.level || 0) !== 0 || w.level === 1) continue;
    const ox = Math.abs(w.x - d.x) - (w.w / 2 + DESTROYER.radius), oz = Math.abs(w.z - d.z) - (w.d / 2 + DESTROYER.radius);
    if (ox >= 0 || oz >= 0) continue;
    const dx = w.x - d.x, dz = w.z - d.z, dd = Math.hypot(dx, dz) || 1;
    const step = Math.min(0.5, Math.max(0.1, Math.hypot(d.vx, d.vz) * dt * 0.6));
    const nx = w.x + (dx / dd) * step, nz = w.z + (dz / dd) * step;
    if (sim.nearSolids(nx, nz, 5).some((q) => q !== w && q.kind !== "barricade" && Math.abs(q.x - nx) < (q.w + w.w) / 2 - 0.05 && Math.abs(q.z - nz) < (q.d + w.d) / 2 - 0.05)) continue;
    w.x = nx;
    w.z = nz;
    shoved = true;
  }
  if (shoved) (sim.solidGridFor = null), sim.navigation?.solidsMoved?.();
  // A police barricade in its way: smashed aside (it is gone, in a burst
  // of dust and a crunch), the truck losing speed to it. Buildings stop it
  // as they stop every car.
  for (const b of [...(sim.barricades || [])]) {
    if ((d.level || 0) !== 0) break;
    if (Math.abs(b.x - d.x) >= b.w / 2 + DESTROYER.radius || Math.abs(b.z - d.z) >= b.d / 2 + DESTROYER.radius) continue;
    sim.barricades.splice(sim.barricades.indexOf(b), 1);
    sim.destroyerStats.barricadesSmashed = (sim.destroyerStats.barricadesSmashed || 0) + 1;
    d.speed *= 0.55;
    d.vx *= 0.6;
    d.vz *= 0.6;
    sim.events.push({ id: ++sim.eventId, type: "explosion", dust: true, strength: 0.9, x: d.x - Math.sin(d.angle) * 2, z: d.z - Math.cos(d.angle) * 2, angle: d.angle, time: sim.elapsed, delay: 0, chainDepth: 0, playerX: sim.player.x, playerZ: sim.player.z });
    if (sim.events.length > 64) sim.events.shift();
    sim.city?.events.push({ id: ++sim.city.eventId, type: "impact", x: d.x, z: d.z, strength: 13, sound: "collision" });
    sim.refreshNavigation?.();
  }
  if (sim.city && !d.level) hitProps(sim, sim.city, d, DESTROYER.radius, false, 1.4);
  void dt;
}

// Blasts (blast.js): health by distance and strength, a shove.
export function blastDestroyer(sim, e, R, s, policeDamage) {
  const d = sim.destroyer;
  if (!d || d.state === "wrecked") return;
  const dd = Math.hypot(d.x - e.x, d.z - e.z);
  if (dd >= R || e.cause === "destroyer") return;
  // (Each blast once, however many times it is reported.)
  d.blasts ??= new WeakSet();
  if (d.blasts.has(e)) return;
  d.blasts.add(e);
  const k = 1 - dd / R;
  // (The SPEED car's BOMB: a set share of its full durability.)
  const dmg = e.bossShare ? (d.maxHealth || DESTROYER.health) * e.bossShare : policeDamage * k * s * DESTROYER.resist.blast;
  d.health -= dmg;
  if (dmg >= 4) pushHitFx(sim, { kind: "destroyer", hp: dmg, env: true, x: d.x, z: d.z });
  d.lastCause = e.bomb ? "bomb" : "blast";
  const push = (9 * k * Math.sqrt(s)) / DESTROYER.mass;
  d.vx += ((d.x - e.x) / (dd || 1)) * push;
  d.vz += ((d.z - e.z) / (dd || 1)) * push;
  if (d.health <= 0) wreckDestroyer(sim, d);
}

// A building landing on it, a deck span crushing it: heavy, once per source.
export function hurtDestroyerEnv(sim, dmg, key, cause = "collapse") {
  const d = sim.destroyer;
  if (!d || d.state === "wrecked") return 0;
  d.envKeys ??= new Set();
  if (d.envKeys.has(key)) return 0;
  d.envKeys.add(key);
  d.health -= dmg;
  d.lastCause = cause;
  d.lastHitAt = sim.elapsed;
  pushHitFx(sim, { kind: "destroyer", hp: dmg, env: true, x: d.x, z: d.z });
  if (d.health <= 0) wreckDestroyer(sim, d);
  return dmg;
}

export function wreckDestroyer(sim, d) {
  if (d.state === "wrecked") return;
  d.state = "wrecked";
  d.health = 0;
  d.charge = 0;
  d.wreckedAt = sim.elapsed;
  d.vx = d.vz = d.speed = 0;
  const S = sim.destroyerStats;
  S.kills++;
  const p = sim.player;
  const byPlayer = d.lastCause === "rammed" || d.lastCause === "bomb" || Math.hypot(p.x - d.x, p.z - d.z) < 45;
  // (Its burnt-out shell lies where it went up: deck, slope or street.)
  d.wreckY = addWreck(sim, d, 0).y;
  sim.events.push({ id: ++sim.eventId, type: "explosion", cause: "destroyer", boss: true, strength: 2.6, byPlayerCar: d.lastCause === "rammed", x: d.x, z: d.z, ...blastHeight(sim, d), angle: d.angle, time: sim.elapsed, delay: 0, chainDepth: 1, playerX: p.x, playerZ: p.z });
  if (sim.events.length > 64) sim.events.shift();
  sim.stats.explosions = (sim.stats.explosions || 0) + 1;
  // The reward, once.
  if (!d.rewarded && byPlayer) {
    d.rewarded = true;
    const R = DESTROYER.reward;
    chaosReward(sim, { text: `DESTROYER DOWN! +${R.coins}`, kind: "destroyer", coins: R.coins, score: R.score, heat: R.heat, x: d.x, z: d.z, y: (d.y || 0) + 4.2 });
    // And a shower of coins on the street to drive through.
    spillCoins(sim, d.x, d.z, DESTROYER.bossCoins);
  }
  sim.destroyerDueAt = sim.elapsed + rand(sim, DESTROYER.respawn);
  sim.refreshNavigation?.();
}

// Tests and the dev preview: one put down at a given spot (no spawn rules).
export function placeDestroyer(sim, x, z, angle = 0) {
  if (!sim.destroyerStats) resetDestroyer(sim);
  sim.destroyerStats.spawns++;
  sim.destroyer = {
    id: ++sim.destroyerSerial, x, z, y: 0, angle, vx: 0, vz: 0, speed: 0, level: 0,
    health: DESTROYER.health, maxHealth: DESTROYER.health, state: "chase", stateAt: sim.elapsed, charge: 0,
    route: null, routeAt: -9, hitThisAttack: false, spawnedAt: sim.elapsed, isDestroyer: true, passes: destroyerPasses,
  };
  sim.destroyerDueAt = null;
  return sim.destroyer;
}

// Future missions (planning hook, not used yet): a mission could send the
// DESTROYER in as a penalty, e.g. when its deadline passes with deliveries
// still to make. The mission stays active; the truck simply joins the
// city (outside CITY CHAOS too) and beating it stays optional:
//   summonDestroyer(sim, { reason: "timeout", in: 3 })
// brings one in `in` s (out of sight, by the usual spawn rules), unless one
// is already about. Nothing here changes any mission's own timeout rules.
export function summonDestroyer(sim, { reason = "mission", in: delay = 0 } = {}) {
  if (!sim.destroyerStats) resetDestroyer(sim);
  sim.destroyerOption = true;
  sim.destroyerReason = reason;
  const d = sim.destroyer;
  if (d && d.state !== "wrecked") return d;
  sim.destroyerDueAt = sim.elapsed + delay;
  return null;
}
