// COIN RUSH (both maps). 9th round redesign: a short run. Two coin
// carriers (the coin vans of target.js), each with five BIG COINS: every
// valid ram knocks one out, the fifth blows the van up (a burnt-out wreck
// stays, no new van comes). Five BIG COINS win at once (no escape stage),
// within 75 s. The police pressure follows the coins held.
import { createTarget } from "./target.js";
import { SPILL } from "./coins.js";
import { connected } from "./magnet.js";
import { surfaceOf } from "./wrecks.js";

export const RUSH = Object.freeze({
  carriers: 2,
  perCarrier: 5,
  need: 5,
  timeLimit: 75,
  // The vans' top speed (all alike): below every player car's
  // (22.5-32.5 m/s), so a rear-end ram can reach a valid hit (5 m/s
  // closing) in any of them.
  cruise: 16,
  // After each coin it lets go: a burst to 1.25x (20 m/s), still below the
  // slowest player car's top speed, so the chase goes on.
  escapeBoost: 1.25,
  // (COIN RUSH's own vans, 9th round; RUSH.cruise stays the CHAOS coin
  // vans'.) A little slower, and a van more than fleeRange m off drives
  // back towards the player (weight approach) instead of roaming away.
  vanCruise: 14.5,
  fleeRange: 45,
  approach: 0.6,
  // Pressure by BIG COINS held: [from, level]. 0 standard, 1 raised,
  // 2 the boss truck + barricades for the last coin.
  levels: Object.freeze([0, 2, 4]),
  fleet: Object.freeze([2, 3, 4]), // police cars wanted at each level
  police: 2, // police cars at the start
  bossDelay: 4, // s after level 2 before the boss truck rolls in
  barricades: Object.freeze([1, 10]), // s after level 2: barricades go up
  // Where the vans start: on roads 25-70 m from the player, apart (the
  // first ram within the first 5-10 s).
  spawnMin: 25,
  spawnMax: 70,
  spacing: Object.freeze([40, 25, 0]), // tried in turn until both fit
  // A BIG COIN on the ground slides to the player's car within this reach
  // (m, at m/s): no lap back for a coin just missed.
  magnet: Object.freeze({ radius: 9, speed: 16 }),
  colors: Object.freeze([
    Object.freeze({ id: "gold", name: "골드", body: 0xffb31a, roof: 0xc77a00, mark: "#ffc21a" }),
    Object.freeze({ id: "blue", name: "블루", body: 0x2eaaff, roof: 0x1667d9, mark: "#3db4ff" }),
    Object.freeze({ id: "green", name: "그린", body: 0x2fd16a, roof: 0x179447, mark: "#3ee07a" }),
  ]),
});
export const RUSH_TOTAL = RUSH.carriers * RUSH.perCarrier;

// Reset: the vans, each its own colour, stock and route.
export function setupCoinRush(sim) {
  sim.carriers = [];
  for (let i = 0; i < RUSH.carriers; i++) {
    let t = null;
    for (const gap of RUSH.spacing) {
      t = createTarget(sim, {
        min: RUSH.spawnMin,
        max: RUSH.spawnMax,
        anywhere: true,
        hidden: (pos) => sim.carriers.every((o) => Math.hypot(o.x - pos.x, o.z - pos.z) >= gap),
      });
      if (t && sim.carriers.every((o) => Math.hypot(o.x - t.x, o.z - t.z) >= gap)) break;
    }
    if (!t) continue;
    const color = RUSH.colors[i % RUSH.colors.length];
    t.carrier = { id: i, color: color.id, stock: RUSH.perCarrier, hits: 0, damage: 0 };
    t.serial = i + 1;
    t.cruise = RUSH.vanCruise;
    t.escapeBoost = RUSH.escapeBoost;
    t.speed = RUSH.vanCruise;
    t.fleeRange = RUSH.fleeRange;
    t.approach = RUSH.approach;
    // (Pushed along by the player's car: it breaks away, as TARGET's
    // target does, so the next ram can count.)
    t.breakFree = true;
    sim.carriers.push(t);
  }
  sim.rush = { level: 0, levelAt: RUSH.levels.map((_, i) => (i ? null : 0)), got: 0, note: null };
  sim.pressure = { level: 0, fleet: RUSH.fleet[0], boss: false };
  // No barricades until the boss level.
  sim.barricadeTimes = [];
}

export const bigCoins = (sim) => (sim.coins || []).filter((c) => c.big);
export const bigTaken = (sim) => (sim.coins || []).reduce((n, c) => n + (c.big && c.taken ? 1 : 0), 0);

// Each step (mission update): the BIG COINS close by slide in, the police
// pressure follows the coins held. True once the run is won (RUSH.need).
export function updateCoinRush(sim) {
  const r = sim.rush;
  if (!r) return false;
  magnetCoins(sim);
  const n = bigTaken(sim);
  // A line under the card for what just happened.
  if (n > (r.got || 0)) {
    r.got = n;
    r.note = { text: `BIG COIN ${Math.min(n, RUSH.need)}/${RUSH.need}`, at: sim.elapsed };
  }
  for (const t of sim.carriers || []) if (t.state === "wrecked" && !t.noted) {
    t.noted = true;
    r.note = { text: "코인 차량 파괴!", at: sim.elapsed };
  }
  if (n >= RUSH.need) return true;
  let level = 0;
  for (let i = 0; i < RUSH.levels.length; i++) if (n >= RUSH.levels[i]) level = i;
  if (level > r.level) {
    for (let l = r.level + 1; l <= level; l++) r.levelAt[l] = sim.elapsed;
    r.level = level;
    sim.pressure.level = level;
    sim.pressure.fleet = RUSH.fleet[level];
    if (level >= 2 && !sim.pressure.boss) {
      sim.pressure.boss = true;
      if (!sim.destroyer && sim.destroyerDueAt == null) sim.destroyerDueAt = sim.elapsed + RUSH.bossDelay;
      sim.barricadeTimes = RUSH.barricades.map((s) => Math.round((sim.elapsed + s) * 100) / 100);
    }
    r.note = { text: level === 1 ? "경찰 증원!" : "보스 트럭 출동 · 도로 통제!", at: sim.elapsed };
    sim.events.push({ id: ++sim.eventId, type: "rushLevel", level, time: sim.elapsed });
    if (sim.events.length > 64) sim.events.shift();
  }
  return false;
}

// BIG COINS lying free within RUSH.magnet.radius of the car (done flying
// out, and reachable: the shared pickup rule of magnet.js - same level, no
// wall or cliff between) slide towards it, never into a solid.
function magnetCoins(sim) {
  const p = sim.player, dt = sim.lastDt || 0, M = RUSH.magnet;
  if (!(dt > 0)) return;
  let here = null;
  for (const c of sim.coins || []) {
    if (!c.big || c.taken || (c.born != null && sim.elapsed - c.born < SPILL.flight)) continue;
    const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz);
    if (d > M.radius || d < 0.5 || Math.abs((p.y || 0) + 1.2 - c.y) > 3) continue;
    here ??= surfaceOf(sim, p);
    if (!connected(sim, p, here, c)) continue;
    const step = Math.min(d - 0.4, M.speed * dt);
    const x = c.x + (dx / d) * step, z = c.z + (dz / d) * step;
    if (sim.nearSolids && sim.nearSolids(x, z, 0.6).length) continue;
    c.x = x;
    c.z = z;
    c.pulled = true;
  }
}

// The arrow: the nearest BIG COIN lying free, else the nearest van still
// carrying.
export function rushGuide(sim) {
  const p = sim.player;
  let best = null, bd = Infinity;
  for (const c of sim.coins || []) if (c.big && !c.taken) {
    const d = Math.hypot(c.x - p.x, c.z - p.z);
    if (d < bd) (bd = d), (best = { x: c.x, z: c.z, name: "BIG COIN" });
  }
  if (best) return best;
  for (const t of sim.carriers || []) if (t.state !== "wrecked" && t.carrier.stock > 0) {
    const d = Math.hypot(t.x - p.x, t.z - p.z);
    if (d < bd) (bd = d), (best = { x: t.x, z: t.z, name: "코인 차량" });
  }
  return best;
}

// The run's score: every coin's value (the map's coins and the BIG COINS,
// 10 each), plus, on a clear, a clear bonus and 10 a second left (9th
// round: 5 -> 10 with the clock 180 -> 75 s, so the time left still
// weighs about what it did).
export const RUSH_SCORE = Object.freeze({ clear: 300, perSecond: 10 });
export function rushScore(sim) {
  const base = sim.runCoins || 0;
  if (sim.result !== "success") return base;
  const left = Math.max(0, (sim.mission?.definition?.timeLimit || 0) - (sim.mission?.completedAt ?? sim.elapsed));
  return base + RUSH_SCORE.clear + Math.ceil(left) * RUSH_SCORE.perSecond;
}
