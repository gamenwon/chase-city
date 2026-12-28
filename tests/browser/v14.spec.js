import { test, expect } from "@playwright/test";
test("two-second road-control warning, actual barrier meshes and escape-clear navigation", async ({
  page,
}) => {
  await page.goto("/?debug&mission=survival60");
  await page.locator("#start").click();
  await page.evaluate(() => {
    const s = window.__CHASE__.sim;
    s.police = [];
    s.reinforcementsEnabled = false;
    Object.assign(s.player, { x: 0, z: 70, vx: 0, vz: -24, angle: 0 });
    s.elapsed = 7.99;
    s.update(0.02, {});
  });
  await expect(page.locator("#notice")).toContainText("2초 후 전방 도로 통제");
  const result = await page.evaluate(() => {
    const s = window.__CHASE__.sim;
    s.elapsed = 9.99;
    s.update(0.02, {});
    return {
      events: s.barricadeEvents,
      width: Math.max(s.barricades[0].w, s.barricades[0].d),
      physics: s.navigation.solids.includes(s.barricades[0]),
    };
  });
  expect(result.events[0].time).toBe(10);
  expect(result.events[0].placed).toBe(true);
  expect(result.width).toBeGreaterThanOrEqual(11);
  expect(result.physics).toBe(true);
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          window.__CHASE__.renderer.roadEvents.barriers.filter((m) => m.visible)
            .length,
      ),
    )
    .toBe(1);
  await page.evaluate(() => {
    const s = window.__CHASE__.sim;
    s.elapsed = 59.99;
    s.update(0.02, {});
  });
  await expect(page.locator("#notice")).toHaveText("ESCAPE ROUTE OPEN!");
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          window.__CHASE__.renderer.roadEvents.barriers.filter((m) => m.visible)
            .length,
      ),
    )
    .toBe(0);
  expect(
    await page.evaluate(() => window.__CHASE__.sim.barricades.length),
  ).toBe(0);
});
// (The second V1.4 test, "green outside gate ... final ESCAPED reward",
// is in tests/browser-legacy/v14-escape.spec.js: it retries through the
// pre-V2.0 result flow.)
