import { test, expect } from "@playwright/test";

// The size / camera review option (?viewtest=A|B|C, render/view-test.js):
// it changes the picture only. The game without it is as before; with it
// the car's collision, speed and the camera the rules use stay the same.
async function open(page, query) {
  await page.goto(`/?debug&maxdt=0.1&seed=5${query}`);
  await page.waitForFunction(() => window.__CHASE__?.renderer?.player);
  await page.waitForSelector("#home:not([hidden])", { timeout: 120000 });
}
const facts = (page, id) => page.evaluate((id) => {
  const { renderer: R, sim: s } = window.__CHASE__, rig = R.cameraRig;
  if (id) R.setViewTest(id);
  s.reset("cityChaos", "starter");
  R.render(s, 0, false);
  const st = s.vehicle.stats, c = rig.camera;
  return {
    look: { car: +R.player.scale.x.toFixed(4), zoom: +(R.camera.projectionMatrix.elements[5] / c.projectionMatrix.elements[5]).toFixed(4) },
    rules: { radius: st.radius ?? null, top: st.topSpeed, scale: s.vehicleScale, fov: c.fov, zoom: c.zoom, at: c.position.toArray().map((v) => +v.toFixed(3)) },
  };
}, id);

test("off by default; B and C change the picture, never the rules", async ({ page }) => {
  test.setTimeout(180000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await open(page, "");
  const none = await facts(page);
  expect(none.look).toEqual({ car: 1, zoom: 1 });
  const [a, b, c] = [await facts(page, "A"), await facts(page, "B"), await facts(page, "C")];
  expect(a).toEqual(none);
  expect(b.look).toEqual({ car: 1.25, zoom: 1 });
  expect(c.look).toEqual({ car: 1.15, zoom: 1.1 });
  expect(b.rules).toEqual(none.rules);
  expect(c.rules).toEqual(none.rules);
  expect(errors).toEqual([]);
});

test("?viewtest=C starts the game in that look", async ({ page }) => {
  test.setTimeout(180000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await open(page, "&viewtest=C");
  expect((await facts(page)).look).toEqual({ car: 1.15, zoom: 1.1 });
  expect(errors).toEqual([]);
});
