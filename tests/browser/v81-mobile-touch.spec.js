import { test, expect, devices } from "@playwright/test";

// 8th round, phone controls during CHAOS MODE, with real touch input (the
// browser's own touch events through CDP, so taps and clicks happen as on
// a phone - not synthetic pointer events):
//  - II with a second finger while the first holds a steering zone pauses
//    the game (a phone makes no click from that tap; II answered only to
//    click, so it did nothing mid-turn);
//  - the steering finger is let go by the pause, and nothing stays held
//    after RESUME and after going to the background and back;
//  - on a short landscape phone the pause popup's RESUME is on screen
//    without scrolling (it was under the four TEST rows, below the edge).
// (Chromium only: it opens its own phone contexts once, from the desktop
// project.)
function phone(name, viewport) {
  const { defaultBrowserType, ...ctx } = devices[name];
  return { ...ctx, viewport };
}
async function chaos(browser, ctxOpts) {
  const ctx = await browser.newContext(ctxOpts);
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/?debug&limited&seed=3");
  await page.waitForSelector("#home:not([hidden])", { timeout: 120000 });
  await page.evaluate(() => window.__CHASE__.chooseMapMission("downtown", "chaosMode"));
  await page.evaluate(() => document.querySelector("#start").click());
  await page.waitForFunction(() => window.__CHASE__.state === "running" && window.__CHASE__.sim.elapsed > 0.5, null, { timeout: 120000 });
  // (Controls are under test, not survival: the car is kept in one piece.)
  await page.evaluate(() => setInterval(() => { const s = window.__CHASE__.sim; if (!s.result) { if (s.health < 60) s.health = 100; s.arrest = 0; } }, 50));
  const cdp = await ctx.newCDPSession(page);
  const touch = (type, pts) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: pts.map(([x, y, id]) => ({ x, y, id, radiusX: 4, radiusY: 4, force: 1 })) });
  const state = () => page.evaluate(() => { const C = window.__CHASE__; return { state: C.state, left: C.input.left, right: C.input.right, held: C.input.pointers.size }; });
  const center = (sel) => page.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, sel);
  return { ctx, page, errors, touch, state, center };
}

test("phone: II with a second finger while steering pauses; nothing stays held after resume or the background", async ({ browser }, info) => {
  test.skip(info.project.name !== "desktop-chromium", "opens its own phone context once (CDP touch: Chromium)");
  const { ctx, page, errors, touch, state, center } = await chaos(browser, phone("iPhone 13", { width: 390, height: 844 }));
  const H = 844;
  const L = [30, H - 70, 1];
  // One finger on the left zone: steering left.
  await touch("touchStart", [L]);
  await expect.poll(state).toMatchObject({ state: "running", left: true });
  // A second finger taps II (down, then up; the first stays down).
  const [px, py] = await center("#pause");
  await touch("touchStart", [L, [px, py, 2]]);
  await touch("touchMove", [L]);
  await expect.poll(state).toMatchObject({ state: "paused", left: false, right: false, held: 0 });
  // (The click the same tap may make does not resume it.)
  await page.waitForTimeout(400);
  expect((await state()).state).toBe("paused");
  // The first finger comes up over the popup; RESUME: nothing held.
  await touch("touchEnd", []);
  const [rx, ry] = await center("#opt-resume");
  await touch("touchStart", [[rx, ry, 3]]);
  await touch("touchEnd", []);
  await expect.poll(state).toMatchObject({ state: "running", left: false, right: false, held: 0 });
  // A one-finger tap on II still pauses once (not paused and resumed).
  await touch("touchStart", [[px, py, 4]]);
  await touch("touchEnd", []);
  await expect.poll(state).toMatchObject({ state: "paused" });
  await page.waitForTimeout(400);
  expect((await state()).state).toBe("paused");
  await touch("touchStart", [[rx, ry, 5]]);
  await touch("touchEnd", []);
  await expect.poll(state).toMatchObject({ state: "running" });
  // Steering right, then the app goes to the background: paused, let go.
  await touch("touchStart", [[360, H - 70, 6]]);
  await expect.poll(state).toMatchObject({ right: true });
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await touch("touchEnd", []);
  await expect.poll(state).toMatchObject({ state: "paused", left: false, right: false, held: 0 });
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  // Back: still paused until RESUME (nothing held meanwhile).
  await page.waitForTimeout(300);
  expect(await state()).toMatchObject({ state: "paused", left: false, right: false, held: 0 });
  await touch("touchStart", [[rx, ry, 7]]);
  await touch("touchEnd", []);
  await expect.poll(state).toMatchObject({ state: "running", left: false, right: false, held: 0 });
  expect(errors).toEqual([]);
  await ctx.close();
});

test("phone landscape: the pause popup's RESUME, RESTART and MAIN are on screen without scrolling", async ({ browser }, info) => {
  test.skip(info.project.name !== "desktop-chromium", "opens its own phone context once (CDP touch: Chromium)");
  const { ctx, page, touch, state, center } = await chaos(browser, phone("iPhone 13 landscape", { width: 844, height: 390 }));
  const [px, py] = await center("#pause");
  await touch("touchStart", [[px, py, 1]]);
  await touch("touchEnd", []);
  await expect.poll(state).toMatchObject({ state: "paused" });
  const where = await page.evaluate(() =>
    ["#opt-resume", "#opt-restart", "#opt-main", "#opt-close"].map((s) => {
      const e = document.querySelector(s), r = e.getBoundingClientRect();
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return { s, inView: r.top >= 0 && r.bottom <= innerHeight && r.width > 0, onTop: !!top && (top === e || e.contains(top)) };
    }),
  );
  for (const w of where) expect(w, w.s).toMatchObject({ inView: true, onTop: true });
  // A real tap on RESUME carries on.
  const [rx, ry] = await center("#opt-resume");
  await touch("touchStart", [[rx, ry, 2]]);
  await touch("touchEnd", []);
  await expect.poll(state).toMatchObject({ state: "running" });
  await ctx.close();
});
