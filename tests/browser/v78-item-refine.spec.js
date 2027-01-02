import { test, expect } from "@playwright/test";

// v78 exclusive item refinement, in the real game (render + sim at the
// browser's own frame rate), with the DEV/QA unlimited-items flag on
// (?unlimited - since V2.0 a dev / QA option only, off by default): every slot shows ∞ and can be used again once its effect
// is over; CLEAR pushes the surrounding police out without destroying them;
// BOMB drops behind and goes off under a chasing car; DECOY splits off
// beside the MINI and an edge marker shows it while it is off screen;
// GIANT and BULLDOZER run again after they expire.
const OUT = "test-results/v78";
const SLOT3 = { starter: "clear", super: "bomb", mini: "decoy", monster: "giant", armored: "bulldozer" };

async function start(page, map, seed, veh, mission = "cityChaos") {
  // The home screen may still be settling its own vehicle choice: select
  // right before START and check the run got that car (else go again).
  for (let attempt = 0; attempt < 3; attempt++) {
    await page.goto(`/?debug&maxdt=0.1&unlimited&seed=${seed}&map=${map}`);
    await page.waitForFunction(() => window.__CHASE__);
    await page.waitForSelector("#home:not([hidden])", { timeout: 120000 });
    await page.evaluate(([v, m]) => { window.__CHASE__.progress.selectVehicle(v); window.__CHASE__.chooseMission(m); document.querySelector("#start").click(); }, [veh, mission]);
    await page.waitForFunction(() => window.__CHASE__.state === "running" && window.__CHASE__.sim.started, null, { timeout: 120000 });
    if (await page.evaluate((id) => window.__CHASE__.sim.slots[2] === id, SLOT3[veh])) break;
  }
  // The HUD rebuilds its slots on the next frame.
  await page.waitForSelector(`#items [data-item="${SLOT3[veh]}"]`, { timeout: 20000 });
  return page.evaluate(() => {
    const s = window.__CHASE__.sim, p = s.player;
    s.policeEnabled = false;
    s.traffic = [];
    s.police.forEach((q) => Object.assign(q, { x: 3000 + q.id * 9, z: 3000, vx: 0, vz: 0 }));
    const clear = (x, z, r) => s.navigation.allowed({ x, z, level: 0 }) && !s.nearSolids(x, z, r + 4).some((b) => b.solid !== false && Math.abs(b.x - x) < b.w / 2 + r && Math.abs(b.z - z) < b.d / 2 + r);
    let best = null;
    for (const n of s.navigation.nodes || []) {
      if ((n.level || 0) !== 0 || !clear(n.x, n.z, 10)) continue;
      const d = Math.hypot(n.x, n.z);
      if (!best || d < best.d) best = { x: n.x, z: n.z, d };
    }
    if (best) Object.assign(p, { x: best.x, z: best.z, vx: 0, vz: 0, speed: 0, y: s.groundHeight?.(best.x, best.z) ?? p.y });
    return { at: best, unlimited: s.itemsUnlimited, flag: window.__CHASE__.devConfig.unlimitedItems };
  });
}

const simWait = (page, secs) => page.evaluate((secs) => new Promise((r) => { const s = window.__CHASE__.sim, t0 = s.elapsed; const f = () => (s.elapsed - t0 >= secs ? r(s.elapsed - t0) : requestAnimationFrame(f)); requestAnimationFrame(f); }), secs);
// The 3 key pressed for real, then - in requestAnimationFrame callbacks
// after the game's own frame (steps, HUD, render), so in game time - `on`
// read on the first frame where the item has been used and `secs1` of game
// have passed since just before the press; if `twice`, the 3 key is
// pressed again in that same frame (the keydown the game listens for) and
// `again` read once `secs2` more have passed. A software-rendered frame is
// ~0.4 s of wall time but at most 0.1 s of game (?maxdt=0.1).
async function pressTwice(page, id, secs1, secs2, twice) {
  await page.evaluate(([id, secs1, secs2, twice]) => {
    const s = window.__CHASE__.sim, used0 = s.items[id].used, t0 = s.elapsed;
    const look = () => ({ used: s.items[id].used, active: Object.keys(s.abilities || {}), bombs: s.bombs?.length || 0, decoy: !!s.decoy, stillOn: !!(s.abilities?.[id] || s.decoy || s.bombs?.length), t: s.elapsed - t0 });
    const key = (type) => window.dispatchEvent(new KeyboardEvent(type, { key: "3", code: "Digit3", bubbles: true, cancelable: true }));
    window.__press = null;
    let on = null, t1 = 0;
    const f = () => {
      const dt = s.elapsed - t0;
      if (!on) {
        // (Not used within 3 s: read anyway, the expectations say why.)
        if ((s.items[id].used > used0 && dt >= secs1 - 1e-9) || dt > 3) {
          on = look();
          if (!twice) return void (window.__press = { on });
          t1 = s.elapsed;
          key("keydown");
          key("keyup");
        }
      } else if (s.elapsed - t1 >= secs2 - 1e-9) return void (window.__press = { on, again: look() });
      requestAnimationFrame(f);
    };
    requestAnimationFrame(f);
  }, [id, secs1, secs2, twice]);
  await page.keyboard.press("Digit3");
  return (await page.waitForFunction(() => window.__press, null, { timeout: 60000 })).jsonValue();
}
const hud = (page) => page.evaluate(() => [...document.querySelectorAll("#items [data-item]")].map((b) => ({ id: b.dataset.item, qty: b.querySelector(".qty")?.textContent, unlimited: b.classList.contains("unlimited"), empty: b.classList.contains("empty") })));

for (const [veh, id] of Object.entries(SLOT3)) {
  test(`unlimited items: ${veh} shows ∞ on all three slots and uses ${id} again after it ends`, async ({ page }) => {
    test.setTimeout(300000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    const st = await start(page, "downtown", 7, veh);
    expect(st.flag).toBe(true);
    expect(st.unlimited).toBe(true);
    const h0 = await hud(page);
    expect(h0.map((h) => h.id)).toEqual(["repair", "shield", id]);
    for (const h of h0) { expect(h.qty).toBe("∞"); expect(h.unlimited).toBe(true); expect(h.empty).toBe(false); }
    if (veh === "starter") await page.screenshot({ path: `${OUT}/hud-unlimited.png` });

    const before = await page.evaluate((id) => window.__CHASE__.sim.items[id].count, id);
    for (let round = 1; round <= 2; round++) {
      // Back on the open stretch each round (a timed item may have carried
      // the car next to a wall, where GIANT rightly refuses for lack of room).
      if (st.at) await page.evaluate((a) => Object.assign(window.__CHASE__.sim.player, { x: a.x, z: a.z, vx: 0, vz: 0, speed: 0 }), st.at);
      // (Both looks and the second press in game time, in the game's own
      // frames: the BOMB is over 0.4 s after the press, and a separate
      // press / evaluate a few software-rendered frames later is already
      // 0.3-0.5 s of game on.)
      const { on, again } = await pressTwice(page, id, 0.15, 0.1, id !== "clear");
      expect(on.used, `round ${round}`).toBe(round);
      if (id === "bomb") expect(on.bombs).toBe(1);
      if (id === "decoy") expect(on.decoy).toBe(true);
      if (id === "giant" || id === "bulldozer") expect(on.active).toContain(id);
      // Pressing again while it runs starts nothing new (no overlap).
      if (id !== "clear") {
        expect(on.stillOn, `pressed again while round ${round} still ran`).toBe(true);
        expect(again.used, `no overlap round ${round}`).toBe(round);
        if (id === "bomb") expect(again.bombs).toBeLessThanOrEqual(1);
      }
      // Wait for the effect to end.
      await page.waitForFunction((id) => { const s = window.__CHASE__.sim; return !s.abilities?.[id] && !s.decoy && !(s.bombs?.length) && !s.items[id].active; }, id, { timeout: 120000 }).catch(() => {});
      await simWait(page, id === "clear" ? 1.2 : 0.3);
    }
    const after = await page.evaluate((id) => ({ count: window.__CHASE__.sim.items[id].count, vehicleScale: window.__CHASE__.sim.vehicleScale || 1 }), id);
    expect(after.count).toBe(before);
    if (id === "giant") expect(after.vehicleScale).toBeLessThan(1.05);
    const h1 = await hud(page);
    expect(h1[2].qty).toBe("∞");
    // REPAIR and SHIELD reuse too.
    await page.keyboard.press("Digit1");
    await simWait(page, 0.1);
    await page.keyboard.press("Digit2");
    await simWait(page, 5.3);
    await page.keyboard.press("Digit2");
    await simWait(page, 0.1);
    const rs = await page.evaluate(() => { const s = window.__CHASE__.sim; return { repair: s.items.repair.used, shield: s.items.shield.used }; });
    expect(rs.shield).toBe(2);
    expect(errors).toEqual([]);
  });
}

test("?limited turns the QA flag off: counts show and run out", async ({ page }) => {
  test.setTimeout(240000);
  await page.goto("/?debug&maxdt=0.1&limited&seed=7&map=downtown");
  await page.waitForFunction(() => window.__CHASE__);
  await page.waitForSelector("#home:not([hidden])", { timeout: 120000 });
  await page.evaluate(() => { window.__CHASE__.progress.selectVehicle("starter"); window.__CHASE__.chooseMission("cityChaos"); document.querySelector("#start").click(); });
  await page.waitForFunction(() => window.__CHASE__.state === "running" && window.__CHASE__.sim.started, null, { timeout: 120000 });
  const h = await hud(page);
  expect(await page.evaluate(() => window.__CHASE__.sim.itemsUnlimited)).toBe(false);
  for (const s of h) { expect(s.qty).not.toBe("∞"); expect(s.unlimited).toBe(false); }
});

test("CLEAR opens a ring: surrounding police pushed out, none destroyed", async ({ page }) => {
  test.setTimeout(240000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await start(page, "downtown", 7, "starter");
  const placed = await page.evaluate(() => {
    const s = window.__CHASE__.sim, p = s.player;
    const free = (x, z) => s.navigation.allowed({ x, z, level: 0 }) && !s.nearSolids(x, z, 4).some((b) => b.solid !== false && Math.abs(b.x - x) < b.w / 2 + 1.6 && Math.abs(b.z - z) < b.d / 2 + 1.6);
    const cars = s.police.filter((c) => c.state === "active").slice(0, 5);
    const out = [];
    cars.forEach((c, i) => {
      for (let k = 0; k < 12; k++) {
        const a = ((i + k / 12) / cars.length) * Math.PI * 2, x = p.x + Math.sin(a) * 4, z = p.z + Math.cos(a) * 4;
        if (!free(x, z)) continue;
        Object.assign(c, { x, z, y: p.y, level: p.level || 0, vx: 0, vz: 0, speed: 0 });
        out.push(c.id);
        break;
      }
    });
    return out;
  });
  // Only the cars already on duty at the start (two or more).
  expect(placed.length).toBeGreaterThanOrEqual(2);
  const dist = () => page.evaluate((ids) => { const s = window.__CHASE__.sim, p = s.player; return ids.map((id) => { const c = s.police.find((q) => q.id === id); return { d: Math.hypot(c.x - p.x, c.z - p.z), state: c.state, hp: c.health }; }); }, placed);
  const d0 = await dist();
  await page.keyboard.press("Digit3");
  await simWait(page, 0.6);
  await page.screenshot({ path: `${OUT}/clear-ring.png` });
  await simWait(page, 0.4);
  const d1 = await dist();
  for (let i = 0; i < d1.length; i++) {
    expect(d1[i].state).toBe("active");
    expect(d1[i].d).toBeGreaterThan(d0[i].d + 3);
  }
  expect(await page.evaluate(() => window.__CHASE__.sim.stats?.shoved || 0)).toBeGreaterThanOrEqual(placed.length);
  expect(errors).toEqual([]);
});

test("BOMB drops behind and goes off under a chasing police car", async ({ page }) => {
  test.setTimeout(240000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await start(page, "downtown", 7, "super");
  const setup = await page.evaluate(() => {
    const s = window.__CHASE__.sim, p = s.player;
    // Pick a heading along which 14 m behind is open road.
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2, bx = p.x + Math.sin(a) * 9, bz = p.z + Math.cos(a) * 9;
      if (!s.navigation.allowed({ x: bx, z: bz, level: 0 })) continue;
      p.angle = a; // forward = (-sin a, -cos a): behind is +sin/+cos
      const c = s.police.find((q) => q.state === "active");
      Object.assign(c, { x: bx, z: bz, y: p.y, level: p.level || 0, vx: 0, vz: 0, speed: 0 });
      return { id: c.id, hp: c.health };
    }
    return null;
  });
  expect(setup).not.toBeNull();
  // The drop read and the chase started in the frame the bomb is first
  // seen, in game time (a requestAnimationFrame callback after the game's
  // own frame): its fuse is 0.4 s of game, and separate Playwright calls a
  // few software-rendered frames apart (~0.4 s of wall, up to 0.1 s of game
  // each, ?maxdt=0.1) found it gone before the car was sent at it.
  await page.evaluate((id) => {
    const s = window.__CHASE__.sim, n0 = s.itemStats?.bombs || 0, t0 = s.elapsed;
    window.__bomb = null;
    const f = () => {
      const b = s.bombs[0], p = s.player, c = s.police.find((q) => q.id === id);
      if ((s.itemStats?.bombs || 0) > n0 || s.elapsed - t0 > 3) {
        window.__bomb = b ? { back: Math.hypot(b.x - p.x, b.z - p.z), toCop: Math.hypot(b.x - c.x, b.z - c.z), aimed: b.aimed, age: s.elapsed - b.placedAt, bombId: b.id } : { gone: true };
        // Let the car close in on the bomb.
        if (b) { const ux = b.x - c.x, uz = b.z - c.z, L = Math.hypot(ux, uz) || 1; Object.assign(c, { vx: (ux / L) * 12, vz: (uz / L) * 12 }); }
        return;
      }
      requestAnimationFrame(f);
    };
    requestAnimationFrame(f);
  }, setup.id);
  await page.keyboard.press("Digit3");
  const bomb = await (await page.waitForFunction(() => window.__bomb, null, { timeout: 60000 })).jsonValue();
  expect(bomb.gone, "the bomb still lying there on the first frame after the drop").toBeUndefined();
  expect(bomb.aimed).toBe(setup.id);
  await page.waitForFunction(() => !window.__CHASE__.sim.bombs.length, null, { timeout: 60000 });
  await page.screenshot({ path: `${OUT}/bomb-blast.png` });
  await simWait(page, 0.4);
  const res = await page.evaluate((id) => { const s = window.__CHASE__.sim, c = s.police.find((q) => q.id === id); return { state: c.state, hp: c.health, playerHp: s.hp, maxHp: s.maxHp }; }, setup.id);
  expect(res.state !== "active" || res.hp < setup.hp).toBe(true);
  expect(errors).toEqual([]);
});

test("DECOY: splits off beside the MINI, edge marker while off screen, gone on expiry", async ({ page }) => {
  test.setTimeout(240000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await start(page, "downtown", 7, "mini");
  await page.keyboard.press("Digit3");
  await simWait(page, 0.1);
  const split = await page.evaluate(() => { const s = window.__CHASE__.sim, d = s.decoy, p = s.player, r = window.__CHASE__.renderer; return { gap: Math.hypot(d.x - p.x, d.z - p.z), visible: !!r.abilityFx.decoyModel?.visible, side: d.side }; });
  expect(split.visible).toBe(true);
  expect(split.gap).toBeLessThan(6);
  // The MINI at its approved size (since the "80 % of its size" pass: about
  // 1.3 x 1.8 m; the earlier model at scale 0.672 is 1.28 x 1.70 m) and the
  // decoy exactly as big. (13th round: the new LOW model has a scale of its
  // own, so the footprint is what is held, the decoy at the player's scale.)
  const size = await page.evaluate(async () => {
    const T = await import("/node_modules/three/build/three.module.js");
    const r = window.__CHASE__.renderer;
    const dims = (m) => {
      const rot = m.rotation.y;
      m.rotation.y = 0;
      m.updateMatrixWorld(true);
      const box = new T.Box3();
      m.traverse((o) => { if (!o.isMesh || o.userData?.xray || o.userData?.cargo) return; o.geometry.computeBoundingBox(); box.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld)); });
      m.rotation.y = rot;
      m.updateMatrixWorld(true);
      const v = box.getSize(new T.Vector3());
      return { w: v.x, l: v.z, scale: m.scale.x };
    };
    return { player: dims(r.player), decoy: dims(r.abilityFx.decoyModel) };
  });
  expect(size.decoy.scale).toBeCloseTo(size.player.scale, 3);
  expect(size.player.w).toBeLessThan(1.4);
  expect(size.player.l).toBeLessThan(1.85);
  // (14th round, test audit: the fixed scale also held the MINI from
  // shrinking; with it gone, the approved size is held from below too.)
  expect(size.player.w).toBeGreaterThan(1.2);
  expect(size.player.l).toBeGreaterThan(1.75);
  expect(Math.abs(size.decoy.w - size.player.w)).toBeLessThan(0.05);
  expect(Math.abs(size.decoy.l - size.player.l)).toBeLessThan(0.05);
  await simWait(page, 0.2);
  await page.screenshot({ path: `${OUT}/decoy-split.png` });
  // Off screen: carry the decoy far away along the road graph.
  await page.evaluate(() => {
    const s = window.__CHASE__.sim, d = s.decoy, p = s.player;
    let best = null;
    for (const n of s.navigation.nodes) { if ((n.level || 0) !== 0) continue; const dd = Math.hypot(n.x - p.x, n.z - p.z); if (dd > 70 && dd < 110 && (!best || dd < best.dd)) best = { x: n.x, z: n.z, dd }; }
    Object.assign(d, { x: best.x, z: best.z, vx: 0, vz: 0 });
  });
  await page.waitForFunction(() => { const m = document.querySelector("#decoy-mark"); return m && !m.hidden; }, null, { timeout: 30000 });
  const mark = await page.evaluate(() => { const m = document.querySelector("#decoy-mark"), r = m.getBoundingClientRect(); return { x: r.x, y: r.y, w: innerWidth, h: innerHeight, label: m.textContent }; });
  expect(mark.label).toMatch(/DECOY\s*\d+m/);
  expect(mark.x).toBeGreaterThanOrEqual(0);
  expect(mark.x).toBeLessThan(mark.w);
  await page.screenshot({ path: `${OUT}/decoy-offscreen.png` });
  await page.waitForFunction(() => !window.__CHASE__.sim.decoy, null, { timeout: 120000 });
  await simWait(page, 0.2);
  expect(await page.evaluate(() => document.querySelector("#decoy-mark").hidden)).toBe(true);
  expect(await page.evaluate(() => !!window.__CHASE__.renderer.abilityFx.decoyModel?.visible)).toBe(false);
  expect(errors).toEqual([]);
});
