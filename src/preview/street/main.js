// The graphics test district: the real game (rules, driving, damage,
// camera) with its picture made in several ways. Everything new wraps the
// renderer from outside; no file of the game is changed for it.
//   ?bench=<preset>  one measured run, reported to the page that framed it
import * as THREE from "three";
import { Simulation } from "../../game/simulation.js";
import { getMap, DEFAULT_MAP } from "../../world/maps.js";
import { CityRenderer } from "../../render/scene.js";
import { look as size } from "../../render/view-test.js";
import { CONFIG } from "../../game/config.js";
import { loadMid, buildMid } from "../../render/vehicles/mid.js";
import { siteLayout, START } from "./site.js";
import { PRESETS, TIERS, TIER_NAMES, Governor } from "./presets.js";
import { Post } from "./post.js";
import { Look } from "./look.js";
import { loadBlock } from "./block.js";
import { Quarter } from "./quarter.js";
import { StreetFx } from "./fx.js";
import { StreetSet } from "./set.js";
import { slimPolice, FAR, fleetMaterial } from "./fleet.js";
import { replay, REPLAY } from "./replay.js";
import { bench } from "./bench.js";
import { stress, weaken, STRESS } from "./stress.js";
import { loadHigh } from "../../render/vehicles/high.js";
import { LOW_VEHICLES } from "../../render/vehicles/low.js";
import { poseRig } from "../../render/vehicles/rig.js";
import { destroyerTruck } from "../../render/cartoon.js";
import { GAME_SCALE } from "../starter/stage.js";
import { LINEUPS, arrange, clear } from "./lineup.js";
import { Fleet } from "../../render/fleet/fleet.js";
import { Show } from "./show.js";
import { panel } from "./panel.js";

const query = new URLSearchParams(location.search), testing = query.get("bench");
const hard = query.has("city");
const map = getMap(DEFAULT_MAP), phone = Math.min(innerWidth, innerHeight) < 600, layout = siteLayout(), clock = performance.now.bind(performance);
if (hard) weaken(layout);
if (testing) {
  // (With buffers of its own for the picture the screen needs no smoothing
  // of its own: what the game would ask for on starting in that option.)
  const get = HTMLCanvasElement.prototype.getContext;
  if (PRESETS[testing]?.post) HTMLCanvasElement.prototype.getContext = function (k, a) { return get.call(this, k, this.id === "game" ? { ...a, antialias: false } : a); };
  // (The same dice and the same clock in every measured run.)
  // (Two lots of dice: what is drawn must never change what happens.)
  const s = [12345, 54321];
  let t = 0, who = 0;
  Math.random = () => ((s[who] = (Math.imul(s[who] ^ (s[who] >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0) / 4294967296);
  // (again: from the first throw, so what loading used up does not count.)
  window.__dice = (k, again) => (again && ((s[0] = 12345), (s[1] = 54321)), (who = k));
  performance.now = () => t, (Date.now = () => 1.7e12 + t), (window.__tick = (ms) => (t += ms));
}
const sim = new Simulation(layout, { city: true, cityProfile: phone ? "mobile" : "desktop", mission: "cityChaos", stageMap: map.id, vehicle: "starter", timeOfDay: "day", cityGenerator: () => layout, seed: 3, helicopter: false });
const view = new CityRenderer(document.querySelector("#game"), sim.layout, { mobile: phone, theme: map.theme, gfx: true }), R = view.renderer;
sim.cameraRig = view.cameraRig;
view.attachLocations(sim);
const gameRatio = R.getPixelRatio();

export const state = { preset: "old", night: false, drive: false, zoom: 1, size: 1, hull: false, outer: "low", vehicle: "starter", fleet: true, lineup: null, tier: "auto", ...PRESETS.old };
const post = new Post(R), raw = R.render.bind(R);
let look = null, hero = null, quarter = null, fx = null, set = null, dt = 0, tier = null, lamps = null;
R.info.autoReset = false;
R.render = (scene, camera) => {
  if (scene !== view.scene || R.getRenderTarget()) return raw(scene, camera);
  if (look) dress();
  view.backdrop.setStyle({ now: "full", none: "none", low: "low" }[state.outer]);
  if (post.on) post.render(raw, scene, camera);
  else raw(scene, camera);
};
// Everything of ours that must know where things are this frame.
function dress() {
  look.follow(), hero.update(sim, dt), quarter.update(), fx.update(sim, dt), set.update(sim, dt);
  if (!state.on || !state.police) return;
  const cam = view.camera, k = (3 * cam.zoom * R.domElement.height) / (2 * Math.tan((cam.fov * Math.PI) / 360));
  for (const m of view.police) m.visible && m.userData.lod?.(k / m.position.distanceTo(cam.position) < FAR);
}
async function prepare() {
  if (look) return;
  lamps = sim.city.props.filter((p) => p.kind === "lamp").map((p) => ({ x: p.x + Math.sin(p.angle) * 1.1, z: p.z + Math.cos(p.angle) * 1.1 }));
  const f = new StreetFx(view), h = await loadBlock(view, sim, f);
  await loadMid("starter");
  if (look) return;
  (fx = f), (hero = h), (quarter = new Quarter(view, layout)), (set = new StreetSet(view, layout)), (look = new Look(view, layout, lamps, quarter.list.map((i) => layout.buildings[i])));
}
const police = view.addPoliceCar.bind(view), proposal = view.starterProposal.bind(view), time = view.applyTimeOfDay.bind(view);
view.addPoliceCar = () => {
  if (view.fleet || !state.on || !state.police) return police();
  const car = slimPolice(view, look.env);
  return view.scene.add(car), car;
};
// (Every vehicle can be looked at on the road; the driving stays STARTER's,
// so the scripted drives compare.)
view.starterProposal = (design) => {
  const night = view.tod === "night", env = state.on && state.env ? look.env : view.gfx.env;
  const id = state.vehicle;
  if (design === "old") return id === "boss" ? view.gfx.model(destroyerTruck) : view.gfx.vehicle(id);
  if (design === "retro-high" && id !== "starter") {
    const H = view.starterHigh, M = (view.superMaterial ||= H.sculptMaterial(H.glossEnvironment(R)));
    (M.envMapIntensity = night ? 0.3 : 0.6);
    const car = H.buildHigh(id, { material: M });
    return car.scale.setScalar(GAME_SCALE[id] || 1), car;
  }
  if (design === "mid") { const car = buildMid(id, { env }); return car.traverse((o) => o.isMesh && o.material.userData.env && (o.material.envMapIntensity = night ? 0.8 : 0.85)), car; }
  const car = proposal(design, id);
  if (state.on && state.env) car.traverse((o) => { if (o.isMesh && o.material.envMap) (o.material.envMap = env), (o.material.envMapIntensity = design === "retro" ? 0.6 : 0.75), (o.material.needsUpdate = true); });
  return car;
};
view.applyTimeOfDay = (t) => {
  time(t);
  if (look?.on) relight();
};
function relight() {
  const night = view.tod === "night", M = view.gfx.vehicleMats;
  look.set(true, night, state), post.grade(night), state.post || (R.toneMappingExposure = post.exposure);
  hero.setEnv(look.env, night, night ? 0.5 : 0.4), Object.assign(quarter.road.material, { envMap: look.env, envMapIntensity: 0.3 }), set.set(true, night), (set.material.envMap = look.env), (set.material.envMapIntensity = 0.35);
  for (const m of Object.values(M)) (m.envMap = look.env || view.gfx.env), (m.envMapIntensity = (night ? 0.7 : 0.9) * (m.userData.env ?? 1));
  if (fleetMaterial()) fleetMaterial().envMap = look.env, (fleetMaterial().envMapIntensity = night ? 0.45 : 0.4);
  view.playerModelId = null; // (its paint mirrors the new surroundings)
  view.night.pools.material.opacity = 0.16;
}
export const governor = new Governor((at) => fineness(at));
function fineness(at) {
  if (!state.on) { tier = null; R.setPixelRatio(gameRatio); view.resize(); return; }
  tier = TIERS[state.tiers](phone)[at];
  R.setPixelRatio(Math.min(devicePixelRatio, tier.pr)), view.resize();
  post.configure({ samples: tier.samples, scale: tier.scale, levels: tier.levels, bloom: state.bloom, grade: state.grade });
  look.shadow = state.fit ? { half: phone ? 38 : 46, map: tier.shadow } : { half: 90, map: tier.shadow };
  look.setShadow(look.shadow.half, look.shadow.map, state.fit ? -0.0004 : -0.001, state.fit ? 0.05 : 0);
}
let wanted = 0, fleet = null;
export async function apply(next) {
  const me = ++wanted;
  if (next.preset && next.preset !== state.preset) next = { ...PRESETS[next.preset], tier: "auto", ...next };
  const now = { ...state, ...next };
  if (now.on) await prepare();
  if (now.car === "high" || (now.car !== "old" && !LOW_VEHICLES.includes(now.vehicle))) await view.loadStarterDesign("retro-high"), await loadHigh(now.vehicle);
  if (now.car === "low" && LOW_VEHICLES.includes(now.vehicle)) await view.loadStarterDesign("retro");
  if (now.car === "mid" && LOW_VEHICLES.includes(now.vehicle)) await loadMid(now.vehicle);
  if (me !== wanted && !("preset" in next)) return;
  const was = { ...state };
  Object.assign(state, now);
  // (A proposal has no in-game models yet: its display model stands in.)
  if (state.car !== "old" && !LOW_VEHICLES.includes(state.vehicle)) state.car = "high";
  view.starterDesign = { old: state.vehicle === "starter" ? null : "old", high: "retro-high", low: "retro", mid: "mid" }[state.car], (view.playerModelId = null);
  view.setFleet(state.fleet && state.car !== "old" ? (fleet ||= await Fleet.load(view.gfx.vehicleMats)) : null);
  if (state.night !== was.night) sim.fixedTimeOfDay = sim.timeOfDay = state.night ? "night" : "day";
  if (state.on !== was.on || state.police !== was.police) {
    for (const m of view.police) view.scene.remove(m);
    for (const slot of view.policeVariants || []) for (const m of Object.values(slot || {})) view.scene.remove(m);
    (view.police = []), (view.policeVariants = []);
  }
  post.on = !!(state.on && state.post), (R.toneMapping = state.on && !state.post ? THREE.CustomToneMapping : THREE.ACESFilmicToneMapping);
  if (!post.on) post.dispose();
  if (look) {
    if (state.on) await hero.load(state.house);
    hero.own(!!state.on), state.on && (hero.prime(), quarter.dress(hero.material, state.house !== "low")), quarter.own(!!state.on), fx.set(!!state.on, state), set.set(!!state.on, state.night);
    if (state.on) relight();
    else if (was.on) {
      look.set(false), (view.night.pools.material.opacity = poolOpacity);
      for (const m of Object.values(view.gfx.vehicleMats)) m.envMap = view.gfx.env;
      view.gfx.setNight(view.tod === "night");
    }
  }
  if (state.zoom !== was.zoom || state.size !== was.size) resizeLook();
  const steps = state.on ? TIERS[state.tiers](phone).length : 1;
  if (state.preset !== was.preset || state.tier !== was.tier || state.on !== was.on) governor.reset(state.tier === "auto" ? steps : 1, state.tier === "auto" ? 0 : Math.min(state.tier, steps - 1));
  fineness(governor.at);
  if (state.drive && !was.drive) restart(!!script);
  // (Cars brought together stand where they are put until this ends.)
  if (state.lineup || was.lineup) clear(tools), restart(), state.lineup && (clear(tools), Object.assign(sim.player, HERE), view.cameraRig.reset(), view.cameraRig.update(sim.player, 5), arrange(tools, state.lineup));
}
const HERE = { x: START.x, z: START.z + 20.5, angle: START.angle }; // (the open crossing behind the start)
const poolOpacity = view.night.pools.material.opacity;
// Drawn size and closeness only; the rules never see them.
function resizeLook() {
  (size.car = state.size), (size.zoom = state.zoom);
  view.camera = size.zoom === 1 ? view.cameraRig.camera : (view.zoomed ||= new THREE.PerspectiveCamera());
  (view.cameraRig.viewZoom = size.zoom), (view.safeKey = null), view.measureSafeArea(true);
  view.locations?.vehicles?.list.forEach((v) => view.locations.vehicles.pose(v));
  view.syncCamera();
}
const length = hard ? STRESS.seconds : REPLAY.seconds;
let script = null, elapsed = 0;
export function restart(scripted = false) {
  window.__dice?.(0, true);
  sim.reset(sim.missionId, "starter");
  sim.fixedTimeOfDay = sim.timeOfDay = state.night ? "night" : "day";
  view.locations?.buildingCollapse?.reset(); // (what fell in the last run stands again)
  view.reset(), sim.start(), fx?.reset(), set?.reset();
  view.locations && ((view.locations.layout = null), view.attachLocations(sim));
  Object.assign(sim.player, { x: START.x, z: START.z, angle: START.angle, vx: 0, vz: 0 });
  (script = scripted ? (hard ? stress(sim) : replay(sim)) : null), (elapsed = 0);
  view.cameraRig.reset(), view.cameraRig.update(sim.player, 5);
  window.__dice?.(1, true);
}
const keys = { left: false, right: false };
for (const t of ["keydown", "keyup"]) addEventListener(t, (e) => {
  const k = { ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right" }[e.code];
  if (k) (keys[k] = t === "keydown"), e.preventDefault();
});
const canvas = R.domElement;
canvas.addEventListener("pointerdown", (e) => (keys[e.clientX < innerWidth / 2 ? "left" : "right"] = true));
for (const t of ["pointerup", "pointercancel", "blur"]) addEventListener(t, () => (keys.left = keys.right = false));

const rings = [];
function hulls() {
  const cars = state.hull ? [[sim.player, CONFIG.radius, 0x38e0ff], ...sim.police.filter((c) => c.state !== "wreck").map((c) => [c, CONFIG.policeRadius, 0xff5a4a])] : [];
  cars.forEach(([c, r, colour], i) => {
    const m = (rings[i] ||= view.scene.add(new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.95, depthTest: false }))).children.at(-1));
    (m.renderOrder = 50), (m.visible = true), m.material.color.setHex(colour), m.scale.setScalar(r), m.position.set(c.x, (c.y || 0) + 0.12, c.z);
  });
  for (let i = cars.length; i < rings.length; i++) rings[i].visible = false;
}
// One step of the rules and one picture.
export function step(input = script ? script(elapsed) : keys) {
  window.__dice?.(0);
  sim.update(1 / 60, input), view.locations?.step(sim, 1 / 60), (elapsed += 1 / 60);
  sim.player.health = 100, window.__dice?.(1);
}
export function draw(d, running = true) {
  dt = d;
  view.locations?.render(d, sim), hulls(), runRig(d), R.info.reset();
  view.render(sim, d, running);
}
// The boss stands in for the player's car here (its look on the
// road only): tracks turn with the speed, the launcher sweeps slowly.
const rig = { t: 0, left: 0, right: 0 };
function runRig(d) {
  const car = view.player;
  if (!car?.userData.rig) return;
  const p = sim.player, turn = (p.turn || 0) * 1.2;
  (rig.t += d), (rig.left += (p.speed || 0) * d - turn * d), (rig.right += (p.speed || 0) * d + turn * d);
  poseRig(car, { aim: Math.sin(rig.t * 0.7) * 0.9, pitch: 0.08, beacon: rig.t * 6, left: rig.left, right: rig.right });
}
// Time for the broken building and its dust only, unseen.
const settle = (d) => { hero.update(sim, d), fx.update(sim, d); };
export const tools = { settle, sim, view, state, post, apply, restart, step, draw, clock, phone, R, elapsed: () => elapsed, get look() { return look; }, get hero() { return hero; }, get quarter() { return quarter; }, get fx() { return fx; }, governor, TIER_NAMES, setScript: (s) => (script = s), scripted: () => !!script, script: () => script, length, hard, steps: () => (state.on ? TIERS[state.tiers](phone).length : 1), tierNow: () => tier };

const show = (tools.show = new Show(tools));
let last = 0, acc = 0, ui = null;
function frame(ms) {
  requestAnimationFrame(frame);
  const d = last ? Math.min((ms - last) / 1000, 0.25) : 0;
  last = ms;
  if (ui.busy()) return;
  let d2 = 0;
  view.resize();
  if (state.drive) {
    for (acc = Math.min(acc + d, 0.1); acc >= 1 / 60; acc -= 1 / 60) step();
    if (script && elapsed > length) (script = null), ui.changed();
    if (sim.result) restart();
  }
  if (show.on) (d2 = d * show.slow), show.step(d2);
  draw(state.drive ? d : d2, state.drive);
  if (state.on && state.tier === "auto") governor.frame(d);
  ui.frame(d);
}
if (testing) bench(tools, testing, query).catch((e) => (console.error(e), parent.postMessage({ type: "street-bench", error: String(e) }, "*")));
else {
  sim.start(), restart();
  ui = panel(tools);
  tools.ready = apply({ preset: PRESETS[query.get("preset")] ? query.get("preset") : "standard", zoom: 1.2, night: query.has("night"), ...(query.get("car") && { car: query.get("car") }), ...(query.get("show") in LINEUPS && { lineup: query.get("show") }) }).then(() => (ui.changed(), requestAnimationFrame(frame)));
}
if (import.meta.env.DEV) window.__STREET__ = tools;
