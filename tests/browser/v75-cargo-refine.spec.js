import { test, expect } from "@playwright/test";

// v75 CARGO RUN refinement, in the real game on 20 PORT seeds: each run
// plans its packages over the destinations (9th round: two packages, one
// for ship A and one for ship B; RC1 had six over the ships and the
// lighthouses), none waits in a zone, the mission card reads DELIVER TO
// <place> for the package on board, and a package is unloaded in its own
// zone up on its ship's deck - with no explosive in a way or zone it
// needs. The second delivery clears the run.
const OUT = "test-results/v75";
const SEEDS = Array.from({ length: 20 }, (_, i) => i + 1);

test("CARGO RUN destinations, HUD and unloading on 20 PORT seeds", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop-chromium", "one viewport is enough for the seed sweep");
  test.setTimeout(1800000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  const kinds = { ship: 0 };
  for (const seed of SEEDS) {
    await page.goto(`/?debug&seed=${seed}&map=port`);
    await page.waitForFunction(() => window.__CHASE__);
    await page.waitForSelector("#home:not([hidden])", { timeout: 120000 });
    await page.evaluate(() => window.__CHASE__.chooseMission("cargoRun"));
    await page.evaluate(() => document.querySelector("#start").click());
    await page.waitForFunction(() => window.__CHASE__.state === "running" && window.__CHASE__.sim.started, null, { timeout: 120000 });

    const plan = await page.evaluate(async () => {
      const s = window.__CHASE__.sim, L = s.layout, c = s.cargo;
      const A = await import("/src/world/port-access.js");
      const piers = [L.pier, ...(L.piers || [])];
      const areas = A.accessAreas(L.ships, piers);
      const bad = L.features.flatMap((f) => f.hazards || []).filter((h) => A.EXPLOSIVE.has(h.type) && A.inAccess(areas, h, [0.9, 0.9], 0));
      const items = s.pickups.filter((q) => q.cargo);
      return {
        keys: Object.keys(c.dests),
        counts: Object.fromEntries(Object.keys(c.dests).map((k) => [k, items.filter((q) => q.ship === k).length])),
        lights: piers.length,
        home: items.map((q) => ({ ship: q.ship, onDest: Object.values(c.dests).some((d) => d.key === q.ship && Math.hypot(d.zone.x - q.x, d.zone.z - q.z) < 10) })),
        bad: bad.map((h) => h.type),
      };
    });
    expect(plan.keys.length, `seed ${seed}`).toBe(2);
    expect(Object.values(plan.counts).reduce((a, b) => a + b, 0), `seed ${seed}`).toBe(2);
    for (const [k, n] of Object.entries(plan.counts)) expect(n, `seed ${seed} ${k}`).toBe(1);
    expect(plan.home.filter((h) => h.onDest), `seed ${seed}`).toEqual([]);
    expect(plan.bad, `seed ${seed}: explosives on an access way`).toEqual([]);

    // Each package in turn: on board, the card names its ship; driven into
    // the zone, unloaded (the second one is the clear).
    for (const kind of ["ship", "ship"]) {
      const label = await page.evaluate((kind) => {
        const s = window.__CHASE__.sim, c = s.cargo;
        s.police.forEach((q) => Object.assign(q, { x: 3000 + q.id * 9, z: 3000, vx: 0, vz: 0 }));
        const item = s.pickups.find((q) => q.cargo && !q.taken && c.dests[q.ship]?.kind === kind);
        if (!item) return null;
        Object.assign(item, { taken: true, state: "carried", takenAt: s.elapsed });
        c.carried = [item];
        // (Parked well away from the zone, so the card is read first.)
        Object.assign(s.player, { x: s.player.x, z: s.player.z, vx: 0, vz: 0, speed: 0 });
        window.__want = item.ship;
        return c.dests[item.ship].label;
      }, kind);
      if (!label) continue;
      await expect(page.locator("#obj-note")).toHaveText(`📦 DELIVER TO ${label}`, { timeout: 20000 });
      const before = await page.evaluate(() => window.__CHASE__.sim.cargo.delivered);
      await page.evaluate(() => {
        const s = window.__CHASE__.sim, z = s.cargo.zones[window.__want], p = s.player;
        Object.assign(p, { x: z.x, z: z.z, y: z.y || 0, vx: 0, vz: 0, speed: 0, onMound: !!z.y });
        s.previousPlayer = { x: z.x, z: z.z };
      });
      await expect.poll(() => page.evaluate(() => window.__CHASE__.sim.cargo.delivered), { timeout: 20000 }).toBe(before + 1);
      const log = await page.evaluate(() => window.__CHASE__.sim.cargo.log.filter((e) => e.type === "deliver").at(-1));
      expect(log.ship).toBe(await page.evaluate(() => window.__want));
      expect(log.dest).toBe(kind);
      kinds[kind]++;
      if (seed <= 2) await page.screenshot({ path: `${OUT}/seed${seed}-${kind}${kinds.ship}.png`, timeout: 120000 });
    }
    await expect.poll(() => page.evaluate(() => window.__CHASE__.sim.result), { timeout: 20000 }).toBe("success");
  }
  expect(kinds.ship).toBe(2 * SEEDS.length);
  expect(errors).toEqual([]);
});
