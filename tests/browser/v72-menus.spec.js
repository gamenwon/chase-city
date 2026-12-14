import { test, expect } from "@playwright/test";

// v72: a pause button on the main screen opens the sound switches (BGM /
// SFX, saved) and nothing else; the in-game options have RESTART (asks
// first) which plays the same map from the very start with all three items
// back; the mission card's main figure is large but stays clear of the
// score, the pause button and the car.
const OUT = "test-results/v72";

async function home(page) {
  // (?limited: the normal three-a-game items, not the QA unlimited ones.)
  await page.goto("/?debug&limited&seed=3");
  await page.waitForFunction(() => window.__CHASE__);
  await page.waitForSelector("#home:not([hidden])", { timeout: 120000 });
}
async function play(page, mission = "coinRush") {
  await home(page);
  await page.evaluate((m) => window.__CHASE__.chooseMission(m), mission);
  await page.evaluate(() => document.querySelector("#start").click());
  await page.waitForFunction(() => window.__CHASE__.state === "running" && window.__CHASE__.sim.started, null, { timeout: 120000 });
}
const shown = (page, sel) => page.evaluate((s) => {
  const e = document.querySelector(s);
  if (!e) return false;
  const r = e.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== "hidden";
}, sel);

test("main screen pause button: sound switches only, saved, X closes back to the main screen", async ({ page }, info) => {
  // (Two page loads and a game start: the 120 s default is too tight on a
  // loaded box with software WebGL - 1.9 min when it passed at load ~4.)
  test.setTimeout(240000);
  await home(page);
  await expect(page.locator("#home-pause")).toBeVisible();
  await page.locator("#home-pause").click();
  await expect(page.locator("#options")).toBeVisible();
  await expect(page.locator("#opt-title")).toHaveText("사운드");
  for (const s of ["#opt-bgm", "#opt-sfx"]) expect(await shown(page, s), s).toBe(true);
  for (const s of ["#opt-resume", "#opt-restart", "#opt-main", ".opt-control"]) expect(await shown(page, s), s).toBe(false);
  await page.screenshot({ path: `${OUT}/${info.project.name}-home-sound.png` });
  // BGM off, SFX off: shown, applied, kept.
  await page.locator("#opt-bgm").click();
  await page.locator("#opt-sfx").click();
  await expect(page.locator("#opt-bgm")).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator("#opt-sfx b")).toHaveText("OFF");
  expect(await page.evaluate(() => [localStorage.getItem("chase-city-bgm"), localStorage.getItem("chase-city-sfx")])).toEqual(["off", "off"]);
  expect(await page.evaluate(() => window.__CHASE__.state)).toBe("ready");
  await page.locator("#opt-close").click();
  await expect(page.locator("#options")).toBeHidden();
  await expect(page.locator("#home")).toBeVisible();
  // After a reload the switches say OFF; back ON again.
  await page.reload();
  await page.waitForSelector("#home:not([hidden])", { timeout: 120000 });
  await page.locator("#home-pause").click();
  await expect(page.locator("#opt-bgm b")).toHaveText("OFF");
  await page.locator("#opt-bgm").click();
  await page.locator("#opt-sfx").click();
  await expect(page.locator("#opt-sfx")).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Escape");
  await expect(page.locator("#options")).toBeHidden();
  // The in-game popup still has everything.
  await page.evaluate(() => window.__CHASE__.chooseMission("coinRush"));
  await page.evaluate(() => document.querySelector("#start").click());
  await page.waitForFunction(() => window.__CHASE__.state === "running", null, { timeout: 120000 });
  await page.locator("#pause").click();
  await expect(page.locator("#opt-title")).toHaveText("옵션");
  for (const s of ["#opt-resume", "#opt-restart", "#opt-main"]) expect(await shown(page, s), s).toBe(true);
});

test("RESTART: asks first; the same map from the start, items back, not a continue", async ({ page }, info) => {
  test.setTimeout(240000);
  await play(page, "cargoRun");
  // Play a little: time passes, two items used, some damage.
  await page.waitForFunction(() => window.__CHASE__.sim.elapsed > 1.5, null, { timeout: 120000 });
  const before = await page.evaluate(() => {
    const C = window.__CHASE__, s = C.sim;
    s.useItem("shield");
    s.useItem("clear");
    s.health = 55;
    return { seed: s.layout.seed, map: s.mapId, mission: s.missionId, run: s.runNumber, elapsed: s.elapsed, counts: Object.values(s.items).map((i) => i.count) };
  });
  expect(before.counts).toEqual([3, 2, 2]); // (V2.0: three of each)
  await page.locator("#pause").click();
  await expect(page.locator("#opt-restart")).toBeVisible();
  // Cancel: still paused, nothing reset.
  await page.locator("#opt-restart").click();
  await expect(page.locator("#main-confirm")).toBeVisible();
  await expect(page.locator("#confirm-title")).toHaveText("처음부터 다시 시작할까요?");
  // One popup, both answers in view: CANCEL on top, the action right under
  // it, the same width (no sideways scroll to find it).
  const lay = await page.evaluate(() => {
    const r = (s) => document.querySelector(s).getBoundingClientRect();
    const c = r("#confirm-cancel"), o = r("#confirm-ok"), box = document.querySelector("#options .popup-box");
    const inView = (b) => b.left >= 0 && b.top >= 0 && b.right <= innerWidth && b.bottom <= innerHeight && b.width > 0;
    return { stacked: c.bottom <= o.top, sameWidth: Math.abs(c.left - o.left) < 1 && Math.abs(c.right - o.right) < 1, inView: inView(c) && inView(o), scroll: box.scrollHeight > box.clientHeight + 1, others: getComputedStyle(document.querySelector("#opt-resume")).display };
  });
  expect(lay).toEqual({ stacked: true, sameWidth: true, inView: true, scroll: false, others: "none" });
  await page.screenshot({ path: `${OUT}/${info.project.name}-restart-confirm.png` });
  await page.locator("#confirm-cancel").click();
  await expect(page.locator("#main-confirm")).toBeHidden();
  expect(await page.evaluate(() => [window.__CHASE__.state, window.__CHASE__.sim.runNumber])).toEqual(["paused", before.run]);
  // Main screen confirm still says main screen.
  await page.locator("#opt-main").click();
  await expect(page.locator("#confirm-title")).toHaveText("메인 화면으로 나갈까요?");
  await page.locator("#confirm-cancel").click();
  // Restart for real.
  await page.locator("#opt-restart").click();
  await expect(page.locator("#confirm-ok")).toHaveText("다시 시작");
  await page.locator("#confirm-ok").click();
  await expect(page.locator("#options")).toBeHidden();
  await expect(page.locator("#home")).toBeHidden();
  const after = await page.evaluate(() => {
    const C = window.__CHASE__, s = C.sim;
    return { state: C.state, started: s.started, seed: s.layout.seed, map: s.mapId, mission: s.missionId, run: s.runNumber, elapsed: s.elapsed, counts: Object.values(s.items).map((i) => i.count), shield: s.shieldUntil > s.elapsed, health: s.health, result: s.result, continued: !!s.mission.continued, delivered: s.cargo?.delivered || 0 };
  });
  expect(after.state).toBe("running");
  expect(after.started).toBe(true);
  expect(after.seed).toBe(before.seed);
  expect(after.map).toBe(before.map);
  expect(after.mission).toBe(before.mission);
  expect(after.run).toBe(before.run + 1);
  expect(after.elapsed).toBeLessThan(before.elapsed);
  expect(after.counts).toEqual([3, 3, 3]);
  expect(after.shield).toBe(false);
  expect(after.health).toBe(100);
  expect(after.result).toBeNull();
  expect(after.continued).toBe(false);
  expect(after.delivered).toBe(0);
  await expect(page.locator("#obj-value")).toHaveText(/^0 \/ \d+$/);
  await expect(page.locator('#items [data-item="clear"] .qty')).toHaveText("3", { timeout: 20000 });
  await page.screenshot({ path: `${OUT}/${info.project.name}-restarted.png` });
});

test("mission card: big figure, clear of score / pause, the car below it", async ({ page }, info) => {
  await play(page, "coinRush");
  const r = await page.evaluate(() => {
    const box = (s) => { const b = document.querySelector(s).getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; };
    return {
      size: parseFloat(getComputedStyle(document.querySelector("#obj-value")).fontSize),
      obj: box("#objective"), score: box("#hud-score"), pause: box("#pause"),
      vh: innerHeight, vw: innerWidth,
    };
  });
  expect(r.size).toBeGreaterThanOrEqual(r.vh < 520 ? 28 : 30);
  expect(r.obj.l).toBeGreaterThan(r.score.r);
  expect(r.obj.r).toBeLessThan(r.pause.l);
  // (A third of the screen at most, even on a short landscape phone.)
  expect(r.obj.b).toBeLessThan(r.vh * (r.vh < 520 ? 0.24 : 0.14));
  // The camera's safe area starts under the card; the car is inside it.
  await expect.poll(() => page.evaluate(() => window.__CHASE__.renderer.cameraRig.safe?.px?.top), { timeout: 20000 }).toBeGreaterThanOrEqual(r.obj.b);
  const safe = await page.evaluate(() => window.__CHASE__.renderer.cameraRig.safe.px);
  const car = await page.evaluate(() => window.__CHASE__.renderer.playerScreen());
  expect(car.py).toBeGreaterThan(safe.top);
  expect(car.py).toBeLessThan(safe.bottom);
  await page.screenshot({ path: `${OUT}/${info.project.name}-card.png` });
});
