// Report for scripts/gameplay-measure.mjs matrices.
//
//   node scripts/gameplay-report.mjs DIR            -> DIR/report.json, DIR/report.md
//   node scripts/gameplay-report.mjs DIR_A DIR_B    -> DIR_B/compare.json, DIR_B/compare.md
//                                                     (A = before, e.g. RC1; B = after)
//   [--bot smart|basic|all]  which bot the main tables use (default: all
//   bots, each its own table; compare: smart, then basic)
//
// Rates "per min" are pooled: the sum over runs divided by the summed play
// time (a long run weighs more), never a mean of per-run rates. Times are
// per run (mean / median). Police pressure by time band: mean over the
// 10 s bins of the runs still playing in that band. CHAOS cutoffs (60 / 90 /
// 120 s): a run that lasted at least that long counts as cleared at that
// cutoff; its totals up to then come from the per-bin running totals.
import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const dirs = args.filter((a) => !a.startsWith("--"));
const botArg = (args.find((a) => a.startsWith("--bot=")) || "").split("=")[1] || null;

function load(dir) {
  const runs = [];
  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith(".jsonl")) continue;
    for (const line of fs.readFileSync(path.join(dir, f), "utf8").split("\n")) {
      if (!line.trim()) continue;
      try { runs.push(JSON.parse(line)); } catch { /* a cut line of an interrupted cell */ }
    }
  }
  const read = (f) => (fs.existsSync(path.join(dir, f)) ? JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")) : null);
  return { dir, runs, meta: read("meta.json"), restart: read("restart.json") };
}

const MODES = ["target", "coin", "cargo", "escape", "chaos"];
const LABEL = { target: "TARGET", coin: "COIN RUSH", cargo: "CARGO RUN", escape: "ESCAPE", chaos: "CHAOS" };
const ENDS = ["clear", "timeout", "wrecked", "busted", "cut", "other"];
const BANDS = [[0, 20], [20, 40], [40, 60], [60, 80], [80, 90], [90, 120], [120, 180], [180, 300], [300, 600], [600, 900]];
const sum = (a, f) => a.reduce((x, r) => x + (f(r) || 0), 0);
const mean = (a) => (a.length ? a.reduce((x, v) => x + v, 0) / a.length : null);
const median = (a) => {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const f1 = (v) => (v == null || !Number.isFinite(v) ? "-" : (Math.round(v * 10) / 10).toFixed(1));
const f0 = (v) => (v == null || !Number.isFinite(v) ? "-" : String(Math.round(v)));
const pct = (v) => (v == null || !Number.isFinite(v) ? "-" : `${Math.round(v * 100)}%`);
const sorted = (keys, order) => [...keys].sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99) || String(a).localeCompare(String(b)));

// Totals of one group of runs.
function stats(runs) {
  if (!runs.length) return null;
  const T = sum(runs, (r) => r.t), min = T / 60;
  const ts = runs.map((r) => r.t);
  const ends = Object.fromEntries(ENDS.map((e) => [e, runs.filter((r) => r.end === e).length]));
  const clearTs = runs.filter((r) => r.end === "clear").map((r) => r.completedAt ?? r.t);
  const items = {};
  for (const r of runs) for (const [id, v] of Object.entries(r.items || {})) {
    items[id] ||= { picked: 0, used: 0 };
    items[id].picked += v.picked;
    items[id].used += v.used;
  }
  const firsts = runs.map((r) => r.first?.any).filter((v) => v != null);
  const boss = runs.filter((r) => r.bossSpawn != null);
  const src = ["picked", "destruction", "survival", "reward", "other"];
  return {
    runs: runs.length, minutes: +min.toFixed(2),
    timeLimit: [...new Set(runs.map((r) => r.timeLimit ?? "none"))].join("/"),
    mapsPlayed: [...new Set(runs.map((r) => `${r.map}->${r.mapPlayed}`))].join(", "),
    tMean: mean(ts), tMedian: median(ts), tMin: Math.min(...ts), tMax: Math.max(...ts),
    clearRate: ends.clear / runs.length, clearTimeMedian: median(clearTs), clearTimeMean: mean(clearTs),
    ends,
    perMin: {
      coins: sum(runs, (r) => r.coins.total) / min,
      collisions: sum(runs, (r) => r.collisions) / min,
      destroyed: sum(runs, (r) => r.destroyed) / min,
      chains: sum(runs, (r) => r.chainLinks) / min,
      explosions: sum(runs, (r) => r.explosionEvents) / min,
      police: sum(runs, (r) => r.policeDestroyed) / min,
      itemsPicked: sum(runs, (r) => Object.values(r.items || {}).reduce((x, v) => x + v.picked, 0)) / min,
      itemsUsed: sum(runs, (r) => Object.values(r.items || {}).reduce((x, v) => x + v.used, 0)) / min,
    },
    coinsPerMinBySource: Object.fromEntries(src.map((k) => [k, sum(runs, (r) => r.coins[k]) / min])),
    coinsPerRun: sum(runs, (r) => r.coins.total) / runs.length,
    collapsedPerRun: sum(runs, (r) => r.collapsed) / runs.length,
    itemsPerMin: Object.fromEntries(Object.entries(items).map(([id, v]) => [id, { picked: v.picked / min, used: v.used / min }])),
    firstFunMedian: median(firsts), firstFunWithin10: firsts.filter((v) => v <= 10).length / runs.length, firstFunWithin5: firsts.filter((v) => v <= 5).length / runs.length,
    firstHitMedian: median(runs.map((r) => r.first?.hit).filter((v) => v != null)),
    firstDestroyMedian: median(runs.map((r) => r.first?.destroy).filter((v) => v != null)),
    firstCoinMedian: median(runs.map((r) => r.first?.coin).filter((v) => v != null)),
    bossShare: boss.length / runs.length, bossSpawnMedian: median(boss.map((r) => r.bossSpawn)),
  };
}

// Police pressure by band: the mean of the 10 s bins inside it.
function pressure(runs) {
  return BANDS.map(([a, b]) => {
    const bins = [];
    let alive = 0;
    for (const r of runs) {
      if (r.t > a) alive++;
      for (const x of r.timeline || []) {
        const start = x.partial ? Math.floor((x.t - 1e-6) / 10) * 10 : x.t - 10;
        if (start >= a && start < b) bins.push(x);
      }
    }
    return { band: `${a}-${b}`, alive, aliveShare: runs.length ? alive / runs.length : 0, bins: bins.length, act: mean(bins.map((x) => x.act)), n60: mean(bins.map((x) => x.n60)), n30: mean(bins.map((x) => x.n30)), maxN60: bins.length ? Math.max(...bins.map((x) => x.maxN60)) : null, boss: mean(bins.map((x) => x.boss)), fleet: mean(bins.filter((x) => x.fleet != null).map((x) => x.fleet)) };
  }).filter((x) => x.alive > 0);
}

// A cutoff (CHAOS 60 / 90 / 120 s): cleared = still playing (or cleared) at
// the cutoff; totals up to it from the running totals.
function cutoff(runs, C) {
  let cleared = 0, T = 0;
  const tot = { coins: 0, hits: 0, destroyed: 0, chains: 0, police: 0 };
  for (const r of runs) {
    const ok = r.t >= C - 1e-6 || r.end === "clear";
    if (ok) cleared++;
    const t = Math.min(r.t, C);
    T += t;
    let c = null;
    for (const x of r.timeline || []) if (!x.partial && x.t <= C + 1e-6) c = x.cum; // last full bin within C
    if (r.t <= C) c = { coins: r.coins.run, hits: r.collisions, destroyed: r.destroyed, chains: r.chainLinks, police: r.policeDestroyed };
    if (c) for (const k of Object.keys(tot)) tot[k] += c[k] || 0;
  }
  const min = T / 60;
  return { cutoff: C, runs: runs.length, clearRate: runs.length ? cleared / runs.length : null, tMean: runs.length ? T / runs.length : null, perMin: Object.fromEntries(Object.entries(tot).map(([k, v]) => [k, min ? v / min : null])) };
}

function group(runs, keyFn) {
  const m = new Map();
  for (const r of runs) {
    const k = keyFn(r);
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(r);
  }
  return m;
}

function analyse(data, bot) {
  const runs = data.runs.filter((r) => !bot || bot === "all" || r.bot === bot);
  const byMode = group(runs, (r) => r.mode);
  const out = { bot: bot || "all", runs: runs.length, modes: {} };
  for (const mode of sorted(byMode.keys(), MODES)) {
    const rs = byMode.get(mode);
    const byMap = group(rs, (r) => r.map), byCar = group(rs, (r) => r.car);
    const cars = Object.fromEntries([...byCar].map(([k, v]) => [k, stats(v)]));
    const cr = Object.values(cars).map((c) => c.clearRate), tm = Object.values(cars).map((c) => c.tMedian);
    out.modes[mode] = {
      all: stats(rs),
      byMap: Object.fromEntries([...byMap].map(([k, v]) => [k, stats(v)])),
      byCar: cars,
      byMapCar: Object.fromEntries([...group(rs, (r) => `${r.map}/${r.car}`)].map(([k, v]) => [k, { runs: v.length, clearRate: v.filter((r) => r.end === "clear").length / v.length, tMedian: median(v.map((r) => r.t)) }])),
      carSpread: { clearMax: Math.max(...cr), clearMin: Math.min(...cr), tMedianMax: Math.max(...tm), tMedianMin: Math.min(...tm) },
      pressure: pressure(rs),
      cutoffs: mode === "chaos" ? [60, 90, 120].map((c) => cutoff(rs, c)) : null,
      cutoffsByCar: mode === "chaos" ? Object.fromEntries([...byCar].map(([k, v]) => [k, [60, 90, 120].map((c) => cutoff(v, c).clearRate)])) : null,
    };
  }
  return out;
}

// ---------------------------------------------------------------- text ----
function table(head, rows) {
  return [`| ${head.join(" | ")} |`, `|${head.map(() => "---").join("|")}|`, ...rows.map((r) => `| ${r.join(" | ")} |`)].join("\n");
}
function endsText(e, n) {
  return ENDS.filter((k) => e[k]).map((k) => `${k} ${e[k]}`).join(", ") || "-";
}
function markdown(data, A) {
  const L = [];
  const meta = data.meta || {};
  L.push(`# Gameplay measurement: ${meta.tag || path.basename(data.dir)}`, "");
  L.push(`- Tree: \`${meta.root || "?"}\`; runs: ${data.runs.length}; seeds: ${(meta.seeds || []).join(",") || "?"}; cap ${meta.cap ?? "?"} s; jobs ${meta.jobs ?? "?"}; matrix wall time ${meta.wallS != null ? (meta.wallS / 60).toFixed(1) + " min" : "?"}.`);
  L.push("- Headless real Simulation + LocationsRuntime, bot input only (scripts/gameplay-measure.mjs). **Bot results, not human fun.** Rates per minute are pooled (sum / summed play time).", "");
  for (const a of A) {
    L.push(`## Bot: ${a.bot} (${a.runs} runs)`, "");
    L.push("### Per mode", "");
    L.push(table(["Mode", "Runs", "Limit s", "Mean t", "Median t", "Clear", "Clear t (med)", "Ends", "Coins/min", "Coins/run", "Hits/min", "Destroyed/min", "Chains/min", "Police kill/min", "Collapsed/run", "Items picked/min", "Items used/min", "1st fun med s", "Fun ≤10 s", "Boss runs", "Boss at (med)"],
      Object.entries(a.modes).map(([m, x]) => { const s = x.all; return [LABEL[m] || m, s.runs, s.timeLimit, f1(s.tMean), f1(s.tMedian), pct(s.clearRate), f1(s.clearTimeMedian), endsText(s.ends), f0(s.perMin.coins), f0(s.coinsPerRun), f1(s.perMin.collisions), f1(s.perMin.destroyed), f1(s.perMin.chains), f1(s.perMin.police), f1(s.collapsedPerRun), f1(s.perMin.itemsPicked), f1(s.perMin.itemsUsed), f1(s.firstFunMedian), pct(s.firstFunWithin10), pct(s.bossShare), f1(s.bossSpawnMedian)]; })), "");
    L.push("### Mode x map", "");
    L.push(table(["Mode", "Map (asked->played)", "Runs", "Limit", "Mean t", "Median t", "Clear", "Ends", "Coins/min", "Destroyed/min", "Chains/min"],
      Object.entries(a.modes).flatMap(([m, x]) => Object.entries(x.byMap).map(([map, s]) => [LABEL[m] || m, s.mapsPlayed, s.runs, s.timeLimit, f1(s.tMean), f1(s.tMedian), pct(s.clearRate), endsText(s.ends), f0(s.perMin.coins), f1(s.perMin.destroyed), f1(s.perMin.chains)]))), "");
    L.push("### Mode x car (both maps)", "");
    L.push(table(["Mode", "Car", "Runs", "Mean t", "Median t", "Clear", "Ends", "Coins/min", "Hits/min", "Destroyed/min", "Police kill/min"],
      Object.entries(a.modes).flatMap(([m, x]) => Object.entries(x.byCar).map(([car, s]) => [LABEL[m] || m, car, s.runs, f1(s.tMean), f1(s.tMedian), pct(s.clearRate), endsText(s.ends), f0(s.perMin.coins), f1(s.perMin.collisions), f1(s.perMin.destroyed), f1(s.perMin.police)]))), "");
    L.push("### Mode x map x car (clear rate / median t s)", "");
    {
      const cars = [...new Set(Object.values(a.modes).flatMap((x) => Object.keys(x.byCar)))];
      L.push(table(["Mode", "Map", ...cars], Object.entries(a.modes).flatMap(([m, x]) => Object.keys(x.byMap).map((map) => [LABEL[m] || m, map, ...cars.map((car) => { const c = x.byMapCar[`${map}/${car}`]; return c ? `${pct(c.clearRate)} / ${f0(c.tMedian)}` : "-"; })]))), "");
    }
    L.push("### Per-car spread", "");
    L.push(table(["Mode", "Clear max", "Clear min", "Clear gap", "Median t max", "Median t min", "Ratio"],
      Object.entries(a.modes).map(([m, x]) => { const c = x.carSpread; return [LABEL[m] || m, pct(c.clearMax), pct(c.clearMin), `${Math.round((c.clearMax - c.clearMin) * 100)} pt`, f1(c.tMedianMax), f1(c.tMedianMin), f1(c.tMedianMax / c.tMedianMin)]; })), "");
    L.push("### Coins per minute by source", "");
    L.push(table(["Mode", "Total", "Picked up", "Destruction", "Survival", "Mission reward", "Other (boss etc.)"],
      Object.entries(a.modes).map(([m, x]) => { const s = x.all, c = s.coinsPerMinBySource; return [LABEL[m] || m, f0(s.perMin.coins), f0(c.picked), f0(c.destruction), f0(c.survival), f0(c.reward), f0(c.other)]; })), "");
    L.push("### Items per minute (picked up or granted / used)", "");
    const ids = [...new Set(Object.values(a.modes).flatMap((x) => Object.keys(x.all.itemsPerMin)))];
    L.push(table(["Mode", ...ids], Object.entries(a.modes).map(([m, x]) => [LABEL[m] || m, ...ids.map((id) => { const v = x.all.itemsPerMin[id]; return v ? `${f1(v.picked)} / ${f1(v.used)}` : "-"; })])), "");
    L.push("### First core-fun event (s from start, median)", "");
    L.push(table(["Mode", "First hit", "First destruction", "First coin", "First any", "≤5 s", "≤10 s"],
      Object.entries(a.modes).map(([m, x]) => { const s = x.all; return [LABEL[m] || m, f1(s.firstHitMedian), f1(s.firstDestroyMedian), f1(s.firstCoinMedian), f1(s.firstFunMedian), pct(s.firstFunWithin5), pct(s.firstFunWithin10)]; })), "");
    L.push("### Police pressure by time band", "", "Mean active police / within 60 m / within 30 m (max within 60 m), boss presence share, runs still playing.", "");
    for (const [m, x] of Object.entries(a.modes)) {
      L.push(`**${LABEL[m] || m}**`, "");
      L.push(table(["Band s", "Playing", "Active", "≤60 m", "≤30 m", "Max ≤60 m", "Boss", "Fleet target"], x.pressure.map((p) => [p.band, `${p.alive} (${pct(p.aliveShare)})`, f1(p.act), f1(p.n60), f1(p.n30), p.maxN60 ?? "-", pct(p.boss), f1(p.fleet)])), "");
    }
    for (const [m, x] of Object.entries(a.modes)) if (x.cutoffs) {
      L.push(`### ${LABEL[m] || m}: cutoffs (what a 60 / 90 / 120 s run would look like)`, "");
      L.push(table(["Cutoff s", "Runs", "Survive to cutoff", "Mean t", "Coins/min (run coins)", "Hits/min", "Destroyed/min", "Chains/min", "Police kill/min"], x.cutoffs.map((c) => [c.cutoff, c.runs, pct(c.clearRate), f1(c.tMean), f0(c.perMin.coins), f1(c.perMin.hits), f1(c.perMin.destroyed), f1(c.perMin.chains), f1(c.perMin.police)])), "");
      L.push("Survive to 60 / 90 / 120 s by car:", "");
      L.push(table(["Car", "60 s", "90 s", "120 s"], Object.entries(x.cutoffsByCar).map(([car, v]) => [car, ...v.map(pct)])), "");
    }
  }
  if (data.restart) {
    const r = data.restart;
    L.push("## Restart check", "");
    L.push(`Every ordered pair of the 5 modes (${r.pairs}) on one Simulation: mode A played (${r.capA} s cap), then sim.reset(B) and the reset state compared field by field (3 levels deep) with a fresh Simulation reset to B; then B played 30 s. **${r.pairs - r.failed}/${r.pairs} identical** apart from known by-design / cache fields (${[...new Set(r.checks.flatMap((c) => c.benign))].join(", ")}).`, "");
    const bad = r.checks.filter((c) => !c.ok);
    if (bad.length) L.push(table(["From", "To", "Differences"], bad.map((c) => [c.from, c.to, c.diffs.map((d) => `${d.key}: ${d.reused} vs ${d.fresh}`).join("; ")])), "");
    L.push(`Replays after reset: ${r.checks.map((c) => `${c.from}->${c.to} ${c.replay.result} ${c.replay.t}s`).join(", ")}.`, "");
  }
  return L.join("\n");
}

function compareMd(A, B, aa, bb) {
  const L = [];
  L.push(`# Gameplay comparison: ${A.meta?.tag || path.basename(A.dir)} -> ${B.meta?.tag || path.basename(B.dir)}`, "");
  L.push(`- Before: \`${A.meta?.root}\` (${A.runs.length} runs); after: \`${B.meta?.root}\` (${B.runs.length} runs). Same harness, same seeds/bots. **Bot results, not human fun.**`, "");
  for (let i = 0; i < aa.length; i++) {
    const a = aa[i], b = bb[i];
    L.push(`## Bot: ${a.bot}`, "");
    const modes = sorted(new Set([...Object.keys(a.modes), ...Object.keys(b.modes)]), MODES);
    const row = (m, f) => { const x = a.modes[m]?.all, y = b.modes[m]?.all; return [x ? f(x) : "-", y ? f(y) : "-"]; };
    L.push(table(["Mode", "Limit", "Mean t", "Median t", "Clear", "Ends (after)", "Coins/min", "Hits/min", "Destroyed/min", "Chains/min", "Items used/min", "1st fun med", "Car clear gap"],
      modes.map((m) => {
        const c = (f) => row(m, f).join(" → ");
        const gap = (x) => (x ? `${Math.round((x.carSpread.clearMax - x.carSpread.clearMin) * 100)} pt` : "-");
        return [LABEL[m] || m, c((s) => s.timeLimit), c((s) => f1(s.tMean)), c((s) => f1(s.tMedian)), c((s) => pct(s.clearRate)), b.modes[m] ? endsText(b.modes[m].all.ends) : "-", c((s) => f0(s.perMin.coins)), c((s) => f1(s.perMin.collisions)), c((s) => f1(s.perMin.destroyed)), c((s) => f1(s.perMin.chains)), c((s) => f1(s.perMin.itemsUsed)), c((s) => f1(s.firstFunMedian)), `${gap(a.modes[m])} → ${gap(b.modes[m])}`];
      })), "");
    if (a.modes.chaos?.cutoffs && b.modes.chaos) {
      const cb = b.modes.chaos;
      L.push(`CHAOS before, survive to 60 / 90 / 120 s: ${a.modes.chaos.cutoffs.map((c) => pct(c.clearRate)).join(" / ")} (coins/min at 90 s ${f0(a.modes.chaos.cutoffs[1].perMin.coins)}); after: clear ${pct(cb.all.clearRate)}, survive to 60 / 90 / 120 s ${cb.cutoffs.map((c) => pct(c.clearRate)).join(" / ")}, coins/min ${f0(cb.all.perMin.coins)}.`, "");
    }
    L.push("Per car (clear rate / median t, before → after):", "");
    const cars = [...new Set(modes.flatMap((m) => [...Object.keys(a.modes[m]?.byCar || {}), ...Object.keys(b.modes[m]?.byCar || {})]))];
    L.push(table(["Mode", ...cars], modes.map((m) => [LABEL[m] || m, ...cars.map((car) => { const x = a.modes[m]?.byCar[car], y = b.modes[m]?.byCar[car]; return `${x ? pct(x.clearRate) + "/" + f0(x.tMedian) : "-"} → ${y ? pct(y.clearRate) + "/" + f0(y.tMedian) : "-"}`; })])), "");
  }
  return L.join("\n");
}

const A = load(dirs[0]);
const bots = botArg ? [botArg] : [...new Set(A.runs.map((r) => r.bot))].sort((x, y) => (x === "smart" ? -1 : y === "smart" ? 1 : 0));
if (dirs.length === 1) {
  const res = bots.map((b) => analyse(A, b));
  if (!botArg && bots.length > 1) res.push(analyse(A, "all"));
  fs.writeFileSync(path.join(A.dir, "report.json"), JSON.stringify({ meta: A.meta, restart: A.restart ? { pairs: A.restart.pairs, failed: A.restart.failed } : null, analyses: res }, null, 1));
  fs.writeFileSync(path.join(A.dir, "report.md"), markdown(A, res));
  console.error(`[report] ${A.runs.length} runs -> ${path.join(A.dir, "report.md")}`);
} else {
  const B = load(dirs[1]);
  const aa = bots.map((b) => analyse(A, b)), bb = bots.map((b) => analyse(B, b));
  fs.writeFileSync(path.join(B.dir, "compare.json"), JSON.stringify({ before: aa, after: bb }, null, 1));
  fs.writeFileSync(path.join(B.dir, "compare.md"), compareMd(A, B, aa, bb));
  console.error(`[report] ${A.runs.length} vs ${B.runs.length} runs -> ${path.join(B.dir, "compare.md")}`);
}
