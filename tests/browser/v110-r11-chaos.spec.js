import { test, expect } from "@playwright/test";

// 11th round: CHAOS MODE's open run in the real page, end to end.
//  - no clock; the card shows WANTED and the destruction score toward the
//    escape gate;
//  - the gate opens at the score (callout, guide), the run goes on;
//  - driving out through it: ESCAPED, the payout (base + bonus by the held
//    WANTED level) is what the wallet gets;
//  - BUSTED: no bonus, only the kept share of the base is paid;
//  - developer mode: WANTED level and "open the gate now".
const start = async (page, query = "") => {
  await page.goto(`/?debug&limited&seed=3${query}`);
  await page.waitForSelector("#home:not([hidden])", { timeout: 120000 });
  await page.evaluate(() => window.__CHASE__.chooseMapMission("downtown", "chaosMode"));
  await page.evaluate(() => document.querySelector("#start").click());
  await page.waitForFunction(() => window.__CHASE__.state === "running" && window.__CHASE__.sim.chaosRun && window.__CHASE__.sim.elapsed > 0.3, null, { timeout: 120000 });
};
// Keep the car free and whole while the test sets things up.
const hold = (page) => page.evaluate(() => {
  const { sim } = window.__CHASE__;
  sim.arrest = 0;
  sim.hp = sim.maxHp;
});

test("open run: no clock, WANTED card; the gate opens at the score; ESCAPED pays base + bonus into the wallet", async ({ page }) => {
  test.setTimeout(300000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await start(page);
  const s0 = await page.evaluate(() => ({ open: window.__CHASE__.sim.chaosRun.open, length: window.__CHASE__.sim.chaosRun.length, missions: window.__CHASE__.sim.chaosRun.missions, gate: window.__CHASE__.sim.chaosRun.gate }));
  expect(s0).toEqual({ open: true, length: 0, missions: false, gate: null });
  await expect(page.locator("#obj-label")).toHaveText(/^WANTED ★☆☆☆☆$/);
  await expect(page.locator("#obj-value")).toHaveText(/^\d[\d,]* \/ [\d,]+$/);
  await expect(page.locator("#obj-bar")).toBeVisible();
  // The score reaches the gate's: it opens on a road, with a callout.
  await hold(page);
  await page.evaluate(() => {
    const { sim } = window.__CHASE__;
    // (Never before GATE.minTime = 40 s: the run's clock moved past it.)
    sim.elapsed = Math.max(sim.elapsed, 41);
    sim.chaos.score += 40000;
    sim.runCoins = Math.max(sim.runCoins, 120);
  });
  await page.waitForFunction(() => window.__CHASE__.sim.chaosRun.gate && window.__CHASE__.sim.escape.phase === "open", null, { timeout: 30000 });
  await expect(page.locator("#obj-note")).toHaveText(/^게이트 열림 · ×[\d.]+ · /);
  await expect(page.locator("#chaos-pop")).toHaveText(/ESCAPE GATE OPEN|WANTED/);
  // The run goes on with the gate open.
  await hold(page);
  await page.waitForTimeout(1500);
  expect(await page.evaluate(() => window.__CHASE__.sim.result)).toBe(null);
  // Out through the gate.
  const wallet0 = await page.evaluate(() => window.__CHASE__.progress.credits);
  await page.evaluate(() => {
    const { sim } = window.__CHASE__;
    const e = sim.escape.exit, G = e.gate ?? 140, f = G - 4;
    const p = sim.player;
    sim.arrest = 0;
    p.x = e.dx ? e.dx * f : e.x;
    p.z = e.dz ? e.dz * f : e.z;
    p.angle = Math.atan2(-e.dx, -e.dz);
    p.vx = e.dx * 22;
    p.vz = e.dz * 22;
    p.speed = 22;
    for (const c of sim.police) if (Math.hypot(c.x - p.x, c.z - p.z) < 30) c.stunTimer = 5;
  });
  await page.waitForFunction(() => window.__CHASE__.sim.result === "success", null, { timeout: 30000 });
  await expect(page.locator("#overlay")).toBeVisible({ timeout: 30000 });
  await expect(page.locator("#eyebrow")).toHaveText("ESCAPED!");
  const r = await page.evaluate(() => ({ pay: window.__CHASE__.sim.chaosRun.payout, outcome: window.__CHASE__.sim.chaosRun.outcome, credits: window.__CHASE__.progress.credits }));
  expect(r.outcome).toBe("escaped");
  expect(r.pay.outcome).toBe("escaped");
  expect(r.pay.total).toBe(r.pay.base + r.pay.bonus);
  expect(r.pay.bonus).toBeGreaterThan(0);
  expect(r.credits - wallet0).toBe(r.pay.total);
  await expect(page.locator("#cr-bonus")).toHaveText(new RegExp(`^\\+${r.pay.bonus}`));
  await expect(page.locator("#cr-coins")).toHaveText(`+${r.pay.total.toLocaleString("ko-KR")}`);
  // (The local statistics row carries the outcome.)
  const row = await page.evaluate(() => window.__CHASE__.stats?.data?.runs?.at(-1) ?? null);
  if (row) {
    expect(row.outcome).toBe("escaped");
    expect(row.payout).toBe(r.pay.total);
  }
  expect(errors).toEqual([]);
});

test("open run: BUSTED loses the bonus and pays only the kept share of the base", async ({ page }) => {
  test.setTimeout(300000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await start(page);
  await hold(page);
  await page.evaluate(() => (window.__CHASE__.sim.runCoins = 200));
  const wallet0 = await page.evaluate(() => window.__CHASE__.progress.credits);
  await page.evaluate(() => (window.__CHASE__.sim.arrest = 99));
  await expect(page.locator("#overlay")).toBeVisible({ timeout: 30000 });
  await expect(page.locator("#eyebrow")).toHaveText("BUSTED!");
  const r = await page.evaluate(() => ({ pay: window.__CHASE__.sim.chaosRun.payout, credits: window.__CHASE__.progress.credits }));
  expect(r.pay.outcome).toBe("busted");
  expect(r.pay.bonus).toBe(0);
  expect(r.pay.base).toBeGreaterThanOrEqual(200);
  expect(r.pay.total).toBe(Math.round(r.pay.base * r.pay.share));
  expect(r.pay.total).toBeLessThan(r.pay.base);
  expect(r.credits - wallet0).toBe(r.pay.total);
  await expect(page.locator("#message")).toHaveText(/기본 보상의 \d+%만 지급/);
  await expect(page.locator("#cr-bonus")).toHaveText("없음");
  expect(errors).toEqual([]);
});

test("a result set outside a game step is still settled: payout on the result screen, the wallet and the stats row", async ({ page }) => {
  test.setTimeout(300000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await start(page);
  await hold(page);
  await page.evaluate(() => (window.__CHASE__.sim.runCoins = 150));
  const wallet0 = await page.evaluate(() => window.__CHASE__.progress.credits);
  // (Not through the arrest: the result itself, between two steps.)
  await page.evaluate(() => (window.__CHASE__.sim.result = "arrested"));
  await expect(page.locator("#overlay")).toBeVisible({ timeout: 30000 });
  const r = await page.evaluate(() => {
    const { sim, progress, stats } = window.__CHASE__;
    const rows = stats.load ? stats.load().runs : stats.data?.runs;
    return { pay: sim.chaosRun.payout, credits: progress.credits, row: rows ? rows[rows.length - 1] : null };
  });
  expect(r.pay).not.toBe(null);
  expect(r.pay.outcome).toBe("busted");
  expect(r.pay.total).toBe(Math.round(r.pay.base * r.pay.share));
  expect(r.credits - wallet0).toBe(r.pay.total);
  if (r.row) expect(r.row.payout).toBe(r.pay.total);
  await expect(page.locator("#message")).toHaveText(/기본 보상의 \d+%만 지급/);
  expect(errors).toEqual([]);
});

test("developer mode: WANTED level and 'open the gate now' in the panel; every car and map start at once", async ({ page }) => {
  test.setTimeout(300000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await start(page, "&dev");
  await page.locator("#pause").click();
  await expect(page.locator("#options")).toBeVisible();
  await page.evaluate(() => (document.getElementById("opt-dev").open = true));
  await page.locator('select[aria-label="WANTED"]').selectOption("4");
  await page.getByRole("button", { name: "탈출 게이트 지금 열기" }).click();
  await expect(page.locator(".dev-status", { hasText: "탈출 게이트 열림" })).toHaveCount(1);
  await page.locator("#opt-resume").click();
  await page.waitForFunction(() => window.__CHASE__.sim.chaosRun.wanted.level === 4 && window.__CHASE__.sim.escape.phase === "open", null, { timeout: 30000 });
  await expect(page.locator("#obj-label")).toHaveText("WANTED ★★★★☆");
  // Back to behaviour-based.
  await page.locator("#pause").click();
  await page.locator('select[aria-label="WANTED"]').selectOption("");
  // Any car on any map, at once (the CHAOS lock and ownership do not apply).
  for (const [map, car] of [["port", "mini"], ["downtown", "armored"]]) {
    await page.locator('#opt-dev select[aria-label="맵"]').selectOption(map);
    await page.locator('#opt-dev select[aria-label="차량"]').selectOption(car);
    await page.locator('#opt-dev select[aria-label="모드"]').selectOption("chaosMode");
    await page.getByRole("button", { name: "이 모드로 바로 시작" }).click();
    await page.waitForFunction(([map, car]) => window.__CHASE__.state === "running" && window.__CHASE__.sim.stageMap === map && window.__CHASE__.sim.vehicleId === car && window.__CHASE__.sim.chaosRun?.open && window.__CHASE__.sim.elapsed > 0.3, [map, car], { timeout: 120000 });
    await page.locator("#pause").click();
  }
  expect(errors).toEqual([]);
});
