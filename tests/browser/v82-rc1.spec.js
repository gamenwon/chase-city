import { test, expect } from "@playwright/test";

// RC1: the keyboard pause keys. Escape is a pause key like P
// (game/input.js), but main.js also answered Escape ("paused: resume"),
// and both listeners ran on the same key press: the first paused the run,
// the second resumed it at once, so Escape in a run did nothing. Now
// Escape pauses (the options popup), Escape again resumes, as P does; the
// main screen's own popups still close with Escape.
async function play(page) {
  await page.goto("/?debug&limited&seed=3");
  await page.waitForFunction(() => window.__CHASE__);
  await page.waitForSelector("#home:not([hidden])", { timeout: 120000 });
  await page.evaluate(() => window.__CHASE__.chooseMission("coinRush"));
  await page.evaluate(() => document.querySelector("#start").click());
  await page.waitForFunction(() => window.__CHASE__.state === "running" && window.__CHASE__.sim.elapsed > 0.5, null, { timeout: 120000 });
}
const gameState = (page) => page.evaluate(() => window.__CHASE__.state);

test("Escape pauses a run and resumes it, like P; the main screen popup still closes with Escape", async ({ page }) => {
  test.setTimeout(240000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await play(page);
  await page.keyboard.press("Escape");
  await expect.poll(() => gameState(page)).toBe("paused");
  await expect(page.locator("#options")).toBeVisible();
  // (Stays paused: not resumed by the same key press.)
  await page.waitForTimeout(400);
  expect(await gameState(page)).toBe("paused");
  const t = await page.evaluate(() => window.__CHASE__.sim.elapsed);
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => window.__CHASE__.sim.elapsed)).toBe(t);
  await page.keyboard.press("Escape");
  await expect.poll(() => gameState(page)).toBe("running");
  await expect(page.locator("#options")).toBeHidden();
  // P: the same.
  await page.keyboard.press("KeyP");
  await expect.poll(() => gameState(page)).toBe("paused");
  await page.keyboard.press("KeyP");
  await expect.poll(() => gameState(page)).toBe("running");
  // Escape with the main-screen confirmation open: resumes the run.
  await page.keyboard.press("Escape");
  await expect.poll(() => gameState(page)).toBe("paused");
  await page.locator("#opt-main").click();
  await expect(page.locator("#main-confirm")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect.poll(() => gameState(page)).toBe("running");
  await expect(page.locator("#options")).toBeHidden();
  // Back on the main screen: its sound popup closes with Escape.
  await page.keyboard.press("Escape");
  await page.locator("#opt-main").click();
  await page.locator("#confirm-ok").click();
  await expect(page.locator("#home")).toBeVisible();
  await page.locator("#home-pause").click();
  await expect(page.locator("#options")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("#options")).toBeHidden();
  expect(await gameState(page)).toBe("ready");
  expect(errors).toEqual([]);
});

// RC1: after a CARGO RUN the next mode had the CARGO RUN's depots left on
// the simulation (sim.reset did not clear sim.cargo): their flags and deck
// frames were drawn in the new city, and in CHAOS MODE the delivery
// mission's crate never showed on the car's roof.
test("after a CARGO RUN: no depot flags in the next mode, CHAOS MODE's delivery crate rides on the car", async ({ page }) => {
  test.setTimeout(300000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/?debug&limited&seed=3&chaosmission=delivery");
  await page.waitForFunction(() => window.__CHASE__);
  await page.waitForSelector("#home:not([hidden])", { timeout: 120000 });
  const run = async (mission) => {
    await page.evaluate((m) => window.__CHASE__.chooseMapMission("downtown", m), mission);
    await page.evaluate(() => document.querySelector("#start").click());
    await page.waitForFunction(() => window.__CHASE__.state === "running" && window.__CHASE__.sim.elapsed > 1, null, { timeout: 120000 });
  };
  const toMain = async () => {
    await page.locator("#pause").click();
    await page.locator("#opt-main").click();
    await page.locator("#confirm-ok").click();
    await expect(page.locator("#home")).toBeVisible();
  };
  await run("cargoRun");
  expect(await page.evaluate(() => window.__CHASE__.renderer.cargoFx.flags.length)).toBe(2);
  await toMain();
  await run("targetHunt");
  expect(await page.evaluate(() => [window.__CHASE__.sim.cargo, window.__CHASE__.renderer.cargoFx.flags.length])).toEqual([null, 0]);
  await toMain();
  await run("cargoRun");
  await toMain();
  await run("chaosMode");
  await page.waitForFunction(() => window.__CHASE__.sim.chaosRun?.current?.id === "delivery", null, { timeout: 60000 });
  expect(await page.evaluate(() => window.__CHASE__.renderer.cargoFx.flags.length)).toBe(0);
  // Onto the crate: picked up, on the roof.
  await page.evaluate(() => {
    const s = window.__CHASE__.sim, m = s.chaosRun.current.inst;
    window.__onBox = setInterval(() => {
      s.police = [];
      s.health = 100;
      if (m.carried || s.result) return clearInterval(window.__onBox);
      Object.assign(s.player, { x: m.box.x, z: m.box.z, vx: 0, vz: 0 });
    }, 16);
  });
  await page.waitForFunction(() => window.__CHASE__.sim.chaosRun.current.inst.carried, null, { timeout: 60000 });
  await expect.poll(() => page.evaluate(() => !!window.__CHASE__.renderer.cargoFx.carried?.visible)).toBe(true);
  expect(errors).toEqual([]);
});
