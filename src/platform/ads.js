// V2.0 rewarded-ad connection point.
//
// The company's existing in-game ad system plugs in here; the game itself
// ships no ad SDK and never pretends an ad was watched. Until a provider is
// registered every placement reports "unavailable": the ad buttons stay
// hidden (or, in development, shown disabled as "광고 미연동"), and retry /
// next mission / mission select work exactly as without ads.
//
// Provider contract (implemented by the host app's ad module):
//   {
//     isReady(placement): boolean            // an ad can be shown now
//     showRewarded(placement): Promise<{ rewarded: boolean }>
//                                            // resolves after the ad closes;
//                                            // rewarded only if the SDK says
//                                            // the viewer earned the reward
//   }
// Register it before or after the game loads:
//   window.ChaseCityAds.register(provider)
// or set window.CHASE_CITY_AD_PROVIDER = provider before the game script.
// (10th round) When an ad becomes ready (or stops being ready) after the
// result screen is up, the host may call window.ChaseCityAds.refresh(); the
// game also re-asks isReady() about once a second while a result screen
// with ad buttons is shown, so a provider without such a callback works too.
// An ad that never closes (showRewarded never settles) is given up after
// SHOW_TIMEOUT_MS: no reward, and the next ad is possible again. While an
// ad is on screen the game's sound is suspended (onShow, main.js).

export const PLACEMENTS = Object.freeze({
  continue: "mission_fail_continue", // fail -> watch -> continue once
  doubleReward: "mission_success_double", // success -> watch -> reward x2
});

export const SHOW_TIMEOUT_MS = 120000;

export class AdBridge {
  constructor(provider = null, { timeoutMs = SHOW_TIMEOUT_MS } = {}) {
    this.provider = null;
    this.busy = false;
    this.timeoutMs = timeoutMs;
    this.listeners = new Set();
    this.showListeners = new Set();
    if (provider) this.register(provider);
  }
  register(provider) {
    const valid =
      provider &&
      typeof provider.isReady === "function" &&
      typeof provider.showRewarded === "function";
    this.provider = valid ? provider : null;
    for (const fn of this.listeners) fn();
    return valid;
  }
  onChange(fn) {
    this.listeners.add(fn);
  }
  // The host says an ad's readiness changed: the buttons are checked again.
  refresh() {
    for (const fn of this.listeners) fn();
  }
  // fn(true) as an ad starts, fn(false) once it is over (closed, failed or
  // given up): the game mutes its sound in between.
  onShow(fn) {
    this.showListeners.add(fn);
  }
  emitShow(on) {
    for (const fn of this.showListeners)
      try {
        fn(on);
      } catch {}
  }
  // "unavailable" (no provider), "loading" (provider, no ad ready yet),
  // "ready", or "busy" (an ad is on screen).
  status(placement) {
    if (!this.provider) return "unavailable";
    if (this.busy) return "busy";
    try {
      return this.provider.isReady(placement) ? "ready" : "loading";
    } catch {
      return "loading";
    }
  }
  // Resolves { rewarded, reason }. Never rewards without the provider saying
  // so; errors and closes count as not rewarded.
  async showRewarded(placement) {
    if (this.status(placement) !== "ready")
      return { rewarded: false, reason: this.status(placement) };
    this.busy = true;
    this.emitShow(true);
    let timer = null;
    try {
      // (An ad that never settles must not keep every later ad "busy".)
      const timeout = new Promise((resolve) => {
        timer = setTimeout(() => resolve(TIMED_OUT), this.timeoutMs);
      });
      const out = await Promise.race([Promise.resolve().then(() => this.provider.showRewarded(placement)), timeout]);
      if (out === TIMED_OUT) return { rewarded: false, reason: "timeout" };
      return { rewarded: out?.rewarded === true, reason: "closed" };
    } catch (error) {
      return { rewarded: false, reason: "error", error };
    } finally {
      clearTimeout(timer);
      this.busy = false;
      this.emitShow(false);
    }
  }
}

const TIMED_OUT = Symbol("timeout");

// The page-wide bridge and the host hook.
export function installAdBridge(win = globalThis) {
  const bridge = new AdBridge(win.CHASE_CITY_AD_PROVIDER || null);
  win.ChaseCityAds = Object.freeze({
    register: (provider) => bridge.register(provider),
    refresh: () => bridge.refresh(),
    placements: PLACEMENTS,
  });
  return bridge;
}
