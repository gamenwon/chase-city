// 10th round: local play statistics (game/play-stats.js). Stored on the
// device only, under a key of its own; a damaged value never breaks the
// game; the ring keeps the last MAX_RUNS runs; lifetime totals survive the
// ring; the summary and the CSV read what was recorded; a row is built
// from the real Simulation without changing it.
import test from "node:test";
import assert from "node:assert/strict";
import { PlayStats, STATS_KEY, STATS_VERSION, MAX_RUNS, MAX_SESSIONS, sanitizeStats, sanitizeRow, summarize, toCsv, CSV_COLUMNS, runRow, resultOf, emptyStats } from "../src/game/play-stats.js";
import { PROGRESS_KEY, DEV_PROGRESS_KEY } from "../src/game/progress.js";
import { Simulation } from "../src/game/simulation.js";
import { mapGenerator } from "../src/world/maps.js";
import { random } from "../scripts/autoplay.js";

function storage(init = {}) {
  const data = new Map(Object.entries(init));
  return { data, getItem: (k) => (data.has(k) ? data.get(k) : null), setItem: (k, v) => data.set(k, String(v)), removeItem: (k) => data.delete(k) };
}
const row = (over = {}) => ({ id: `s:${Math.random()}`, mission: "coinRush", mode: "coin", map: "downtown", car: "starter", result: "clear", dur: 60, coins: { total: 120, run: 100, reward: 20 }, ...over });

test("its own key and version; never the progress save's keys", () => {
  assert.equal(STATS_KEY, "chase-city-stats");
  assert.notEqual(STATS_KEY, PROGRESS_KEY);
  assert.notEqual(STATS_KEY, DEV_PROGRESS_KEY);
  const st = storage({ [PROGRESS_KEY]: '{"version":1,"credits":50}' });
  const s = new PlayStats(st);
  s.beginSession("abc");
  s.record(row());
  assert.equal(st.data.get(PROGRESS_KEY), '{"version":1,"credits":50}', "the progress save is untouched");
  const saved = JSON.parse(st.data.get(STATS_KEY));
  assert.equal(saved.version, STATS_VERSION);
  assert.equal(saved.runs.length, 1);
  assert.deepEqual([...st.data.keys()].sort(), [PROGRESS_KEY, STATS_KEY].sort());
});

test("missing, damaged or foreign stored values start over without throwing", () => {
  for (const raw of [null, "", "{", "null", "[]", "42", '"x"', '{"version":2,"runs":[]}', '{"version":1,"runs":"no","totals":[],"sessions":{}}'])
    assert.deepEqual(new PlayStats(storage(raw == null ? {} : { [STATS_KEY]: raw })).data, emptyStats(), String(raw));
  // A throwing storage (blocked / private mode): kept in memory for the session.
  const bad = { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); } };
  const s = new PlayStats(bad);
  assert.doesNotThrow(() => s.record(row()));
  assert.equal(s.data.runs.length, 1);
});

test("row sanitising: bad rows dropped, fields bounded, the rest kept", () => {
  const saved = {
    version: 1,
    runs: [
      row({ id: "ok" }),
      null,
      5,
      { id: "x" }, // no mission / result / dur
      row({ id: "badresult", result: "won" }),
      row({ id: "nan", dur: NaN }),
      row({ id: "neg", dur: -5, coins: { total: -3, run: "7", reward: Infinity }, collisions: "9", items: { repair: 2, shield: "x", ["k".repeat(50)]: 1 }, police: 500, dev: "yes", device: "Mozilla/5.0", streak: 0 }),
    ],
    totals: { "coin|downtown|starter": { runs: 3, clears: "2", seconds: -1, coins: 10 }, bad: null },
    sessions: [{ id: "s1", runs: 2 }, { nope: 1 }, "s"],
  };
  const out = sanitizeStats(saved);
  assert.deepEqual(out.runs.map((r) => r.id), ["ok", "neg"]);
  const neg = out.runs[1];
  assert.equal(neg.dur, 0);
  assert.deepEqual(neg.coins, { total: 0, run: 0, reward: 0, picked: 0, destruction: 0, chain: 0, city: 0, survival: 0 });
  assert.equal(neg.collisions, 0);
  assert.equal(neg.items.repair, 2);
  assert.equal(neg.items.shield, 0);
  assert.equal(neg.police, 99);
  assert.equal(neg.dev, false);
  assert.equal(neg.device, null, "only the coarse profile is kept, never a user agent");
  assert.equal(neg.streak, 1);
  assert.deepEqual(out.totals, { "coin|downtown|starter": { runs: 3, clears: 0, seconds: 0, coins: 10 } });
  assert.equal(out.sessions.length, 1);
  assert.equal(sanitizeRow(row({ result: "restart" })).result, "restart");
});

test("the ring keeps the last MAX_RUNS runs; lifetime totals keep counting", () => {
  const st = storage();
  const s = new PlayStats(st);
  s.beginSession("ring");
  for (let i = 0; i < MAX_RUNS + 37; i++) s.record(row({ id: `ring:${i}`, result: i % 2 ? "clear" : "timeout", dur: 10 }));
  assert.equal(s.data.runs.length, MAX_RUNS);
  assert.equal(s.data.runs[0].id, "ring:37");
  const t = s.data.totals["coin|downtown|starter"];
  assert.equal(t.runs, MAX_RUNS + 37);
  assert.equal(t.clears, Math.floor((MAX_RUNS + 37) / 2));
  assert.equal(t.seconds, (MAX_RUNS + 37) * 10);
  // Reloaded from storage: the same.
  const again = new PlayStats(st);
  assert.equal(again.data.runs.length, MAX_RUNS);
  assert.equal(again.data.totals["coin|downtown|starter"].runs, MAX_RUNS + 37);
  assert.ok(st.data.get(STATS_KEY).length < 600_000, `stored size ${st.data.get(STATS_KEY).length} bytes`);
  // Sessions are capped too.
  for (let i = 0; i < MAX_SESSIONS + 5; i++) {
    s.beginSession(`x${i}`);
    s.record(row({ id: `x${i}:1` }));
  }
  assert.equal(s.data.sessions.length, MAX_SESSIONS);
});

test("streaks, retries and the same run ending again (continue) replace its row", () => {
  const s = new PlayStats(storage());
  s.beginSession("sess", { dev: true, device: "mobile", build: "abc1234" });
  s.record(row({ id: "sess:1", result: "busted" }));
  s.record(row({ id: "sess:2", result: "restart" }));
  s.record(row({ id: "sess:3", result: "busted", continued: false }));
  // (run 3 continued after an ad and was cleared)
  s.record(row({ id: "sess:3", result: "clear", continued: true, dur: 80 }));
  s.record(row({ id: "sess:4", car: "mini" }));
  const r = s.data.runs;
  assert.deepEqual(r.map((x) => [x.id, x.streak]), [["sess:1", 1], ["sess:2", 2], ["sess:3", 3], ["sess:4", 1]]);
  assert.equal(r[2].result, "clear");
  assert.equal(r[2].continued, true);
  assert.equal(r[0].dev, true);
  assert.equal(r[0].device, "mobile");
  assert.equal(r[0].build, "abc1234");
  assert.deepEqual(s.data.sessions, [{ id: "sess", at: s.session.at, dev: true, device: "mobile", build: "abc1234", runs: 4, retries: 2, maxStreak: 3 }]);
  const t = s.data.totals["coin|downtown|starter"];
  assert.deepEqual(t, { runs: 3, clears: 1, seconds: 200, coins: 360 }, "the replaced row counted once");
  // A new session: the streak starts over.
  s.beginSession("next");
  s.record(row({ id: "next:1", car: "mini" }));
  assert.equal(s.data.runs.at(-1).streak, 1);
});

test("summary per mode x car: clear rate over finished attempts, medians, coins per minute", () => {
  const runs = [
    row({ result: "clear", dur: 50, coins: { total: 100 } }),
    row({ result: "clear", dur: 70, coins: { total: 140 } }),
    row({ result: "timeout", dur: 90, coins: { total: 60 } }),
    row({ result: "quit", dur: 10, coins: { total: 0 } }),
    row({ car: "mini", result: "busted", dur: 30, coins: { total: 30 }, dev: true }),
  ].map(sanitizeRow);
  const [mini, starter] = summarize(runs);
  assert.equal(starter.runs, 4);
  assert.equal(starter.attempts, 3);
  assert.equal(starter.clearRate, 66.7);
  assert.equal(starter.medianTime, 60);
  assert.equal(starter.medianClearTime, 60);
  assert.equal(starter.coinsPerMin, Math.round((10 * 300) / (220 / 60)) / 10);
  assert.deepEqual(starter.ends, { clear: 2, timeout: 1, quit: 1 });
  assert.equal(mini.clearRate, 0);
  assert.equal(summarize(runs, { dev: false }).length, 1, "developer runs can be left out");
  assert.equal(summarize(runs, { byMap: true })[0].map, "downtown");
  assert.deepEqual(summarize([]), []);
});

test("CSV: a header and one escaped line per run", () => {
  const runs = [sanitizeRow(row({ id: 'a,"b"', items: { repair: 1, shield: 2 } }))];
  const csv = toCsv(runs).split("\r\n");
  assert.equal(csv[0], CSV_COLUMNS.join(","));
  assert.ok(csv[1].startsWith('"a,""b""",'));
  assert.ok(csv[1].endsWith("repair:1;shield:2"));
  assert.equal(csv.length, 3);
  const s = new PlayStats(storage());
  s.record(row());
  assert.equal(JSON.parse(s.json()).runs.length, 1);
  s.clear();
  assert.equal(s.data.runs.length, 0);
});

test("a row from the real Simulation; the simulation is not changed by it", () => {
  const seed = 4;
  const sim = new Simulation(mapGenerator(seed, "downtown"), { mission: "chaosMode", city: true, cityProfile: "mobile", cityGenerator: mapGenerator, random: random(seed), seed, stageMap: "downtown", vehicle: "monster" });
  sim.start();
  for (let i = 0; i < 600; i++) sim.update(1 / 60, { up: true, left: i % 120 < 30 });
  const before = JSON.stringify({ e: sim.elapsed, c: sim.runCoins, h: sim.health, r: sim.result, k: [...(sim.coinKeys || [])] });
  const r = sanitizeRow(runRow(sim, { id: "t:1", result: resultOf(sim.result) || "quit", score: Math.round(sim.chaos.score), mode: "chaos" }));
  assert.equal(JSON.stringify({ e: sim.elapsed, c: sim.runCoins, h: sim.health, r: sim.result, k: [...(sim.coinKeys || [])] }), before);
  assert.equal(r.mission, "chaosMode");
  assert.equal(r.mode, "chaos");
  assert.equal(r.map, "downtown");
  assert.equal(r.car, "monster");
  assert.ok(Math.abs(r.dur - 10) < 0.2, `dur ${r.dur}`);
  assert.ok(r.police >= 1, "CHAOS police level");
  assert.equal(r.timeLimit, sim.mission.definition.timeLimit);
  assert.ok(Object.keys(r.items).length >= 2);
  assert.equal(r.coins.total, sim.runCoins);
  assert.deepEqual([resultOf("success"), resultOf("timeout"), resultOf("arrested"), resultOf("destroyed"), resultOf(null)], ["clear", "timeout", "busted", "wrecked", null]);
});
