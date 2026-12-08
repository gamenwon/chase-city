// V2.0 pin arrest: police cars have the player's car physically stuck.
//
// The cordon rule (cordon.js) arrests when parked cordon cars close every gap
// a car-width circle could pass. That test is generous on purpose (a car can
// pivot and thread a crooked gap), but it also sees "gaps" the real car body
// (2.1 x 3.6 m box) cannot get through, so a player boxed in by police could
// sit there for many seconds, never arrested, while the speedometer still
// showed the throttle speed (velocity, not movement).
//
// The pin rule works from what really happens instead:
//   1. the car has not actually moved (position change, not speedometer)
//      for STILL_SECONDS, although the throttle is always on;
//   2. police cars are what holds it: two or more right next to it (live
//      police cars, or the wrecks of police cars against its body; at least
//      one live), one touching it or close to its body, and on a copy of the
//      world without the police and their wrecks the car does get out (a car
//      stuck on an ordinary obstacle, a tree or a wall alone is never
//      arrested; police are not required to be the only thing in the way);
//   3. it has no way out: the real driving physics is run on a copy (the
//      player against the walls, the posts it cannot knock over and the
//      police where they stand) for every simple escape steering; if any
//      gets clear, there is no arrest.
// Then the normal 3 s arrest countdown runs. It is cancelled as soon as the
// player really gets away (moves ESCAPE_DISTANCE from where it was pinned)
// or the probe finds a way out. A police car crashing or exploding next to
// the player does not reset it by itself: only an actual way out does.
import { wreckOnLevel } from "./wrecks.js";
import { CONFIG } from "./config.js";
import { bump, PROPS, playerBreakAt } from "./city.js";

export const PIN = Object.freeze({
  STILL_SECONDS: 2, // no real movement for this long...
  STILL_DISTANCE: 1, // ...means moving less than this (m)
  CONFIRM_SECONDS: 0.3, // pinned this long before the probe confirms it
  NEAR: 5, // police car centres within this distance hold the car
  // Police cars needed round the car: live ones, plus the wrecks of police
  // cars against its body (at least one live). A tree or a wall may block
  // the rest, as long as the car would get out without the police and
  // their wrecks (probe, no-police phase).
  MIN_NEAR: 2,
  TOUCH_SECONDS: 1, // touched a police car this recently...
  HOLD_GAP: 2, // ...or one stands this close to the car body (m)
  WRECK_GAP: 1, // a police wreck this close to the body helps hold it (m)
  LONE_SECONDS: 3.5, // a single police car holding needs this long a stop
  WRECK_SCENE: 14, // boxed in by wrecks: live police within this range hold it
  ESCAPE_DISTANCE: 2.5, // moved this far from the pin point = got away
  PROBE_EVERY: 0.5, // at most one probe started per this many seconds
  RECHECK_EVERY: 2, // a countdown re-checks at least this often
  RECONFIRM_EVERY: 1.5, // after a "way out" answer, ask again no sooner
  STALE_AFTER: 3, // ...and ask again after this long even if nothing seems changed
  PROBE_SECONDS: 4,
  // Standoff: the car has not really moved for this long (the throttle is
  // always on: it is stuck or held) with a live police car this close:
  // the arrest countdown starts (a player who just waits, nose against a
  // barricade with the police queued behind, is caught). Moving away
  // (ESCAPE_DISTANCE) cancels it as usual.
  STANDOFF_SECONDS: 5,
  STANDOFF_RANGE: 10,
  BARRICADE_GAP: 1.2, // a police barricade this close to the body holds it like a wreck
  PROBE_CLEAR: 10, // a probe that gets this far away found a way out (a car
  // that knocks a lamp over and is stuck again a few metres on has not)
});

// Simple forward-driving escapes (as in scripts/audit-arrests.js).
const POLICIES = [
  () => ({}),
  () => ({ left: true }),
  () => ({ right: true }),
  ...[0.3, 0.6, 1.0].flatMap((t) => [
    (e) => ({ left: e < t }),
    (e) => ({ right: e < t }),
  ]),
  (e) => (e < 0.6 ? { left: true } : e < 1.4 ? { right: true } : {}),
  (e) => (e < 0.6 ? { right: true } : e < 1.4 ? { left: true } : {}),
  (e) => ({ left: Math.floor(e * 3) % 2 === 0 }),
];

// Cost counters (diagnostics; cheap). steps = physics steps run on copies.
export const PIN_STATS = { probes: 0, policies: 0, steps: 0, worlds: 0 };

export function createPin() {
  return {
    samples: [],
    candidateFor: 0,
    trapped: false,
    anchor: null,
    probeAt: -Infinity,
    probe: null,
    probeKey: "",
    settledKey: "",
    lastProbe: null,
    reason: "free",
    events: [],
  };
}

// The world the escape probe drives in: the game's walls/buildings/wrecks/
// fallen trees, plus the street furniture a slow car cannot knock over
// (lamps, trees, park trees; trash cans and signs give way and are left
// out). Posts are circles of the prop's real radius and break at the
// prop's real break speed, as in the game (city.js hitProps): a lamp hit
// nudged falls (city.js playerBreakAt), a park tree only to a hard hit.
// `noWrecks`: the police wrecks are left out too (the "without the police"
// question). Built once per probe phase.
const POST_KINDS = new Set(["lamp", "tree", "bigTree"]);
function probeWorld(sim, { noWrecks = false } = {}) {
  PIN_STATS.worlds++;
  const w = Object.create(sim);
  const p = sim.player;
  w.probePosts = (sim.city?.props || [])
    .filter(
      (q) =>
        POST_KINDS.has(q.kind) &&
        q.state === "stand" &&
        Math.abs(q.x - p.x) < 16 &&
        Math.abs(q.z - p.z) < 16,
    )
    .map((q) => ({ x: q.x, z: q.z, r: PROPS[q.kind].r, breakAt: playerBreakAt(q, sim.vehicle?.stats.env), loss: PROPS[q.kind].loss ?? 0.25 }));
  // (Without the police: their wrecks and their barricades go too.)
  w.solids = noWrecks ? sim.solids.filter((b) => b.kind !== "wreck" && b.kind !== "barricade") : sim.solids;
  // Civilian cars near the player (parked, stopped, wrecked): the car can
  // shove them, as in the game (same push and masses as city.js).
  w.probeTraffic = (sim.city?.traffic || []).filter(
    (c) => Math.abs(c.x - p.x) < 12 && Math.abs(c.z - p.z) < 12,
  );
  w.nearSolids(p.x, p.z, 1); // build its collision grid once
  return w;
}
// A standing post stops the car like city.js does: pushed out of the
// circle, the speed into it taken away; hit hard enough, it falls (and is
// gone for the rest of that run) and the car loses part of the speed into it.
function hitPosts(t, posts) {
  const p = t.player;
  for (const q of posts) {
    if (q.down) continue;
    const dx = q.x - p.x,
      dz = q.z - p.z,
      d = Math.hypot(dx, dz);
    if (d >= CONFIG.radius + q.r || d < 1e-6) continue;
    const nx = dx / d,
      nz = dz / d,
      impact = Math.max(0, p.vx * nx + p.vz * nz),
      push = CONFIG.radius + q.r - d + 0.001;
    if (impact >= q.breakAt) {
      q.down = true;
      const cut = impact * (q.loss ?? 0.25);
      p.vx -= nx * cut;
      p.vz -= nz * cut;
      p.speed = Math.max(0, (p.speed ?? 0) - cut);
      continue;
    }
    p.x -= nx * push;
    p.z -= nz * push;
    p.vx -= nx * impact * 1.3;
    p.vz -= nz * impact * 1.3;
    p.speed = Math.max(0, (p.speed ?? 0) - impact * 0.6);
  }
}

// Run the real player physics on a copy for one escape steering (police
// frozen where they are, or left out). A run can be advanced a few steps at
// a time; `best` is how far the car got.
function newRun(world, sim, steer, withPolice) {
  PIN_STATS.policies++;
  const t = Object.create(world);
  const start = { x: sim.player.x, z: sim.player.z };
  t.player = { ...sim.player };
  t.previousPlayer = { ...start };
  t.police = withPolice
    ? sim.police.map((c) => ({ ...c, vx: 0, vz: 0 }))
    : [];
  t.impacts = [];
  t.events = [];
  t.contactEvents = [];
  t.stats = { ...sim.stats };
  t.hitCooldown = Infinity; // no damage on the copy
  t.collisions = 0;
  return {
    t,
    steer,
    start,
    f: 0,
    best: 0,
    traffic: world.probeTraffic.map((c) => ({ ...c, vx: 0, vz: 0 })),
    posts: world.probePosts.map((q) => ({ ...q })),
  };
}
// Advance a run by up to `budget` steps. Returns true when it is finished
// (got clear, or used up its time).
function advance(run, budget, seconds = PIN.PROBE_SECONDS, clear = PIN.PROBE_CLEAR) {
  const t = run.t,
    steps = Math.round(seconds * 60);
  for (let n = 0; n < budget && run.f < steps; n++, run.f++) {
    PIN_STATS.steps++;
    const back = { x: t.player.x, z: t.player.z };
    t.drivePlayer(1 / 60, run.steer(run.f / 60));
    t.resolvePlayerPolice();
    // A police car the player shoves keeps sliding a little, as in the game
    // (its push velocity, dying away), and stops at walls.
    for (const c of t.police) {
      if (!c.vx && !c.vz) continue;
      const was = { x: c.x, z: c.z };
      c.x += c.vx / 60;
      c.z += c.vz / 60;
      c.vx *= 0.92;
      c.vz *= 0.92;
      if (Math.abs(c.vx) + Math.abs(c.vz) < 0.05) c.vx = c.vz = 0;
      t.constrain(c, CONFIG.policeRadius, was);
    }
    t.constrain(t.player, CONFIG.radius, back);
    hitPosts(t, run.posts);
    t.wedgePlayer(back);
    for (const c of run.traffic) {
      const m = c.parked || c.state === "wreck" ? 1.6 : 1;
      const closing = bump(t.player, CONFIG.radius, 1.3, c, 1.1, m);
      if (closing > 0) t.player.speed = Math.max(0, t.player.speed - closing * 0.4);
    }
    const d = Math.hypot(t.player.x - run.start.x, t.player.z - run.start.z);
    if (d > run.best) run.best = d;
    if (run.best >= clear) return true;
  }
  return run.f >= steps;
}

// The parked-cordon arrest (simulation.js, inspectEnclosure) judges the
// gaps between police cars geometrically. Before it can arrest, the same
// escape probe as above (real player physics on a copy, police frozen)
// must agree: "escape" when a steering gets the car PROBE_CLEAR away,
// "sealed" when none does, null while it is still being worked out (spread
// over frames like the pin probe). Asked again when the car has moved or
// the answer is RECONFIRM_EVERY old.
const cordonJobs = new WeakMap();
export function cordonVerdict(sim) {
  const p = sim.player;
  let c = sim.pin.cordon;
  if (
    !c ||
    Math.hypot(p.x - c.x, p.z - c.z) > PIN.STILL_DISTANCE ||
    (c.verdict && sim.elapsed - c.at > PIN.RECONFIRM_EVERY)
  ) {
    c = sim.pin.cordon = { x: p.x, z: p.z, at: sim.elapsed, verdict: null, next: 0, best: 0 };
    PIN_STATS.probes++;
  }
  if (c.verdict) return c.verdict;
  let job = cordonJobs.get(c);
  if (!job) cordonJobs.set(c, (job = { world: probeWorld(sim), run: null }));
  let budget = STEP_BUDGET;
  while (budget > 0) {
    if (!job.run) job.run = newRun(job.world, sim, POLICIES[c.next++], true);
    const before = job.run.f;
    const finished = advance(job.run, budget);
    budget -= job.run.f - before + (finished ? 1 : 0);
    if (!finished) return null;
    c.best = Math.max(c.best, job.run.best);
    job.run = null;
    if (c.best >= PIN.PROBE_CLEAR || c.next >= POLICIES.length) {
      c.verdict = c.best >= PIN.PROBE_CLEAR ? "escape" : "sealed";
      c.at = sim.elapsed;
      return c.verdict;
    }
  }
  return null;
}
export function clearCordonVerdict(sim) {
  sim.pin.cordon = null;
}

// All escape steerings at once (tests and tools). Returns { escaped, best }.
export function probeEscape(
  sim,
  { withPolice = true, seconds = PIN.PROBE_SECONDS, clear = PIN.PROBE_CLEAR } = {},
) {
  const world = probeWorld(sim, { noWrecks: !withPolice });
  let best = 0;
  for (const steer of POLICIES) {
    const run = newRun(world, sim, steer, withPolice);
    advance(run, Infinity, seconds, clear);
    best = Math.max(best, run.best);
    if (best >= clear) return { escaped: true, best };
  }
  return { escaped: false, best };
}

// In the game a probe is spread over several steps, at most STEP_BUDGET
// copied physics steps per game step, so a phone never stalls a frame on
// it. A "confirm" probe first drives without the police: if the car cannot
// get out even then, it is stuck on walls or obstacles alone and this is
// not an arrest. Returns the result when done, else null.
// The probe world and the running copy are kept outside the pin state
// (which stays plain data, so a copied game state carries no stale copy).
const STEP_BUDGET = 80;
const running = new WeakMap();
function stepProbe(sim) {
  const pin = sim.pin,
    pr = pin.probe,
    p = sim.player;
  // The car moved meanwhile: the question has changed, start again.
  if (Math.hypot(p.x - pr.x, p.z - pr.z) > PIN.STILL_DISTANCE) {
    pin.probe = null;
    return null;
  }
  let job = running.get(pr);
  if (!job) running.set(pr, (job = { worlds: {}, run: null }));
  const worldFor = (phase) =>
    (job.worlds[phase] ||= probeWorld(sim, { noWrecks: phase === "no-police" }));
  let budget = STEP_BUDGET;
  while (budget > 0) {
    if (!job.run)
      job.run = newRun(worldFor(pr.phase), sim, POLICIES[pr.next++], pr.phase === "police");
    const before = job.run.f;
    const finished = advance(job.run, budget);
    budget -= job.run.f - before + (finished ? 1 : 0);
    if (!finished) return null;
    const got = job.run.best;
    job.run = null;
    if (pr.phase === "no-police") {
      if (got >= PIN.PROBE_CLEAR) {
        pr.phase = "police";
        pr.next = 0;
        continue;
      }
      if (pr.next < POLICIES.length) continue;
      pin.probe = null;
      pin.lastProbe = { obstacle: true, escaped: false, best: 0, purpose: pr.purpose };
      return pin.lastProbe;
    }
    pr.best = Math.max(pr.best, got);
    const escaped = pr.best >= PIN.PROBE_CLEAR;
    if (!escaped && pr.next < POLICIES.length) continue;
    pin.probe = null;
    pin.lastProbe = { escaped, best: pr.best, purpose: pr.purpose };
    return pin.lastProbe;
  }
  return null;
}
function startProbe(sim, purpose) {
  PIN_STATS.probes++;
  sim.pin.probeAt = sim.elapsed;
  sim.pin.probe = {
    purpose,
    phase: purpose === "confirm" ? "no-police" : "police",
    next: 0,
    best: 0,
    x: sim.player.x,
    z: sim.player.z,
  };
}

// Distance between two car bodies (2.1 x 3.6 m boxes), 0 if touching.
function bodyGap(a, b) {
  const axes = (c) => [
    { x: Math.cos(c.angle), z: -Math.sin(c.angle) },
    { x: -Math.sin(c.angle), z: -Math.cos(c.angle) },
  ];
  const aa = axes(a),
    bb = axes(b),
    dx = b.x - a.x,
    dz = b.z - a.z;
  let gap = 0;
  for (const axis of [...aa, ...bb]) {
    const half = (ax) =>
      Math.abs(axis.x * ax[0].x + axis.z * ax[0].z) * 1.05 +
      Math.abs(axis.x * ax[1].x + axis.z * ax[1].z) * 1.8;
    gap = Math.max(
      gap,
      Math.abs(dx * axis.x + dz * axis.z) - half(aa) - half(bb),
    );
  }
  return gap;
}

// Police wrecks right against the car body (they hold it like a parked
// police car would).
const wrecksHolding = (sim) =>
  sim.wrecks.filter(
    (w) =>
      w.solid &&
      wreckOnLevel(w, sim.player) &&
      Math.hypot(w.x - sim.player.x, w.z - sim.player.z) < PIN.NEAR + 2 &&
      bodyGap(sim.player, w) < PIN.WRECK_GAP,
  );
// Police cars in plain sight of the car (no building or wall between;
// barricades, wrecks and props do not block the view).
function inSight(sim, c) {
  const p = sim.player;
  for (const b of sim.nearSolids ? sim.nearSolids((p.x + c.x) / 2, (p.z + c.z) / 2, Math.hypot(c.x - p.x, c.z - p.z) / 2 + 2) : sim.solids) {
    if (b.kind === "barricade" || b.kind === "wreck" || b.kind === "police") continue;
    // Segment p->c against the box (slab test).
    let t0 = 0, t1 = 1;
    for (const [o, d, lo, hi] of [[p.x, c.x - p.x, b.x - b.w / 2, b.x + b.w / 2], [p.z, c.z - p.z, b.z - b.d / 2, b.z + b.d / 2]]) {
      if (Math.abs(d) < 1e-9) {
        if (o < lo || o > hi) { t0 = 2; break; }
        continue;
      }
      let a = (lo - o) / d, e = (hi - o) / d;
      if (a > e) [a, e] = [e, a];
      t0 = Math.max(t0, a);
      t1 = Math.min(t1, e);
      if (t0 > t1) break;
    }
    if (t0 <= t1 && t0 < 1 && t1 > 0) return false;
  }
  return true;
}
// Police barricades against the car body (police equipment: they hold it).
const barricadesHolding = (sim) => {
  const p = sim.player, r = CONFIG.radius;
  return (sim.solids || []).filter((b) => {
    if (b.kind !== "barricade") return false;
    const dx = Math.max(0, Math.abs(p.x - b.x) - b.w / 2), dz = Math.max(0, Math.abs(p.z - b.z) - b.d / 2);
    return Math.hypot(dx, dz) - r < PIN.BARRICADE_GAP;
  });
};
const nearPolice = (sim, range) =>
  sim.police.filter(
    (c) =>
      c.state === "active" &&
      Math.hypot(c.x - sim.player.x, c.z - sim.player.z) < range,
  );
// Live police holding the car: centre within NEAR, or body within HOLD_GAP
// (a car parked across the rear can stand a little further out).
const holdingPolice = (sim) =>
  sim.police.filter((c) => {
    if (c.state !== "active") return false;
    const d = Math.hypot(c.x - sim.player.x, c.z - sim.player.z);
    return d < PIN.NEAR || (d < PIN.NEAR + 3 && bodyGap(sim.player, c) < PIN.HOLD_GAP);
  });

function log(sim, type, extra = {}) {
  const pin = sim.pin;
  pin.events.push({
    type,
    time: sim.elapsed,
    x: sim.player.x,
    z: sim.player.z,
    ...extra,
  });
  if (pin.events.length > 32) pin.events.shift();
}

// What a probe's answer depends on: where the car is and which way it
// points, where the police cars round it stand, the obstacles. While this
// stays the same the last answer stands (no probe is run again).
function situation(sim) {
  const p = sim.player,
    q = (v, step) => Math.round(v / step);
  const cars = nearPolice(sim, PIN.NEAR + 3)
    .map(
      (c) =>
        `${c.id}:${c.generation}:${q(c.x, 0.5)}:${q(c.z, 0.5)}:${q(c.angle, 0.26)}`,
    )
    .join(",");
  // Street furniture knocked down near the car changes the answer too.
  const down = (sim.city?.props || []).filter(
    (r) => r.state !== "stand" && Math.abs(r.x - p.x) < 16 && Math.abs(r.z - p.z) < 16,
  ).length;
  return `${q(p.x, 0.5)},${q(p.z, 0.5)},${q(p.angle, 0.26)}|${cars}|${sim.solids.length}|${down}`;
}

// Called every step (after physics, before the arrest timer).
export function updatePin(sim, dt) {
  const pin = sim.pin,
    p = sim.player;
  pin.samples.push({ x: p.x, z: p.z, time: sim.elapsed });
  while (
    pin.samples.length > 1 &&
    sim.elapsed - pin.samples[1].time >= PIN.STILL_SECONDS
  )
    pin.samples.shift();
  if (!sim.policeEnabled || pin.disabled) return;

  if (pin.trapped) {
    // Got away: cancel.
    if (
      Math.hypot(p.x - pin.anchor.x, p.z - pin.anchor.z) > PIN.ESCAPE_DISTANCE
    ) {
      release(sim, "escaped");
      return;
    }
    const near = nearPolice(sim, pin.standoff ? PIN.STANDOFF_RANGE + 4 : PIN.NEAR + 3);
    if (!near.length) {
      release(sim, "no-police");
      return;
    }
    // A standoff holds until the car gets away or the police leave.
    if (pin.standoff) return;
    // Re-check for a way out at once when the situation changes (a police
    // car wrecked, exploded, moved or drove off; the car turned), and now
    // and then anyway; not while nothing has changed.
    const key = situation(sim);
    if (key !== pin.probeKey) {
      pin.probeKey = key;
      startProbe(sim, "recheck");
    } else if (!pin.probe && sim.elapsed - pin.probeAt >= PIN.RECHECK_EVERY)
      startProbe(sim, "recheck");
    if (pin.probe) {
      const done = stepProbe(sim);
      if (done?.escaped) release(sim, "way-out");
    }
    return;
  }

  const oldest = pin.samples[0];
  const still =
    sim.elapsed - oldest.time >= PIN.STILL_SECONDS - 1e-9 &&
    Math.hypot(p.x - oldest.x, p.z - oldest.z) < PIN.STILL_DISTANCE;
  pin.stillFor = still ? (pin.stillFor || 0) + dt : 0;
  let near = still ? holdingPolice(sim) : [];
  const wrecks = still ? [...wrecksHolding(sim), ...barricadesHolding(sim)] : [];
  // Standoff (see PIN.STANDOFF_SECONDS): caught without a probe.
  if (still && pin.stillFor >= PIN.STANDOFF_SECONDS && nearPolice(sim, PIN.STANDOFF_RANGE).some((c) => inSight(sim, c))) {
    pin.trapped = true;
    pin.standoff = true;
    pin.reason = "standoff";
    pin.anchor = { x: p.x, z: p.z };
    pin.probe = null;
    log(sim, "pinned", { standoff: true });
    return;
  }
  let held =
    sim.elapsed - (p.policeContactAt ?? -Infinity) <= PIN.TOUCH_SECONDS ||
    near.some((c) => bodyGap(p, c) < PIN.HOLD_GAP);
  // Boxed in by police wrecks (two or more against the body) with live
  // police on the scene: the wrecks themselves keep the police from
  // touching the car, so they count as the hold. (The probe still has to
  // confirm there is no way out, and that without the police and their
  // wrecks the car would get away: a tree or wall alone never arrests.)
  if (!held && wrecks.length >= PIN.MIN_NEAR) {
    const onScene = nearPolice(sim, PIN.WRECK_SCENE);
    if (onScene.length) {
      near = onScene;
      held = true;
    }
  }
  // One police car pressed against the car can be enough when walls do
  // the rest (a car backed into a corner, the police across the only way
  // out): only after a longer stop, and the probe below must still show
  // that there is no way out, and that without the police there would be.
  const lone =
    near.length === 1 &&
    sim.elapsed - (p.policeContactAt ?? -Infinity) <= PIN.TOUCH_SECONDS &&
    pin.stillFor >= PIN.LONE_SECONDS;
  if (!still || !near.length || (near.length + wrecks.length < PIN.MIN_NEAR && !lone) || !held) {
    pin.candidateFor = 0;
    pin.probe = null;
    pin.reason = !still ? "moving" : "not-held-by-police";
    return;
  }
  pin.candidateFor += dt;
  if (pin.candidateFor < PIN.CONFIRM_SECONDS) return;
  if (!pin.probe) {
    // Same situation as the last "not trapped" answer: it still holds.
    const key = situation(sim);
    if (key === pin.settledKey && sim.elapsed - pin.probeAt < PIN.STALE_AFTER) return;
    // After a "not trapped" answer, wait a little before asking again even
    // if the car turned on the spot (a bot or a player wiggling in place).
    const wait = pin.settledKey ? PIN.RECONFIRM_EVERY : PIN.PROBE_EVERY;
    if (sim.elapsed - pin.probeAt < wait) return;
    startProbe(sim, "confirm");
    pin.probe.key = key;
  }
  const key = pin.probe.key;
  const done = stepProbe(sim);
  if (!done) return;
  if (done.obstacle || done.escaped) {
    pin.settledKey = key;
    pin.reason = done.obstacle ? "stuck-on-obstacle" : "way-out";
    return;
  }
  pin.trapped = true;
  pin.reason = "pinned";
  pin.anchor = { x: p.x, z: p.z };
  pin.probeKey = situation(sim);
  log(sim, "pinned", {
    police: near.map((c) => c.id),
    wrecks: wrecks.map((w) => w.id),
    probeBest: +pin.lastProbe.best.toFixed(2),
  });
}

function release(sim, why) {
  const pin = sim.pin;
  pin.trapped = false;
  pin.standoff = false;
  pin.anchor = null;
  pin.candidateFor = 0;
  pin.probe = null;
  pin.reason = why;
  // A real escape cancels the countdown straight away.
  if (why === "escaped" || why === "way-out") sim.arrest = 0;
  log(sim, "released", { why });
}

// Diagnostics for tools and tests (not used by the game).
export const PROBE_INTERNALS = { probeWorld, newRun, advance, POLICIES };
