import { test, expect } from "@playwright/test";

// 12th round: CHAOS MODE in the real page.
//  - the result screen shows the records (best score, best combo, highest
//    WANTED escaped at) on the map and with the car, NEW when beaten; they
//    are kept in the progress save;
//  - on a 375 x 667 phone the result screen still has no sideways scroll;
//  - the shake-off shows its callout and the HUD bar counts the gate's
//    progress (hands-off destruction at a share).
const start = async (page, query = "") => {
  await page.goto(`/?debug&limited&seed=3${query}`);
  await page.waitForSelector("#home:not([hidden])", { timeout: 120000 });
  await page.evaluate(() => window.__CHASE__.chooseMapMission("downtown", "chaosMode"));
  await page.evaluate(() => document.querySelector("#start").click());
  await page.waitForFunction(() => window.__CHASE__.state === "running" && window.__CHASE__.sim.chaosRun && window.__CHASE__.sim.elapsed > 0.3, null, { timeout: 120000 });
};
const hold = (page) => page.evaluate(() => {
  const { sim } = window.__CHASE__;
  sim.arrest = 0;
  sim.hp = sim.maxHp;
});
const escapeNow = (page) => page.evaluate(() => {
  const { sim } = window.__CHASE__;
  const e = sim.escape.exit, G = e.gate ?? 140, f = G - 4;
  const p = sim.player;
  sim.arrest = 0;
  p.x = e.dx ? e.dx * f : e.x;
  p.z = e.dz ? e.dz * f : e.z;
  p.angle = Math.atan2(-e.dx, -e.dz);
  p.vx = e.dx * 22;
  p.vz = e.dz * 22;
  p.speed = 22;
  for (const c of sim.police) if (Math.hypot(c.x - p.x, c.z - p.z) < 30) c.stunTimer = 5;
});

test("records: an escape sets best score, combo and WANTED escaped at (NEW) on the result screen; saved with the progress", async ({ page }) => {
  test.setTimeout(300000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await start(page);
  await hold(page);
  // A run that reached WANTED 3 by its own actions, held: the escape pays x1.5.
  await page.evaluate(() => {
    const { sim } = window.__CHASE__;
    const W = sim.chaosRun.wanted;
    sim.elapsed = Math.max(sim.elapsed, 60);
    W.log.push({ at: 20, level: 3 });
    W.actLog.push({ at: 20, level: 3 });
    W.level = W.actLevel = 3;
    W.heat = W.act = 130;
    W.lastGainAt = sim.elapsed;
    sim.chaos.combo.best = 17;
    sim.chaos.score += 40000;
    sim.runCoins = Math.max(sim.runCoins, 120);
  });
  await page.waitForFunction(() => window.__CHASE__.sim.chaosRun.gate && window.__CHASE__.sim.escape.phase === "open", null, { timeout: 30000 });
  await escapeNow(page);
  await page.waitForFunction(() => window.__CHASE__.sim.result === "success", null, { timeout: 30000 });
  await expect(page.locator("#overlay")).toBeVisible({ timeout: 30000 });
  const r = await page.evaluate(() => {
    const { sim, progress } = window.__CHASE__;
    return { pay: sim.chaosRun.payout, score: Math.round(sim.chaos.score), rec: progress.chaosRecords("downtown"), car: progress.chaosRecords("downtown", sim.vehicleId), all: progress.chaosRecords(null, sim.vehicleId) };
  });
  expect(r.pay.outcome).toBe("escaped");
  expect(r.pay.level).toBe(3);
  // (The combo: 17, or more if the car broke a run of things meanwhile.)
  expect(r.rec.combo).toBeGreaterThanOrEqual(17);
  expect(r.rec).toEqual({ score: r.score, combo: r.rec.combo, escapeLevel: 3 });
  expect(r.car).toEqual(r.rec);
  expect(r.all).toEqual(r.rec);
  // On the result screen: the score, the combo and the escape, each NEW.
  const map = page.locator("#cr-map-best"), car = page.locator("#cr-veh-best");
  await expect(map).toHaveText(new RegExp(`^${r.score.toLocaleString("en-US")} NEW · 콤보 ${r.rec.combo} NEW · 탈출 ★★★ NEW$`));
  await expect(car).toHaveText(/NEW/);
  // Saved: a reload reads the same records.
  await page.reload();
  await page.waitForSelector("#home:not([hidden])", { timeout: 120000 });
  expect(await page.evaluate(() => window.__CHASE__.progress.chaosRecords("downtown"))).toEqual(r.rec);
  // A second, weaker run: nothing NEW, the records shown are the bests.
  await page.evaluate(() => window.__CHASE__.chooseMapMission("downtown", "chaosMode"));
  await page.evaluate(() => document.querySelector("#start").click());
  await page.waitForFunction(() => window.__CHASE__.state === "running" && window.__CHASE__.sim.chaosRun && window.__CHASE__.sim.elapsed > 0.3, null, { timeout: 120000 });
  await hold(page);
  await page.evaluate(() => (window.__CHASE__.sim.arrest = 99));
  await expect(page.locator("#overlay")).toBeVisible({ timeout: 30000 });
  await expect(map).toHaveText(new RegExp(`^${r.score.toLocaleString("en-US")} · 콤보 ${r.rec.combo} · 탈출 ★★★$`));
  expect(errors).toEqual([]);
});

test("phone 375 x 667: the CHAOS result screen with the records has no sideways scroll; the shake-off callout and the gate bar", async ({ browser }) => {
  test.setTimeout(300000);
  const page = await browser.newPage({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await start(page);
  await hold(page);
  // The HUD bar reads the gate's progress (the score less the hands-off cut).
  await page.evaluate(() => {
    const { sim } = window.__CHASE__;
    sim.chaosRun.gateCut = 0;
    sim.chaos.score = 1234;
  });
  await expect(page.locator("#obj-value")).toHaveText(/^1,234 \/ [\d,]+$/);
  // Shaken off: level 3, out of sight while driving.
  await page.evaluate(() => {
    const { sim } = window.__CHASE__;
    const W = sim.chaosRun.wanted;
    sim.elapsed = Math.max(sim.elapsed, 80);
    for (const c of sim.police) (c.state = "wrecked"), (c.wreckAge = 0);
    W.heat = W.act = 130;
    W.lastGainAt = sim.elapsed;
    W.seenAt = sim.elapsed - 30;
    W.shakeAt = -99;
  });
  await page.waitForFunction(() => {
    const { sim } = window.__CHASE__;
    sim.player.inputAt = sim.elapsed;
    sim.arrest = 0;
    return sim.chaosRun.wanted.shakes > 0;
  }, null, { timeout: 30000, polling: 100 });
  expect(await page.evaluate(() => window.__CHASE__.sim.chaos.feed.some((f) => /추적 따돌림/.test(f.text)))).toBe(true);
  // The result screen with long record lines.
  await page.evaluate(() => {
    const { progress } = window.__CHASE__;
    progress.recordChaos("downtown", "starter", { score: 123456, combo: 88, escaped: true, escapeLevel: 5, time: 200 });
    window.__CHASE__.sim.arrest = 99;
  });
  await expect(page.locator("#overlay")).toBeVisible({ timeout: 30000 });
  await expect(page.locator("#cr-map-best")).toHaveText(/123,456 · 콤보 88 · 탈출 ★★★★★/);
  const m = await page.evaluate(() => ({ sideways: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - innerWidth, dd: document.querySelector("#cr-map-best").getBoundingClientRect().right }));
  expect(m.sideways).toBeLessThanOrEqual(0);
  expect(m.dd).toBeLessThanOrEqual(375);
  await page.screenshot({ path: "test-results/r12-phone-result.png", fullPage: false });
  expect(errors).toEqual([]);
  await page.close();
});
