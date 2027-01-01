import { test, expect } from "@playwright/test";

// 13th round: the A + B + C integration in the real page.
//  - the new vehicle models by default (player, police / traffic fleet,
//    boss in their LOW look; the car screens' pictures from the HIGH
//    renders), the earlier models with ?cars=classic;
//  - a save from the 12th round (coins, cars, CHAOS records, no licences)
//    loads whole; a CHAOS run pays its coins once (not again on the result
//    screen, nor after a reload); RETRY and the main screen work;
//  - phones: the look-ahead camera (drawn only) at 120 %, the car inside
//    the HUD-free area; ?cam=classic is the camera from before.
const KEY = "chase-city-progress";
const start = async (page, query = "") => {
  await page.goto(`/?debug&limited&seed=3${query}`);
  await page.waitForSelector("#home:not([hidden])", { timeout: 120000 });
  await page.evaluate(() => window.__CHASE__.chooseMapMission("downtown", "chaosMode"));
  await page.evaluate(() => document.querySelector("#start").click());
  await page.waitForFunction(() => window.__CHASE__.state === "running" && window.__CHASE__.sim.chaosRun && window.__CHASE__.sim.elapsed > 0.3, null, { timeout: 120000 });
};
const looks = (page) =>
  page.evaluate(() => {
    const R = window.__CHASE__.renderer;
    return { design: R.starterDesign, fleet: !!R.fleet, boss: !!R.destroyerView?.make };
  });

test("vehicles: the new models by default (player, fleet, boss), the earlier ones with ?cars=classic; car pictures load", async ({ page }) => {
  test.setTimeout(300000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await start(page);
  await page.waitForFunction(() => window.__CHASE__.renderer.fleet && window.__CHASE__.renderer.destroyerView?.make, null, { timeout: 60000 });
  expect(await looks(page)).toEqual({ design: "retro", fleet: true, boss: true });
  // The car pictures (C's renders) on the home screen and the shop.
  const imgs = await page.evaluate(async () => {
    const urls = ["starter", "super", "mini", "monster", "armored"].flatMap((id) => [`/vehicles/${id}/card.webp`, `/vehicles/${id}/front34.webp`]);
    return Promise.all(urls.map((u) => new Promise((ok) => { const i = new Image(); i.onload = () => ok([u, i.naturalWidth]); i.onerror = () => ok([u, 0]); i.src = u; })));
  });
  for (const [u, w] of imgs) expect(w, u).toBeGreaterThan(0);
  expect(await page.locator("#home-vehicle-img").getAttribute("src")).toMatch(/\/vehicles\/starter\/card\.webp$/);
  await start(page, "&cars=classic");
  await page.waitForTimeout(3000);
  expect(await looks(page)).toEqual({ design: null, fleet: false, boss: false });
  expect(errors).toEqual([]);
});

test("a 12th-round save loads whole; a CHAOS run pays once; RETRY, then the main screen", async ({ page }) => {
  test.setTimeout(300000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const rec = { score: 21000, time: 95, missions: 0, combo: 9, police: 3, buildings: 4, vehicle: "super", escaped: true };
  const old = {
    version: 1,
    credits: 3210,
    missions: { chaosMode: { plays: 4, clears: 0 } },
    vehicles: { owned: ["starter", "super"], selected: "super" },
    chaos: { downtown: { plays: 4, best: rec, byVehicle: { super: rec }, escapes: 1, records: { score: 21000, combo: 9, escapeLevel: 2 }, vehicleRecords: { super: { score: 21000, combo: 9, escapeLevel: 2 } } } },
    lastMission: "chaosMode",
    lastMap: "downtown",
    paidRuns: [],
  };
  await page.addInitScript(([k, v]) => localStorage.getItem(k) ?? localStorage.setItem(k, v), [KEY, JSON.stringify(old)]);
  await start(page);
  let d = await page.evaluate(() => window.__CHASE__.progress.data);
  expect([d.credits, d.vehicles.owned, d.vehicles.selected]).toEqual([3210, ["starter", "super"], "super"]);
  expect(d.chaos.downtown.records).toEqual(old.chaos.downtown.records);
  expect(d.chaos.downtown.vehicleRecords.super).toEqual(old.chaos.downtown.vehicleRecords.super);
  expect(await page.evaluate(() => window.__CHASE__.sim.vehicleId)).toBe("super");
  // A short run with some coins, then WRECKED.
  await page.evaluate(() => {
    const s = window.__CHASE__.sim;
    s.elapsed = Math.max(s.elapsed, 30);
    s.chaos.score += 1500;
    s.runCoins = Math.max(s.runCoins || 0, 40);
    s.hp = 0;
    s.health = 0;
    s.result = "destroyed";
  });
  await expect(page.locator("#chaos-result")).toBeVisible({ timeout: 30000 });
  const paid = await page.evaluate(() => window.__CHASE__.progress.data.credits - 3210);
  expect(paid).toBeGreaterThan(0);
  const shown = Number((await page.locator("#cr-coins").textContent()).replace(/[^\d]/g, ""));
  expect(shown).toBe(paid);
  await page.waitForTimeout(2500);
  expect(await page.evaluate(() => window.__CHASE__.progress.data.credits)).toBe(3210 + paid);
  expect(await page.evaluate(() => window.__CHASE__.progress.data.chaos.downtown.plays)).toBe(5);
  // RETRY: a new run on the same map with the same car; nothing paid again.
  await page.locator("#restart").click();
  await page.waitForFunction(() => window.__CHASE__.state === "running" && window.__CHASE__.sim.elapsed < 30 && !window.__CHASE__.sim.result, null, { timeout: 120000 });
  expect(await page.evaluate(() => [window.__CHASE__.sim.mapId, window.__CHASE__.sim.vehicleId, window.__CHASE__.progress.data.credits])).toEqual(["downtown", "super", 3210 + paid]);
  // Pause -> out to the main screen; the save is as it was.
  await page.evaluate(() => {
    const s = window.__CHASE__.sim;
    s.hp = 0;
    s.health = 0;
    s.result = "destroyed";
  });
  await expect(page.locator("#chaos-result")).toBeVisible({ timeout: 30000 });
  const paid2 = await page.evaluate(() => window.__CHASE__.progress.data.credits - 3210);
  await page.locator("#open-select").click();
  await expect(page.locator("#overlay")).toBeHidden({ timeout: 30000 });
  expect(await page.evaluate(() => window.__CHASE__.state)).not.toBe("running");
  // After a reload: the same coins (no payment repeated), the records kept.
  await page.reload();
  await page.waitForFunction(() => window.__CHASE__?.progress, null, { timeout: 120000 });
  d = await page.evaluate(() => window.__CHASE__.progress.data);
  expect(d.credits).toBe(3210 + paid2);
  expect(d.chaos.downtown.plays).toBe(6);
  expect(d.chaos.downtown.records.escapeLevel).toBe(2);
  expect(errors).toEqual([]);
});

test.describe("phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  test("camera: look-ahead drawn at 120 %, the car inside the HUD-free area; ?cam=classic the camera before", async ({ page }) => {
    test.setTimeout(300000);
    await start(page);
    const trace = await page.evaluate(async () => {
      const C = window.__CHASE__, R = C.renderer, s = C.sim;
      s.player.health = 1e9;
      const out = [];
      for (let i = 0; i < 40; i++) {
        s.arrest = 0;
        await new Promise((r) => setTimeout(r, 100));
        const p = R.cameraRig.playerScreen(s.player);
        out.push({ px: p.px, py: p.py, off: R.cameraRig.drawOffset.length(), v: Math.hypot(s.player.vx, s.player.vz) });
      }
      const safe = R.cameraRig.safe.px;
      return { out, safe, zoom: R.cameraRig.viewZoom, ahead: R.cameraRig.lookAhead, drawn: R.camera !== R.cameraRig.camera };
    });
    expect([trace.zoom, trace.ahead, trace.drawn]).toEqual([1.2, true, true]);
    for (const p of trace.out) {
      expect(p.px).toBeGreaterThan(trace.safe.left);
      expect(p.px).toBeLessThan(trace.safe.right);
      expect(p.py).toBeGreaterThan(trace.safe.top);
      expect(p.py).toBeLessThan(trace.safe.bottom);
    }
    await start(page, "&cam=classic");
    const c = await page.evaluate(() => {
      const R = window.__CHASE__.renderer;
      return [R.cameraRig.viewZoom, R.cameraRig.lookAhead, R.cameraRig.drawOffset.length()];
    });
    expect(c).toEqual([1, false, 0]);
  });
});
