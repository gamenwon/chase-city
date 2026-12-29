import { test, expect } from "@playwright/test";

// v74 police radio in the real browser: the ten calls fetched and decoded
// (MP3, Web Audio) after the START tap, the run opening with "All units,
// suspect located.", calls from what happens in the run (a police car
// blown up, the boss truck, the escape gate), never two at once and 8 s
// apart, the music lowered under a call and back after, the call cut by
// pause and restart, nothing with SFX off, nothing (not even the
// download) in training.
async function open(page, mission) {
  await page.goto("/?debug&seed=3");
  await page.waitForFunction(() => window.__CHASE__);
  await page.waitForSelector("#home:not([hidden])", { timeout: 120000 });
  await page.evaluate(() => localStorage.removeItem("chase-city-progress"));
  await page.evaluate((m) => window.__CHASE__.chooseMission(m), mission);
  // A real tap on START (the audio unlock needs a user gesture).
  await page.locator("#start").click();
  await page.waitForFunction(() => window.__CHASE__.state === "running" && window.__CHASE__.sim.started, null, { timeout: 120000 });
}
const radio = (page) =>
  page.evaluate(() => {
    const a = window.__CHASE__.audio, r = a.radio;
    return {
      ctx: a.context?.state,
      loaded: Object.fromEntries(Object.entries(r.buffers).map(([k, b]) => [k, Math.round(b.duration * 100) / 100])),
      log: r.director.log.map((x) => `${x.id}@${x.time}`),
      current: r.current?.id || null,
      duck: a.radioDuck,
      music: a.music.state,
      t: window.__CHASE__.sim.elapsed,
    };
  });

test("police radio: decoded, opens the run, calls from real events, one at a time, music ducked, pause / restart / SFX off", async ({ page }) => {
  test.setTimeout(600000);
  await open(page, "coinRush");
  // All ten decoded, each 1-3 s.
  await expect.poll(async () => Object.keys((await radio(page)).loaded).length, { timeout: 30000 }).toBe(10);
  const r0 = await radio(page);
  expect(r0.ctx).toBe("running");
  for (const [id, d] of Object.entries(r0.loaded)) expect(d, id).toBeGreaterThanOrEqual(1), expect(d, id).toBeLessThanOrEqual(3);
  // The opener, playing, with the music lowered under it.
  await expect.poll(async () => (await radio(page)).log[0] || "", { timeout: 20000 }).toMatch(/^start@/);
  const during = await radio(page);
  if (during.current) expect(during.duck).toBeLessThan(1);
  // After it: the music back.
  await expect.poll(async () => (await radio(page)).current, { timeout: 15000 }).toBeNull();
  expect((await radio(page)).duck).toBe(1);

  // Real events: a police car blown up, then the boss truck (four BIG
  // COINS in hand: COIN RUSH's boss level since the 9th round), then an
  // escape gate opening (COIN RUSH has none since the 9th round: opened
  // directly, as the escape modes do).
  await page.evaluate(() => {
    const s = window.__CHASE__.sim, c = s.police.find((c) => c.state === "active");
    // (No arrest or wreck ending the run while the test watches the radio.)
    window.__keep = setInterval(() => { s.arrest = 0; s.player.health = Math.max(s.player.health || 0, 80); }, 50);
    c.lastDamageCause = "rammed";
    c.health = 0;
  });
  await expect.poll(async () => (await radio(page)).log.join(" "), { timeout: 120000 }).toMatch(/unitDown@|explosions@/); // (a police car blowing up next to others can be a chain: "Multiple explosions")
  await page.evaluate(() => {
    const s = window.__CHASE__.sim;
    for (let i = 0; i < 4; i++) s.coins.push({ id: s.coins.length, x: 0, z: 0, y: 1.9, kind: "big", big: true, rush: true, value: 10, size: 3.2, taken: true });
  });
  await expect.poll(async () => (await radio(page)).log.join(" "), { timeout: 120000 }).toMatch(/heavy@/);
  await page.evaluate(() => {
    const s = window.__CHASE__.sim;
    s.openEscape();
  });
  await expect.poll(async () => (await radio(page)).log.join(" "), { timeout: 120000 }).toMatch(/exits@/);
  // Never two at once, 8 s apart unless urgent (boss, gate, opener).
  const log = (await page.evaluate(() => window.__CHASE__.audio.radio.director.log)).map((x) => ({ ...x }));
  const urgent = ["start", "heavy", "exits"];
  for (let i = 1; i < log.length; i++) {
    const gap = log[i].time - log[i - 1].time;
    expect(gap, `${log[i - 1].id} → ${log[i].id}`).toBeGreaterThanOrEqual(1);
    if (!urgent.includes(log[i].id)) expect(gap, `cooldown before ${log[i].id}`).toBeGreaterThanOrEqual(7.95);
  }
  // Pause cuts a call at once and nothing comes while paused.
  await page.evaluate(() => {
    const r = window.__CHASE__.audio.radio;
    r.play("backup");
  });
  expect((await radio(page)).current).toBe("backup");
  await page.locator("#pause").click();
  const paused = await radio(page);
  expect(paused.current).toBeNull();
  expect(paused.duck).toBe(1);
  // SFX off (options popup): no call plays.
  if ((await page.locator("#opt-sfx").getAttribute("aria-pressed")) === "true") await page.locator("#opt-sfx").click();
  expect(await page.evaluate(() => window.__CHASE__.audio.radio.play("roadblock"))).toBe(false);
  await page.locator("#opt-sfx").click(); // (back on)
  // Restart: the radio over again (opener again, from the new run).
  await page.evaluate(() => clearInterval(window.__keep));
  await page.locator("#opt-restart").click();
  await page.locator("#confirm-ok").click();
  await page.waitForFunction(() => window.__CHASE__.state === "running", null, { timeout: 120000 });
  await expect.poll(async () => (await radio(page)).log.slice(-1)[0] || "", { timeout: 120000 }).toMatch(/^start@1\./);
});

test("training without police: the radio stays silent", async ({ page }) => {
  test.setTimeout(180000);
  await open(page, "parcels");
  await page.waitForFunction(() => window.__CHASE__.sim.elapsed > 4, null, { timeout: 120000 });
  const r = await radio(page);
  // (Not even downloaded.)
  expect(r.loaded).toEqual({});
  expect(await page.evaluate(() => window.__CHASE__.audio.radio.loading)).toBe(false);
  expect(r.log).toEqual([]);
  expect(r.current).toBeNull();
});
