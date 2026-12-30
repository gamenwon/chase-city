import { test, expect, devices } from "@playwright/test";
import { mkdirSync } from "node:fs";

// 10th round (mobile readiness), two defects found on phone screens:
//  - main screen on narrow / short phones (360 x 640 Androids, iPhone SE
//    in Safari 375 x 548, the 1st iPhone SE 320 x 568): the header pushed
//    the sound button (II) off the right edge, and the mission cards were
//    squeezed below their own text (lines over the next card, the cards'
//    tap areas on top of each other). Now II is whole and on top, every
//    card is as tall as its text, none overlap, the list scrolls with the
//    chosen card in view; on a 390 x 844 phone the cards are laid out as
//    before (equal rows, no scrolling) and the logo keeps its size; a long
//    coin balance no longer pushes II off either;
//  - the page in the background: the game paused but the music went on
//    (idle level); now the audio context is suspended while hidden and
//    resumed on return.
// (Chromium only: it opens its own phone contexts, from the desktop project.)
const OUT = "test-results/v100";
function phone(name, viewport) {
  const { defaultBrowserType, ...ctx } = devices[name];
  return { ...ctx, viewport };
}
const SCREENS = [
  { name: "320x568", ctx: phone("iPhone SE", { width: 320, height: 568 }) },
  { name: "360x640", ctx: phone("Galaxy S5", { width: 360, height: 640 }) },
  { name: "375x548", ctx: phone("iPhone 13", { width: 375, height: 548 }) },
  { name: "390x844", ctx: phone("iPhone 13", { width: 390, height: 844 }) },
];

function home(page) {
  return page.evaluate(() => {
    const vw = innerWidth, vh = innerHeight;
    const whole = (e) => {
      const r = e.getBoundingClientRect();
      const inside = r.left >= -0.5 && r.right <= vw + 0.5 && r.top >= -0.5 && r.bottom <= vh + 0.5;
      const h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return inside && !!h && (h === e || e.contains(h));
    };
    const list = document.getElementById("home-missions");
    const cards = [...list.querySelectorAll(".hm-card")];
    const rects = cards.map((c) => c.getBoundingClientRect());
    let overlapping = 0;
    for (let i = 0; i < rects.length; i++)
      for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i], b = rects[j];
        if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1) overlapping++;
      }
    // (A card's text block taller than the card: its lines run outside it.)
    const spilling = cards.filter((c) => c.querySelector(".hm-text").getBoundingClientRect().height > c.getBoundingClientRect().height + 0.5).length;
    const cur = list.querySelector('.hm-card[aria-current="true"]');
    const lr = list.getBoundingClientRect(), cr = cur?.getBoundingClientRect();
    const heights = rects.map((r) => Math.round(r.height));
    return {
      pause: whole(document.getElementById("home-pause")),
      start: whole(document.getElementById("start")),
      sideways: document.documentElement.scrollWidth - vw,
      cards: cards.length,
      overlapping,
      spilling,
      currentInView: !!cr && cr.top >= lr.top - 1.5 && cr.bottom <= lr.bottom + 1.5,
      where: cr && [Math.round(cr.top), Math.round(cr.bottom), Math.round(lr.top), Math.round(lr.bottom), list.scrollTop],
      scrolls: list.scrollHeight > list.clientHeight + 1,
      equalRows: Math.max(...heights) - Math.min(...heights) <= 1,
    };
  });
}

test("main screen on narrow and short phones: II on screen, cards never squeezed under their text", async ({ browser }, info) => {
  test.skip(info.project.name !== "desktop-chromium", "opens its own phone contexts once");
  test.setTimeout(600000);
  mkdirSync(OUT, { recursive: true });
  for (const sc of SCREENS) {
    const ctx = await browser.newContext(sc.ctx);
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("/?debug&limited&seed=3");
    await page.waitForSelector("#home:not([hidden])", { timeout: 120000 });
    // (CHAOS MODE chosen: the last card, the one a short list hides.)
    await page.evaluate(() => window.__CHASE__.chooseMapMission("downtown", "chaosMode"));
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${OUT}/home-${sc.name}.png` });
    const m = await home(page);
    const where = `${sc.name} main screen`;
    expect(m.pause, `${where}: II whole, on screen and on top`).toBe(true);
    expect(m.start, `${where}: GAME START whole and on top`).toBe(true);
    expect(m.sideways, `${where}: wider than the screen`).toBeLessThanOrEqual(1);
    expect(m.cards, `${where}: the map's five cards`).toBe(5);
    expect(m.overlapping, `${where}: cards on top of each other`).toBe(0);
    expect(m.spilling, `${where}: cards shorter than their text`).toBe(0);
    expect(m.currentInView, `${where}: the chosen card in view ${m.where}`).toBe(true);
    if (sc.name === "390x844") {
      // (A phone where everything fit: equal rows, no scrolling, and the
      // logo at its stylesheet size, as before.)
      expect(m.scrolls, `${where}: no scrolling where the cards fit`).toBe(false);
      expect(m.equalRows, `${where}: equal rows`).toBe(true);
      expect(await page.evaluate(() => document.querySelector(".home-brand").style.fontSize), `${where}: logo untouched`).toBe("");
    }
    // A long balance in the header: II still whole (seven digits from
    // 360 px up; the 320 px screen holds five).
    for (const coins of sc.name === "320x568" ? [12345] : [12345, 1234567]) {
      await page.evaluate((c) => window.__CHASE__.menus.setHomeCoins(c), coins);
      await page.waitForTimeout(200);
      expect((await home(page)).pause, `${where}: II with ${coins} coins`).toBe(true);
    }
    expect(errors, `${where}: page errors`).toEqual([]);
    await ctx.close();
  }
});

test("background: the music stops while the page is hidden and goes on when it is back", async ({ browser }, info) => {
  test.skip(info.project.name !== "desktop-chromium", "opens its own phone context once");
  test.setTimeout(300000);
  const ctx = await browser.newContext(phone("iPhone 13", { width: 390, height: 844 }));
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/?debug&limited&seed=3");
  await page.waitForSelector("#home:not([hidden])", { timeout: 120000 });
  await page.evaluate(() => window.__CHASE__.chooseMapMission("downtown", "survival60"));
  // (A real tap: the audio is unlocked by START.)
  await page.locator("#start").tap();
  await page.waitForFunction(() => window.__CHASE__.state === "running" && window.__CHASE__.audio.context?.state === "running", null, { timeout: 120000 });
  const visibility = (hidden) =>
    page.evaluate((hidden) => {
      if (hidden) {
        Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
        Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
      } else {
        delete document.hidden;
        delete document.visibilityState;
      }
      document.dispatchEvent(new Event("visibilitychange"));
    }, hidden);
  const audio = () => page.evaluate(() => window.__CHASE__.audio.context.state);
  await visibility(true);
  await expect.poll(audio, { timeout: 10000 }).toBe("suspended");
  expect(await page.evaluate(() => window.__CHASE__.state)).toBe("paused");
  await visibility(false);
  await expect.poll(audio, { timeout: 10000 }).toBe("running");
  // (Still paused until RESUME, as before.)
  expect(await page.evaluate(() => window.__CHASE__.state)).toBe("paused");
  await page.locator("#opt-resume").tap();
  await expect.poll(() => page.evaluate(() => window.__CHASE__.state), { timeout: 10000 }).toBe("running");
  expect(await audio()).toBe("running");
  // Paused with the options open (the music at its idle level): the same.
  await page.locator("#pause").tap();
  await expect(page.locator("#options")).toBeVisible();
  await visibility(true);
  await expect.poll(audio, { timeout: 10000 }).toBe("suspended");
  await visibility(false);
  await expect.poll(audio, { timeout: 10000 }).toBe("running");
  expect(errors).toEqual([]);
  await ctx.close();
});

// 10th round (mobile): the HUD writes only what changed. Every frame used
// to set `hidden`, data-* and some texts again to the values already there
// (about 5-12 DOM mutations a frame, each one a style recalculation or a
// text re-layout); now a frame with nothing new changes nothing, and a
// playing frame only what moved. (What the HUD shows is checked by
// v71-hud.spec.js and v80-screens.spec.js.)
test("HUD: a frame writes only what changed (CHAOS, ESCAPE)", async ({ browser }, info) => {
  test.skip(info.project.name !== "desktop-chromium", "opens its own phone context once");
  test.setTimeout(400000);
  const ctx = await browser.newContext(phone("iPhone 13", { width: 390, height: 844 }));
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  for (const mission of ["chaosMode", "survival60"]) {
    await page.goto("/?debug&limited&seed=3");
    await page.waitForSelector("#home:not([hidden])", { timeout: 120000 });
    await page.evaluate((id) => window.__CHASE__.chooseMapMission("downtown", id), mission);
    await page.evaluate(() => document.querySelector("#start").click());
    await page.waitForFunction(() => window.__CHASE__.state === "running" && window.__CHASE__.sim.elapsed > 0.5, null, { timeout: 120000 });
    const r = await page.evaluate(async () => {
      const C = window.__CHASE__, s = C.sim, R = C.renderer, ui = C.ui;
      window.requestAnimationFrame = () => 0; // (the game's own loop stops: frames by hand)
      await new Promise((ok) => setTimeout(ok, 200));
      const hud = () => {
        ui.update(s, R.guidanceView);
        ui.chaosHud(s, R.chaosMarks);
        ui.decoyHud(R.decoyMark);
      };
      hud();
      let n = 0;
      const mo = new MutationObserver((l) => (n += l.length));
      mo.observe(document.body, { subtree: true, attributes: true, childList: true, characterData: true });
      for (let i = 0; i < 30; i++) hud(); // the same state again
      n += mo.takeRecords().length;
      const same = n / 30;
      n = 0;
      for (let i = 0; i < 60; i++) {
        s.health = 100;
        s.arrest = 0;
        s.update(1 / 60, C.input);
        hud();
      }
      n += mo.takeRecords().length;
      mo.disconnect();
      return { same, playing: n / 60 };
    });
    expect(r.same, `${mission}: DOM changes in a frame with nothing new`).toBe(0);
    expect(r.playing, `${mission}: DOM changes per playing frame`).toBeLessThan(2.5);
  }
  expect(errors).toEqual([]);
  await ctx.close();
});
