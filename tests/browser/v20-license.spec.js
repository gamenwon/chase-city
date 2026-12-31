import { test, expect } from "@playwright/test";

// Licences as a player meets them, from an empty save with real taps: a
// locked mode's exam and what it opens, the STARTER's own licence, buying a
// car, and a save from before licences. (The driving itself is stepped by a
// simple driver so a slow machine does not matter; its timing is checked in
// tests/license.test.js.)
const KEY = "chase-city-progress";
async function title(page, query = "") {
  await page.goto(`/?debug&title&seed=3&lockcars&lockmodes${query}`);
  await page.waitForFunction(() => window.__CHASE__?.state === "ready");
  await expect(page.locator("#title-page")).toBeVisible({ timeout: 120000 });
}
const running = (page) => page.waitForFunction(() => window.__CHASE__.state === "running" && window.__CHASE__.sim.elapsed > 0.2, null, { timeout: 120000 });
const data = (page) => page.evaluate(() => JSON.parse(localStorage.getItem("chase-city-progress")));
const drive = (page) =>
  page.evaluate(() => {
    const s = window.__CHASE__.sim, p = s.player;
    for (let f = 0; f < 60 * 120 && !s.result; f++) {
      const L = s.licence, t = L.tasks?.[L.index];
      if (t && L.phase === "run") {
        if (t.item === "repair") s.useItem("repair");
        if (t.item === "shield" && p.z < 12 && s.elapsed > s.shieldUntil) s.useItem("shield");
        if (t.item === "clear" && p.x > -9 && p.x < 0 && s.items.clear.count === 3) s.useItem("clear");
      }
      const c = s.checkpoints.find((x) => !x.passed) || s.mission.definition.guide?.(s) || s.target;
      let d = c ? Math.atan2(-(c.x - p.x), -(c.z - p.z)) - p.angle : 0;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      s.update(1 / 60, { left: d > 0.05, right: d < -0.05 });
    }
    return s.result;
  });

test("a locked mode: its exam opens it for every car; the reward once; an exam left can be taken again", async ({ page }) => {
  test.setTimeout(300000);
  await title(page);
  await page.locator("#tp-play").click();
  await page.locator("#map-ok").click();
  // CHAOS MODE is open and chosen; the four others are locked.
  await expect(page.locator("#home-missions .hm-card.exam")).toHaveCount(4);
  await expect(page.locator('#home-missions [data-mission="chaosMode"]')).toHaveAttribute("aria-current", "true");
  await expect(page.locator("#start")).toHaveText("START");
  await page.locator('#home-missions [data-mission="coinRush"]').click();
  await expect(page.locator("#start")).toHaveText("LICENSE");
  // Left halfway: still locked, still chosen.
  await page.locator("#start").click();
  await running(page);
  expect(await page.evaluate(() => window.__CHASE__.sim.missionId)).toBe("exam:coin");
  await page.locator("#pause").click();
  await page.locator("#opt-main").click();
  await page.locator("#confirm-ok").click();
  await expect(page.locator("#home")).toBeVisible();
  await expect(page.locator("#start")).toHaveText("LICENSE");
  expect((await data(page)).licenses.missions).toEqual({});
  // Passed.
  await page.locator("#start").click();
  await running(page);
  expect(await drive(page)).toBe("success");
  await expect(page.locator("#license-done")).toBeVisible({ timeout: 60000 });
  await expect(page.locator("#license-done-name")).toHaveText("COIN RUSH");
  await page.locator("#license-done-ok").click();
  await expect(page.locator("#home-missions .hm-card.exam")).toHaveCount(3);
  await expect(page.locator('#home-missions [data-mission="coinRush"]')).toHaveAttribute("aria-current", "true");
  await expect(page.locator("#start")).toHaveText("START");
  let d = await data(page);
  expect(d.credits).toBe(100);
  expect(d.shop?.stock ?? {}).toEqual(d.shop?.stock ? { repair: 0, shield: 0, exclusive: 0 } : {});
  // Again: no second reward.
  await page.locator("#home-license").click();
  await running(page);
  expect(await drive(page)).toBe("success");
  await expect(page.locator("#license-done")).toBeVisible({ timeout: 60000 });
  await page.locator("#license-done-ok").click();
  d = await data(page);
  expect(d.credits).toBe(100);
  expect(d.licenses.missions.coin.runs).toBe(2);
  // And the mode itself starts, as before.
  await page.locator("#start").click();
  await running(page);
  expect(await page.evaluate(() => [window.__CHASE__.sim.missionId, window.__CHASE__.sim.mapId])).toEqual(["coinRush", "downtown"]);
});

test("CAR: the STARTER licence, one area then the other; back on that car's page; practised again", async ({ page }) => {
  test.setTimeout(300000);
  await title(page);
  await page.locator("#tp-car").click();
  await expect(page.locator("#garage-license")).toContainText("미취득");
  await page.locator("#garage-license").click();
  await page.locator('#license-areas [data-area="driving"]').click();
  await running(page);
  expect(await drive(page)).toBe("success");
  await expect(page.locator("#license-done")).toBeVisible({ timeout: 60000 });
  await page.locator("#license-done-ok").click(); // (on to ITEM)
  await running(page);
  expect(await page.evaluate(() => window.__CHASE__.sim.licence.areas)).toEqual(["item"]);
  expect(await drive(page)).toBe("success");
  await expect(page.locator("#license-done-title")).toHaveText("라이센스 취득!", { timeout: 60000 });
  await page.locator("#license-done-ok").click();
  await expect(page.locator("#garage")).toBeVisible();
  await expect(page.locator("#gp-class")).toHaveText("COUPE");
  await expect(page.locator("#garage-license")).toContainText("취득 완료");
  const d = await data(page);
  expect(d.licenses.vehicles.starter.earnedAt).toBeGreaterThan(0);
  expect(d.credits).toBe(0);
  await page.locator("#garage-license").click();
  await expect(page.locator("#license-start")).toHaveText("다시 연습");
  await page.locator("#license-back").click();
  await expect(page.locator("#garage")).toBeVisible();
});

test("a save from before licences: every mode open, everything kept; a car bought leads to its licence page", async ({ page }) => {
  test.setTimeout(240000);
  const old = { version: 1, credits: 2000, missions: { coinRush: { plays: 2, clears: 1, bestTime: 41 } }, vehicles: { owned: ["starter"], selected: "starter" }, lastMission: "trainDrive", lastMap: "downtown", paidRuns: [] };
  await page.addInitScript(([k, v]) => localStorage.getItem(k) ?? localStorage.setItem(k, v), [KEY, JSON.stringify(old)]);
  await title(page);
  let d = await data(page);
  expect([d.credits, d.missions, d.vehicles]).toEqual([2000, old.missions, old.vehicles]);
  await page.locator("#tp-play").click();
  await page.locator("#map-ok").click();
  await expect(page.locator("#home-missions .hm-card.exam")).toHaveCount(0);
  await expect(page.locator("#home-missions .hm-card[aria-current]")).toHaveCount(1);
  await page.locator("#home-back").click();
  await page.locator("#map-back").click();
  await page.locator("#tp-car").click();
  await page.locator('#garage-cars [data-vehicle="mini"]').click();
  await page.locator("#garage-ok").click();
  await page.locator("#shop-confirm-ok").click();
  await page.locator("#shop-confirm-ok").click(); // (LICENSE)
  await expect(page.locator("#license-page")).toBeVisible();
  await expect(page.locator("#license-start")).toBeDisabled(); // (its course is not made yet)
  await page.locator("#license-back").click();
  await expect(page.locator("#gp-class")).toHaveText("MINI");
  await page.locator("#garage-ok").click();
  d = await data(page);
  expect([d.credits, d.vehicles.selected]).toEqual([500, "mini"]);
});
