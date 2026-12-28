import { test, expect, devices } from "@playwright/test";
import { mkdirSync } from "node:fs";

// 7th round: every main screen on PC and phone (portrait and landscape):
// main screen, vehicle select, CHAOS MODE HUD, pause options, result.
// Nothing wider than the screen (no sideways scroll), every button or tab
// that can be tapped at least 40 px both ways, no two of them on top of
// each other, the HUD parts apart, the mission card inside its budget, and
// the vehicle page's GO button fully in view and tappable.
// (Runs once, from the desktop project: it opens its own PC and phone
// contexts. The touch steering zones lie under the item dock by design - the
// dock is on top and takes its taps - so they are left out of the overlap
// check; v71-hud.spec.js checks tapping a slot while steering.)
const OUT = "test-results/v80";
// (A phone's screen, touch and pixel ratio, in this test's own browser.)
function phone(name) {
  const { defaultBrowserType, ...ctx } = devices[name];
  return ctx;
}
const SCREENS = [
  { name: "pc-1280x720", ctx: { viewport: { width: 1280, height: 720 } } },
  { name: "pc-1920x1080", ctx: { viewport: { width: 1920, height: 1080 } } },
  { name: "phone-390x844", ctx: { ...phone("iPhone 13"), viewport: { width: 390, height: 844 } } },
  { name: "phone-844x390", ctx: { ...phone("iPhone 13 landscape"), viewport: { width: 844, height: 390 } } },
];

function measure(page, hud = false) {
  return page.evaluate((hud) => {
    const vw = innerWidth, vh = innerHeight;
    const shown = (e) => {
      const r = e.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) return null;
      for (let p = e; p; p = p.parentElement) {
        const cs = getComputedStyle(p);
        if (p.hidden || cs.display === "none" || cs.visibility === "hidden" || +cs.opacity === 0) return null;
      }
      return r;
    };
    // (Only what a finger can reach: the element is on top at its centre.)
    const onTop = (e, r) => {
      const h = document.elementFromPoint(Math.min(vw - 1, Math.max(0, r.left + r.width / 2)), Math.min(vh - 1, Math.max(0, r.top + r.height / 2)));
      return !!h && (h === e || e.contains(h));
    };
    const label = (e) => (e.id ? `#${e.id}` : `${e.tagName.toLowerCase()}.${String(e.className).split(" ")[0]}`) + ` "${e.textContent.trim().slice(0, 16)}"`;
    const targets = [...document.querySelectorAll("button, [role=tab], [role=option], a[href], input, select")]
      .filter((e) => !e.closest("#touch"))
      .map((e) => ({ e, r: shown(e) }))
      .filter((t) => t.r && onTop(t.e, t.r));
    const area = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
    const overlaps = [];
    for (let i = 0; i < targets.length; i++)
      for (let j = i + 1; j < targets.length; j++) {
        const A = targets[i], B = targets[j];
        if (A.e.contains(B.e) || B.e.contains(A.e)) continue;
        if (area(A.r, B.r) > 4) overlaps.push(`${label(A.e)} x ${label(B.e)}`);
      }
    const hudOverlaps = [];
    if (hud) {
      const parts = ["#hud-score", "#objective", "#pause", "#dock", "#escape-guidance", "#arrest-countdown"]
        .map((s) => ({ s, e: document.querySelector(s) }))
        .map((p) => ({ ...p, r: p.e && shown(p.e) }))
        .filter((p) => p.r);
      for (let i = 0; i < parts.length; i++)
        for (let j = i + 1; j < parts.length; j++) if (area(parts[i].r, parts[j].r) > 4) hudOverlaps.push(`${parts[i].s} x ${parts[j].s}`);
    }
    const card = document.querySelector("#objective")?.getBoundingClientRect();
    // (Where the guide arrow's row starts: the safe top + --hud-h.)
    const band = parseFloat(getComputedStyle(document.querySelector("#escape-guidance")).top);
    return {
      vw,
      vh,
      sideways: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - vw,
      count: targets.length,
      small: targets.filter((t) => Math.min(t.r.width, t.r.height) < 40).map((t) => `${label(t.e)} ${t.r.width.toFixed(0)}x${t.r.height.toFixed(0)}`),
      overlaps,
      hudOverlaps,
      cardBottom: card ? card.bottom : null,
      band,
    };
  }, hud);
}

test("PC and phone screens: no sideways scroll, 40 px targets, nothing on top of each other", async ({ browser }, info) => {
  test.skip(info.project.name !== "desktop-chromium", "opens its own PC and phone contexts once");
  test.setTimeout(900000);
  mkdirSync(OUT, { recursive: true });
  for (const sc of SCREENS) {
    const ctx = await browser.newContext(sc.ctx);
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const check = async (screen, hud = false) => {
      await page.screenshot({ path: `${OUT}/${sc.name}-${screen}.png` });
      const m = await measure(page, hud);
      const where = `${sc.name} ${screen}`;
      expect(m.sideways, `${where}: wider than the screen`).toBeLessThanOrEqual(1);
      expect(m.count, `${where}: something to tap`).toBeGreaterThan(0);
      expect(m.small, `${where}: tap targets under 40 px`).toEqual([]);
      expect(m.overlaps, `${where}: tap targets on top of each other`).toEqual([]);
      expect(m.hudOverlaps, `${where}: HUD parts on top of each other`).toEqual([]);
      return m;
    };
    await page.goto("/?debug&limited&seed=3");
    await page.waitForFunction(() => window.__CHASE__);
    await page.waitForSelector("#home:not([hidden])", { timeout: 120000 });
    await check("home");
    // Vehicle select: the GO button whole, inside the screen, on top.
    await page.locator("#home-vehicle").click();
    await expect(page.locator("#garage")).toBeVisible();
    await check("garage");
    const go = await page.evaluate(() => {
      const b = document.querySelector("#garage-ok"), r = b.getBoundingClientRect(), col = b.parentElement.getBoundingClientRect();
      const corners = [[r.left + 4, r.top + 4], [r.right - 4, r.top + 4], [r.left + 4, r.bottom - 4], [r.right - 4, r.bottom - 4]];
      return { inColumn: r.top >= col.top - 0.5 && r.bottom <= col.bottom + 0.5, inScreen: r.bottom <= innerHeight && r.top >= 0, corners: corners.every(([x, y]) => b.contains(document.elementFromPoint(x, y))) };
    });
    expect(go, `${sc.name}: GO button in view`).toEqual({ inColumn: true, inScreen: true, corners: true });
    await page.locator("#garage-close").click();
    await expect(page.locator("#home")).toBeVisible();
    // CHAOS MODE: the HUD.
    await page.evaluate(() => window.__CHASE__.chooseMission("chaosMode"));
    await page.evaluate(() => document.querySelector("#start").click());
    await page.waitForFunction(() => window.__CHASE__.state === "running" && window.__CHASE__.sim.elapsed > 6.5, null, { timeout: 240000 });
    const hud = await check("chaos-hud", true);
    // (The card stays inside its band, --hud-h below the safe top, where
    // the guide arrow and notices start. The 14 % COIN RUSH budget is
    // v72-menus.spec.js's.)
    expect(hud.cardBottom, `${sc.name}: mission card inside its band`).toBeLessThanOrEqual(hud.band + 0.5);
    // Pause options.
    await page.locator("#pause").click();
    await expect(page.locator("#options")).toBeVisible();
    await check("pause");
    await page.locator("#opt-close").click();
    await expect(page.locator("#options")).toBeHidden();
    // Result screen (the car wrecked).
    await page.evaluate(() => { window.__CHASE__.sim.health = 0; });
    await expect(page.locator("#overlay")).toBeVisible({ timeout: 60000 });
    await expect(page.locator("#restart")).toBeVisible();
    await check("result");
    expect(errors, `${sc.name}: page errors`).toEqual([]);
    await ctx.close();
  }
});
