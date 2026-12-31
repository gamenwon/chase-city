// Player-facing menus. Game flow: title (PLAY / CAR / SHOP / PRACTICE) ->
// map select -> mission select (one map's modes, the car, START) -> play ->
// result. One page at a time (this.page); every page is built once, its
// lists are re-rendered in place (no listeners or loops added per visit).
// Plain DOM; look: art-v20.css and icons.js (V2.0 art). The pictures are
// rendered offline from the game's own models (scripts/art.cjs), so no
// menu holds a second WebGL renderer.
//
//   title           coins, settings (sound), PLAY, CAR, SHOP, PRACTICE (free
//                   driving, no page of its own)
//   map page        a card per map: picture, progress, trophies; SELECT MAP
//   mission page    (#home) the map's modes - a tap chooses, START plays -
//                   and the car (arrows change it, a tap opens its page).
//                   A mode still locked is chosen the same way: START is
//                   then its licence exam (game/license.js)
//   car page        (#garage) the five cars, the main figures from the vehicle
//                   config, what only it does, its licence. SELECT (from the
//                   title / mission page) saves the car and goes back; from
//                   a result or NEXT it is START; not owned: BUY
//   licence page    (ui/license.js) over the car page, for that car
//   options popup   BGM / SFX on-off (saved), resume, restart (asks first),
//                   main screen (asks first), X; opened from a menu it
//                   shows the sound switches only
//   developer panel fullscreen, PIP, materials, FPS, weather (?dev or the
//                   ` key; never on the player's screens)
import { MISSIONS } from "../game/missions.js";
import { MAPS } from "../world/maps.js";
import { getVehicle, vehicleSpecs, PLAYER_LINEUP } from "../game/vehicles.js";
import { STANDARD_MODES, TROPHIES, CHAOS_MISSION, hasModes } from "../game/modes.js";
import { ITEMS } from "../game/items.js";
import { slotsFor } from "../game/abilities.js";
import { icon, fillIcons } from "./icons.js";

// The confirmation's words per action (main screen / restart).
export const CONFIRMS = Object.freeze({
  main: { title: "메인 화면으로 나갈까요?", text: "진행 중인 게임이 종료됩니다. 모은 코인은 저장됩니다.", ok: "나가기" },
  practice: { title: "연습을 그만할까요?", text: "이전 화면으로 돌아갑니다. 언제든 바로 다시 시작할 수 있습니다.", ok: "그만하기" },
  restart: { title: "처음부터 다시 시작할까요?", text: "같은 맵에서 처음부터 다시 시작합니다. 시간·점수·내구도·아이템이 모두 초기화됩니다. 모은 코인은 저장됩니다.", ok: "다시 시작" },
});

const $ = (id) => document.getElementById(id);
const TYPE_TAGS = { chaos: "FREE PLAY", chase: "CHASE", collect: "COLLECT", carry: "CARRY", hunt: "HUNT", stealth: "STEALTH", evade: "EVADE" };
// The five cars' display names (their Korean names come from vehicles.js).
export const VEHICLE_CLASS = Object.freeze({ starter: "COUPE", super: "SUPER", mini: "MINI", monster: "MONSTER", armored: "ARMORED" });
// (The V2.0 armored truck has wheels, not tracks: its line on the page.)
const VEHICLE_LINE = { armored: "무겁고 단단한 장갑차. 느리지만 무엇이든 밀어낸다." };
// The figures on the car page: order and English labels.
const STAT_ROWS = [["speed", "SPEED"], ["steer", "HANDLING"], ["durability", "DURABILITY"], ["destroy", "POWER"]];
// A mode's icon and one line of what to do.
const MODE_ART = {
  coinRush: ["coins", "빅 코인을 모두 모아라"],
  cargoRun: ["box", "화물을 싣고 배송하라"],
  survival60: ["police", "경찰을 따돌리고 탈출하라"],
  targetHunt: ["target", "타깃 차량을 파괴하라"],
  chaosMode: ["chaos", "90초를 버티며 모두 부숴라"],
};
const MAP_TITLE = { downtown: "DOWNTOWN", port: "PORT" };
const MAP_ART = new Set(["downtown", "port"]);
const num = (n) => Math.round(n).toLocaleString("ko-KR");
// (Keyboard focus for keyboards only: on a touch screen it draws a ring.)
const focus = (el) => !matchMedia("(pointer: coarse)").matches && el.focus({ preventScroll: true });
const thumb = (id) => `${import.meta.env.BASE_URL}vehicles/${id}.webp`;
// A licence button's words: the picture, LICENSE, its state.
export const LICENSE_STATE = Object.freeze({ locked: "잠금", none: "미취득", open: "미취득", earned: "취득 완료" });
const licenseLabel = (state) => `${icon(state === "locked" ? "lock" : "license")}<span>LICENSE<small data-state="${state}">${LICENSE_STATE[state] || ""}</small></span>`;
const menuArt = (name) => `${import.meta.env.BASE_URL}menu/${name}.webp`;

export class Menus {
  constructor({ onMission, onMap, onMapMission, onStart, onOpenGarage, onConfirmVehicle, onSelectVehicle, onCloseGarage, onResume, onExitToMain, onRestart, onSound, onControl, onBgm, onPractice, onCarLicense, onModeLicense, carLicence, shop = null, economy = null, onBuyVehicle, page = "title" }) {
    this.cb = { onMission, onMap, onMapMission, onStart, onOpenGarage, onConfirmVehicle, onSelectVehicle, onCloseGarage, onResume, onExitToMain, onRestart, onSound, onControl, onBgm, onPractice, onCarLicense, onModeLicense, carLicence, onBuyVehicle };
    // Shop (title -> SHOP) and the economy (car ownership, prices, items).
    this.shop = shop;
    this.economy = economy;
    // Game flow page: "title" | "maps" | "missions" | "vehicle" | "shop".
    this.page = page;
    this.titlePage = $("title-page");
    this.mapPage = $("map-page");
    $("tp-play").addEventListener("click", () => this.go("maps"));
    $("tp-shop").addEventListener("click", () => this.go("shop"));
    $("tp-car").addEventListener("click", () => this.cb.onOpenGarage());
    $("tp-practice").addEventListener("click", () => this.cb.onPractice?.());
    $("map-ok").addEventListener("click", () => this.enterMap());
    fillIcons();
    // (Back: the title, or the car it was opened from - short of coins.)
    $("shop-back").addEventListener("click", () => (this.shopFrom ? this.closeCarShop() : this.go("title")));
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
    // (START with the car on the page: another one than last time is saved
    // first; one not owned yet is its purchase.)
    $("start").addEventListener("click", () => {
      const id = this.carId;
      if (this.exam && (!this.economy || this.economy.owns(id))) return this.cb.onModeLicense?.(this.exam, id);
      if (!id || id === this.lastHome?.vehicleId) return this.cb.onStart();
      if (this.economy && !this.economy.owns(id)) return this.cb.onBuyVehicle?.(id);
      this.cb.onConfirmVehicle(id);
    });
    for (const [btn, step] of [["home-prev", -1], ["home-next", 1]]) $(btn).addEventListener("click", () => this.setHomeVehicle(this.nextCar(this.carId, step)));
    for (const [btn, step] of [["gp-prev", -1], ["gp-next", 1]]) $(btn).addEventListener("click", () => this.pickVehicle(this.nextCar(this.picked, step)));
    // (A mode already open: its exam again.)
    $("home-license").addEventListener("click", () => {
      const m = this.modeOnPage();
      if (m) this.cb.onModeLicense?.(m.mission, this.economy && !this.economy.owns(this.carId) ? this.lastHome.vehicleId : this.carId);
    });
    $("garage-license").addEventListener("click", () => this.cb.onCarLicense?.(this.picked));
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
      if (this.garageMode === "start") return this.cb.onConfirmVehicle(this.picked);
      this.hideGarage();
      this.cb.onSelectVehicle?.(this.picked);
    });
    this.optionsMode = "game";
    this.sound = { bgm: true, sfx: true };
    // (From the main screen X only closes; in a run it carries on.)
    $("opt-close").addEventListener("click", () => (this.optionsMode === "home" ? this.hideOptions() : this.cb.onResume()));
    $("opt-resume").addEventListener("click", () => this.cb.onResume());
    $("opt-restart").addEventListener("click", () => this.confirm(true, "restart"));
    $("opt-main").addEventListener("click", () => this.confirm(true, this.practice ? "practice" : "main"));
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
    // The mode still locked that is chosen on the mission page (its exam),
    // or null; whether the run in play is a practice (its EXIT's words).
    this.exam = null;
    this.practice = false;
    // The car whose page opened the shop (short of coins), or null.
    this.shopFrom = null;
    $("dev-close")?.addEventListener("click", () => this.toggleDev(false));
    $("dev-open")?.addEventListener("click", () => this.toggleDev(true));
  }

  // ---- main screen ----
  // missions: [{ id, number, enabled, title?, tag?, meta? }] (main stages)
  // (exam: the locked mode chosen again, e.g. after leaving its exam.)
  showHome({ missions, current, coins, vehicleId, map = null, exam = null }) {
    this.setHomeCoins(coins);
    this.exam = exam;
    this.lastHome = { missions, current, vehicleId };
    if (map) this.map = map;
    // (The car being browsed stays while the mission is changed.)
    this.setHomeVehicle(this.keepCar || vehicleId);
    this.keepCar = null;
    this.render();
  }
  // Go to a flow page (keeps the map / mission / car chosen).
  go(page) {
    this.page = page;
    if (this.lastHome) this.render();
  }
  render() {
    const p = this.page;
    this.garageMode = p === "vehicle" ? "start" : "select";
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
  // Map select: each stage map with modes - picture, progress, trophies. A
  // tap chooses (the chosen one again, or SELECT MAP: goes in).
  renderMaps() {
    const maps = this.lastHome.missions.filter((m) => m.kind === "map" && m.badges);
    this.mapPick = this.map;
    $("map-list").replaceChildren(
      ...maps.map((m) => {
        const li = document.createElement("li"), b = document.createElement("button");
        b.type = "button";
        b.className = "map-card";
        b.dataset.map = m.map;
        const { done, total } = progressOf(this.lastHome.missions, m.map);
        b.innerHTML = `<span class="mc-text"><strong></strong><small></small><span class="mc-prog">PROGRESS <b>${done}/${total}</b></span></span><span class="mc-trophies"></span>`;
        if (MAP_ART.has(m.map)) b.insertAdjacentHTML("afterbegin", `<img src="${menuArt(`map-${m.map}`)}" alt="" width="960" height="640" decoding="async">`);
        b.querySelector("strong").textContent = MAP_TITLE[m.map] || m.title;
        b.querySelector("small").textContent = m.title;
        b.querySelector(".mc-trophies").append(...this.trophies(m.badges));
        b.addEventListener("click", () => {
          if (this.mapPick === m.map) return this.enterMap();
          this.mapPick = m.map;
          this.markMap();
        });
        li.append(b);
        return li;
      }),
    );
    this.markMap();
  }
  markMap() {
    for (const b of $("map-list").querySelectorAll(".map-card")) b.dataset.map === this.mapPick ? b.setAttribute("aria-current", "true") : b.removeAttribute("aria-current");
  }
  enterMap() {
    this.page = "missions";
    this.exam = null;
    const map = this.mapPick || this.map;
    // (No mode of the map in play: it is entered anew.)
    if (map === this.map && this.lastHome.missions.some((m) => m.map === map && m.current)) this.render();
    else this.cb.onMap?.(map);
  }
  trophies(badges) {
    return badges.map((t) => {
      const i = document.createElement("i");
      i.className = `trophy ${t.id}${t.earned ? " earned" : ""}`;
      i.innerHTML = icon("trophy");
      i.title = `${t.label}${t.earned ? " ✓" : ""}`;
      i.dataset.trophy = t.id;
      return i;
    });
  }
  renderMissions() {
    const { missions: all, current } = this.lastHome;
    // (The chosen map's modes and CHAOS MODE under the map's picture and
    // progress.)
    const head = all.find((m) => m.kind === "map" && m.map === this.map);
    const main = all.filter((m) => m.map === this.map && m.kind !== "map");
    const missions = main.length ? main : all;
    const top = $("home-map");
    top.innerHTML = `<h2></h2><small></small><span class="ms-trophies"></span>`;
    top.querySelector("h2").textContent = MAP_TITLE[this.map] || head?.title || "MISSION";
    top.querySelector("small").textContent = head?.title || "";
    if (head) {
      const { done, total } = progressOf(all, this.map);
      top.querySelector(".ms-trophies").append(...this.trophies(head.badges || []));
      if (MAP_ART.has(this.map)) top.insertAdjacentHTML("beforeend", `<img src="${menuArt(`map-${this.map}-wide`)}" alt="" width="1280" height="340" decoding="async">`);
      if (head.badges) top.insertAdjacentHTML("beforeend", `<span class="ms-prog">PROGRESS <b>${done}/${total}</b><i>${"<b></b>".repeat(done)}${"<u></u>".repeat(Math.max(0, total - done))}</i></span>`);
    }
    $("home-missions").replaceChildren(
      ...missions.map((m) => {
        const li = document.createElement("li");
        const isCurrent = this.exam ? m.mission === this.exam : m.current ?? m.id === current;
        // A mission: chosen (START plays it with the car on the page).
        li.append(this.card({ ...m, current: isCurrent }, () => {
          if (isCurrent) return;
          // (Still locked: its exam is what START does; nothing is rebuilt.)
          if (m.locked) {
            this.exam = m.mission;
            return this.renderMissions();
          }
          // (Back from an exam's card to the mode in play.)
          if (this.exam && m.current) {
            this.exam = null;
            return this.renderMissions();
          }
          this.keepCar = this.carId;
          if (m.map && m.mission) this.cb.onMapMission?.(m.map, m.mission);
          else if (m.map) this.cb.onMap?.(m.map);
          else this.cb.onMission(m.id);
        }));
        return li;
      }),
    );
    this.renderStart();
    this.fitHeaderSoon(true);
  }
  modeOnPage() {
    return this.lastHome?.missions.find((m) => m.kind === "mode" && m.map === this.map && (this.exam ? m.mission === this.exam : m.current)) || null;
  }
  // START (or the exam of a locked mode), and the exam again for an open one.
  renderStart() {
    const m = this.modeOnPage(), b = $("home-license");
    this.goLabel($("start"), this.carId, this.exam ? `${icon("license")}LICENSE` : "START");
    b.hidden = !!this.exam || !m;
    if (!b.hidden) b.innerHTML = licenseLabel(m.licence);
    $("start").parentElement.classList.toggle("one", b.hidden);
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
  // One list card (maps, modes), shared by the pages.
  card(m, onPick) {
    const def = MISSIONS[m.id];
    const b = document.createElement("button");
    b.type = "button";
    b.className = "hm-card";
    b.dataset.mission = m.mission || m.id;
    if (m.map) b.dataset.map = m.map;
    if (m.kind) b.dataset.kind = m.kind;
    const art = MODE_ART[b.dataset.mission];
    const meta = m.meta || (def ? (def.type === "chaos" ? "점수 도전 · 제한 없음" : `보상 ${def.reward.amount} 코인`) : "");
    b.innerHTML = `<span class="hm-num">${icon(!m.enabled || m.locked ? "lock" : art?.[0] || (m.kind === "map" ? "chaos" : "target"))}</span><span class="hm-text"><strong></strong><em></em></span><span class="hm-time"></span>`;
    b.querySelector("strong").textContent = m.title || def?.title || m.id;
    b.querySelector("em").textContent = m.locked ? m.lockedMeta : m.enabled ? art?.[1] || meta : (m.lockedMeta || "준비 중").replace("🔒 ", "");
    b.title = m.enabled ? meta : "";
    const limit = !m.locked && MISSIONS[b.dataset.mission]?.timeLimit;
    if (limit) b.querySelector(".hm-time").innerHTML = `${limit}<i>초</i>`;
    if (m.done) {
      b.classList.add("done");
      b.querySelector(".hm-time").insertAdjacentHTML("beforebegin", `<span class="hm-done" title="클리어">${icon("check")}</span>`);
    }
    if (m.locked) b.classList.add("exam");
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
  // The mission page's car (browsing: saved by START or SELECT only).
  setHomeVehicle(id) {
    this.carId = id;
    const v = getVehicle(id), owned = !this.economy || this.economy.owns(id);
    $("home-vehicle-name").textContent = v.name;
    $("home-vehicle-class").textContent = VEHICLE_CLASS[id] || v.name;
    $("home-vehicle-img").src = thumb(id);
    $("home-vehicle").classList.toggle("locked", !owned);
    $("home-dots").replaceChildren(...PLAYER_LINEUP.map((c) => Object.assign(document.createElement("i"), { className: c === id ? "on" : "" })));
    if (this.lastHome) this.renderStart();
  }
  nextCar(id, step) {
    const n = PLAYER_LINEUP.length;
    return PLAYER_LINEUP[(Math.max(0, PLAYER_LINEUP.indexOf(id)) + step + n) % n];
  }
  // A large button's words: what it does, or the price of a car not owned.
  // A practice run is in play: EXIT goes back to where it was started.
  setPractice(on) {
    this.practice = on;
    $("opt-main").querySelector("small").textContent = on ? "이전 화면으로" : "메인 화면으로";
  }
  goLabel(b, id, text) {
    const owned = !this.economy || this.economy.owns(id);
    b.innerHTML = owned ? text : `${icon("cart")}BUY ${num(this.economy.price(id) || 0)}`;
    b.dataset.owned = String(owned);
  }
  setHomeCoins(coins) {
    for (const id of ["home-coins", "tp-coins", "map-coins", "garage-coins"]) $(id).textContent = num(coins);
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
    // (The limit: the page's own right margin. The logo gives way: what
    // would still not fit at 18 px is cut off it, never off the buttons.)
    const pad = parseFloat(getComputedStyle(this.home).paddingRight) || 0;
    const tight = () => brand.scrollWidth > brand.clientWidth + 1 || right.getBoundingClientRect().right > this.home.getBoundingClientRect().right - pad + 0.5;
    for (let k = 0; k < 16 && tight(); k++) {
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
  // Title: the balance, and a pass's games left.
  renderWallet() {
    const e = this.economy;
    if (!e) return;
    $("tp-coins").textContent = num(e.points);
    $("tp-wallet").textContent = e.passLeft > 0 ? `10게임 패스 · 남은 ${e.passLeft}게임` : "";
  }
  hideHome() {
    this.shop?.hide();
    this.home.hidden = true;
    this.titlePage.hidden = true;
    this.mapPage.hidden = true;
    this.leaveMenus();
  }
  // (Pages hidden: the run's own notices show again once none is up.)
  leaveMenus() {
    if ([this.titlePage, this.mapPage, this.home, this.garage, this.shop?.page, $("license-page")].every((e) => !e || e.hidden)) document.body.classList.remove("in-menu");
  }

  // ---- vehicle select page ----
  // (Over the result screen, or as the flow's own page: its button starts
  // the game; over the title or the mission page it only selects.)
  showGarage(currentId) {
    const over = !this.titlePage.hidden || !this.home.hidden;
    this.garageMode = over ? "select" : "start";
    if (!this.home.hidden && this.garage.hidden && this.carId) currentId = this.carId;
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
        b.innerHTML = `<img alt="" width="480" height="300" decoding="async"><strong></strong>`;
        b.querySelector("img").src = thumb(id);
        b.querySelector("strong").textContent = VEHICLE_CLASS[id] || v.name;
        b.setAttribute("aria-label", v.name);
        if (this.economy && !this.economy.owns(id)) {
          b.classList.add("locked");
          b.insertAdjacentHTML("beforeend", `<span class="gc-lock">${icon("lock")}</span>`);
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
    const e = this.economy, owned = !e || e.owns(id), current = id === this.lastHome?.vehicleId;
    $("gp-img").src = menuArt(`car-${id}`);
    $("gp-class").textContent = VEHICLE_CLASS[id] || v.name;
    $("gp-name").textContent = v.name;
    $("gp-desc").textContent = VEHICLE_LINE[id] || spec.description;
    $("gp-stats").replaceChildren(
      ...STAT_ROWS.map(([key, en]) => [spec.rows.find((r) => r.key === key), en])
        .filter(([r]) => r)
        .map(([r, en]) => {
          const row = document.createElement("div");
          row.className = "gs-row main";
          row.dataset.key = r.key;
          row.innerHTML = `<span class="gs-label" data-en="${en}"></span><span class="gs-bar">${"<b></b>".repeat(r.bar)}${"<u></u>".repeat(5 - r.bar)}</span><span class="gs-value"></span>`;
          row.querySelector(".gs-label").textContent = r.label;
          row.querySelector(".gs-value").textContent = r.value;
          return row;
        }),
    );
    $("gp-traits").replaceChildren(
      ...spec.traits.map((t) => Object.assign(document.createElement("li"), { textContent: t })),
    );
    // Its own item.
    const own = ITEMS[slotsFor(id)[2]];
    const perGame = e ? (e.passLeft > 0 ? e.config.pass.perGame.exclusive : e.config.freePerGame.exclusive) : 3;
    $("gp-item").textContent = own ? `전용 아이템 · ${own.label}${own.duration ? ` (${own.duration}초)` : ""} · 게임당 ${perGame}개${e?.stock("exclusive") ? ` + 구매분 ${e.stock("exclusive")}` : ""}` : "";
    // Ownership: SELECT / SELECTED (the car in use) / START, or the price.
    this.goLabel($("garage-ok"), id, this.garageMode === "start" ? "START" : current ? "SELECTED" : "SELECT");
    $("garage-ok").classList.toggle("current", owned && current && this.garageMode === "select");
    // Its licence: not owned yet (locked), not earned, earned.
    const lic = this.cb.carLicence?.(id) || "none", b = $("garage-license");
    b.innerHTML = licenseLabel(lic);
    b.disabled = lic === "locked";
  }
  // Short of coins on a car's page: the shop over it, and back to that car.
  openCarShop(id) {
    this.shopFrom = id;
    this.garage.hidden = true;
    this.shop.show();
  }
  closeCarShop() {
    const id = this.shopFrom;
    this.shopFrom = null;
    this.shop.hide();
    this.garage.hidden = false;
    this.pickVehicle(id);
  }
  // A car just bought (main.js): the page it was bought on, up to date.
  bought(id) {
    if (!this.garage.hidden) this.reopenGarage(id);
    else this.setHomeVehicle(id);
  }
  // The car page on this car (whatever car the page under it shows).
  reopenGarage(id) {
    this.showGarage(id);
    this.pickVehicle(id);
  }
  hideGarage() {
    this.garage.hidden = true;
    this.leaveMenus();
  }

  // ---- in-game options popup ----
  // mode "game" (paused run: everything) or "home" (main screen: sound only)
  showOptions(sound, mode = "game") {
    this.optionsMode = mode;
    this.setSound(sound);
    this.confirm(false);
    this.options.classList.toggle("home-mode", mode === "home");
    $("opt-en").textContent = mode === "home" ? "SOUND" : "PAUSED";
    $("opt-title").textContent = mode === "home" ? "사운드" : "옵션";
    $("opt-close").setAttribute("aria-label", mode === "home" ? "닫기" : "닫기 (게임 계속)");
    this.options.hidden = false;
    focus($(mode === "home" ? "opt-bgm" : "opt-resume"));
  }
  hideOptions() {
    this.confirm(false);
    this.options.hidden = true;
    if (this.optionsMode === "home") focus($(this.page === "title" ? "tp-settings" : "home-pause"));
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

// How many of a map's standard modes are cleared (its cards' done marks).
function progressOf(missions, map) {
  const modes = missions.filter((m) => m.map === map && m.kind === "mode");
  return { done: modes.filter((m) => m.done).length, total: modes.length };
}

// The main screen's main-stage cards (map management). A map with the
// shared modes (modes.js MODE_MAPS): its header (trophies, progress), the
// four STANDARD modes (each locked until its licence, account-wide), then
// CHAOS MODE, always open. Other main-stage maps
// (DESERT MINE, announced ones): CITY CHAOS and their own missions, as
// before. `current`: { map, mission } of the run on screen.
//   status(mapId)        progress.standardStatus
//   chaosBest(mapId)     the map's CHAOS MODE best (or null)
//   licence(mode)        "locked" (its exam comes first), "open" or "earned"
//   exam(mode)           what that exam asks for, in a few words
export function homeMaps(current = null, { status = () => null, chaosBest = () => null, licence = () => "open", exam = () => "" } = {}, maps = MAPS, missions = MISSIONS) {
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
            licence: licence(md.mode),
            locked: licence(md.mode) === "locked",
            lockedMeta: `라이센스 시험 · ${exam(md.mode)}`,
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
          enabled: true,
          title: "CHAOS MODE",
          tag: `${m.slot} · CHAOS`,
          meta: best ? `최고 ${best.score.toLocaleString("en-US")} · ${best.cleared ? "CLEAR" : best.missions ? `미션 ${best.missions}개` : `${best.time || 0}초 생존`}` : "90초 생존 · 파괴 · 콤보 기록 도전",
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
