// CHASE CITY vehicle gap report (10th round): per car (or any grouping) the
// clear rate with its 95 % Wilson interval, how runs ended, and - for runs
// measured with `gameplay-measure.mjs ... --diag` - why they failed:
// arrest countdowns started / escaped per minute, the arrest moment
// (police within 5 / 10 m, wrecks, last wall contact, boss near), slow-downs
// below the cordon start speed and what caused them, wall hits (and those
// at 18 m/s or more), time stuck, police destroyed, damage by source, the
// average ground speed; with --probe-tree runs, how often the patched
// escape probe would have found a way out at the arrest moment.
//
//   node scripts/vehicle-gap-report.mjs DIR [DIR...] [--by bot,mode,car]
//        [--modes chaos,escape] [--bots smart] [--json out.json]
//
// DIRs hold the .jsonl files of gameplay-measure.mjs (run / matrix); rows
// from several DIRs are pooled. Runs without `diag` count for the clear
// rate only.
import fs from "node:fs";
import path from "node:path";
const args = process.argv.slice(2);
const dirs = args.filter((a) => !a.startsWith("--") && !args[args.indexOf(a) - 1]?.startsWith("--"));
const opt = (k) => { const i = args.indexOf("--" + k); return i >= 0 ? args[i + 1] : null; };
const rows = [];
for (const d of dirs) for (const f of fs.readdirSync(d).filter((f) => f.endsWith(".jsonl"))) {
  for (const l of fs.readFileSync(path.join(d, f), "utf8").split("\n").filter(Boolean)) { try { rows.push(JSON.parse(l)); } catch {} }
}
export function wilson(k, n, z = 1.96) {
  if (!n) return [0, 0];
  const p = k / n, den = 1 + z * z / n, c = (p + z * z / (2 * n)) / den, h = (z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n))) / den;
  return [Math.max(0, c - h), Math.min(1, c + h)];
}
const med = (a) => { const b = a.filter((x) => x != null).sort((x, y) => x - y); return b.length ? b[Math.floor(b.length / 2)] : null; };
const mean = (a) => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
const pct = (x) => Math.round(x * 100);
const f1 = (x) => (x == null ? "-" : (Math.round(x * 10) / 10).toString());
const groupKey = opt("by") || "bot,mode,car";
const keys = groupKey.split(",");
const G = new Map();
for (const r of rows) {
  if (opt("modes") && !opt("modes").split(",").includes(r.mode)) continue;
  if (opt("bots") && !opt("bots").split(",").includes(r.bot)) continue;
  const k = keys.map((x) => r[x]).join(" ");
  if (!G.has(k)) G.set(k, []);
  G.get(k).push(r);
}
const out = [];
for (const [k, rs] of [...G].sort()) {
  const n = rs.length, c = rs.filter((r) => r.result === "success").length;
  const [lo, hi] = wilson(c, n);
  const ends = {}; for (const r of rs) ends[r.end] = (ends[r.end] || 0) + 1;
  const dg = rs.filter((r) => r.diag);
  const min = dg.reduce((a, r) => a + r.t / 60, 0);
  const sum = (f) => dg.reduce((a, r) => a + (f(r) || 0), 0);
  const eps = dg.flatMap((r) => r.diag.episodes);
  const finals = dg.map((r) => r.diag.final).filter(Boolean);
  const allEp = eps.length + finals.length;
  const kinds = {}; for (const f of finals) kinds[f.kind || "?"] = (kinds[f.kind || "?"] || 0) + 1;
  const hs = dg.flatMap((r) => r.diag.wallHitSpeeds);
  const dmg = {}; for (const r of dg) for (const [kk, v] of Object.entries(r.diag.damage || {})) dmg[kk] = (dmg[kk] || 0) + v;
  const rec = {
    key: k, n, clear: c, rate: pct(c / n), ci: [pct(lo), pct(hi)], ends,
    medT: med(rs.map((r) => r.t)),
    perMin: dg.length ? {
      arrestStarts: f1(allEp / min), escapes: f1(eps.length / min), wallHits: f1(sum((r) => r.diag.wallHits) / min), fastWall: f1(hs.filter((x) => x >= 18).length / min),
      stuckS: f1(sum((r) => r.diag.stuckS) / min), slowS: f1(sum((r) => r.diag.slowS) / min), touches: f1(sum((r) => r.diag.policeTouches) / min), near5S: f1(sum((r) => r.diag.near5S) / min),
      policeKilled: f1(sum((r) => r.policeDestroyed) / min), unstick: f1(sum((r) => r.diag.botUnstick) / min), hpLost: f1(sum((r) => r.hpLost) / min),
      itemsUsed: f1(sum((r) => Object.values(r.items || {}).reduce((a, b) => a + b.used, 0)) / min),
    } : null,
    escapeShare: allEp ? pct(eps.length / allEp) : null,
    escMedS: f1(med(eps.map((e) => e.escapedAfter))),
    epKinds: (() => { const o = {}; for (const e of eps) o[e.kind] = (o[e.kind] || 0) + 1; return o; })(),
    arrest: finals.length ? { kinds, n5: f1(mean(finals.map((f) => f.n5))), n10: f1(mean(finals.map((f) => f.n10))), wrecks6: f1(mean(finals.map((f) => f.wrecks6))), sinceWallMed: f1(med(finals.map((f) => f.epStart?.sinceWall ?? f.sinceWall))), wallLt1: pct(finals.filter((f) => (f.epStart?.sinceWall ?? 99) < 1).length / finals.length), bossNear: pct(finals.filter((f) => f.boss != null && f.boss < 25).length / finals.length), tMed: f1(med(finals.map((f) => f.t))), gsStart: f1(mean(finals.map((f) => f.epStart?.gs ?? 0))), phase: (() => { const o = {}; for (const f of finals) o[f.phase ?? "-"] = (o[f.phase ?? "-"] || 0) + 1; return o; })() } : null,
    slow: (() => { const sl = dg.filter((r) => r.diag.slowCause); if (!sl.length) return null; const m = sl.reduce((a, r) => a + r.t / 60, 0); const c = {}, ta = {}; let n = 0; for (const r of sl) { n += r.diag.slowEps; for (const [kk, v] of Object.entries(r.diag.slowCause)) c[kk] = (c[kk] || 0) + v; for (const [kk, v] of Object.entries(r.diag.slowToArrest || {})) ta[kk] = (ta[kk] || 0) + v; } const top = (o) => Object.fromEntries(Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, 6)); return { perMin: f1(n / m), cordonsPerMin: f1(sl.reduce((a, r) => a + r.diag.cordons, 0) / m), causes: top(c), toArrest: top(ta) }; })(),
    probe: (() => { const pc = dg.flatMap((r) => r.diag.probeCheck || []); if (!pc.length) return null; return { n: pc.length, origEscape: pc.filter((x) => x.orig).length, fixedEscape: pc.filter((x) => x.fixed).length }; })(),
    speed: f1(mean(rs.filter((r) => r.t > 0).map((r) => r.moved / r.t))),
    dmgPerRun: Object.fromEntries(Object.entries(dmg).map(([kk, v]) => [kk, f1(v / dg.length)])),
    hpEndMed: med(rs.map((r) => r.hpEnd)),
  };
  out.push(rec);
}
if (opt("json")) fs.writeFileSync(opt("json"), JSON.stringify(out, null, 1));
for (const r of out) {
  console.log(`${r.key.padEnd(26)} ${String(r.clear).padStart(3)}/${String(r.n).padEnd(3)} ${String(r.rate).padStart(3)}% [${r.ci[0]}-${r.ci[1]}] ${JSON.stringify(r.ends)} medT ${r.medT}`);
  if (r.perMin) console.log(`    /min ${JSON.stringify(r.perMin)} escShare ${r.escapeShare}% escMed ${r.escMedS}s epKinds ${JSON.stringify(r.epKinds)}`);
  if (r.arrest) console.log(`    arrest ${JSON.stringify(r.arrest)}`);
  if (r.slow) console.log(`    slow ${JSON.stringify(r.slow)}`);
  if (r.probe) console.log(`    probe ${JSON.stringify(r.probe)}`);
  if (r.speed) console.log(`    avg ground speed ${r.speed} m/s`);
  if (Object.keys(r.dmgPerRun).length) console.log(`    dmg/run ${JSON.stringify(r.dmgPerRun)} hpEndMed ${r.hpEndMed}`);
}
