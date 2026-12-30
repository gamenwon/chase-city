// Pure helpers for the 11th-round CHAOS measurement (scripts/gameplay-measure.mjs
// collects, scripts/chaos-r11-report.mjs summarises). No game imports: the
// same helpers read the R9/R10 90 s CHAOS and the R11 open run.
//
// Unit tests: tests/r11-metrics.test.js.

// ------------------------------------------------------------ statistics ----
export const mean = (a) => (a.length ? a.reduce((x, v) => x + v, 0) / a.length : null);
export function median(a) {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
// Linear-interpolated quantile (q in 0..1).
export function quantile(a, q) {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y), i = (s.length - 1) * q, lo = Math.floor(i), hi = Math.ceil(i);
  return s[lo] + (s[hi] - s[lo]) * (i - lo);
}
// 95 % Wilson interval of k successes in n.
export function wilson(k, n, z = 1.96) {
  if (!n) return [0, 0];
  const p = k / n, den = 1 + (z * z) / n, c = (p + (z * z) / (2 * n)) / den, h = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / den;
  return [Math.max(0, c - h), Math.min(1, c + h)];
}
// Mean with a normal-approximation 95 % interval.
export function meanCI(a, z = 1.96) {
  if (!a.length) return { mean: null, lo: null, hi: null, n: 0 };
  const m = mean(a);
  if (a.length < 2) return { mean: m, lo: m, hi: m, n: a.length };
  const sd = Math.sqrt(a.reduce((x, v) => x + (v - m) ** 2, 0) / (a.length - 1));
  const h = (z * sd) / Math.sqrt(a.length);
  return { mean: m, lo: m - h, hi: m + h, n: a.length };
}
// Seeded LCG for the bootstrap (deterministic reports).
function lcg(seed) {
  let n = seed >>> 0 || 1;
  return () => ((n = (Math.imul(n, 1664525) + 1013904223) >>> 0), n / 4294967296);
}
// Percentile-bootstrap 95 % interval of a statistic (default: the median).
export function bootstrapCI(a, stat = median, { reps = 1000, seed = 7 } = {}) {
  if (!a.length) return { value: null, lo: null, hi: null };
  const r = lcg(seed), out = [];
  for (let k = 0; k < reps; k++) {
    const b = new Array(a.length);
    for (let i = 0; i < a.length; i++) b[i] = a[Math.floor(r() * a.length)];
    out.push(stat(b));
  }
  return { value: stat(a), lo: quantile(out, 0.025), hi: quantile(out, 0.975) };
}
// Pooled rate: sum(num) / sum(minutes) with a run-level bootstrap interval
// (runs are the unit; a long run weighs more, as in gameplay-report.mjs).
export function pooledRate(rows, num, minutes, { reps = 1000, seed = 11 } = {}) {
  const pairs = rows.map((r) => [num(r) || 0, minutes(r) || 0]);
  const rate = (p) => { const m = p.reduce((x, v) => x + v[1], 0); return m > 0 ? p.reduce((x, v) => x + v[0], 0) / m : null; };
  if (!pairs.length) return { value: null, lo: null, hi: null };
  const r = lcg(seed), out = [];
  for (let k = 0; k < reps; k++) {
    const b = new Array(pairs.length);
    for (let i = 0; i < pairs.length; i++) b[i] = pairs[Math.floor(r() * pairs.length)];
    const v = rate(b);
    if (v != null) out.push(v);
  }
  return { value: rate(pairs), lo: quantile(out, 0.025), hi: quantile(out, 0.975) };
}
// Histogram over edges [e0, e1, ..., en]: counts per [e(i), e(i+1)); the
// last bin also takes values >= en ("en+").
export function histogram(values, edges) {
  const bins = edges.map((e, i) => ({ from: e, to: edges[i + 1] ?? null, n: 0 }));
  for (const v of values) {
    let k = bins.length - 1;
    for (let i = 0; i < edges.length - 1; i++) if (v >= edges[i] && v < edges[i + 1]) { k = i; break; }
    if (v < edges[0]) k = 0;
    bins[k].n++;
  }
  return bins;
}

// -------------------------------------------------------------- outcomes ----
// How a CHAOS run ended, the same words for both designs:
//   escaped  R11: drove through the escape gate (chaosRun.escapedAt)
//   clear    R9/R10: survived the 90 s clock (result "success", no gate)
//   busted / wrecked
//   capped   the harness cap ended a run that was still going
export const OUTCOMES = ["escaped", "clear", "busted", "wrecked", "capped", "other"];
export function classifyOutcome({ result, escapedAt = null, open = false, payoutOutcome = null } = {}) {
  if (escapedAt != null || payoutOutcome === "escaped") return "escaped";
  if (result === "success") return open ? "escaped" : "clear";
  if (result === "arrested") return "busted";
  if (result === "destroyed") return "wrecked";
  if (!result || result === "cut") return "capped";
  return "other";
}

// -------------------------------------------------------------- wanted -----
// Frame samples -> one record per 10 s bin: level at the bin's end, its max
// and time-weighted mean, the heat at the end.
export function createWantedTrack(binS = 10) {
  const t = { bins: [], changes: [], drops: 0, rises: 0, firstAt: {}, cur: null, binEnd: binS, acc: 0, w: 0, max: 0, binS };
  return t;
}
export function trackWanted(t, time, level, dt, heat = null) {
  if (level == null) return;
  if (t.cur == null) { t.cur = level; t.firstAt[level] ??= Math.round(time * 100) / 100; }
  else if (level !== t.cur) {
    t.changes.push({ at: Math.round(time * 100) / 100, from: t.cur, to: level });
    if (level < t.cur) t.drops++;
    else t.rises++;
    for (let k = t.cur + 1; k <= level; k++) t.firstAt[k] ??= Math.round(time * 100) / 100;
    t.cur = level;
  }
  t.acc += level * dt; t.w += dt; t.max = Math.max(t.max, level);
  if (time + 1e-7 >= t.binEnd) {
    t.bins.push({ t: Math.round(t.binEnd), lvl: level, max: t.max, mean: t.w ? Math.round((t.acc / t.w) * 100) / 100 : level, heat: heat == null ? null : Math.round(heat * 10) / 10 });
    t.binEnd += t.binS; t.acc = 0; t.w = 0; t.max = level;
  }
}
// Level drops from a level-change log [{at, level}] (the shared interface's
// chaosRun.wanted.log) - the release moments.
export function levelDrops(log = []) {
  const out = [];
  for (let i = 1; i < log.length; i++) if (log[i].level < log[i - 1].level) out.push({ at: log[i].at, from: log[i - 1].level, to: log[i].level });
  return out;
}

// ------------------------------------------------------------- policies ----
// The open-run bot policies (what to do this frame, not how to drive):
//   escape  go for the gate as soon as it is open
//   greedy  keep destroying after it opens until WANTED >= greedyLevel, HP
//           under greedyHp, or greedyBudget s after the opening; then go
//   stay    never go (the harness cap ends the run: "capped")
//   pump    exploit probe (a): once open, drive to the gate and stay near it
//           (roam within pumpRadius) until WANTED >= pumpLevel or HP low or
//           pumpBudget s; then cross - the most heat for the least exposure
//   pumphold  as pump, but once WANTED >= pumpLevel it waits near the gate
//           until that level was held pumpHold s (the paying level is the
//           lowest held over the game's hold window), then crosses
//   farm    exploit probe (b): roam a small area around the start
//           (farmRadius) never escaping until farmBudget s, then go if open
//   idle    exploit probe (c): no input at all, never escape
// Returns { action: 'escape' | 'roam' | 'local', center: 'gate'|'start'|null }.
export const POLICY_DEFAULTS = Object.freeze({ greedyLevel: 4, greedyHp: 0.35, greedyBudget: 60, pumpLevel: 5, pumpBudget: 90, pumpRadius: 70, pumpHold: 17, farmRadius: 90, farmBudget: 240 });
export const POLICIES = ["escape", "greedy", "stay", "pump", "pumphold", "farm", "idle"];
// (highSince: since when WANTED has stayed >= pumpLevel, or null.)
export function policyDecision(policy, { gateOpen, gateAt = null, elapsed, level = 1, hpShare = 1, committed = false, highSince = null }, P = POLICY_DEFAULTS) {
  if (committed && gateOpen) return { action: "escape", center: null };
  switch (policy) {
    case "escape":
      return gateOpen ? { action: "escape", center: null } : { action: "roam", center: null };
    case "greedy":
      if (!gateOpen) return { action: "roam", center: null };
      if (level >= P.greedyLevel || hpShare < P.greedyHp || elapsed - gateAt >= P.greedyBudget) return { action: "escape", center: null };
      return { action: "roam", center: null };
    case "pump":
      if (!gateOpen) return { action: "roam", center: null };
      if (level >= P.pumpLevel || hpShare < P.greedyHp || elapsed - gateAt >= P.pumpBudget) return { action: "escape", center: null };
      return { action: "local", center: "gate", radius: P.pumpRadius };
    case "pumphold":
      if (!gateOpen) return { action: "roam", center: null };
      if ((highSince != null && elapsed - highSince >= P.pumpHold) || hpShare < P.greedyHp || elapsed - gateAt >= P.pumpBudget + P.pumpHold) return { action: "escape", center: null };
      return { action: "local", center: "gate", radius: P.pumpRadius };
    case "farm":
      if (elapsed >= P.farmBudget && gateOpen) return { action: "escape", center: null };
      return { action: "local", center: "start", radius: P.farmRadius };
    case "idle":
      return { action: "idle", center: null };
    case "stay":
    default:
      return { action: "roam", center: null };
  }
}
// The policy named in a bot kind ("smart+noitem+greedy" -> greedy; none -> null).
export function policyOf(kind) {
  const parts = String(kind).split("+");
  if (parts[0] === "idle") return "idle";
  return parts.slice(1).find((f) => POLICIES.includes(f)) || null;
}

// ---------------------------------------------------------------- items ----
// Item grants by source: R11 itemLog [{at, item, source}] when there is one,
// else the harness' own event-derived log (R9/R10: 'supply' or 'pickup').
export function itemSources(log = []) {
  const by = {};
  for (const e of log) by[e.source || "unknown"] = (by[e.source || "unknown"] || 0) + (e.amount || 1);
  return by;
}

// -------------------------------------------------------------- payout -----
// The escape's paying level, re-derived from the level-change log
// [{at, level}]: the lowest level held over the last `hold` s before `now`
// (the R11 rule; an independent copy so the measurement checks the game).
export function heldLevelFromLog(log, now, hold) {
  if (!log?.length) return null;
  let lv = log[0].level;
  for (const e of log) if (e.at <= now - hold + 1e-9) lv = e.level;
  for (const e of log) if (e.at > now - hold + 1e-9 && e.at <= now + 1e-9) lv = Math.min(lv, e.level);
  return lv;
}
// Invariants of the run's reward breakdown (docs/v2.0-r11-interface.md:
// chaosRun.payout = { outcome, base, level, multiplier, bonus, share, kept,
// total }):
//   coins finite, >= 0, integers; total = kept + bonus; base = the run's
//   coins (runCoins, when given); the outcome agrees with the run's end;
//   escaped: kept = base, multiplier = multipliers[level - 1], and with the
//            game's rule (PAYOUT: bonusBase, escape) bonus =
//            round(min(base, bonusBase) x (m - 1)) + escape; level = the
//            held level re-derived from the log (`heldLevel`, when given);
//   busted / wrecked: bonus 0, kept <= base, kept = round(base x share).
// `paid` (optional) is what the wallet got; it must equal total.
export const MULTS = Object.freeze([1, 1.2, 1.5, 2, 3]);
export function payoutViolations(p, { outcome = null, paid = null, runCoins = null, rule = null, heldLevel = null } = {}) {
  const v = [];
  if (!p) return ["no payout"];
  for (const k of ["base", "bonus", "kept", "total"]) {
    if (!Number.isFinite(p[k])) v.push(`${k} not a number`);
    else if (p[k] < 0) v.push(`${k} < 0`);
    else if (Math.round(p[k]) !== p[k]) v.push(`${k} not an integer`);
  }
  if (v.length) return v;
  const mults = rule?.multipliers || MULTS;
  if (p.total !== p.kept + p.bonus) v.push(`total ${p.total} != kept ${p.kept} + bonus ${p.bonus}`);
  if (runCoins != null && p.base !== runCoins) v.push(`base ${p.base} != run coins ${runCoins}`);
  const esc = p.outcome === "escaped";
  if (outcome && (outcome === "escaped") !== esc) v.push(`outcome ${p.outcome} vs run ${outcome}`);
  if (esc) {
    if (p.kept !== p.base) v.push(`escaped: kept ${p.kept} != base ${p.base}`);
    if (p.level != null && p.multiplier !== mults[p.level - 1]) v.push(`multiplier ${p.multiplier} != level ${p.level} -> ${mults[p.level - 1]}`);
    else if (!mults.includes(p.multiplier)) v.push(`multiplier ${p.multiplier} not in ${mults.join("/")}`);
    if (heldLevel != null && p.level != null && p.level !== heldLevel) v.push(`level ${p.level} != held level ${heldLevel}`);
    if (rule && Number.isFinite(rule.bonusBase)) {
      const want = Math.round(Math.min(p.base, rule.bonusBase) * (p.multiplier - 1)) + (rule.escape || 0);
      if (p.bonus !== want) v.push(`bonus ${p.bonus} != ${want}`);
    }
  } else {
    if (p.bonus !== 0) v.push(`not escaped but bonus ${p.bonus}`);
    if (p.kept > p.base) v.push(`kept ${p.kept} > base ${p.base}`);
    const share = p.share ?? rule?.share;
    if (Number.isFinite(share) && p.kept !== Math.round(p.base * share)) v.push(`kept ${p.kept} != round(base x ${share})`);
  }
  if (paid != null && paid !== p.total) v.push(`paid ${paid} != total ${p.total}`);
  return v;
}
