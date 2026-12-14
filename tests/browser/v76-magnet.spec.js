import { test, expect } from "@playwright/test";

// v76 magnetic pickups in the real game (render + sim at the browser's own
// frame rate, keyboard throttle held, no steering): for each of the five
// classes, a toolbox set beside the lane just inside the class's reach is
// pulled in at top speed and heals the class's share of max HP (capped), one
// just outside it is left; at full HP nothing is used. On PORT CARGO RUN a
// waiting package beside the lane is pulled onto the car the same way, and a
// carried package is unloaded by running along the side of its zone frame,
// beyond the old 6 m centre radius. Frames of each pull are saved.
const OUT = "test-results/v76";
const CLASSES = ["starter", "super", "mini", "monster", "armored"];

async function start(page, map, seed, veh, mission) {
  await page.goto(`/?debug&maxdt=0.1&seed=${seed}&map=${map}`);
  await page.waitForFunction(() => window.__CHASE__);
  await page.waitForSelector("#home:not([hidden])", { timeout: 120000 });
  await page.evaluate(([v, m]) => { window.__CHASE__.progress.selectVehicle(v); window.__CHASE__.chooseMission(m); }, [veh, mission]);
  await page.evaluate(() => document.querySelector("#start").click());
  await page.waitForFunction(() => window.__CHASE__.state === "running" && window.__CHASE__.sim.started, null, { timeout: 120000 });
  // Police and moving civilian traffic out of the run (only the pickup is
  // under test); a clear straight lane found for the runs.
  // (The police cars are removed, not parked off the map: a car that sits
  // still off screen for 6 s is recalled to a fresh spawn near the player
  // (simulation.js), and one came back and rammed the car just past the
  // toolbox - the full-HP pass then ended below max. A civilian car
  // bumping the car before the toolbox would let a full car take it.)
  return page.evaluate(() => {
    const s = window.__CHASE__.sim, L = s.layout, city = s.city;
    s.policeEnabled = false;
    s.police = [];
    if (city) {
      city.life = { ...(city.life || {}), traffic: 0 };
      city.traffic = city.traffic.filter((t) => t.parked);
    }
    const blocked = (x, z, r) => s.nearSolids(x, z, r + 4).some((b) => b.solid !== false && Math.abs(b.x - x) < b.w / 2 + r && Math.abs(b.z - z) < b.d / 2 + r);
    const hilly = (x, z) => (L.mounds || []).some((m) => Math.hypot(m.x - x, m.z - z) < (m.len || 20) + 8);
    // A straight run (across junctions) on drivable street level, from each
    // road node along each of its roads, with a clear 7 m strip on one side
    // for the item; the run's own corridor clear of anything solid.
    const lanes = [];
    const free = (x, z) => s.navigation.allowed({ x, z, level: 0 }) && !blocked(x, z, 1.8) && !hilly(x, z) && !(s.overpasses || []).some((op) => op.pillars.some((q) => Math.hypot(q.x - x, q.z - z) < 5));
    for (const e of L.graph?.edges || []) {
      for (const [a, b] of [[e.pts[0], e.pts[1]], [e.pts[e.pts.length - 1], e.pts[e.pts.length - 2]]]) {
        const l0 = Math.hypot(b.x - a.x, b.z - a.z);
        if (l0 < 1) continue;
        const ux = (b.x - a.x) / l0, uz = (b.z - a.z) / l0;
        let len = 0;
        while (len < 90 && free(a.x + ux * len, a.z + uz * len)) len += 2;
        if (len < 64) continue;
        for (const sg of [1, -1]) {
          let ok = true;
          for (let k = 20; k <= 44 && ok; k += 2) for (let o = 1; o <= 7 && ok; o += 1.5) {
            const x = a.x + ux * k - uz * o * sg, z = a.z + uz * k + ux * o * sg;
            if (blocked(x, z, 0.4) || !s.navigation.allowed({ x, z, level: 0 })) ok = false;
          }
          if (ok) { lanes.push({ a: { x: a.x, z: a.z }, ux, uz, len, sg }); break; }
        }
      }
    }
    lanes.sort((A, B) => B.len - A.len);
    window.__mg = { lane: lanes[0] };
    return { lanes: lanes.length, vehicle: s.vehicleId, maxHp: s.maxHp };
  });
}

// Put an item `side` m off the lane, ahead of the car, and run past it at top
// speed with the throttle held; resolve once the car is 12 m beyond it.
async function pass(page, { kind, side, hp, shot }) {
  const set = await page.evaluate(async ({ kind, side, hp }) => {
    const s = window.__CHASE__.sim, p = s.player, { a, ux, uz } = window.__mg.lane;
    const mg = await import("/src/game/magnet.js");
    const R = mg.reachOf(s, kind === "toolbox" ? "repair" : "cargo"), v = s.vehicle.stats.topSpeed;
    const off = side * R * window.__mg.lane.sg, D = 26, sx = a.x + ux * 3, sz = a.z + uz * 3;
    const ix = sx + ux * D - uz * off, iz = sz + uz * D + ux * off;
    let item;
    if (kind === "toolbox") {
      s.hp = hp * s.maxHp;
      item = s.repairs.find((r) => !r.taken) || s.repairs[0];
      Object.assign(item, { x: ix, z: iz, taken: false, pull: undefined });
      item.surf = null;
      s.repairGrid?.touch();
      // (Other toolboxes far off the lane, so only this one can be met.)
      s.repairs.forEach((r) => { if (r !== item && !r.taken) Object.assign(r, { x: r.x + 5000, surf: null }); });
    } else {
      item = s.pickups.find((q) => q.cargo && q.state === "waiting" && !q.locked && !q.taken);
      Object.assign(item, { x: ix, z: iz, y: 0 });
      item.surf = null;
      s.cargo.grid?.touch();
    }
    window.__mg.item = item;
    window.__mg.pulls0 = s.magnetStats?.pulls || 0;
    const ang = Math.atan2(-ux, -uz);
    Object.assign(p, { x: sx, z: sz, y: 0, level: 0, angle: ang, vx: ux * v, vz: uz * v, speed: v, steering: 0, climbY: 0 });
    s.previousPlayer = { x: sx, z: sz };
    return { R, v, off, hp0: s.hp, x: ix, z: iz, kind };
  }, { kind, side, hp });
  await page.keyboard.down("ArrowUp");
  // (HP read on the frame the item is taken: traffic may bump the car later in the run.)
  let shotSaved = false, speedAt = null, mid = null, hpAt = null;
  // (One rendered frame per look: the software renderer runs a few frames a
  // second, and each frame's step is up to 0.1 s - 3 m or more at top speed.)
  for (let i = 0; i < 600; i++) {
    const st = await page.evaluate(() => new Promise((res) => requestAnimationFrame(() => {
      const s = window.__CHASE__.sim, p = s.player, it = window.__mg.item, { ux, uz } = window.__mg.lane;
      res({ along: (p.x - it.x) * ux + (p.z - it.z) * uz, taken: !!it.taken, pullAge: it.pull ? s.elapsed - it.pull.at : null, v: Math.hypot(p.vx, p.vz), hp: s.hp });
    })));
    if (shot && !shotSaved && st.pullAge != null && st.pullAge > 0.03 && st.pullAge < 0.26) {
      await page.screenshot({ path: `${OUT}/${shot}.png` });
      shotSaved = true; mid = st.pullAge;
    }
    if (st.taken && speedAt == null) { speedAt = st.v; hpAt = st.hp; }
    if (st.along > 12) break;
  }
  await page.keyboard.up("ArrowUp");
  const res = await page.evaluate(() => {
    const s = window.__CHASE__.sim, it = window.__mg.item;
    return { taken: !!it.taken, hp: s.hp, maxHp: s.maxHp, pulls: (s.magnetStats?.pulls || 0) - window.__mg.pulls0, carried: s.cargo?.carried?.length || 0, state: it.state };
  });
  return { ...set, ...res, speedAt, hpAt, shotSaved, mid };
}

for (const veh of CLASSES) {
  test(`magnetic toolbox pickup at top speed - ${veh} (DOWNTOWN + PORT)`, async ({ page }, info) => {
    test.skip(info.project.name !== "desktop-chromium", "one viewport is enough");
    test.setTimeout(600000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    const { PICKUP_TUNING } = await import("../../src/game/vehicles.js");
    const share = PICKUP_TUNING[veh].repair;
    for (const map of ["downtown", "port"]) {
      const info0 = await start(page, map, 3, veh, "cityChaos");
      expect(info0.vehicle).toBe(veh);
      expect(info0.lanes, `${map}: a straight lane`).toBeGreaterThan(0);
      // Inside the reach, half HP: pulled in once, heals the class share.
      const a = await pass(page, { kind: "toolbox", side: 0.85, hp: 0.5, shot: `toolbox-${map}-${veh}` });
      expect(a.taken, `${map} ${veh} inside`).toBe(true);
      expect(a.pulls).toBe(1);
      expect(a.hpAt - a.hp0).toBeCloseTo(Math.min(share * a.maxHp, a.maxHp - a.hp0), 1);
      expect(a.speedAt, "no stopping for it").toBeGreaterThan(0.6 * a.v);
      expect(a.shotSaved, "a frame of the pull").toBe(true);
      // Just outside the reach: left where it is.
      const b = await pass(page, { kind: "toolbox", side: 1.25, hp: 0.5 });
      expect(b.taken, `${map} ${veh} outside`).toBe(false);
      expect(b.pulls).toBe(0);
      // Near the cap: topped up to max, never above it.
      const c = await pass(page, { kind: "toolbox", side: 0.5, hp: 0.95 });
      expect(c.taken).toBe(true);
      expect(c.hpAt).toBeCloseTo(c.maxHp, 5);
      expect(c.hp).toBeLessThanOrEqual(c.maxHp);
      // Full HP: not used.
      const d = await pass(page, { kind: "toolbox", side: 0.5, hp: 1 });
      expect(d.taken, `${map} ${veh} full HP`).toBe(false);
      expect(d.hp).toBe(d.maxHp);
    }
    expect(errors).toEqual([]);
  });
}

for (const veh of CLASSES) {
  test(`magnetic cargo pickup and frame-side delivery - ${veh} (PORT CARGO RUN)`, async ({ page }, info) => {
    test.skip(info.project.name !== "desktop-chromium", "one viewport is enough");
    test.setTimeout(600000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    const info0 = await start(page, "port", 3, veh, "cargoRun");
    expect(info0.vehicle).toBe(veh);
    expect(info0.lanes).toBeGreaterThan(0);
    // Just outside the reach: not picked up.
    const out = await pass(page, { kind: "crate", side: 1.25 });
    expect(out.taken, "outside the reach").toBe(false);
    expect(out.carried).toBe(0);
    // Inside: pulled onto the car at top speed, once.
    const a = await pass(page, { kind: "crate", side: 0.85, shot: `crate-${veh}` });
    expect(a.taken).toBe(true);
    expect(a.state).toBe("carried");
    expect(a.carried).toBe(1);
    expect(a.pulls).toBe(1);
    expect(a.speedAt).toBeGreaterThan(0.6 * a.v);
    expect(a.shotSaved).toBe(true);
    // Carrying: another package beside the lane is left alone.
    const b = await pass(page, { kind: "crate", side: 0.3 });
    expect(b.taken).toBe(false);
    expect(b.carried).toBe(1);
    // Delivery: the carried package's zone, the car run along the frame's side.
    const del = await page.evaluate(() => {
      const s = window.__CHASE__.sim, c = s.cargo, it = c.carried[0];
      // (A lighthouse package is used where there is one: its zone is at ground level.)
      const light = s.pickups.find((q) => q.cargo && q.state === "waiting" && q.ship.startsWith("L"));
      const item = light && !it.ship.startsWith("L") ? light : it;
      if (item !== it) { Object.assign(it, { taken: false, state: "waiting" }); Object.assign(item, { taken: true, state: "carried", takenAt: s.elapsed }); c.carried = [item]; }
      const zn = c.zones[item.ship];
      return { ship: item.ship, zone: { x: zn.x, z: zn.z, y: zn.y || 0 }, delivered0: c.delivered, log0: c.log.length };
    });
    await page.evaluate(({ zone }) => {
      const s = window.__CHASE__.sim, p = s.player;
      Object.assign(p, { x: zone.x - 18, z: zone.z + 4.6, y: zone.y, level: 0, angle: Math.atan2(-1, 0), vx: 8, vz: 0, speed: 8, steering: 0, climbY: 0 });
      s.previousPlayer = { x: p.x, z: p.z };
    }, del);
    let hit = null;
    await page.keyboard.down("ArrowUp");
    for (let i = 0; i < 600 && !hit; i++) {
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(r)));
      hit = await page.evaluate((d) => {
        const s = window.__CHASE__.sim, p = s.player;
        return s.cargo.delivered > d.delivered0 ? { r: Math.hypot(p.x - d.zone.x, p.z - d.zone.z), dz: p.z - d.zone.z } : null;
      }, del);
    }
    await page.keyboard.up("ArrowUp");
    expect(hit, `delivered to ${del.ship}`).not.toBeNull();
    expect(hit.r, "beyond the old 6 m centre radius").toBeGreaterThan(6);
    await page.screenshot({ path: `${OUT}/deliver-${veh}.png` });
    const after = await page.evaluate((d) => ({ delivered: window.__CHASE__.sim.cargo.delivered - d.delivered0, log: window.__CHASE__.sim.cargo.log.length - d.log0, carried: window.__CHASE__.sim.cargo.carried.length }), del);
    expect(after.delivered, "once").toBe(1);
    expect(after.carried).toBe(0);
    expect(errors).toEqual([]);
  });
}
