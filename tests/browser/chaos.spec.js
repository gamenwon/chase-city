import { test, expect } from "@playwright/test";

// CITY CHAOS in the real game page: everything at once, the HUD, the
// result screen, the vehicle select pictures, and the other missions left
// as they were.
// (Current UI: ?debug opens on the main screen (#home); a mission is
// chosen there - or through chooseMission - and its GAME START (#start)
// plays it. The result screen's retry is #restart; the in-game options
// popup (P) leaves for the main screen after a confirmation.)
async function open(page, query = "?debug&seed=3") {
  await page.goto(`/${query}`);
  await page.waitForFunction(() => window.__CHASE__);
  await page.waitForSelector("#home:not([hidden])", { timeout: 120000 });
}
// GAME START on the main screen; waits on game time, not the wall clock.
async function start(page, after = 0) {
  await page.locator("#start").click();
  await page.waitForFunction(
    (t) => window.__CHASE__.state === "running" && window.__CHASE__.sim.started && window.__CHASE__.sim.elapsed > t,
    after,
    { timeout: 120000 },
  );
}

test("CITY CHAOS: police, target, coins at once; a coin and a target takedown while chased; HUD; result screen", async ({ page }) => {
  await open(page);
  await page.evaluate(() => window.__CHASE__.chooseMission("cityChaos"));
  // (The old briefing title is gone: the main screen holds the mission,
  // ready to start.)
  expect(await page.evaluate(() => [window.__CHASE__.sim.missionId, window.__CHASE__.sim.mission.definition.title, window.__CHASE__.state])).toEqual(["cityChaos", "CITY CHAOS", "ready"]);
  await expect(page.locator("#home")).toBeVisible();
  await start(page, 0.5);
  const s0 = await page.evaluate(() => {
    const { sim } = window.__CHASE__;
    return { police: sim.police.filter((c) => c.state === "active").length, target: sim.target?.state, parcels: sim.pickups.length, coins: sim.coins.length, level: sim.chaos.level };
  });
  expect(s0.police).toBeGreaterThan(0);
  expect(["waiting", "fleeing"]).toContain(s0.target);
  expect(s0.parcels).toBe(0); // no parcels in this build
  expect(s0.coins).toBeGreaterThan(20);
  // (v71 HUD: no wanted-stars panel; the mission card names the mode.)
  await expect(page.locator("#obj-label")).toHaveText("CITY CHAOS");
  expect(await page.evaluate(() => window.__CHASE__.sim.chaos.level)).toBe(1);
  // Drive through a coin, take the target down: the run goes on in the
  // same city.
  const before = await page.evaluate(() => {
    const { sim } = window.__CHASE__;
    sim.arrest = 0;
    const c = sim.coins.find((q) => !q.taken && q.y < 3);
    Object.assign(sim.player, { x: c.x, z: c.z });
    sim.previousPlayer = { x: c.x, z: c.z };
    return { seed: sim.layout.seed, run: sim.runNumber, picked: sim.coinStats.picked };
  });
  await page.waitForFunction((n) => window.__CHASE__.sim.coinStats.picked > n, before.picked, { timeout: 60000 });
  await page.evaluate(() => {
    const { sim } = window.__CHASE__;
    sim.arrest = 0;
    Object.assign(sim.target, { health: 0, state: "wrecked", wreckedAt: sim.elapsed });
    window.__wreckedAt = sim.elapsed;
  });
  // (Half a second of game time for the takedown to be counted.)
  await page.waitForFunction(() => window.__CHASE__.sim.elapsed > window.__wreckedAt + 0.5 || window.__CHASE__.sim.result, null, { timeout: 60000 });
  const after = await page.evaluate(() => {
    const { sim } = window.__CHASE__;
    return { seed: sim.layout.seed, run: sim.runNumber, picked: sim.coinStats.picked, targets: sim.chaos.counts.targets, result: sim.result };
  });
  expect(after.seed).toBe(before.seed);
  expect(after.run).toBe(before.run);
  expect(after.picked).toBeGreaterThan(before.picked);
  expect(after.targets).toBe(1);
  expect(after.result).toBe(null);
  // BUSTED: the result screen sums it up.
  await page.evaluate(() => (window.__CHASE__.sim.arrest = 99));
  await expect(page.locator("#overlay")).toBeVisible({ timeout: 30000 });
  await expect(page.locator("#eyebrow")).toHaveText("BUSTED!");
  await expect(page.locator("#chaos-result")).toBeVisible();
  await expect(page.locator("#cr-targets")).toHaveText("1");
  await expect(page.locator("#cr-parcels")).toBeHidden();
  await expect(page.locator("#restart")).toHaveText("RETRY →");
  await expect(page.locator("#result-vehicle")).toBeVisible();
  await expect(page.locator("#open-select")).toBeVisible();
});

test("vehicle select shows the real model pictures, durability and the selected car", async ({ page }) => {
  await open(page);
  // (The main screen's car button opens the vehicle select page.)
  await page.locator("#home-vehicle").click();
  await expect(page.locator("#garage")).toBeVisible();
  const cards = page.locator("#garage-cars .gc-card");
  await expect(cards).toHaveCount(5); // the evaluation lineup
  const imgs = await page.evaluate(async () => {
    const list = [...document.querySelectorAll("#garage-cars .gc-card img"), document.querySelector("#gp-img")];
    await Promise.all(list.map((i) => (i.complete ? null : new Promise((r) => (i.onload = i.onerror = r)))));
    return list.map((i) => i.naturalWidth);
  });
  expect(imgs.length).toBe(6);
  expect(imgs.every((w) => w > 100)).toBe(true);
  // (Durability: a row of the chosen car's figures.)
  await expect(page.locator('#gp-stats .gs-row[data-key="durability"] .gs-label')).toHaveText("내구도");
  await expect(page.locator('#gp-stats .gs-row[data-key="durability"] .gs-value')).not.toHaveText("");
  await expect(page.locator("#garage-cars .gc-card.current")).toHaveCount(1);
  const selected = await page.evaluate(() => window.__CHASE__.progress.selectedVehicle);
  await expect(page.locator("#garage-cars .gc-card.current")).toHaveAttribute("data-vehicle", selected);
});

test("other missions stay as they were (no CITY CHAOS HUD or systems)", async ({ page }) => {
  test.setTimeout(240000);
  await open(page);
  for (const id of ["survival60", "parcels", "targetHunt"]) {
    await page.evaluate((id) => window.__CHASE__.chooseMission(id), id);
    await start(page, 0.3);
    const r = await page.evaluate(() => ({ mission: window.__CHASE__.sim.missionId, chaos: !!window.__CHASE__.sim.chaos, body: document.body.classList.contains("chaos"), label: document.querySelector("#obj-label").textContent }));
    expect(r.mission).toBe(id);
    expect(r.chaos).toBe(false);
    expect(r.body).toBe(false);
    expect(r.label).not.toBe("CITY CHAOS");
    // Back to the main screen through the options popup.
    await page.keyboard.press("p");
    await page.locator("#opt-main").click();
    await page.locator("#confirm-ok").click();
    await expect(page.locator("#home")).toBeVisible();
  }
});

test("pause popup: MAIN SCREEN asks first, CANCEL stays paused, CONFIRM ends the run and opens the main screen", async ({ page }) => {
  test.setTimeout(240000);
  await open(page);
  for (const id of ["cityChaos", "parcels"]) {
    await page.evaluate((id) => window.__CHASE__.chooseMission(id), id);
    await start(page, 0.8);
    await page.evaluate(() => { window.__CHASE__.sim.arrest = 0; window.__CHASE__.sim.runCoins += 5; });
    await page.keyboard.press("p");
    await expect(page.locator("#options")).toBeVisible();
    await expect(page.locator("#opt-main")).toBeVisible();
    await expect(page.locator("#opt-resume")).toBeVisible(); // resume kept
    await page.locator("#opt-main").click();
    await expect(page.locator("#main-confirm")).toBeVisible();
    await expect(page.locator("#confirm-title")).toHaveText("메인 화면으로 나갈까요?");
    await page.locator("#confirm-cancel").click();
    await expect(page.locator("#main-confirm")).toBeHidden();
    expect(await page.evaluate(() => window.__CHASE__.state)).toBe("paused");
    const wallet = await page.evaluate(() => window.__CHASE__.progress.credits);
    const t = await page.evaluate(() => window.__CHASE__.sim.elapsed);
    await page.waitForTimeout(400);
    expect(await page.evaluate(() => window.__CHASE__.sim.elapsed)).toBe(t); // still paused
    await page.locator("#opt-main").click();
    await page.locator("#confirm-ok").click();
    await expect(page.locator("#options")).toBeHidden();
    await expect(page.locator("#home")).toBeVisible();
    const r = await page.evaluate(() => ({ state: window.__CHASE__.state, mission: window.__CHASE__.sim.missionId, started: window.__CHASE__.sim.started, elapsed: window.__CHASE__.sim.elapsed, credits: window.__CHASE__.progress.credits }));
    expect(r.state).toBe("ready");
    expect(r.mission).toBe(id);
    expect(r.started).toBe(false);
    expect(r.elapsed).toBe(0);
    expect(r.credits).toBeGreaterThanOrEqual(wallet + 5); // coins kept, once
  }
});
