import { test, expect } from "@playwright/test";

// 10th round: local play statistics (game/play-stats.js, ui/dev-stats-panel.js).
// A run that ends (or is left) writes one row under its own key on this
// device; a normal page shows nothing of it; the developer panel (?dev)
// shows the summary and exports JSON / CSV without any network request;
// a damaged stored value does not stop the game.
const KEY = "chase-city-stats";

async function open(page, query) {
  await page.goto(`/${query}`);
  await page.waitForFunction(() => window.__CHASE__);
  await page.waitForSelector("#home:not([hidden])", { timeout: 120000 });
}
async function running(page, after = 0) {
  await page.waitForFunction(
    (t) => window.__CHASE__.state === "running" && window.__CHASE__.sim.started && window.__CHASE__.sim.elapsed > t,
    after,
    { timeout: 120000 },
  );
}
const stored = (page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) || "null"), KEY);
async function wreck(page) {
  await page.evaluate(() => {
    const sim = window.__CHASE__.sim;
    sim.hitCooldown = 0;
    sim.health = 0;
  });
  await expect(page.locator("#overlay")).toBeVisible({ timeout: 30000 });
  await expect(page.locator("#eyebrow")).toHaveText("WRECKED!");
}

test("normal page: runs are recorded locally (no UI, no network); the progress save is untouched", async ({ page }) => {
  test.setTimeout(300000);
  const errors = [];
  const external = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => {
    const u = new URL(r.url());
    // (The page's web fonts come from Google Fonts - index.html, before
    // this round; see docs/v2.0-r10-release-readiness.md. Anything else
    // off this host would be new.)
    if (["fonts.googleapis.com", "fonts.gstatic.com"].includes(u.hostname)) return;
    if (!["127.0.0.1", "localhost"].includes(u.hostname) && !u.protocol.startsWith("data") && !u.protocol.startsWith("blob")) external.push(r.url());
  });
  await open(page, "?debug&mission=survival60&seed=3");
  expect(await stored(page)).toBe(null); // (nothing written before a run)
  await page.locator("#start").click();
  await running(page, 0.5);
  await wreck(page);
  let s = await stored(page);
  expect(s.version).toBe(1);
  expect(s.runs).toHaveLength(1);
  expect(s.runs[0]).toMatchObject({ mission: "survival60", mode: "escape", map: "downtown", car: "starter", result: "wrecked", dev: false, streak: 1 });
  expect(s.runs[0].dur).toBeGreaterThan(0.4);
  // RETRY, then leave through the options popup: a second row, "quit", in a row.
  await page.locator("#restart").click();
  await running(page, 0.5);
  await page.keyboard.press("p");
  await page.locator("#opt-main").click();
  await page.locator("#confirm-ok").click();
  await expect(page.locator("#home")).toBeVisible();
  s = await stored(page);
  expect(s.runs.map((r) => [r.result, r.streak])).toEqual([["wrecked", 1], ["quit", 2]]);
  expect(s.sessions).toHaveLength(1);
  expect(s.sessions[0]).toMatchObject({ runs: 2, retries: 1, maxStreak: 2, dev: false });
  // The player's save keeps its own format; no statistics UI on a normal page.
  const progress = await page.evaluate(() => JSON.parse(localStorage.getItem("chase-city-progress")));
  expect(progress.version).toBe(1);
  expect(progress.stats).toBeUndefined();
  expect(await page.locator("#dev-stats").count()).toBe(0);
  expect(external).toEqual([]);
  expect(errors).toEqual([]);
});

test("developer panel: summary table, JSON copy, CSV download, reset; a damaged stored value is ignored", async ({ page }) => {
  test.setTimeout(300000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript((k) => {
    if (!sessionStorage.getItem("seeded")) {
      sessionStorage.setItem("seeded", "1");
      localStorage.setItem(k, "{damaged");
    }
  }, KEY);
  await open(page, "?debug&dev&mission=survival60&seed=3");
  await page.locator("#start").click();
  await running(page, 0.5);
  await wreck(page);
  const s = await stored(page);
  expect(s.runs).toHaveLength(1);
  expect(s.runs[0]).toMatchObject({ result: "wrecked", dev: true });
  // Open the developer panel from a new run's options popup.
  await page.locator("#restart").click();
  await running(page, 0.3);
  await page.keyboard.press("p");
  await expect(page.locator("#options")).toBeVisible();
  await page.evaluate(() => (document.getElementById("opt-dev").open = true));
  const box = page.locator("#dev-stats");
  await expect(box).toBeVisible();
  await expect(box.locator("table")).toContainText("ESCAPE");
  await expect(box.locator("table")).toContainText("starter");
  await expect(box.locator("table")).toContainText("파괴 1");
  // JSON copy: clipboard, or the text box to copy by hand.
  await box.getByRole("button", { name: "JSON 복사" }).click();
  await expect(box.locator("textarea")).toBeVisible();
  const json = JSON.parse(await box.locator("textarea").inputValue());
  expect(json.runs).toHaveLength(1);
  expect(json.summary[0]).toMatchObject({ mode: "escape", car: "starter", runs: 1 });
  // CSV download: a file made in the page.
  const [download] = await Promise.all([page.waitForEvent("download"), box.getByRole("button", { name: "CSV 다운로드" }).click()]);
  expect(download.suggestedFilename()).toMatch(/^chase-city-stats-\d{8}-\d{4}\.csv$/);
  const path = await download.path();
  const csv = (await import("node:fs")).readFileSync(path, "utf8").replace(/^\ufeff/, "").trim().split(/\r\n/);
  expect(csv).toHaveLength(2);
  expect(csv[0].startsWith("id,at,build")).toBe(true);
  expect(csv[1]).toContain(",wrecked,");
  // Reset asks first, then clears only the statistics.
  const reset = box.getByRole("button", { name: "통계 초기화" });
  await reset.click();
  expect((await stored(page)).runs).toHaveLength(1);
  await box.getByRole("button", { name: "한 번 더 누르면 통계 삭제" }).click();
  await expect(box.locator("table")).toContainText("아직 기록된 런이 없습니다");
  expect(await stored(page)).toBe(null);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("chase-city-dev-progress") || '{"version":1}').version)).toBe(1);
  // The run in play goes on.
  await page.locator("#opt-resume").click();
  await running(page, 0.6);
  expect(errors).toEqual([]);
});
