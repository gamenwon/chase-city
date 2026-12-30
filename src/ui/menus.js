// Player-facing menus (UI/UX restructure). Game flow: title (PLAY / SHOP
// placeholder / SETTINGS) -> map select -> mission select (the main
// screen, one map's modes) -> vehicle select (START) -> play -> result.
// One page at a time (this.page); every page is built once, its lists are
// re-rendered in place (no listeners or loops added per visit).
//
// Earlier notes: the main screen, the vehicle
// select page, the in-game options popup and its confirmation, and the
// hidden developer panel. Plain DOM, flat style (style.css "menus"),
// built from index.html's empty containers; main.js wires the callbacks.
//
//   main screen     title, coin balance, mission list (enabled / disabled,
//                   the current one highlighted), vehicle button, GAME START
//   vehicle page    the five cars (direct pick), a large picture of the
//                   chosen one, its figures from the vehicle config, what
//                   only it does; CONFIRM (back to the main screen) or X
//   options popup   BGM / SFX on-off (saved), restart the same map from the
//                   start (asks first), main screen (asks first), resume, X;
//                   opened from the main screen (its pause button) it shows
//                   the sound switches only
//   developer panel fullscreen, PIP, materials, FPS, weather (?dev or the
//                   ` key; never on the player's screens)
import { MISSIONS } from "../game/missions.js";
import { MAPS } from "../world/maps.js";
import { getVehicle, vehicleSpecs, PLAYER_LINEUP } from "../game/vehicles.js";
import { STANDARD_MODES, TROPHIES, CHAOS_MISSION, hasModes } from "../game/modes.js";
import { ITEMS } from "../game/items.js";
import { slotsFor } from "../game/abilities.js";

// The confirmation's words per action (main screen / restart).
export const CONFIRMS = Object.freeze({
  main: { title: "메인 화면으로 나갈까요?", text: "진행 중인 게임이 종료됩니다. 모은 코인은 저장됩니다.", ok: "나가기" },
  restart: { title: "처음부터 다시 시작할까요?", text: "같은 맵에서 처음부터 다시 시작합니다. 시간·점수·내구도·아이템이 모두 초기화됩니다. 모은 코인은 저장됩니다.", ok: "다시 시작" },
});

const $ = (id) => document.getElementById(id);
const TYPE_TAGS = { chaos: "FREE PLAY", chase: "CHASE", collect: "COLLECT", carry: "CARRY", hunt: "HUNT", stealth: "STEALTH", evade: "EVADE" };
// The five cars' class names on the cards (the cars' own names below).
export const VEHICLE_CLASS = Object.freeze({ starter: "BASIC", super: "SPEED", mini: "MINI", monster: "MONSTER", armored: "ARMORED" });
// (Keyboard focus for keyboards only: on a touch screen it draws a ring.)
const focus = (el) => !matchMedia("(pointer: coarse)").matches && el.focus({ preventScroll: true });
const thumb = (id) => `${import.meta.env.BASE_URL}vehicles/${id}.webp`;

export class Menus {
  constructor({ onMission, onMap, onMapMission, onStart, onOpenGarage, onConfirmVehicle, onCloseGarage, onResume, onExitToMain, onRestart, onSound, onControl, onBgm, vehicleRecords, shop = null, economy = null, onBuyVehicle, page = "title" }) {
    this.cb = { onMission, onMap, onMapMission, onStart, onOpenGarage, onConfirmVehicle, onCloseGarage, onResume, onExitToMain, onRestart, onSound, onControl, onBgm, vehicleRecords, onBuyVehicle };
    // Shop (title -> SHOP) and the economy (car ownership, prices, items).
    this.shop = shop;
    this.economy = economy;
    // Game flow page: "title" | "maps" | "missions" | "vehicle" | "shop".
    this.page = page;
    this.titlePage = $("title-page");
    this.mapPage = $("map-page");
    $("tp-play").addEventListener("click", () => this.go("maps"));
    $("tp-shop").addEventListener("click", () => this.go("shop"));
    $("shop-back").addEventListener("click", () => this.go("title"));
    $("tp-settings").addEventListener("click", () => this.showOptions(this.sound, "home"));
    $("map-back").addEventListener("click", () => this.go("title"));
    $("home-back").addEventListener("click", () => this.go("maps"));
    for (const b of document.querySelectorAll("[data-bgm]")) b.addEventListener("click", () => this.cb.onBgm?.(b.dataset.bgm));
    // Control mode (comparison test): A / B / C, switched at once.
    for (const b of document.querySelectorAll("[data-ctl]")) b.addEventListener("click", () => this.cb.onControl?.(b.dataset.ctl));
    this.home = $("home");
    this.garage = $("garage");
    this.options = $("options");
    this.confirmBox = $("main-confirm");
    this.dev = $("dev-panel");
    this.picked = null;
    $("start").addEventListener("click", () => this.cb.onStart());
    $("home-vehicle").addEventListener("click", () => this.cb.onOpenGarage());
    // (Back: to the mission page, or to the result screen it came from.)
    $("garage-close").addEventListener("click", () => {
      this.hideGarage();
      if (this.page === "vehicle") this.go("missions");
      this.cb.onCloseGarage?.();
    });
    // (A car not owned yet: START is its purchase, asked first.)
    $("garage-ok").addEventListener("click", () => {
      if (!this.picked) return;
      if (this.economy && !this.economy.owns(this.picked)) return this.cb.onBuyVehicle?.(this.picked);
      this.cb.onConfirmVehicle(this.picked);
    });
    this.optionsMode = "game";
    this.sound = { bgm: true, sfx: true };
    // (From the main screen X only closes; in a run it carries on.)
    $("opt-close").addEventListener("click", () => (this.optionsMode === "home" ? this.hideOptions() : this.cb.onResume()));
    $("opt-resume").addEventListener("click", () => this.cb.onResume());
    $("opt-restart").addEventListener("click", () => this.confirm(true, "restart"));
    $("opt-main").addEventListener("click", () => this.confirm(true, "main"));
    $("confirm-cancel").addEventListener("click", () => this.confirm(false));
    $("confirm-ok").addEventListener("click", () => {
      const kind = this.confirmKind;
      this.confirm(false);
      if (kind === "restart") this.cb.onRestart?.();
      else this.cb.onExitToMain();
    });
    // Main screen pause button: the sound switches (BGM / SFX).
    $("home-pause").addEventListener("click", () => this.showOptions(this.sound, "home"));
    for (const kind of ["bgm", "sfx"])
      $(`opt-${kind}`).addEventListener("click", () => this.cb.onSound(kind, $(`opt-${kind}`).getAttribute("aria-pressed") !== "true"));
    // Main stages / Training Mode: which list the main screen shows.
    this.tab = "main";
    for (const t of ["main", "training"])
      $(`tab-${t}`).addEventListener("click", () => {
        this.tab = t;
        if (this.lastHome) this.renderMissions();
      });
    $("dev-close")?.addEventListener("click", () => this.toggleDev(false));
    $("dev-open")?.addEventListener("click", () => this.toggleDev(true));
  }

  // ---- main screen ----
  // missions: [{ id, number, enabled, title?, tag?, meta? }] (main stages)
  // training: the same for Training Mode (done: cleared once)
  showHome({ missions, training = [], current, coins, vehicleId, map = null }) {
    $("home-coins").textContent = Math.round(coins).toLocaleString("ko-KR");
    this.fitHeaderSoon();
    // (The tab of the mission in play, when the screen opens.)
    if (!this.lastHome || this.lastHome.current !== current) this.tab = training.some((m) => m.id === current) ? "training" : "main";
    this.lastHome = { missions, training, current, vehicleId };
    if (map) this.map = map;
    this.setHomeVehicle(vehicleId);
    this.render();
  }
  // Go to a flow page (keeps the map / mission / car chosen).
  go(page) {
    this.page = page;
    if (this.lastHome) this.render();
  }
  render() {
    const p = this.page;
    this.titlePage.hidden = p !== "title";
    this.mapPage.hidden = p !== "maps";
    this.home.hidden = p !== "missions";
    if (this.shop) p === "shop" ? this.shop.show() : this.shop.hide();
    if (p === "title") this.renderWallet();
    document.body.classList.add("in-menu");
    if (p === "maps") this.renderMaps();
    if (p === "missions") {
      this.renderMissions();
      focus($("start"));
    }
    if (p === "vehicle") this.showGarage(this.lastHome.vehicleId);
    else if (!this.garage.hidden) this.garage.hidden = true;
    if (p === "title") focus($("tp-play"));
  }
  // Map select: each stage map with modes - progress and trophies.
  renderMaps() {
    const maps = this.lastHome.missions.filter((m) => m.kind === "map" && m.badges);
    $("map-list").replaceChildren(
      ...maps.map((m) => {
        const li = document.createElement("li");
        li.append(this.card({ ...m, current: m.map === this.map }, () => {
          this.page = "missions";
          if (m.map === this.map) this.render();
          else this.cb.onMap?.(m.map);
        }));
        return li;
      }),
    );
  }
  renderMissions() {
    const { missions: all, training, current } = this.lastHome;
    // (Main tab: the chosen map's modes and CHAOS MODE; the map itself is
    // the page heading with its progress.)
    const head = all.find((m) => m.kind === "map" && m.map === this.map);
    const main = all.filter((m) => m.map === this.map && m.kind !== "map");
    const missions = this.tab === "training" ? training : main.length ? main : all;
    $("home-map").innerHTML = head ? `${head.title}<small></small>` : "";
    if (head) $("home-map").querySelector("small").textContent = `${head.meta} · ${head.badges.filter((t) => t.earned).map((t) => t.label).join(" ") || "트로피 없음"}`;
    for (const t of ["main", "training"]) $(`tab-${t}`).setAttribute("aria-selected", String(this.tab === t));
    this.home.classList.toggle("training-tab", this.tab === "training");
    $("home-missions").replaceChildren(
      ...missions.map((m) => {
        const li = document.createElement("li");
        const isCurrent = m.current ?? m.id === current;
        // A mission: chosen, then the vehicle page.
        li.append(this.card({ ...m, current: isCurrent }, () => {
          this.page = "vehicle";
          if (isCurrent) return this.render();
          if (m.map && m.mission) this.cb.onMapMission?.(m.map, m.mission);
          else if (m.map) this.cb.onMap?.(m.map);
          else this.cb.onMission(m.id);
        }));
        return li;
      }),
    );
    this.fitHeaderSoon(true);
  }
  // 10th round (mobile): a short phone's list scrolls (style.css
  // #home-missions); the chosen card is brought into view once laid out
  // (after fitHeader, which can change the header's height). Nothing
  // moves when the whole list fits.
  showCurrentCard() {
    const list = $("home-missions");
    const cur = list?.querySelector('.hm-card[aria-current="true"]');
    if (!cur || this.home.hidden || list.scrollHeight <= list.clientHeight + 1) return;
    const c = cur.getBoundingClientRect(), l = list.getBoundingClientRect();
    if (c.bottom > l.bottom) list.scrollTop += c.bottom - l.bottom;
    else if (c.top < l.top) list.scrollTop -= l.top - c.top;
  }
  // One list card (maps, modes, training), shared by the pages.
  card(m, onPick) {
    const def = MISSIONS[m.id];
    const b = document.createElement("button");
    b.type = "button";
    b.className = "hm-card";
    b.dataset.mission = m.mission || m.id;
    if (m.map) b.dataset.map = m.map;
    if (m.kind) b.dataset.kind = m.kind;
    const title = m.title || def?.title || m.id;
    const tag = m.tag || (def ? TYPE_TAGS[def.type] || def.type.toUpperCase() : "");
    const meta = m.meta || (def ? (def.type === "chaos" ? "점수 도전 · 제한 없음" : `보상 ${def.reward.amount} 코인`) : "");
    b.innerHTML = `<span class="hm-num">${typeof m.number === "string" ? m.number : String(m.number).padStart(2, "0")}</span><span class="hm-text"><small></small><strong></strong><em></em></span>`;
    b.querySelector("small").textContent = tag;
    b.querySelector("strong").textContent = title;
    b.querySelector("em").textContent = m.enabled ? meta : m.lockedMeta || "준비 중";
    // (Map card: the trophy badges, temporary look.)
    if (m.badges?.length) {
      const row = document.createElement("span");
      row.className = "hm-trophies";
      for (const t of m.badges) {
        const i = document.createElement("i");
        i.className = `trophy ${t.id}${t.earned ? " earned" : ""}`;
        i.textContent = t.earned ? "🏆" : "·";
        i.title = `${t.label}${t.earned ? " ✓" : ""}`;
        i.dataset.trophy = t.id;
        row.append(i);
      }
      b.querySelector(".hm-text").append(row);
    }
    if (m.done) b.classList.add("done");
    if (!m.enabled) {
      b.disabled = true;
      b.setAttribute("aria-disabled", "true");
      b.classList.add("locked");
    } else {
      if (m.current) b.setAttribute("aria-current", "true");
      b.addEventListener("click", onPick);
    }
    return b;
  }
  setHomeVehicle(id) {
    const v = getVehicle(id);
    $("home-vehicle-name").textContent = v.name;
    $("home-vehicle-class").textContent = VEHICLE_CLASS[id] || "";
    $("home-vehicle-img").src = thumb(id);
  }
  setHomeCoins(coins) {
    $("home-coins").textContent = Math.round(coins).toLocaleString("ko-KR");
    this.fitHeaderSoon();
  }
  // 10th round (mobile): the main screen header inside the screen. The
  // coins and II keep their size; when II would be pushed off the right
  // edge (a narrow phone, a long balance) the logo's type steps down until
  // it is back. Where it was on screen the logo keeps its stylesheet size.
  // Re-checked when the screen opens, the balance changes, the window is
  // resized or turned, and when the web font arrives.
  fitHeader() {
    const top = this.home?.querySelector(".home-top"), brand = top?.querySelector(".home-brand"), right = top?.querySelector(".home-right");
    if (!brand || !right || this.home.hidden) return;
    brand.style.fontSize = "";
    // (The limit: the screen's edge less 4 px - or the safe area on a
    // notched phone turned sideways. The header has always used part of
    // the screen's 18 px side margin on a 390 px iPhone: that stays.)
    const pad = parseFloat(getComputedStyle(this.home).paddingRight) || 0;
    const limit = () => this.home.getBoundingClientRect().right - Math.max(4, pad - 14);
    for (let k = 0; k < 16 && right.getBoundingClientRect().right > limit() + 0.5; k++) {
      const px = parseFloat(getComputedStyle(brand).fontSize);
      if (!(px > 18)) break;
      brand.style.fontSize = `${Math.max(18, px - 2)}px`;
    }
  }
  // (showCard: the mission list was just rebuilt - not on a resize, which
  // a phone's browser bars also make, so a list the player scrolled stays.)
  fitHeaderSoon(showCard = false) {
    if (showCard) this.cardDue = true;
    if (typeof requestAnimationFrame !== "function") return;
    if (!this.fitHooked) {
      this.fitHooked = true;
      addEventListener("resize", () => this.fitHeaderSoon());
      document.fonts?.ready?.then(() => this.fitHeaderSoon());
    }
    cancelAnimationFrame(this.fitFrame);
    this.fitFrame = requestAnimationFrame(() => {
      this.fitHeader();
      if (this.cardDue) this.showCurrentCard();
      this.cardDue = false;
    });
  }
  // Title: the point balance (and a pass's games left).
  renderWallet() {
    const e = this.economy;
    if (!e) return;
    $("tp-wallet").innerHTML = "";
    $("tp-wallet").append("보유 ", Object.assign(document.createElement("b"), { textContent: `${Math.round(e.points).toLocaleString("ko-KR")}P` }), e.passLeft > 0 ? ` · 10게임 패스 남은 ${e.passLeft}게임` : "");
  }
  hideHome() {
    this.shop?.hide();
    this.home.hidden = true;
    this.titlePage.hidden = true;
    this.mapPage.hidden = true;
    if (this.garage.hidden) document.body.classList.remove("in-menu");
  }

  // ---- vehicle select page ----
  showGarage(currentId) {
    this.picked = currentId;
    const strip = $("garage-cars");
    strip.replaceChildren(
      ...PLAYER_LINEUP.map((id) => {
        const v = getVehicle(id);
        const b = document.createElement("button");
        b.type = "button";
        b.className = "gc-card";
        b.dataset.vehicle = id;
        b.setAttribute("role", "option");
        b.innerHTML = `<img alt="" width="96" height="60" decoding="async"><small></small><strong></strong>`;
        b.querySelector("img").src = thumb(id);
        b.querySelector("small").textContent = VEHICLE_CLASS[id] || "";
        b.querySelector("strong").textContent = v.name;
        if (this.economy && !this.economy.owns(id)) {
          b.classList.add("locked");
          b.appendChild(Object.assign(document.createElement("span"), { className: "gc-price", textContent: `🔒 ${(this.economy.price(id) || 0).toLocaleString("ko-KR")}P` }));
        }
        b.addEventListener("click", () => this.pickVehicle(id));
        return b;
      }),
    );
    this.pickVehicle(currentId);
    this.garage.hidden = false;
    document.body.classList.add("in-menu");
    focus($("garage-ok"));
  }
  pickVehicle(id) {
    this.picked = id;
    const v = getVehicle(id), spec = vehicleSpecs(v);
    for (const b of $("garage-cars").children) {
      const on = b.dataset.vehicle === id;
      b.classList.toggle("current", on);
      b.setAttribute("aria-selected", String(on));
    }
    $("gp-img").src = thumb(id);
    $("gp-class").textContent = VEHICLE_CLASS[id] || "";
    $("gp-name").textContent = v.name;
    $("gp-desc").textContent = spec.description;
    $("gp-stats").replaceChildren(
      ...spec.rows.map((r) => {
        const row = document.createElement("div");
        row.className = "gs-row";
        row.dataset.key = r.key;
        row.innerHTML = `<span class="gs-label"></span><span class="gs-bar">${"<b></b>".repeat(r.bar)}${"<u></u>".repeat(5 - r.bar)}</span><span class="gs-value"></span>`;
        row.querySelector(".gs-label").textContent = r.label;
        row.querySelector(".gs-value").textContent = r.value;
        return row;
      }),
    );
    $("gp-traits").replaceChildren(
      ...spec.traits.map((t) => Object.assign(document.createElement("li"), { textContent: t })),
    );
    // Its own item, and its records on the chosen map.
    const own = ITEMS[slotsFor(id)[2]];
    const e = this.economy, perGame = e ? (e.passLeft > 0 ? e.config.pass.perGame.exclusive : e.config.freePerGame.exclusive) : 3;
    $("gp-item").textContent = own ? `전용 아이템 · ${own.label}${own.duration ? ` (${own.duration}초)` : ""} · 게임당 ${perGame}개${e?.stock("exclusive") ? ` + 구매분 ${e.stock("exclusive")}` : ""}` : "";
    // Ownership: START, or the price to buy it.
    const owned = !e || e.owns(id);
    $("garage-ok").innerHTML = owned ? "출발 <span>→</span>" : `구매 ${(e.price(id) || 0).toLocaleString("ko-KR")}P`;
    $("garage-ok").dataset.owned = String(owned);
    $("gp-records").replaceChildren(
      ...(this.cb.vehicleRecords?.(id) || []).map((r) => {
        const li = document.createElement("li");
        li.className = r.done ? "done" : "";
        li.innerHTML = "<span></span> <b></b>";
        li.firstChild.textContent = r.label;
        li.lastChild.textContent = r.value;
        return li;
      }),
    );
  }
  hideGarage() {
    this.garage.hidden = true;
    if (this.home.hidden) document.body.classList.remove("in-menu");
  }

  // ---- in-game options popup ----
  // mode "game" (paused run: everything) or "home" (main screen: sound only)
  showOptions(sound, mode = "game") {
    this.optionsMode = mode;
    this.setSound(sound);
    this.confirm(false);
    this.options.classList.toggle("home-mode", mode === "home");
    $("opt-title").textContent = mode === "home" ? "사운드" : "옵션";
    $("opt-close").setAttribute("aria-label", mode === "home" ? "닫기" : "닫기 (게임 계속)");
    this.options.hidden = false;
    focus($(mode === "home" ? "opt-bgm" : "opt-resume"));
  }
  hideOptions() {
    this.confirm(false);
    this.options.hidden = true;
    if (this.optionsMode === "home") focus($("home-pause"));
    this.optionsMode = "game";
    this.options.classList.remove("home-mode");
  }
  // BGM test: the chosen track pressed; busy while it is being made.
  setBgm(track, playing) {
    for (const b of document.querySelectorAll("[data-bgm]")) {
      b.setAttribute("aria-pressed", String(b.dataset.bgm === track));
      b.setAttribute("aria-busy", String(b.dataset.bgm === track && playing !== track));
    }
  }
  setControl(mode) {
    for (const b of document.querySelectorAll("[data-ctl]")) b.setAttribute("aria-pressed", String(b.dataset.ctl === mode));
  }
  setSound({ bgm, sfx }) {
    this.sound = { bgm, sfx };
    for (const [kind, on] of [["bgm", bgm], ["sfx", sfx]]) {
      const b = $(`opt-${kind}`);
      b.setAttribute("aria-pressed", String(on));
      b.querySelector("b").textContent = on ? "ON" : "OFF";
    }
  }
  confirm(open, kind = "main") {
    if (open) {
      const c = CONFIRMS[kind];
      this.confirmKind = kind;
      $("confirm-title").textContent = c.title;
      $("confirm-text").textContent = c.text;
      $("confirm-ok").textContent = c.ok;
    } else this.confirmKind = null;
    this.confirmBox.hidden = !open;
    this.options.classList.toggle("confirming", open);
    if (open) focus($("confirm-cancel"));
  }

  // ---- developer panel ----
  toggleDev(open = this.dev.hidden) {
    this.dev.hidden = !open;
  }
}

// Training Mode entries: the lessons in order, each marked once cleared
// (all always open: optional, replayable).
export function trainingMissions(order, record = () => null) {
  return order.map((id, i) => {
    const def = MISSIONS[id], done = (record(id)?.clears || 0) > 0;
    const rules = def.rules.police ? "경찰 추격" : def.type === "hunt" ? "타깃 추격" : def.type === "drive" ? "기본 조작 · 화살표 따라가기" : "경찰·시간 제한 없음";
    return { id, number: i + 1, enabled: true, done, tag: `LESSON ${i + 1}`, meta: done ? `완료 · ${rules}` : `${rules} · 첫 완료 ${def.reward.amount} 코인` };
  });
}

// The main screen's main-stage cards (map management). A map with the
// shared modes (modes.js MODE_MAPS): its header (trophies, progress), the
// four STANDARD modes, then CHAOS MODE - locked until GOLD (all four
// cleared there), with the progress shown (2/4). Other main-stage maps
// (DESERT MINE, announced ones): CITY CHAOS and their own missions, as
// before. `current`: { map, mission } of the run on screen.
//   status(mapId)        progress.standardStatus
//   chaosBest(mapId)     the map's CHAOS MODE best (or null)
export function homeMaps(current = null, { status = () => null, chaosBest = () => null } = {}, maps = MAPS, missions = MISSIONS) {
  const cur = typeof current === "string" ? { map: current, mission: null } : current || {};
  return Object.values(maps)
    .filter((m) => m.stage)
    .flatMap((m) => {
      const num = (m.slot || "").replace(/^MAP\s*/, "");
      if (m.ready && hasModes(m.id)) {
        const st = status(m.id) || { distinct: 0, total: 4, pairs: 0, pairsTotal: 20, cleared: {}, trophies: TROPHIES.map((t) => ({ id: t.id, label: t.label, earned: false })), chaosUnlocked: false };
        const top = [...st.trophies].reverse().find((t) => t.earned);
        const header = {
          id: `map:${m.id}`,
          map: m.id,
          kind: "map",
          number: num,
          enabled: true,
          title: m.name,
          tag: `${m.slot}${top ? ` · ${top.label}` : ""}`,
          meta: `스탠다드 ${st.distinct}/${st.total} · 마스터리 ${st.pairs}/${st.pairsTotal}`,
          badges: st.trophies,
          current: false,
        };
        const modes = STANDARD_MODES.map((md, k) => {
          const d = missions[md.mission];
          const cars = st.cleared?.[md.mode] || [];
          return {
            id: `${m.id}:${md.mission}`,
            mission: md.mission,
            map: m.id,
            kind: "mode",
            number: `${num}-${String.fromCharCode(65 + k)}`,
            enabled: true,
            done: cars.length > 0,
            title: md.label,
            tag: `${m.slot} · ${md.label}`,
            meta: `${cars.length ? `✔ 클리어 (${cars.length}/${PLAYER_LINEUP.length}대)` : "미클리어"} · ${d.timeLimit ? `${d.timeLimit}초` : "시간 제한 없음"}`,
            current: cur.map === m.id && cur.mission === md.mission,
          };
        });
        const best = chaosBest(m.id);
        const chaos = {
          id: `${m.id}:${CHAOS_MISSION}`,
          mission: CHAOS_MISSION,
          map: m.id,
          kind: "chaos",
          number: `${num}-X`,
          enabled: !!st.chaosUnlocked,
          title: "CHAOS MODE",
          tag: `${m.slot} · ${st.chaosUnlocked ? "UNLOCKED" : "LOCKED"}`,
          meta: best ? `최고 ${best.score.toLocaleString("en-US")} · ${best.cleared ? "CLEAR" : best.missions ? `미션 ${best.missions}개` : `${best.time || 0}초 생존`}` : "90초 생존 · 파괴 · 콤보 기록 도전",
          lockedMeta: `🔒 4종 미션 클리어 시 해금 · ${st.distinct}/${st.total}`,
          current: cur.map === m.id && cur.mission === CHAOS_MISSION,
        };
        return [header, ...modes, chaos];
      }
      const card = {
        id: `map:${m.id}`,
        map: m.id,
        kind: "map",
        number: num,
        enabled: !!m.ready,
        title: m.name,
        tag: `${m.slot} · CITY CHAOS`,
        meta: m.ready ? m.tagline || "점수 도전" : "준비 중",
        current: m.id === cur.map && (!cur.mission || cur.mission === "cityChaos"),
      };
      // The map's own missions under it (timed, police and boss).
      const own = Object.values(missions)
        .filter((d) => d.mapMission && d.mapId === m.id && m.ready)
        .map((d, k) => ({ id: d.id, number: `${num}-${String.fromCharCode(65 + k)}`, enabled: true, tag: `${m.slot} · MISSION`, meta: `${d.timeLimit}초 · 보상 ${d.reward.amount} 코인` }));
      return [card, ...own];
    });
}

// The main screen's mission entries: the catalog's missions (enabled), then
// the maps that are announced but not built yet (shown, never selectable).
export function homeMissions(order, maps = MAPS) {
  const list = order.map((id, i) => ({ id, number: i + 1, enabled: true }));
  for (const m of Object.values(maps))
    if (!m.ready) list.push({ id: `map:${m.id}`, number: list.length + 1, enabled: false, title: m.name, tag: m.label });
  return list;
}
