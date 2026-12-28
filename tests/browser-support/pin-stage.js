// Shared by tests/browser/pin-arrest.spec.js and
// tests/browser-legacy/pin-arrest-oldgrid.spec.js: put a recorded pin-arrest
// moment (tests/fixtures/*.json) into the running game page and log what the
// player sees every animation frame (window.__pinLog).
import { expect } from "@playwright/test";

export async function stage(page, name) {
  await page.goto("/?debug&mission=survival60");
  await page.waitForFunction(() => window.__CHASE__);
  await page.locator("#start").click();
  await expect(page.locator("#overlay")).toBeHidden();
  await page.waitForTimeout(300);
  return page.evaluate(async (name) => {
    const { makePolice } = await import("/src/game/police.js");
    const fx = await (await fetch(`/tests/fixtures/${name}.json`)).json();
    const s = window.__CHASE__.sim;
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
    return { source: fx.source, oldRule: fx.oldRule };
  }, name);
}
