import { test, expect } from "@playwright/test";

// 14th round: graphics quality LOW / STANDARD / HIGH in the game.
//  - each option sets what it says (pixels, shadow map, finishing pass),
//    STANDARD by default, the choice remembered apart from the save;
//  - the same run, driven the same way with the same dice, comes out the
//    same in every option and without it (?quality=off): player, police,
//    WANTED heat, destruction, dust clouds and score - the option changes
//    the picture only, never the rules, collisions, police AI or what the
//    police can see.
// (Phone portrait first; a smaller picture also keeps the software-drawn
// runs of the second test within its time.)
test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const open = async (page, query) => {
  await page.goto(`/?debug&limited&seed=3${query}`);
  await page.waitForSelector("#home:not([hidden])", { timeout: 120000 });
  await page.evaluate(() => window.__CHASE__.chooseMapMission("downtown", "chaosMode"));
  await page.evaluate(() => document.querySelector("#start").click());
  await page.waitForFunction(() => window.__CHASE__.state === "running" && window.__CHASE__.sim.chaosRun && window.__CHASE__.sim.elapsed > 0.3, null, { timeout: 120000 });
};
// Two lots of dice from the first moment (as in C's test district): the
// rules throw one, the picture the other, so what is drawn can never move
// what happens.
const DICE = () => {
  const s = [12345, 54321];
  let who = 1;
  Math.random = () => ((s[who] = (Math.imul(s[who] ^ (s[who] >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0) / 4294967296);
  window.__dice = (k, again) => (again && ((s[0] = 12345), (s[1] = 54321)), (who = k));
};
// 25 s of the same CHAOS run, stepped and drawn here (the page's own loop
// is held by the pause), with buildings counted as brought down on the way so the
// dust clouds and the police's sight of the car are part of it.
const drive = (page) =>
  page.evaluate(async () => {
    const { chaosDestroyed } = await import("/src/game/chaos.js");
    const C = window.__CHASE__, sim = C.sim, R = C.renderer, STEP = 1 / 60;
    window.__dice(0, true);
    sim.reset(sim.missionId, sim.vehicleId);
    R.locations?.buildingCollapse?.reset();
    R.reset(), sim.start();
    R.locations && ((R.locations.layout = null), R.attachLocations(sim));
    R.cameraRig.reset(), R.cameraRig.update(sim.player, 5);
    const seen = [];
    let sight = 0;
    for (let i = 0; i < 1500; i++) {
      const t = i * STEP, input = { left: Math.sin(t * 0.7) > 0.55, right: Math.sin(t * 0.7) < -0.55 };
      window.__dice(0);
      sim.update(STEP, input);
      R.locations?.step(sim, STEP);
      // (Every 8 s a building near the car comes down: dust for the rules.)
      // (Counted as the player's, as when the car brings it down: the
      // rule's own path, chaos.js -> chaos-open.js DUST.)
      if (i % 480 === 120) {
        const b = sim.layout.buildings.filter((q) => !q.level).sort((a, c) => Math.hypot(a.x - sim.player.x, a.z - sim.player.z) - Math.hypot(c.x - sim.player.x, c.z - sim.player.z))[0];
        chaosDestroyed(sim, "building", `building:v140-${i}`, b.x, b.z, 0, true);
      }
      window.__dice(1);
      R.locations?.render(STEP, sim);
      R.render(sim, STEP, true);
      if (sim.chaosRun?.dust?.some((d) => d.until > sim.elapsed)) seen.push(i);
      if (sim.chaosRun?.wanted) sight += sim.chaosRun.wanted.heat || 0;
      if (sim.result) break;
    }
    const r = (v) => Math.round(v * 1000) / 1000, run = sim.chaosRun || {};
    return {
      elapsed: r(sim.elapsed),
      result: sim.result || null,
      player: [r(sim.player.x), r(sim.player.z), r(sim.player.angle), r(sim.player.health)],
      police: sim.police.map((q) => [q.state, r(q.x), r(q.z)]),
      score: sim.score ?? null,
      run: JSON.stringify({ w: run.wanted, d: run.dust, c: run.credit, s: run.score, k: run.kills }),
      clouds: (sim.chaosRun?.dust || []).length,
      dustFrames: seen.length,
      sight: r(sight),
      camera: [r(sim.cameraRig.camera.position.x), r(sim.cameraRig.camera.position.z)],
    };
  });

test("quality: each option sets its picture; STANDARD by default; remembered outside the save", async ({ page }) => {
  test.setTimeout(600000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await open(page, "");
  const read = () =>
    page.evaluate(() => {
      const V = window.__CHASE__.renderer, q = V.quality;
      return { id: q.id, cap: q.pixelRatio, map: V.sun.shadow.mapSize.x, half: V.sun.shadow.camera.right, post: !!q.post?.on };
    });
  expect((await read()).id).toBe("standard");
  expect(await page.evaluate(() => localStorage.getItem("chase-city-quality"))).toBeNull();
  const phone = (await page.evaluate(() => Math.min(innerWidth, innerHeight))) < 600;
  const want = {
    low: { cap: phone ? 1.5 : 1.7, map: 1024, post: false },
    standard: { cap: phone ? 1.6 : 1.7, map: phone ? 1536 : 2048, post: true },
    high: { cap: 2, map: phone ? 2048 : 4096, post: true },
  };
  await page.locator("#pause").click();
  await page.waitForSelector("#options:not([hidden])");
  for (const id of ["low", "high", "standard"]) {
    await page.locator(`[data-quality="${id}"]`).click();
    const got = await read();
    expect(got).toMatchObject({ id, ...want[id] });
    expect(await page.locator(`[data-quality="${id}"]`).getAttribute("aria-pressed")).toBe("true");
    expect(await page.evaluate(() => localStorage.getItem("chase-city-quality"))).toBe(id);
  }
  // (Not part of the game's save: coins, cars and licences untouched.)
  const save = await page.evaluate(() => localStorage.getItem("chase-city-progress") || "");
  expect(save).not.toContain("quality");
  await page.locator(`[data-quality="low"]`).click();
  await page.reload();
  await page.waitForSelector("#home:not([hidden])", { timeout: 120000 });
  expect((await read()).id).toBe("low");
  expect(errors).toEqual([]);
});

test("quality: the same run comes out the same in LOW, STANDARD, HIGH and without the option (rules, police, sight, dust)", async ({ page }) => {
  test.setTimeout(2400000);
  await page.addInitScript(DICE);
  const runs = {};
  for (const q of ["off", "off", "low", "standard", "high"]) {
    await open(page, `&quality=${q}`);
    await page.locator("#pause").click();
    await page.waitForSelector("#options:not([hidden])");
    expect(await page.evaluate(() => window.__CHASE__.renderer.quality.id)).toBe(q);
    const out = await drive(page);
    if (runs[q]) expect(out, "the same option twice: the check itself repeats").toEqual(runs[q]);
    runs[q] = out;
  }
  // (Something happened worth comparing.)
  expect(runs.off.elapsed).toBeGreaterThan(15);
  expect(runs.off.dustFrames).toBeGreaterThan(0);
  expect(runs.off.police.length).toBeGreaterThan(0);
  for (const q of ["low", "standard", "high"]) expect(runs[q], q).toEqual(runs.off);
});
