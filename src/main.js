import "./style.css";
import "./ui/art-v20.css";
import "./ui/r13-integration.css"; // (13th round: placeholder title picture off)
import { SoundSystem } from "./audio/sound.js";
const audio = new SoundSystem();
import { Simulation } from "./game/simulation.js";
import { DEV_CONFIG } from "./game/dev-config.js";
import { getMission } from "./game/missions.js";
import { rushScore, bigTaken, RUSH } from "./game/coinrush.js";
import { missionOrder, nextMission, TRAINING_ORDER } from "./game/catalog.js";
import { PLAYER_LINEUP, getVehicle } from "./game/vehicles.js";
import { Progress, DEV_PROGRESS_KEY } from "./game/progress.js";
import { applyDevProfile } from "./game/dev-profile.js";
import { Economy } from "./game/economy.js";
import { applyAllowance } from "./game/items.js";
import { Shop } from "./ui/shop.js";
import { getMap, mapLayout, mapGenerator, isStageMap, DEFAULT_MAP } from "./world/maps.js";
import { installAdBridge, PLACEMENTS } from "./platform/ads.js";
import { Input } from "./game/input.js";
import { CityRenderer } from "./render/scene.js";
import { missionPortrait } from "./render/portrait.js";
import { Interface } from "./ui/interface.js";
import { Menus, homeMaps } from "./ui/menus.js";
import { LicencePage, updateCoach } from "./ui/license.js";
import { AREAS, AREA_LABEL, CAR_LICENSE, PRACTICE, EXAMS, examId, isLicenceRun, licences, carLicence, recordCarAreas, modeLicence, modeOpen, recordExam } from "./game/license.js";
import { STANDARD_MODES, CHAOS_MISSION, hasModes } from "./game/modes.js";
import { showTrophies } from "./ui/trophy.js";
import { cityBudget } from "./game/city.js";
import { HIDDEN_HINT, HIDDEN_HINT_MODES } from "./game/chaos-missions.js";
import { CHAOS_DEV, CHAOS_RUN, devStartMission, settleChaosRun } from "./game/chaos-run.js";
import { PAYOUT } from "./game/chaos-open.js";
import { mountDevPanel } from "./ui/dev-test-panel.js";
import { MAPS as MAP_TABLE } from "./world/maps.js";
import { MODE_MAPS, modeOfMission, modeLabel } from "./game/modes.js";
import { PlayStats, runRow, resultOf } from "./game/play-stats.js";
import { mountStatsSection } from "./ui/dev-stats-panel.js";
import { Quality, QUALITY_IDS, QUALITY_KEY, STREET_KEY, qualitySettings, storedQuality, storedStreet } from "./render/quality.js";
// V1.9: phones are the main platform. A touch screen or a small screen gets
// the mobile budget (fewer pedestrians/cars, lighter rendering).
const mobile =
  matchMedia("(pointer: coarse)").matches ||
  Math.min(innerWidth, innerHeight) < 600;
const profile = mobile ? "mobile" : "desktop";
// V2.0: missions, saved credits/records, and the rewarded-ad connection.
// (Developer mode, ?dev: a save of its own, so what the developer test
// panel grants, unlocks or resets never reaches the player's save.)
const devMode = new URLSearchParams(location.search).has("dev");
const progress = new Progress(undefined, devMode ? DEV_PROGRESS_KEY : undefined);
// (A car saved from an earlier lineup falls back to the coupe.)
if (!PLAYER_LINEUP.includes(progress.selectedVehicle)) progress.selectVehicle("starter");
const ads = installAdBridge(window);
const order = missionOrder();
// Every mission the player can pick: the main stages and Training Mode.
// (V2.0: the four standard modes and CHAOS MODE on every map built for them.)
const playable = [...order, ...STANDARD_MODES.map((m) => m.mission), CHAOS_MISSION, ...TRAINING_ORDER];
// Company evaluation preset (?eval): CITY CHAOS on a fixed city (seed 3
// unless ?seed is given), ?tod=day|night allowed, and a faster wanted
// level so heavy police and the helicopter show up in a short demo. The
// normal game keeps its random cities.
const params = new URLSearchParams(location.search);
// (Development / QA: ?unlimited never uses items up; ?limited forces the
// normal 3 / 3 / 3.)
if (params.has("unlimited")) DEV_CONFIG.unlimitedItems = true;
if (params.has("limited")) DEV_CONFIG.unlimitedItems = false;
if (params.has("unlockchaos") || DEV_CONFIG.testBuild) DEV_CONFIG.unlockChaos = true;
if (params.has("lockchaos")) DEV_CONFIG.unlockChaos = false;
// (Developer save: its own switches, e.g. CHAOS opened by "전체 잠금 해제".)
applyDevProfile(progress);
// (Shop: ?allcars - and ?debug, the automated tests - every car usable
// without buying it; ?lockcars keeps the purchase rule.)
if (params.has("allcars") || params.has("debug")) DEV_CONFIG.unlockAllVehicles = true;
if (params.has("lockcars")) DEV_CONFIG.unlockAllVehicles = false;
// (Mission licences: the same with ?debug; ?lockmodes keeps the exams.)
DEV_CONFIG.unlockModes = params.has("debug") && !params.has("lockmodes");
// Licences: a save from before them keeps its four modes open (decided
// here, once, before anything of this session is saved; license.js).
licences(progress);
// Shop & economy: points (the saved credits), bought items, the pass, cars.
const economy = new Economy(progress);
// (A car saved before the shop that is not owned: back to the coupe.)
if (!economy.owns(progress.selectedVehicle)) progress.selectVehicle("starter");
// (The game open in another tab too: its saves are taken over here, so
// neither tab erases what the other earned; progress.js watch.)
progress.watch(window);
progress.onExternalChange = () => {
  economy.normalize();
  ui.setWallet(progress.credits);
  menus.setHomeCoins(progress.credits);
  if (!menus.titlePage.hidden) menus.renderWallet();
};
const evalMode = params.has("eval");
// (?mission=<id>: the first mission when none was played yet, e.g. for
// tests and links; the last one played still comes back after a reload.)
const missionParam = params.get("mission");
const firstStage = [params.get("map"), progress.data.lastMap].find((m) => m && isStageMap(m)) || DEFAULT_MAP;
let firstMission = evalMode
  ? "cityChaos"
  : playable.includes(progress.data.lastMission) && !TRAINING_ORDER.includes(progress.data.lastMission)
    ? progress.data.lastMission
    : missionParam && playable.includes(missionParam)
      ? missionParam
      : order[0];
// (A map with the shared modes plays them: no CITY CHAOS card there.)
if (!evalMode && firstMission === "cityChaos" && hasModes(firstStage)) firstMission = STANDARD_MODES[0].mission;
// (A mode whose licence is still to be earned: CHAOS MODE, always open.)
if (!evalMode && !modeOpen(progress, modeOfMission(firstMission))) firstMission = CHAOS_MISSION;
// Every map built so far is downtown; a mission on another map would need
// its own renderer (see world/maps.js).
const startMap = getMap(getMission(firstMission).mapId);
const ui = new Interface({ bestKey: devMode ? "chase-city-dev-best" : undefined });
// CHAOS MODE mission banner: its start / clear sound cues.
ui.onMissionCue = (kind) => audio.missionCue(kind);
// ...and the picture of the mission's target on a start card.
ui.onMissionPortrait = (s) => (renderer ? missionPortrait(renderer, s) : null);
const shop = new Shop({
  economy,
  onChange: () => {
    ui.setWallet(progress.credits);
    menus.setHomeCoins(progress.credits);
  },
});
const menus = new Menus({
  shop,
  economy,
  // Vehicle page START on a car not owned: buy it (asked first).
  onBuyVehicle: (id) => buyVehicle(id),
  onMission: (id) => chooseMission(id),
  onMap: (id) => chooseMap(id),
  onMapMission: (map, id) => chooseMapMission(map, id),
  onStart: () => startGame(),
  onOpenGarage: () => openGarage(),
  onConfirmVehicle: (id) => confirmVehicle(id),
  onSelectVehicle: (id) => selectVehicle(id),
  onCloseGarage: () => {},
  onResume: () => resume(),
  onExitToMain: () => exitToMain(),
  onRestart: () => restartRun(),
  onSound: (kind, on) => setSound(kind, on),
  onControl: (mode) => setControl(mode),
  onBgm: (track) => setBgm(track),
  // Licences: PRACTICE (title), a car's own page, a mode's exam.
  onPractice: () => startPractice({ kind: "practice", vehicle: progress.selectedVehicle }),
  onCarLicense: (id) => licencePage.show(id),
  onModeLicense: (mission, id) => startPractice({ kind: "exam", mode: modeOfMission(mission), vehicle: id }),
  carLicence: (id) => carLicence(progress, id, economy.owns(id)).state,
  // (Game flow starts on the title; ?debug - automated tests - opens on
  // the mission page directly; ?title keeps the title page.)
  page: params.has("debug") && !params.has("title") ? "missions" : "title",
});
function buyVehicle(id) {
  const price = economy.price(id) ?? 0, bill = { vehicle: id, price, balance: economy.points };
  // (Short of coins: ask() only says how many it takes and how many are
  // missing; the page stays where it is.)
  shop.ask("", "구매한 차량은 계속 보유합니다.", "BUY", () => {
    if (!economy.buyVehicle(id).ok) return;
    ui.setWallet(progress.credits);
    menus.setHomeCoins(progress.credits);
    menus.bought(id);
    // (The new car's licence: suggested, never required.)
    shop.ask(`${getVehicle(id).name} 구매 완료`, "LICENSE에서 이 차의 주행과 전용 아이템을 연습해 보세요. 연습하지 않아도 바로 플레이할 수 있습니다.", "LICENSE", () => {
      if (menus.garage.hidden) openGarage();
      menus.pickVehicle(id);
      licencePage.show(id);
    }, null, { cancel: "나중에" });
  }, bill);
}
const licencePage = new LicencePage({
  state: (id) => carLicence(progress, id, economy.owns(id)),
  onStart: (id, areas) => startPractice({ kind: "car", vehicle: id, areas }),
  onBack: (id) => menus.pickVehicle(id),
});
const
  sim = new Simulation(mapLayout(startMap.id), {
    city: startMap.city,
    cityProfile: profile,
    mission: firstMission,
    // (Map management: the main-stage map last chosen, ?map=<id> for links.)
    stageMap: firstStage,
    vehicle: progress.selectedVehicle,
    // Development only: ?tod=day or ?tod=night fixes the time of day.
    timeOfDay: import.meta.env.DEV || evalMode ? params.get("tod") : null,
    // V2.1: a new generated city every run; ?seed=N replays one city.
    // (Each mission's own map: downtown, or the training ground.)
    cityGenerator: mapGenerator,
    seed: seedParam() ?? (evalMode ? 3 : undefined),
    chaosPace: evalMode ? 2 : 1,
    // (Testing: ?destroyerAt=N brings the DESTROYER in after N s.)
    destroyerFirstAt: params.get("destroyerAt") != null && params.get("destroyerAt") !== "" ? Number(params.get("destroyerAt")) : undefined,
  });
// Shop: a bought item used in a game comes off the saved stock at once.
sim.onStockUse = (kind) => economy.useStock(kind);
function seedParam() {
  const v = new URLSearchParams(location.search).get("seed");
  return v != null && v !== "" && Number.isFinite(Number(v)) ? Number(v) >>> 0 : undefined;
}
// The seed of the city on screen (for reporting a bad map).
function showSeed() {
  document.body.dataset.citySeed = sim.layout.seed;
  console.info(`[CHASE CITY] city seed ${sim.layout.seed} (map ${sim.layout.mapSeed}, attempts ${sim.layout.attempts})`);
}
showSeed();
// Development builds (or ?adtest) show the ad buttons disabled as "not
// connected" so the layout can be checked; production hides them until the
// host registers its ad provider.
const showAdPlaceholders =
  import.meta.env.DEV || new URLSearchParams(location.search).has("adtest");
const session = Math.random().toString(36).slice(2, 8);
const runKey = () => `${session}:${sim.runNumber}`;
// 10th round: local play statistics (game/play-stats.js): one row per run
// that was started, written once when it ends (or is left), on this device
// only - no network, nothing shown to a normal player; the developer panel
// (?dev) views and exports them. Developer-mode runs are flagged dev.
const buildCommit = typeof __BUILD_COMMIT__ !== "undefined" ? __BUILD_COMMIT__ : "dev";
const stats = new PlayStats();
stats.beginSession(session, { dev: devMode, device: profile, build: buildCommit });
// `how`: "quit" / "restart" / "closed" for a run left before its end;
// none: the run's own result. (Never throws: statistics must not stop
// the game.)
function recordStats(how) {
  try {
    if (!sim.started || isLicenceRun(sim)) return; // (a practice is not a game)
    const result = how || resultOf(sim.result);
    if (!result) return;
    const score = sim.chaos ? Math.round(sim.chaos.score || 0) : sim.rush ? rushScore(sim) : null;
    const mode = sim.chaosRun ? "chaos" : modeOfMission(sim.missionId) || sim.missionId;
    stats.record(runRow(sim, { id: runKey(), result, score, mode }));
  } catch (error) {
    console.warn("[CHASE CITY] stats", error);
  }
}
let result = null; // { earned, base, doubled } for the run on screen
let recordedRun = null;
let renderer,
  state = "ready";
// Options popup (in game): while it is open the run is paused: the
// simulation (NPCs, physics, timers, the DESTROYER's gauge) does not step;
// RESUME or X carries on exactly where it was.
function pause() {
  if (state === "running") {
    state = "paused";
    input.clear();
    audio.setRunning(false);
    menus.showOptions(sound);
  } else if (state === "paused") resume();
}
function resume() {
  if (state !== "paused") return;
  menus.hideOptions();
  state = "running";
  input.clear();
  audio.unlock();
  audio.setRunning(true);
}
const input = new Input(pause);
// Control system comparison test (game/controls.js): A original, B
// assisted, C joystick; ?control=A|B|C or the options popup; remembered.
const controlKey = "chase-city-control";
function readControl() {
  const q = (params.get("control") || "").toUpperCase();
  if (["A", "B", "C"].includes(q)) return q;
  try {
    const v = localStorage.getItem(controlKey);
    if (["A", "B", "C"].includes(v)) return v;
  } catch {}
  return "A";
}
function setControl(mode, remember = true) {
  sim.controlMode = mode;
  input.setMode(mode);
  document.body.dataset.control = mode;
  menus.setControl(mode);
  if (remember)
    try {
      localStorage.setItem(controlKey, mode);
    } catch {}
}
setControl(readControl(), false);
// BGM comparison test (audio/hiphop.js): the original track or one of the
// three synthesized hip-hop tracks; ?bgm=original|A|B|C or the options
// popup; remembered.
const bgmKey = "chase-city-bgm-track";
function readBgm() {
  const q = params.get("bgm");
  const pick = (v) => (v === "original" ? v : ["A", "B", "C"].includes((v || "").toUpperCase()) ? v.toUpperCase() : null);
  if (pick(q)) return pick(q);
  try {
    return pick(localStorage.getItem(bgmKey)) || "original";
  } catch {
    return "original";
  }
}
let bgmTrack = readBgm();
function setBgm(track, remember = true) {
  bgmTrack = track;
  audio.setTrack(track);
  menus.setBgm(track, audio.music.playing);
  if (remember)
    try {
      localStorage.setItem(bgmKey, track);
    } catch {}
}
audio.onTrack = (playing) => menus.setBgm(bgmTrack, playing);
setBgm(bgmTrack, false);
// CHAOS HIDDEN OBJECT (test mission, chaos-missions.js): its proximity
// hint (off / near / warm) in the options popup, remembered; ?hint= too.
// The row's START button swaps the CHAOS mission in play for it;
// ?chaosmission=<id> makes it (or any mission) a run's first one.
const hintKey = "chase-city-hidden-hint";
function setHint(mode, remember = true) {
  if (!HIDDEN_HINT_MODES.includes(mode)) return;
  HIDDEN_HINT.mode = mode;
  for (const b of document.querySelectorAll("[data-hint]")) b.setAttribute("aria-pressed", String(b.dataset.hint === mode));
  if (remember)
    try {
      localStorage.setItem(hintKey, mode);
    } catch {}
}
{
  let saved = null;
  try {
    saved = localStorage.getItem(hintKey);
  } catch {}
  setHint(params.get("hint") || saved || HIDDEN_HINT.mode, false);
  for (const b of document.querySelectorAll("[data-hint]")) b.addEventListener("click", () => setHint(b.dataset.hint));
  if (params.get("chaosmission")) CHAOS_DEV.first = params.get("chaosmission");
  // 9th round: CHAOS MODE has no sub-missions; the hidden-object test row
  // (a sub-mission) only in developer mode. ?dev&chaosTime=60|90|120
  // compares run lengths, ?dev&chaosMissions=1 turns the preserved
  // sub-missions back on (this page session only).
  const hiddenRow = document.querySelector("#options .opt-hidden");
  if (hiddenRow && !params.has("dev")) hiddenRow.hidden = true;
  if (params.has("dev")) {
    const len = Number(params.get("chaosTime"));
    if (CHAOS_RUN.lengths.includes(len)) CHAOS_DEV.length = len;
    if (params.get("chaosMissions") === "1") CHAOS_DEV.missions = true;
  }
  const test = document.getElementById("opt-hidden-test");
  const opts = document.getElementById("options");
  const sync = () => (test.disabled = !sim?.chaosRun || !!sim.result);
  if (test && opts) {
    new MutationObserver(sync).observe(opts, { attributes: true, attributeFilter: ["hidden"] });
    test.addEventListener("click", () => {
      if (!sim?.chaosRun || sim.result) return;
      // (The developer panel's own start: the one in play is logged as
      // replaced, like any swapped mission.)
      if (devStartMission(sim, "hiddenObject").ok) document.getElementById("opt-resume")?.click();
    });
  }
}
const CLASSIC_CARS = params.get("cars") === "classic";
const CLASSIC_CAM = params.get("cam") === "classic";
if (params.get("title") === "preview") document.documentElement.classList.add("title-preview");
// Graphics quality (14th round, render/quality.js): LOW / STANDARD / HIGH,
// a device setting kept apart from the save; ?quality= picks one for a
// test (?quality=off: the picture before the option existed). The picture
// only: rules, collisions, police and their sight are the same in all.
const QUALITY_PHONE = Math.min(innerWidth, innerHeight) < 600;
const QUALITY_START = params.get("quality") === "off" || QUALITY_IDS.includes(params.get("quality")) ? params.get("quality") : storedQuality();
try {
  renderer = new CityRenderer(document.querySelector("#game"), sim.layout, {
    mobile,
    theme: startMap.theme,
    // Material test pass (render/pbr.js): ?gfx=pbr starts with it on; the
    // G key switches it at any time (before/after in the same frame).
    // (Evaluation test build: on by default, ?gfx=off starts without.)
    gfx: params.get("gfx") !== "off",
    // Vehicle models (13th round, integration): the new in-game LOW models
    // (render/vehicles) by default; ?cars=classic draws the earlier models
    // (kept to compare and to roll back). ?starter= still picks a review
    // look. Looks only: sizes, speeds and collisions are the game's own.
    starter: CLASSIC_CARS ? null : params.get("starter") ?? "retro",
    // Car size / camera review: A, B or C (render/view-test.js).
    // (13th round: phones draw the picture 120 % closer, cars at their
    // own size - "R13" - with the look-ahead camera; ?cam=classic the
    // camera before it, at 100 %.)
    viewTest: params.get("viewtest") ?? (CLASSIC_CAM || Math.min(innerWidth, innerHeight) >= 600 ? null : "R13"),
    lookAhead: !CLASSIC_CAM,
    // (With the finishing pass the picture is smoothed in its own buffer;
    // the screen's own smoothing would only cost. Set once, at the start.)
    antialias: QUALITY_START === "off" || !qualitySettings(QUALITY_START, QUALITY_PHONE).post,
  });
  // (14th round: the rules' dust clouds as rings, to check the link with
  // the police's sight; C's collapse dust plugs in here when finished.)
  if (params.get("dust") === "debug") import("./render/dust-link.js").then(({ DustDebug }) => renderer.setDustEffect(new DustDebug(renderer.scene)));
  renderer.quality = new Quality(renderer, { phone: QUALITY_PHONE });
  // (15th round: C's new city look, for review until approved: ?street=on,
  // or the options' 거리 TEST row, remembered on the device.)
  renderer.quality.streetOn = params.get("street") === "on" ? true : params.get("street") === "off" ? false : storedStreet();
  if (QUALITY_START !== "off") renderer.quality.set(QUALITY_START);
  sim.cameraRig = renderer.cameraRig;
  // (13th round: the police, traffic, wrecks, carriers and targets in the
  // new LOW look too, once their files are in; the earlier cars until then.)
  if (!CLASSIC_CARS)
    import("./render/fleet/fleet.js")
      .then(({ Fleet }) => Promise.all([Fleet.load(renderer.gfx.vehicleMats), import("./render/vehicles/low.js").then((L) => L.loadLow("boss"))]))
      .then(([fleet]) => {
        renderer.bossLow = true;
        renderer.setFleet(fleet);
      })
      .catch((error) => console.warn("[CHASE CITY] fleet look", error));
  // The facility locations and their destruction (render/scene.js).
  renderer.attachLocations(sim);
  sim.cameraRig.update(sim.player, 0);
} catch (error) {
  document.querySelector("#message").textContent =
    "3D 그래픽을 시작할 수 없습니다. WebGL을 지원하는 브라우저에서 다시 시도하세요.";
  ui.start.disabled = true;
  document.querySelector("#start").disabled = true;
  ui.overlay.hidden = false;
  console.error(error);
}
function missionNumber(id = sim.missionId) {
  if (TRAINING_ORDER.includes(id)) return TRAINING_ORDER.indexOf(id) + 1;
  return order.indexOf(id) + 1 || 1;
}
// The main screen: missions (the current one highlighted), coins, the car.
function briefing({ exam = null } = {}) {
  ui.setMissionHud(sim, missionNumber());
  ui.setWallet(progress.credits);
  ui.overlay.hidden = true;
  menus.showHome({
    missions: homeMaps(sim.mission.definition.stageMap ? { map: sim.mapId, mission: sim.missionId } : null, { status: (m) => progress.standardStatus(m), chaosBest: (m) => progress.chaosRecord(m), licence: (mode) => modeLicence(progress, mode), exam: (mode) => EXAMS[mode].title }),
    current: sim.missionId,
    coins: progress.credits,
    vehicleId: progress.selectedVehicle,
    map: sim.stageMap,
    exam,
  });
}
// Switch to (or restart) a mission and show its briefing. Never while a run
// is being played.
function chooseMission(id) {
  if (!renderer || state === "running") return;
  // (A mode without its licence yet: CHAOS MODE instead.)
  if (!modeOpen(progress, modeOfMission(id))) id = CHAOS_MISSION;
  newRun(id);
  progress.setLastMission(id);
  briefing();
}
// A fresh run of a mission, ready to start (seed: the same city again).
function newRun(id, seed) {
  // (Another game prepared while a practice was open, e.g. from the
  // developer panel: the practice is over, and paid nothing.)
  if (practice) {
    practice = null;
    menus.setPractice(false);
    sim.runCoins = 0;
  }
  payCoins(); // (a run left mid-way keeps what it collected)
  document.body.classList.remove("busted");
  sim.reset(id, progress.selectedVehicle, { seed });
  renderer.setLayout(sim.layout);
  renderer.attachLocations(sim);
  showSeed();
  renderer.reset();
  audio.reset();
  state = "ready";
  result = null;
  input.clear();
}
// Options popup: RESTART (after the confirmation): the mission from the
// very start on a freshly generated map (map diversity pass: every retry
// a new seed and a new layout, unless ?seed= fixes the map): clock, score,
// durability, police, debris and the three items all back to the start;
// not a continue. Coins picked up so far are kept (as when leaving for the
// main screen).
function restartRun() {
  if (state !== "paused" || !renderer) return;
  menus.hideOptions();
  if (practice) return startPractice(practice);
  recordStats("restart");
  newRun(sim.missionId);
  ui.setMissionHud(sim, missionNumber());
  startGame();
}
// Map management: a main-stage map card plays CITY CHAOS on that map
// (only that map is loaded; the old one is dropped by the renderer).
function chooseMap(id) {
  if (!renderer || state === "running" || !isStageMap(id)) return;
  sim.stageMap = id;
  progress.setLastMap(id);
  // (A map with the shared modes: CHAOS MODE; other maps: CITY CHAOS.)
  if (!hasModes(id)) return chooseMission("cityChaos");
  chooseMission(CHAOS_MISSION);
}
// A mode card: that mission on that map.
function chooseMapMission(map, id) {
  if (!renderer || state === "running" || !isStageMap(map)) return;
  if (!modeOpen(progress, modeOfMission(id))) return;
  sim.stageMap = map;
  progress.setLastMap(map);
  chooseMission(id);
}
// Fullscreen (phones): the Fullscreen API where the browser has it
// (Android Chrome / Samsung Internet / most Android WebViews that allow it,
// iPad Safari); iPhone Safari has no fullscreen for pages, so there the
// way is "홈 화면에 추가" (the manifest opens it without browser bars).
// Inside another app's frame (e.g. a preview viewer) fullscreen is only
// possible if that frame allows it. START on a phone asks for fullscreen
// once (a tap is needed); the settings button switches it any time.
// Turning the phone keeps the run (only the size changes).
const fsButton = document.querySelector("#fullscreen-toggle");
const fsHint = document.querySelector("#fullscreen-hint");
const fsRoot = document.documentElement;
const fsKey = "chase-city-fullscreen";
const standalone =
  matchMedia("(display-mode: fullscreen), (display-mode: standalone)").matches || navigator.standalone === true;
const fsSupported = !!(document.fullscreenEnabled || document.webkitFullscreenEnabled);
const inFrame = (() => {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
})();
const isFullscreen = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
function showFullscreen() {
  if (!fsButton) return;
  const on = standalone || isFullscreen();
  fsButton.textContent = standalone ? "전체 화면 (앱 실행 중)" : on ? "전체 화면 ON" : "전체 화면 OFF";
  fsButton.setAttribute("aria-pressed", String(on));
  fsButton.disabled = standalone;
  let hint = "";
  if (!standalone && !fsSupported)
    hint = /iPhone|iPod/.test(navigator.userAgent)
      ? "iPhone 브라우저는 웹 전체 화면을 지원하지 않습니다. Safari 공유 → '홈 화면에 추가'로 실행하면 주소창 없이 플레이할 수 있습니다."
      : inFrame
        ? "다른 앱 화면 안에서 열려 전체 화면이 막혀 있습니다. 게임 주소를 브라우저에서 직접 열어 주세요."
        : "이 브라우저는 전체 화면을 지원하지 않습니다.";
  if (fsHint) {
    fsHint.textContent = hint;
    fsHint.hidden = !hint;
  }
}
async function enterFullscreen() {
  if (standalone || !fsSupported || isFullscreen()) return;
  try {
    if (fsRoot.requestFullscreen) await fsRoot.requestFullscreen({ navigationUI: "hide" });
    else if (fsRoot.webkitRequestFullscreen) fsRoot.webkitRequestFullscreen();
  } catch {}
}
function exitFullscreen() {
  try {
    if (document.exitFullscreen) document.exitFullscreen().catch(() => {});
    else document.webkitExitFullscreen?.();
  } catch {}
}
function rememberFullscreen(on) {
  try {
    localStorage.setItem(fsKey, on ? "on" : "off");
  } catch {}
}
fsButton?.addEventListener("click", () => {
  if (isFullscreen()) {
    rememberFullscreen(false);
    exitFullscreen();
  } else {
    rememberFullscreen(true);
    enterFullscreen();
  }
});
for (const type of ["fullscreenchange", "webkitfullscreenchange"]) document.addEventListener(type, showFullscreen);
showFullscreen();
function fullscreenOnStart() {
  if (!mobile) return;
  let pref = null;
  try {
    pref = localStorage.getItem(fsKey);
  } catch {}
  if (pref !== "off") enterFullscreen();
}
function startGame() {
  fullscreenOnStart();
  if (!renderer) return;
  document.body.classList.remove("busted");
  if (state === "over") {
    sim.reset();
    renderer.setLayout(sim.layout);
    renderer.attachLocations(sim);
    showSeed();
    renderer.reset();
    audio.reset();
    state = "ready";
    result = null;
    input.clear();
    ui.setMissionHud(sim, missionNumber());
  }
  audio.unlock();
  if (state === "ready") {
    sim.start();
    // Shop: this game's free items (the pass's while it has games left; one
    // game taken here, once per run) plus the bought stock.
    const allowance = economy.beginRun(runKey());
    applyAllowance(sim, allowance.free, allowance.stock);
    audio.reset();
  }
  audio.setRunning(true);
  state = "running";
  input.clear();
  menus.hideHome();
  menus.hideGarage();
  ui.hide();
}
// ---- licences: practice and exams (game/license.js) ----
// The practice in play, or null: { kind: "car", vehicle, areas } |
// { kind: "exam", mode, vehicle } | { kind: "practice", vehicle }, and
// where it was started from (home: the mission prepared there).
// Not a game: no pass game or bought item is used, nothing is recorded or
// paid by it, the chosen car and mission stay as they were.
let practice = null;
function startPractice(want) {
  if (!renderer || state === "running" || !economy.owns(want.vehicle)) return;
  const home = practice?.home ?? sim.missionId;
  if (!practice) payCoins(); // (a finished run's coins are already paid)
  practice = { ...want, home };
  licencePage.hide();
  document.body.classList.remove("busted");
  const id = want.kind === "car" ? CAR_LICENSE : want.kind === "exam" ? examId(want.mode) : PRACTICE;
  sim.licenceAreas = want.areas;
  sim.reset(id, want.vehicle);
  renderer.setLayout(sim.layout);
  renderer.attachLocations(sim);
  renderer.reset();
  ui.setMissionHud(sim);
  audio.reset();
  audio.unlock();
  fullscreenOnStart();
  result = null;
  sim.start();
  audio.setRunning(true);
  state = "running";
  input.clear();
  menus.setPractice(true);
  menus.hideHome();
  menus.hideGarage();
  ui.hide();
}
// Back to where it was started: the car's page, the mode list (that mode
// chosen, or its exam), the title. The mission that was prepared there is
// prepared again.
function leavePractice() {
  const { kind, vehicle, mode, home } = practice;
  practice = null;
  menus.setPractice(false);
  sim.runCoins = 0;
  audio.setRunning(false);
  const mission = kind === "exam" ? STANDARD_MODES.find((m) => m.mode === mode).mission : home;
  if (menus.page === "vehicle") menus.page = "missions";
  if (kind === "exam") menus.page = "missions";
  if (menus.page === "missions" || kind === "exam") menus.keepCar = kind === "exam" ? vehicle : null;
  const locked = kind === "exam" && !modeOpen(progress, mode);
  newRun(locked ? home : mission);
  if (!locked && kind === "exam") progress.setLastMission(mission);
  briefing({ exam: locked ? mission : null });
  if (kind === "car") menus.reopenGarage(vehicle);
}
// A practice just ended (its last task done; an exam passed or failed).
function finishPractice() {
  const { kind, vehicle, mode, areas } = practice, now = Date.now();
  const again = () => startPractice(practice);
  document.body.classList.remove("busted", "playing");
  if (kind === "car") {
    const r = recordCarAreas(progress, vehicle, areas, now);
    const left = AREAS.filter((a) => !carLicence(progress, vehicle)[a]);
    const name = getVehicle(vehicle).name;
    if (r.first) return licencePage.showDone({ title: "라이센스 취득!", kind: "CAR LICENSE", name, vehicle, at: now, text: `${name} 라이센스를 취득했습니다.`, ok: ["OK", leavePractice] });
    if (left.length) return licencePage.showDone({ title: `${areas.map((a) => AREA_LABEL[a]).join(" · ")} 완료`, vehicle, text: `${left.map((a) => AREA_LABEL[a]).join(" · ")} 연습까지 마치면 라이센스를 취득합니다.`, ok: [`${AREA_LABEL[left[0]]} 연습`, () => startPractice({ ...practice, areas: left })], alt: ["나중에", leavePractice] });
    return licencePage.showDone({ title: "연습 완료", vehicle, text: "언제든 다시 연습할 수 있습니다.", ok: ["OK", leavePractice], alt: ["다시 연습", again] });
  }
  const label = modeLabel(mode);
  if (sim.result !== "success") return licencePage.showDone({ title: "한 번 더!", vehicle, text: `${EXAMS[mode].title} · 바로 다시 도전할 수 있습니다.`, ok: ["다시 도전", again], alt: ["나가기", leavePractice] });
  const r = recordExam(progress, mode, now);
  const paid = r.reward ? progress.pay(runKey(), "exam", r.reward) : 0;
  ui.setWallet(progress.credits);
  if (r.first) return licencePage.showDone({ title: "라이센스 취득!", kind: "MISSION LICENSE", name: label, vehicle, at: now, text: `${r.opened ? `${label} 모드가 열렸습니다. 모든 차량으로 플레이할 수 있습니다.` : `${label} 라이센스를 취득했습니다.`}${paid ? ` 첫 취득 보상 ${paid} 코인` : ""}`, ok: ["OK", leavePractice] });
  licencePage.showDone({ title: "시험 통과", vehicle, text: "이미 취득한 라이센스입니다. 보상은 첫 취득 때만 지급됩니다.", ok: ["OK", leavePractice], alt: ["다시 도전", again] });
}
ui.start.addEventListener("click", startGame); // (RETRY on the result screen)
// Vehicle select page: from the main screen (or a result screen), never
// during a run. CONFIRM saves the car and goes back to the main screen
// (the city is rebuilt for it); it never starts a run by itself.
function openGarage() {
  if (state !== "ready" && state !== "over") return;
  menus.showGarage(progress.selectedVehicle);
}
// Vehicle page START: save the car and play the chosen mission with it
// (the city is rebuilt only when the car changed or the last run ended).
function confirmVehicle(id) {
  if (state !== "ready" && state !== "over") return;
  if (!economy.owns(id)) return;
  menus.hideGarage();
  if (id !== progress.selectedVehicle || state === "over") {
    progress.selectVehicle(id);
    newRun(sim.missionId);
    ui.setMissionHud(sim, missionNumber());
  }
  startGame();
}
// Car page SELECT (from the title or the mission page): save the car, the
// city rebuilt for it only when it changed; no run starts.
function selectVehicle(id) {
  if (state !== "ready" || !economy.owns(id)) return;
  if (id !== progress.selectedVehicle) {
    progress.selectVehicle(id);
    newRun(sim.missionId);
  }
  briefing();
}
document.querySelector("#result-vehicle")?.addEventListener("click", openGarage);
// Options popup: back to the main screen (after the confirmation): the
// run ends, coins picked up so far are kept, no run is recorded.
function exitToMain() {
  if (state !== "paused") return;
  menus.hideOptions();
  if (practice) return leavePractice();
  recordStats("quit");
  audio.setRunning(false);
  menus.page = "missions";
  chooseMission(sim.missionId);
}
// Result NEXT: the next playable mission. On a map with the shared modes:
// the next of its open modes, then CHAOS MODE (wrapping); other missions: the catalog's order. Straight to the vehicle
// page with it.
function nextPlayable(id = sim.missionId) {
  if (!hasModes(sim.mapId) || !getMission(id).stageMap) return nextMission(id, order);
  const list = [...STANDARD_MODES.filter((m) => modeOpen(progress, m.mode)).map((m) => m.mission), CHAOS_MISSION];
  const k = list.indexOf(id);
  const next = list[(k + 1) % list.length];
  return next && next !== id ? next : null;
}
document.querySelector("#next-mission").addEventListener("click", () => {
  if (state === "running") return;
  const next = nextPlayable();
  if (!next) return;
  menus.page = "vehicle";
  chooseMission(next);
});
// Result screen HOME: back to the title (a fresh run of the same mission
// is prepared behind it; the choices are kept).
document.querySelector("#open-select").addEventListener("click", () => {
  if (state === "running") return;
  menus.page = "title";
  if (state === "over") chooseMission(sim.missionId);
  else briefing();
});
// ---- rewarded ads (only through the host's ad system) ----
function adState(placement, allowed) {
  if (!allowed) return "hidden";
  const status = ads.status(placement);
  if (status === "unavailable") return showAdPlaceholders ? "disabled" : "hidden";
  return status === "ready" ? "ready" : "disabled";
}
function refreshAds() {
  if (state !== "over" || !result) return;
  const failed = sim.result && sim.result !== "success";
  const canContinue =
    failed &&
    !sim.mission.continued &&
    sim.mission.definition.continueOn.includes(sim.result);
  const canDouble = sim.result === "success" && (result.doubleBase ?? result.base) > 0;
  const cont = sim.mission.continued && failed ? "used" : adState(PLACEMENTS.continue, canContinue);
  const dbl = result.doubled ? "used" : adState(PLACEMENTS.doubleReward, canDouble);
  ui.setAds({
    continue: cont,
    double: dbl,
    note:
      ads.status(PLACEMENTS.continue) === "unavailable" &&
      (cont === "disabled" || dbl === "disabled")
        ? "개발용 표시: 광고 시스템 연결 전에는 동작하지 않습니다."
        : "",
  });
}
ads.onChange(refreshAds);
// (10th round, for a real ad system: an ad that gets ready after the
// result screen is up enables its button - re-checked about once a second
// while a result with ad buttons is shown; nothing happens without a
// provider - and the game's sound is suspended while an ad is on screen.)
setInterval(() => {
  if (state === "over" && result && ads.provider && !ads.busy) refreshAds();
}, 1000);
let adMuted = false;
ads.onShow((on) => {
  const ctx = audio.context;
  if (!ctx) return;
  try {
    if (on && ctx.state === "running") {
      adMuted = true;
      Promise.resolve(ctx.suspend()).catch(() => {});
    } else if (!on && adMuted) {
      adMuted = false;
      Promise.resolve(ctx.resume()).catch(() => {});
    }
  } catch {}
});
document.querySelector("#ad-continue").addEventListener("click", async () => {
  if (state !== "over") return;
  const run = sim.runNumber;
  const { rewarded } = await ads.showRewarded(PLACEMENTS.continue);
  if (!rewarded || run !== sim.runNumber || state !== "over") return refreshAds();
  if (!sim.revive()) return refreshAds();
  document.body.classList.remove("busted");
  state = "running";
  result = null;
  input.clear();
  audio.unlock();
  audio.setRunning(true);
  ui.hide();
});
document.querySelector("#ad-double").addEventListener("click", async () => {
  if (state !== "over" || !result || result.doubled) return;
  const shown = result;
  const { rewarded } = await ads.showRewarded(PLACEMENTS.doubleReward);
  if (!rewarded || shown !== result) return refreshAds();
  const extra = progress.pay(runKey(), "ad-double", shown.doubleBase ?? shown.base);
  shown.doubled = true;
  shown.earned += extra;
  ui.setWallet(progress.credits);
  ui.showResultDetails(sim, resultInfo());
  refreshAds();
});
function resultInfo() {
  return {
    earned: result.earned,
    previousBest: result.previousBest,
    rush: result.rush,
    hasNext: !!nextPlayable(),
    chaosBest: result.chaosBest,
    trophies: result.trophies,
  };
}
// Coins picked up and earned by destruction this run go into the saved
// balance when the run ends (success or failure), once: what was already
// paid for this run (before a continue) is not paid again.
let coinPaid = { run: null, amount: 0 };
let rushRecord = { run: null, before: null };
let chaosRecordBefore = { map: null, vehicle: null };
function payCoins() {
  // (11th round CHAOS open run: what its payout says - the base, plus the
  // escape bonus, or the kept share after BUSTED / WRECKED; chaos-open.js.)
  // (A run left mid-way - quit, restart, another mode - keeps the same
  // share as BUSTED: leaving is never better than being caught.)
  const owed = sim.chaosRun?.payout ? sim.chaosRun.payout.total : sim.chaosRun?.open ? Math.round((sim.runCoins || 0) * PAYOUT.share) : sim.runCoins;
  if (!owed) return 0;
  const already = coinPaid.run === runKey() ? coinPaid.amount : 0;
  const due = owed - already;
  if (due <= 0) return 0;
  const paid = progress.pay(runKey(), `coins-${already}`, due);
  coinPaid = { run: runKey(), amount: already + paid };
  return paid;
}
// A run just ended: pay the reward once, record it, show the result.
function finishRun() {
  // (11th round: a CHAOS run whose result was set outside a game step - so
  // never settled by missions.js - is settled here, before anything reads
  // its payout: the result screen, the wallet and the statistics row.)
  if (sim.chaosRun && sim.result && !sim.chaosRun.payout) settleChaosRun(sim);
  const success = sim.result === "success";
  // (Training: the lesson's reward is paid on its first clear only; it
  // stays replayable, coins picked up are paid every time.)
  const cleared = (progress.missionRecord(sim.missionId)?.clears || 0) > 0;
  const base = success && !(sim.mission.definition.training && cleared && recordedRun !== runKey()) ? sim.credits : 0;
  const coins = payCoins();
  const earned = progress.pay(runKey(), "base", base) + coins;
  progress.recordRun(sim.missionId, {
    success,
    time: sim.elapsed,
    repeat: recordedRun === runKey(),
  });
  // CITY CHAOS: the personal best score (once per run).
  let previousBest = 0;
  if (sim.chaos) {
    const record = progress.missionRecord(sim.missionId);
    previousBest = record?.bestScore || 0;
    if (recordedRun !== runKey()) progress.recordScore(sim.missionId, sim.chaos.score, { time: Math.round(sim.elapsed), wanted: sim.chaos.maxLevel, vehicle: sim.vehicleId });
  }
  // COIN RUSH: the score and this car's records (best score, clears).
  let rush = null;
  if (sim.rush) {
    const again = rushRecord.run === runKey();
    const score = rushScore(sim);
    const before = progress.recordVehicleRun(sim.missionId, sim.vehicleId, { success, score, bigCoins: bigTaken(sim), time: sim.elapsed, repeat: again });
    if (!again) rushRecord = { run: runKey(), before };
    const prev = rushRecord.before;
    rush = { score, bigCoins: Math.min(RUSH.need, bigTaken(sim)), total: RUSH.need, time: success ? sim.mission.completedAt ?? sim.elapsed : null, vehicle: sim.vehicle?.name || sim.vehicleId, best: Math.max(prev.bestScore || 0, score), previousBest: prev.bestScore || 0, newBest: score > (prev.bestScore || 0) && score > 0, bestTime: progress.vehicleRecord(sim.missionId, sim.vehicleId)?.bestTime ?? null, clears: progress.vehicleRecord(sim.missionId, sim.vehicleId)?.clears || 0 };
  }
  // Shared modes: a clear on this map with this car (trophies, once).
  const def = sim.mission.definition;
  let trophies = [];
  if (success && def.standard && hasModes(sim.mapId) && recordedRun !== runKey()) trophies = progress.recordStandard(sim.mapId, def.standard, sim.vehicleId).trophies;
  // CHAOS MODE: the bests on this map and with this car.
  let chaosBest = null;
  if (sim.chaosRun) {
    const c = sim.chaos, run = sim.chaosRun;
    const entry = { score: c.score, time: Math.round(sim.elapsed), missions: run.completed, combo: c.combo.best, police: c.counts.police, buildings: c.counts.buildings || 0, cleared: success, escaped: run.outcome === "escaped", escapeLevel: run.outcome === "escaped" ? run.payout?.level || 0 : 0 };
    const before = recordedRun !== runKey() ? progress.recordChaos(sim.mapId, sim.vehicleId, entry) : chaosRecordBefore;
    chaosRecordBefore = before;
    const better = (a) => (!a || entry.score > a.score ? entry : a);
    chaosBest = { map: better(before.map), vehicle: better(before.vehicle), previous: before };
    // (12th round: which records this run beat - on the map, with the car.)
    if (run.open) {
      const beat = (r = {}) => ({ score: entry.score > 0 && !(r.score >= entry.score), combo: entry.combo > 0 && !(r.combo >= entry.combo), escape: entry.escapeLevel > 0 && !(r.escapeLevel >= entry.escapeLevel) });
      chaosBest.records = { now: progress.chaosRecords(sim.mapId), vehicle: progress.chaosRecords(sim.mapId, sim.vehicleId), newMap: beat(before.records?.map), newVehicle: beat(before.records?.vehicle) };
    }
  }
  recordedRun = runKey();
  recordStats();
  // (Rewarded x2: the mission reward; in the CHAOS open run the escape
  // bonus - once, never the base or the kept share.)
  const doubleBase = sim.chaosRun?.open ? (success ? sim.chaosRun.payout?.bonus || 0 : 0) : base;
  result = { base, doubleBase, earned, doubled: false, previousBest: sim.chaosRun ? chaosBest.previous.map?.score || 0 : previousBest, rush, trophies, chaosBest };
  if (trophies.length) showTrophies(sim.mapId, trophies);
  ui.setWallet(progress.credits);
  ui.gameover(sim, resultInfo());
  refreshAds();
}
// 8th round: a finger on II pauses at once (pointerdown), as the item
// slots work: a phone makes no click from a second finger's tap while the
// first one holds a steering zone, so II did nothing mid-turn. (Mouse and
// keyboard keep the click; the click that may follow the same touch is
// skipped, so it does not resume at once.)
const pauseButton = document.querySelector("#pause");
let pauseTouchAt = -Infinity;
pauseButton.addEventListener("pointerdown", (e) => {
  if (e.pointerType !== "touch" || state !== "running") return;
  e.preventDefault();
  pauseTouchAt = performance.now();
  pause();
});
pauseButton.addEventListener("click", () => {
  if (performance.now() - pauseTouchAt < 1000) return;
  pause();
});
// Item slots (REPAIR / SHIELD / CLEAR): only while the game runs (a tap
// on a paused or finished game does nothing and uses nothing).
ui.bindItems((id) => (state === "running" ? sim.useItem(id) : { ok: false, reason: "not-running" }));
// BGM and SFX: separate switches (options popup), each remembered.
const soundKeys = { bgm: "chase-city-bgm", sfx: "chase-city-sfx" };
const readSound = (k) => {
  try {
    return localStorage.getItem(soundKeys[k]) !== "off";
  } catch {
    return true;
  }
};
const sound = { bgm: readSound("bgm"), sfx: readSound("sfx") };
function applySound() {
  audio.setMusic(sound.bgm);
  audio.setMuted(!sound.sfx);
  menus.setSound(sound);
}
function setSound(kind, on) {
  sound[kind] = on;
  try {
    localStorage.setItem(soundKeys[kind], on ? "on" : "off");
  } catch {}
  applySound();
}
applySound();
// Developer settings (FPS, materials, weather, fullscreen): a panel
// of their own, opened with ?dev (a DEV button on the main screen) or the
// ` key; never on the player's screens.
if (params.has("dev")) document.querySelector("#dev-open").hidden = false;
window.addEventListener("keydown", (e) => {
  if (e.code === "Backquote" && !e.repeat) menus.toggleDev();
  // (In a run Escape is a pause key like P: game/input.js pauses and, when
  // paused, resumes. Answering it here too undid that pause at once.)
  if (e.code === "Escape" && !e.repeat && state !== "running" && state !== "paused") {
    if (!document.querySelector("#license-done").hidden) return;
    if (!menus.options.hidden) menus.hideOptions();
    else if (licencePage.open) licencePage.back();
    else if (!menus.garage.hidden) menus.hideGarage();
  }
  if (e.code === "KeyG" && !e.repeat && renderer) toggleGfx();
});
// Material test pass switch (HUD button and G): before/after in place.
const gfxButton = document.querySelector("#gfx-toggle");
function showGfx() {
  if (!gfxButton || !renderer) return;
  gfxButton.textContent = renderer.gfx.on ? "재질 ON" : "재질 OFF";
  gfxButton.setAttribute("aria-pressed", String(renderer.gfx.on));
}
function toggleGfx() {
  renderer.setGfx(!renderer.gfx.on);
  showGfx();
}
gfxButton?.addEventListener("click", () => renderer && toggleGfx());
showGfx();
document.addEventListener("visibilitychange", () => {
  if (document.hidden && state === "running") pause();
  // (Statistics: a run in play when the page goes to the background is
  // written as "closed" - a phone may never come back to it; if it does,
  // the run's real end replaces that row.)
  if (document.hidden && state === "paused") recordStats("closed");
  // (10th round: and no sound while off screen, in a run or on a menu.)
  audio.setBackground(document.hidden);
});
window.addEventListener("pagehide", () => {
  if (state === "running" || state === "paused") recordStats("closed");
});
window.addEventListener("blur", () => {
  if (state === "running") pause();
});
let last = 0,
  accumulator = 0;
// Fixed-step loop (1/60 s steps; game time never runs ahead of real time).
//   STEP       one simulation step
//   MAX_DT     a frame longer than this counts as this much (a stall or a
//              background tab is not replayed)
//   MAX_STEPS  at most this many steps in one frame (= MAX_DT)
// V2.0 performance: 0.1 s -> 0.25 s. With 0.1 s, every frame slower than
// 10 fps (a burst of explosions over a pile of wrecks) lost time: cars,
// police and mission clocks went into slow motion, then snapped back to
// full speed as the frame rate recovered - the "stutters, then suddenly
// fast" feel. Down to 4 fps the game now keeps real time; the steps that
// costs are cheap (a step is ~1-2 ms with 200 wrecks, navigation.js).
// (Automated browser specs that look at the game once per rendered frame
// may pin a finer cap, ?maxdt=0.1, in a dev build only: a software-rendered
// test frame takes ~0.4 s. Players always get 0.25 s.)
const devMaxDt = import.meta.env.DEV ? Number(params.get("maxdt")) : NaN;
const STEP = 1 / 60, MAX_DT = devMaxDt >= STEP && devMaxDt <= 0.25 ? devMaxDt : 0.25, MAX_STEPS = Math.round(MAX_DT / STEP);
// Render interpolation: the moving cars and the camera are drawn between
// their last two simulation steps (by the time left in the accumulator),
// then put back - so a 120 / 144 Hz display, which gets a step only every
// 2-3 frames, shows even motion instead of stop / jump. Drawing only: the
// simulation never sees the blended values.
const interp = { run: -1, prev: new Map(), cam: null };
function interpBodies() {
  const list = [sim.player, ...sim.police];
  if (sim.target) list.push(sim.target);
  if (sim.carriers) list.push(...sim.carriers);
  if (sim.city?.traffic) list.push(...sim.city.traffic);
  return list;
}
function snapshotForInterp() {
  if (interp.run !== sim.runNumber) {
    interp.run = sim.runNumber;
    interp.prev.clear();
  }
  for (const b of interpBodies()) {
    const q = interp.prev.get(b);
    if (q) (q.x = b.x), (q.z = b.z), (q.y = b.y || 0), (q.a = b.angle || 0);
    else interp.prev.set(b, { x: b.x, z: b.z, y: b.y || 0, a: b.angle || 0 });
  }
  const cam = sim.cameraRig?.camera;
  if (cam) (interp.cam ||= { p: cam.position.clone(), q: cam.quaternion.clone() }), interp.cam.p.copy(cam.position), interp.cam.q.copy(cam.quaternion);
}
// Blend to alpha (0..1 between the previous and the current step); returns
// a function that restores the current values.
function applyInterp(alpha) {
  if (interp.run !== sim.runNumber || alpha <= 0 || alpha >= 1) return () => {};
  const saved = [];
  const k = 1 - alpha;
  for (const b of interpBodies()) {
    const q = interp.prev.get(b);
    if (!q) continue;
    const dx = b.x - q.x, dz = b.z - q.z;
    if (dx * dx + dz * dz > 100) continue; // (a teleport: not blended)
    saved.push([b, b.x, b.z, b.y, b.angle]);
    b.x -= dx * k;
    b.z -= dz * k;
    if (b.y != null) b.y -= (b.y - q.y) * k;
    if (b.angle != null) {
      let da = b.angle - q.a;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      b.angle -= da * k;
    }
  }
  const cam = sim.cameraRig?.camera;
  let camSaved = null;
  if (cam && interp.cam && cam.position.distanceToSquared(interp.cam.p) < 400) {
    camSaved = { p: cam.position.clone(), q: cam.quaternion.clone() };
    cam.position.lerpVectors(interp.cam.p, camSaved.p, alpha);
    cam.quaternion.slerpQuaternions(interp.cam.q, camSaved.q, alpha);
    cam.updateMatrixWorld(true);
  }
  return () => {
    for (const [b, x, z, y, a] of saved) (b.x = x), (b.z = z), (b.y = y), (b.angle = a);
    if (camSaved) cam.position.copy(camSaved.p), cam.quaternion.copy(camSaved.q), cam.updateMatrixWorld(true);
  };
}
// V1.9 frame-rate governor: aim for 30+ FPS. If frames run slow for a while
// the city budget (pedestrians, traffic, parked cars) is cut and, on phones,
// the render resolution drops a step; when there is headroom again it is
// slowly given back. Gameplay (police, physics) is never changed.
const perf = {
  profile,
  level: 1,
  frameMs: 16.7,
  slowFor: 0,
  fastFor: 0,
  pixelRatio: renderer ? renderer.renderer.getPixelRatio() : 1,
  changes: [],
};
function govern(dtMs) {
  perf.frameMs += (Math.min(dtMs, 100) - perf.frameMs) * 0.1;
  perf.slowFor = perf.frameMs > 33.4 ? perf.slowFor + dtMs / 1000 : 0;
  perf.fastFor = perf.frameMs < 22 ? perf.fastFor + dtMs / 1000 : 0;
  let level = perf.level;
  if (perf.slowFor > 1.5 && level > 0.4) level = Math.max(0.4, level - 0.2);
  else if (perf.fastFor > 6 && level < 1) level = Math.min(1, level + 0.1);
  else return;
  perf.slowFor = perf.fastFor = 0;
  perf.level = level;
  sim.cityBudget = cityBudget(profile, level);
  if (sim.city) sim.city.budget = sim.cityBudget;
  if (renderer && mobile) {
    // (14th round: never finer than the chosen graphics quality.)
    const ratio = Math.min(devicePixelRatio, level < 0.7 ? 1 : renderer.quality?.on ? renderer.quality.pixelRatio : 1.5);
    if (ratio !== perf.pixelRatio) {
      perf.pixelRatio = ratio;
      renderer.renderer.setPixelRatio(ratio);
      renderer.resize();
    }
  }
  perf.changes.push({
    at: Math.round(performance.now()),
    level,
    fps: Math.round(1000 / perf.frameMs),
  });
}
// Developer FPS display (mobile testing): ?fps, or "FPS 표시" in the pause
// menu (remembered). Shows the frame rate over the last half second, the
// average and worst frame time, the render size and pixel ratio, the
// orientation, draw calls and triangles, and the frame-rate governor's
// level. Measuring costs nothing when it is off.
const fpsBox = document.querySelector("#fps");
const fpsButton = document.querySelector("#fps-toggle");
const fpsKey = "chase-city-fps";
const fpsMeter = { on: false, frames: 0, sum: 0, worst: 0, since: 0 };
function setFps(on, remember = false) {
  fpsMeter.on = on;
  if (fpsBox) fpsBox.hidden = !on;
  if (fpsButton) {
    fpsButton.textContent = on ? "FPS 표시 ON" : "FPS 표시 OFF";
    fpsButton.setAttribute("aria-pressed", String(on));
  }
  if (remember)
    try {
      localStorage.setItem(fpsKey, on ? "on" : "off");
    } catch {}
}
setFps(
  params.has("fps") ||
    (() => {
      try {
        return localStorage.getItem(fpsKey) === "on";
      } catch {
        return false;
      }
    })(),
);
fpsButton?.addEventListener("click", () => setFps(!fpsMeter.on, true));
// Weather (test build): auto (the run picks day or night, as before),
// day, night, snow (day), rain (day). Remembered; ?weather=... for links.
// Only the look changes (car handling stays as it is for now).
const wxKey = "chase-city-weather";
const wxModes = ["auto", "day", "night", "snow", "rain"];
const wxStartFixed = sim.fixedTimeOfDay;
function setWeather(mode, remember = false) {
  if (!wxModes.includes(mode)) mode = "auto";
  const tod = mode === "night" ? "night" : mode === "auto" ? null : "day";
  sim.fixedTimeOfDay = tod ?? wxStartFixed;
  if (tod) sim.timeOfDay = tod;
  renderer?.setWeather(mode === "snow" || mode === "rain" ? mode : "clear");
  for (const b of document.querySelectorAll("[data-wx]")) b.setAttribute("aria-pressed", String(b.dataset.wx === mode));
  if (remember)
    try {
      localStorage.setItem(wxKey, mode);
    } catch {}
}
for (const b of document.querySelectorAll("[data-wx]")) b.addEventListener("click", () => setWeather(b.dataset.wx, true));
// Graphics quality buttons (options): picture only, at once, remembered.
function setQuality(id, remember = false) {
  if (!renderer?.quality) return;
  if (id === "off") renderer.quality.off();
  else renderer.quality.set(id);
  perf.pixelRatio = renderer.renderer.getPixelRatio();
  for (const b of document.querySelectorAll("[data-quality]")) b.setAttribute("aria-pressed", String(b.dataset.quality === renderer.quality.id));
  if (remember)
    try {
      localStorage.setItem(QUALITY_KEY, id);
    } catch {}
}
for (const b of document.querySelectorAll("[data-quality]")) b.addEventListener("click", () => setQuality(b.dataset.quality, true));
for (const b of document.querySelectorAll("[data-quality]")) b.setAttribute("aria-pressed", String(b.dataset.quality === renderer?.quality?.id));
// C's new city look (review, 15th round): picture only, at once, remembered.
function setStreet(on, remember = false) {
  if (!renderer?.quality) return;
  renderer.quality.setStreet(on);
  for (const b of document.querySelectorAll("[data-street]")) b.setAttribute("aria-pressed", String((b.dataset.street === "on") === renderer.quality.streetOn));
  if (remember)
    try {
      localStorage.setItem(STREET_KEY, on ? "on" : "off");
    } catch {}
}
for (const b of document.querySelectorAll("[data-street]")) b.addEventListener("click", () => setStreet(b.dataset.street === "on", true));
setStreet(renderer?.quality?.streetOn);
setWeather(
  params.get("weather") ||
    (() => {
      try {
        return localStorage.getItem(wxKey) || "auto";
      } catch {
        return "auto";
      }
    })(),
);
function meterFps(ms, dtMs) {
  if (!fpsMeter.on || !fpsBox) return;
  if (dtMs > 0 && dtMs < 1000) {
    fpsMeter.frames++;
    fpsMeter.sum += dtMs;
    fpsMeter.worst = Math.max(fpsMeter.worst, dtMs);
  }
  if (ms - fpsMeter.since < 500) return;
  const fps = fpsMeter.frames ? (1000 * fpsMeter.frames) / fpsMeter.sum : 0;
  const r = renderer?.renderer, info = r?.info.render, ratio = r?.getPixelRatio() ?? 1;
  fpsBox.textContent =
    `FPS ${fps.toFixed(0)}  avg ${(fpsMeter.sum / Math.max(1, fpsMeter.frames)).toFixed(1)}ms  max ${fpsMeter.worst.toFixed(0)}ms\n` +
    `${innerWidth}x${innerHeight} ${innerWidth < innerHeight ? "세로" : "가로"}  dpr ${devicePixelRatio.toFixed(2)} → ${ratio.toFixed(2)}\n` +
    `draw ${info?.calls ?? "-"}  tri ${info ? (info.triangles / 1000).toFixed(0) + "k" : "-"}  lvl ${perf.level.toFixed(1)}  ${profile}${renderer?.gfx?.on ? "  재질" : ""}`;
  fpsBox.className = fps < 25 ? "bad" : fps < 45 ? "slow" : "";
  fpsMeter.frames = fpsMeter.sum = fpsMeter.worst = 0;
  fpsMeter.since = ms;
}
function frame(ms) {
  requestAnimationFrame(frame);
  meterFps(ms, ms - last);
  const dt = last ? Math.min((ms - last) / 1000, MAX_DT) : 0;
  const last0 = last;
  if (state === "running" && last) govern(ms - last);
  last = ms;
  // (CHAOS MODE's mission cards never hold the game: it runs on under them.)
  const simFrom = devPanel ? performance.now() : 0;
  if (state === "running") {
    accumulator += dt;
    let steps = 0;
    while (accumulator >= STEP) {
      if (steps === MAX_STEPS) {
        accumulator %= STEP; // (the rest of a hitch is dropped, not replayed)
        break;
      }
      snapshotForInterp();
      sim.update(STEP, input);
      renderer?.locations?.step(sim, STEP);
      accumulator -= STEP;
      steps++;
      if (sim.result) {
        state = "over";
        audio.finish(sim.result === "success", sim);
        if (sim.result === "arrested") {
          // BUSTED: hold the frozen scene of officers covering the boxed-in
          // car for a moment, with the lights flashing, before the result.
          const run = sim.runNumber;
          document.body.classList.add("busted");
          setTimeout(() => {
            if (state === "over" && sim.runNumber === run && sim.result)
              practice ? finishPractice() : finishRun();
          }, 900);
        } else practice ? finishPractice() : finishRun();
        break;
      }
    }
  } else accumulator = 0;
  if (devPanel && state === "running" && last0) devPanel.perf.frame(ms - last0, performance.now() - simFrom);
  if (state === "running") {
    audio.update(sim);
    if (sim.escape.phase === "open" && audio.escapeRun !== sim.runNumber) {
      audio.escapeRun = sim.runNumber;
      audio.voice("tone", 1, 784);
      audio.voice("tone", 1, 1046, 0.15);
    }
  }
  if (state === "running") {
    // (A parcel picked up or a practice checkpoint passed: a chime.)
    const taken = sim.pickups.filter((q) => q.taken).length + (sim.checkpoints || []).filter((q) => q.passed).length;
    if (taken > (frame.taken || 0)) audio.voice("tone", 1, 988);
    frame.taken = taken;
  } else frame.taken = 0;
  updateCoach(state === "ready" ? {} : sim, (mood) => audio.missionCue(mood === "ok" ? "clear" : "start"));
  ui.update(sim, renderer?.guidanceView);
  // (The banner's clock: real time while the game runs, unclamped by
  // MAX_DT so a slow device does not stretch a card.)
  ui.frameDt = state === "running" && last0 ? (ms - last0) / 1000 : 0;
  ui.chaosHud(sim, renderer?.chaosMarks);
  ui.decoyHud(renderer?.decoyMark);
  if (state === "running" || state === "ready") renderer?.locations?.render(state === "running" ? dt : 0, sim);
  const restore = state === "running" ? applyInterp(accumulator / STEP) : () => {};
  try {
    renderer?.render(
      sim,
      state === "running" || state === "ready" ? dt : 0,
      state === "running",
    );
  } finally {
    restore();
  }
}
// V2.0 4th round: the developer test panel (?dev only: a section of the
// options popup; ui/dev-test-panel.js). Without ?dev it is never built.
// (mode: any standard mode or CHAOS MODE, 9th round - every car and mode
// can be tried at once, without owning the car or the GOLD trophy.)
function devNewRun({ map, vehicle, seed, first, mode }) {
  if (!renderer) return;
  menus.hideOptions();
  if (state === "running" || state === "paused") recordStats("restart");
  if (isStageMap(map)) {
    sim.stageMap = map;
    progress.setLastMap(map);
  }
  if (PLAYER_LINEUP.includes(vehicle)) progress.selectVehicle(vehicle);
  // (The run's first mission: the panel's choice, this run only.)
  const keep = CHAOS_DEV.first;
  CHAOS_DEV.first = first || null;
  const id = DEV_MODES.some((m) => m.id === mode) ? mode : CHAOS_MISSION;
  newRun(id, Number.isFinite(seed) ? seed : undefined);
  CHAOS_DEV.first = keep;
  progress.setLastMission(id);
  ui.setMissionHud(sim, missionNumber());
  if (devPanel) devPanel.perf.n = devPanel.perf.i = 0; // (the read-out starts over)
  startGame();
}
const DEV_MODES = [...STANDARD_MODES.map((m) => ({ id: m.mission, name: m.label })), { id: CHAOS_MISSION, name: "CHAOS MODE" }];
const devPanel =
  params.has("dev") && renderer
    ? mountDevPanel({
        sim,
        renderer: () => renderer,
        state: () => state,
        maps: MODE_MAPS.filter((id) => isStageMap(id)).map((id) => ({ id, name: `${MAP_TABLE[id]?.name || id} (${id})` })),
        vehicles: PLAYER_LINEUP.map((id) => ({ id, name: `${getVehicle(id).name} (${id})` })),
        modes: DEV_MODES,
        newRun: devNewRun,
        account: {
          progress,
          economy,
          // After a change: the wallet, the main screen, and (between
          // games) the city rebuilt for a newly selected car.
          changed: ({ vehicle = false } = {}) => {
            ui.setWallet(progress.credits);
            menus.setHomeCoins(progress.credits);
            if (!menus.titlePage.hidden) menus.renderWallet();
            if (vehicle && (state === "ready" || state === "over")) {
              newRun(sim.missionId);
              ui.setMissionHud(sim, missionNumber());
              menus.setHomeVehicle(progress.selectedVehicle);
              return "now";
            }
            return vehicle ? "next" : null;
          },
        },
        build: `${typeof __BUILD_COMMIT__ !== "undefined" ? __BUILD_COMMIT__ : "dev"} ${location.host}`,
      })
    : null;
// (Developer panel: the local play statistics, view / export / reset.)
if (devPanel) mountStatsSection(devPanel.section, stats);
if (renderer) briefing();
requestAnimationFrame(frame);
// Opt-in diagnostics for automated local tests; never enabled by normal play.
if (import.meta.env.DEV && new URLSearchParams(location.search).has("debug"))
  window.__CHASE__ = {
    sim,
    devConfig: DEV_CONFIG,
    economy,
    shop,
    input,
    renderer,
    audio,
    perf,
    progress,
    stats,
    ads,
    ui,
    menus,
    licencePage,
    startPractice,
    chooseMission,
    chooseMap,
    chooseMapMission,
    showTrophies,
    get state() {
      return state;
    },
  };
