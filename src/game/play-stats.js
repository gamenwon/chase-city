// 10th round: local play statistics (playtest export).
//
// What the game already knows about each run it played - mode, map, car,
// how it ended, how long it took, coins by source, hits, destruction,
// items used, the CHAOS police level - kept ON THIS DEVICE ONLY, so a
// playtester can hand the numbers over (developer panel: JSON copy / CSV
// download). Nothing here sends anything anywhere: no network call, no
// external service, no personal data, no device fingerprint (only the
// coarse "mobile" / "desktop" profile the game already picks its budget
// by). The player's progress save (chase-city-progress v1) is never read
// or written here: this is a key of its own.
//
// Storage: one versioned JSON object under STATS_KEY.
//   runs      the last MAX_RUNS runs (a ring: the oldest drops off)
//   totals    "mode|map|car" -> lifetime counters that survive the ring
//   sessions  the last MAX_SESSIONS page sessions (runs, retries, streak)
// A missing, damaged or foreign value never stops the game: load()
// sanitises field by field (like progress.js) and starts over what it
// cannot read. Written once per run end (never per frame).

export const STATS_KEY = "chase-city-stats";
export const STATS_VERSION = 1;
export const MAX_RUNS = 500;
export const MAX_SESSIONS = 50;
// How a run ended (the measurement harness's names for the game's own
// results, plus the ways a person leaves a run).
export const RESULTS = Object.freeze(["clear", "timeout", "busted", "wrecked", "quit", "restart", "closed"]);
const SIM_RESULT = { success: "clear", timeout: "timeout", arrested: "busted", destroyed: "wrecked" };
export const resultOf = (simResult) => SIM_RESULT[simResult] || null;
const COIN_KEYS = ["total", "run", "reward", "picked", "destruction", "chain", "city", "survival"];
const PROP_KINDS = new Set(["trash", "sign", "lamp", "tree"]);
const COUNT_KEYS = ["collisions", "destroyed", "explosions", "chains", "policeDestroyed", "itemsUsed"];

export function emptyStats() {
  return { version: STATS_VERSION, runs: [], totals: {}, sessions: [] };
}

const str = (v, max = 40) => (typeof v === "string" && v ? v.slice(0, max) : null);
const num = (v, { min = 0, max = 1e9, digits = 0 } = {}) => {
  if (typeof v !== "number" || !Number.isFinite(v)) return null;
  const f = 10 ** digits;
  return Math.round(Math.min(max, Math.max(min, v)) * f) / f;
};
const int = (v, max = 1e9) => num(v, { max }) ?? 0;

// One run row as stored (every field checked; an unreadable row -> null).
export function sanitizeRow(r) {
  if (!r || typeof r !== "object" || Array.isArray(r)) return null;
  const id = str(r.id, 60), mission = str(r.mission), result = RESULTS.includes(r.result) ? r.result : null;
  const dur = num(r.dur, { max: 86400, digits: 1 });
  if (!id || !mission || !result || dur == null) return null;
  const coins = {};
  for (const k of COIN_KEYS) coins[k] = int(r.coins?.[k]);
  const items = {};
  if (r.items && typeof r.items === "object" && !Array.isArray(r.items))
    for (const [k, v] of Object.entries(r.items).slice(0, 8)) if (str(k, 20)) items[k.slice(0, 20)] = int(v, 1e4);
  const row = {
    id,
    at: str(r.at, 30),
    build: str(r.build, 20),
    session: str(r.session, 20),
    dev: r.dev === true,
    device: r.device === "mobile" || r.device === "desktop" ? r.device : null,
    mode: str(r.mode) || mission,
    mission,
    map: str(r.map),
    car: str(r.car),
    result,
    dur,
    timeLimit: num(r.timeLimit, { max: 86400 }),
    continued: r.continued === true,
    score: num(r.score),
    coins,
    items,
    police: num(r.police, { max: 99 }),
    streak: Math.max(1, int(r.streak, 1e6)),
  };
  for (const k of COUNT_KEYS) row[k] = int(r[k]);
  // (11th round CHAOS open run: only on rows that have them.)
  if (r.outcome !== undefined || r.payout !== undefined) {
    row.outcome = ["escaped", "busted", "wrecked", "clear"].includes(r.outcome) ? r.outcome : null;
    row.wantedPeak = num(r.wantedPeak, { max: 5 });
    row.wantedLevel = num(r.wantedLevel, { max: 5 });
    row.multiplier = num(r.multiplier, { max: 10, digits: 2 });
    row.gateAt = num(r.gateAt, { max: 86400, digits: 1 });
    row.escapeAt = num(r.escapeAt, { max: 86400, digits: 1 });
    row.payout = num(r.payout);
    row.kept = num(r.kept);
    row.bonus = num(r.bonus);
    const src = r.itemSources && typeof r.itemSources === "object" ? r.itemSources : {};
    row.itemSources = { pickup: int(src.pickup, 1e4), destruction: int(src.destruction, 1e4), supply: int(src.supply, 1e4) };
  }
  return row;
}

function sanitizeTotals(t) {
  const out = {};
  if (!t || typeof t !== "object" || Array.isArray(t)) return out;
  for (const [k, v] of Object.entries(t)) {
    if (typeof k !== "string" || k.length > 80 || !v || typeof v !== "object") continue;
    out[k] = { runs: int(v.runs), clears: int(v.clears), seconds: num(v.seconds, { max: 1e9, digits: 1 }) ?? 0, coins: int(v.coins) };
  }
  return out;
}

function sanitizeSession(s) {
  if (!s || typeof s !== "object" || !str(s.id, 20)) return null;
  return { id: s.id.slice(0, 20), at: str(s.at, 30), dev: s.dev === true, device: s.device === "mobile" || s.device === "desktop" ? s.device : null, build: str(s.build, 20), runs: int(s.runs), retries: int(s.retries), maxStreak: int(s.maxStreak) };
}

// Any value -> a valid stats object (what can be read is kept).
export function sanitizeStats(saved) {
  const out = emptyStats();
  if (!saved || typeof saved !== "object" || saved.version !== STATS_VERSION) return out;
  if (Array.isArray(saved.runs)) out.runs = saved.runs.map(sanitizeRow).filter(Boolean).slice(-MAX_RUNS);
  out.totals = sanitizeTotals(saved.totals);
  if (Array.isArray(saved.sessions)) out.sessions = saved.sessions.map(sanitizeSession).filter(Boolean).slice(-MAX_SESSIONS);
  return out;
}

const groupKey = (r) => `${r.mode}|${r.map || "-"}|${r.car || "-"}`;
const streakKey = (r) => `${r.mission}|${r.map || "-"}|${r.car || "-"}`;
// A run a person ended on purpose (restart / quit / closed) is a play but
// not an attempt that could clear.
const finished = (r) => ["clear", "timeout", "busted", "wrecked"].includes(r.result);

function memoryStorage() {
  const data = new Map();
  return { getItem: (k) => (data.has(k) ? data.get(k) : null), setItem: (k, v) => data.set(k, String(v)), removeItem: (k) => data.delete(k) };
}

export class PlayStats {
  constructor(storage, key = STATS_KEY) {
    this.key = key;
    this.storage = storage;
    if (!this.storage)
      try {
        this.storage = globalThis.localStorage;
        this.storage.getItem(this.key);
      } catch {
        this.storage = null;
      }
    this.storage ||= memoryStorage();
    this.data = this.load();
    this.session = null;
  }
  load() {
    try {
      const raw = this.storage.getItem(this.key);
      return sanitizeStats(raw ? JSON.parse(raw) : null);
    } catch {
      return emptyStats();
    }
  }
  save() {
    try {
      this.storage.setItem(this.key, JSON.stringify(this.data));
      return true;
    } catch {
      // (Storage full: keep the newer half of the runs and try once more;
      // the game goes on either way.)
      try {
        this.data.runs = this.data.runs.slice(-Math.floor(MAX_RUNS / 2));
        this.storage.setItem(this.key, JSON.stringify(this.data));
        return true;
      } catch {
        return false;
      }
    }
  }
  // This page session (written with its first run, so opening the page
  // and leaving adds nothing).
  beginSession(id, { dev = false, device = null, build = null, at = new Date().toISOString() } = {}) {
    this.session = sanitizeSession({ id, at, dev, device, build, runs: 0, retries: 0, maxStreak: 0 });
    return this.session;
  }
  // Add one run, or replace the row with the same id (the same run ending
  // again after a continue, or a provisional "closed" row once it ends).
  record(input) {
    const row = sanitizeRow({ ...input, session: input.session ?? this.session?.id, dev: input.dev ?? this.session?.dev, device: input.device ?? this.session?.device, build: input.build ?? this.session?.build });
    if (!row) return null;
    const runs = this.data.runs;
    const k = runs.findIndex((r) => r.id === row.id);
    const old = k >= 0 ? runs[k] : null;
    if (old) {
      row.streak = old.streak;
      row.at = old.at;
      this.addTotals(old, -1);
      runs[k] = row;
    } else {
      // (Runs in a row of the same mission, map and car in this session.)
      const prev = runs[runs.length - 1];
      row.streak = prev && prev.session === row.session && streakKey(prev) === streakKey(row) ? prev.streak + 1 : 1;
      runs.push(row);
      if (runs.length > MAX_RUNS) runs.splice(0, runs.length - MAX_RUNS);
      this.countSession(row);
    }
    this.addTotals(row, 1);
    this.save();
    return row;
  }
  addTotals(row, sign) {
    const t = (this.data.totals[groupKey(row)] ||= { runs: 0, clears: 0, seconds: 0, coins: 0 });
    t.runs = Math.max(0, t.runs + sign);
    t.clears = Math.max(0, t.clears + sign * (row.result === "clear" ? 1 : 0));
    t.seconds = Math.max(0, Math.round((t.seconds + sign * row.dur) * 10) / 10);
    t.coins = Math.max(0, t.coins + sign * row.coins.total);
  }
  countSession(row) {
    if (!this.session || row.session !== this.session.id) return;
    const s = this.session;
    s.runs++;
    if (row.streak > 1) s.retries++;
    s.maxStreak = Math.max(s.maxStreak, row.streak);
    const list = this.data.sessions;
    const k = list.findIndex((x) => x.id === s.id);
    if (k >= 0) list[k] = { ...s };
    else list.push({ ...s });
    if (list.length > MAX_SESSIONS) list.splice(0, list.length - MAX_SESSIONS);
  }
  clear() {
    this.data = emptyStats();
    if (this.session) Object.assign(this.session, { runs: 0, retries: 0, maxStreak: 0 });
    try {
      this.storage.removeItem ? this.storage.removeItem(this.key) : this.storage.setItem(this.key, JSON.stringify(this.data));
    } catch {}
  }
  summary(opts) {
    return summarize(this.data.runs, opts);
  }
  json() {
    return JSON.stringify({ ...this.data, exportedAt: new Date().toISOString(), summary: this.summary() }, null, 1);
  }
  csv() {
    return toCsv(this.data.runs);
  }
}

const median = (list) => {
  if (!list.length) return null;
  const s = [...list].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : Math.round(((s[m - 1] + s[m]) / 2) * 10) / 10;
};

// Per mode x car (all maps together, or per map with byMap): runs, attempts
// that could clear, clear rate, median run time and clear time, coins per
// minute, how runs ended. `dev`: include developer-mode runs (default yes).
export function summarize(runs, { byMap = false, dev = true } = {}) {
  const groups = new Map();
  for (const r of runs) {
    if (!dev && r.dev) continue;
    const key = byMap ? `${r.mode}|${r.map}|${r.car}` : `${r.mode}|${r.car}`;
    let g = groups.get(key);
    if (!g) groups.set(key, (g = { mode: r.mode, map: byMap ? r.map : null, car: r.car, runs: 0, attempts: 0, clears: 0, seconds: 0, coins: 0, times: [], clearTimes: [], ends: {} }));
    g.runs++;
    if (finished(r)) g.attempts++;
    if (r.result === "clear") (g.clears++, g.clearTimes.push(r.dur));
    g.seconds += r.dur;
    // (11th round CHAOS open run: what was actually paid.)
    g.coins += r.payout ?? r.coins.total;
    g.times.push(r.dur);
    g.ends[r.result] = (g.ends[r.result] || 0) + 1;
  }
  return [...groups.values()]
    .map((g) => ({
      mode: g.mode,
      map: g.map,
      car: g.car,
      runs: g.runs,
      attempts: g.attempts,
      clears: g.clears,
      clearRate: g.attempts ? Math.round((1000 * g.clears) / g.attempts) / 10 : null,
      medianTime: median(g.times),
      medianClearTime: median(g.clearTimes),
      coinsPerMin: g.seconds > 0 ? Math.round((10 * g.coins) / (g.seconds / 60)) / 10 : null,
      ends: g.ends,
    }))
    .sort((a, b) => (a.mode + a.car).localeCompare(b.mode + b.car));
}

export const CSV_COLUMNS = ["id", "at", "build", "session", "dev", "device", "mode", "mission", "map", "car", "result", "dur", "timeLimit", "continued", "streak", "score", "police", ...COIN_KEYS.map((k) => `coins.${k}`), ...COUNT_KEYS, "items", "outcome", "wantedPeak", "multiplier", "gateAt", "escapeAt", "payout", "kept", "bonus", "itemSources"];
const cell = (v) => {
  const s = v == null ? "" : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export function toCsv(runs) {
  const lines = [CSV_COLUMNS.join(",")];
  for (const r of runs)
    lines.push(
      CSV_COLUMNS.map((c) => {
        if (c.startsWith("coins.")) return cell(r.coins[c.slice(6)]);
        if (c === "items") return cell(Object.entries(r.items).map(([k, v]) => `${k}:${v}`).join(";"));
        if (c === "itemSources") return cell(r.itemSources ? Object.entries(r.itemSources).map(([k, v]) => `${k}:${v}`).join(";") : "");
        return cell(r[c]);
      }).join(","),
    );
  return lines.join("\r\n") + "\r\n";
}

// A row from the simulation as it is at the run's end (read only: nothing
// in `sim` is changed). `result`: one of RESULTS; `score`: the mode's score
// if it has one (CHAOS / CITY CHAOS score, COIN RUSH score), else null.
export function runRow(sim, { id, result, score = null, mode = null, at = new Date().toISOString() }) {
  const cs = sim.coinStats || {};
  const success = sim.result === "success";
  const run = sim.runCoins || 0, reward = success ? sim.credits || 0 : 0;
  let policeDestroyed = 0;
  for (const k of sim.coinKeys || []) if (typeof k === "string" && k.startsWith("police:")) policeDestroyed++;
  const items = {};
  let itemsUsed = 0;
  for (const [k, v] of Object.entries(sim.items || {})) (items[k] = v?.used || 0), (itemsUsed += v?.used || 0);
  const def = sim.mission?.definition;
  // (Destroyed = what paid coins once + props broken: the measurement
  // harness's definition, scripts/gameplay-measure.mjs.)
  let props = 0;
  for (const [k, v] of Object.entries(sim.tally?.counts || {})) if (PROP_KINDS.has(k)) props += v || 0;
  return {
    id,
    at,
    mode: mode || sim.missionId,
    mission: sim.missionId,
    map: sim.mapId,
    car: sim.vehicleId,
    result,
    dur: sim.elapsed || 0,
    timeLimit: def?.timeLimit != null ? def.timeLimit + (sim.mission.extraTime || 0) : null,
    continued: !!sim.mission?.continued,
    score,
    coins: { total: run + reward, run, reward, picked: cs.pickedValue || 0, destruction: cs.destruction || 0, chain: cs.chain || 0, city: cs.city || 0, survival: cs.survival || 0 },
    collisions: sim.collisions || 0,
    destroyed: (sim.coinKeys?.size || 0) + props,
    explosions: sim.stats?.explosions || 0,
    chains: sim.stats?.chainExplosions || 0,
    policeDestroyed,
    items,
    itemsUsed,
    police: sim.chaos ? sim.chaos.maxLevel ?? null : null,
    // 11th round CHAOS open run (added fields; older rows simply lack them).
    ...r11Fields(sim),
  };
}
function r11Fields(sim) {
  const run = sim.chaosRun;
  if (!run?.open) return {};
  const pay = run.payout, src = { pickup: 0, destruction: 0, supply: 0 };
  for (const e of run.itemLog || []) src[e.source] = (src[e.source] || 0) + 1;
  return {
    outcome: run.outcome || null,
    wantedPeak: run.wanted?.peak ?? null,
    wantedLevel: run.wanted?.level ?? null,
    multiplier: pay?.multiplier ?? null,
    gateAt: run.gate?.openedAt ?? null,
    escapeAt: run.escapedAt ?? null,
    payout: pay?.total ?? null,
    kept: pay?.kept ?? null,
    bonus: pay?.bonus ?? null,
    itemSources: src,
  };
}
