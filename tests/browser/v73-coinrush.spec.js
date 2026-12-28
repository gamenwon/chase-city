import { test, expect } from "@playwright/test";

// v73 COIN RUSH: the mission card (BIG COIN x / 10 with the clock, then
// ESCAPE with the gate and BIG COIN x / 15) fits portrait and landscape
// clear of the score and the pause button; three coloured vans with their
// badges; the result screen (score, BIG COINS of 15, clear time, car, that
// car's best, NEW RECORD) and RETRY (a new random run, same car, items
// back).
const OUT = "test-results/v73";

async function play(page) {
  // (No fixed seed: RETRY must bring a new random layout.)
  await page.goto("/?debug");
  await page.waitForFunction(() => window.__CHASE__);
  await page.waitForSelector("#home:not([hidden])", { timeout: 120000 });
  await page.evaluate(() => localStorage.removeItem("chase-city-progress"));
  await page.evaluate(() => window.__CHASE__.chooseMission("coinRush"));
  await page.evaluate(() => document.querySelector("#start").click());
  await page.waitForFunction(() => window.__CHASE__.state === "running" && window.__CHASE__.sim.started, null, { timeout: 120000 });
}
const box = (page, s) => page.evaluate((s) => {
  const b = document.querySelector(s).getBoundingClientRect();
  return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height };
}, s);

test("COIN RUSH HUD, escape phase, result screen and RETRY", async ({ page }, info) => {
  test.setTimeout(300000);
  await play(page);
  const vw = page.viewportSize();
  // The card: BIG COIN 0 / 10 and 03:00, inside the screen, between the
  // score and the pause button.
  await expect(page.locator("#obj-label")).toHaveText("BIG COIN");
  await expect(page.locator("#obj-value")).toHaveText("0 / 10");
  await expect(page.locator("#obj-time")).toBeVisible();
  const card = await box(page, "#objective"), score = await box(page, "#hud-score"), pause = await box(page, "#pause");
  expect(card.l).toBeGreaterThan(score.r);
  expect(card.r).toBeLessThan(pause.l);
  expect(card.t).toBeGreaterThanOrEqual(0);
  expect(card.r).toBeLessThanOrEqual(vw.width);
  // Three vans drawn, each with its badge (5).
  await expect.poll(() => page.evaluate(() => window.__CHASE__.renderer.carrierView.state().map((v) => `${v.visible}/${v.badge}/${v.shown}`))).toEqual(["true/true/5", "true/true/5", "true/true/5"]);
  expect(await page.evaluate(() => window.__CHASE__.sim.carriers.map((t) => t.carrier.color))).toEqual(["gold", "blue", "green"]);
  await page.screenshot({ path: `${OUT}/${info.project.name}-card.png`, timeout: 120000 });

  // Ten BIG COINS in hand (as if knocked out and picked up): ESCAPE.
  const vehicle = await page.evaluate(() => {
    const s = window.__CHASE__.sim;
    s.police = [];
    for (let i = 0; i < 10; i++) s.coins.push({ id: s.coins.length, x: 0, z: 0, y: 1.9, kind: "big", big: true, rush: true, value: 10, size: 3.2, taken: true });
    s.runCoins += 100;
    return s.vehicleId;
  });
  await expect(page.locator("#obj-label")).toHaveText("ESCAPE", { timeout: 20000 });
  await expect(page.locator("#obj-note")).toHaveText("BIG COIN 10/15");
  const gate = await page.evaluate(() => window.__CHASE__.sim.escape.exit.name);
  await expect(page.locator("#obj-value")).toHaveText(gate);
  await expect(page.locator("#escape-guidance")).toBeVisible();
  const card2 = await box(page, "#objective");
  expect(card2.l).toBeGreaterThan(score.r);
  expect(card2.r).toBeLessThan(pause.l);
  await page.screenshot({ path: `${OUT}/${info.project.name}-escape.png`, timeout: 120000 });

  // Out through the gate: success and the result screen.
  await page.evaluate(() => {
    const s = window.__CHASE__.sim, e = s.escape.exit, g = e.gate ?? 140;
    const at = (f) => ({ x: e.dx * f + (e.dx === 0 ? e.x : 0), z: e.dz * f + (e.dz === 0 ? e.z : 0) });
    window.__drive = setInterval(() => {
      if (s.result) return clearInterval(window.__drive);
      s.police = [];
      s.destroyer = null;
      s.arrest = 0;
      const f = s.player.x * e.dx + s.player.z * e.dz;
      // Back onto the gate lane if behind it, drifted sideways (the gate
      // counts within 7.1 m of its centre line) or already past it off-lane;
      // otherwise a car that crossed off-centre could never finish.
      const side = (s.player.x - e.x) * e.dz - (s.player.z - e.z) * e.dx;
      if (f < g - 30 || f >= g || Math.abs(side) > 5) Object.assign(s.player, at(g - 20));
      Object.assign(s.player, { angle: Math.atan2(-e.dx, -e.dz), vx: e.dx * 22, vz: e.dz * 22 });
    }, 16);
  });
  await page.waitForFunction(() => window.__CHASE__.state === "over", null, { timeout: 120000 });
  expect(await page.evaluate(() => window.__CHASE__.sim.result)).toBe("success");
  await expect(page.locator("#rush-result")).toBeVisible();
  await expect(page.locator("#rr-big")).toHaveText("10 / 15");
  await expect(page.locator("#rr-time")).toHaveText(/^\d\d:\d\d$/);
  await expect(page.locator("#rr-new")).toBeVisible();
  const scoreText = await page.locator("#rr-score").textContent();
  expect(Number(scoreText.replace(/,/g, ""))).toBeGreaterThan(100);
  await expect(page.locator("#rr-vehicle")).not.toHaveText("-");
  await expect(page.locator("#rr-best")).toHaveText(scoreText);
  await expect(page.locator("#restart")).toHaveText("RETRY →");
  // Saved for this car.
  const rec = await page.evaluate((v) => window.__CHASE__.progress.vehicleRecord("coinRush", v), vehicle);
  expect(rec.plays).toBe(1);
  expect(rec.clears).toBe(1);
  expect(rec.bestScore).toBe(Number(scoreText.replace(/,/g, "")));
  // The panel fits the screen (RETRY reachable without scrolling sideways).
  const r = await box(page, "#restart");
  expect(r.r).toBeLessThanOrEqual(vw.width);
  // A first clear on this map: the BRONZE trophy popup (V2.0) over the
  // result for a few seconds (it may have gone already); OK closes it.
  const map = await page.evaluate(() => window.__CHASE__.sim.mapId);
  expect(await page.evaluate((m) => window.__CHASE__.progress.standardStatus(m).trophies.filter((t) => t.earned).map((t) => t.id), map)).toEqual(["bronze"]);
  await page.evaluate(() => document.querySelector("#trophy-pop button")?.click());
  await expect(page.locator("#trophy-pop")).toHaveCount(0);
  // Nothing of the game HUD over the result buttons.
  await expect(page.locator("#dock")).toBeHidden();
  const over = await page.evaluate(() => ["#restart", "#result-vehicle", "#open-select"].map((q) => document.querySelector(q)).filter((b) => b && !b.hidden && b.getBoundingClientRect().width).map((b) => {
    const r = b.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return b.contains(hit);
  }));
  expect(over.every(Boolean)).toBe(true);
  await page.screenshot({ path: `${OUT}/${info.project.name}-result.png`, timeout: 120000 });

  // RETRY: a new random run, the same car, items back, three full vans.
  const before = await page.evaluate(() => ({ seed: window.__CHASE__.sim.layout.seed, run: window.__CHASE__.sim.runNumber }));
  await page.locator("#restart").click();
  await page.waitForFunction(() => window.__CHASE__.state === "running", null, { timeout: 120000 });
  const after = await page.evaluate(() => {
    const s = window.__CHASE__.sim;
    return { seed: s.layout.seed, run: s.runNumber, vehicle: s.vehicleId, items: Object.values(s.items).map((i) => i.count), stock: s.carriers.map((t) => t.carrier.stock), big: s.coins.filter((c) => c.big).length, result: s.result };
  });
  expect(after.seed).not.toBe(before.seed);
  expect(after.run).toBe(before.run + 1);
  expect(after.vehicle).toBe(vehicle);
  expect(after.items).toEqual([3, 3, 3]); // (V2.0: three of each)
  expect(after.stock).toEqual([5, 5, 5]);
  expect(after.big).toBe(0);
  expect(after.result).toBeNull();
  await expect(page.locator("#obj-value")).toHaveText("0 / 10");
});
