// The real game renderer, city, camera and driving, with nothing on top:
// the STARTER proposal as it looks in play. Runs in a frame of the
// review page, which tells it what to show (postMessage).
//   cmd: { design: "old"|"retro", lineup, drive, night, turn }
import { Simulation } from "../../game/simulation.js";
import { mapLayout, mapGenerator, getMap, DEFAULT_MAP } from "../../world/maps.js";
import { CityRenderer } from "../../render/scene.js";
import { loadStarter, starterModel, STARTER_IDS } from "../../render/starter/model.js";
import * as THREE from "three";

const NAMES = { old: "기존", retro: "신규" };
const map = getMap(DEFAULT_MAP), phone = Math.min(innerWidth, innerHeight) < 600;
const sim = new Simulation(mapLayout(map.id), { city: true, cityProfile: phone ? "mobile" : "desktop", mission: "parcels", stageMap: map.id, vehicle: "starter", timeOfDay: "day", cityGenerator: mapGenerator, seed: 3, helicopter: false });
const view = new CityRenderer(document.querySelector("#game"), sim.layout, { mobile: phone, theme: map.theme, gfx: true });
sim.cameraRig = view.cameraRig;
view.attachLocations(sim);
view.cameraRig.update(sim.player, 0);
sim.start();
// Parked on an open crossing the game's camera sees freely.
const home = { x: 17, z: -17 };
const cmd = { design: "retro", lineup: false, drive: false, night: false, turn: 0, zoom: 1 };
const keys = { left: false, right: false }, press = (k, on) => (keys[k] = on);
for (const t of ["keydown", "keyup"]) addEventListener(t, (e) => {
  const k = { ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right" }[e.code];
  if (k) press(k, t === "keydown"), e.preventDefault();
});
addEventListener("pointerdown", (e) => press(e.clientX < innerWidth / 2 ? "left" : "right", true));
for (const t of ["pointerup", "pointercancel", "blur"]) addEventListener(t, () => (keys.left = keys.right = false));

// Both cars side by side on the road, the camera on the middle.
let row = [];
const tags = document.querySelector("#tags");
async function lineup(on) {
  for (const m of row) view.scene.remove(m.car);
  row = [];
  tags.innerHTML = "";
  if (!on) return;
  await Promise.all(STARTER_IDS.map((id) => loadStarter(starterModel(id, view.cameraRig.phone))));
  if (!cmd.lineup) return;
  row = ["old", ...STARTER_IDS].map((id) => {
    const car = id === "old" ? view.gfx.vehicle("starter") : view.starterProposal(id);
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
  if (e.source !== parent || e.data?.type !== "starter") return;
  apply(e.data.cmd);
});
function apply(next) {
  const was = { ...cmd };
  for (const k of Object.keys(cmd)) if (k in next) cmd[k] = next[k];
  view.setStarterDesign(cmd.design);
  if (cmd.lineup !== was.lineup) lineup(cmd.lineup);
  if (cmd.night !== was.night) sim.fixedTimeOfDay = sim.timeOfDay = cmd.night ? "night" : "day";
  if (cmd.drive && !was.drive) restart();
}
const v = new THREE.Vector3();
// Zoomed in: the same camera and angle through a longer lens, the cars in
// the middle. At 1 it is exactly the game's framing.
function lens(p) {
  const cam = view.camera, on = cmd.zoom > 1;
  if (!on && cam.zoom === 1) return;
  cam.zoom = cmd.zoom;
  cam.clearViewOffset();
  cam.updateMatrixWorld(true);
  if (!on) return;
  v.set(p.x, (p.y || 0) + 0.6, p.z).project(cam);
  cam.setViewOffset(innerWidth, innerHeight, (v.x * innerWidth) / 2, (-v.y * innerHeight) / 2, innerWidth, innerHeight);
}
let last = 0, acc = 0, slow = 0;
function frame(ms) {
  requestAnimationFrame(frame);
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
  } else {
    p.speed = p.vx = p.vz = p.turn = 0;
    Object.assign(p, { x: home.x, z: home.z, y: 0, angle: cmd.turn });
    view.cameraRig.update(p, 5);
  }
  lens(p);
  view.locations?.render(cmd.drive ? dt : 0, sim);
  if (row.length) {
    // (Across the screen: the camera looks from +x +z.)
    const d = view.cameraRig.mobile ? [26, 40] : [30, 46], l = Math.hypot(...d), nx = d[1] / l, nz = -d[0] / l;
    row.forEach((r, i) => {
      const k = (i - (row.length - 1) / 2) * 4.3;
      r.car.position.set(home.x + nx * k, p.y || 0, home.z + nz * k);
      r.car.rotation.set(0, cmd.turn, 0);
    });
  }
  // (The player's own car makes room; its place is the camera's aim.)
  view.player.children[0].visible = !row.length;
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
if (import.meta.env.DEV) window.__DRIVE__ = { sim, view, cmd, apply };
