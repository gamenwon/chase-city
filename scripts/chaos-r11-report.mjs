// CHASE CITY 11th round: CHAOS comparison report (R9 / R10 90 s run vs the R11
// open run), from gameplay-measure.mjs JSON lines.
//
//   node scripts/chaos-r11-report.mjs LABEL=DIR [LABEL=DIR ...] [--out DIR]
//        [--cars a,b] [--maps a,b] [--bots smart,smart+noitem] [--cap 300]
//   -> OUT/chaos-r11.md, OUT/chaos-r11.json (OUT: --out, else the last DIR)
//
// Every DIR is read for CHAOS rows (mode "chaos"); a label may repeat (its
// DIRs are pooled). Groups: label x bot (the bot string carries the open-run
// policy and "+noitem"). Rows without the `r11` field (the R9 600-run folder)
// count with what they have: outcome, time, police, collapses, chain links,
// coins; their WANTED is the 9th-round time stages (1 + floor(t / 20), max 5)
// [계산], marked as derived.
//
// Statistics: proportions with 95 % Wilson intervals; means with normal 95 %
// intervals; medians and per-minute rates with a seeded run-level bootstrap
// (per-minute rates are pooled: summed counts / summed minutes).
// Bot results are not human fun: they show time, pressure and economy.
import fs from "node:fs";
import path from "node:path";
import { mean, median, quantile, wilson, meanCI, bootstrapCI, pooledRate, histogram, classifyOutcome, OUTCOMES } from "./r11-metrics.mjs";

const args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf("--" + k); return i >= 0 ? args[i + 1] : null; };
const optVals = new Set(["out", "cars", "maps", "bots", "cap"].map((k) => opt(k)).filter(Boolean));
const specs = args.filter((a) => !a.startsWith("--") && !optVals.has(a)).map((a) => {
  const k = a.indexOf("=");
  return k > 0 ? { label: a.slice(0, k), dir: a.slice(k + 1) } : { label: path.basename(a), dir: a };
});
if (!specs.length) {
  console.error("usage: node scripts/chaos-r11-report.mjs LABEL=DIR [LABEL=DIR ...] [--out DIR]");
  process.exit(1);
}
const only = (k) => (opt(k) ? new Set(opt(k).split(",")) : null);
const fCars = only("cars"), fMaps = only("maps"), fBots = only("bots");

// ---------------------------------------------------------------- load ----
const STAGE_AT = [0, 20, 40, 60, 80]; // 9th-round stage times (90 s design)
const stageLevel = (t) => STAGE_AT.filter((a) => t + 1e-7 >= a).length;
function norm(r, label) {
  const x = r.r11 || null;
  const outcome = x ? x.outcome : classifyOutcome({ result: r.result === "cut" ? null : r.result, open: false });
  const t = r.t;
  const pay = x?.payout || null;
  const coins = pay ? pay.total : r.coins?.total ?? 0;
  let wbins = x?.wanted?.bins || null, derived = false;
  if (!wbins) {
    derived = true;
    wbins = [];
    for (let b = 10; b <= t + 1e-6; b += 10) wbins.push({ t: b, lvl: stageLevel(b), max: stageLevel(b) });
  }
  const items = r.items || {};
  const used = Object.values(items).reduce((a, v) => a + (v.used || 0), 0);
  const picked = Object.values(items).reduce((a, v) => a + (v.picked || 0), 0);
  return {
    label, bot: r.bot, car: r.car, map: r.map, seed: r.seed, cap: r.cap, open: !!x?.open, hasR11: !!x,
    outcome, t, min: t / 60,
    gateAt: x?.gate?.openedAt ?? null, gateScore: x?.gate?.score ?? null, gateLevel: x?.gate?.level ?? null, escapedAt: x?.escapedAt ?? null,
    decidedAt: x?.policy?.decidedAt ?? null,
    wbins, wDerived: derived, drops: x ? x.wanted.drops : 0, peak: x ? x.wanted.peak : stageLevel(Math.min(t, 90)),
    levelEnd: x ? x.wanted.end : stageLevel(t), byCause: x?.wanted?.byCause || null, firstAt: x?.wanted?.firstAt || null,
    collapsed: r.collapsed || 0, buildings: r.chaos?.counts?.buildings || 0, police: r.policeDestroyed || 0,
    chainLinks: r.chainLinks || 0, chainExpl: r.chainExplosions || 0, destroyed: r.destroyed || 0,
    score: r.chaos?.score || 0, coins, coinsRun: r.coins?.total ?? 0,
    pay, payViol: x?.payoutViolations || null,
    used, picked, sources: x?.items?.sources || null, grants: x?.items?.grants ?? null,
    bossSpawn: r.bossSpawn, bossKills: r.bossKills || 0,
    heldLevel: x?.heldLevel ?? x?.payout?.level ?? null, levelAtDecision: x?.levelAtDecision ?? null,
    cbins: x?.bins || null, climbs: x?.climbs ?? null, climbedCordon: x?.climbedCordon ?? null, cordons: x?.cordons ?? null,
  };
}
const rows = [];
for (const { label, dir } of specs) {
  for (const f of fs.readdirSync(dir).filter((f) => f.endsWith(".jsonl"))) {
    for (const l of fs.readFileSync(path.join(dir, f), "utf8").split("\n")) {
      if (!l.trim()) continue;
      let r;
      try { r = JSON.parse(l); } catch { continue; }
      if (r.mode !== "chaos") continue;
      if (fCars && !fCars.has(r.car)) continue;
      if (fMaps && !fMaps.has(r.map)) continue;
      if (fBots && !fBots.has(r.bot)) continue;
      rows.push(norm(r, label));
    }
  }
}

// --------------------------------------------------------------- format ----
const f1 = (v) => (v == null || !Number.isFinite(v) ? "-" : (Math.round(v * 10) / 10).toFixed(1));
const f0 = (v) => (v == null || !Number.isFinite(v) ? "-" : String(Math.round(v)));
const pc = (v) => (v == null || !Number.isFinite(v) ? "-" : `${Math.round(v * 100)}`);
const pci = (k, n) => { if (!n) return "-"; const [lo, hi] = wilson(k, n); return `${pc(k / n)} % [${pc(lo)}–${pc(hi)}]`; };
const ci1 = (c) => (c.value == null && c.mean == null ? "-" : `${f1(c.value ?? c.mean)} [${f1(c.lo)}–${f1(c.hi)}]`);
const groupBy = (list, key) => { const m = new Map(); for (const r of list) { const k = key(r); if (!m.has(k)) m.set(k, []); m.get(k).push(r); } return m; };

// ---------------------------------------------------------------- stats ----
const HIST = [0, 30, 60, 90, 120, 180, 240, 300];
function stats(g) {
  const n = g.length;
  const ts = g.map((r) => r.t);
  const out = Object.fromEntries(OUTCOMES.map((o) => [o, g.filter((r) => r.outcome === o).length]));
  const opened = g.filter((r) => r.gateAt != null);
  const caughtBy = (C) => g.filter((r) => (r.outcome === "busted" || r.outcome === "wrecked") && r.t < C).length;
  const rate = (f) => pooledRate(g, f, (r) => r.min);
  const pays = g.filter((r) => r.pay);
  const byOut = groupBy(pays, (r) => r.pay.outcome || r.outcome);
  return {
    n, open: g.some((r) => r.open), derivedWanted: g.some((r) => r.wDerived), caps: [...new Set(g.map((r) => r.cap))],
    outcomes: out,
    tMean: meanCI(ts), tMedian: bootstrapCI(ts), tP25: quantile(ts, 0.25), tP75: quantile(ts, 0.75), tMax: Math.max(...ts),
    hist: histogram(ts, HIST),
    caught60: caughtBy(60), caught90: caughtBy(90), caught120: caughtBy(120),
    gateShare: opened.length, gateMedian: bootstrapCI(opened.map((r) => r.gateAt)), gateP25: quantile(opened.map((r) => r.gateAt), 0.25), gateP75: quantile(opened.map((r) => r.gateAt), 0.75),
    gateIn90: opened.filter((r) => r.gateAt <= 90).length, gateIn60: opened.filter((r) => r.gateAt <= 60).length,
    gateLevel: mean(opened.map((r) => r.gateLevel).filter((v) => v != null)),
    escapeT: median(g.filter((r) => r.outcome === "escaped").map((r) => r.t)),
    afterGate: median(g.filter((r) => r.outcome === "escaped" && r.gateAt != null).map((r) => r.t - r.gateAt)),
    peakMean: mean(g.map((r) => r.peak)), levelEndMean: mean(g.map((r) => r.levelEnd)),
    // (A softer release signal than a level drop: 10 s bins whose heat is
    // below the previous bin's.)
    heatDownShare: (() => { let d = 0, n = 0; for (const r of g) for (let i = 1; i < r.wbins.length; i++) { const a = r.wbins[i - 1].heat, b = r.wbins[i].heat; if (a == null || b == null) continue; n++; if (b < a - 0.5) d++; } return n ? d / n : null; })(),
    drops: mean(g.map((r) => r.drops)), dropShare: g.filter((r) => r.drops > 0).length, dropsPerMin: rate((r) => r.drops),
    perMin: { collapsed: rate((r) => r.collapsed), buildings: rate((r) => r.buildings), police: rate((r) => r.police), chainLinks: rate((r) => r.chainLinks), chainExpl: rate((r) => r.chainExpl), destroyed: rate((r) => r.destroyed), score: rate((r) => r.score), coins: rate((r) => r.coins), itemsUsed: rate((r) => r.used) },
    perRun: { coins: meanCI(g.map((r) => r.coins)), police: mean(g.map((r) => r.police)), buildings: mean(g.map((r) => r.buildings)), collapsed: mean(g.map((r) => r.collapsed)), chainLinks: mean(g.map((r) => r.chainLinks)), score: mean(g.map((r) => r.score)), used: mean(g.map((r) => r.used)), grants: mean(g.filter((r) => r.grants != null).map((r) => r.grants)) },
    sources: (() => { const s = {}; let k = 0; for (const r of g) if (r.sources) { k++; for (const [a, v] of Object.entries(r.sources)) s[a] = (s[a] || 0) + v; } return k ? Object.fromEntries(Object.entries(s).map(([a, v]) => [a, v / k])) : null; })(),
    byCause: (() => { const s = {}; let k = 0; for (const r of g) if (r.byCause) { k++; for (const [a, v] of Object.entries(r.byCause)) s[a] = (s[a] || 0) + v; } return k ? Object.fromEntries(Object.entries(s).map(([a, v]) => [a, v / k])) : null; })(),
    payout: pays.length ? {
      n: pays.length,
      byOutcome: Object.fromEntries([...byOut].map(([o, l]) => [o, { n: l.length, base: mean(l.map((r) => r.pay.base)), kept: mean(l.map((r) => r.pay.kept)), bonus: mean(l.map((r) => r.pay.bonus)), total: mean(l.map((r) => r.pay.total)), mult: mean(l.map((r) => r.pay.multiplier)), multDist: l.reduce((m, r) => ((m[r.pay.multiplier] = (m[r.pay.multiplier] || 0) + 1), m), {}) }])),
      violations: g.filter((r) => r.payViol?.length).length,
      violationSamples: g.filter((r) => r.payViol?.length).slice(0, 5).map((r) => ({ car: r.car, map: r.map, seed: r.seed, v: r.payViol })),
    } : null,
    bossShare: g.filter((r) => r.bossSpawn != null).length,
  };
}
// WANTED by 10 s bin over the runs still going at the bin's end.
function wantedTimeline(g, until) {
  const out = [];
  for (let b = 10; b <= until; b += 10) {
    const xs = [];
    for (const r of g) { const x = r.wbins.find((q) => q.t === b); if (x) xs.push(x); }
    if (!xs.length) break;
    out.push({ t: b, n: xs.length, mean: mean(xs.map((x) => x.lvl)), ge3: xs.filter((x) => x.lvl >= 3).length / xs.length, ge4: xs.filter((x) => x.lvl >= 4).length / xs.length, l5: xs.filter((x) => x.lvl >= 5).length / xs.length, peakMean: mean(xs.map((x) => x.max)) });
  }
  return out;
}

// --------------------------------------------------------------- report ----
const groups = groupBy(rows, (r) => `${r.label} · ${r.bot}`);
const L = [];
const J = { generated: new Date().toISOString(), inputs: specs, groups: {} };
L.push("# CHAOS R11 비교 측정 (봇·헤드리스)", "");
L.push("입력: " + specs.map((s) => `\`${s.label}\` = ${s.dir}`).join(", "), "");
L.push("봇 결과는 사람의 재미가 아닙니다. 시간·압박·경제의 경향만 보여 줍니다. 비율의 [ ]는 95 % Wilson 구간, 평균은 정규 근사 95 % 구간, 중앙값과 분당 수치는 실행 단위 부트스트랩 95 % 구간입니다 [실측].", "");
const S = new Map();
for (const [k, g] of groups) S.set(k, stats(g));

L.push("## 1. 결과 비율과 플레이 시간", "");
L.push("| 그룹 | 판 | 상한 s | 탈출 | 90초 클리어 | 체포 | 파괴 | 상한 도달 | 평균 s | 중앙 s | p25–p75 | 60초 전 실패 | 90초 전 실패 |");
L.push("|---|---|---|---|---|---|---|---|---|---|---|---|---|");
for (const [k, s] of S) L.push(`| ${k} | ${s.n} | ${s.caps.join("/")} | ${pci(s.outcomes.escaped, s.n)} | ${pci(s.outcomes.clear, s.n)} | ${pci(s.outcomes.busted, s.n)} | ${pci(s.outcomes.wrecked, s.n)} | ${pci(s.outcomes.capped, s.n)} | ${ci1(s.tMean)} | ${ci1(s.tMedian)} | ${f0(s.tP25)}–${f0(s.tP75)} | ${pci(s.caught60, s.n)} | ${pci(s.caught90, s.n)} |`);
L.push("", "### 플레이 시간 분포 (판 수)", "");
L.push("| 그룹 | " + HIST.map((e, i) => (HIST[i + 1] != null ? `${e}–${HIST[i + 1]}` : `${e}+`)).join(" | ") + " |");
L.push("|---|" + HIST.map(() => "---").join("|") + "|");
for (const [k, s] of S) L.push(`| ${k} | ${s.hist.map((b) => b.n).join(" | ")} |`);

L.push("", "## 2. 첫 탈출 기회 (게이트 개방)", "");
L.push("| 그룹 | 게이트 열림 | 60초 이내 | 90초 이내 | 열린 시각 중앙 s | p25–p75 | 열릴 때 WANTED | 탈출 시각 중앙 s | 개방→탈출 중앙 s |");
L.push("|---|---|---|---|---|---|---|---|---|");
for (const [k, s] of S) {
  if (!s.open) { L.push(`| ${k} | 해당 없음 (90초 생존 = 클리어) | - | - | - | - | - | - | - |`); continue; }
  L.push(`| ${k} | ${pci(s.gateShare, s.n)} | ${pci(s.gateIn60, s.n)} | ${pci(s.gateIn90, s.n)} | ${ci1(s.gateMedian)} | ${f0(s.gateP25)}–${f0(s.gateP75)} | ${f1(s.gateLevel)} | ${f1(s.escapeT)} | ${f1(s.afterGate)} |`);
}

L.push("", "## 3. 시간대별 WANTED (10초 구간 끝, 진행 중인 판만)", "");
for (const [k, g] of groups) {
  const s = S.get(k);
  const tl = wantedTimeline(g, 300);
  J.groups[k] = { ...s, wanted: tl };
  L.push(`**${k}**${s.derivedWanted ? " (9차 시간 단계에서 계산 [계산])" : ""} — 평균 최고 단계 ${f1(s.peakMean)}, 판당 단계 하락 ${f1(s.drops)}회 (하락 있는 판 ${pci(s.dropShare, s.n)}), 분당 하락 ${ci1(s.dropsPerMin)}, heat가 직전 10초보다 낮아진 구간 ${s.heatDownShare == null ? "-" : pc(s.heatDownShare) + " %"}`, "");
  L.push("| t | " + tl.map((x) => x.t).join(" | ") + " |");
  L.push("|---|" + tl.map(() => "---").join("|") + "|");
  L.push("| 판 | " + tl.map((x) => x.n).join(" | ") + " |");
  L.push("| 평균 단계 | " + tl.map((x) => f1(x.mean)).join(" | ") + " |");
  L.push("| ≥3 % | " + tl.map((x) => pc(x.ge3)).join(" | ") + " |");
  L.push("| ≥4 % | " + tl.map((x) => pc(x.ge4)).join(" | ") + " |");
  L.push("| 5 % | " + tl.map((x) => pc(x.l5)).join(" | ") + " |", "");
  if (s.byCause) L.push("원인별 판당 열기(heat): " + Object.entries(s.byCause).map(([a, v]) => `${a} ${f1(v)}`).join(", "), "");
}

L.push("## 4. 분당 파괴·추격 (합산 분당, 부트스트랩 구간)", "");
L.push("| 그룹 | 건물 붕괴(collapse) | 건물 파괴(chaos counts) | 경찰차 격파 | 연쇄 링크 | 연쇄 폭발 | 파괴 전체 | 점수/분 | 아이템 사용/분 |");
L.push("|---|---|---|---|---|---|---|---|---|");
for (const [k, s] of S) L.push(`| ${k} | ${ci1(s.perMin.collapsed)} | ${ci1(s.perMin.buildings)} | ${ci1(s.perMin.police)} | ${ci1(s.perMin.chainLinks)} | ${ci1(s.perMin.chainExpl)} | ${ci1(s.perMin.destroyed)} | ${f0(s.perMin.score.value)} | ${ci1(s.perMin.itemsUsed)} |`);

L.push("", "## 5. 코인과 보상", "");
L.push("| 그룹 | 코인/분 | 판당 코인 | 보상 내역(결과별: 판, 기본, 유지, 보너스, 합계, 평균 배율) | 불변식 위반 |");
L.push("|---|---|---|---|---|");
for (const [k, s] of S) {
  const p = s.payout ? Object.entries(s.payout.byOutcome).map(([o, v]) => `${o}: ${v.n}판 ${f0(v.base)}/${f0(v.kept)}/${f0(v.bonus)}/${f0(v.total)} ×${f1(v.mult)} (${Object.entries(v.multDist).map(([m, c]) => `${m}:${c}`).join(" ")})`).join("; ") : "없음 (R9/R10: 판 코인 전액 지급)";
  L.push(`| ${k} | ${ci1(s.perMin.coins)} | ${ci1(s.perRun.coins)} | ${p} | ${s.payout ? s.payout.violations : "-"} |`);
}

L.push("", "## 6. 차량별", "");
L.push("| 그룹 | 차량 | 판 | 탈출/클리어 | 체포 | 파괴 | 상한 | 중앙 s | 게이트 중앙 s | 게이트 90초 이내 (전체) | 게이트 90초 이내 (90초 전 실패 제외) | 경찰/분 | 건물/분 | 연쇄/분 | 코인/분 |");
L.push("|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|");
const CARS = ["starter", "super", "mini", "monster", "armored"];
for (const [k, g] of groups) {
  const bc = groupBy(g, (r) => r.car);
  for (const car of [...bc.keys()].sort((a, b) => CARS.indexOf(a) - CARS.indexOf(b))) {
    const c = bc.get(car), s = stats(c);
    (J.groups[k].cars ||= {})[car] = s;
    L.push(`| ${k} | ${car} | ${s.n} | ${pci(s.outcomes.escaped + s.outcomes.clear, s.n)} | ${pci(s.outcomes.busted, s.n)} | ${pci(s.outcomes.wrecked, s.n)} | ${pci(s.outcomes.capped, s.n)} | ${f0(s.tMedian.value)} | ${s.open ? f0(s.gateMedian.value) : "-"} | ${s.open ? pci(s.gateIn90, s.n) : "-"} | ${s.open ? (() => { const a = c.filter((r) => r.t >= 90 || (r.gateAt != null && r.gateAt <= 90)); return pci(a.filter((r) => r.gateAt != null && r.gateAt <= 90).length, a.length); })() : "-"} | ${f1(s.perMin.police.value)} | ${f1(s.perMin.buildings.value)} | ${f1(s.perMin.chainLinks.value)} | ${f0(s.perMin.coins.value)} |`);
  }
}

L.push("", "## 7. 아이템 의존도 (같은 정책, 아이템 사용 vs +noitem)", "");
L.push("| 판 | 차량 | 아이템 사용: 실패(체포+파괴) | 아이템 없음: 실패 | 차이 %p | 아이템 사용: 코인/분 | 아이템 없음: 코인/분 |");
L.push("|---|---|---|---|---|---|---|");
for (const [k, g] of groups) {
  if (!g[0].bot.includes("+noitem")) continue;
  const base = g[0].bot.replace("+noitem", "");
  const other = groups.get(`${g[0].label} · ${base}`);
  if (!other) continue;
  for (const car of [...CARS, "전체"]) {
    const a = car === "전체" ? other : other.filter((r) => r.car === car), b = car === "전체" ? g : g.filter((r) => r.car === car);
    if (!a.length || !b.length) continue;
    const fa = a.filter((r) => r.outcome === "busted" || r.outcome === "wrecked").length, fb = b.filter((r) => r.outcome === "busted" || r.outcome === "wrecked").length;
    L.push(`| ${g[0].label} · ${base} | ${car} | ${pci(fa, a.length)} | ${pci(fb, b.length)} | ${f0((fb / b.length - fa / a.length) * 100)} | ${f0(pooledRate(a, (r) => r.coins, (r) => r.min).value)} | ${f0(pooledRate(b, (r) => r.coins, (r) => r.min).value)} |`);
  }
}
L.push("", "아이템 획득 출처 (판당 평균 개수):", "");
for (const [k, s] of S) if (s.sources) L.push(`- ${k}: ` + (Object.entries(s.sources).map(([a, v]) => `${a} ${f1(v)}`).join(", ") || "없음") + ` · 사용 ${f1(s.perRun.used)}/판`);

// Strategy economics (exploit probes): payout per run and per minute, the
// level the bot decided at vs the level the game paid, run-coin earning
// rate by time band (from the 10 s running totals; farming shows here).
L.push("", "## 8. 전략별 경제 (악용 검사)", "");
L.push("| 그룹 | 판 | 탈출 | 판당 지급 | 지급/분 | 탈출 시 평균 배율 | 결정 시 WANTED | 지급 단계(유지) | 판 코인/분 0–60 s | 60–120 | 120–180 | 180–240 | 240–300 |");
L.push("|---|---|---|---|---|---|---|---|---|---|---|---|---|");
const BANDS = [[0, 60], [60, 120], [120, 180], [180, 240], [240, 300]];
for (const [k, g] of groups) {
  const s = S.get(k);
  const esc = g.filter((r) => r.outcome === "escaped" && r.pay);
  const band = ([a, b]) => {
    let coins = 0, mins = 0;
    for (const r of g) {
      if (!r.cbins) continue;
      const at = (t) => (t <= 0 ? 0 : r.cbins.find((q) => q.t === t)?.coins);
      const ca = at(a), cb = at(b);
      if (ca == null || cb == null) continue;
      coins += cb - ca; mins += (b - a) / 60;
    }
    return mins ? coins / mins : null;
  };
  L.push(`| ${k} | ${s.n} | ${pci(s.outcomes.escaped, s.n)} | ${ci1(s.perRun.coins)} | ${ci1(s.perMin.coins)} | ${f1(mean(esc.map((r) => r.pay.multiplier)))} | ${f1(mean(esc.map((r) => r.levelAtDecision).filter((v) => v != null)))} | ${f1(mean(esc.map((r) => r.heldLevel).filter((v) => v != null)))} | ${BANDS.map((b) => f0(band(b))).join(" | ")} |`);
}
L.push("", "(판 코인/분: 그 구간을 끝까지 달린 판의 10초 누적 코인 차이. 파밍이 통하면 뒤 구간이 줄지 않습니다.)", "");
L.push("### 포위·MONSTER 타고 넘기", "");
for (const [k, g] of groups) {
  const m = g.filter((r) => r.car === "monster" && r.climbs != null);
  if (!m.length) continue;
  L.push(`- ${k} MONSTER ${m.length}판: 판당 경찰차 타고 넘기 ${f1(mean(m.map((r) => r.climbs)))}, 그중 포위 차량 ${f1(mean(m.map((r) => r.climbedCordon || 0)))}, 포위 시작 ${f1(mean(m.map((r) => r.cordons)))}, 체포 ${pci(m.filter((r) => r.outcome === "busted").length, m.length)}`);
}

fs.mkdirSync(opt("out") || specs[specs.length - 1].dir, { recursive: true });
const outDir = opt("out") || specs[specs.length - 1].dir;
fs.writeFileSync(path.join(outDir, "chaos-r11.md"), L.join("\n") + "\n");
fs.writeFileSync(path.join(outDir, "chaos-r11.json"), JSON.stringify(J, null, 1));
console.error(`[chaos-r11-report] ${rows.length} runs, ${groups.size} groups -> ${outDir}/chaos-r11.md`);
