// CHASE CITY continuous-play soak in a real page (10th round).
//
// Drives the game's own UI in Chromium for N runs in a row and records, per
// run, what would grow if something leaked: JS heap after a forced GC, DOM
// nodes, event listeners (all, and on window / document), Three.js renderer
// memory (geometries, textures, programs) and scene objects, live sound
// voices, pending timers / intervals, live workers, localStorage size and
// writes, frame time, and the wallet against every payout the game made.
//
//   node scripts/soak-browser.mjs --port 5315 --runs 100 [--device desktop|phone] [--out file.jsonl] [--modes chaosMode]
//   (a dev server must be running: npx vite --config vite.test.config.js --host 127.0.0.1 --port 5315)
//
// What is real and what is forced:
//   * Every screen change goes through the real buttons (result RETRY /
//     HOME / NEXT, the title, map, mode and vehicle pages, the pause popup
//     with RESTART / main screen and its confirmation, the ad CONTINUE and
//     x2 buttons). Driving is real input (arrow keys on desktop, held
//     touches on the phone's steering zone).
//   * A software-rendered page runs a few frames a second, so a run is not
//     played to its natural end: after a few seconds of driving its end is
//     forced through the game's OWN end checks, and the page's frame loop
//     then ends the run and shows the result exactly as in play:
//       timeout  the mission clock (mission.extraTime) or the CHAOS clock
//                (elapsed) moved to its last moment -> "timeout" / CHAOS CLEAR
//       wrecked  durability (sim.hp) to 0 -> "destroyed"
//       success  missions.js completeMission(sim) (the call a clear makes)
//       busted   sim.result = "arrested" (the BUSTED hold, then the result)
//     11th round, CHAOS open run (sim.chaosRun.open; no clock): "timeout" and
//     "success" become an ESCAPE - the gate opened by the developer hook
//     (chaos-open.js devOpenGate) if it is not open yet, and the car put
//     just before the gate line heading out, so the game's own crossing
//     check (escape.js crossedExit) ends the run. Its payout
//     (chaosRun.payout) is then checked: coins paid = payout.total, no
//     mission base on top, x2 = the escape bonus, a run left mid-way pays
//     the kept share, and the r11-metrics.mjs invariants.
//   * A rewarded-ad provider that always rewards after 0.2 s is registered
//     (window.CHASE_CITY_AD_PROVIDER, the host hook), so CONTINUE and x2
//     can be tested. No network, nothing is sent anywhere.
//   * Needs ?debug (window.__CHASE__) for the reads; ?debug also makes every
//     car usable (no purchase), as in the automated tests.
import fs from "node:fs";
import pw from "/opt/node-tools/node_modules/playwright-core/index.js";
import { payoutViolations } from "./r11-metrics.mjs";
const { chromium, devices } = pw;

const arg = (k, d) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > 0 ? process.argv[i + 1] : d;
};
const PORT = +arg("port", 5315), RUNS = +arg("runs", 100), DEVICE = arg("device", "desktop"), OUT = arg("out", null), EXTRA = arg("query", "");
const out = OUT ? fs.createWriteStream(OUT) : process.stdout;
const log = (o) => out.write(JSON.stringify(o) + "\n");

// (--modes chaosMode: only those missions, e.g. the 11th-round CHAOS soak.)
const MODES = arg("modes", "targetHunt,coinRush,cargoRun,survival60,chaosMode").split(",");
const MAPS = ["downtown", "port"];
const CARS = ["starter", "super", "mini", "monster", "armored"];
const ENDS = ["timeout", "wrecked", "success", "busted"];
// The flow that follows each run's result (cycled).
const FLOWS = ["retry", "home", "continue", "next", "optRestart", "optMain", "retry2x", "pauseIdle", "resize", "hidden", "double"];

const INIT = () => {
  const T = (window.__SOAK__ = { timers: new Map(), intervals: new Set(), workers: 0, live: new Set(), ls: {}, frames: [], pays: [] });
  const st = window.setTimeout.bind(window), ct = window.clearTimeout.bind(window), si = window.setInterval.bind(window), ci = window.clearInterval.bind(window);
  window.setTimeout = (fn, ms, ...a) => {
    const id = st(() => {
      T.timers.delete(id);
      if (typeof fn === "function") fn(...a);
    }, ms);
    T.timers.set(id, ms);
    return id;
  };
  window.clearTimeout = (id) => (T.timers.delete(id), ct(id));
  window.setInterval = (fn, ms, ...a) => {
    const id = si(fn, ms, ...a);
    T.intervals.add(id);
    return id;
  };
  window.clearInterval = (id) => (T.intervals.delete(id), ci(id));
  const W = window.Worker;
  if (W)
    window.Worker = class extends W {
      constructor(...a) {
        super(...a);
        T.workers++;
        T.live.add(this);
        this.addEventListener("message", () => {}, { once: true });
      }
      terminate() {
        T.live.delete(this);
        return super.terminate();
      }
    };
  const set = Storage.prototype.setItem;
  Storage.prototype.setItem = function (k, v) {
    T.ls[k] = (T.ls[k] || 0) + 1;
    return set.call(this, k, v);
  };
  let last = 0;
  const loop = (t) => {
    if (last) T.frames.push(t - last);
    if (T.frames.length > 2000) T.frames.splice(0, 1000);
    last = t;
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  window.CHASE_CITY_AD_PROVIDER = { isReady: () => true, showRewarded: () => new Promise((r) => st(() => r({ rewarded: true }), 200)) };
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const browser = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium", args: ["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const ctxOpts = DEVICE === "phone" ? { ...devices["iPhone 13"] } : { viewport: { width: +arg("width", 1100), height: +arg("height", 740) } };
  delete ctxOpts.defaultBrowserType;
  const context = await browser.newContext(ctxOpts);
  await context.addInitScript(INIT);
  const page = await context.newPage();
  const errors = [], consoleErrors = [];
  page.on("pageerror", (e) => errors.push(String(e.message || e).slice(0, 300)));
  page.on("console", (m) => m.type() === "error" && consoleErrors.push(m.text().slice(0, 300)));
  page.on("response", (r) => r.status() >= 400 && consoleErrors.push(`${r.status()} ${r.url()}`));
  const cdp = await context.newCDPSession(page);
  await cdp.send("Performance.enable");
  await page.goto(`http://127.0.0.1:${PORT}/?debug${EXTRA}`);
  await page.waitForFunction(() => window.__CHASE__ && !document.querySelector("#home").hidden, null, { timeout: 180000 });
  // The payout log: every progress.pay() call and what it returned.
  await page.evaluate(() => {
    const P = window.__CHASE__.progress, pay = P.pay.bind(P), T = window.__SOAK__;
    T.credits0 = P.credits;
    P.pay = (k, part, amount) => {
      const got = pay(k, part, amount);
      T.pays.push({ run: +String(k).split(":")[1], part, amount, got });
      return got;
    };
  });
  const st = () => page.evaluate(() => window.__CHASE__.state);
  // (Waits without keeping an element handle: a handle that is never
  // released keeps its element alive in the page, so every menu card
  // rebuilt since would count as a leaked DOM node.)
  const waitShown = (sel) =>
    page.waitForFunction((sel) => {
      const el = document.querySelector(sel);
      return !!el && el.getClientRects().length > 0 && !el.closest("[hidden]");
    }, sel, { timeout: 60000 });
  // (The real buttons, clicked in the page once visible: Playwright's own
  // click waits for the element to stay still over several frames, which
  // is seconds per click at a software-rendered page's few frames a second.)
  const click = async (sel) => {
    await waitShown(sel);
    await page.evaluate((sel) => document.querySelector(sel).click(), sel);
  };
  const visible = (sel) => page.locator(sel).first().isVisible();
  let combo = 0;
  // (Every mode on both maps; the car changes too, every time.)
  const NM = MODES.length;
  const target = () => ({ mode: MODES[combo % NM], map: MAPS[Math.floor(combo / NM) % 2], car: CARS[(combo * 2 + Math.floor(combo / NM)) % 5] });

  // Mode page (missions) -> mode card -> vehicle page -> car -> START.
  async function pickAndStart({ mode, map, car }, from = "missions") {
    if (from === "title") {
      await click("#tp-play");
      await click(`#map-list [data-map="${map}"]`);
    } else if (from === "missions") {
      await click("#home-back");
      await click(`#map-list [data-map="${map}"]`);
    }
    await click(`#home-missions [data-map="${map}"][data-mission="${mode}"]`);
    await waitShown("#garage-ok");
    await click(`#garage-cars [data-vehicle="${car}"]`);
    await click("#garage-ok");
  }
  async function waitRunning() {
    await page.waitForFunction(() => window.__CHASE__.state === "running" && window.__CHASE__.sim.elapsed > 0.2, null, { timeout: 120000 });
  }
  // Real input for `ms`: steering left / right in turns (keys or touches).
  async function drive(ms) {
    const t0 = Date.now();
    let left = true;
    while (Date.now() - t0 < ms) {
      if (DEVICE === "phone") {
        const vp = page.viewportSize();
        const x = left ? vp.width * 0.2 : vp.width * 0.8, y = vp.height * 0.8;
        await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y, id: 1 }] });
        await sleep(600);
        await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      } else {
        const k = left ? "ArrowLeft" : "ArrowRight";
        await page.keyboard.down(k);
        await sleep(600);
        await page.keyboard.up(k);
      }
      left = !left;
      await sleep(150);
    }
  }
  async function forceEnd(kind) {
    // (11th round open run, an escape: the car is put before the gate line
    // again until the game's own crossing check ends the run - a car that
    // hits something on the way gets another try; after 4, it is wrecked.)
    if ((kind === "timeout" || kind === "success") && (await page.evaluate(() => !!window.__CHASE__.sim.chaosRun?.open))) {
      for (let k = 0; k < 4; k++) {
        await page.evaluate(async () => {
          const s = window.__CHASE__.sim;
          if (s.result) return;
          if (!s.chaosRun.gate) (await import("/src/game/chaos-open.js")).devOpenGate(s);
          const e = s.escape?.exit;
          if (!e) return void (s.hp = 0);
          const g = e.gate ?? 140, t = g - (e.x * e.dx + e.z * e.dz) - 3, p = s.player;
          p.x = e.x + e.dx * t;
          p.z = e.z + e.dz * t;
          p.angle = Math.atan2(-e.dx, -e.dz);
          p.vx = e.dx * 18;
          p.vz = e.dz * 18;
          if ("speed" in p) p.speed = 18;
        });
        const ok = await page.waitForFunction(() => window.__CHASE__.sim.result, null, { timeout: 8000 }).then(() => true, () => false);
        if (ok) break;
        if (k === 3) await page.evaluate(() => (window.__CHASE__.sim.hp = 0));
      }
      await page.waitForFunction(() => window.__CHASE__.state === "over" && !document.querySelector("#overlay").hidden, null, { timeout: 60000 });
      return;
    }
    await page.evaluate(async (kind) => {
      const s = window.__CHASE__.sim;
      if (s.result) return;
      // (11th round open run: a clock end or a clear is an escape through the gate.)
      if (s.chaosRun?.open && (kind === "timeout" || kind === "success")) {
        if (!s.chaosRun.gate) (await import("/src/game/chaos-open.js")).devOpenGate(s);
        const e = s.escape?.exit;
        if (e) {
          const g = e.gate ?? 140, t = g - (e.x * e.dx + e.z * e.dz) - 3, p = s.player;
          p.x = e.x + e.dx * t;
          p.z = e.z + e.dz * t;
          p.angle = Math.atan2(-e.dx, -e.dz);
          p.vx = e.dx * 18;
          p.vz = e.dz * 18;
          if ("speed" in p) p.speed = 18;
          return;
        }
        s.hp = 0;
        return;
      }
      if (kind === "wrecked") s.hp = 0;
      else if (kind === "busted") {
        s.result = "arrested";
        // (Set outside a step: the open run is settled as the next step's
        // updateMission would - chaos-run.js settleChaosRun.)
        if (s.chaosRun?.open) (await import("/src/game/chaos-run.js")).settleChaosRun(s);
      }
      else if (kind === "success") (await import("/src/game/missions.js")).completeMission(s);
      else if (s.chaosRun?.length > 0) s.elapsed = Math.max(s.elapsed, s.chaosRun.length - 0.1);
      else if (s.mission.definition.timeLimit != null) s.mission.extraTime = s.elapsed + 0.1 - s.mission.definition.timeLimit;
      else s.hp = 0;
    }, kind);
    await page.waitForFunction(() => window.__CHASE__.state === "over" && !document.querySelector("#overlay").hidden, null, { timeout: 60000 });
  }
  const runInfo = () =>
    page.evaluate(() => {
      const C = window.__CHASE__, s = C.sim;
      return { run: s.runNumber, mission: s.missionId, map: s.mapId, car: s.vehicleId, result: s.result, runCoins: s.runCoins || 0, credits: s.credits || 0, open: !!s.chaosRun?.open, payout: s.chaosRun?.payout ? { ...s.chaosRun.payout } : null, escapedAt: s.chaosRun?.escapedAt ?? null, elapsed: Math.round(s.elapsed * 10) / 10, continued: !!s.mission.continued, earnedText: document.querySelector("#result-earned")?.textContent || "" };
    });
  async function sample() {
    await cdp.send("HeapProfiler.collectGarbage");
    await cdp.send("HeapProfiler.collectGarbage");
    const heap = await cdp.send("Runtime.getHeapUsage");
    const { metrics } = await cdp.send("Performance.getMetrics");
    const m = Object.fromEntries(metrics.map((x) => [x.name, x.value]));
    const listeners = {};
    for (const expr of ["window", "document"]) {
      const { result } = await cdp.send("Runtime.evaluate", { expression: expr });
      const { listeners: l } = await cdp.send("DOMDebugger.getEventListeners", { objectId: result.objectId });
      listeners[expr] = l.length;
      await cdp.send("Runtime.releaseObject", { objectId: result.objectId });
    }
    const pageStats = await page.evaluate(() => {
      const C = window.__CHASE__, T = window.__SOAK__, r = C.renderer.renderer, s = C.sim;
      let objects = 0;
      C.renderer.scene.traverse(() => objects++);
      let lsBytes = 0;
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        lsBytes += k.length + (localStorage.getItem(k) || "").length;
      }
      const loc = C.renderer.locations;
      return {
        geometries: r.info.memory.geometries,
        textures: r.info.memory.textures,
        programs: r.info.programs?.length ?? null,
        objects,
        sceneChildren: C.renderer.scene.children.length,
        voices: C.audio.voices?.size ?? null,
        timers: T.timers.size,
        intervals: T.intervals.size,
        workersLive: T.live.size,
        workers: T.workers,
        lsBytes,
        lsWrites: { ...T.ls },
        credits: C.progress.credits,
        paidRuns: C.progress.data.paidRuns.length,
        sim: { wrecks: s.wrecks.length, pickups: s.pickups.length, events: s.events.length, blastQueue: s.blastQueue.length, police: s.police.length, traffic: s.city?.traffic?.length ?? 0, cityEvents: s.city?.events?.length ?? 0, blastListeners: s.blastListeners?.length ?? 0 },
        locFx: loc?.fx?.length ?? null,
      };
    });
    return { heapMB: Math.round((heap.usedSize / 1048576) * 10) / 10, nodes: m.Nodes, jsListeners: m.JSEventListeners, documents: m.Documents, layoutObjects: m.LayoutObjects, listeners, ...pageStats };
  }
  const frameStats = () =>
    page.evaluate(() => {
      const f = window.__SOAK__.frames.slice().sort((a, b) => a - b);
      window.__SOAK__.frames.length = 0;
      if (!f.length) return null;
      return { n: f.length, avg: Math.round((f.reduce((a, b) => a + b, 0) / f.length) * 10) / 10, p95: Math.round(f[Math.floor(f.length * 0.95)]) };
    });

  // ---- the soak ----
  const startedAt = Date.now();
  const firstCombo = target();
  await pickAndStart(firstCombo, "missions");
  const checks = [];
  for (let i = 0; i < RUNS; i++) {
    await waitRunning();
    await page.evaluate(() => (window.__SOAK__.frames.length = 0));
    const flow = FLOWS[i % FLOWS.length], end = ENDS[i % ENDS.length];
    const note = {};
    // Mid-run events before the end.
    if (flow === "optRestart" || flow === "optMain") {
      await drive(1500);
      await click("#pause");
      await page.waitForFunction(() => window.__CHASE__.state === "paused");
      // (Read while paused: nothing is collected between this and leaving.)
      const before = await runInfo();
      await click(flow === "optRestart" ? "#opt-restart" : "#opt-main");
      await click("#confirm-ok");
      if (flow === "optMain") {
        await waitShown("#home");
        combo++;
        await pickAndStart(target(), "missions");
      }
      await waitRunning();
      const paid = await page.evaluate((run) => window.__SOAK__.pays.filter((p) => p.run === run && p.part.startsWith("coins")).reduce((a, p) => a + p.got, 0), before.run);
      note.leftRun = { run: before.run, runCoins: before.runCoins, coinsPaid: paid };
      if (before.open) {
        // (11th round open run: a run left mid-way pays the kept share.)
        const share = await page.evaluate(async () => (await import("/src/game/chaos-open.js")).PAYOUT.share);
        note.leftRun.owed = Math.round(before.runCoins * share);
        if (paid !== note.leftRun.owed) checks.push({ i, problem: "open run left mid-run: paid != kept share", ...note.leftRun });
      } else if (paid !== before.runCoins) checks.push({ i, problem: "coins left mid-run not paid exactly", ...note.leftRun });
    }
    if (flow === "pauseIdle") {
      await drive(800);
      await click("#pause");
      const t = await page.evaluate(() => window.__CHASE__.sim.elapsed);
      await sleep(8000);
      const t2 = await page.evaluate(() => [window.__CHASE__.state, window.__CHASE__.sim.elapsed]);
      note.pause = { state: t2[0], advanced: Math.round((t2[1] - t) * 1000) / 1000 };
      if (t2[0] !== "paused" || t2[1] !== t) checks.push({ i, problem: "pause did not hold", ...note.pause });
      await click("#opt-resume");
      await page.waitForFunction(() => window.__CHASE__.state === "running");
    }
    if (flow === "resize") {
      const vp = page.viewportSize();
      for (let k = 0; k < 3; k++) {
        await page.setViewportSize({ width: vp.height, height: vp.width });
        await sleep(400);
        await page.setViewportSize(vp);
        await sleep(400);
      }
      note.resize = await page.evaluate(() => ({ state: window.__CHASE__.state, canvas: [document.querySelector("#game").width, document.querySelector("#game").height] }));
    }
    if (flow === "hidden") {
      // (Headless Chromium keeps a page visible: the tab is "hidden" by the
      // event the browser sends, with document.hidden reporting true.)
      await drive(600);
      note.hidden = await page.evaluate(async () => {
        Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
        Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
        document.dispatchEvent(new Event("visibilitychange"));
        const a = window.__CHASE__.state;
        await new Promise((r) => setTimeout(r, 1500));
        delete document.hidden;
        delete document.visibilityState;
        document.dispatchEvent(new Event("visibilitychange"));
        return { onHide: a, after: window.__CHASE__.state };
      });
      if (note.hidden.onHide !== "paused") checks.push({ i, problem: "hidden tab did not pause", ...note.hidden });
      await click("#opt-resume");
      await page.waitForFunction(() => window.__CHASE__.state === "running");
    }
    await drive(flow === "resize" ? 1000 : 2500);
    const frames = await frameStats();
    await forceEnd(flow === "continue" ? "wrecked" : flow === "double" ? "success" : end);
    // (BUSTED: the result comes after the hold; wait until it is up.)
    await page.waitForFunction(() => document.querySelector("#result-earned")?.textContent, null, { timeout: 30000 });
    let info = await runInfo();
    // After a continue: play on and end again (paid once in total).
    if (flow === "continue") {
      const shown = await visible("#ad-continue");
      note.continue = { offered: shown };
      if (shown) {
        await page.evaluate(() => {
          const b = document.querySelector("#ad-continue");
          b.click();
          b.click(); // (mashed: the second press finds the ad busy)
        });
        await waitRunning();
        await drive(1500);
        await forceEnd("timeout");
        await page.waitForFunction(() => document.querySelector("#result-earned")?.textContent);
        info = await runInfo();
        note.continue.result = info.result;
      }
    }
    if (flow === "double") {
      const shown = await visible("#ad-double");
      note.double = { offered: shown };
      if (shown) {
        await page.evaluate(() => {
          const b = document.querySelector("#ad-double");
          b.click();
          b.click();
        });
        await page.waitForFunction(() => window.__SOAK__.pays.some((p) => p.part === "ad-double" && p.run === window.__CHASE__.sim.runNumber), null, { timeout: 10000 }).catch(() => {});
        await sleep(600);
      }
    }
    // The payouts of this run against what it earned.
    const pays = await page.evaluate((run) => window.__SOAK__.pays.filter((p) => p.run === run), info.run);
    const coinsPaid = pays.filter((p) => p.part.startsWith("coins")).reduce((a, p) => a + p.got, 0);
    const basePaid = pays.filter((p) => p.part === "base").reduce((a, p) => a + p.got, 0);
    const dblPaid = pays.filter((p) => p.part === "ad-double").reduce((a, p) => a + p.got, 0);
    const parts = pays.filter((p) => p.got > 0).map((p) => p.part);
    const dupParts = parts.filter((p, k) => parts.indexOf(p) !== k);
    if (info.open) {
      // (11th round open run: the wallet gets payout.total, nothing else;
      // x2 = the escape bonus once.)
      const rule = await page.evaluate(async () => ({ ...(await import("/src/game/chaos-open.js")).PAYOUT }));
      const oc = info.escapedAt != null ? "escaped" : info.result === "arrested" ? "busted" : info.result === "destroyed" ? "wrecked" : "other";
      const v = payoutViolations(info.payout, { outcome: oc, paid: coinsPaid, runCoins: info.runCoins, rule });
      if (v.length) checks.push({ i, problem: "open run payout", outcome: oc, v, payout: info.payout, coinsPaid });
      if (basePaid) checks.push({ i, problem: "open run: mission base paid on top of the payout", basePaid });
      if (dblPaid && dblPaid !== (oc === "escaped" ? info.payout?.bonus : 0)) checks.push({ i, problem: "open run: x2 paid != escape bonus", dblPaid, bonus: info.payout?.bonus });
      note.r11 = { outcome: oc, payout: info.payout };
    } else {
      if (coinsPaid !== info.runCoins) checks.push({ i, problem: "coins paid != run coins", coinsPaid, runCoins: info.runCoins });
      if (info.result === "success" && basePaid !== info.credits) checks.push({ i, problem: "base reward paid != mission reward", basePaid, credits: info.credits });
      if (info.result !== "success" && basePaid) checks.push({ i, problem: "base paid on a failure", basePaid });
      if (dblPaid && dblPaid !== basePaid) checks.push({ i, problem: "x2 paid != base", dblPaid, basePaid });
    }
    if (dupParts.length) checks.push({ i, problem: "a part paid twice", dupParts });
    const wallet = await page.evaluate(() => {
      const T = window.__SOAK__;
      return { credits: window.__CHASE__.progress.credits, expected: T.credits0 + T.pays.reduce((a, p) => a + p.got, 0) };
    });
    if (Math.abs(wallet.credits - wallet.expected) > 1e-6) checks.push({ i, problem: "wallet != start + payouts", ...wallet });
    const s = await sample();
    log({ i, flow, end, ...info, frames, note, coinsPaid, basePaid, dblPaid, wallet: wallet.credits, errors: errors.length, consoleErrors: consoleErrors.length, wallS: Math.round((Date.now() - startedAt) / 1000), ...s });
    // ---- the flow to the next run ----
    if (flow === "retry2x") {
      const n0 = info.run;
      await page.evaluate(() => {
        const b = document.querySelector("#restart");
        b.click();
        b.click();
        b.click();
      });
      await waitRunning();
      const n1 = await page.evaluate(() => window.__CHASE__.sim.runNumber);
      if (n1 !== n0 + 1) checks.push({ i, problem: "mashed RETRY started more than one run", from: n0, to: n1 });
    } else if (flow === "home") {
      await click("#open-select");
      await waitShown("#tp-play");
      combo++;
      await pickAndStart(target(), "title");
    } else if (flow === "next" && (await visible("#next-mission"))) {
      await click("#next-mission");
      await waitShown("#garage-ok");
      await click(`#garage-cars [data-vehicle="${CARS[i % 5]}"]`);
      await click("#garage-ok");
    } else {
      await click("#restart");
    }
  }
  await waitRunning();
  const summary = { summary: true, device: DEVICE, runs: RUNS, wallS: Math.round((Date.now() - startedAt) / 1000), errors, consoleErrors: [...new Set(consoleErrors)].slice(0, 20), checks };
  log(summary);
  await browser.close();
  if (OUT) out.end();
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
