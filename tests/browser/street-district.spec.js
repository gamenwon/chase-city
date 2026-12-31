import { test, expect } from "@playwright/test";

// The graphics test district (street.html, in review). Every look must leave
// the rules alone: the same drive ends the same, wall for wall.
const open = async (page, query = "") => {
  await page.goto(`/street.html${query}`);
  await page.waitForFunction(() => window.__STREET__, null, { timeout: 90000 });
  await page.waitForSelector(".bar");
};

test("the same drive ends the same in every look", async ({ page }) => {
  test.setTimeout(240000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => (window.requestAnimationFrame = () => 0)); // (only our own steps)
  const ends = [];
  for (const preset of ["old", "balanced"]) {
    await open(page, `?preset=${preset}`);
    ends.push(await page.evaluate(async () => {
      const T = window.__STREET__;
      let s = 7;
      Math.random = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
      T.restart(true);
      for (let i = 0; i < 60 * 5; i++) {
        T.step();
        if (i % 60 === 0) T.draw(1);
      }
      const p = T.sim.player;
      return { x: +p.x.toFixed(3), z: +p.z.toFixed(3), broken: T.sim.buildingCells.broken.length, calls: T.R.info.render.calls };
    }));
  }
  const [old, balanced] = ends;
  expect([balanced.x, balanced.z, balanced.broken]).toEqual([old.x, old.z, old.broken]);
  expect(old.broken).toBeGreaterThan(0);
  expect(balanced.calls).toBeLessThan(old.calls);
  expect(errors).toEqual([]);
});

test("the controls switch the look, back to the game's own too", async ({ page }) => {
  test.setTimeout(240000);
  await open(page);
  const preset = () => page.evaluate(() => window.__STREET__.state.preset);
  for (const [name, id] of [["균형", "balanced"], ["기존", "old"]]) {
    await page.getByRole("button", { name, exact: true }).click();
    await expect.poll(preset, { timeout: 60000 }).toBe(id);
  }
  await page.getByRole("button", { name: "세부 설정" }).click();
  await expect(page.getByRole("dialog")).toContainText("충돌 범위");
  await page.getByRole("button", { name: "닫기" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
