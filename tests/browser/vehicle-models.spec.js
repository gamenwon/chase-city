import { test, expect } from "@playwright/test";

// The new in-game vehicle models (render/vehicles, ?starter=retro) in the
// real game: each car wears its own model at its approved size, the MINI's
// decoy is the same car. (13th round, integration: the new models are the
// game's default and ?cars=classic draws the earlier ones; the MINI's LOW
// model is fitted to its approved length, 1.8 m - render/scene.js.)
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
// The drawn length (m) of a model, lying straight.
const length = (page, which) => page.evaluate(async (which) => {
  const T = await import("/node_modules/three/build/three.module.js");
  const R = window.__CHASE__.renderer, m = which === "decoy" ? R.abilityFx.decoyModel : R.player, rot = m.rotation.y;
  m.rotation.y = 0;
  m.updateMatrixWorld(true);
  const box = new T.Box3();
  m.traverse((o) => { if (!o.isMesh || o.userData?.xray || o.userData?.cargo) return; o.geometry.computeBoundingBox(); box.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld)); });
  m.rotation.y = rot;
  m.updateMatrixWorld(true);
  return box.getSize(new T.Vector3()).z;
}, which);

for (const [id, scale] of [["super", 1], ["mini", 0.66], ["monster", 1], ["armored", 1]]) test(`${id}: its own model with ?starter=retro`, async ({ page }) => {
  test.setTimeout(240000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await start(page, id, "&starter=retro");
  const got = await look(page);
  if (id === "mini") {
    // (At its approved length: the LOW model at its own 0.66 is 1.89 m.)
    expect(got.scale).toBeLessThan(scale);
    const len = await length(page, "player");
    expect(len).toBeGreaterThan(1.75);
    expect(len).toBeLessThan(1.85);
    got.scale = scale;
  }
  expect(got).toEqual({ level: "low", scale, wheels: id === "armored" ? 12 : 4 });
  if (id === "mini") {
    await page.keyboard.press("3");
    await page.waitForFunction(() => window.__CHASE__.renderer.abilityFx.decoyModel, null, { timeout: 60000 });
    const decoy = await page.evaluate(() => { const D = window.__CHASE__.renderer.abilityFx; return { level: D.decoyModel.userData.level, scale: D.decoyModel.userData.baseScale, shader: D.decoyMats.map((m) => m.customProgramCacheKey()) }; });
    const player = await look(page);
    expect(decoy).toEqual({ level: "low", scale: player.scale, shader: ["vehicleLow1"] });
    expect(Math.abs((await length(page, "decoy")) - (await length(page, "player")))).toBeLessThan(0.05);
    await page.waitForTimeout(1500);
  }
  await page.screenshot({ path: `test-results/vehicle-models/${id}.png` });
  expect(errors).toEqual([]);
});
test("on by default; ?cars=classic: the earlier model", async ({ page }) => {
  test.setTimeout(240000);
  await start(page, "super");
  await page.waitForFunction(() => window.__CHASE__.renderer.player.userData.level === "low", null, { timeout: 60000 });
  await start(page, "super", "&cars=classic");
  expect((await look(page)).level).toBe(null);
});
