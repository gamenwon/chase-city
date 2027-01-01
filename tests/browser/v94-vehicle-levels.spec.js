import { test, expect } from "@playwright/test";

// The STARTER proposal's in-game (LOW) model in the real game
// (?starter=retro): only its own files are fetched, never the display
// (HIGH) model; wheels turn and steer; the hit flash, the see-through
// silhouette, size changes, night lamps and a restart work on it. With
// ?cars=classic the game fetches neither. (13th round, integration: the LOW
// models are the game's default now - still never the HIGH one.)
const asked = (page) => {
  const list = [];
  page.on("request", (r) => list.push(new URL(r.url()).pathname));
  return () => list.filter((p) => /(vehicles\/(starter\/)?(high|low|material|wear)\b)|assets\/(high|low)-/.test(p));
};
async function run(page, query) {
  await page.goto(`/?debug&maxdt=0.1&unlimited&seed=5${query}`);
  await page.waitForFunction(() => window.__CHASE__);
  await page.waitForSelector("#home:not([hidden])", { timeout: 120000 });
  await page.evaluate(() => {
    const c = window.__CHASE__;
    c.progress.selectVehicle("starter"), c.chooseMission("cityChaos"), document.querySelector("#start").click();
  });
  await page.waitForFunction(() => window.__CHASE__.state === "running" && window.__CHASE__.sim.started, null, { timeout: 120000 });
}
const frames = (page, n = 3) => page.evaluate((n) => new Promise((r) => { const f = () => (n-- ? requestAnimationFrame(f) : r()); f(); }), n);

test("?cars=classic: the earlier car, and no file of the new one; by default the LOW model, never the HIGH one", async ({ page }) => {
  test.setTimeout(240000);
  let files = asked(page);
  await run(page, "&cars=classic");
  await frames(page);
  expect(await page.evaluate(() => window.__CHASE__.renderer.player.userData.level ?? null)).toBeNull();
  expect(files().filter((p) => /starter\/|high/.test(p))).toEqual([]);
  await page.close();
  const next = await page.context().newPage();
  files = asked(next);
  await run(next, "");
  await next.waitForFunction(() => window.__CHASE__.renderer.player.userData.level === "low", null, { timeout: 60000 });
  expect(files().filter((p) => /high/.test(p))).toEqual([]);
});

test("?starter=retro: the LOW model alone, and every effect on it", async ({ page }) => {
  test.setTimeout(240000);
  const errors = [], files = asked(page);
  page.on("pageerror", (e) => errors.push(e.message));
  await run(page, "&starter=retro");
  await page.waitForFunction(() => window.__CHASE__.renderer.player.userData.level === "low", null, { timeout: 60000 });
  expect(files().filter((p) => /high|material|wear/.test(p))).toEqual([]);
  const r = await page.evaluate(async () => {
    const { renderer: R, sim: s } = window.__CHASE__, out = {}, car = () => R.player, own = () => { const l = []; car().traverse((o) => o.isMesh && !o.userData.xray && !o.userData.flashOverlay && l.push(o)); return l; };
    const next = (n = 1) => new Promise((r) => { const f = () => (n-- ? requestAnimationFrame(f) : r()); f(); });
    s.policeEnabled = false;
    out.meshes = own().length;
    out.maps = new Set(own().map((o) => o.material.map)).size;
    out.xray = 0;
    car().traverse((o) => (out.xray += o.userData.xray ? 1 : 0));
    const w = car().userData.wheels, a = w[0].rotation.x;
    Object.assign(s.player, { speed: 12 });
    s.player.turn = 1;
    await next(2);
    out.spins = w[0].rotation.x !== a;
    R.render(Object.assign(s, {}), 0.016);
    out.wheels = w.length;
    // Hit: the red flash over the whole car.
    R.hitFx.flash(car(), s.elapsed + 1, { dur: 5 });
    out.flash = 0;
    car().traverse((o) => (out.flash += o.userData.flashOverlay ? 1 : 0));
    // Size (GIANT and the like).
    const was = s.vehicleScale;
    s.vehicleScale = 1.6;
    R.render(s, 0.016);
    out.scale = car().scale.x;
    s.vehicleScale = was;
    // Night: its own lamps.
    s.fixedTimeOfDay = s.timeOfDay = "night";
    await next(3);
    R.applyTimeOfDay("night");
    out.glow = own().map((o) => o.material.emissive.getHex() + (o.material.emissiveMap ? 1 : 0)).reduce((a, b) => a + b, 0);
    out.mirror = own()[0].material.envMapIntensity / own()[0].material.userData.env;
    out.lamps = R.night.playerLamps?.head;
    const id = car().uuid;
    window.__CHASE__.sim.reset(s.missionId, "starter");
    await next(3);
    out.kept = car().uuid === id && car().userData.level === "low";
    return out;
  });
  expect(r).toMatchObject({ meshes: 5, maps: 1, xray: 5, wheels: 4, spins: true, flash: 5, glow: 0, kept: true });
  expect(r.mirror).toBeCloseTo(0.35, 3); // (a car at night, not a lit sign)
  expect(r.scale).toBeCloseTo(1.6, 3);
  expect(r.lamps).toHaveLength(3);
  expect(errors).toEqual([]);
});
