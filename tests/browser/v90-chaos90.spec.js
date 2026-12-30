import { test, expect } from "@playwright/test";

// 9th round: CHAOS MODE as a 90 s run in the real page.
//  - normal play: 90 s whatever ?chaosTime= says; no sub-mission test row
//    in the options popup;
//  - developer mode (?dev): ?chaosTime=60 and the test panel's CHAOS
//    length selector (60 / 90 / 120 s) start runs of that length.
const start = async (page) => {
  await page.waitForSelector("#home:not([hidden])", { timeout: 120000 });
  await page.evaluate(() => window.__CHASE__.chooseMapMission("downtown", "chaosMode"));
  await page.evaluate(() => document.querySelector("#start").click());
  await page.waitForFunction(() => window.__CHASE__.state === "running" && window.__CHASE__.sim.chaosRun && window.__CHASE__.sim.elapsed > 0.3, null, { timeout: 120000 });
};

// (11th round, rewritten: normal play is the open run now - no clock,
// whatever ?chaosTime= says; tests/browser/v110-r11-chaos.spec.js.)
test("normal play: the open CHAOS run (no clock, no developer length), no sub-mission test row", async ({ page }) => {
  test.setTimeout(240000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/?debug&limited&seed=3&chaosTime=60");
  await start(page);
  expect(await page.evaluate(() => [window.__CHASE__.sim.chaosRun.length, window.__CHASE__.sim.chaosRun.missions, window.__CHASE__.sim.chaosRun.current, window.__CHASE__.sim.chaosRun.open])).toEqual([0, false, null, true]);
  await expect(page.locator("#obj-label")).toHaveText(/^WANTED /);
  await page.locator("#pause").click();
  await expect(page.locator("#options")).toBeVisible();
  await expect(page.locator("#options .opt-hidden")).toBeHidden();
  await expect(page.locator("#opt-dev")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("developer mode: ?chaosTime=60, then the panel's 120 s run; the curve follows the length", async ({ page }) => {
  test.setTimeout(300000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/?debug&dev&limited&seed=3&chaosTime=60");
  await start(page);
  expect(await page.evaluate(() => window.__CHASE__.sim.chaosRun.length)).toBe(60);
  await expect(page.locator("#obj-value")).toHaveText(/^00:[56]\d$|^01:00$/);
  // The police level 2 from 13.3 s in a 60 s run (20 s of 90).
  await page.evaluate(() => {
    window.__CHASE__.sim.elapsed = 13.5;
  });
  await page.waitForFunction(() => window.__CHASE__.sim.chaosRun.stage.index === 1, null, { timeout: 60000 });
  // The panel: 120 s, a new run.
  await page.locator("#pause").click();
  await expect(page.locator("#options")).toBeVisible();
  await page.evaluate(() => (document.getElementById("opt-dev").open = true));
  const length = page.locator('select[aria-label="CHAOS 길이"]');
  await expect(length).toHaveValue("60");
  await length.selectOption("120");
  await page.getByRole("button", { name: "이 길이로 새 CHAOS 런" }).click();
  await page.waitForFunction(() => window.__CHASE__.state === "running" && window.__CHASE__.sim.chaosRun?.length === 120 && window.__CHASE__.sim.elapsed > 0.3, null, { timeout: 120000 });
  await expect(page.locator("#obj-value")).toHaveText(/^0[12]:\d\d$/);
  // (20 s of 90 is 26.7 s of 120: still level 1 at 25 s.)
  await page.evaluate(() => {
    window.__CHASE__.sim.elapsed = 25;
  });
  await page.waitForFunction(() => window.__CHASE__.sim.elapsed > 25.2, null, { timeout: 60000 });
  expect(await page.evaluate(() => window.__CHASE__.sim.chaosRun.stage.index)).toBe(0);
  // (The sub-mission switch is there for the preserved code; off.)
  await page.locator("#pause").click();
  await expect(page.locator('select[aria-label="서브 미션"]')).toHaveValue("");
  await expect(page.locator("#options .opt-hidden")).toBeVisible();
  expect(errors).toEqual([]);
});
