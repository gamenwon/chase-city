import { test, expect } from "@playwright/test";

// The graphics test district (street.html, in review). Every look must leave
// the rules alone: the same drive ends the same, wall for wall.
const open = async (page, query = "") => {
  await page.goto(`/street.html${query}`);
  await page.waitForFunction(() => window.__STREET__, null, { timeout: 90000 });
  await page.waitForSelector(".bar");
  await page.evaluate(() => window.__STREET__.ready); // (its pictures loaded, the look in place)
};

test("the same drive ends the same in every look", async ({ page }) => {
  test.setTimeout(240000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => (window.requestAnimationFrame = () => 0)); // (only our own steps)
  const ends = [];
  for (const preset of ["old", "low", "standard", "high"]) {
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
  const [old, ...looks] = ends;
  for (const l of looks) expect([l.x, l.z, l.broken]).toEqual([old.x, old.z, old.broken]), expect(l.calls).toBeLessThan(old.calls);
  expect(old.broken).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

test("the controls switch the look, back to the game's own too", async ({ page }) => {
  test.setTimeout(240000);
  await open(page);
  const preset = () => page.evaluate(() => window.__STREET__.state.preset);
  for (const [name, id] of [["LOW", "low"], ["HIGH", "high"], ["STANDARD", "standard"], ["기존", "old"]]) {
    await page.getByRole("button", { name, exact: true }).click();
    await expect.poll(preset, { timeout: 60000 }).toBe(id);
  }
  await page.getByRole("button", { name: "세부 설정" }).click();
  await expect(page.getByRole("dialog")).toContainText("충돌 범위");
  await page.getByRole("button", { name: "닫기" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
