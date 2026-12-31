// The review page: the display model (HIGH) and the in-game one (LOW),
// alone or beside the current STARTER (same camera, light and ground),
// the display pictures, and all of it in the real game (starter-drive.html).
import * as THREE from "three";
import { Stage, makeRenderer, loadCars, loadCar, carSet, proposed, triangles, CARS as STARTER_CARS, VIEWS, aim } from "./stage.js";
import { MODELS } from "./measure-models.js";
import { poseRig } from "../../render/vehicles/rig.js";
import { IMAGE_VIEWS, vehicleImage } from "../../render/vehicles/images.js";

const $ = (s) => document.querySelector(s), press = (b, on) => b.setAttribute("aria-pressed", String(on));
// (?car=super, ?car=mini: the other vehicles, on the same stage.)
const ID = new URLSearchParams(location.search).get("car"), CAR = { super: { name: "SUPER", back: 2.1 }, mini: { name: "MINI", back: 0.6 }, monster: { name: "MONSTER", back: 4.4, middle: 1.45 }, boss: { name: "보스", back: 5.4, middle: 1.5, beside: "ARMORED" }, armored: { name: "ARMORED", back: 4.2, middle: 1.4, beside: "보스 시안" } }[ID], CARS = CAR ? carSet(ID) : STARTER_CARS;
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const NOTE = {
  high: "전시용 모델입니다. 끌어서 돌리고, 휠이나 두 손가락으로 확대합니다.",
  low: "인게임용 모델입니다. 가까이 보면 단순하지만, 게임에서는 작게만 보입니다." + (CAR ? " 주행 모습은 그래픽 테스트 구역의 세부 설정 → 차량에서 확인합니다." : ""),
  pair: "세 대가 같은 카메라, 조명, 거리로 함께 돌아갑니다.",
  size: "A 기존 그대로, B 모든 차량 125%, C 모든 차량 115%와 카메라 110%. 주행 중에도 바로 바꿀 수 있습니다. 화면 좌우를 누르거나 ← → 키로 방향을 바꿉니다.",
  images: "상점, 차량 선택, 해금 화면에 쓸 투명 배경 이미지입니다. 배경색을 바꿔 확인할 수 있습니다.",
  game: "실제 게임 엔진과 카메라 그대로이며, 확대는 같은 각도에서 당겨 본 화면입니다. 주행 중에는 화면 좌우를 누르거나 ← → 키로 방향을 바꿉니다.",
};
const canvas = $("#stage"), cam = new THREE.PerspectiveCamera(26, 1, 0.1, 80);
const MIDDLE = new THREE.Vector3(0, CAR?.middle ?? 1.1, 0); // (of both cars' height)
let mode = "high", az = VIEWS.quarter.az, el = VIEWS.quarter.el, zoom = 1, to = null, spin = !calm.matches, move = !calm.matches, dirty = true, renderer, stage;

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
  const ids = mode === "pair" ? CARS : [CAR ? `${ID}-${mode}` : mode], N = ids.length, stack = ids.length > 1 && w < h * 1.15;
  $("#names").classList.toggle("stack", stack);
  renderer.setScissorTest(true);
  ids.forEach((id, i) => {
    const vw = stack ? w : w / N, vh = stack ? h / N : h, x = stack ? 0 : i * vw, y = stack ? h - (i + 1) * vh : 0;
    cam.aspect = vw / vh;
    cam.updateProjectionMatrix();
    // Far enough for the whole length of the car, whatever the shape.
    const tan = Math.tan((cam.fov * Math.PI) / 360), fit = Math.max(1.42 / tan, 1.85 / (tan * cam.aspect));
    aim(cam, az, el, (fit + (CAR?.back ?? 0.9)) / zoom, MIDDLE);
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
  if (["game", "size", "images"].includes(mode)) return;
  if (spin && !pointers.size) (az += dt * 0.45), (dirty = true);
  if (to) {
    const k = 1 - Math.exp(-dt * 9);
    (az += (to.az - az) * k), (el += (to.el - el) * k), (dirty = true);
    if (Math.abs(to.az - az) + Math.abs(to.el - el) < 0.002) (az = to.az), (el = to.el), (to = null);
  }
  if (move && rigged) pose((clock += dt)), (dirty = true);
  if (dirty) (dirty = false), draw();
}
// The boss's moving pieces, shown off: the launcher looks left and right,
// lifts its tube and returns; lamps and tracks run on. (A demonstration
// only: what they do in the game is not decided here.)
let rigged = null, clock = 0;
function pose(t) {
  const u = (t % 12) / 12, ease = (a, b) => { const k = clamp((u - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
  poseRig(rigged, {
    aim: 0.95 * (ease(0.08, 0.2) - 2 * ease(0.36, 0.56) + ease(0.74, 0.88)),
    pitch: 0.04 + 0.26 * (ease(0.2, 0.27) - ease(0.31, 0.37) + ease(0.56, 0.63) - ease(0.68, 0.75)),
    beacon: t * 5, left: t * 0.8, right: t * 0.8,
  });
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
const size = { design: "retro", lineup: false, drive: false, night: false, turn: 2.4, zoom: 1, size: "A", hull: false, hold: false };
const send = () => view?.contentWindow?.postMessage({ type: "starter", cmd: mode === "size" ? size : { ...game, size: "A", hull: false, zoom: game.drive ? 1 : game.zoom, lineup: game.lineup && !game.drive } }, "*");
addEventListener("message", (e) => {
  if (e.source !== view?.contentWindow) return;
  if (e.data?.type === "starter-ready") send();
  if (e.data?.type === "starter-measure") measured(e.data);
  if (e.data?.type === "starter-stills") showStills(e.data);
});
function openGame() {
  const [w, h] = SCREENS[screen], fit = $("#fit");
  fit.style.width = `${w}px`, fit.style.height = `${h}px`;
  fit.replaceChildren((view = Object.assign(document.createElement("iframe"), { src: `starter-drive.html${mode === "size" ? "?chase" : ""}`, title: "실제 게임 화면" })));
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
  const g = mode === "game" || mode === "size", im = mode === "images";
  $("#game").hidden = !g, ($("#game-tools").hidden = mode !== "game"), ($("#size-tools").hidden = mode !== "size");
  $("#stills").hidden = true;
  $("#images").hidden = $("#image-tools").hidden = !im;
  $("#studio").hidden = $("#studio-tools").hidden = g || im;
  if (!g) endMeasure();
  $("#names").hidden = mode !== "pair";
  $("#note").textContent = NOTE[mode];
  closeGame();
  if (g) openGame(), gameButtons(), sizeButtons();
  dirty = true;
}
document.querySelectorAll("[data-mode]").forEach((b) => (b.onclick = () => setMode(b.dataset.mode)));
document.querySelectorAll("[data-view]").forEach((b) => (b.onclick = () => setView(b.dataset.view)));
document.querySelectorAll("[data-screen]").forEach((b) => (b.onclick = () => ((screen = b.dataset.screen), change({ zoom: game.zoom > 1 ? closeUp() : 1 }), openGame(), endMeasure())));
document.querySelectorAll("[data-car]").forEach((b) => (b.onclick = () => change(b.dataset.car === "both" ? { lineup: true, drive: false } : { lineup: false, design: b.dataset.car })));
const closeUp = () => (screen === "phone" ? 1.9 : 3);
$("#zoom").onclick = () => change({ zoom: game.zoom > 1 && !game.drive ? 1 : closeUp(), drive: false });
$("#night").onclick = () => change({ night: !game.night });
$("#turn").onclick = () => change({ turn: game.turn + Math.PI / 4, drive: false });
$("#drive").onclick = () => (change({ drive: !game.drive }), view?.focus());
$("#spin").onclick = () => setSpin(!spin);
$("#move").onclick = () => press($("#move"), (move = !move));
// --------------------------------------------------------------- pictures
const TITLE = { front34: "대표 (front34)", rear34: "뒤 3/4 (rear34)", side: "측면 (side)", front: "정면 (front)", rear: "후면 (rear)", card: "목록용 (card)" };
for (const [name, title] of Object.entries(TITLE)) {
  const f = document.createElement("figure"), box = document.createElement("div"), cap = document.createElement("figcaption"), [w, h] = IMAGE_VIEWS[name].size;
  const img = (v) => Object.assign(document.createElement("img"), { src: vehicleImage(CAR ? ID : "starter", v, "./"), alt: v === name ? `${CAR?.name || "STARTER"} ${title}` : "", width: w, height: h, loading: "lazy" });
  if (name === "front34") f.className = "main", box.append(img("front34-shadow"));
  box.append(img(name));
  cap.textContent = `${title}, ${w}×${h}`;
  f.append(box, cap), $("#images").append(f);
}
document.querySelectorAll("[data-back]").forEach((b) => (b.onclick = () => {
  $("#images").dataset.back = b.dataset.back;
  document.querySelectorAll("[data-back]").forEach((o) => press(o, o === b));
}));

// ------------------------------------------------------------ size and view
function sizeButtons() {
  document.querySelectorAll("[data-size]").forEach((b) => press(b, b.dataset.size === size.size));
  document.querySelectorAll("[data-sizecar]").forEach((b) => press(b, b.dataset.sizecar === size.design));
  press($("#size-drive"), size.drive), press($("#hull"), size.hull);
}
const resize = (next) => (Object.assign(size, next), size.drive && (size.hold = false), sizeButtons(), send());
document.querySelectorAll("[data-size]").forEach((b) => (b.onclick = () => resize({ size: b.dataset.size })));
document.querySelectorAll("[data-sizecar]").forEach((b) => (b.onclick = () => resize({ design: b.dataset.sizecar })));
$("#size-drive").onclick = () => (resize({ drive: !size.drive }), ($("#stills").hidden = true), view?.focus());
$("#hull").onclick = () => resize({ hull: !size.hull });
// (The run stops, so the three pictures are the same moment.)
$("#still").onclick = () => (resize({ drive: false, hold: true }), view?.contentWindow.postMessage({ type: "starter-stills" }, "*"));
$("#stills-close").onclick = () => ($("#stills").hidden = true);
const SIZE_NAME = { A: "A 기존", B: "B 모든 차량 125%", C: "C 모든 차량 115%, 카메라 110%" };
function showStills({ images, near }) {
  $("#stills-row").className = screen;
  const figure = ([id, src]) => {
    const f = document.createElement("figure"), cap = document.createElement("figcaption");
    cap.textContent = SIZE_NAME[id];
    f.append(cap, Object.assign(document.createElement("img"), { src, alt: `${SIZE_NAME[id]} 화면` }));
    return f;
  };
  $("#stills-near").replaceChildren(...Object.entries(near).map(figure));
  $("#stills-row").replaceChildren(...Object.entries(images).map(figure));
  $("#stills").hidden = false;
}

// ------------------------------------------------------------ measurement
const fmt = (v, d = 0) => v.toLocaleString("ko-KR", { maximumFractionDigits: d, minimumFractionDigits: d }), bytes = (b) => (b >= 1048576 ? `${fmt(b / 1048576, 1)} MB` : `${fmt(b / 1024)} KB`);
function endMeasure() {
  $("#measure").disabled = false, ($("#measure").textContent = "이 기기에서 측정"), ($("#result").hidden = true);
}
$("#measure").onclick = () => {
  $("#measure").disabled = true, ($("#measure").textContent = "측정 중"), ($("#result").hidden = true);
  change({ drive: false });
  view.contentWindow.postMessage({ type: "starter-measure" }, "*");
};
$("#result-close").onclick = () => ($("#result").hidden = true);
function measured({ progress, result, error }) {
  if (progress != null) return void ($("#measure").textContent = `측정 중 ${Math.round(progress * 100)}%`);
  endMeasure();
  if (error) return void ($("#note").textContent = "측정하지 못했습니다. 화면을 새로고침한 뒤 다시 시도해 주세요.");
  const m = MODELS.map((id) => result.models[id]);
  const rows = [
    ["삼각형", (r) => fmt(r.triangles)], ["메시", (r) => fmt(r.meshes)], ["프레임당 드로콜", (r) => fmt(r.frameCalls)], ["프레임당 삼각형", (r) => fmt(r.frameTriangles)],
    ["GPU 메모리", (r) => bytes(r.geometry + r.textures)], ["1대 그리는 시간", (r) => `${fmt(r.ms, 3)} ms`],
  ];
  $("#result tbody").replaceChildren(...rows.map(([name, f]) => {
    const tr = document.createElement("tr");
    tr.append(Object.assign(document.createElement("th"), { scope: "row", textContent: name }), ...m.map((r) => Object.assign(document.createElement("td"), { textContent: f(r) })));
    return tr;
  }));
  $("#result-note").textContent = `도시만 그리는 시간 ${fmt(result.empty.ms, 1)} ms. 시간은 같은 차 ${result.crowd}대를 함께 그려 1대분으로 나눈 값입니다.`;
  $("#result").hidden = false;
}
new ResizeObserver(() => ((dirty = true), fitGame())).observe($("main"));

press($("#spin"), spin), press($('[data-view=quarter]'), !spin), gameButtons(), setMode("high");
if (CAR) {
  document.title = $("h1").textContent = ID === "boss" ? "보스 차량" : `${CAR.name} 차량`;
  $("#status").textContent = proposed(ID) ? "시안 1, 검수 전" : "디자인 승인, 인게임 모델 검수";
  for (const m of ["game", "size", ...(proposed(ID) ? ["low", "images"] : [])]) $(`[data-mode=${m}]`).hidden = true;
  $("#names").children[0].textContent = `기존 ${CAR.name}`;
  if (proposed(ID)) ($("[data-mode=high]").textContent = $("#names").children[1].textContent = `${CAR.name} 시안`), ($("#names").children[2].textContent = CAR.beside || "STARTER");
  if (ID === "boss") NOTE.high += " 발사 장치, 경고등, 궤도의 움직임은 구조 확인용 시연입니다.";
  $("#note").textContent = NOTE.high;
  canvas.setAttribute("aria-label", `${CAR.name} 3D 모델. 끌거나 방향키로 돌리고, 휠이나 + − 키로 확대합니다.`);
}
try {
  renderer = makeRenderer(canvas);
  stage = new Stage(renderer);
  await (CAR ? loadCar(ID) : loadCars());
  if (ID === "armored") NOTE.pair += " 오른쪽은 구분을 확인하기 위한 보스 시안입니다.";
  if (ID === "boss" || ID === "armored") (rigged = stage.car(`${ID}-high`)), ($("#move").hidden = false), press($("#move"), move);
  const n = (id) => Math.round(triangles(stage.car(id)).triangles).toLocaleString("ko-KR");
  document.querySelectorAll("#names span").forEach((s, i) => (s.textContent += ` · ${n(CARS[i])}`));
  $("#loading").hidden = true;
  requestAnimationFrame(frame);
} catch (error) {
  console.error(error);
  $("#loading").textContent = "이 브라우저에서 3D 화면을 열지 못했습니다. WebGL이 켜져 있는지 확인해 주세요.";
}
