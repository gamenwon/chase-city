import { test, expect } from "@playwright/test";

// V2.0 mission platform in the real game page (city on, device budgets).
const OUT = "test-results/v20";

// (Current UI: ?debug opens on the main screen (#home): the map's mode
// cards (COIN RUSH / CARGO RUN / ESCAPE / TARGET / CHAOS MODE) and GAME
// START (#start); a card chooses its mode (V2.0 art: the car is on the
// same page). NEXT on a result opens the car page (#garage, START #garage-ok). The result screen's retry is #restart, NEXT #next-mission,
// the main screen #open-select. The old briefing panel and mission list
// are gone. These tests start from the police chase, ESCAPE (survival60).)
async function open(page, query = "?debug&mission=survival60") {
  await page.goto(`/${query}`);
  await page.waitForFunction(() => window.__CHASE__);
  await page.waitForSelector("#home:not([hidden])", { timeout: 120000 });
}
// Wait until the run is on and has played `after` seconds of game time.
async function running(page, after = 0) {
  await page.waitForFunction(
    (t) => window.__CHASE__.state === "running" && window.__CHASE__.sim.started && window.__CHASE__.sim.elapsed > t,
    after,
    { timeout: 120000 },
  );
}
// GAME START on the main screen.
async function start(page, after = 0) {
  await page.locator("#start").click();
  await running(page, after);
}
// In a run: options popup -> main screen (confirmed).
async function toMain(page) {
  await page.keyboard.press("p");
  await page.locator("#opt-main").click();
  await page.locator("#confirm-ok").click();
  await expect(page.locator("#home")).toBeVisible();
}
// Drive the player through each parcel (the run itself is the real game).
async function collectAll(page) {
  await page.evaluate(() => {
    const s = window.__CHASE__.sim;
    for (const q of s.pickups) {
      Object.assign(s.player, { x: q.x, z: q.z });
      s.previousPlayer = { x: q.x, z: q.z };
      s.update(1 / 60, {});
    }
  });
}
const modeCard = (page, mission) => page.locator(`#home-missions .hm-card[data-mission="${mission}"]`);

test("mission select: the map's modes listed in order; choosing one changes the mission, HUD and rules", async ({
  page,
}, info) => {
  test.setTimeout(300000);
  await open(page);
  // The main screen lists DOWNTOWN's modes in order, the one in play
  // (ESCAPE, from ?mission) highlighted, each with its clock rule.
  await expect(page.locator("#home")).toBeVisible();
  const cards = page.locator("#home-missions .hm-card");
  await expect(cards).toHaveCount(5);
  await expect(cards.nth(0)).toContainText("COIN RUSH");
  await expect(cards.nth(1)).toContainText("CARGO RUN");
  await expect(cards.nth(2)).toContainText("ESCAPE");
  await expect(cards.nth(3)).toContainText("TARGET");
  await expect(cards.nth(4)).toContainText("CHAOS MODE");
  expect(await cards.evaluateAll((l) => l.map((b) => b.dataset.mission))).toEqual(["coinRush", "cargoRun", "survival60", "targetHunt", "chaosMode"]);
  await expect(modeCard(page, "survival60")).toHaveAttribute("aria-current", "true");
  // (9th round: ESCAPE has a 90 s clock - RC1 had none, "시간 제한 없음".)
  const [cargoTime, escapeTime] = await page.evaluate(async () => { const M = (await import("/src/game/missions.js")).MISSIONS; return [M.cargoRun.timeLimit, M.survival60.timeLimit]; });
  await expect(modeCard(page, "survival60")).toContainText(`${escapeTime}초`);
  await expect(modeCard(page, "cargoRun")).toContainText(`${cargoTime}초`);
  // (9th round: COIN RUSH 75 s, TARGET 60 s - it had no clock.)
  await expect(modeCard(page, "coinRush")).toContainText("75초");
  await expect(modeCard(page, "targetHunt")).toContainText("60초");
  await page.screenshot({ path: `${OUT}/${info.project.name}-select.png` });
  // Choosing TARGET: marked, not started; START plays its own rules (no
  // police, a target car, the target HUD).
  await modeCard(page, "targetHunt").click();
  await expect(modeCard(page, "targetHunt")).toHaveAttribute("aria-current", "true");
  await expect(page.locator("#garage")).toBeHidden();
  expect(await page.evaluate(() => [window.__CHASE__.sim.missionId, window.__CHASE__.state])).toEqual(["targetHunt", "ready"]);
  await page.locator("#start").click();
  await running(page, 1);
  await expect(page.locator("#home")).toBeHidden();
  await expect(page.locator("#garage")).toBeHidden();
  const t = await page.evaluate(() => {
    const sim = window.__CHASE__.sim;
    return { mission: sim.missionId, police: sim.police.length, target: !!sim.target, label: document.querySelector("#obj-label").textContent, value: document.querySelector("#obj-value").textContent, clock: !document.querySelector("#obj-time").hidden };
  });
  expect(t.mission).toBe("targetHunt");
  expect(t.clock).toBe(true);
  expect(t.police).toBe(0);
  expect(t.target).toBe(true);
  expect(t.label).toBe("TARGET");
  expect(t.value).toMatch(/^\d+%$/);
  // The parcel run (still a mission, no longer on the main screen: chosen
  // directly): no police, five parcels, its HUD, clock and guide arrow.
  await toMain(page);
  await page.evaluate(() => window.__CHASE__.chooseMission("parcels"));
  await start(page, 1.5);
  await expect(page.locator("#overlay")).toBeHidden();
  const s = await page.evaluate(() => {
    const sim = window.__CHASE__.sim;
    return {
      police: sim.police.length,
      pickups: sim.pickups.length,
      taken: sim.pickups.filter((q) => q.taken).length,
      label: document.querySelector("#obj-label").textContent,
      value: document.querySelector("#obj-value").textContent,
      clock: !document.querySelector("#obj-time").hidden,
      gone: ["#heat", "#speed", "#mission-hud", ".district"].filter((q) => document.querySelector(q)),
      arrow: !document.querySelector("#escape-guidance").hidden,
      arrowName: document.querySelector("#escape-name").textContent,
    };
  });
  expect(s.police).toBe(0);
  expect(s.pickups).toBe(5);
  expect(s.label).toBe("택배 수거");
  // (Usually none yet; the random city can put one next to the start.)
  expect(s.taken).toBeLessThan(5);
  expect(s.value).toBe(`${s.taken} / 5`);
  expect(s.clock).toBe(true);
  expect(s.gone).toEqual([]);
  expect(s.arrow).toBe(true);
  expect(s.arrowName).toBe("택배");
  await page.screenshot({ path: `${OUT}/${info.project.name}-parcels-play.png` });
});

test("collect mission success: result screen, credits paid once and kept after reload", async ({
  page,
}, info) => {
  test.setTimeout(240000);
  await open(page);
  await page.evaluate(() => window.__CHASE__.chooseMission("parcels"));
  await start(page, 0.5);
  await collectAll(page);
  await expect(page.locator("#overlay")).toBeVisible({ timeout: 30000 });
  await expect(page.locator("#eyebrow")).toHaveText("MISSION COMPLETE!");
  await expect(page.locator("#title")).toHaveText("택배 수거 성공!");
  await expect(page.locator("#result-earned")).toHaveText(/^\+3\d\d 코인/);
  await expect(page.locator("#wallet-credits")).toHaveText(/^3\d\d$/);
  // (The catalog lists CITY CHAOS only: no mission after this one, so
  // NEXT stays hidden; retry and the main screen are offered.)
  await expect(page.locator("#next-mission")).toBeHidden();
  await expect(page.locator("#restart")).toBeVisible();
  await expect(page.locator("#open-select")).toBeVisible();
  await page.screenshot({ path: `${OUT}/${info.project.name}-clear.png` });
  // Paid once: the 300 reward plus the coins picked up on the way (the
  // car is driven through the city, it may pass a coin); showing the
  // result again cannot pay twice.
  const paid = await page.evaluate(() => [window.__CHASE__.progress.credits, window.__CHASE__.sim.runCoins]);
  expect(paid[0]).toBe(300 + paid[1]);
  await expect(page.locator("#wallet-credits")).toHaveText(String(paid[0]));
  await page.evaluate(() => window.__CHASE__.progress.pay("x", "y", 0));
  expect(await page.evaluate(() => window.__CHASE__.progress.credits)).toBe(paid[0]);
  await page.reload();
  await page.waitForFunction(() => window.__CHASE__);
  await page.waitForSelector("#home:not([hidden])", { timeout: 120000 });
  await expect(page.locator("#wallet-credits")).toHaveText(/^3\d\d$/);
  await expect(page.locator("#home-coins")).toHaveText(/^3\d\d$/);
  const record = await page.evaluate(() =>
    window.__CHASE__.progress.missionRecord("parcels"),
  );
  expect(record.plays).toBe(1);
  expect(record.clears).toBe(1);
  // The last mission chosen is saved. (PARCELS is not on the main screen
  // any more, so the game opens on the ?mission one; a mission that is
  // listed is offered again after a reload.)
  expect(await page.evaluate(() => [window.__CHASE__.progress.data.lastMission, window.__CHASE__.sim.missionId])).toEqual(["parcels", "survival60"]);
  await page.evaluate(() => window.__CHASE__.chooseMission("targetHunt"));
  await page.reload();
  await page.waitForFunction(() => window.__CHASE__);
  await page.waitForSelector("#home:not([hidden])", { timeout: 120000 });
  expect(await page.evaluate(() => window.__CHASE__.sim.missionId)).toBe("targetHunt");
  await expect(modeCard(page, "targetHunt")).toHaveAttribute("aria-current", "true");
});

test("chase result lists what the player destroyed, from real events, each object once; next mission and retry work", async ({
  page,
}, info) => {
  test.setTimeout(300000);
  // (One fixed city, so the shots are the same every time.)
  await open(page, "?debug&mission=survival60&seed=3");
  await start(page, 0.4);
  const policeAtStart = await page.evaluate(() => window.__CHASE__.sim.police.length);
  const counts = await page.evaluate(async () => {
    const { PROPS } = await import("/src/game/city.js");
    const { CONFIG } = await import("/src/game/config.js");
    const s = window.__CHASE__.sim;
    // (The generated city: each piece of street furniture stands on the
    // pavement beside a road of the layout's road graph; the car comes at
    // it straight from that road.)
    const roads = s.layout.graph.edges.filter((e) => e.kind === "road");
    const kerb = (p) => {
      let best = null;
      for (const e of roads)
        for (let i = 1; i < e.pts.length; i++) {
          const a = e.pts[i - 1], b = e.pts[i];
          const dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz;
          if (!L2) continue;
          const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / L2));
          const cx = a.x + dx * t, cz = a.z + dz * t, d = Math.hypot(p.x - cx, p.z - cz);
          if (!best || d < best.d) best = { d, cx, cz, w: e.width };
        }
      return best;
    };
    const hit = (prop, speed) => {
      const k = kerb(prop);
      const nx = (prop.x - k.cx) / k.d, nz = (prop.z - k.cz) / k.d;
      const gap = CONFIG.radius + PROPS[prop.kind].r + 0.25;
      const angle = Math.atan2(-nx, -nz);
      Object.assign(s.player, {
        x: prop.x - nx * gap,
        z: prop.z - nz * gap,
        y: 0,
        level: 0,
        angle,
        vx: nx * speed,
        vz: nz * speed,
        speed,
        // (teleported: drop any turn-round still under way from the last hit)
        postEscape: null,
        wallStuck: null,
      });
      s.previousPlayer = { x: s.player.x, z: s.player.z };
      // (The car is stopped a few steps after a standing one goes down, or
      // after a lying one is kicked along (or passed), so nothing else on
      // that busy pavement is taken along.)
      const standing = prop.state === "stand";
      const x0 = s.player.x, z0 = s.player.z;
      let kicked = false;
      for (let i = 0, after = 0; i < 40 && after < 6; i++) {
        s.arrest = 0;
        s.update(1 / 60, {});
        if (!standing && prop.state === "tumble") kicked = true;
        if (standing ? prop.state !== "stand" : kicked || (s.player.x - x0) * nx + (s.player.z - z0) * nz > gap + 1.5) after++;
      }
      Object.assign(s.player, { vx: 0, vz: 0, speed: 0 });
      s.health = 100;
      s.hitCooldown = 0;
      return kicked;
    };
    // Clean shots: kerb furniture of one road, nothing else standing
    // within 3 m, well apart from each other.
    const used = [];
    const pick = (kind, n) => {
      const out = [];
      for (const p of s.city.props) {
        if (out.length >= n) break;
        if (p.kind !== kind || p.state !== "stand") continue;
        const k = kerb(p);
        if (!k || Math.abs(k.d - (k.w / 2 + 1.25)) > 0.3) continue;
        if (s.city.props.some((q) => q !== p && q.state === "stand" && Math.hypot(q.x - p.x, q.z - p.z) < 3)) continue;
        if ([...used, ...out].some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 25)) continue;
        out.push(p);
      }
      used.push(...out);
      return out;
    };
    const cans = pick("trash", 3);
    const trees = pick("tree", 1);
    // (The police and the traffic knock street furniture over too: the
    // city's totals count those, the player's record does not. The record
    // is compared with the city's own break events of these steps that it
    // marks as the player's.)
    const before = { tally: { ...s.tally.counts }, eventId: s.city.eventId };
    for (const q of cans) hit(q, 9);
    const first = s.tally.counts.trash || 0;
    // The same cans again while lying on the road (kicked along at a
    // walking pace): no new count.
    let again = 0;
    for (const q of cans) {
      // (still rolling from the first hit: let it come to rest)
      for (let i = 0; i < 120 && q.state === "tumble"; i++) {
        s.arrest = 0;
        s.update(1 / 60, {});
      }
      if (q.state === "down" && hit(q, 5)) again++;
    }
    const othersAfterCans = { ...s.tally.counts, trash: 0 };
    for (const q of trees) hit(q, 20);
    const evs = s.city.events.filter((e) => e.id > before.eventId);
    const mine = (kind) => new Set(evs.filter((e) => e.type === "prop" && e.action === "break" && e.byPlayer && e.kind === kind).map((e) => e.targetId)).size;
    const result = {
      picked: [cans.length, trees.length],
      first,
      othersAfterCans,
      again,
      cansDown: cans.filter((q) => q.state !== "stand").length,
      tally: { ...s.tally.counts },
      before: before.tally,
      // (the city's event list keeps its last 64: none of these trimmed)
      complete: evs.length > 0 && evs[0].id === before.eventId + 1,
      city: { trash: mine("trash"), tree: mine("tree") },
    };
    s.health = 0;
    s.hitCooldown = 0;
    return result;
  });
  expect(counts.picked).toEqual([3, 1]);
  expect(counts.cansDown).toBe(3);
  expect(counts.again).toBeGreaterThanOrEqual(1);
  expect(counts.first).toBe(3);
  expect(counts.before).toEqual({});
  expect(counts.tally.trash).toBe(3);
  // (The can shots knock over nothing else.)
  expect(counts.othersAfterCans).toEqual({ trash: 0 });
  // (V2.0 vehicle pass: at 20 m/s the car keeps going after the tree and
  // may take the next one on the pavement down too - as tests/v20.test.js
  // allows; each counted once, and nothing but trees and the three cans.)
  expect(counts.tally.tree).toBeGreaterThanOrEqual(1);
  expect(Object.keys(counts.tally).sort()).toEqual(["trash", "tree"]);
  // Matches the city's own counts (nothing counted twice or missed).
  expect(counts.complete).toBe(true);
  expect(counts.tally.trash).toBe(counts.city.trash);
  expect(counts.tally.tree).toBe(counts.city.tree);
  await expect(page.locator("#overlay")).toBeVisible({ timeout: 30000 });
  await expect(page.locator("#eyebrow")).toHaveText("WRECKED!");
  await expect(page.locator("#result-destroyed li")).toHaveText([
    "쓰레기통 3개",
    `가로수 ${counts.tally.tree}그루`,
  ]);
  await expect(page.locator("#result-earned")).toHaveText(/^\+\d+ 코인/);
  await expect(page.locator("#restart")).toHaveText("RESTART →");
  await page.screenshot({ path: `${OUT}/${info.project.name}-wrecked.png` });
  // Next mission (the map's next mode, TARGET) -> its vehicle page, not
  // started yet.
  await expect(page.locator("#next-mission")).toBeVisible();
  await page.locator("#next-mission").click();
  await expect(page.locator("#garage")).toBeVisible();
  await expect(page.locator("#overlay")).toBeHidden();
  expect(await page.evaluate(() => [window.__CHASE__.sim.missionId, window.__CHASE__.state])).toEqual(["targetHunt", "ready"]);
  // Back to the chase through the main screen's list, then retry straight
  // from a result.
  await page.locator("#garage-close").click();
  await expect(page.locator("#home")).toBeVisible();
  await modeCard(page, "survival60").click();
  await expect(modeCard(page, "survival60")).toHaveAttribute("aria-current", "true");
  await page.locator("#start").click();
  await running(page, 0.3);
  expect(await page.evaluate(() => window.__CHASE__.sim.missionId)).toBe("survival60");
  await page.evaluate(() => {
    window.__CHASE__.sim.health = 0;
  });
  await expect(page.locator("#overlay")).toBeVisible({ timeout: 30000 });
  await expect(page.locator("#eyebrow")).toHaveText("WRECKED!");
  await expect(page.locator("#result-destroyed li")).toHaveText(["없음"]);
  await page.locator("#restart").click();
  await expect(page.locator("#overlay")).toBeHidden();
  const after = await page.evaluate(() => ({
    m: window.__CHASE__.sim.missionId,
    t: window.__CHASE__.sim.tally.total,
    police: window.__CHASE__.sim.police.length,
  }));
  expect(after).toEqual({ m: "survival60", t: 0, police: policeAtStart });
  expect(after.police).toBeGreaterThan(0);
});

test("ads without an ad system: shown only as disabled 'not connected' in development, never reward, retry still works", async ({
  page,
}, info) => {
  await open(page);
  await start(page, 0.3);
  await page.evaluate(() => {
    window.__CHASE__.sim.health = 0;
  });
  await expect(page.locator("#overlay")).toBeVisible({ timeout: 30000 });
  await expect(page.locator("#eyebrow")).toHaveText("WRECKED!");
  const cont = page.locator("#ad-continue");
  await expect(cont).toBeVisible();
  await expect(cont).toBeDisabled();
  await expect(cont).toContainText("광고 미연동");
  await expect(page.locator("#ad-note")).toContainText("개발용");
  await expect(page.locator("#ad-double")).toBeHidden();
  await cont.click({ force: true });
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => window.__CHASE__.sim.result)).toBe(
    "destroyed",
  );
  await page.locator("#restart").click();
  await expect(page.locator("#overlay")).toBeHidden();
  expect(await page.evaluate(() => window.__CHASE__.state)).toBe("running");
});

test("ads with a host ad system: continue once after failure, double reward after success (test double for the host SDK)", async ({
  page,
}) => {
  test.setTimeout(240000);
  await open(page);
  // Stand-in for the company ad module, registered through the public hook.
  await page.evaluate(() => {
    window.__adCalls = [];
    window.ChaseCityAds.register({
      isReady: () => true,
      showRewarded: async (placement) => {
        window.__adCalls.push(placement);
        return { rewarded: true };
      },
    });
  });
  await start(page, 0.3);
  await page.evaluate(() => {
    window.__CHASE__.sim.health = 0;
  });
  await expect(page.locator("#overlay")).toBeVisible({ timeout: 30000 });
  await expect(page.locator("#eyebrow")).toHaveText("WRECKED!");
  const cont = page.locator("#ad-continue");
  // (Observe the durability the continue gives at that moment: frames run
  // before the test looks, and a repair toolbox on the road may add to it.)
  await page.evaluate(() => {
    const sim = window.__CHASE__.sim, revive = sim.revive;
    sim.revive = function (...a) {
      const ok = revive.apply(this, a);
      window.__revivedHealth = this.health;
      return ok;
    };
  });
  await expect(cont).toBeEnabled();
  await expect(cont).toContainText("광고 보고 이어하기");
  await cont.click();
  await expect(page.locator("#overlay")).toBeHidden();
  let s = await page.evaluate(() => ({
    state: window.__CHASE__.state,
    health: window.__revivedHealth,
    result: window.__CHASE__.sim.result,
    calls: window.__adCalls,
  }));
  expect(s).toEqual({
    state: "running",
    health: 60,
    result: null,
    calls: ["mission_fail_continue"],
  });
  // Second failure in the same run: continue is used up.
  await page.evaluate(() => {
    const sim = window.__CHASE__.sim;
    sim.hitCooldown = 0;
    sim.health = 0;
  });
  await expect(page.locator("#overlay")).toBeVisible({ timeout: 30000 });
  await expect(page.locator("#eyebrow")).toHaveText("WRECKED!");
  await expect(cont).toBeDisabled();
  await expect(cont).toContainText("사용함");
  // Success with the double reward.
  await page.evaluate(() => window.__CHASE__.chooseMission("parcels"));
  await start(page, 0.3);
  await collectAll(page);
  await expect(page.locator("#result-earned")).toHaveText(/^\+3\d\d 코인/);
  const dbl = page.locator("#ad-double");
  await expect(dbl).toBeEnabled();
  await dbl.click();
  await expect(page.locator("#result-earned")).toHaveText(/^\+6\d\d 코인/);
  await expect(page.locator("#wallet-credits")).toHaveText(/^6\d\d$/);
  await expect(dbl).toBeDisabled();
  await dbl.click({ force: true });
  await expect(page.locator("#wallet-credits")).toHaveText(/^6\d\d$/);
  // A provider that closes without reward pays nothing.
  await page.evaluate(() =>
    window.ChaseCityAds.register({
      isReady: () => true,
      showRewarded: async () => ({ rewarded: false }),
    }),
  );
  // (RETRY on the result screen: the same mission again.)
  await page.locator("#restart").click();
  await running(page, 0.3);
  expect(await page.evaluate(() => window.__CHASE__.sim.missionId)).toBe("parcels");
  await collectAll(page);
  await expect(page.locator("#wallet-credits")).toHaveText(/^9\d\d$/);
  await page.locator("#ad-double").click();
  await page.waitForTimeout(300);
  await expect(page.locator("#wallet-credits")).toHaveText(/^9\d\d$/);
  await expect(page.locator("#result-earned")).toHaveText(/^\+3\d\d 코인/);
});

test("the host can reorder missions (setting, no code change)", async ({
  page,
}) => {
  test.setTimeout(240000);
  await page.addInitScript(() => {
    window.CHASE_CITY_CONFIG = { missionOrder: ["parcels", "survival60"] };
  });
  await open(page, "?debug");
  // (No mission list to reorder any more: the configured order decides the
  // mission the game opens on and the result screen's NEXT.)
  expect(await page.evaluate(() => [window.__CHASE__.sim.missionId, window.__CHASE__.state])).toEqual(["parcels", "ready"]);
  await start(page, 0.3);
  expect(await page.evaluate(() => [window.__CHASE__.sim.missionId, window.__CHASE__.sim.pickups.length, window.__CHASE__.sim.police.length])).toEqual(["parcels", 5, 0]);
  await page.evaluate(() => {
    window.__CHASE__.sim.health = 0;
  });
  await expect(page.locator("#overlay")).toBeVisible({ timeout: 30000 });
  await expect(page.locator("#eyebrow")).toHaveText("WRECKED!");
  await expect(page.locator("#next-mission")).toBeVisible();
  await page.locator("#next-mission").click();
  expect(await page.evaluate(() => [window.__CHASE__.sim.missionId, window.__CHASE__.state])).toEqual(["survival60", "ready"]);
});

// (Meant for the phone project, iphone-webkit; it reads the viewport, so it
// also runs on desktop.)
test("phone portrait: menus fit, tap targets are big enough, no sideways scroll", async ({
  page,
}, info) => {
  test.setTimeout(240000);
  await open(page);
  // The buttons of one screen (the one on top), and the ones that must be
  // reachable without scrolling.
  const check = async (label, root, reach) => {
    const r = await page.evaluate(([root, reach]) => {
      const box = document.querySelector(root);
      const visible = [...box.querySelectorAll("button")].filter(
        (b) => b.offsetParent && b.getBoundingClientRect().width > 0,
      );
      return {
        scrollX: document.documentElement.scrollWidth - innerWidth,
        count: visible.length,
        small: visible
          .map((b) => [b.id || b.className, b.getBoundingClientRect().height])
          .filter(([, h]) => h < 40),
        out: reach.filter((s) => {
          const b = document.querySelector(s).getBoundingClientRect();
          return !(b.width > 0 && b.left >= 0 && b.right <= innerWidth && b.top >= 0 && b.bottom <= innerHeight);
        }),
      };
    }, [root, reach]);
    expect(r.scrollX, label).toBeLessThanOrEqual(0);
    expect(r.count, label).toBeGreaterThan(0);
    expect(r.small, label).toEqual([]);
    expect(r.out, label).toEqual([]);
  };
  await check("main screen", "#home", ["#start", "#home-vehicle"]);
  await page.locator("#home-vehicle").click();
  await expect(page.locator("#garage")).toBeVisible();
  await check("vehicle page", "#garage", ["#garage-ok", "#garage-close"]);
  await page.locator("#garage-close").click();
  await expect(page.locator("#garage")).toBeHidden();
  await start(page, 0.3);
  await page.evaluate(() => {
    window.__CHASE__.sim.health = 0;
  });
  await expect(page.locator("#overlay")).toBeVisible({ timeout: 30000 });
  await expect(page.locator("#eyebrow")).toHaveText("WRECKED!");
  await expect(page.locator("#next-mission")).toBeVisible();
  // Primary and secondary result buttons are on screen without scrolling.
  await check("result", "#overlay", ["#restart", "#next-mission", "#open-select"]);
  await page.screenshot({ path: `${OUT}/${info.project.name}-result-fit.png` });
});
