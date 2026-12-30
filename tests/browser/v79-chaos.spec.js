import { test, expect } from "@playwright/test";

// v79 shared modes + CHAOS MODE in the real game page:
//  - fresh save: DOWNTOWN's CHAOS MODE card is locked with its progress
//    (0/4, then 3/4); the four mode cards start their own mission;
//  - the fourth standard clear (a real COIN RUSH run: ten BIG COINS, then
//    out through the gate) shows the GOLD trophy popup and unlocks CHAOS;
//  - CHAOS MODE (11th round, rewritten from the 9th round's 90 s run): the
//    open run - the card shows WANTED and the score toward the escape
//    gate, no clock, no sub-mission, no mission banner;
//  - wrecked: the results (buildings, map / car bests), RETRY; then out
//    through the escape gate: ESCAPED! (a success, recorded), RETRY.
const OUT = "test-results/v79";

const home = async (page) => {
  await page.waitForSelector("#home:not([hidden])", { timeout: 120000 });
};
const card = (page, map, mission) => page.locator(`#home-missions .hm-card[data-mission="${mission}"][data-map="${map}"], #home-missions .hm-card[data-id="${map}:${mission}"]`).first();

test("CHAOS MODE: locked -> four standard clears -> GOLD + unlock -> the open CHAOS run -> WRECKED / ESCAPED results", async ({ page }, info) => {
  test.setTimeout(600000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/?debug&seed=3&map=downtown&lockchaos");
  await page.waitForFunction(() => window.__CHASE__);
  await page.evaluate(() => localStorage.removeItem("chase-city-progress"));
  await page.reload();
  await page.waitForFunction(() => window.__CHASE__);
  await home(page);

  // Locked, 0/4.
  const chaosLocked = () => page.evaluate(() => {
    const c = [...document.querySelectorAll("#home-missions .hm-card")].find((e) => e.dataset.kind === "chaos" && (e.dataset.map === "downtown" || (e.dataset.id || "").startsWith("downtown")));
    return c ? { disabled: c.disabled || c.getAttribute("aria-disabled") === "true" || c.classList.contains("locked"), text: c.textContent.replace(/\s+/g, " ") } : null;
  });
  let ch = await chaosLocked();
  expect(ch.disabled).toBe(true);
  expect(ch.text).toMatch(/0\/4/);
  expect(await page.evaluate(() => window.__CHASE__.progress.chaosUnlocked("downtown"))).toBe(false);

  // Three modes recorded as cleared (as the result screen does); 3/4.
  await page.evaluate(() => {
    const P = window.__CHASE__.progress;
    for (const m of ["cargo", "escape", "target"]) P.recordStandard("downtown", m, "starter");
    window.__CHASE__.chooseMap("downtown");
  });
  await page.evaluate(() => window.__CHASE__.chooseMapMission("downtown", "coinRush"));
  ch = await chaosLocked();
  expect(ch.disabled).toBe(true);
  expect(ch.text).toMatch(/3\/4/);
  await page.screenshot({ path: `${OUT}/${info.project.name}-home-locked.png` });

  // The fourth: a COIN RUSH run on DOWNTOWN, played through its own rules.
  await page.evaluate(() => document.querySelector("#start").click());
  await page.waitForFunction(() => window.__CHASE__.state === "running" && window.__CHASE__.sim.started, null, { timeout: 120000 });
  expect(await page.evaluate(() => [window.__CHASE__.sim.mapId, window.__CHASE__.sim.missionId])).toEqual(["downtown", "coinRush"]);
  await page.evaluate(() => {
    const s = window.__CHASE__.sim;
    s.police = [];
    s.policeEnabled = false;
    // (9th round: five BIG COINS win at once; no escape gate.)
    for (let i = 0; i < 5; i++) s.coins.push({ id: s.coins.length, x: 0, z: 0, y: 1.9, kind: "big", big: true, rush: true, value: 10, size: 3.2, taken: true });
  });
  await page.evaluate(() => window.__CHASE__.input.keys.clear());
  await expect.poll(() => page.evaluate(() => window.__CHASE__.sim.result), { timeout: 120000 }).toBe("success");
  // GOLD (and the CHAOS MODE unlock) popup.
  await expect(page.locator("#trophy-pop")).toBeVisible({ timeout: 30000 });
  await expect(page.locator("#trophy-pop .tp-item.gold")).toBeVisible();
  await page.screenshot({ path: `${OUT}/${info.project.name}-trophy-gold.png` });
  // (It also closes on its own after a few seconds; a slow screenshot may
  // outlast it. Tap OK if it is still there, then it is gone.)
  await page.evaluate(() => document.querySelector("#trophy-pop button")?.click());
  await expect(page.locator("#trophy-pop")).toHaveCount(0);
  expect(await page.evaluate(() => window.__CHASE__.progress.chaosUnlocked("downtown"))).toBe(true);
  expect(await page.evaluate(() => window.__CHASE__.progress.standardStatus("downtown").trophies.filter((t) => t.earned).map((t) => t.id))).toEqual(["bronze", "silver", "gold"]);

  // Saved: after a reload the card is open.
  await page.reload();
  await page.waitForFunction(() => window.__CHASE__);
  await home(page);
  ch = await chaosLocked();
  expect(ch.disabled).toBe(false);
  await page.screenshot({ path: `${OUT}/${info.project.name}-home-unlocked.png` });

  // CHAOS MODE (11th round: the open run - no sub-missions, no clock;
  // WANTED and the score toward the gate on the card).
  await page.evaluate(() => window.__CHASE__.chooseMapMission("downtown", "chaosMode"));
  await page.evaluate(() => document.querySelector("#start").click());
  await page.waitForFunction(() => window.__CHASE__.state === "running" && window.__CHASE__.sim.started && window.__CHASE__.sim.chaosRun, null, { timeout: 120000 });
  const view = () =>
    page.evaluate(() => {
      const s = window.__CHASE__.sim, r = s.chaosRun;
      return { t: s.elapsed, length: r.length, id: r.current?.id ?? null, done: r.completed, heli: !!s.heli, items: s.slots.map((k) => s.items[k].count), label: document.querySelector("#obj-label")?.textContent, value: document.querySelector("#obj-value")?.textContent, note: document.querySelector("#obj-note")?.textContent, timeBar: !document.querySelector("#obj-time")?.hidden, banner: document.querySelector("#mission-banner")?.className || "" };
    });
  let v = await view();
  expect(v.length).toBe(0);
  expect(v.id).toBeNull();
  expect(v.items).toEqual([3, 3, 3]);
  await expect(page.locator("#obj-label")).toHaveText(/^WANTED [★☆]{5}$/);
  await expect(page.locator("#obj-value")).toHaveText(/^\d[\d,]* \/ [\d,]+$/);
  await expect(page.locator("#obj-note")).toHaveText(/^파괴로 게이트 열기 · /);
  await page.screenshot({ path: `${OUT}/${info.project.name}-chaos-hud.png` });
  // (No sub-mission ever: no mission banner, no guide arrow.)
  v = await view();
  expect(v.id).toBeNull();
  expect(v.banner).not.toMatch(/start|clear/);
  await expect(page.locator("#escape-guidance")).toBeHidden();

  // Wrecked: the results.
  await page.evaluate(() => {
    const s = window.__CHASE__.sim;
    s.hp = 0;
    s.health = 0;
    s.result = "destroyed";
  });
  await expect(page.locator("#chaos-result")).toBeVisible({ timeout: 30000 });
  await expect(page.locator("#eyebrow")).toHaveText("WRECKED!");
  await expect(page.locator("#cr-missions")).toBeHidden();
  await expect(page.locator("#cr-buildings")).toBeVisible();
  await expect(page.locator("#cr-map-best")).not.toHaveText("");
  await expect(page.locator("#cr-veh-best")).not.toHaveText("");
  await page.screenshot({ path: `${OUT}/${info.project.name}-chaos-result.png` });
  let best = await page.evaluate(() => window.__CHASE__.progress.chaosRecord("downtown"));
  expect(best.cleared).toBeFalsy();
  // RETRY: a new CHAOS run on the same map, from the start of the clock.
  await page.locator("#restart").click();
  await page.waitForFunction(() => window.__CHASE__.state === "running" && window.__CHASE__.sim.chaosRun && window.__CHASE__.sim.elapsed < 30, null, { timeout: 120000 });
  expect(await page.evaluate(() => window.__CHASE__.sim.mapId)).toBe("downtown");
  // The score opens the gate; out through it (the car kept whole and
  // free): ESCAPED!
  await page.evaluate(() => {
    const s = window.__CHASE__.sim;
    s.elapsed = Math.max(s.elapsed, 41);
    s.chaos.score += 40000;
    window.__v79keep = setInterval(() => {
      if (!s.result) {
        s.health = 100;
        s.arrest = 0;
      }
    }, 30);
  });
  await page.waitForFunction(() => window.__CHASE__.sim.escape.phase === "open", null, { timeout: 30000 });
  await page.evaluate(() => {
    const s = window.__CHASE__.sim, e = s.escape.exit, f = (e.gate ?? 140) - 4, p = s.player;
    p.x = e.dx ? e.dx * f : e.x;
    p.z = e.dz ? e.dz * f : e.z;
    p.angle = Math.atan2(-e.dx, -e.dz);
    p.vx = e.dx * 22;
    p.vz = e.dz * 22;
    p.speed = 22;
  });
  await expect(page.locator("#chaos-result")).toBeVisible({ timeout: 120000 });
  await page.evaluate(() => clearInterval(window.__v79keep));
  expect(await page.evaluate(() => window.__CHASE__.sim.result)).toBe("success");
  await expect(page.locator("#eyebrow")).toHaveText("ESCAPED!");
  await expect(page.locator("#restart")).toBeVisible();
  await page.screenshot({ path: `${OUT}/${info.project.name}-chaos-clear.png` });
  best = await page.evaluate(() => window.__CHASE__.progress.chaosRecord("downtown"));
  expect(best.score).toBeGreaterThanOrEqual(0);
  const clears = await page.evaluate(() => window.__CHASE__.progress.data.chaos.downtown.clears);
  expect(clears).toBe(1);
  // RETRY again at once.
  await page.locator("#restart").click();
  await page.waitForFunction(() => window.__CHASE__.state === "running" && window.__CHASE__.sim.chaosRun && !window.__CHASE__.sim.result, null, { timeout: 120000 });
  expect(errors).toEqual([]);
});
