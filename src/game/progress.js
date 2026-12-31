// V2.0 player progress: game credits, mission records, cars.
//
// Game credits are an in-game currency only. They are NOT point-app points:
// nothing here pays out, converts or reports points. If the app ever grants
// points for play, that must be a separate, server-verified path; this file
// must not be used for it.
//
// Stored in the browser (localStorage) as one versioned JSON object. Storage
// can be missing or blocked (private mode, previews): every read and write is
// guarded, and the game then simply keeps progress for the session.

import { MODE_IDS, TROPHIES, TROPHY_REWARDS, trophiesFor, mapCompletion } from "./modes.js";
import { DEV_CONFIG } from "./dev-config.js";

const KEY = "chase-city-progress";
// Developer mode (?dev) keeps its own save under this key: what the
// developer test panel grants, unlocks or resets never reaches the
// player's own save (KEY), and normal play never reads this one.
export const PROGRESS_KEY = KEY;
export const DEV_PROGRESS_KEY = "chase-city-dev-progress";
export const PROGRESS_VERSION = 1;

export function emptyProgress() {
  return {
    version: PROGRESS_VERSION,
    credits: 0,
    missions: {}, // id -> { plays, clears, bestTime }
    vehicles: { owned: ["starter"], selected: "starter" },
    lastMission: null,
    lastMap: null,
    // Run ids already paid, so a reward is granted once even if the result
    // screen is shown again (last few only).
    paidRuns: [],
    // V2.0 shared modes (fields added within version 1: an older save
    // simply has none yet).
    //   standard  map -> mode -> vehicle -> time of the first clear
    //   trophies  map -> trophy id -> { at, reward } (each awarded once)
    //   chaos     map -> { best, byVehicle: { vehicle: best } }
    standard: {},
    trophies: {},
    chaos: {},
  };
}

function memoryStorage() {
  const data = new Map();
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, String(v)),
  };
}

export class Progress {
  constructor(storage, key = KEY) {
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
  }
  load() {
    try {
      const raw = this.storage.getItem(this.key);
      const saved = raw ? JSON.parse(raw) : null;
      if (saved?.version === PROGRESS_VERSION) {
        const out = { ...emptyProgress(), ...saved };
        for (const k of ["standard", "trophies", "chaos"]) if (!out[k] || typeof out[k] !== "object") out[k] = {};
        // (A damaged save - a field null or of the wrong type - must not
        // stop the game from starting: that field starts over, the rest is
        // kept. Credits are a plain, finite, non-negative number.)
        if (!out.missions || typeof out.missions !== "object" || Array.isArray(out.missions)) out.missions = {};
        if (!out.vehicles || typeof out.vehicles !== "object" || Array.isArray(out.vehicles)) out.vehicles = emptyProgress().vehicles;
        if (!Array.isArray(out.paidRuns)) out.paidRuns = [];
        const credits = typeof out.credits === "string" && out.credits.trim() !== "" ? Number(out.credits) : out.credits;
        out.credits = typeof credits === "number" && Number.isFinite(credits) && credits > 0 ? credits : 0;
        return out;
      }
    } catch {}
    return emptyProgress();
  }
  save() {
    try {
      this.storage.setItem(this.key, JSON.stringify(this.data));
    } catch {}
  }
  // 10th round (continuous play): the game open in two tabs at once. Each
  // tab kept the save it loaded and wrote all of it back on every change,
  // so the last tab to write erased what the other had earned or bought
  // since (credits, cars, items). Every change is saved at once, so the
  // save in storage is always the newest state of whichever tab wrote
  // last: when another tab writes it, this tab takes it over (the browser's
  // "storage" event, sent to the OTHER tabs of the same site) and goes on
  // from there. onExternalChange (optional) is told, e.g. to redraw the
  // wallet. (Storage events arrive a moment later: two tabs writing within
  // the same few milliseconds can still lose one write.)
  watch(target = globalThis) {
    if (this.watching || typeof target?.addEventListener !== "function") return false;
    this.watching = (e) => {
      // (key null: the other tab cleared all storage.)
      if (e.key != null && e.key !== this.key) return;
      if (e.storageArea && e.storageArea !== this.storage) return;
      this.data = this.load();
      this.onExternalChange?.();
    };
    target.addEventListener("storage", this.watching);
    return true;
  }
  get credits() {
    return this.data.credits;
  }
  get selectedVehicle() {
    return this.data.vehicles.selected;
  }
  // The car to play (ownership is the shop's: economy.js; the caller
  // checks it).
  selectVehicle(id) {
    this.data.vehicles.selected = id;
    this.save();
  }
  // The main-stage map last chosen (map management).
  setLastMap(id) {
    this.data.lastMap = id;
    this.save();
  }
  setLastMission(id) {
    this.data.lastMission = id;
    this.save();
  }
  // Record a finished run and pay its credits once. `runKey` identifies the
  // run (e.g. "<session>:<runNumber>"); a second call for the same run with
  // the same `part` adds nothing. `part` lets one run pay twice on purpose
  // (base reward, then the ad double) without paying either twice.
  pay(runKey, part, amount) {
    const key = `${runKey}:${part}`;
    if (!(amount > 0) || this.data.paidRuns.includes(key)) return 0;
    this.data.paidRuns.push(key);
    if (this.data.paidRuns.length > 20) this.data.paidRuns.shift();
    this.data.credits += amount;
    this.save();
    return amount;
  }
  // `repeat`: the same run ending again after a continue (counts the
  // clear, not another play).
  recordRun(missionId, { success, time, repeat = false }) {
    const r = (this.data.missions[missionId] ||= {
      plays: 0,
      clears: 0,
      bestTime: null,
    });
    if (!repeat) r.plays++;
    if (success) {
      r.clears++;
      if (r.bestTime === null || time < r.bestTime) r.bestTime = time;
    }
    this.save();
    return r;
  }
  // CITY CHAOS personal best (score, and the run it came from). Returns
  // the previous best (0 if none).
  recordScore(missionId, score, extra = {}) {
    const r = (this.data.missions[missionId] ||= { plays: 0, clears: 0, bestTime: null });
    const previous = r.bestScore || 0;
    if (score > previous) Object.assign(r, { bestScore: score, best: { ...extra, score } });
    this.save();
    return previous;
  }
  // COIN RUSH: per-vehicle records (plays, clears, best score, best clear
  // time, the run the best score came from). Returns the record as it was
  // before this run ({bestScore: 0} if none).
  // (repeat: the same run again, after a continue: not another play.)
  recordVehicleRun(missionId, vehicleId, { success, score, bigCoins, time, repeat = false }) {
    const m = (this.data.missions[missionId] ||= { plays: 0, clears: 0, bestTime: null });
    const by = (m.byVehicle ||= {});
    const r = (by[vehicleId] ||= { plays: 0, clears: 0, bestScore: 0, bestTime: null, best: null });
    const before = { ...r };
    if (!repeat) r.plays++;
    if (success) {
      r.clears++;
      if (r.bestTime === null || time < r.bestTime) r.bestTime = time;
    }
    if (score > r.bestScore) Object.assign(r, { bestScore: score, best: { score, bigCoins, success: !!success, time: success ? time : null } });
    this.save();
    return before;
  }
  vehicleRecord(missionId, vehicleId) {
    return this.data.missions[missionId]?.byVehicle?.[vehicleId] || null;
  }
  missionRecord(missionId) {
    return this.data.missions[missionId] || null;
  }

  // ---- shared modes: completions, trophies, CHAOS MODE unlock ----
  // A standard mode cleared on a map with a car. Returns the trophies this
  // clear newly earned (each trophy is awarded once, ever).
  recordStandard(mapId, mode, vehicleId, at = Date.now()) {
    if (!MODE_IDS.includes(mode) || !mapId || !vehicleId) return { first: false, trophies: [] };
    const m = (this.data.standard[mapId] ||= {});
    const v = (m[mode] ||= {});
    const first = v[vehicleId] == null;
    if (first) v[vehicleId] = at;
    const held = (this.data.trophies[mapId] ||= {});
    const earned = trophiesFor(m).filter((id) => !held[id]);
    for (const id of earned) held[id] = { at, reward: { ...TROPHY_REWARDS[id], paid: false } };
    this.save();
    return { first, trophies: earned };
  }
  standardStatus(mapId) {
    const m = this.data.standard[mapId] || {};
    const c = mapCompletion(m);
    const held = this.data.trophies[mapId] || {};
    return {
      ...c,
      cleared: Object.fromEntries(MODE_IDS.map((k) => [k, Object.keys(m[k] || {})])),
      trophies: TROPHIES.map((t) => ({ id: t.id, label: t.label, earned: !!held[t.id], at: held[t.id]?.at ?? null })),
      chaosUnlocked: this.chaosUnlocked(mapId),
    };
  }
  // GOLD on that map (or the developer override) opens CHAOS MODE there.
  chaosUnlocked(mapId) {
    if (DEV_CONFIG.unlockChaos) return true;
    return !!this.data.trophies[mapId]?.gold;
  }
  // Trophies whose future reward has not been paid (the hook a later shop
  // or points version reads; nothing pays them now).
  pendingTrophyRewards() {
    const out = [];
    for (const [map, held] of Object.entries(this.data.trophies)) for (const [id, t] of Object.entries(held)) if (!t.reward?.paid) out.push({ map, trophy: id, reward: t.reward });
    return out;
  }
  // CHAOS MODE personal bests, per map and per map + car. Returns the
  // bests before this run.
  recordChaos(mapId, vehicleId, run) {
    const m = (this.data.chaos[mapId] ||= { plays: 0, best: null, byVehicle: {} });
    if (!m.byVehicle || typeof m.byVehicle !== "object") m.byVehicle = {};
    if (!Number.isFinite(m.plays)) m.plays = 0;
    const before = { map: m.best ? { ...m.best } : null, vehicle: m.byVehicle[vehicleId] ? { ...m.byVehicle[vehicleId] } : null };
    m.plays++;
    const keep = { score: run.score, time: run.time, missions: run.missions, combo: run.combo, police: run.police, buildings: run.buildings, vehicle: vehicleId };
    // (9th round: a CHAOS CLEAR run says so; older records have no field.)
    if (run.cleared) keep.cleared = true;
    if (run.cleared) m.clears = (Number.isFinite(m.clears) ? m.clears : 0) + 1;
    // (11th round: an ESCAPE from the open run says so too.)
    if (run.escaped) keep.escaped = true;
    if (run.escaped) m.escapes = (Number.isFinite(m.escapes) ? m.escapes : 0) + 1;
    if (!m.best || run.score > m.best.score) m.best = keep;
    const v = m.byVehicle[vehicleId];
    if (!v || run.score > v.score) m.byVehicle[vehicleId] = keep;
    // 12th round: RECORDS, each its own best (not the best run's fields):
    // destruction score, combo, the highest WANTED escaped at (its
    // multiplier level; 0 = never escaped) - on this map and with this car
    // on this map. `before.records` lets the result screen say which were
    // beaten.
    if (!m.records || typeof m.records !== "object" || Array.isArray(m.records)) m.records = {};
    if (!m.vehicleRecords || typeof m.vehicleRecords !== "object" || Array.isArray(m.vehicleRecords)) m.vehicleRecords = {};
    before.records = { map: { ...m.records }, vehicle: { ...(m.vehicleRecords[vehicleId] || {}) } };
    const fold = (r) => {
      const out = { ...(r && typeof r === "object" ? r : {}) };
      const up = (k, val) => {
        if (Number.isFinite(val) && val > 0 && !(Number.isFinite(out[k]) && out[k] >= val)) out[k] = val;
      };
      up("score", run.score);
      up("combo", run.combo);
      if (run.escaped) up("escapeLevel", run.escapeLevel);
      return out;
    };
    m.records = fold(m.records);
    m.vehicleRecords[vehicleId] = fold(m.vehicleRecords[vehicleId]);
    this.save();
    return before;
  }
  // 12th round: the records - on one map (and with one car there), or a
  // car's best over every map (mapId null).
  chaosRecords(mapId, vehicleId = null) {
    const pick = (m) => (vehicleId ? m?.vehicleRecords?.[vehicleId] : m?.records) || null;
    if (mapId) return pick(this.data.chaos[mapId]);
    const out = {};
    for (const m of Object.values(this.data.chaos || {})) {
      const r = pick(m);
      if (!r) continue;
      for (const k of ["score", "combo", "escapeLevel"]) if (Number.isFinite(r[k]) && !(out[k] >= r[k])) out[k] = r[k];
    }
    return Object.keys(out).length ? out : null;
  }
  chaosRecord(mapId, vehicleId = null) {
    const m = this.data.chaos[mapId];
    if (!m) return null;
    return vehicleId ? m.byVehicle?.[vehicleId] || null : m.best || null;
  }
}
