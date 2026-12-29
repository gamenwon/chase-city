import { test, expect } from "@playwright/test";

// 10th round: the rewarded-ad connection with a host ad system that loads
// its ad after the result screen is up (a test double for the host SDK;
// no ad SDK is in the game). The continue button turns on by itself once
// the ad is ready; the game's sound is suspended while the ad is on screen
// and back after it; the run then continues once.
async function open(page) {
  await page.goto("/?debug&mission=survival60&seed=3");
  await page.waitForFunction(() => window.__CHASE__);
  await page.waitForSelector("#home:not([hidden])", { timeout: 120000 });
}

test("host ad loads late: the button enables without a callback; sound suspended during the ad", async ({ page }) => {
  test.setTimeout(240000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await open(page);
  await page.evaluate(() => {
    window.__ad = { ready: false, calls: [], finish: null };
    window.ChaseCityAds.register({
      isReady: () => window.__ad.ready,
      showRewarded: (placement) =>
        new Promise((resolve) => {
          window.__ad.calls.push(placement);
          window.__ad.audioDuring = window.__CHASE__.audio.context?.state ?? null;
          window.__ad.finish = resolve;
        }),
    });
  });
  await page.locator("#start").click();
  await page.waitForFunction(() => window.__CHASE__.state === "running" && window.__CHASE__.sim.elapsed > 0.5, null, { timeout: 120000 });
  await page.evaluate(() => {
    const sim = window.__CHASE__.sim;
    sim.hitCooldown = 0;
    sim.health = 0;
  });
  await expect(page.locator("#eyebrow")).toHaveText("WRECKED!", { timeout: 30000 });
  const cont = page.locator("#ad-continue");
  await expect(cont).toBeDisabled();
  // The ad finishes loading; the host does not call anything.
  await page.evaluate(() => (window.__ad.ready = true));
  await expect(cont).toBeEnabled({ timeout: 5000 });
  const before = await page.evaluate(() => window.__CHASE__.audio.context?.state ?? null);
  await cont.click();
  await page.waitForFunction(() => window.__ad.finish);
  // While the ad is up: the sound is suspended, the result screen stays.
  await page.waitForFunction(() => (window.__CHASE__.audio.context?.state ?? "suspended") === "suspended");
  expect(await page.evaluate(() => window.__CHASE__.state)).toBe("over");
  await page.evaluate(() => window.__ad.finish({ rewarded: true }));
  await expect(page.locator("#overlay")).toBeHidden();
  expect(await page.evaluate(() => window.__CHASE__.state)).toBe("running");
  if (before === "running") await page.waitForFunction(() => window.__CHASE__.audio.context.state === "running");
  expect(await page.evaluate(() => window.__ad.calls)).toEqual(["mission_fail_continue"]);
  expect(errors).toEqual([]);
});
