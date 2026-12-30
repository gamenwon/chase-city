// CHAOS MODE, 11th round: the OPEN RUN (destruction core). No clock: the
// run ends only by ESCAPE (through the gate), BUSTED or WRECKED (or the
// player leaving). Everything here is read by chaos-run.js, which keeps
// the 9th-round timed run as a developer comparison (CHAOS_DEV.length).
//
//   WANTED    behaviour-based heat -> level 1-5. Destruction raises it
//             (police cars, building collapses, landmarks and facilities,
//             chain links, the boss); quiet driving lets it fall, faster
//             with no police near and for the light cars (their evasion);
//             time only lifts a slow floor so passive survival cannot last
//             for ever. A level drops with hysteresis and only after it
//             was held a while; after a level up, heat gains are damped
//             for a few seconds (no runaway cascade); after a level drop,
//             a short calm (wrecked police are not replaced). Each level
//             maps to the existing pressure tools (fleet, respawn, pace,
//             roadblocks, barricades, armoured units, the boss).
//   SCORE     by the destruction's scale (prop < car < shop < building
//             collapse < landmark / facility) and chain depth, each object
//             once (chaos.js seen); police cars come back (a new key each
//             time), so each one is worth less while many were destroyed
//             recently (no farming).
//   GATE      at GATE.score the escape gate opens on a really drivable
//             road (escape.js pickGate, the ESCAPE mode's own gate);
//             never forced: the run goes on until the player drives out.
//   ITEMS     city item crates (pickup), destruction rewards (a collapse,
//             a landmark, a big combo, every few police cars) and SUPPLY
//             the first time each WANTED level is reached; logged in
//             run.itemLog with their source.
//   PAYOUT    base = the run's coins (always earned). ESCAPE adds a bonus
//             by the WANTED level HELD over the last PAYOUT.hold s (so it
//             cannot be pumped just before the gate), BUSTED / WRECKED
//             keep PAYOUT.share of the base and no bonus.
//
// All numbers are here (initial values, tuned by headless bot runs:
// docs/v2.0-r11-destruction-core.md).
import { pickGate, crossedExit } from "./escape.js";
import { MAJOR } from "./chaos.js";
import { completeMission } from "./missions.js";
import { chaosSurvivalCoins } from "./coins.js";
import { giveReward } from "./chaos-run.js";

export const WANTED = Object.freeze({
  // Heat needed for level 1..5.
  levels: Object.freeze([0, 45, 120, 220, 340]),
  names: Object.freeze(["순찰", "추격 강화", "도로 봉쇄", "특수 차량", "총력 추격"]),
  // Heat by what was destroyed (the player's own, as the score; MAJOR:
  // gas, depot, bridge, landmark, wheel, sculpture, fireworks).
  heat: Object.freeze({ police: 8, civilian: 2, traffic: 1, prop: 0.2, shop: 3, building: 14, major: 16, chainLink: 2, boss: 30 }),
  // Police cars destroyed in the last `window` s: each new one is worth
  // max(min, 1 / (1 + fade x n)) of its score and heat.
  policeRecent: Object.freeze({ window: 30, fade: 0.15, min: 0.4 }),
  // The time floor (heat): rate x t' + accel x t'^2 with t' = s past
  // `from` (survival alone: level 2 at ~1:47, 3 at ~3:12, 4 at ~4:36,
  // 5 at ~5:57).
  floor: Object.freeze({ from: 30, rate: 0.45, accel: 0.0018 }),
  // Release: after `quiet` s without new heat, heat falls `rate` per s,
  // x `unseen` with no active police within `seenRange` m, x the car's
  // `evade` (light cars shed it faster; heavy cars barely), never below
  // the time floor, never during an arrest countdown.
  decay: Object.freeze({ quiet: 5, rate: 1.6, unseen: 1.8, seenRange: 45 }),
  evade: Object.freeze({ starter: 1.3, super: 1.45, mini: 1.6, monster: 0.75, armored: 0.65 }),
  dropBelow: 0.85, // a level drops when heat < its threshold x this
  hold: 6, // s at a level before it can drop
  grace: Object.freeze({ seconds: 8, gain: 0.5 }), // after a level up: heat gains x gain
  calm: 6, // s after a level drop: wrecked police are not replaced
  // The pursuit at each level (the 9th-round stage fields, so police.js,
  // simulation.js, destroyer.js read them unchanged).
  pressure: Object.freeze([
    Object.freeze({ fleet: 3, armored: 0, roadblocks: false, barricades: false, boss: false, respawn: 4, pace: 0 }),
    Object.freeze({ fleet: 4, armored: 0, roadblocks: false, barricades: false, boss: false, respawn: 3.5, pace: 0 }),
    Object.freeze({ fleet: 5, armored: 0, roadblocks: true, barricades: true, boss: false, respawn: 3, pace: 0.1 }),
    Object.freeze({ fleet: 6, armored: 1, roadblocks: true, barricades: true, boss: true, respawn: 2.5, pace: 0.2 }),
    Object.freeze({ fleet: 7, armored: 2, roadblocks: true, barricades: true, boss: true, respawn: 2, pace: 0.35 }),
  ]),
  barricadeDelays: Object.freeze([2, 12]), // s after level 3 is first reached
  // The light cars (CORDON.lightCars) draw one car fewer at levels 1-3:
  // a low profile is part of their evasion (from level 4 the whole fleet).
  lightFleet: Object.freeze([-1, -1, -1, 0, 0]),
});

// Score by scale (x the combo multiplier, chaos.js).
// How many police cars it takes to start a cordon round the player
// (cordon.js; 2 everywhere else): at a low WANTED level the police need
// one more, and the light cars (evasion) keep that up to level `light`.
// climbFrom: from this WANTED level the MONSTER no longer climbs over the
// cars of a closed cordon round it (bot A/B, 16 runs each: with the climb
// it escaped 94 % with 2.6 cordon-car climbs a run, without 75 % - the
// climb nullified the cordon). Below it, and over any other police car,
// it climbs as before.
export const CORDON = Object.freeze({ base: 2, lowLevel: 1, light: 2, lightCars: Object.freeze(["starter", "super", "mini"]), climbFrom: 3 });
export function cordonMinCars(level, vehicleId) {
  const C = CORDON;
  return C.base + (level <= (C.lightCars.includes(vehicleId) ? C.light : C.lowLevel) ? 1 : 0);
}

export const DESTRUCTION_SCORE = Object.freeze({
  prop: 10,
  traffic: 50, // a civilian car wrecked
  civilian: 80, // a civilian car blown up
  police: 150,
  shop: 120,
  building: 600, // a building brought down
  sculpture: 500,
  fireworks: 500,
  depot: 700,
  landmark: 800,
  wheel: 800,
  gas: 800,
  bridge: 900,
  chainLink: 60, // per link, x its depth up to chainDepthMax
  chainDepthMax: 4,
  target: 1000,
  parcel: 150,
  delivery: 400,
  survivalPerSecond: 0,
});

export const DROPS = Object.freeze({
  // City item crates on the roads: this many at once, a new one `respawn`
  // s after one is taken, `min`-`max` m from the car, `gap` m apart.
  crates: Object.freeze({ onMap: 3, respawn: 20, radius: 4.5, min: 50, max: 150, gap: 40, tint: 0x5fd18a }),
  // Destruction rewards: a building collapse, a landmark / facility, a
  // combo reaching `combo`, every `policeEvery`-th police car; at most one
  // every `cooldown` s.
  destruction: Object.freeze({ cooldown: 10, combo: 8, policeEvery: 5 }),
  // SUPPLY the first time each level from 2 up is reached (never again
  // for the same level: a level dropped and regained gives nothing).
  supplyDelay: 2,
});

// The combo in the open run (chaos.js: x(1 + step x (n - 1)), capped):
// flatter than CITY CHAOS's 0.25 / x5 - one dense block must not open the
// gate on its own.
// lightWindow: the light cars keep a combo going a second longer (they
// get from one thing to the next faster - their own style of chain).
export const COMBO = Object.freeze({ window: 3, lightWindow: 4, step: 0.15, maxMultiplier: 3 });

// The escape gate opens at this destruction score, never before `minTime`
// s (one lucky chain at the start does not open it at once). carNeed: the
// cars break the city at very different paces by design (bot-measured
// score per second: MONSTER / SUPER ~300, ARMORED ~200, STARTER ~155,
// MINI ~90); the score each needs is scaled so that every car gets its
// first escape chance in about the same window, while the heavy cars still
// pile up the bigger scores, heat and multipliers. After `easeFrom` s the
// score needed falls linearly to `easeTo` of it at `easeAt` s (a city with
// little left to break still gets its chance).
export const GATE = Object.freeze({ score: 15000, minTime: 40, carNeed: Object.freeze({ starter: 0.6, super: 1, mini: 0.5, monster: 1.15, armored: 0.85 }), easeFrom: 120, easeAt: 240, easeTo: 0.5 });
export function gateNeed(t, vehicleId = null) {
  const G = GATE, k = Math.min(1, Math.max(0, (t - G.easeFrom) / (G.easeAt - G.easeFrom)));
  return Math.round(G.score * (G.carNeed[vehicleId] ?? 1) * (1 - (1 - G.easeTo) * k));
}

export const PAYOUT = Object.freeze({
  multipliers: Object.freeze([1, 1.2, 1.5, 2, 3]),
  hold: 15, // the level used is the lowest held over the last `hold` s
  escape: 20, // flat bonus for any escape
  bonusBase: 150, // the multiplier applies to at most this much of the base
  share: 0.6, // BUSTED / WRECKED keep this share of the base
});

// ---- WANTED ----
export function levelStage(level, at = 0, vehicleId = null) {
  const st = { ...WANTED.pressure[level - 1], index: level - 1, wanted: level, name: WANTED.names[level - 1], from: at };
  if (CORDON.lightCars.includes(vehicleId)) st.fleet += WANTED.lightFleet[level - 1];
  return st;
}
export function heatFloor(t) {
  const F = WANTED.floor, u = Math.max(0, t - F.from);
  return F.rate * u + F.accel * u * u;
}
// The level held at time t (the log's last entry at or before it).
export function levelAt(W, t) {
  let lv = W.log[0]?.level ?? 1;
  for (const e of W.log) if (e.at <= t + 1e-9) lv = e.level;
  return lv;
}
// The level an escape now pays for: the lowest one over the last `hold` s.
export function heldLevel(W, now, hold = PAYOUT.hold) {
  let lv = levelAt(W, now - hold);
  for (const e of W.log) if (e.at > now - hold && e.at <= now + 1e-9) lv = Math.min(lv, e.level);
  return lv;
}
export const multiplierFor = (level) => PAYOUT.multipliers[Math.max(1, Math.min(5, level)) - 1];

export function setupOpenRun(sim, run) {
  const c = sim.chaos;
  run.open = true;
  run.wanted = { level: 1, heat: 0, peak: 1, log: [{ at: 0, level: 1 }], byCause: { police: 0, building: 0, shop: 0, facility: 0, civilian: 0, prop: 0, chain: 0, boss: 0, time: 0 }, floor: 0, multLevel: 1, levelAt: 0, lastGainAt: -99, graceUntil: -1, reached: [1] };
  run.gate = null;
  run.escapedAt = null;
  run.outcome = null;
  run.payout = null;
  run.itemLog = [];
  run.crates = { placed: 0, taken: 0 };
  run.calmUntil = -1;
  run.policeKills = [];
  run.dropReadyAt = 0;
  run.comboDropped = false;
  run.stage = levelStage(1, 0, sim.vehicleId);
  c.stage = run.stage;
  c.level = c.maxLevel = 1;
  c.scoreTable = DESTRUCTION_SCORE;
  c.comboRule = { ...COMBO, window: CORDON.lightCars.includes(sim.vehicleId) ? COMBO.lightWindow : COMBO.window };
  c.wanted = (kind, depth) => wantedEvent(sim, run, kind, depth);
  c.onScored = (kind, key, x, z, depth) => destructionDrop(sim, run, kind, depth);
  c.onRewardHeat = (kind, heat) => {
    if (kind === "destroyer" && heat) addHeat(sim, run, "boss", WANTED.heat.boss);
  };
  // (The boss is in at once when its level opens: by its own spawn rules.)
  sim.pressure = { level: 0, fleet: run.stage.fleet, boss: false };
  // City item crates (sim.pickups: drawn by render/pickups.js).
  sim.pickups = [];
  for (let i = 0; i < DROPS.crates.onMap; i++) placeCrate(sim, run);
}

function addHeat(sim, run, cause, amount) {
  const W = run.wanted;
  if (!(amount > 0)) return;
  const k = sim.elapsed < W.graceUntil ? WANTED.grace.gain : 1;
  W.heat += amount * k;
  W.byCause[cause] = (W.byCause[cause] || 0) + amount * k;
  W.lastGainAt = sim.elapsed;
}
// What a police car destroyed now is worth (score and heat share).
function policeWeight(sim, run) {
  const P = WANTED.policeRecent, now = sim.elapsed;
  while (run.policeKills.length && run.policeKills[0] < now - P.window) run.policeKills.shift();
  return Math.max(P.min, 1 / (1 + P.fade * run.policeKills.length));
}
// A destruction counted for the player (chaos.js chaosDestroyed): its heat;
// returns the share of its score it is worth.
function wantedEvent(sim, run, kind, depth) {
  const H = WANTED.heat;
  let w = 1;
  if (kind === "police") {
    w = policeWeight(sim, run);
    run.policeKills.push(sim.elapsed);
    addHeat(sim, run, "police", H.police * w);
  } else if (kind === "building") addHeat(sim, run, "building", H.building);
  else if (MAJOR.has(kind)) addHeat(sim, run, "facility", H.major);
  else if (kind === "shop") addHeat(sim, run, "shop", H.shop);
  else if (kind === "civilian" || kind === "traffic") addHeat(sim, run, "civilian", H[kind]);
  else addHeat(sim, run, "prop", H.prop);
  if (depth > 0) addHeat(sim, run, "chain", H.chainLink);
  return w;
}

function setLevel(sim, run, level) {
  const W = run.wanted, c = sim.chaos, now = sim.elapsed;
  const up = level > W.level;
  W.level = level;
  W.levelAt = now;
  W.log.push({ at: Math.round(now * 100) / 100, level });
  W.peak = Math.max(W.peak, level);
  run.stage = c.stage = levelStage(level, now, sim.vehicleId);
  run.stageAt = now;
  c.level = level;
  c.maxLevel = Math.max(c.maxLevel, level);
  if (up) {
    c.levelUpAt = now;
    W.graceUntil = now + WANTED.grace.seconds;
    feed(sim, `WANTED ${"★".repeat(level)} · ${WANTED.names[level - 1]}`, "wanted");
    if (run.stage.barricades && !sim.barricadeTimes?.length) sim.barricadeTimes = WANTED.barricadeDelays.map((d) => Math.round((now + d) * 100) / 100);
    if (!W.reached.includes(level)) {
      W.reached.push(level);
      run.supplyAt = Math.round((now + DROPS.supplyDelay) * 100) / 100;
    }
  } else {
    run.calmUntil = now + WANTED.calm;
    feed(sim, `WANTED ${"★".repeat(level)} · 추격 완화`, "calm");
  }
  sim.events.push({ id: ++sim.eventId, type: "wanted", level, up, time: now });
  if (sim.events.length > 64) sim.events.shift();
}

function feed(sim, text, kind) {
  const c = sim.chaos;
  c.feed.push({ text, kind, time: sim.elapsed });
  if (c.feed.length > 6) c.feed.shift();
}

// ---- items ----
function logItem(sim, run, reward, source) {
  const item = reward.item || reward.kind;
  run.itemLog.push({ at: Math.round(sim.elapsed * 100) / 100, item, source });
  if (run.itemLog.length > 400) run.itemLog.shift();
  return item;
}
const LABEL = { heal: "+HP", repair: "+REPAIR", shield: "+SHIELD", exclusive: "+ITEM", score: "+BONUS" };
// One item (or a repair when hurt, or score when every slot is full) from
// `source`; `prefer` a slot kind, else the emptiest slot.
export function grantFrom(sim, run, source, prefer = null) {
  if (!prefer) {
    const kinds = ["repair", "shield", "exclusive"];
    let best = kinds[0], bn = Infinity;
    kinds.forEach((k, i) => {
      const n = sim.items?.[sim.slots?.[i]]?.count ?? Infinity;
      if (n < bn) (bn = n), (best = k);
    });
    prefer = best;
  }
  const reward = giveReward(sim, run, prefer);
  if (reward.score) sim.chaos.score += reward.score;
  logItem(sim, run, reward, source);
  return reward;
}
function placeCrate(sim, run, slot = -1) {
  const C = DROPS.crates, c = sim.chaos, p = sim.player;
  const others = sim.pickups.filter((q) => !q.taken);
  const d = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  const pool = c.spots.filter((s) => d(s, p) > C.min && d(s, p) < C.max && others.every((q) => d(q, s) > C.gap));
  const list = pool.length ? pool : c.spots;
  const s = list[Math.floor(sim.random() * list.length)];
  if (!s) return null;
  const crate = { id: ++run.crates.placed, x: s.x, z: s.z, taken: false, crate: true, tint: C.tint };
  if (slot >= 0) sim.pickups[slot] = crate;
  else sim.pickups.push(crate);
  return crate;
}
function updateCrates(sim, run) {
  const C = DROPS.crates, p = sim.player, now = sim.elapsed;
  for (let i = 0; i < sim.pickups.length; i++) {
    const q = sim.pickups[i];
    if (!q.crate) continue;
    if (q.taken) {
      if (now - q.takenAt >= C.respawn) placeCrate(sim, run, i);
      continue;
    }
    if ((p.y || 0) > 3 || Math.hypot(q.x - p.x, q.z - p.z) > C.radius) continue;
    q.taken = true;
    q.takenAt = now;
    run.crates.taken++;
    const r = grantFrom(sim, run, "pickup");
    feed(sim, `ITEM ${LABEL[r.kind] || ""}`.trim(), "supply");
    sim.events.push({ id: ++sim.eventId, type: "pickup", crate: true, x: q.x, z: q.z, time: now });
    if (sim.events.length > 64) sim.events.shift();
  }
}
// A destruction reward item (chaos.js onScored).
function destructionDrop(sim, run, kind, depth) {
  const D = DROPS.destruction, c = sim.chaos, now = sim.elapsed;
  void depth;
  if (c.combo.count < 2) run.comboDropped = false;
  let why = null;
  if (kind === "building") why = "BUILDING DOWN";
  else if (MAJOR.has(kind)) why = "LANDMARK DOWN";
  else if (kind === "police" && c.counts.police > 0 && c.counts.police % D.policeEvery === 0) why = `POLICE ×${c.counts.police}`;
  else if (c.combo.count >= D.combo && !run.comboDropped) why = `COMBO ×${c.combo.count}`;
  // (A collapse or a landmark always gets its callout.)
  if (kind === "building" || MAJOR.has(kind)) feed(sim, `${why}!`, "collapse");
  if (!why || now < run.dropReadyAt) return;
  if (why.startsWith("COMBO")) run.comboDropped = true;
  run.dropReadyAt = now + D.cooldown;
  const r = grantFrom(sim, run, "destruction");
  feed(sim, `${why} ${LABEL[r.kind] || ""}`.trim(), "supply");
}

// ---- the gate ----
export function openGate(sim, run = sim.chaosRun) {
  if (!run?.open || run.gate || sim.result) return null;
  const g = pickGate(sim);
  const e = g.exit;
  if (!e) return null;
  sim.escape.exit = e;
  sim.escape.run = g.run;
  sim.lastExitId = e.id;
  sim.escape.phase = "open";
  sim.escape.openedAt = sim.elapsed;
  sim.navigation.addExit(e);
  const at = gatePoint(e);
  run.gate = { openedAt: Math.round(sim.elapsed * 100) / 100, x: at.x, z: at.z, score: Math.round(sim.chaos.score), exitId: e.id, run: g.run };
  feed(sim, "ESCAPE GATE OPEN!", "gate");
  sim.events.push({ id: ++sim.eventId, type: "chaosGate", x: at.x, z: at.z, time: sim.elapsed });
  if (sim.events.length > 64) sim.events.shift();
  return run.gate;
}
export const gatePoint = (e) => ({ x: e.anchor.x + e.dx * 16, z: e.anchor.z + e.dz * 16 });

// ---- each step ----
export function updateOpenRun(sim, run, dev = {}) {
  const c = sim.chaos, W = run.wanted, now = sim.elapsed, dt = sim.lastDt || 1 / 60;
  // A continue after BUSTED / WRECKED: the run goes on, the payout again
  // at its next end.
  run.payout = null;
  run.outcome = null;
  // Escape: through the open gate.
  if (sim.escape.phase === "open" && sim.previousPlayer && crossedExit(sim.previousPlayer, sim.player, sim.escape.exit)) {
    sim.escape.phase = "escaped";
    run.escapedAt = Math.round(now * 100) / 100;
    feed(sim, "ESCAPED!", "gate");
    completeMission(sim);
    return;
  }
  // Heat: the time floor, then the release.
  const floor = heatFloor(now);
  W.floor = floor;
  if (W.heat < floor) {
    W.byCause.time += floor - W.heat;
    W.heat = floor;
  }
  if (now - W.lastGainAt > WANTED.decay.quiet && !(sim.arrest > 0) && W.heat > floor) {
    const D = WANTED.decay, p = sim.player;
    let seen = false;
    for (const q of sim.police) if (q.state === "active" && Math.abs(q.x - p.x) < D.seenRange && Math.abs(q.z - p.z) < D.seenRange && Math.hypot(q.x - p.x, q.z - p.z) < D.seenRange) (seen = true);
    const rate = D.rate * (WANTED.evade[sim.vehicleId] ?? 1) * (seen ? 1 : D.unseen);
    W.heat = Math.max(floor, W.heat - rate * dt);
  }
  // Developer: a fixed level (the heat follows it).
  if (dev.wanted != null) {
    const lv = Math.max(1, Math.min(5, dev.wanted | 0));
    if (lv !== W.level) setLevel(sim, run, lv);
    W.heat = Math.max(W.heat, WANTED.levels[lv - 1]);
  } else {
    // Up at once; down with hysteresis, after the level was held a while.
    const L = WANTED.levels;
    if (W.level < 5 && W.heat >= L[W.level]) {
      let lv = W.level;
      while (lv < 5 && W.heat >= L[lv]) lv++;
      setLevel(sim, run, lv);
    } else if (W.level > 1 && W.heat < L[W.level - 1] * WANTED.dropBelow && now - W.levelAt >= WANTED.hold) setLevel(sim, run, W.level - 1);
  }
  W.multLevel = heldLevel(W, now);
  // SUPPLY (first time at a level).
  if (run.supplyAt != null && now + 1e-7 >= run.supplyAt) {
    run.supplyAt = null;
    run.supplies++;
    const r = grantFrom(sim, run, "supply", ["repair", "shield", "exclusive"][(run.supplies - 1) % 3]);
    feed(sim, `SUPPLY ${LABEL[r.kind] || ""}`.trim(), "supply");
    sim.events.push({ id: ++sim.eventId, type: "chaosSupply", reward: r.kind, item: r.item || null, time: now });
    if (sim.events.length > 64) sim.events.shift();
  }
  updateCrates(sim, run);
  sim.cordonMinCars = cordonMinCars(W.level, sim.vehicleId);
  sim.cordonClimbBlocked = W.level >= CORDON.climbFrom;
  // The pursuit at this level (developer police / boss overrides apply).
  const st = dev.stage ? dev.stage(run.stage) : run.stage;
  sim.pressure.fleet = st.fleet;
  sim.pressure.boss = st.boss;
  // Survival coins at the level's rate (coins.js; driving required).
  chaosSurvivalCoins(sim, W.level - 1);
  // The gate.
  if (!run.gate && now + 1e-7 >= GATE.minTime && c.score >= gateNeed(now, sim.vehicleId)) openGate(sim, run);
}

// Wrecked police are not replaced during a calm, or while the fleet on
// the road is already what this level wants (a level drop thins it out).
export function chaosRespawnHeld(sim) {
  const run = sim.chaosRun;
  if (!run?.open) return false;
  if (sim.elapsed < run.calmUntil) return true;
  let active = 0;
  for (const q of sim.police) if (q.state === "active") active++;
  return active >= (sim.pressure?.fleet ?? Infinity);
}

// ---- the end ----
// The run's reward (main.js pays payout.total; the play statistics and the
// measurement read it). Recomputed on every end (a continue resets it).
export function settleOpenRun(sim, run = sim.chaosRun) {
  if (!run || !sim.result) return null;
  const base = sim.runCoins || 0, now = sim.elapsed;
  const outcome = sim.result === "success" ? (run.escapedAt != null ? "escaped" : "clear") : sim.result === "arrested" ? "busted" : "wrecked";
  run.outcome = outcome;
  if (!run.open) {
    // (9th-round comparison run: its own economy - everything earned is paid.)
    run.payout = { outcome, base, level: sim.chaos?.level || 1, multiplier: 1, bonus: 0, share: 1, kept: base, total: base };
    return run.payout;
  }
  const W = run.wanted;
  if (outcome === "escaped") {
    const level = heldLevel(W, now), multiplier = multiplierFor(level);
    const bonus = Math.round(Math.min(base, PAYOUT.bonusBase) * (multiplier - 1)) + PAYOUT.escape;
    run.payout = { outcome, base, level, multiplier, bonus, share: 1, kept: base, total: base + bonus };
  } else {
    const kept = Math.round(base * PAYOUT.share);
    run.payout = { outcome, base, level: W.level, multiplier: 0, bonus: 0, share: PAYOUT.share, kept, total: kept };
  }
  return run.payout;
}

// ---- developer ----
export function devOpenGate(sim) {
  const run = sim?.chaosRun;
  if (!run?.open || sim.result) return { ok: false, why: "CHAOS 오픈 런 진행 중이 아닙니다" };
  if (run.gate) return { ok: false, why: "게이트가 이미 열려 있습니다" };
  return openGate(sim, run) ? { ok: true } : { ok: false, why: "게이트를 열 수 있는 도로가 없습니다" };
}
