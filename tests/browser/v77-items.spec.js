import { test, expect } from "@playwright/test";

// v77 vehicle exclusive items in the real game (render + sim at the
// browser's own frame rate): each class shows REPAIR, SHIELD and its own
// third slot in the HUD; the 3 key uses it once (a second press does
// nothing), timed items show their remaining seconds and the effect is
// drawn (bomb mesh, decoy MINI, GIANT scale, the blade); on PORT CARGO RUN
// the carried package floats centred over the roof of every class at the
// same gap and the same world size, also while GIANT or the blade is out.
const OUT = "test-results/v77";
const SLOT3_IN_PAGE = { monster: "giant", armored: "bulldozer" };
const SLOT3 = { starter: "clear", super: "bomb", mini: "decoy", monster: "giant", armored: "bulldozer" };

async function start(page, map, seed, veh, mission) {
  // The home screen may still be settling its own vehicle choice: select
  // right before START and check the run got that car (else go again).
  for (let attempt = 0; attempt < 3; attempt++) {
    await page.goto(`/?debug&maxdt=0.1&limited&seed=${seed}&map=${map}`);
    await page.waitForFunction(() => window.__CHASE__);
    await page.waitForSelector("#home:not([hidden])", { timeout: 120000 });
    await page.evaluate(([v, m]) => { window.__CHASE__.progress.selectVehicle(v); window.__CHASE__.chooseMission(m); document.querySelector("#start").click(); }, [veh, mission]);
    await page.waitForFunction(() => window.__CHASE__.state === "running" && window.__CHASE__.sim.started, null, { timeout: 120000 });
    if (await page.evaluate((id) => window.__CHASE__.sim.slots[2] === id, SLOT3[veh])) break;
  }
  // The HUD rebuilds its slots on the next frame.
  await page.waitForSelector(`#items [data-item="${SLOT3[veh]}"]`, { timeout: 20000 });
  // The car parked on an open stretch of street; police far off.
  return page.evaluate(() => {
    const s = window.__CHASE__.sim, p = s.player;
    s.policeEnabled = false;
    s.police.forEach((q) => Object.assign(q, { x: 3000 + q.id * 9, z: 3000, vx: 0, vz: 0 }));
    const clear = (x, z, r) => s.navigation.allowed({ x, z, level: 0 }) && !s.nearSolids(x, z, r + 4).some((b) => b.solid !== false && Math.abs(b.x - x) < b.w / 2 + r && Math.abs(b.z - z) < b.d / 2 + r);
    let best = null;
    for (const n of s.navigation.nodes || []) {
      if ((n.level || 0) !== 0 || !clear(n.x, n.z, 9)) continue;
      const d = Math.hypot(n.x, n.z);
      if (!best || d < best.d) best = { x: n.x, z: n.z, d };
    }
    if (best) Object.assign(p, { x: best.x, z: best.z, vx: 0, vz: 0, y: s.groundHeight?.(best.x, best.z) ?? p.y });
    return { at: best, vehicle: s.vehicleId };
  });
}

// Frames of the game's own clock (requestAnimationFrame), not wall time.
const frames = (page, n) => page.evaluate((n) => new Promise((r) => { let k = 0; const f = () => (++k >= n ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); }), n);
// Game seconds (the sim's own clock), checked once per frame: a slow
// software-rendered frame may step the sim several times.
const simWait = (page, secs) => page.evaluate((secs) => new Promise((r) => { const s = window.__CHASE__.sim, t0 = s.elapsed; const f = () => (s.elapsed - t0 >= secs ? r(s.elapsed - t0) : requestAnimationFrame(f)); requestAnimationFrame(f); }), secs);
// Press a key and read the game `secs` of game time later, in the game's
// own frame: read(id) runs in a requestAnimationFrame callback (after the
// game's frame - steps, HUD, render) on the first frame where item `id`
// has been used and `secs` have passed since just before the press. A
// software-rendered frame is ~0.4 s of wall time but at most 0.1 s of game
// (?maxdt=0.1), and each Playwright round trip lets a frame or two go by,
// so press - wait - evaluate looked 0.3-0.5 s of game after the press.
async function afterPress(page, key, id, secs, read) {
  await page.evaluate(([id, secs, src]) => {
    const s = window.__CHASE__.sim, used0 = s.items[id].used, t0 = s.elapsed, look = (0, eval)(`(${src})`);
    window.__afterPress = null;
    const f = () => {
      const dt = s.elapsed - t0;
      // (Not used within 3 s: read anyway, the expectations say why.)
      if ((s.items[id].used > used0 && dt >= secs - 1e-9) || dt > 3) window.__afterPress = { ...look(id), gameDt: dt };
      else requestAnimationFrame(f);
    };
    requestAnimationFrame(f);
  }, [id, secs, read.toString()]);
  await page.keyboard.press(key);
  return (await page.waitForFunction(() => window.__afterPress, null, { timeout: 60000 })).jsonValue();
}

for (const [veh, id] of Object.entries(SLOT3)) {
  test(`HUD slot 3 and the 3 key: ${veh} → ${id}`, async ({ page }) => {
    test.setTimeout(240000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    await start(page, "downtown", 7, veh, "cityChaos");
    const hud = await page.evaluate(() => [...document.querySelectorAll("#items [data-item]")].map((b) => ({ id: b.dataset.item, tag: b.querySelector(".tag")?.textContent, aria: b.getAttribute("aria-label") })));
    expect(hud.map((h) => h.id)).toEqual(["repair", "shield", id]);
    expect(hud[2].tag).toBe(id.toUpperCase());
    expect(hud[2].aria).toBeTruthy();
    expect(await page.evaluate(() => window.__CHASE__.sim.slots)).toEqual(["repair", "shield", id]);

    // (Read 0.1 s of game time after the press, in the frame itself: a
    // separate look a few software-rendered frames later is 0.3-0.5 s of
    // game on - past the BOMB's 0.4 s fuse.)
    const used = await afterPress(page, "Digit3", id, 0.1, (id) => {
      const s = window.__CHASE__.sim, r = window.__CHASE__.renderer, b = document.querySelector(`#items [data-item="${id}"]`);
      return {
        count: s.items[id].count, used: s.items[id].used,
        active: Object.keys(s.abilities || {}), bombs: s.bombs?.length || 0, decoy: !!s.decoy,
        left: b.querySelector(".left")?.textContent || "", hpBefore: s.hp,
        bombMesh: r.abilityFx.bombs.some((m) => m.g.visible && m.ring.visible),
        decoyMesh: !!r.abilityFx.decoyModel?.visible,
      };
    });
    expect(used.count).toBe(2); // (V2.0: three a game)
    expect(used.used).toBe(1);
    if (id === "bomb") { expect(used.bombs).toBe(1); expect(used.bombMesh).toBe(true); expect(Number(used.left)).toBeGreaterThan(0); }
    if (id === "decoy") { expect(used.decoy).toBe(true); expect(used.decoyMesh).toBe(true); expect(used.active).toContain("decoy"); expect(Number(used.left)).toBeGreaterThan(4); }
    if (id === "giant" || id === "bulldozer") { expect(used.active).toContain(id); expect(Number(used.left)).toBeGreaterThan(4); }
    await simWait(page, 1.2);
    const mid = await page.evaluate(() => {
      const s = window.__CHASE__.sim, r = window.__CHASE__.renderer;
      let blade = 0;
      r.player.traverse((o) => { if (o.userData?.bladePart && o.visible) blade++; });
      return { scale: r.player.scale.x, vehicleScale: s.vehicleScale || 1, blade, deployed: s.blade?.deployed ?? 0 };
    });
    if (id === "giant") { expect(mid.vehicleScale).toBeGreaterThan(1.3); expect(mid.scale).toBeCloseTo(mid.vehicleScale, 2); }
    if (id === "bulldozer") { expect(mid.deployed).toBeGreaterThan(0.5); expect(mid.blade).toBeGreaterThan(0); }
    await page.screenshot({ path: `${OUT}/${veh}-${id}.png` });
    // V2.0: three a game (the limit itself: exclusive-items.test.js). While
    // a timed one still runs, pressing again changes nothing; an instant
    // one uses the next of the three.
    const timed = ["decoy", "giant", "bulldozer"].includes(id);
    await page.keyboard.press("Digit3");
    await frames(page, 4);
    const again = await page.evaluate((id) => ({ used: window.__CHASE__.sim.items[id].used, count: window.__CHASE__.sim.items[id].count }), id);
    expect(again.used).toBe(timed ? 1 : 2);
    expect(again.count).toBe(3 - again.used);
    expect(errors).toEqual([]);
  });
}

// The carried package's world box against the car's own body box.
async function seatOf(page) {
  return page.evaluate(async () => {
    const T = await import("/node_modules/three/build/three.module.js");
    const r = window.__CHASE__.renderer, m = r.player;
    m.updateMatrixWorld(true);
    const body = new T.Box3(), crate = new T.Box3();
    m.traverse((o) => {
      if (!o.isMesh || !o.visible) return;
      const ok = (q) => { for (; q && q !== m; q = q.parent) if (!q.visible) return false; return true; };
      if (!ok(o)) return;
      o.geometry.computeBoundingBox?.();
      const b = o.geometry.boundingBox?.clone().applyMatrix4(o.matrixWorld);
      if (!b) return;
      if (o.userData?.cargo) crate.union(b);
      else if (!o.userData?.xray && !o.material?.transparent && !o.userData?.bladePart) body.union(b);
    });
    const bc = body.getCenter(new T.Vector3()), cc = crate.getCenter(new T.Vector3()), cs = crate.getSize(new T.Vector3());
    return { gap: crate.min.y - body.max.y, dx: cc.x - bc.x, dz: cc.z - bc.z, size: Math.max(cs.x, cs.z), height: cs.y, empty: crate.isEmpty() };
  });
}

test("cargo rides centred over all five roofs, same gap and size, also GIANT and BULLDOZER", async ({ page }) => {
  test.setTimeout(900000);
  const all = {};
  for (const veh of Object.keys(SLOT3)) {
    await start(page, "port", 3, veh, "cargoRun");
    await page.evaluate(() => {
      const s = window.__CHASE__.sim, item = s.pickups.find((q) => q.cargo);
      Object.assign(item, { taken: true, state: "carried", takenAt: s.elapsed - 5, pull: undefined });
      s.cargo.carried = [item];
    });
    await frames(page, 20);
    const st = await seatOf(page);
    all[veh] = { base: st };
    await page.screenshot({ path: `${OUT}/cargo-${veh}.png` });
    if (veh === "monster" || veh === "armored") {
      await page.keyboard.press("Digit3");
      await simWait(page, 1.2);
      const act = await page.evaluate(() => { const s = window.__CHASE__.sim; return { active: Object.keys(s.abilities), used: s.items[s.slots[2]].used }; });
      expect(act.used, veh).toBe(1);
      expect(act.active, veh).toContain(SLOT3_IN_PAGE[veh]);
      const on = await seatOf(page);
      all[veh].item = on;
      all[veh].scale = await page.evaluate(() => window.__CHASE__.renderer.player.scale.x);
      await page.screenshot({ path: `${OUT}/cargo-${veh}-${SLOT3[veh]}.png` });
    }
  }
  console.log(JSON.stringify(all));
  const sizes = [];
  for (const [veh, v] of Object.entries(all)) {
    for (const st of [v.base, v.item].filter(Boolean)) {
      expect(st.empty, veh).toBe(false);
      // Above the roof with a gap (0.35 m, plus a bob of at most 0.08 m).
      expect(st.gap, veh).toBeGreaterThan(0.3);
      expect(st.gap, veh).toBeLessThan(0.5);
      // Centred on the body (the car may be turned: world x/z both).
      expect(Math.hypot(st.dx, st.dz), veh).toBeLessThan(0.25);
      sizes.push(st.height);
    }
  }
  expect(all.monster.scale).toBeGreaterThan(1.4);
  // The same world size on every car and during GIANT (crate height).
  const lo = Math.min(...sizes), hi = Math.max(...sizes);
  expect(hi / lo).toBeLessThan(1.05);
});
