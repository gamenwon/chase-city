import { test, expect } from "@playwright/test";

// v79 shared modes + CHAOS MODE in the real game page:
//  - fresh save: DOWNTOWN's CHAOS MODE card is locked with its progress
//    (0/4, then 3/4); the four mode cards start their own mission;
//  - the fourth standard clear (a real COIN RUSH run: ten BIG COINS, then
//    out through the gate) shows the GOLD trophy popup and unlocks CHAOS;
//  - CHAOS MODE: the mission card (title, progress, completed count, clock),
//    a mission completed by the player's own destruction -> the green
//    completion card, the count goes up, the game runs on through a
//    breather, then exactly one next mission (no pause at any point);
//  - wrecked: the results (missions, buildings, map / car bests), RETRY.
const OUT = "test-results/v79";

const home = async (page) => {
  await page.waitForSelector("#home:not([hidden])", { timeout: 120000 });
};
const card = (page, map, mission) => page.locator(`#home-missions .hm-card[data-mission="${mission}"][data-map="${map}"], #home-missions .hm-card[data-id="${map}:${mission}"]`).first();

test("CHAOS MODE: locked -> four standard clears -> GOLD + unlock -> a CHAOS run with missions -> results", async ({ page }, info) => {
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
    for (let i = 0; i < 10; i++) s.coins.push({ id: s.coins.length, x: 0, z: 0, y: 1.9, kind: "big", big: true, rush: true, value: 10, size: 3.2, taken: true });
  });
  await expect.poll(() => page.evaluate(() => window.__CHASE__.sim.escape.phase), { timeout: 30000 }).toBe("open");
  // Out through the gate (placed at the road end, driven straight out).
  await page.evaluate(() => {
    const s = window.__CHASE__.sim, e = s.escape.exit, p = s.player;
    Object.assign(p, { x: e.anchor.x, z: e.anchor.z, y: 0, level: 0, angle: Math.atan2(-e.dx, -e.dz), vx: -Math.sin(Math.atan2(-e.dx, -e.dz)) * 20, vz: -Math.cos(Math.atan2(-e.dx, -e.dz)) * 20 });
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

  // CHAOS MODE.
  await page.evaluate(() => window.__CHASE__.chooseMapMission("downtown", "chaosMode"));
  await page.evaluate(() => document.querySelector("#start").click());
  await page.waitForFunction(() => window.__CHASE__.state === "running" && window.__CHASE__.sim.started && window.__CHASE__.sim.chaosRun, null, { timeout: 120000 });
  // (The run as the player sees it, read in the page in one go.)
  await page.evaluate(() => {
    window.__v79view = () => {
      const s = window.__CHASE__.sim, r = s.chaosRun;
      return { t: s.elapsed, id: r.current?.id, serial: r.current?.serial, timed: !!r.current?.inst?.limit, done: r.completed, heli: !!s.heli, items: s.slots.map((k) => s.items[k].count), label: document.querySelector("#obj-label")?.textContent, value: document.querySelector("#obj-value")?.textContent };
    };
  });
  const view = () => page.evaluate(() => window.__v79view());
  let v = await view();
  expect(v.id).toBeTruthy();
  expect(v.items).toEqual([3, 3, 3]);
  await expect(page.locator("#obj-label")).not.toHaveText("");
  await expect(page.locator("#obj-value")).toHaveText(/\d+ \/ \d+/);
  await page.screenshot({ path: `${OUT}/${info.project.name}-chaos-hud.png` });

  // A POLICE mission, completed by the player wrecking police cars.
  // (Started, read and its police cars wrecked in one evaluate: the game
  // runs on between two evaluate calls, and under a slow software renderer
  // the mission could end there on its own - it did, current was null.
  // From here on the run is recorded every animation frame and the checks
  // read the record at the game moment they are about, not whatever the
  // page shows when a slow screenshot is over.)
  const before = await page.evaluate(async () => {
    const { chaosMission } = await import("/src/game/chaos-missions.js");
    const { startMission } = await import("/src/game/chaos-run.js");
    const { chaosDestroyed } = await import("/src/game/chaos.js");
    const s = window.__CHASE__.sim, r = s.chaosRun;
    r.current.def.stop?.(s, r, r.current.inst);
    r.current = null;
    startMission(s, r, chaosMission("police"));
    const before = window.__v79view();
    const rec = (window.__v79rec = []);
    const f = () => {
      if (window.__CHASE__.sim !== s) return;
      rec.push(window.__v79view());
      if (rec.length < 20000) requestAnimationFrame(f);
    };
    if (r.current?.id === "police") {
      const p = s.player, m = r.current.inst;
      for (let k = 0; k < m.need; k++) chaosDestroyed(s, "police", `test-police-${k}`, p.x + 3, p.z + k, 0, true);
    }
    requestAnimationFrame(f);
    return before;
  });
  expect(before.id).toBe("police");
  // The first frame after the clear.
  const cleared = await (await page.waitForFunction((done) => window.__v79rec.find((x) => x.done > done) || null, before.done, { timeout: 60000 })).jsonValue();
  // (The clear is the centred mission banner - ui/mission-banner.js -
  // with the reward the run gave; the next mission is announced after it.)
  const banner = page.locator("#mission-banner");
  await expect(banner).toHaveClass(/clear/, { timeout: 10000 });
  await expect(banner.locator(".mb-title")).toHaveText("MISSION CLEAR!");
  await expect(banner.locator(".mb-sub")).not.toHaveText("");
  await page.screenshot({ path: `${OUT}/${info.project.name}-chaos-clear.png` });
  v = cleared;
  expect(v.done).toBe(before.done + 1);
  // The breather: no mission, the game time still running.
  expect(v.id).toBeFalsy();
  const t0 = v.t;
  // (Game seconds, not wall time: a software-rendered frame is slow. Read
  // from the record from the clear on, so a slow screenshot above cannot
  // use the breather up.)
  const ran = await (await page.waitForFunction((t0) => {
    const x = window.__v79rec.find((x) => x.t >= t0 && (x.t > t0 + 0.8 || x.id));
    return x ? { t: x.t - t0, next: !!x.id } : null;
  }, t0, { timeout: 60000 })).jsonValue();
  expect(ran.next, "still in the breather after 0.8 s of game time").toBe(false);
  // (5th round: free driving, nothing about the next mission on the card.)
  await expect(page.locator("#obj-label")).toHaveText("CHAOS MODE");
  await expect(page.locator("#objective")).not.toContainText("다음 미션");
  // Then exactly one next mission.
  // (6-8 game seconds: far longer in wall time with a software renderer.)
  // (The first frame with a mission, from the record.)
  v = await (await page.waitForFunction((t0) => window.__v79rec.find((x) => x.t >= t0 && x.id) || null, t0, { timeout: 120000 })).jsonValue();
  expect(v.serial).toBe(before.serial + 1);
  expect(v.id).not.toBe("police");
  await expect(banner).toHaveClass(/start/, { timeout: 15000 });
  // (6th round: a mission with a clock is announced as a CHALLENGE.)
  const timed = v.timed;
  await expect(banner.locator(".mb-title")).toHaveText(`${timed ? "CHALLENGE" : "MISSION"} ${String(v.done + 1).padStart(2, "0")}`);

  // Wrecked: the results.
  await page.evaluate(() => {
    const s = window.__CHASE__.sim;
    s.hp = 0;
    s.health = 0;
    s.result = "destroyed";
  });
  await expect(page.locator("#chaos-result")).toBeVisible({ timeout: 30000 });
  await expect(page.locator("#cr-missions")).toHaveText(String(v.done));
  await expect(page.locator("#cr-buildings")).toBeVisible();
  await expect(page.locator("#cr-map-best")).not.toHaveText("");
  await expect(page.locator("#cr-veh-best")).not.toHaveText("");
  await page.screenshot({ path: `${OUT}/${info.project.name}-chaos-result.png` });
  const best = await page.evaluate(() => window.__CHASE__.progress.chaosRecord("downtown"));
  expect(best.missions).toBe(v.done);
  // RETRY: a new CHAOS run on the same map.
  await page.locator("#restart").click();
  await page.waitForFunction(() => window.__CHASE__.state === "running" && window.__CHASE__.sim.chaosRun && window.__CHASE__.sim.chaosRun.completed === 0, null, { timeout: 120000 });
  expect(await page.evaluate(() => window.__CHASE__.sim.mapId)).toBe("downtown");
  expect(errors).toEqual([]);
});
