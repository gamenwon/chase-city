import { test, expect } from "@playwright/test";

// V2.0 art: the redesigned menus as a player uses them - the title's
// buttons, the car page over the title, buying a car, the mission page's
// car arrows, PRACTICE - and every page inside the screen on phones
// (upright and turned) and PC.
async function title(page, query = "?debug&title&seed=3&lockcars") {
  await page.goto(`/${query}`);
  await page.waitForFunction(() => window.__CHASE__?.state === "ready");
  await expect(page.locator("#title-page")).toBeVisible({ timeout: 120000 });
}
const coins = (page, n) =>
  page.evaluate((n) => {
    const C = window.__CHASE__;
    C.progress.data.credits = n;
    C.menus.setHomeCoins(n);
  }, n);
const selected = (page) => page.evaluate(() => [window.__CHASE__.progress.selectedVehicle, window.__CHASE__.sim.vehicleId, window.__CHASE__.state]);

test("title -> CAR: buy, SELECT saves the car and comes back; no run starts", async ({ page }) => {
  test.setTimeout(240000);
  await title(page);
  await coins(page, 2450);
  await page.locator("#tp-car").click();
  await expect(page.locator("#garage")).toBeVisible();
  await expect(page.locator("#garage-ok")).toHaveText("SELECTED");
  // Not enough coins: says what it takes and what is missing; the page stays.
  await page.locator('#garage-cars [data-vehicle="armored"]').click();
  await expect(page.locator("#garage-ok")).toContainText("BUY 3,000");
  await page.locator("#garage-ok").click();
  await expect(page.locator("#shop-confirm-text")).toContainText("550");
  await expect(page.locator("#garage-license")).toBeDisabled();
  await expect(page.locator("#shop-confirm-price")).toHaveText("3,000");
  await expect(page.locator("#shop-confirm-balance")).toHaveText("2,450");
  await expect(page.locator("#shop-confirm-ok")).toHaveText("OK");
  await expect(page.locator("#shop-confirm-cancel")).toBeHidden();
  await page.locator("#shop-confirm-ok").click();
  await expect(page.locator("#shop-confirm")).toBeHidden();
  await expect(page.locator("#shop-page")).toBeHidden();
  await expect(page.locator("#garage")).toBeVisible();
  await expect(page.locator("#gp-class")).toHaveText("ARMORED");
  expect(await page.evaluate(() => [window.__CHASE__.progress.credits, window.__CHASE__.progress.data.vehicles?.owned.includes("armored") ?? false])).toEqual([2450, false]);
  // SUPER: the price and the balance, CANCEL, then BUY.
  await page.locator('#garage-cars [data-vehicle="super"]').click();
  await page.locator("#garage-ok").click();
  await expect(page.locator("#shop-confirm-title")).toHaveText("UNLOCK SUPER");
  await expect(page.locator("#shop-confirm-price")).toHaveText("1,500");
  await page.locator("#shop-confirm-cancel").click();
  expect(await page.evaluate(() => window.__CHASE__.progress.credits)).toBe(2450);
  await page.locator("#garage-ok").click();
  await page.locator("#shop-confirm-ok").click();
  await expect(page.locator("#garage-coins")).toHaveText("950");
  // (Its licence is suggested; not needed.)
  await expect(page.locator("#shop-confirm-title")).toContainText("구매 완료");
  await page.locator("#shop-confirm-cancel").click();
  await expect(page.locator("#garage-license")).toBeEnabled();
  await expect(page.locator("#garage-ok")).toHaveText("SELECT");
  expect((await selected(page))[0]).toBe("starter");
  await page.locator("#garage-ok").click();
  await expect(page.locator("#garage")).toBeHidden();
  await expect(page.locator("#title-page")).toBeVisible();
  expect(await selected(page)).toEqual(["super", "super", "ready"]);
  expect(await page.evaluate(() => document.body.classList.contains("in-menu"))).toBe(true);
});

test("PLAY -> map -> mission: the arrows change the car, START plays with it", async ({ page }) => {
  test.setTimeout(240000);
  await title(page, "?debug&title&seed=3");
  await page.locator("#tp-play").click();
  await page.locator('#map-list [data-map="port"]').click();
  await expect(page.locator("#map-page")).toBeVisible(); // (chosen, not entered)
  await page.locator("#map-ok").click();
  await expect(page.locator("#home-map h2")).toHaveText("PORT");
  await page.locator("#home-next").click();
  await page.locator('#home-missions [data-mission="targetHunt"]').click();
  // (The car being looked at stays when the mission changes; not saved yet.)
  await expect(page.locator("#home-vehicle-class")).toHaveText("SUPER");
  expect((await selected(page))[0]).toBe("starter");
  await page.locator("#start").click();
  await page.waitForFunction(() => window.__CHASE__.state === "running", null, { timeout: 120000 });
  expect(await page.evaluate(() => { const s = window.__CHASE__.sim; return [s.vehicleId, s.missionId, s.mapId]; })).toEqual(["super", "targetHunt", "port"]);
});

test("PRACTICE: free driving at once, nothing saved; EXIT is the title", async ({ page }) => {
  test.setTimeout(240000);
  await title(page);
  const save = () => page.evaluate(() => JSON.stringify(window.__CHASE__.progress.data));
  const before = await save();
  await page.locator("#tp-practice").click();
  await page.waitForFunction(() => window.__CHASE__.state === "running" && window.__CHASE__.sim.elapsed > 0.3, null, { timeout: 120000 });
  await expect(page.locator("#coach")).toBeVisible();
  await expect(page.locator("#objective")).toBeHidden();
  await page.locator("#pause").click();
  await page.locator("#opt-main").click();
  await expect(page.locator("#confirm-title")).toContainText("연습");
  await page.locator("#confirm-ok").click();
  await expect(page.locator("#title-page")).toBeVisible();
  expect(await save()).toBe(before);
  await page.locator("#tp-play").click();
  await page.locator("#map-ok").click();
  await expect(page.locator("#home-map h2")).toHaveText("DOWNTOWN");
  expect(await page.evaluate(() => { const d = window.__CHASE__.sim.mission.definition; return !!(d.training || d.licence); })).toBe(false);
  await expect(page.locator("#home-missions .hm-card[aria-current]")).toHaveCount(1);
});

for (const [w, h] of [[390, 844], [360, 640], [844, 390], [1100, 740], [1920, 1080]])
  test(`every menu fits ${w}x${h}: buttons whole, on screen, on top`, async ({ page }, info) => {
    test.skip(info.project.name !== "desktop-chromium", "sets its own sizes once");
    test.setTimeout(240000);
    await page.setViewportSize({ width: w, height: h });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await title(page);
    await coins(page, 1234567);
    const fits = async (root, reach) => {
      await page.waitForTimeout(350);
      const bad = await page.evaluate(([root, reach]) => {
        const out = [], W = innerWidth, H = innerHeight;
        if (document.documentElement.scrollWidth > W) out.push("sideways");
        for (const s of reach) {
          const e = document.querySelector(s), r = e.getBoundingClientRect(), top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          if (r.width < 40 || r.height < 40 || r.left < -0.5 || r.top < -0.5 || r.right > W + 0.5 || r.bottom > H + 0.5) out.push(`${s} ${[r.left, r.top, r.right, r.bottom].map(Math.round)}`);
          else if (!e.contains(top)) out.push(`${s} covered`);
          if (e.scrollWidth > e.clientWidth + 1) out.push(`${s} text`);
        }
        const p = document.querySelector(root);
        if (p.scrollWidth > p.clientWidth + 1) out.push(`${root} wide`);
        return out;
      }, [root, reach]);
      expect(bad, `${w}x${h} ${root}`).toEqual([]);
    };
    await fits("#title-page", ["#tp-settings", "#tp-play", "#tp-car", "#tp-shop", "#tp-practice"]);
    await page.locator("#tp-car").click();
    await fits("#garage", ["#garage-close", "#gp-prev", "#gp-next", "#garage-license", "#garage-ok", '#garage-cars [data-vehicle="starter"]', '#garage-cars [data-vehicle="armored"]']);
    await page.locator('#garage-cars [data-vehicle="armored"]').click();
    await page.locator("#garage-ok").click();
    await fits("#shop-confirm", ["#shop-confirm-x", "#shop-confirm-ok", "#shop-confirm-cancel"]);
    await page.locator("#shop-confirm-x").click();
    await page.locator('#garage-cars [data-vehicle="starter"]').click();
    await page.locator("#garage-license").click();
    await fits("#license-page", ["#license-back", '[data-area="driving"]', '[data-area="item"]', "#license-start"]);
    await page.locator("#license-back").click();
    await page.locator("#garage-close").click();
    await page.locator("#tp-settings").click();
    await fits("#options", ["#opt-close", "#opt-bgm", "#opt-sfx"]);
    await page.locator("#opt-close").click();
    await page.locator("#tp-shop").click();
    await fits("#shop-page", ["#shop-back", '[data-buy="pass"]', '[data-buy="repair"]', '[data-buy="exclusive"]', '[data-ad="exclusive"]']);
    await expect(page.locator("#shop-list .shop-card")).toHaveCount(4);
    await expect(page.locator("#shop-list .shop-card").first()).toHaveAttribute("data-kind", "pass");
    expect(await page.evaluate(() => { const l = document.querySelector("#shop-list"); return l.scrollHeight - l.clientHeight; }), "one page").toBeLessThanOrEqual(1);
    await page.locator("#shop-back").click();
    await page.locator("#tp-play").click();
    await fits("#map-page", ["#map-back", "#map-ok", '#map-list [data-map="downtown"]']);
    await page.locator("#map-ok").click();
    await fits("#home", ["#home-back", "#home-pause", "#home-prev", "#home-next", "#home-vehicle", "#home-license", "#start"]);
    expect(errors).toEqual([]);
  });
