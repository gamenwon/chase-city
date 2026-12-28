import { test, expect } from "@playwright/test";
import { writeFileSync, mkdirSync } from "node:fs";
import { stage } from "../browser-support/pin-stage.js";

// Pin arrest in the real game page: a moment recorded on the code before the
// fix (the player boxed in by parked police cars, never arrested while the
// speedometer still showed the throttle speed) is put into the running game.
// The game then runs on its own frame loop with the throttle on and no
// steering. Expected: the car does not move, the 3-2-1 countdown shows,
// BUSTED. A recorded moment where a way out existed must not be arrested.
const OUT = "test-results/pin";

// pinned-1100-roads-5 is not used: the full game gets out by knocking the
// lamp beside it over (see tests/pin-arrest.test.js).
// (pinned-390-roads-9 is in tests/browser-legacy/pin-arrest-oldgrid.spec.js:
// the walls that box it in are the old fixed downtown grid's, and the
// browser game now plays a generated city - there the car drives away.)
// The moment is played in a fixed generated city with a seeded game random
// source (pin-stage.js), so the same scenario plays on every run. Without a
// seed the walls round the recorded spot changed every run and some cities
// left a real way out (the arrest then came only as a ~7 s standoff): the
// test failed at random. City seed 11 is the recorded run's own seed; that
// this city really boxes the car in (the audit's 12 escape steerings stay
// within 9 m) is checked in node, tests/pin-arrest.test.js ("browser
// scenario").
const SEEDS = { "pinned-1100-evasive-11": 11 };
for (const name of ["pinned-1100-evasive-11"])
  test(`boxed in by police (${name}): throttle on but no movement -> 3-2-1 countdown -> BUSTED`, async ({
    page,
  }, info) => {
    test.setTimeout(240000);
    const meta = await stage(page, name, { seed: SEEDS[name] });
    expect(meta.seed).toBe(SEEDS[name]);
    expect(meta.oldRule.cordonSealed).toBe(false);
    // Countdown visible at "3", then "1", then BUSTED.
    await expect(page.locator("#arrest-countdown")).toBeVisible({ timeout: 90000 });
    await expect(page.locator("#arrest-count")).toHaveText("3");
    await expect(page.locator("#arrest-why")).toContainText("경찰차에 막혔습니다");
    await page.screenshot({ path: `${OUT}/${info.project.name}-${name}-countdown3.png` });
    await expect(page.locator("#arrest-count")).toHaveText("1", { timeout: 60000 });
    await page.screenshot({ path: `${OUT}/${info.project.name}-${name}-countdown1.png` });
    await expect(page.locator("#eyebrow")).toHaveText("BUSTED!", { timeout: 60000 });
    await page.screenshot({ path: `${OUT}/${info.project.name}-${name}-busted.png` });
    const log = await page.evaluate(() => window.__pinLog);
    mkdirSync(OUT, { recursive: true });
    writeFileSync(
      `${OUT}/${info.project.name}-${name}-log.json`,
      JSON.stringify(log),
    );
    // Stuck while "driving": the whole time before the countdown the car
    // moved under a metre, while the speedometer showed a speed.
    const before = log.filter((r) => r.countdown === null && !r.result);
    expect(before.length).toBeGreaterThan(5);
    // (Since the trapping fix the car tries to turn round after a second
    // against something, so it may shuffle a little; it still gets nowhere.)
    expect(Math.max(...before.map((r) => r.moved))).toBeLessThan(1.5);
    const counting = log.filter((r) => r.countdown !== null);
    expect(new Set(counting.map((r) => r.countdown))).toEqual(new Set(["3", "2", "1"]));
    // It counted down without restarting (game seconds).
    const span = counting.at(-1).t - counting[0].t;
    expect(span).toBeGreaterThan(2.7);
    expect(span).toBeLessThan(3.3);
    for (let i = 1; i < counting.length; i++)
      expect(counting[i].arrest).toBeGreaterThanOrEqual(counting[i - 1].arrest);
    // Pinned after 2-3 s of no movement.
    expect(counting[0].t).toBeGreaterThanOrEqual(2);
    expect(counting[0].t).toBeLessThan(3.6);
    expect(log.at(-1).result).toBe("arrested");
    info.annotations.push({
      type: "speedometer",
      description: `max shown while stuck ${Math.max(...before.map((r) => r.speedo))} km/h, moved ${Math.max(...before.map((r) => r.moved))} m`,
    });
  });

test("stuck but a real way out exists (stuck-open-1100-roads-8): no countdown, no arrest", async ({
  page,
}, info) => {
  test.setTimeout(240000);
  await stage(page, "stuck-open-1100-roads-8");
  await page.waitForFunction(
    () => (window.__pinLog.at(-1)?.t ?? 0) >= 9,
    null,
    { timeout: 180000 },
  );
  const log = await page.evaluate(() => window.__pinLog);
  expect(log.every((r) => r.countdown === null && r.result === null)).toBe(true);
  await page.screenshot({ path: `${OUT}/${info.project.name}-stuck-open.png` });
});
