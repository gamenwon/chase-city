// The real game renderer, city, camera and driving, with nothing on top:
// the STARTER proposal as it looks in play. Runs in a frame of the
// review page, which tells it what to show (postMessage).
//   cmd: { design: "old"|"retro-high"|"retro", lineup, drive, night, turn,
//          size: "A"|"B"|"C" (render/view-test.js), hull: show collision }
// ?chase: with police and everything breakable, for the size comparison.
// (retro is the in-game LOW model, retro-high the display model.)
import { Simulation } from "../../game/simulation.js";
import { mapLayout, mapGenerator, getMap, DEFAULT_MAP } from "../../world/maps.js";
import { CityRenderer } from "../../render/scene.js";
import { measure, makeCar, MODELS } from "./measure.js";
import { CONFIG } from "../../game/config.js";
import * as THREE from "three";

const NAMES = { old: "기존", "retro-high": "HIGH", retro: "LOW" };
const map = getMap(DEFAULT_MAP), phone = Math.min(innerWidth, innerHeight) < 600, chase = new URLSearchParams(location.search).has("chase");
const sim = new Simulation(mapLayout(map.id), { city: true, cityProfile: phone ? "mobile" : "desktop", mission: chase ? "cityChaos" : "parcels", stageMap: map.id, vehicle: "starter", timeOfDay: "day", cityGenerator: mapGenerator, seed: 3, helicopter: false });
const view = new CityRenderer(document.querySelector("#game"), sim.layout, { mobile: phone, theme: map.theme, gfx: true });
sim.cameraRig = view.cameraRig;
view.attachLocations(sim);
view.cameraRig.update(sim.player, 0);
sim.start();
// Parked on an open crossing the game's camera sees freely.
const home = { x: 17, z: -17 };
const cmd = { design: "retro", lineup: false, drive: false, night: false, turn: 0, zoom: 1, size: "A", hull: false, hold: false };
const keys = { left: false, right: false }, press = (k, on) => (keys[k] = on);
for (const t of ["keydown", "keyup"]) addEventListener(t, (e) => {
  const k = { ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right" }[e.code];
  if (k) press(k, t === "keydown"), e.preventDefault();
});
addEventListener("pointerdown", (e) => press(e.clientX < innerWidth / 2 ? "left" : "right", true));
for (const t of ["pointerup", "pointercancel", "blur"]) addEventListener(t, () => (keys.left = keys.right = false));

// All three side by side on the road, the camera on the middle.
let row = [];
const tags = document.querySelector("#tags");
async function lineup(on) {
  for (const m of row) view.scene.remove(m.car);
  row = [];
  tags.innerHTML = "";
  if (!on) return;
  await Promise.all(MODELS.map((id) => view.loadStarterDesign(id)));
  if (!cmd.lineup) return;
  row = MODELS.map((id) => {
    const car = makeCar(view, id);
    view.scene.add(car);
    const tag = document.createElement("span");
    tag.textContent = NAMES[id];
    tags.append(tag);
    return { id, car, tag };
  });
}
function restart() {
  sim.reset(sim.missionId, "starter");
  sim.fixedTimeOfDay = sim.timeOfDay = cmd.night ? "night" : "day";
  sim.start();
}
addEventListener("message", (e) => {
  if (e.source !== parent) return;
  if (e.data?.type === "starter-stills") return void stills();
  if (e.data?.type === "starter-measure") return void runMeasure();
  if (e.data?.type !== "starter") return;
  apply(e.data.cmd);
});
function apply(next) {
  const was = { ...cmd };
  for (const k of Object.keys(cmd)) if (k in next) cmd[k] = next[k];
  view.setStarterDesign(cmd.design);
  if (cmd.size !== was.size) view.setViewTest(cmd.size);
  if (cmd.lineup !== was.lineup) lineup(cmd.lineup);
  if (cmd.night !== was.night) sim.fixedTimeOfDay = sim.timeOfDay = cmd.night ? "night" : "day";
  if (cmd.drive && !was.drive && !was.hold) restart();
  if (cmd.drive) cmd.hold = false;
}
const v = new THREE.Vector3();
// Where the game's collisions happen: a circle under each car, the same in
// every size.
const rings = [];
function hulls() {
  const cars = cmd.hull ? [[sim.player, CONFIG.radius, 0x38e0ff], ...sim.police.filter((c) => c.state === "active").map((c) => [c, CONFIG.policeRadius, 0xff5a4a])] : [];
  cars.forEach(([c, r, color], i) => {
    const m = (rings[i] ||= view.scene.add(new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.95, depthTest: false }))).children.at(-1));
    m.renderOrder = 50, m.visible = true, m.material.color.setHex(color), m.scale.setScalar(r), m.position.set(c.x, (c.y || 0) + 0.1, c.z);
  });
  for (let i = cars.length; i < rings.length; i++) rings[i].visible = false;
}
// This very moment in all three sizes.
function stills() {
  const s = view.renderer.domElement, images = {}, near = {}, side = Math.round(Math.min(s.width, s.height) * 0.4);
  for (const id of ["A", "B", "C"]) {
    view.setViewTest(id);
    // (Twice: labels and markers are placed with the camera of the frame before.)
    for (let i = 0; i < 2; i++) view.render(sim, 0, false);
    images[id] = s.toDataURL("image/jpeg", 0.9);
    // The same picture cut around the car.
    const c = Object.assign(document.createElement("canvas"), { width: side, height: side }), at = view.cameraRig.playerScreen(sim.player);
    c.getContext("2d").drawImage(s, ((at.x + 1) / 2) * s.width - side / 2, ((1 - at.y) / 2) * s.height - side / 2, side, side, 0, 0, side, side);
    near[id] = c.toDataURL("image/jpeg", 0.92);
  }
  view.setViewTest(cmd.size);
  parent.postMessage({ type: "starter-stills", images, near }, "*");
}
// Zoomed in: the same camera and angle through a longer lens, the cars in
// the middle. At 1 it is exactly the game's framing.
function lens(p) {
  const cam = view.cameraRig.camera, on = cmd.zoom > 1;
  if (!on && cam.zoom === 1) return;
  cam.zoom = cmd.zoom;
  cam.clearViewOffset();
  cam.updateMatrixWorld(true);
  if (!on) return;
  v.set(p.x, (p.y || 0) + 0.6, p.z).project(cam);
  cam.setViewOffset(innerWidth, innerHeight, (v.x * innerWidth) / 2, (-v.y * innerHeight) / 2, innerWidth, innerHeight);
}
let measuring = false;
async function runMeasure() {
  if (measuring) return;
  measuring = true;
  const say = (m) => parent.postMessage({ type: "starter-measure", ...m }, "*"), was = { ...cmd };
  try {
    apply({ lineup: false, drive: false, night: false, zoom: 1 });
    place();
    say({ result: await measure(view, sim, home, (k) => say({ progress: k })) });
  } catch (error) {
    console.error(error);
    say({ error: String(error) });
  }
  measuring = false;
  apply(was);
}
function place() {
  const p = sim.player;
  p.speed = p.vx = p.vz = p.turn = 0;
  Object.assign(p, { x: home.x, z: home.z, y: 0, angle: cmd.turn });
  view.cameraRig.update(p, 5);
  lens(p);
}
let last = 0, acc = 0, slow = 0;
function frame(ms) {
  requestAnimationFrame(frame);
  if (measuring) return;
  const dt = last ? Math.min((ms - last) / 1000, 0.25) : 0;
  last = ms;
  view.resize();
  const p = sim.player;
  if (cmd.drive) {
    for (acc += dt; acc >= 1 / 60; acc -= 1 / 60) {
      sim.update(1 / 60, keys);
      view.locations?.step(sim, 1 / 60);
    }
    p.health = 100;
    if (sim.result) restart();
    lens(p);
  } else if (!cmd.hold) place();
  view.locations?.render(cmd.drive ? dt : 0, sim);
  if (row.length) {
    // (Across the screen: the camera looks from +x +z.)
    const d = view.cameraRig.mobile ? [26, 40] : [30, 46], l = Math.hypot(...d), nx = d[1] / l, nz = -d[0] / l;
    row.forEach((r, i) => {
      const k = (i - (row.length - 1) / 2) * (view.cameraRig.mobile ? 3.6 : 4.3);
      r.car.position.set(home.x + nx * k, p.y || 0, home.z + nz * k);
      r.car.rotation.set(0, cmd.turn, 0);
    });
  }
  // (The player's own car makes room; its place is the camera's aim.)
  view.player.children[0].visible = !row.length;
  hulls();
  view.render(sim, dt, cmd.drive);
  if (row.length) {
    for (const r of row) {
      v.copy(r.car.position).setY(0).project(view.camera);
      const side = v.x * 0.5 + 0.5;
      r.tag.style.left = `${side * innerWidth}px`;
      r.tag.style.top = `${(0.5 - v.y * 0.5) * innerHeight + (22 + 20 * cmd.zoom)}px`;
    }
  }
  if (slow++ === 2) parent.postMessage({ type: "starter-ready" }, "*");
}
apply({ design: "retro" });
requestAnimationFrame(frame);
if (import.meta.env.DEV) window.__DRIVE__ = { sim, view, cmd, apply, runMeasure, hulls, home };
