import { test, expect } from "@playwright/test";

// The new in-game vehicle models (render/vehicles, ?starter=retro; off by
// default) in the real game: each car wears its own model at its approved
// size, the MINI's decoy is the same car, and without the option nothing
// changes.
async function start(page, id, query = "") {
  await page.goto(`/?debug&maxdt=0.1&seed=3${query}`);
  await page.waitForFunction(() => window.__CHASE__);
  await page.waitForSelector("#home:not([hidden])", { timeout: 120000 });
  await page.evaluate((v) => { window.__CHASE__.progress.selectVehicle(v); window.__CHASE__.chooseMission("survival60"); document.querySelector("#start").click(); }, id);
  await page.waitForFunction((v) => { const C = window.__CHASE__; return C.state === "running" && C.sim.started && C.sim.vehicleId === v && C.renderer.playerModelId === v; }, id, { timeout: 120000 });
}
const look = (page) => page.evaluate(() => {
  const P = window.__CHASE__.renderer.player;
  return { level: P.userData.level ?? null, scale: P.userData.baseScale, wheels: P.userData.wheels.length };
});

for (const [id, scale] of [["super", 1], ["mini", 0.66], ["monster", 1], ["armored", 1]]) test(`${id}: its own model with ?starter=retro`, async ({ page }) => {
  test.setTimeout(240000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await start(page, id, "&starter=retro");
  expect(await look(page)).toEqual({ level: "low", scale, wheels: id === "armored" ? 12 : 4 });
  if (id === "mini") {
    await page.keyboard.press("3");
    await page.waitForFunction(() => window.__CHASE__.renderer.abilityFx.decoyModel, null, { timeout: 60000 });
    const decoy = await page.evaluate(() => { const D = window.__CHASE__.renderer.abilityFx; return { level: D.decoyModel.userData.level, scale: D.decoyModel.userData.baseScale, shader: D.decoyMats.map((m) => m.customProgramCacheKey()) }; });
    expect(decoy).toEqual({ level: "low", scale: 0.66, shader: ["vehicleLow1"] });
    await page.waitForTimeout(1500);
  }
  await page.screenshot({ path: `test-results/vehicle-models/${id}.png` });
  expect(errors).toEqual([]);
});
test("off by default", async ({ page }) => {
  test.setTimeout(240000);
  await start(page, "super");
  expect((await look(page)).level).toBe(null);
});
