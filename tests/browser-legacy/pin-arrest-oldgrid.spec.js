import { test, expect } from "@playwright/test";
import { writeFileSync, mkdirSync } from "node:fs";
import { stage } from "../browser-support/pin-stage.js";

// Moved from tests/browser/pin-arrest.spec.js (7th round), the test body
// unchanged. Legacy: the fixture is a moment recorded on the old fixed
// downtown grid (code 755c310) and the walls that box the car in are that
// grid's buildings; the browser game builds a generated city for every run,
// so here the car is not boxed in and drives away (no arrest is correct).
// The same fixture is still checked on the old grid by the node test
// tests/pin-arrest.test.js. See tests/browser-legacy/README.md.
const OUT = "test-results/pin";

// pinned-1100-roads-5 is not used: the full game gets out by knocking the
// lamp beside it over (see tests/pin-arrest.test.js).
for (const name of ["pinned-390-roads-9"])
  test(`boxed in by police (${name}): throttle on but no movement -> 3-2-1 countdown -> BUSTED`, async ({
    page,
  }, info) => {
    test.setTimeout(240000);
    const meta = await stage(page, name);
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

