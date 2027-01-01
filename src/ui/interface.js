import { MissionBanner } from "./mission-banner.js";
import { hudRects, placeMarker, drawMarker, ARROW_HTML } from "./edge-markers.js";
import { CONFIG } from "../game/config.js";
import { tallyRows } from "../game/tally.js";
import { destructionCap } from "../game/coins.js";
import { formatTime } from "./format.js";
import { objectiveView, finalSeconds } from "./objective.js";
import { SLOT_ORDER, itemView, ITEMS } from "../game/items.js";
import { vehicleImage } from "../render/vehicles/images.js";

// The third slot is the car's own item: its icon, name and colour (the
// buttons are rebuilt from this when the car changes; style.css colours).
const SLOT_ICONS = {
  clear: { aria: "잔해 제거 아이템", svg: '<circle cx="12" cy="12" r="2.6"/><path d="M12 5.5a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13zm0 2a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9z" opacity=".75"/><path d="M12 1.5a10.5 10.5 0 1 1 0 21 10.5 10.5 0 0 1 0-21zm0 1.6a8.9 8.9 0 1 0 0 17.8 8.9 8.9 0 0 0 0-17.8z" opacity=".45"/>' },
  bomb: { aria: "폭탄 아이템", svg: '<circle cx="10.5" cy="14" r="7"/><path d="M14.8 7.6l1.9-1.9 1.6 1.6-1.9 1.9z"/><path d="M17.6 5.2c.6-1.6 2-2.4 3.6-2.2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><circle cx="21" cy="3" r="1.3"/><circle cx="8" cy="11.5" r="1.6" fill="#fff" opacity=".55"/>' },
  decoy: { aria: "미끼 차량 아이템", svg: '<path d="M3 15.5l1.4-4.2A2 2 0 0 1 6.3 10h6.4a2 2 0 0 1 1.9 1.3l1.4 4.2v3H3z" opacity=".45" transform="translate(-1.2 -4)"/><path d="M5 18.5l1.4-4.2A2 2 0 0 1 8.3 13h6.4a2 2 0 0 1 1.9 1.3l1.4 4.2v3H5z" transform="translate(2.6 -1)"/><circle cx="10.6" cy="21" r="1.6" fill="#000" opacity=".4"/><circle cx="17.6" cy="21" r="1.6" fill="#000" opacity=".4"/>' },
  giant: { aria: "거대화 아이템", svg: '<path d="M4 20l5-5M4 20v-4.5M4 20h4.5M20 4l-5 5M20 4v4.5M20 4h-4.5"/><path d="M4 20l5-5M4 20v-4.5M4 20h4.5M20 4l-5 5M20 4v4.5M20 4h-4.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><rect x="8.5" y="8.5" width="7" height="7" rx="1.4" opacity=".8"/>' },
  bulldozer: { aria: "불도저 블레이드 아이템", svg: '<path d="M2 18h9.5l1.5-3.5-1.5-3.5H2z"/><path d="M13 9h5l3 3v5h-8z" opacity=".75"/><circle cx="15.5" cy="19" r="2"/><circle cx="19.5" cy="19" r="2"/><path d="M3.2 17l2-5M6.2 17l2-5M9.2 17l1.6-4" stroke="#000" stroke-width="1.2" opacity=".55"/>' },
};
export { formatTime };
const credits = (n) => `${Math.round(n).toLocaleString("ko-KR")} 코인`;
// 10th round (mobile): the HUD is written every frame, and a DOM write of
// the value already there is not free - `hidden` or a data-* attribute set
// again is an attribute change (the element's style is recalculated), and
// textContent set again replaces the text node (the line is laid out
// again). These write only a change; what is shown is the same.
const setHidden = (el, v) => {
  if (el.hidden !== v) el.hidden = v;
};
const setData = (el, key, v) => {
  if (el.dataset[key] !== v) el.dataset[key] = v;
};
const setText = (el, v) => {
  if (el.textContent !== v) el.textContent = v;
};
// The CHAOS callout's place: under the objective card at the left, moved
// down past any of the centred panels its line would cross.
const POP_CLEAR = ["#objective", "#escape-guidance", "#notice", "#mission-banner"];
function placePop(pop) {
  const ob = document.getElementById("objective")?.getBoundingClientRect();
  let top = ob && ob.height ? Math.round(ob.bottom + 8) : null;
  if (top == null) {
    if (pop.style.top) pop.style.top = "";
    return;
  }
  const r = pop.getBoundingClientRect();
  const h = r.height || 30;
  const boxes = [];
  for (const sel of POP_CLEAR) {
    const e = document.querySelector(sel);
    if (!e || e.hidden || !e.textContent.trim() || e.classList.contains("out")) continue;
    const b = e.getBoundingClientRect();
    if (b.width > 2 && b.height > 2) boxes.push(b);
  }
  boxes.sort((a, b) => a.top - b.top);
  for (const b of boxes) if (r.left < b.right + 6 && r.right > b.left - 6 && top < b.bottom + 4 && top + h > b.top - 4) top = Math.round(b.bottom + 8);
  const t = `${top}px`;
  if (pop.style.top !== t) pop.style.top = t;
}

// CITY CHAOS: the one callout line under the score - the running combo,
// else the latest callout (CHAOS MODE: a cleared mission is the centred
// banner's, not this line's - its feed entry is skipped). 8th round: a
// warning - the DESTROYER coming or going down, the police level going up
// (feed kinds in CALLOUT_ALERTS) - shows for its CALLOUT_SECONDS even over
// a running combo, which comes back after it. In long CHAOS play the combo
// held the line about half the time, so the boss's arrival (it comes in
// out of sight) was not shown at all in 23 of 65 spawns (bots, 114 runs).
export const CALLOUT_SECONDS = 1.8;
// (9th round: a SUPPLY - the item a new police level hands out - too.)
// (11th round: the escape gate and a WANTED drop too.)
export const CALLOUT_ALERTS = Object.freeze(["destroyer", "wanted", "supply", "gate", "calm"]);
export function chaosLine(sim) {
  const c = sim.chaos;
  if (!c) return { text: "", kind: "" };
  const now = sim.elapsed, k = c.combo;
  const f = c.feed[c.feed.length - 1];
  const fresh = f && now - f.time < CALLOUT_SECONDS && !(sim.chaosRun && f.kind === "mission");
  if (fresh && CALLOUT_ALERTS.includes(f.kind)) return { text: f.text, kind: f.kind };
  if (k.count >= 2 && now <= k.until)
    // (6th round: the combo grows on screen - hot from 5, big from 10,
    // mega from 20 - and pops again with every link.)
    return { text: `${k.label} ×${k.count}`, kind: k.count >= 20 ? "big mega" : k.count >= 10 ? "big" : k.count >= 5 ? "combo hot" : "combo" };
  return fresh ? { text: f.text, kind: f.kind } : { text: "", kind: "" };
}

export class Interface {
  // bestKey: where the best score is saved (developer mode: its own).
  constructor({ bestKey = "chase-city-best" } = {}) {
    this.bestKey = bestKey;
    this.overlay = document.querySelector("#overlay");
    this.start = document.querySelector("#restart"); // (the result screen's RETRY)
    this.best = 0;
    this.elements = Object.fromEntries(
      [
        "score",
        "score-label",
        "health",
        "health-bar",
        "obj-label",
        "obj-value",
        "obj-bar",
        "obj-fill",
        "obj-time",
        "obj-time-text",
        "obj-time-fill",
        "obj-note",
        "objective",
        "eyebrow",
        "title",
        "message",
        "result-details",
        "result-time",
        "result-destroyed",
        "result-earned",
        "wallet-credits",
        "ad-actions",
        "ad-continue",
        "ad-double",
        "ad-note",
        "next-mission",
        "open-select",
        "chaos-result",
        "rush-result",
        "result-vehicle",
      ].map((id) => [id, document.getElementById(id)]),
    );
    try {
      this.best = Number(localStorage.getItem(this.bestKey)) || 0;
    } catch {}
  }
  // Item slot buttons: a tap (pointerdown, so a second finger works while
  // the first one steers) or keys 1 / 2 / 3. onUse(id) -> { ok, reason }.
  bindItems(onUse) {
    if (typeof document === "undefined") return;
    // (By slot: the third button is the car's own item, set by items().)
    this.slotIds = [...SLOT_ORDER];
    this.slotButtons = SLOT_ORDER.map((id) => document.querySelector(`#items [data-item="${id}"]`));
    this.itemButtons = Object.fromEntries(SLOT_ORDER.map((id, i) => [id, this.slotButtons[i]]));
    const fire = (slot) => {
      const id = this.slotIds[slot];
      const r = onUse(id) || {};
      const b = this.slotButtons[slot];
      if (!b) return r;
      b.classList.remove("used", "refused");
      void b.offsetWidth;
      b.classList.add(r.ok ? "used" : "refused");
      return r;
    };
    this.slotButtons.forEach((b, slot) => {
      if (!b) return;
      b.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        e.stopPropagation();
        fire(slot);
      });
      // (Keyboard / screen reader activation; pointer taps are handled above.)
      b.addEventListener("click", (e) => {
        if (e.detail === 0) fire(slot);
      });
      b.addEventListener("contextmenu", (e) => e.preventDefault());
    });
    window.addEventListener("keydown", (e) => {
      // (By the key's position, or by the character it types: keyboards
      // whose top row is not plain digits.)
      const slot = { Digit1: 0, Digit2: 1, Digit3: 2, Numpad1: 0, Numpad2: 1, Numpad3: 2 }[e.code] ?? { 1: 0, 2: 1, 3: 2 }[e.key];
      if (slot == null || e.repeat || e.ctrlKey || e.metaKey || e.altKey || !document.body.classList.contains("playing")) return;
      e.preventDefault();
      fire(slot);
    });
  }
  // The car's slots (sim.slots): the third button becomes its own item.
  setSlots(slots) {
    if (!this.slotButtons || slots.join() === this.slotIds.join()) return;
    slots.forEach((id, slot) => {
      const b = this.slotButtons[slot];
      if (!b || b.dataset.item === id) return;
      const icon = SLOT_ICONS[id];
      b.dataset.item = id;
      b.dataset.key = "";
      if (icon) {
        b.setAttribute("aria-label", icon.aria);
        b.querySelector("svg").innerHTML = icon.svg;
      }
      b.querySelector(".tag").textContent = ITEMS[id]?.label || id.toUpperCase();
      // (A timed item: the remaining-time ring and seconds.)
      if (!b.querySelector(".ring")) {
        const ring = document.createElement("i");
        ring.className = "ring";
        const left = document.createElement("em");
        left.className = "left";
        b.append(ring, left);
      }
    });
    this.slotIds = [...slots];
    this.itemButtons = Object.fromEntries(slots.map((id, i) => [id, this.slotButtons[i]]));
  }
  update(sim, escapeView = null) {
    const e = this.elements;
    // Top left: the run's score (CITY CHAOS points, else the coins won
    // this run).
    const chaos = !!sim.chaos;
    const score = chaos ? sim.chaos.score || 0 : sim.runCoins || 0;
    if (score !== this.shownScore || chaos !== this.shownChaos) {
      e.score.textContent = score.toLocaleString("en-US");
      if (chaos !== this.shownChaos) e["score-label"].textContent = chaos ? "SCORE" : "COINS";
      const box = e.score.parentElement;
      if (score > (this.shownScore ?? 0) && chaos === this.shownChaos) {
        box.classList.remove("bump");
        void box.offsetWidth;
        box.classList.add("bump");
      }
      this.shownScore = score;
      this.shownChaos = chaos;
    }
    this.objective(sim);
    // Durability gauge: green, yellow, orange, red (a slow pulse when
    // critical).
    const hp = Math.max(0, sim.health);
    const hpText = `${Math.ceil(hp)}%`;
    if (e.health.textContent !== hpText) e.health.textContent = hpText;
    e["health-bar"].style.width = `${hp}%`;
    const state = hp > 60 ? "ok" : hp > 30 ? "dmg" : hp > 10 ? "low" : "crit";
    if (state !== this.hpState) {
      this.hpState = state;
      const box = document.querySelector("#hp-box");
      if (box) box.dataset.state = state;
    }
    this.items(sim);
    // Arrest countdown: shown the moment the arrest timer runs (cordon
    // closed, or police cars holding the car stuck), whole seconds left.
    const counting = sim.started && !sim.result && sim.arrest > 0;
    const box = document.getElementById("arrest-countdown");
    if (box.hidden === counting) box.hidden = !counting;
    if (counting) {
      const left = Math.max(1, Math.ceil(CONFIG.arrestSeconds - sim.arrest - 1e-9));
      const count = document.getElementById("arrest-count");
      if (count.textContent !== String(left)) count.textContent = left;
      setText(document.getElementById("arrest-why"), sim.pin?.trapped
        ? "경찰차에 막혔습니다 · 빠져나가세요"
        : "포위됐습니다 · 열린 쪽으로 빠져나가세요");
      document.getElementById("arrest-count-bar").style.width =
        `${(1 - sim.arrest / CONFIG.arrestSeconds) * 100}%`;
    }
    this.finalCountdown(sim);
    const notice = document.querySelector("#notice");
    let note = "";
    if (sim.escape.phase === "open" && sim.elapsed - sim.escape.openedAt < 4) note = "ESCAPE ROUTE OPEN!";
    // (9th round: nothing over the result screen - a barricade warning
    // due when the run ended stayed on top of it.)
    if (sim.result) note = "";
    else if (sim.barricadeWarning) note = `${Math.max(1, Math.ceil(sim.barricadeWarning.time - sim.elapsed))}초 후 전방 도로 통제 · 다른 도로로 우회하세요`;
    else if (sim.cargo?.note && sim.elapsed - sim.cargo.note.at < 2.5) note = sim.cargo.note.text;
    else if (sim.rush?.note && sim.elapsed - sim.rush.note.at < 2.2) note = sim.rush.note.text;
    if (notice.textContent !== note) notice.textContent = note;
    const guidance = document.querySelector("#escape-guidance");
    // (Not over the result screen.)
    const wasHidden = guidance.hidden;
    setHidden(guidance, !escapeView || !!sim.result);
    if (escapeView && !sim.result) {
      // (CHAOS HIDDEN OBJECT: "?" in place of the arrow, the proximity
      // hint - or "탐색 중" - in place of the distance.)
      const hidden = !!escapeView.hidden;
      guidance.classList.toggle("hidden-hunt", hidden);
      const arrowEl = document.querySelector("#escape-arrow");
      const glyph = hidden ? "?" : "↑";
      if (arrowEl.textContent !== glyph) arrowEl.textContent = glyph;
      arrowEl.style.transform = hidden ? "" : `rotate(${escapeView.angle}deg)`;
      setText(document.querySelector("#escape-distance"), hidden
        ? escapeView.hint || "탐색 중"
        : `${Math.ceil(escapeView.distance)} m`);
      setText(document.querySelector("#escape-name"), String(escapeView.name ?? ""));
      // (Right under the mission card, whatever height it has in this
      // layout: never over it.)
      const now = performance.now();
      if (wasHidden || now - (this.guideTopAt || 0) > 250) {
        this.guideTopAt = now;
        const ob = document.getElementById("objective")?.getBoundingClientRect();
        const top = ob && ob.height ? `${Math.round(ob.bottom + 6)}px` : "";
        if (guidance.style.top !== top) guidance.style.top = top;
      }
      // (CARGO RUN: the arrow in its target's colour.)
      const col = escapeView.color != null ? "#" + escapeView.color.toString(16).padStart(6, "0") : "";
      const arrow = document.querySelector("#escape-arrow");
      if (arrow.style.color !== col) arrow.style.color = col;
    }
  }
  // COIN RUSH: 10, 9, ... 1 over the middle of the screen in the last ten
  // seconds of the clock (a pop on each new second).
  finalCountdown(sim) {
    const box = document.getElementById("final-countdown");
    if (!box) return;
    const left = finalSeconds(sim);
    if (box.hidden !== !left) box.hidden = !left;
    if (!left || box.textContent === String(left)) return;
    box.textContent = left;
    box.classList.remove("tick");
    void box.offsetWidth;
    box.classList.add("tick");
  }
  // Top centre: the mission card (objective.js decides what it says).
  objective(sim) {
    const e = this.elements, v = objectiveView(sim);
    if (!v) return;
    const set = (el, text) => {
      if (el.textContent !== text) el.textContent = text;
    };
    set(e["obj-label"], v.label);
    set(e["obj-value"], v.value);
    // (A clock: orange for its last 10 s, red for its last 5 s - the time,
    // its bar and the card's edge; objective.js timeLevel.)
    const level = v.time?.level || "";
    if ((e.objective.dataset.time || "") !== level) e.objective.dataset.time = level;
    e.objective.classList.toggle("urgent", !!v.urgent || level === "red");
    e.objective.classList.toggle("chaos-run", !!v.chaos);
    setHidden(e["obj-bar"], !v.bar);
    if (v.bar) {
      setData(e["obj-bar"], "kind", String(v.bar.kind));
      e["obj-fill"].style.width = `${(v.bar.share * 100).toFixed(1)}%`;
      if (v.bar.kind === "target" && v.bar.hits !== this.lastTargetHits) {
        if (this.lastTargetHits != null && v.bar.hits > this.lastTargetHits) {
          e["obj-bar"].classList.remove("hit");
          void e["obj-bar"].offsetWidth;
          e["obj-bar"].classList.add("hit");
        }
        this.lastTargetHits = v.bar.hits;
      }
    }
    setHidden(e["obj-time"], !v.time);
    if (v.time) {
      setHidden(e["obj-time-text"], !v.time.text);
      if (v.time.text) set(e["obj-time-text"], v.time.text);
      e["obj-time-fill"].style.width = `${(v.time.share * 100).toFixed(1)}%`;
      // (Red: a small pop on each new second, so the end is felt coming.)
      const sec = Math.ceil(v.time.left);
      if (level === "red" && sec !== this.redSecond) {
        this.redSecond = sec;
        e["obj-time"].classList.remove("tick");
        void e["obj-time"].offsetWidth;
        e["obj-time"].classList.add("tick");
      } else if (level !== "red") this.redSecond = null;
    }
    setHidden(e["obj-note"], !v.note);
    if (v.note) set(e["obj-note"], v.note);
    // (CARGO RUN: the note in the carried package's ship colour.)
    const nc = v.noteColor != null ? "#" + v.noteColor.toString(16).padStart(6, "0") : "";
    if (e["obj-note"].style.color !== nc) e["obj-note"].style.color = nc;
  }
  // Bottom centre: the three item slots (count, active time, disabled).
  items(sim) {
    if (!this.itemButtons) return;
    if (sim.slots) this.setSlots(sim.slots);
    for (const id of this.slotIds) {
      const b = this.itemButtons[id];
      if (!b) continue;
      const v = itemView(sim, id);
      const key = `${v.unlimited ? "inf" : v.count}|${v.active ? Math.ceil(v.remaining * 10) : ""}|${v.usable}`;
      if (b.dataset.key === key) continue;
      b.dataset.key = key;
      // (Development / QA unlimited items: an infinity sign.)
      b.querySelector(".qty").textContent = v.unlimited ? "\u221e" : String(v.count);
      b.classList.toggle("unlimited", v.unlimited);
      b.classList.toggle("active", v.active);
      b.classList.toggle("empty", !v.unlimited && v.count <= 0 && !v.active);
      b.setAttribute("aria-disabled", String(!v.usable));
      // (Timed: SHIELD, GIANT, BULLDOZER, DECOY; BOMB its fuse.)
      const left = b.querySelector(".left");
      if (left) {
        left.textContent = v.active ? v.remaining.toFixed(1) : "";
        b.style.setProperty("--p", v.active && v.duration ? Math.min(1, v.remaining / v.duration).toFixed(3) : "0");
      }
    }
  }
  // DECOY off screen: one marker on the screen edge (the decoy's ghost
  // MINI icon and an arrow toward it, its distance), gone when the decoy
  // is on screen or has vanished.
  decoyHud(mark) {
    if (!this.decoyEl) {
      const m = document.createElement("div");
      m.id = "decoy-mark";
      m.setAttribute("aria-hidden", "true");
      m.className = "cmark decoy";
      m.innerHTML = ARROW_HTML;
      m.hidden = true;
      document.body.append(m);
      this.decoyEl = m;
    }
    const m = this.decoyEl;
    setHidden(m, !mark);
    if (!mark) return;
    // (Shared edge markers: off the HUD, and off the chaos markers placed
    // this frame.)
    drawMarker(m, placeMarker(mark, hudRects(), [...(this.markPlaced || [])]), mark.distance, "DECOY");
  }
  // CITY CHAOS: a short combo / callout line under the score, and the
  // screen-edge markers. (Wanted level: no panel; the police show it.)
  // Built once; hidden outside CITY CHAOS.
  chaosHud(sim, marks = []) {
    const c = sim.chaos;
    document.body.classList.toggle("chaos", !!c);
    if (!this.chaosEls) {
      const pop = document.createElement("div");
      pop.id = "chaos-pop";
      pop.setAttribute("aria-live", "polite");
      const box = document.createElement("div");
      box.id = "chaos-marks";
      box.setAttribute("aria-hidden", "true");
      const chips = Array.from({ length: 4 }, () => {
        const m = document.createElement("div");
        m.className = "cmark";
        m.innerHTML = ARROW_HTML;
        box.append(m);
        return m;
      });
      // Name tags over mission targets in view.
      const tags = Array.from({ length: 3 }, () => {
        const t = document.createElement("div");
        t.className = "ctag";
        t.hidden = true;
        box.append(t);
        return t;
      });
      document.body.append(pop, box);
      this.chaosEls = { pop, box, chips, tags, popKey: "" };
    }
    const E = this.chaosEls;
    // CHAOS MODE: the centred mission start / clear banner.
    // (frameDt: real time while the game runs, from main.js; the game never
    // waits for a card.)
    if (sim.chaosRun || this.banner)
      (this.banner ||= new MissionBanner((kind) => this.onMissionCue?.(kind), (s, card) => this.onMissionPortrait?.(s, card))).update(sim, this.frameDt || 0);
    if (!c) {
      setHidden(E.pop, true);
      setHidden(E.box, true);
      return;
    }
    const now = sim.elapsed;
    const { text, kind } = chaosLine(sim);
    setHidden(E.pop, !text || !!sim.result);
    if (text && E.popKey !== text) {
      E.popKey = text;
      E.pop.textContent = text;
      E.pop.className = kind;
      E.pop.style.animation = "none";
      void E.pop.offsetWidth;
      E.pop.style.animation = "";
      E.popPlacedAt = -1;
    }
    // (Under the objective card, whatever its height - the CHAOS MODE card
    // has an extra line - and, 5th round, never over the guide panel, a
    // notice or the centred mission card: on a narrow screen the callout
    // drops below whichever of them it would cross. Checked a few times a
    // second while shown: those come and go.)
    if (text && !E.pop.hidden && (E.popPlacedAt < 0 || now - E.popPlacedAt > 0.2 || now < E.popPlacedAt)) {
      E.popPlacedAt = now;
      placePop(E.pop);
    }
    setHidden(E.box, !!sim.result);
    // Edge arrows (ui/edge-markers.js: kept off the HUD and apart, aimed
    // true), and name tags over targets in view.
    const W = innerWidth, H = innerHeight, placed = [], rects = hudRects();
    const edge = marks.filter((q) => !q.tag), tagged = marks.filter((q) => q.tag);
    E.chips.forEach((m, i) => {
      const q = edge[i];
      setHidden(m, !q);
      if (!q) return;
      m.style.setProperty("--c", q.color);
      setData(m, "kind", String(q.kind));
      drawMarker(m, placeMarker(q, rects, placed, W, H), q.distance);
    });
    // (Tags of targets close together stack instead of covering each other.)
    const tagBoxes = [];
    E.tags.forEach((t, i) => {
      const q = tagged[i];
      setHidden(t, !q);
      if (!q) return;
      t.style.setProperty("--c", q.color);
      const x = q.sx * W;
      let y = q.sy * H;
      for (let k = 0; k < 4 && tagBoxes.some((b) => Math.abs(b.x - x) < 64 && Math.abs(b.y - y) < 20); k++) y -= 22;
      tagBoxes.push({ x, y });
      t.style.left = `${x.toFixed(0)}px`;
      t.style.top = `${y.toFixed(0)}px`;
      if (t.textContent !== q.label) t.textContent = q.label;
    });
    this.markPlaced = placed;
  }
  setWallet(amount) {
    this.elements["wallet-credits"].textContent =
      Math.round(amount).toLocaleString("ko-KR");
  }
  // HUD parts that depend on the mission (set once per mission change).
  // (The map and mission names are on the briefing, not in the HUD.)
  setMissionHud(sim) {
    const def = sim.mission.definition;
    document.body.classList.toggle("no-police", !sim.policeEnabled);
    document.body.dataset.map = sim.mapId || def.mapId || "";
    this.lastTargetHits = null;
  }
  show(eyebrow, title, message, button) {
    this.overlay.hidden = false;
    this.overlay.classList.remove("chaos-res", "chaos-clear");
    document.body.classList.remove("playing");
    this.elements.eyebrow.textContent = eyebrow;
    this.elements.eyebrow.classList.toggle("long", eyebrow.length > 12);
    this.elements.title.textContent = title;
    this.elements.message.textContent = message;
    this.elements["result-details"].hidden = true;
    this.elements["ad-actions"].hidden = true;
    this.elements["next-mission"].hidden = true;
    this.elements["open-select"].hidden = true;
    this.elements["chaos-result"].hidden = true;
    this.elements["rush-result"].hidden = true;
    this.elements["result-vehicle"].hidden = true;
    this.start.textContent = button;
    this.start.focus({ preventScroll: true });
  }
  hide() {
    this.overlay.hidden = true;
    document.body.classList.add("playing");
  }
  // Result screen. `info`: { earned, hasNext, ads: { continue, double } }
  // where each ad state is "hidden", "disabled" or "ready".
  gameover(sim, info = {}) {
    const def = sim.mission.definition;
    this.resultArt(sim);
    if (def.type === "chaos") return this.chaosResult(sim, info);
    if (def.type === "chase") {
      this.best = Math.max(this.best, Math.floor(sim.elapsed));
      try {
        localStorage.setItem(this.bestKey, String(this.best));
      } catch {}
    }
    if (sim.result === "success" && def.training) {
      // Training completion: RETRY, the next lesson (below), main screen.
      this.show("TRAINING COMPLETE!", `${def.title} 완료!`, `훈련을 마쳤습니다 · 주행 시간 ${formatTime(sim.elapsed)}`, "RETRY →");
    } else if (sim.result === "success") {
      this.show(
        def.type === "chase" ? "ESCAPED!" : "MISSION COMPLETE!",
        def.type === "chase" ? "도시 탈출 성공!" : `${def.title} 성공!`,
        `${def.title} 완료 · 보상 ${sim.credits} 코인 획득`,
        "다시 도전 →",
      );
    } else {
      const titles = {
        arrested: ["BUSTED!", "경찰에게 체포됨"],
        destroyed: ["WRECKED!", "차량 파괴"],
        timeout: ["TIME OUT!", "시간 초과"],
      };
      const [eyebrow, title] = titles[sim.result] || ["FAILED", "미션 실패"];
      const why = {
        arrested: sim.pin?.trapped
          ? "경찰차에 막혀 빠져나오지 못했습니다."
          : "포위에서 빠져나오지 못했습니다.",
        destroyed: "차량 내구도가 모두 소진됐습니다.",
        timeout: "제한 시간 안에 목표를 채우지 못했습니다.",
      }[sim.result];
      const detail =
        def.type === "chase"
          ? `도주 ${formatTime(sim.elapsed)} · 최고 기록 ${formatTime(this.best)}`
          : def.id === "coinRush"
            ? `BIG COIN ${sim.mission.progress} / ${def.target}`
            : `${def.progressLabel} ${sim.mission.progress} / ${def.target}${def.unit}`;
      this.show(eyebrow, title, `${why} ${detail}`, "RESTART →");
    }
    this.showResultDetails(sim, info);
  }
  // The result's picture and colours (V2.0 art): the car driven, cleared
  // or not (art-v20.css).
  resultArt(sim) {
    this.overlay.dataset.result = sim.result === "success" ? "clear" : "fail";
    const car = document.getElementById("res-car");
    if (car) car.src = vehicleImage(sim.vehicleId, "card");
  }
  // COIN RUSH result: success or why it failed, the score, BIG COINS of
  // the five, the clear time, the car, that car's best (and a new record).
  // RETRY (a new random run, same car), vehicle select, main screen.
  rushResult(sim, info) {
    const r = info.rush, e = this.elements;
    const set = (id, v) => (document.getElementById(id).textContent = v);
    this.overlay.classList.add("chaos-res");
    e["rush-result"].hidden = false;
    set("rr-score", r.score.toLocaleString("en-US"));
    document.getElementById("rr-new").hidden = !r.newBest;
    set("rr-prev", r.previousBest > 0 ? `이전 최고 ${r.previousBest.toLocaleString("en-US")}` : "첫 기록");
    set("rr-big", `${r.bigCoins} / ${r.total}`);
    set("rr-time", r.time != null ? formatTime(r.time) : "-");
    set("rr-vehicle", r.vehicle);
    set("rr-best", r.best.toLocaleString("en-US"));
    set("rr-best-time", r.bestTime != null ? formatTime(r.bestTime) : "-");
    set("rr-coins", `+${credits(info.earned ?? sim.credits)}`);
    this.start.textContent = "RETRY →";
    e["next-mission"].hidden = true;
    e["open-select"].hidden = false;
    e["result-vehicle"].hidden = false;
    this.setAds(info.ads || {});
  }
  // CITY CHAOS result: BUSTED / WRECKED, the score (and personal best),
  // what the run did. RETRY, vehicle select, mission select.
  chaosResult(sim, info = {}) {
    const c = sim.chaos, e = this.elements;
    const busted = sim.result === "arrested";
    // (9th round: CHAOS MODE survived to the end of its clock.)
    const cleared = sim.result === "success";
    // (11th round open run: ESCAPED, or BUSTED / WRECKED keeping a share.)
    const open = !!sim.chaosRun?.open, pay = sim.chaosRun?.payout;
    const escaped = open && cleared;
    const ko = (n) => (n || 0).toLocaleString("ko-KR");
    const why = open
      ? escaped
        ? `WANTED ${"★".repeat(pay?.level || 1)} 유지 · 탈출 보상 ×${pay?.multiplier ?? 1} · 보너스 +${ko(pay?.bonus)} 코인`
        : `${busted ? (sim.pin?.trapped ? "경찰차에 막혀 빠져나오지 못했습니다." : "포위에서 빠져나오지 못했습니다.") : "차량 내구도가 모두 소진됐습니다."} 탈출 보너스 없음 · 기본 보상의 ${Math.round((pay?.share ?? 0) * 100)}%만 지급`
      : cleared
      ? `${formatTime(Math.round(sim.elapsed))} 생존 · CHAOS CLEAR 보너스 +${(sim.coinStats?.clear || 0).toLocaleString("ko-KR")} 코인`
      : busted
        ? sim.pin?.trapped ? "경찰차에 막혀 빠져나오지 못했습니다." : "포위에서 빠져나오지 못했습니다."
        : "차량 내구도가 모두 소진됐습니다.";
    this.show(escaped ? "ESCAPED!" : cleared ? "CHAOS CLEAR!" : busted ? "BUSTED!" : "WRECKED!", escaped ? "도시 탈출 성공" : cleared ? "끝까지 살아남았습니다" : busted ? "체포됨" : "차량 파괴", why, "RETRY →");
    this.overlay.classList.toggle("chaos-clear", cleared);
    e["chaos-result"].hidden = false;
    this.overlay.classList.add("chaos-res");
    const set = (id, v) => (document.getElementById(id).textContent = v);
    set("cr-score", c.score.toLocaleString("en-US"));
    const best = info.previousBest ?? 0;
    document.getElementById("cr-best").hidden = !(c.score > best);
    set("cr-prev", best > 0 ? `최고 기록 ${Math.max(best, c.score).toLocaleString("en-US")}` : "첫 기록");
    // (A CHAOS CLEAR lands on the last step of the clock: its whole length.)
    set("cr-time", formatTime(cleared ? Math.round(sim.elapsed) : sim.elapsed));
    set("cr-wanted", "★".repeat(c.maxLevel));
    set("cr-combo", c.combo.best >= 2 ? `×${c.combo.best}` : "-");
    set("cr-police", c.counts.police);
    set("cr-civilian", c.counts.civilian);
    set("cr-facilities", c.counts.facilities);
    set("cr-targets", c.counts.targets);
    set("cr-parcels", `${c.counts.parcels} · ${c.delivered || 0}`);
    // (No parcels in this CITY CHAOS build: the row is left out.)
    document.getElementById("cr-parcels").parentElement.hidden = !sim.pickups.length && !c.counts.parcels;
    // CHAOS MODE: missions done, buildings, and the personal bests on this
    // map and with this car (records kept per map and per car).
    const run = sim.chaosRun;
    for (const el of document.querySelectorAll(".cr-run")) el.hidden = !run;
    document.getElementById("cr-wanted").parentElement.querySelector("dt").textContent = run ? "최고 경찰 단계" : "최고 수배";
    for (const el of document.querySelectorAll(".cr-open")) el.hidden = !open;
    if (open) {
      document.getElementById("cr-wanted").parentElement.querySelector("dt").textContent = "최고 WANTED";
      document.getElementById("cr-time").parentElement.querySelector("dt").textContent = "플레이 시간";
      set("cr-base", pay ? (escaped ? `+${ko(pay.base)}` : `${ko(pay.base)} → +${ko(pay.kept)}`) : "-");
      set("cr-bonus", pay && escaped ? `+${ko(pay.bonus)} (×${pay.multiplier})` : "없음");
    } else document.getElementById("cr-time").parentElement.querySelector("dt").textContent = "생존 시간";
    if (run && open) {
      set("cr-wanted", "★".repeat(run.wanted.peak));
      document.getElementById("cr-missions").parentElement.hidden = true;
      set("cr-buildings", c.counts.buildings || 0);
      const b = info.chaosBest || {};
      const fmt = (r) => (r ? `${r.score.toLocaleString("en-US")} (${r.escaped ? "탈출" : r.cleared ? "CLEAR" : formatTime(r.time || 0)})` : "-");
      // (12th round: the records - best score, best combo, the highest
      // WANTED escaped at - each with NEW when this run beat it.)
      const rec = (r, isNew) => {
        if (!r) return null;
        const n = (k) => (isNew?.[k] ? " NEW" : "");
        const parts = [`${(r.score || 0).toLocaleString("en-US")}${n("score")}`];
        if (r.combo) parts.push(`콤보 ${r.combo}${n("combo")}`);
        if (r.escapeLevel) parts.push(`탈출 ${"★".repeat(r.escapeLevel)}${n("escape")}`);
        return parts.join(" · ");
      };
      const R = b.records;
      set("cr-map-best", (R && rec(R.now, R.newMap)) || fmt(b.map));
      set("cr-veh-best", (R && rec(R.vehicle, R.newVehicle)) || fmt(b.vehicle));
      const cs = sim.coinStats || {};
      set("cr-survival-coins", `+${ko(cs.survival)}`);
      const cap = destructionCap(sim);
      set("cr-destruction-coins", `+${ko(cs.destruction)}${(cs.destruction || 0) >= cap ? " (최대)" : ""}`);
      // (The two are parts of the base reward, shown in its own row: left
      // out so the screen keeps its 10th-round height on a 375 x 667 phone.)
      document.getElementById("cr-survival-coins").parentElement.hidden = true;
      document.getElementById("cr-destruction-coins").parentElement.hidden = true;
      document.getElementById("cr-targets").parentElement.hidden = true;
    } else if (run) {
      set("cr-wanted", `LV ${run.stage.index + 1}`);
      set("cr-missions", run.completed);
      // (No sub-missions in this build: the row is left out.)
      document.getElementById("cr-missions").parentElement.hidden = !run.missions && !run.completed;
      set("cr-buildings", c.counts.buildings || 0);
      const b = info.chaosBest || {};
      // (A best: its score and how the run ended - CLEAR, or how long it
      // lasted; an older record with missions keeps its count.)
      const fmt = (r) => (r ? `${r.score.toLocaleString("en-US")} (${r.cleared ? "CLEAR" : r.missions ? `${r.missions}개` : formatTime(r.time || 0)})` : "-");
      set("cr-map-best", fmt(b.map));
      set("cr-veh-best", fmt(b.vehicle));
      // (8th round: the coins for staying free and for destruction, the
      // run's two main sources; destruction shows when it hit its cap.)
      const cs = sim.coinStats || {};
      set("cr-survival-coins", `+${(cs.survival || 0).toLocaleString("ko-KR")}`);
      const cap = destructionCap(sim);
      set("cr-destruction-coins", `+${(cs.destruction || 0).toLocaleString("ko-KR")}${(cs.destruction || 0) >= cap ? " (최대)" : ""}`);
      document.getElementById("cr-targets").parentElement.hidden = true;
    } else document.getElementById("cr-targets").parentElement.hidden = false;
    set("cr-coins", `+${(info.earned ?? sim.runCoins).toLocaleString("ko-KR")}`);
    e["open-select"].hidden = false;
    e["result-vehicle"].hidden = false;
    this.setAds(info.ads || {});
  }
  showResultDetails(sim, info = {}) {
    if (sim.mission.definition.type === "chaos") return this.chaosResult(sim, info);
    if (info.rush) return this.rushResult(sim, info);
    const e = this.elements;
    e["result-details"].hidden = false;
    e["result-time"].textContent = formatTime(sim.elapsed);
    const rows = tallyRows(sim.tally);
    e["result-destroyed"].replaceChildren(
      ...(rows.length
        ? rows.map((r) => {
            const li = document.createElement("li");
            li.textContent = r.text;
            li.dataset.kind = r.kind;
            return li;
          })
        : [
            Object.assign(document.createElement("li"), {
              className: "none",
              textContent: "없음",
            }),
          ]),
    );
    e["result-earned"].textContent = `+${credits(info.earned ?? sim.credits)}` + (sim.runCoins ? ` (주행·파괴 ${sim.runCoins})` : "");
    e["next-mission"].hidden = !info.hasNext;
    e["open-select"].hidden = false;
    this.setAds(info.ads || {});
  }
  // Ad buttons: "hidden" (no ad system), "disabled" (development view of a
  // not-yet-connected placement), "ready", or "used".
  setAds({ continue: cont = "hidden", double: dbl = "hidden", note = "" }) {
    const e = this.elements;
    const apply = (button, state, readyText, usedText) => {
      button.hidden = state === "hidden";
      button.disabled = state !== "ready";
      button.dataset.state = state;
      if (state === "used") button.firstChild.textContent = usedText;
      else if (state === "disabled")
        button.firstChild.textContent = "광고 미연동 · ";
      else button.firstChild.textContent = readyText;
    };
    apply(e["ad-continue"], cont, "광고 보고 이어하기 ", "이어하기 사용함 ");
    apply(e["ad-double"], dbl, "광고 보고 보상 2배", "보상 2배 받음");
    if (dbl === "disabled")
      e["ad-double"].firstChild.textContent = "광고 미연동 · 보상 2배";
    if (cont === "disabled")
      e["ad-continue"].firstChild.textContent = "광고 미연동 · 이어하기 ";
    e["ad-actions"].hidden = cont === "hidden" && dbl === "hidden";
    e["ad-note"].textContent = note;
  }
}
