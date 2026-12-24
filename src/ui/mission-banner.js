// CHAOS MODE mission banner: a centred "MISSION 01" + the mission's name,
// where it is played and a picture of its target (render/portrait.js) when
// a mission starts, "MISSION CLEAR!" + the reward actually earned when one
// is done, "TIME OVER" when a timed one runs out. The next mission comes
// after a breather (chaos-run.js nextDelay), so its card follows later.
//
// Display only: it reads the run state (missions completed and failed,
// the current mission's serial, the last reward), never writes to the sim
// and never takes input (pointer-events: none). The game never holds for
// it: cars, police, clocks and items all run on while a card is up. Its
// own clock is real time while the game is running (the options popup
// pauses it).
//
// Rapid transitions: events become a queue that plays in order, one card
// at a time. A newer start replaces a start still waiting; a clear that
// arrives while a start card is up cuts it short (after a minimum time)
// so the clear is never late; with clears backed up, each plays shorter.
// Nothing overlaps and the latest mission is always announced.
import { ITEMS } from "../game/items.js";
import { missionPlace } from "../game/chaos-missions.js";

export const BANNER = Object.freeze({
  start: 3, // s, "MISSION 01" + objective, place (+ the target's picture)
  clear: 2.2, // s, "MISSION CLEAR!" + reward
  fail: 2, // s, "TIME OVER" + the mission lost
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
    this.failed = 0;
    this.serial = null;
    this.queue = [];
    this.card = null; // { kind, title, sub, extra, from, until }
  }
  // No card on screen or waiting; what was announced stays announced.
  hush(sim) {
    if (sim !== this.sim) return this.reset(sim);
    this.queue = [];
    this.card = null;
  }
  // Compare the run with what was last announced; returns the card to
  // show now (or null). Reads the run's own state (completed count, the
  // current mission's serial), so a busy frame that overflows the event
  // list cannot lose a card.
  update(sim, now = sim.elapsed) {
    if (sim !== this.sim || (this.card && now < this.card.from)) this.reset(sim);
    const run = sim.chaosRun;
    if (!run) return (this.card = null);
    if (run.completed > this.done) {
      // (Several cleared since the last frame: one card, the latest reward.)
      this.done = run.completed;
      this.push(sim, this.clearCard(sim, run), now);
    }
    if ((run.failed || 0) > this.failed) {
      this.failed = run.failed;
      this.push(sim, { kind: "fail", title: "TIME OVER", sub: run.failFlash?.text ? `${run.failFlash.text} 실패` : "미션 실패", extra: "", len: BANNER.fail }, now);
    }
    const m = run.current;
    if (m && m.serial !== this.serial) {
      this.serial = m.serial;
      this.push(sim, this.startCard(run, sim), now);
    }
    if (this.card && now >= this.card.until) this.card = null;
    if (!this.card && this.queue.length) {
      const next = this.queue.shift();
      // (A clear followed by its next start is the normal pair; another
      // clear already waiting is a backlog - play shorter to catch up.)
      const len = next.len * (this.queue.some((q) => q.kind === "clear" || q.kind === "fail") ? BANNER.rushed : 1);
      this.card = { ...next, from: now, until: now + len, fresh: true };
    } else if (this.card) this.card.fresh = false;
    return this.card;
  }
  push(sim, card, now = sim.elapsed) {
    if (!card) return;
    // A newer start makes a waiting start stale.
    if (card.kind === "start") this.queue = this.queue.filter((q) => q.kind !== "start");
    this.queue.push(card);
    // Something waits behind the card on screen: let it go soon.
    const c = this.card;
    if (c) c.until = Math.min(c.until, Math.max(c.from + BANNER.min, now));
  }
  startCard(run, sim = this.sim) {
    const m = run.current;
    // (Numbered by missions started: a lost or skipped one still took its
    // number. 6th round: a mission with a clock is a CHALLENGE.)
    const n = run.completed + (run.failed || 0) + (run.expired || 0) + 1;
    return { kind: "start", title: `${m.inst.limit ? "CHALLENGE" : "MISSION"} ${pad(n)}`, sub: m.def.title(m.inst), place: sim ? missionPlace(sim, run, m) : "", extra: "", len: BANNER.start, mission: m.id, serial: m.serial };
  }
  clearCard(sim, run) {
    const f = run.flash;
    const bonus = f?.bonus || 0;
    const streak = f && f.streak > 1 ? ` · STREAK ×${f.streak}` : "";
    return { kind: "clear", title: "MISSION CLEAR!", sub: rewardText(sim, f?.reward), extra: bonus ? `BONUS +${bonus}${streak}` : streak.slice(3), len: BANNER.clear };
  }
}

// The DOM side: one element, rebuilt only when the card changes.
// update(sim, dt): dt is the real frame time while the game is running
// (0 while paused). onCue(kind): "start" / "clear" / "fail" as a card
// appears, "end" as the last one leaves.
export class MissionBanner {
  constructor(onCue = null, onPortrait = null) {
    this.queue = new BannerQueue();
    this.onCue = onCue;
    this.onPortrait = onPortrait;
    this.shown = null;
    this.clock = 0;
    this.run = null;
    const el = document.createElement("div");
    el.id = "mission-banner";
    el.setAttribute("aria-live", "polite");
    el.hidden = true;
    el.innerHTML = '<div class="mb-title"></div><div class="mb-sub"></div><div class="mb-place" hidden></div><img class="mb-pic" alt="" hidden><div class="mb-extra"></div>';
    document.body.append(el);
    this.el = el;
    [this.titleEl, this.subEl, this.placeEl, this.picEl, this.extraEl] = el.children;
  }
  // Its top edge just under the mission card and the guide panel (their
  // heights differ by layout, the panel can come and go), so it never
  // covers them.
  place() {
    let top = 0;
    for (const sel of ["#objective", "#escape-guidance"]) {
      const e = document.querySelector(sel);
      if (!e || e.hidden) continue;
      const r = e.getBoundingClientRect();
      if (r.height) top = Math.max(top, r.bottom);
    }
    const t = top ? `${Math.round(top + 8)}px` : "";
    if (this.el.style.top !== t) this.el.style.top = t;
  }
  update(sim, dt = 0) {
    if (sim.runNumber !== this.run) {
      this.run = sim.runNumber;
      this.clock = 0;
      this.queue.reset(sim);
    }
    // (Real time, so the card lasts ~2.5 s even on a slow device; one
    // frame counts at most 1 s, so a tab coming back from the background
    // does not skip the card.)
    this.clock += Math.min(Math.max(0, dt), 1);
    const card = sim.chaosRun && !sim.result ? this.queue.update(sim, this.clock) : null;
    // (Over the result screen: nothing shown or waiting. The counts are
    // kept, so a CONTINUE does not replay the last clear / TIME OVER /
    // start cards.)
    if (!sim.chaosRun) this.queue.reset(sim);
    else if (sim.result) this.queue.hush(sim);
    if (!card) {
      if (!this.el.hidden) this.el.hidden = true;
      // (The card leaving on its own: a soft closing cue.)
      if (this.shown && sim.chaosRun && !sim.result) this.onCue?.("end");
      this.shown = null;
      return;
    }
    // Fade out over the card's last 0.25 s.
    const left = card.until - this.clock;
    this.el.classList.toggle("out", left < 0.25);
    this.place();
    if (this.shown === card && !card.fresh) return;
    this.shown = card;
    this.el.className = card.kind;
    this.titleEl.textContent = card.title;
    this.subEl.textContent = card.sub;
    this.extraEl.textContent = card.extra;
    this.extraEl.hidden = !card.extra;
    this.placeEl.textContent = card.place || "";
    this.placeEl.hidden = !card.place;
    // The target's picture (start cards; taken once per mission).
    let pic = null;
    if (card.kind === "start" && this.onPortrait) {
      if (card.pic === undefined) card.pic = this.onPortrait(sim, card) || null;
      pic = card.pic;
    }
    this.picEl.hidden = !pic;
    if (pic) this.picEl.src = pic;
    else this.picEl.removeAttribute("src");
    this.el.hidden = false;
    // Restart the pop-in animation.
    this.el.style.animation = "none";
    void this.el.offsetWidth;
    this.el.style.animation = "";
    this.onCue?.(card.kind);
  }
}
