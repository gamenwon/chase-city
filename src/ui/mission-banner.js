// CHAOS MODE mission banner: a large centred "MISSION 01" + objective when
// a mission starts (about 2 s) and "MISSION CLEAR!" + the reward actually
// earned when one is done (about 1.5 s), then the next announcement.
//
// Presentation only: it reads the run state (missions completed, the
// current mission's serial, the last reward), never writes to the sim, never pauses it and never takes input
// (pointer-events: none). Timing runs on game time (sim.elapsed), so a
// paused game also holds the banner.
//
// Rapid transitions: events become a queue that plays in order, one card
// at a time. A newer start replaces a start still waiting; a clear that
// arrives while a start card is up cuts it short (after a minimum time)
// so the clear is never late; with clears backed up, each plays shorter.
// Nothing overlaps and the latest mission is always announced.
import { ITEMS } from "../game/items.js";

export const BANNER = Object.freeze({
  start: 2.0, // s, "MISSION 01" + objective
  clear: 1.5, // s, "MISSION CLEAR!" + reward
  min: 0.6, // s, a card cut short is still shown at least this long
  rushed: 0.6, // duration factor while another clear is waiting
});

const pad = (n) => String(Math.max(1, n)).padStart(2, "0");

// The reward the run actually gave (chaos-run.js giveReward), as text.
export function rewardText(sim, reward) {
  if (!reward) return "";
  if (reward.kind === "heal") {
    const share = sim.maxHp ? Math.round((reward.amount / sim.maxHp) * 100) : 0;
    return `HP +${share}%`;
  }
  if (reward.kind === "score") return `+${reward.score} PTS`;
  const label = ITEMS[reward.item]?.label || String(reward.item || reward.kind).toUpperCase();
  return `${label} +${reward.amount || 1}`;
}

// The queue and its clock, apart from the DOM (unit-tested).
export class BannerQueue {
  constructor() {
    this.reset(null);
  }
  reset(sim) {
    this.sim = sim;
    // (Nothing announced yet for this sim: its first mission gets a card.)
    this.done = 0;
    this.serial = null;
    this.queue = [];
    this.card = null; // { kind, title, sub, extra, from, until }
  }
  // Compare the run with what was last announced; returns the card to
  // show now (or null). Reads the run's own state (completed count, the
  // current mission's serial), so a busy frame that overflows the event
  // list cannot lose a card.
  update(sim) {
    if (sim !== this.sim || (this.card && sim.elapsed < this.card.from)) this.reset(sim);
    const run = sim.chaosRun;
    if (!run) return (this.card = null);
    if (run.completed > this.done) {
      // (Several cleared since the last frame: one card, the latest reward.)
      this.done = run.completed;
      this.push(sim, this.clearCard(sim, run));
    }
    const m = run.current;
    if (m && m.serial !== this.serial) {
      this.serial = m.serial;
      this.push(sim, this.startCard(run));
    }
    const now = sim.elapsed;
    if (this.card && now >= this.card.until) this.card = null;
    if (!this.card && this.queue.length) {
      const next = this.queue.shift();
      // (A clear followed by its next start is the normal pair; another
      // clear already waiting is a backlog - play shorter to catch up.)
      const len = next.len * (this.queue.some((q) => q.kind === "clear") ? BANNER.rushed : 1);
      this.card = { ...next, from: now, until: now + len, fresh: true };
    } else if (this.card) this.card.fresh = false;
    return this.card;
  }
  push(sim, card) {
    if (!card) return;
    // A newer start makes a waiting start stale.
    if (card.kind === "start") this.queue = this.queue.filter((q) => q.kind !== "start");
    this.queue.push(card);
    // Something waits behind the card on screen: let it go soon.
    const c = this.card;
    if (c) c.until = Math.min(c.until, Math.max(c.from + BANNER.min, sim.elapsed));
  }
  startCard(run) {
    const m = run.current;
    return { kind: "start", title: `MISSION ${pad(run.completed + 1)}`, sub: m.def.title(m.inst), extra: "", len: BANNER.start };
  }
  clearCard(sim, run) {
    const f = run.flash;
    const bonus = f?.bonus || 0;
    const streak = f && f.streak > 1 ? ` · STREAK ×${f.streak}` : "";
    return { kind: "clear", title: "MISSION CLEAR!", sub: rewardText(sim, f?.reward), extra: bonus ? `BONUS +${bonus}${streak}` : streak.slice(3), len: BANNER.clear };
  }
}

// The DOM side: one element, rebuilt only when the card changes.
export class MissionBanner {
  constructor(onCue = null) {
    this.queue = new BannerQueue();
    this.onCue = onCue;
    this.shown = null;
    const el = document.createElement("div");
    el.id = "mission-banner";
    el.setAttribute("aria-live", "polite");
    el.hidden = true;
    el.innerHTML = '<div class="mb-title"></div><div class="mb-sub"></div><div class="mb-extra"></div>';
    document.body.append(el);
    this.el = el;
    [this.titleEl, this.subEl, this.extraEl] = el.children;
  }
  update(sim) {
    const card = sim.chaosRun && !sim.result ? this.queue.update(sim) : null;
    if (!sim.chaosRun || sim.result) this.queue.reset(sim);
    if (!card) {
      if (!this.el.hidden) this.el.hidden = true;
      this.shown = null;
      return;
    }
    // Fade out over the card's last 0.25 s.
    const left = card.until - sim.elapsed;
    this.el.classList.toggle("out", left < 0.25);
    if (this.shown === card && !card.fresh) return;
    this.shown = card;
    this.el.className = card.kind;
    this.titleEl.textContent = card.title;
    this.subEl.textContent = card.sub;
    this.extraEl.textContent = card.extra;
    this.extraEl.hidden = !card.extra;
    this.el.hidden = false;
    // Restart the pop-in animation.
    this.el.style.animation = "none";
    void this.el.offsetWidth;
    this.el.style.animation = "";
    this.onCue?.(card.kind);
  }
}
