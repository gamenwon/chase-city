import { test, expect } from "@playwright/test";

// v71 HUD: score / mission card / pause on top, durability and the three
// item slots at the bottom centre; no speedometer, wanted panel or
// front-view picture; items work with a finger already steering, are
// frozen by pause and come back on restart; the layout follows a turn of
// the phone.
const OUT = "test-results/v71";

async function play(page, mission = "coinRush") {
  await page.goto("/?debug&limited&seed=3");
  await page.waitForFunction(() => window.__CHASE__);
  await page.waitForSelector("#home:not([hidden])", { timeout: 120000 });
  await page.evaluate((m) => window.__CHASE__.chooseMission(m), mission);
  await page.evaluate(() => document.querySelector("#start").click());
  await page.waitForFunction(() => window.__CHASE__.state === "running" && window.__CHASE__.sim.started, null, { timeout: 120000 });
}
const rect = (page, sel) =>
  page.evaluate((s) => {
    const r = document.querySelector(s)?.getBoundingClientRect();
    return r && r.width ? { l: r.left, t: r.top, r: r.right, b: r.bottom } : null;
  }, sel);
const overlap = (a, b) => a && b && Math.min(a.r, b.r) > Math.max(a.l, b.l) && Math.min(a.b, b.b) > Math.max(a.t, b.t);

test("HUD: the parts in their places, nothing overlapping, old panels and the front view gone", async ({ page }, info) => {
  await play(page);
  const parts = ["#hud-score", "#objective", "#pause", "#hp-box", "#items"];
  const r = Object.fromEntries(await Promise.all(parts.map(async (p) => [p, await rect(page, p)])));
  const vw = await page.evaluate(() => innerWidth), vh = await page.evaluate(() => innerHeight);
  for (const p of parts) expect(r[p], p).not.toBeNull();
  expect(r["#hud-score"].l).toBeLessThan(vw * 0.2);
  expect(Math.abs((r["#objective"].l + r["#objective"].r) / 2 - vw / 2)).toBeLessThan(4);
  expect(r["#pause"].r).toBeGreaterThan(vw * 0.85);
  expect(r["#items"].b).toBeGreaterThan(vh * 0.8);
  expect(r["#hp-box"].b).toBeLessThanOrEqual(r["#items"].t);
  for (let i = 0; i < parts.length; i++) for (let j = i + 1; j < parts.length; j++) expect(overlap(r[parts[i]], r[parts[j]]), `${parts[i]} / ${parts[j]}`).toBeFalsy();
  const gone = await page.evaluate(() => ["#speed", "#heat", ".district", "#mission-hud", "#pip", "#pip-toggle", ".stats", ".brand"].filter((q) => document.querySelector(q)));
  expect(gone).toEqual([]);
  expect(await page.evaluate(() => "bonnet" in window.__CHASE__.renderer || "pipFrame" in window.__CHASE__.renderer)).toBe(false);
  // Three slots in order, each with three uses a game (V2.0 balance).
  const slots = await page.$$eval("#items .item", (bs) => bs.map((b) => [b.dataset.item, b.querySelector(".qty").textContent]));
  expect(slots).toEqual([["repair", "3"], ["shield", "3"], ["clear", "3"]]);
  await expect(page.locator("#obj-value")).toHaveText(/^0 \/ \d+$/);
  await page.screenshot({ path: `${OUT}/${info.project.name}-hud.png` });
});

test("items: tapping a slot while another finger steers; shield shows its time; pause freezes it; restart gives them back", async ({ page }) => {
  await play(page);
  // Repair at full: refused, not used.
  await page.locator('#items [data-item="repair"]').dispatchEvent("pointerdown", { pointerId: 7, pointerType: "touch", isPrimary: false });
  expect(await page.evaluate(() => window.__CHASE__.sim.items.repair.count)).toBe(3);
  // A finger holds the left steering zone; a second finger taps SHIELD.
  const zone = await rect(page, "#touch");
  if (zone) {
    await page.locator("#touch").dispatchEvent("pointerdown", { pointerId: 1, pointerType: "touch", isPrimary: true, clientX: zone.l + 20, clientY: zone.b - 40 });
  }
  const steerBefore = await page.evaluate(() => ({ l: window.__CHASE__.input.left, r: window.__CHASE__.input.right }));
  if (zone) expect(steerBefore.l).toBe(true);
  await page.locator('#items [data-item="shield"]').dispatchEvent("pointerdown", { pointerId: 2, pointerType: "touch", isPrimary: false });
  const r = await page.evaluate(() => ({ count: window.__CHASE__.sim.items.shield.count, on: window.__CHASE__.sim.shieldUntil > window.__CHASE__.sim.elapsed }));
  expect(r).toEqual({ count: 2, on: true });
  // Still steering after the tap.
  expect(await page.evaluate(() => ({ l: window.__CHASE__.input.left, r: window.__CHASE__.input.right }))).toEqual(steerBefore);
  if (zone) await page.locator("#touch").dispatchEvent("pointerup", { pointerId: 1, pointerType: "touch" });
  await expect(page.locator('#items [data-item="shield"]')).toHaveClass(/active/, { timeout: 20000 });
  await expect(page.locator('#items [data-item="shield"] .left')).toHaveText(/^\d\.\d$/, { timeout: 20000 });
  // Pause: the time left stays put.
  await page.locator("#pause").click();
  const left0 = await page.evaluate(() => window.__CHASE__.sim.shieldUntil - window.__CHASE__.sim.elapsed);
  await page.waitForTimeout(1500);
  const left1 = await page.evaluate(() => window.__CHASE__.sim.shieldUntil - window.__CHASE__.sim.elapsed);
  expect(left1).toBeCloseTo(left0, 5);
  // A tap while paused does nothing.
  await page.evaluate(() => window.__CHASE__.ui.itemButtons.clear.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })));
  expect(await page.evaluate(() => window.__CHASE__.sim.items.clear.count)).toBe(3);
  await page.locator("#opt-resume").click();
  // CLEAR, then a new game: all three back.
  await page.locator('#items [data-item="clear"]').dispatchEvent("pointerdown", { pointerId: 3, pointerType: "touch" });
  expect(await page.evaluate(() => window.__CHASE__.sim.items.clear.count)).toBe(2);
  await page.locator("#pause").click();
  await page.locator("#opt-main").click();
  await page.locator("#confirm-ok").click();
  await page.waitForSelector("#home:not([hidden])");
  await page.evaluate(() => window.__CHASE__.chooseMission("cargoRun"));
  await page.evaluate(() => document.querySelector("#start").click());
  await page.waitForFunction(() => window.__CHASE__.state === "running" && window.__CHASE__.sim.started, null, { timeout: 120000 });
  const counts = await page.evaluate(() => Object.values(window.__CHASE__.sim.items).map((s) => s.count));
  expect(counts).toEqual([3, 3, 3]);
  await expect(page.locator("#obj-label")).toHaveText("화물 운송");
});

test("turning the phone: the HUD re-lays out and the camera safe area follows", async ({ page }) => {
  await play(page);
  const before = await page.evaluate(() => window.__CHASE__.renderer.cameraRig.safe?.px);
  const vs = page.viewportSize();
  await page.setViewportSize({ width: vs.height, height: vs.width });
  // (Re-measured on the resize event; slow software rendering: allow time.)
  await expect.poll(() => page.evaluate(() => window.__CHASE__.renderer.cameraRig.safe?.px?.width), { timeout: 20000 }).toBe(vs.height);
  const after = await page.evaluate(() => window.__CHASE__.renderer.cameraRig.safe?.px);
  expect(after.width).toBe(vs.height);
  expect(after.height).toBe(vs.width);
  expect(after).not.toEqual(before);
  const items = await rect(page, "#items"), top = await rect(page, "#objective");
  expect(items.b).toBeLessThanOrEqual(vs.width);
  expect(top.t).toBeGreaterThanOrEqual(0);
  // The car is inside the safe area.
  const car = await page.evaluate(() => window.__CHASE__.renderer.playerScreen());
  expect(car.py).toBeGreaterThan(after.top);
  expect(car.py).toBeLessThan(after.bottom);
});
