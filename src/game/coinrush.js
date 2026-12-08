// DOWNTOWN: COIN RUSH. Three coin carriers (the coin vans of target.js),
// each with five BIG COINS: every valid ram knocks one out, the fifth
// blows the van up (a burnt-out wreck stays, no new van comes). Ten BIG
// COINS open the escape gate; through it to win (all fifteen can be had
// first, on the same clock). The police pressure follows the coins held.
import { createTarget } from "./target.js";

export const RUSH = Object.freeze({
  carriers: 3,
  perCarrier: 5,
  need: 10,
  timeLimit: 180,
  // The vans' top speed (all three alike): below every player car's
  // (22.5-32.5 m/s), so a rear-end ram can reach a valid hit (5 m/s
  // closing) in any of them.
  cruise: 16,
  // After each coin it lets go: a burst to 1.25x (20 m/s), still below the
  // slowest player car's top speed, so the chase goes on.
  escapeBoost: 1.25,
  // Pressure by BIG COINS held: [from, level]. 0 standard, 1 raised,
  // 2 boss truck + barricades, 3 escape.
  levels: Object.freeze([0, 4, 7, 10]),
  fleet: Object.freeze([3, 5, 6, 6]), // police cars wanted at each level
  bossDelay: 4, // s after level 2 before the boss truck rolls in
  barricades: Object.freeze([1, 13, 25]), // s after level 2: barricades go up
  // Where the vans start: on roads 40-140 m from the player, apart.
  spawnMin: 40,
  spawnMax: 110,
  spacing: Object.freeze([55, 40, 25, 0]), // tried in turn until all three fit
  colors: Object.freeze([
    Object.freeze({ id: "gold", name: "골드", body: 0xffb31a, roof: 0xc77a00, mark: "#ffc21a" }),
    Object.freeze({ id: "blue", name: "블루", body: 0x2eaaff, roof: 0x1667d9, mark: "#3db4ff" }),
    Object.freeze({ id: "green", name: "그린", body: 0x2fd16a, roof: 0x179447, mark: "#3ee07a" }),
  ]),
});
export const RUSH_TOTAL = RUSH.carriers * RUSH.perCarrier;

// Reset: the three vans, each its own colour, stock and route.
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
    t.cruise = RUSH.cruise;
    t.escapeBoost = RUSH.escapeBoost;
    t.speed = RUSH.cruise;
    sim.carriers.push(t);
  }
  sim.rush = { level: 0, levelAt: [0, null, null, null], escapeAt: null, got: 0, note: null };
  sim.pressure = { level: 0, fleet: RUSH.fleet[0], boss: false };
  // No barricades until the boss level.
  sim.barricadeTimes = [];
}

export const bigCoins = (sim) => (sim.coins || []).filter((c) => c.big);
export const bigTaken = (sim) => (sim.coins || []).reduce((n, c) => n + (c.big && c.taken ? 1 : 0), 0);

// Each step (mission update): pressure follows the BIG COINS held; ten
// open the gate.
export function updateCoinRush(sim) {
  const r = sim.rush;
  if (!r) return;
  const n = bigTaken(sim);
  // A line under the card for what just happened.
  if (n > (r.got || 0)) {
    r.got = n;
    r.note = { text: n >= RUSH.need ? `BIG COIN ${n}/${RUSH_TOTAL}` : `BIG COIN ${n}/${RUSH.need}`, at: sim.elapsed };
  }
  for (const t of sim.carriers || []) if (t.state === "wrecked" && !t.noted) {
    t.noted = true;
    r.note = { text: "코인 차량 파괴!", at: sim.elapsed };
  }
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
      // Barricades (only while the gate is still shut: openEscape clears them).
      sim.barricadeTimes = RUSH.barricades.map((s) => Math.round((sim.elapsed + s) * 100) / 100);
    }
    if (level < 3) r.note = { text: level === 1 ? "경찰 증원!" : "보스 트럭 출동 · 도로 통제!", at: sim.elapsed };
    sim.events.push({ id: ++sim.eventId, type: "rushLevel", level, time: sim.elapsed });
    if (sim.events.length > 64) sim.events.shift();
  }
  if (n >= RUSH.need && sim.escape.phase === "locked") {
    sim.openEscape();
    sim.barricadeTimes = [];
    r.escapeAt = sim.elapsed;
    sim.mission.status = "escape";
  }
}

// The arrow: before the gate, the nearest BIG COIN lying free, else the
// nearest van still carrying; after it, the gate.
export function rushGuide(sim) {
  const p = sim.player;
  if (sim.escape.phase === "open") {
    const e = sim.escape.exit;
    return { x: e.anchor.x + e.dx * 16, z: e.anchor.z + e.dz * 16, name: e.name, only: true };
  }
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
// 10 each), plus, on a clean escape, a clear bonus and 5 a second left.
export const RUSH_SCORE = Object.freeze({ clear: 300, perSecond: 5 });
export function rushScore(sim) {
  const base = sim.runCoins || 0;
  if (sim.result !== "success") return base;
  const left = Math.max(0, (sim.mission?.definition?.timeLimit || 0) - (sim.mission?.completedAt ?? sim.elapsed));
  return base + RUSH_SCORE.clear + Math.ceil(left) * RUSH_SCORE.perSecond;
}
