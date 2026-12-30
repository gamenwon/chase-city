// 10th round: the rewarded-ad bridge with a real ad system in mind
// (platform/ads.js). An ad that never closes is given up (no reward, the
// bridge is free again); the host can say an ad's readiness changed; the
// game hears when an ad starts and ends (its sound is suspended between).
// Test doubles stand in for the host's ad module; no ad SDK is involved.
import test from "node:test";
import assert from "node:assert/strict";
import { AdBridge, PLACEMENTS, SHOW_TIMEOUT_MS, installAdBridge } from "../src/platform/ads.js";

test("an ad that never settles is given up after the timeout: no reward, the next ad can show", async () => {
  let calls = 0;
  const provider = { isReady: () => true, showRewarded: () => (calls++ === 0 ? new Promise(() => {}) : Promise.resolve({ rewarded: true })) };
  const ads = new AdBridge(provider, { timeoutMs: 30 });
  const shown = [];
  ads.onShow((on) => shown.push(on));
  const first = ads.showRewarded(PLACEMENTS.continue);
  assert.equal(ads.status(PLACEMENTS.continue), "busy");
  assert.deepEqual(await ads.showRewarded(PLACEMENTS.continue), { rewarded: false, reason: "busy" }, "one ad at a time");
  assert.deepEqual(await first, { rewarded: false, reason: "timeout" });
  assert.equal(ads.status(PLACEMENTS.continue), "ready");
  assert.deepEqual(await ads.showRewarded(PLACEMENTS.doubleReward), { rewarded: true, reason: "closed" });
  assert.deepEqual(shown, [true, false, true, false]);
  assert.ok(SHOW_TIMEOUT_MS >= 60000, "a real rewarded ad (30 s + end card) is not cut short");
});

test("a provider that throws at once is an error, not a reward; the show hooks still pair up", async () => {
  const ads = new AdBridge({ isReady: () => true, showRewarded: () => { throw new Error("sdk"); } });
  const shown = [];
  ads.onShow((on) => shown.push(on));
  ads.onShow(() => { throw new Error("listener"); }); // (a bad listener does not break it)
  const r = await ads.showRewarded(PLACEMENTS.continue);
  assert.equal(r.rewarded, false);
  assert.equal(r.reason, "error");
  assert.deepEqual(shown, [true, false]);
  assert.equal(ads.busy, false);
});

test("no provider: no show hooks, nothing rewarded; the host hook offers register and refresh", async () => {
  const win = {};
  const ads = installAdBridge(win);
  const shown = [];
  ads.onShow((on) => shown.push(on));
  assert.deepEqual(await ads.showRewarded(PLACEMENTS.continue), { rewarded: false, reason: "unavailable" });
  assert.deepEqual(shown, []);
  let changed = 0;
  ads.onChange(() => changed++);
  let ready = false;
  assert.equal(win.ChaseCityAds.register({ isReady: () => ready, showRewarded: async () => ({ rewarded: true }) }), true);
  assert.equal(ads.status(PLACEMENTS.continue), "loading");
  ready = true;
  win.ChaseCityAds.refresh();
  assert.equal(changed, 2);
  assert.equal(ads.status(PLACEMENTS.continue), "ready");
  assert.ok(Object.isFrozen(win.ChaseCityAds));
});
