import { test, expect } from "@playwright/test";

// 9th round: the developer test panel starts any mode with any car at once.
// ?lockcars keeps the purchase rule on (the fresh developer save owns only
// the coupe) and ?lockmodes the mission licences, so the panel itself must allow it.
const CASES = [
  ["targetHunt", "super", "downtown"],
  ["coinRush", "mini", "port"],
  ["cargoRun", "monster", "downtown"],
  ["survival60", "armored", "port"],
  ["chaosMode", "super", "port"],
];

test("developer panel: every mode with an unowned car, started at once", async ({ page }) => {
  test.setTimeout(600000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/?debug&dev&lockcars&lockmodes&limited&seed=3");
  await page.waitForSelector("#home:not([hidden])", { timeout: 120000 });
  await page.evaluate(() => window.__CHASE__.chooseMapMission("downtown", "targetHunt"));
  await page.evaluate(() => document.querySelector("#start").click());
  await page.waitForFunction(() => window.__CHASE__.state === "running", null, { timeout: 120000 });
  for (const [mode, car, map] of CASES) {
    await page.locator("#pause").click();
    await expect(page.locator("#options")).toBeVisible();
    await page.evaluate(() => (document.getElementById("opt-dev").open = true));
    await page.locator('select[aria-label="모드"]').selectOption(mode);
    await page.locator('select[aria-label="차량"]').selectOption(car);
    await page.locator('select[aria-label="맵"]').selectOption(map);
    await page.getByRole("button", { name: "이 모드로 바로 시작" }).click();
    await page.waitForFunction(
      ([m, c]) => window.__CHASE__.state === "running" && window.__CHASE__.sim.missionId === m && window.__CHASE__.sim.vehicleId === c && window.__CHASE__.sim.elapsed > 0.3,
      [mode, car],
      { timeout: 120000 },
    );
    expect(await page.evaluate(() => window.__CHASE__.sim.mapId)).toBe(map);
  }
  expect(errors).toEqual([]);
});
