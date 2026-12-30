import { test, expect } from "@playwright/test";

// 10th round, continuous play (docs/v2.0-r10-stability.md).

// A run ended the way the game ends one (its own checks, then the page's
// frame loop shows the result): `coins` collected, then the car wrecked.
async function playAndWreck(page, mission, coins) {
  await page.evaluate((m) => window.__CHASE__.chooseMapMission("downtown", m), mission);
  await page.evaluate(() => document.querySelector("#start").click());
  await page.waitForFunction(() => window.__CHASE__.state === "running" && window.__CHASE__.sim.elapsed > 0.2, null, { timeout: 120000 });
  await page.evaluate((c) => {
    const s = window.__CHASE__.sim;
    s.runCoins = c;
    s.hp = 0;
  }, coins);
  await page.waitForFunction(() => window.__CHASE__.state === "over" && !document.querySelector("#overlay").hidden, null, { timeout: 60000 });
}
async function open(page) {
  await page.goto("/?debug&limited&seed=3");
  await page.waitForFunction(() => window.__CHASE__);
  await page.waitForSelector("#home:not([hidden])", { timeout: 120000 });
}
const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem("chase-city-progress") || "{}").credits || 0);

// The game open in two tabs: each tab kept the save it had loaded and wrote
// all of it back on every change, so the tab that paid last erased the
// other tab's coins. Now a tab takes over the save the other one wrote.
test("two tabs: coins earned in one tab are kept when the other tab pays, and its wallet shows them", async ({ context }) => {
  test.setTimeout(420000);
  const errors = [];
  const A = await context.newPage();
  A.on("pageerror", (e) => errors.push(e.message));
  await open(A);
  const B = await context.newPage();
  B.on("pageerror", (e) => errors.push(e.message));
  await open(B);
  const start = await saved(A);
  await A.bringToFront();
  await playAndWreck(A, "coinRush", 40);
  expect(await saved(A)).toBe(start + 40);
  // Tab B was open all along: it now holds the new balance (and shows it).
  await expect.poll(() => B.evaluate(() => window.__CHASE__.progress.credits)).toBe(start + 40);
  await expect(B.locator("#home-coins")).toHaveText((start + 40).toLocaleString("ko-KR"));
  await B.bringToFront();
  await playAndWreck(B, "targetHunt", 7);
  expect(await saved(B)).toBe(start + 47);
  await expect.poll(() => A.evaluate(() => window.__CHASE__.progress.credits)).toBe(start + 47);
  expect(errors).toEqual([]);
});

// A car change swapped the player's model and left the old one's geometries
// uploaded (renderer.info.memory.geometries): ~20 more with every change,
// for the rest of the page's life.
test("changing the car again and again does not pile up the old cars' geometries", async ({ page }) => {
  test.setTimeout(600000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await open(page);
  await playAndWreck(page, "coinRush", 0);
  const geometries = () => page.evaluate(() => window.__CHASE__.renderer.renderer.info.memory.geometries);
  const counts = [];
  for (let i = 0; i < 8; i++) {
    // Result screen -> vehicle page -> another car -> START (the real buttons).
    await page.evaluate((car) => {
      document.querySelector("#result-vehicle").click();
      document.querySelector(`#garage-cars [data-vehicle="${car}"]`).click();
      document.querySelector("#garage-ok").click();
    }, i % 2 ? "starter" : "super");
    await page.waitForFunction(() => window.__CHASE__.state === "running" && window.__CHASE__.sim.elapsed > 0.3, null, { timeout: 120000 });
    await page.evaluate(() => (window.__CHASE__.sim.hp = 0));
    await page.waitForFunction(() => window.__CHASE__.state === "over" && !document.querySelector("#overlay").hidden, null, { timeout: 60000 });
    counts.push(await geometries());
  }
  // (Each new city varies by a few dozen; before the fix the count rose
  // by ~20 a change: +170 over these 8.)
  expect(Math.max(...counts.slice(-3)), `geometries after each change: ${counts.join(" ")}`).toBeLessThan(Math.max(...counts.slice(0, 3)) + 60);
  expect(errors).toEqual([]);
});
