// Shared by tests/browser/pin-arrest.spec.js and
// tests/browser-legacy/pin-arrest-oldgrid.spec.js: put a recorded pin-arrest
// moment (tests/fixtures/*.json) into the running game page and log what the
// player sees every animation frame (window.__pinLog).
import { expect } from "@playwright/test";

//
// seed: the generated city to play the moment in (?seed=N), plus a seeded
// game random source and no new street life (the node counterpart's setup,
// tests/pin-arrest.test.js), so the same scenario plays on every run. The
// recorded moment was taken on the old fixed downtown grid; the walls round
// it in a generated city depend on the city, so without a seed it is a
// different scenario every run (some cities leave a real way out).
export async function stage(page, name, { seed } = {}) {
  await page.goto(`/?debug&mission=survival60${seed != null ? `&seed=${seed}&tod=day` : ""}`);
  await page.waitForFunction(() => window.__CHASE__);
  await page.locator("#start").click();
  await expect(page.locator("#overlay")).toBeHidden();
  await page.waitForTimeout(300);
  return page.evaluate(async ({ name, seed }) => {
    const { makePolice } = await import("/src/game/police.js");
    const fx = await (await fetch(`/tests/fixtures/${name}.json`)).json();
    const s = window.__CHASE__.sim;
    if (seed != null) {
      // (The game's own random source, seeded as in the node test,
      // scripts/autoplay.js random(seed).)
      let n = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) >>> 0;
      s.random = () => ((n = (Math.imul(n, 1664525) + 1013904223) >>> 0), n / 4294967296);
    }
    s.reinforcementsEnabled = false;
    s.barricadesEnabled = false;
    s.barricades = [];
    s.staticSolids.push(...fx.extraSolids);
    const byId = new Map(s.city.props.map((q) => [q.id, q]));
    for (const q of fx.props) Object.assign(byId.get(q.id) || {}, q);
    s.city.grid = new Map();
    for (const q of s.city.props) {
      const k = s.city.key(q.x, q.z);
      if (!s.city.grid.has(k)) s.city.grid.set(k, []);
      s.city.grid.get(k).push(q);
    }
    s.city.parking = [];
    s.city.pedestrians = [];
    s.city.traffic = fx.traffic.map((t) => ({
      lane: { axis: "x", line: 0, dir: 1 },
      cruise: 0,
      timer: 999,
      ...t,
      state: t.state === "wreck" ? "wreck" : "yield",
    }));
    // No new pedestrians or civilian cars drive in (the frame-rate governor
    // changes the city budget with the wall-clock frame time; the map's own
    // street-life cap is not touched by it).
    if (seed != null)
      s.city.life = { ...(s.city.life || {}), peds: 0, traffic: s.city.traffic.filter((t) => !t.parked).length };
    s.refreshNavigation();
    Object.assign(s.player, fx.player);
    s.previousPlayer = { x: s.player.x, z: s.player.z };
    // The police as recorded, staying where they stood.
    s.police = fx.police.map((c) =>
      Object.assign(makePolice(c.id, c.generation), c, { stunTimer: 1e9 }),
    );
    s.cordon = null;
    s.roadblock = null;
    s.cordonCooldownUntil = Infinity;
    s.roadblockCooldownUntil = Infinity;
    s.openEscape = () => {};
    s.arrest = 0;
    s.motionSamples = [];
    s.pin.samples = [];
    // Record what the player sees, every animation frame.
    const log = (window.__pinLog = []);
    const t0 = s.elapsed;
    const start = { x: s.player.x, z: s.player.z };
    const watch = () => {
      const box = document.getElementById("arrest-countdown");
      log.push({
        t: +(s.elapsed - t0).toFixed(3),
        moved: +Math.hypot(s.player.x - start.x, s.player.z - start.z).toFixed(3),
        // (v71: no speedometer on screen; the speed it showed.)
        speedo: Math.round(s.started && !s.result ? Math.hypot(s.player.vx, s.player.vz) * 3.6 : 0),
        countdown: box.hidden ? null : document.getElementById("arrest-count").textContent,
        why: box.hidden ? null : document.getElementById("arrest-why").textContent,
        arrest: +s.arrest.toFixed(3),
        pin: s.pin.reason,
        result: s.result,
      });
      if (!s.result || log.at(-2)?.result !== s.result) requestAnimationFrame(watch);
    };
    requestAnimationFrame(watch);
    return { source: fx.source, oldRule: fx.oldRule, seed: s.layout.seed, mapId: s.mapId, runNumber: s.runNumber };
  }, { name, seed: seed ?? null });
}
