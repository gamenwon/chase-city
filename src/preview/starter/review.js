// The review page: the proposal alone, beside the current STARTER (same
// camera, light and ground), or in the real game (starter-drive.html).
import * as THREE from "three";
import { Stage, makeRenderer, VIEWS, TARGET, aim } from "./stage.js";
import { loadStarter } from "../../render/starter/model.js";

const $ = (s) => document.querySelector(s), press = (b, on) => b.setAttribute("aria-pressed", String(on));
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const PAINTS = [["시그널 옐로우", 0xffaa00], ["레몬", 0xffc800], ["머스터드", 0xd98a00]];
const NOTE = {
  one: "끌어서 돌리고, 휠이나 두 손가락으로 확대합니다.",
  pair: "두 대가 같은 카메라, 조명, 거리로 함께 돌아갑니다.",
  game: "실제 게임 엔진과 카메라 그대로이며, 확대는 같은 각도에서 당겨 본 화면입니다. 주행 중에는 화면 좌우를 누르거나 ← → 키로 방향을 바꿉니다.",
};
const canvas = $("#stage"), cam = new THREE.PerspectiveCamera(26, 1, 0.1, 80);
const TALL = new THREE.Vector3(0, 1.1, 0); // (the current car is the taller one)
let mode = "one", az = VIEWS.quarter.az, el = VIEWS.quarter.el, zoom = 1, to = null, spin = !calm.matches, dirty = true, renderer, stage;

// ------------------------------------------------------------- the studio
function setView(name) {
  const v = VIEWS[name], turn = Math.PI * 2;
  to = { az: az + ((((v.az - az) % turn) + turn * 1.5) % turn) - Math.PI, el: v.el };
  if (calm.matches) (az = to.az), (el = to.el), (to = null);
  setSpin(false);
  document.querySelectorAll("[data-view]").forEach((b) => press(b, b.dataset.view === name));
  dirty = true;
}
function free() {
  to = null;
  document.querySelectorAll("[data-view]").forEach((b) => press(b, false));
  dirty = true;
}
function setSpin(on) {
  spin = on;
  press($("#spin"), on);
  if (on) free();
}
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const setZoom = (z) => ((zoom = clamp(z, 0.7, 3.2)), (dirty = true));
function draw() {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h) return;
  const dpr = Math.min(devicePixelRatio || 1, 2);
  if (renderer.getPixelRatio() !== dpr) renderer.setPixelRatio(dpr);
  const s = renderer.getSize(new THREE.Vector2());
  if (s.x !== w || s.y !== h) renderer.setSize(w, h, false);
  const ids = mode === "pair" ? ["old", "retro"] : ["retro"], stack = ids.length > 1 && w < h * 1.15;
  $("#names").classList.toggle("stack", stack);
  renderer.setScissorTest(true);
  ids.forEach((id, i) => {
    const vw = stack || ids.length < 2 ? w : w / 2, vh = stack ? h / 2 : h, x = stack || !i ? 0 : w / 2, y = stack && !i ? h / 2 : 0;
    cam.aspect = vw / vh;
    cam.updateProjectionMatrix();
    // Far enough for the whole length of the car, whatever the shape.
    const tan = Math.tan((cam.fov * Math.PI) / 360), fit = Math.max((ids.length > 1 ? 1.42 : 1.32) / tan, 1.85 / (tan * cam.aspect));
    aim(cam, az, el, (fit + 0.9) / zoom, ids.length > 1 ? TALL : TARGET);
    stage.show(id);
    renderer.setViewport(x, y, vw, vh);
    renderer.setScissor(x, y, vw, vh);
    renderer.render(stage.scene, cam);
  });
}
let last = 0;
function frame(ms) {
  requestAnimationFrame(frame);
  const dt = Math.min((ms - last) / 1000, 0.1);
  last = ms;
  if (mode === "game") return;
  if (spin && !pointers.size) (az += dt * 0.45), (dirty = true);
  if (to) {
    const k = 1 - Math.exp(-dt * 9);
    (az += (to.az - az) * k), (el += (to.el - el) * k), (dirty = true);
    if (Math.abs(to.az - az) + Math.abs(to.el - el) < 0.002) (az = to.az), (el = to.el), (to = null);
  }
  if (dirty) (dirty = false), draw();
}
const pointers = new Map();
canvas.addEventListener("pointerdown", (e) => {
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, [e.clientX, e.clientY]);
  setSpin(false), free();
});
canvas.addEventListener("pointermove", (e) => {
  const p = pointers.get(e.pointerId);
  if (!p) return;
  const other = [...pointers].find(([id]) => id !== e.pointerId)?.[1];
  if (other) {
    const d = (q) => Math.hypot(q[0] - other[0], q[1] - other[1]) || 1;
    setZoom((zoom * d([e.clientX, e.clientY])) / d(p));
  } else {
    az += (e.clientX - p[0]) * 0.008;
    el = clamp(el + (e.clientY - p[1]) * 0.006, -0.02, 1.5);
  }
  pointers.set(e.pointerId, [e.clientX, e.clientY]);
  dirty = true;
});
for (const t of ["pointerup", "pointercancel", "lostpointercapture"]) canvas.addEventListener(t, (e) => pointers.delete(e.pointerId));
canvas.addEventListener("wheel", (e) => (e.preventDefault(), setZoom(zoom * Math.exp(-e.deltaY * 0.0012))), { passive: false });
canvas.addEventListener("keydown", (e) => {
  const k = { ArrowLeft: [-0.12, 0], ArrowRight: [0.12, 0], ArrowUp: [0, 0.08], ArrowDown: [0, -0.08] }[e.key];
  if (k) setSpin(false), free(), (az += k[0]), (el = clamp(el + k[1], -0.02, 1.5));
  else if (e.key === "+" || e.key === "=") setZoom(zoom * 1.15);
  else if (e.key === "-") setZoom(zoom / 1.15);
  else return;
  e.preventDefault();
});

// ---------------------------------------------------------------- in game
const SCREENS = { pc: [1280, 800], phone: [390, 844] };
let screen = innerWidth < 700 ? "phone" : "pc", view = null;
const game = { design: "retro", lineup: true, drive: false, night: false, turn: 2.4, zoom: 1 };
const send = () => view?.contentWindow?.postMessage({ type: "starter", cmd: { ...game, zoom: game.drive ? 1 : game.zoom, lineup: game.lineup && !game.drive } }, "*");
addEventListener("message", (e) => e.source === view?.contentWindow && e.data?.type === "starter-ready" && send());
function openGame() {
  const [w, h] = SCREENS[screen], fit = $("#fit");
  fit.style.width = `${w}px`, fit.style.height = `${h}px`;
  fit.replaceChildren((view = Object.assign(document.createElement("iframe"), { src: "starter-drive.html", title: "실제 게임 화면" })));
  fitGame();
}
// (Removed when it is not looked at: it is a whole running game.)
const closeGame = () => ($("#fit").replaceChildren(), (view = null));
function fitGame() {
  const [w, h] = SCREENS[screen], box = $("#game"), k = Math.min(box.clientWidth / w, box.clientHeight / h);
  $("#fit").style.transform = `scale(${k}) translate(-50%, -50%)`;
}
function gameButtons() {
  document.querySelectorAll("[data-screen]").forEach((b) => press(b, b.dataset.screen === screen));
  document.querySelectorAll("[data-car]").forEach((b) => (press(b, b.dataset.car === (game.lineup && !game.drive ? "both" : game.design)), (b.disabled = false)));
  press($("#zoom"), game.zoom > 1 && !game.drive), press($("#night"), game.night), press($("#drive"), game.drive);
}
const change = (next) => (Object.assign(game, next), gameButtons(), send());

// --------------------------------------------------------------- controls
function setMode(next) {
  mode = next;
  document.querySelectorAll("[data-mode]").forEach((b) => press(b, b.dataset.mode === mode));
  const g = mode === "game";
  $("#game").hidden = $("#game-tools").hidden = !g;
  $("#studio").hidden = $("#studio-tools").hidden = g;
  $("#names").hidden = mode !== "pair";
  $("#note").textContent = NOTE[mode];
  if (g && !view) openGame();
  if (!g) closeGame();
  dirty = true;
}
document.querySelectorAll("[data-mode]").forEach((b) => (b.onclick = () => setMode(b.dataset.mode)));
document.querySelectorAll("[data-view]").forEach((b) => (b.onclick = () => setView(b.dataset.view)));
document.querySelectorAll("[data-screen]").forEach((b) => (b.onclick = () => ((screen = b.dataset.screen), change({ zoom: game.zoom > 1 ? closeUp() : 1 }), openGame())));
document.querySelectorAll("[data-car]").forEach((b) => (b.onclick = () => change(b.dataset.car === "both" ? { lineup: true, drive: false } : { lineup: false, design: b.dataset.car })));
const closeUp = () => (screen === "phone" ? 2.4 : 3);
$("#zoom").onclick = () => change({ zoom: game.zoom > 1 && !game.drive ? 1 : closeUp(), drive: false });
$("#night").onclick = () => change({ night: !game.night });
$("#turn").onclick = () => change({ turn: game.turn + Math.PI / 4, drive: false });
$("#drive").onclick = () => (change({ drive: !game.drive }), view?.focus());
$("#spin").onclick = () => setSpin(!spin);
PAINTS.forEach(([name, hex], i) => {
  const b = document.createElement("button"), dot = document.createElement("i");
  b.type = "button", b.title = name, b.setAttribute("aria-label", name);
  dot.style.background = `#${hex.toString(16).padStart(6, "0")}`;
  b.append(dot), press(b, !i);
  b.onclick = () => {
    document.querySelectorAll("#paints button").forEach((o) => press(o, o === b));
    stage.palette = i ? { paint: hex, cap: 0xb9bcc2 } : null;
    dirty = true;
  };
  $("#paints").append(b);
});
new ResizeObserver(() => ((dirty = true), fitGame())).observe($("main"));

press($("#spin"), spin), press($('[data-view=quarter]'), !spin), gameButtons(), setMode("one");
try {
  renderer = makeRenderer(canvas);
  stage = new Stage(renderer);
  await loadStarter("retro");
  $("#loading").hidden = true;
  requestAnimationFrame(frame);
} catch (error) {
  console.error(error);
  $("#loading").textContent = "이 브라우저에서 3D 화면을 열지 못했습니다. WebGL이 켜져 있는지 확인해 주세요.";
}
