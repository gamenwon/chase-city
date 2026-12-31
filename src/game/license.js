// Licences: short practice runs on the training ground (world/training.js).
//
//   car licence      per car, optional: DRIVING and ITEM, a few short tasks
//                    each (COURSES). Entered from that car's page.
//   mission licence  per account: one exam for each of TARGET, COIN RUSH,
//                    CARGO RUN and ESCAPE (EXAMS); passing it opens that
//                    mode on every map with every car. CHAOS needs none.
//   practice         the title's PRACTICE: the common controls, then free
//                    driving; never ends by itself, nothing is saved.
//
// One mission entry each ("license", "practice", "exam:<mode>"), handed to
// missions.js (registerMission), so the simulation runs them like any other
// mission; the mission list (MISSIONS), its rules and rewards are untouched.
// Common rules: no clock, no damage, no coins picked up or paid by the run,
// items from a practice allowance (main.js never calls the shop for these
// runs). A failed task starts again at once from its own start.
//
// Saved in progress.data.licenses (within save version 1):
//   vehicles  id -> { driving, item (when each was done), earnedAt, runs }
//   missions  mode -> { earnedAt, via: "exam" | "legacy", runs }
// Room for later grades: more fields on the same entries (docs/
// v2.0-license-interface.md).
import { registerMission, completeMission, MISSIONS } from "./missions.js";
import { createTarget } from "./target.js";
import { updateCoinRush, bigTaken, rushGuide } from "./coinrush.js";
import { updateCargo, cargoGuide } from "./cargo.js";
import { crossedExit } from "./escape.js";
import { STANDARD_MODES, MODE_IDS } from "./modes.js";
import { ITEMS } from "./items.js";
import { slotsFor } from "./abilities.js";
import { getVehicle } from "./vehicles.js";
import { DEV_CONFIG } from "./dev-config.js";

// ---- car licence: what each car practises ----
export const AREAS = Object.freeze(["driving", "item"]);
export const AREA_LABEL = Object.freeze({ driving: "DRIVING", item: "ITEM" });
export const CAR_LICENSE = "license";
export const PRACTICE = "practice";

const HOLD = 1.7; // s: the car waits at a task's start while its line is read
const PAUSE = 0.9; // s between a task's end and the next one (or the retry)
const DIRS = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] };
const FACE = { N: 0, S: Math.PI, E: -Math.PI / 2, W: Math.PI / 2 };
const at = (x, z, dir, r = 7) => ({ x, z, dir, r });

// A task: where it starts, the arrows to follow (route; `strict`: each one
// must be driven through), cars standing in the way (cars; wreck: burnt
// out), and check(sim, st): "ok", { fail: line } or { hint: line }.
const STARTER = {
  driving: [
    {
      id: "steer",
      title: "방향 바꾸기",
      text: "차는 스스로 달립니다. 좌우로 돌려 화살표를 따라가세요.",
      start: at(0, 26, "N"),
      route: [at(0, 6, "N"), at(18, 0, "E"), at(36, -18, "N"), at(18, -36, "W"), at(-6, -36, "W")],
    },
    {
      id: "avoid",
      title: "장애물 피하기",
      text: "서 있는 차에 부딪히지 말고 화살표 쪽으로 빠져나가세요.",
      start: at(-36, 46, "N"),
      route: [at(-32.6, 18, "N", 5), at(-39.4, -9, "N", 5), at(-36, -29, "N")],
      strict: true,
      cars: [[-37.6, 18], [-40.4, 18], [-34.4, -9], [-31.6, -9]],
      check: (sim, st) => (touched(sim, st) ? { fail: "부딪혔어요. 조금 더 일찍 돌려 보세요." } : null),
    },
    {
      id: "ram",
      title: "밀고 지나가기",
      text: "막힌 길은 들이받아 뚫을 수 있습니다. 대신 속도가 줄어듭니다.",
      start: at(42, 36, "W"),
      route: [at(-14, 36, "W")],
      cars: [[6, 37.5, "N"], [6, 34.4, "N"]],
      check: (sim, st) => (allPassed(sim) ? (touched(sim, st) ? "ok" : { fail: "길을 막은 차를 들이받아 보세요." }) : null),
    },
  ],
  item: [
    {
      id: "repair",
      item: "repair",
      title: "REPAIR",
      text: "내구도가 절반 남았습니다. REPAIR를 눌러 회복하세요.",
      start: at(0, 26, "N"),
      hp: 0.5,
      check: (sim, st) => (used(sim, st, "repair") ? "ok" : null),
    },
    {
      id: "shield",
      item: "shield",
      title: "SHIELD",
      text: "부딪히기 직전에 SHIELD를 켜고 들이받으세요.",
      start: at(36, 46, "N"),
      route: [at(36, -26, "N")],
      cars: [[37.5, -4, "E"], [34.4, -4, "E"]],
      check: (sim, st) => {
        const t = touched(sim, st);
        if (t) return t < sim.shieldUntil ? "ok" : { fail: "SHIELD를 먼저 켜고 부딪혀 보세요." };
        return allPassed(sim) ? { fail: "길을 막은 차를 들이받아 보세요." } : null;
      },
    },
    {
      id: "clear",
      item: "clear",
      title: "CLEAR",
      text: "잔해가 길을 막았습니다. 가까이 가서 CLEAR로 치우세요.",
      start: at(-44, -36, "E"),
      route: [at(24, -36, "E")],
      cars: [[2, -41, "N"], [2, -37.7, "N"], [2, -34.4, "N"], [2, -31, "N"]],
      wreck: true,
      check: (sim, st) => {
        const left = st.cars.filter((c) => sim.city.traffic.includes(c)).length;
        if (left < st.cars.length) return "ok";
        if (allPassed(sim)) return { fail: "지나치기 전에 CLEAR를 눌러 보세요." };
        return used(sim, st, "clear") ? { hint: "너무 멀었어요. 잔해 가까이에서 다시 누르세요." } : null;
      },
    },
  ],
};

// open: playable now. The other four cars' courses are planned (what their
// page lists) and open after the STARTER course has been approved.
export const COURSES = Object.freeze({
  starter: { open: true, focus: "기본 조작과 균형 잡힌 주행", ...STARTER },
  super: { open: false, focus: "고속 주행과 코너링", plan: { driving: ["고속 직선 주행", "빠른 코너 돌기", "고속 장애물 회피"], item: ["REPAIR", "SHIELD", "BOMB"] } },
  mini: { open: false, focus: "좁은 길 주행과 회피", plan: { driving: ["급회전 연속", "좁은 틈 통과", "장애물 회피"], item: ["REPAIR", "SHIELD", "DECOY"] } },
  monster: { open: false, focus: "장애물과 차량 돌파", plan: { driving: ["큰 차체로 회전", "차량 밟고 넘기", "연속 돌파"], item: ["REPAIR", "SHIELD", "GIANT"] } },
  armored: { open: false, focus: "충돌 저항과 강한 돌파", plan: { driving: ["느린 출발과 회전", "정면 충돌 버티기", "막힌 길 밀어내기"], item: ["REPAIR", "SHIELD", "BULLDOZER"] } },
});
export const courseOpen = (id) => !!COURSES[id]?.open;
export const courseTitles = (id, area) => COURSES[id]?.plan?.[area] || (COURSES[id]?.[area] || []).map((s) => s.title);

// ---- mission licence: one exam a mode ----
// (reward: what the same lesson of the training mode already paid on its
// first clear - `lesson` - so an account that had it is not paid twice.)
export const EXAMS = Object.freeze({
  target: Object.freeze({ lesson: "trainHunt", title: "타깃 차량 1대 격파", text: "화살표가 가리키는 타깃 차량을 들이받아 부수세요." }),
  coin: Object.freeze({ lesson: "trainCoins", title: "BIG COIN 3개 획득", text: "코인 차량을 들이받으면 BIG COIN이 떨어집니다. 3개를 모으세요." }),
  cargo: Object.freeze({ lesson: "trainParcels", title: "화물 1개 배달", text: "화물을 싣고 표시된 하역 구역까지 가세요." }),
  escape: Object.freeze({ lesson: "trainEscape", title: "추격 따돌리고 탈출", text: "경찰을 피해 달리다가 문이 열리면 탈출 게이트로 나가세요." }),
});
export const examId = (mode) => `exam:${mode}`;
export const examReward = (mode) => MISSIONS[EXAMS[mode]?.lesson]?.reward.amount || 0;
export const EXAM = Object.freeze({
  targetHealth: 60, // (TARGET.health 100)
  targetCruise: 11, // m/s: every car catches it
  coins: 3,
  vanCruise: 7,
  pull: 12, // m: a BIG COIN this near comes to the car
  chase: 8, // s of chase before the gate opens
  hold: 1.5, // s at the start line, to read what to do
  from: Object.freeze({ x: 0, z: 26, dir: "N" }),
  package: Object.freeze({ x: 0, z: -14 }),
  zone: Object.freeze({ x: -20, z: 36 }),
  // (Arrows on the road from the package to the zone.)
  way: Object.freeze([at(18, -36, "E", 9), at(36, -18, "S", 9), at(36, 16, "S", 9), at(16, 36, "W", 9)]),
});

// ---- the running task ----
const run = (sim) => sim.licence;
const allPassed = (sim) => sim.checkpoints.length > 0 && sim.checkpoints.every((c) => c.passed);
// When the player last hit one of this task's cars hard enough to count.
const touched = (sim, st) => Math.max(0, ...st.cars.map((c) => (c.playerHitAt > st.from ? c.playerHitAt : 0)));
const used = (sim, st, id) => (sim.items[id]?.used || 0) > (st.used[id] || 0);

// Nothing of a practice run is worth coins (and none pop up).
const noCoins = (sim) => ((sim.runCoins = 0), (sim.coinKeys = null));
function refill(sim) {
  for (const id of sim.slots || []) Object.assign(sim.items[id], { count: 3, stock: 0 });
}
function place(sim, s) {
  const p = sim.player, a = FACE[s.dir];
  Object.assign(p, { x: s.x, z: s.z, angle: a, vx: 0, vz: 0, speed: 0, turn: 0, steering: 0, slip: 0, lastLegal: { x: s.x, z: s.z } });
  for (const k of ["wedge", "postEscape", "recover", "wallStuck", "escapeAngle", "propContact"]) if (p[k]) p[k] = null;
  sim.previousPlayer = { x: s.x, z: s.z };
}
function clearCars(sim, st) {
  for (const c of st?.cars || []) {
    const spot = c.spot;
    spot.cleared = true;
    spot.car = null;
  }
  const mine = new Set(st?.cars || []);
  if (!sim.city || !mine.size) return;
  sim.city.traffic = sim.city.traffic.filter((t) => !mine.has(t));
  sim.city.parking = sim.city.parking.filter((q) => q.licence !== true);
}
function putCar(sim, [x, z, dir = "N"], i, wreck) {
  const city = sim.city;
  const spot = { id: 9000 + i, x, z, angle: FACE[dir], car: null, licence: true };
  const car = { id: city.nextId++, x, z, angle: FACE[dir], vx: 0, vz: 0, speed: 0, state: wreck ? "wreck" : "parked", health: wreck ? 0 : 100, color: i % 6, parked: true, spot };
  if (wreck) car.fireSince = -60;
  spot.car = car;
  city.parking.push(spot);
  city.traffic.push(car);
  return car;
}
const checkpoint = (c, i) => ({ id: i, x: c.x, z: c.z, dx: DIRS[c.dir][0], dz: DIRS[c.dir][1], r: c.r, passed: false, passedAt: null });

function beginTask(sim) {
  const L = run(sim), task = L.tasks[L.index];
  clearCars(sim, L.st);
  place(sim, task.start);
  sim.checkpoints = (task.route || []).map(checkpoint);
  sim.hp = sim.maxHp * (task.hp ?? 1);
  sim.health = sim.healthWritten = (sim.hp / sim.maxHp) * 100;
  sim.shieldUntil = -Infinity;
  refill(sim);
  L.st = { from: sim.elapsed, used: Object.fromEntries((sim.slots || []).map((id) => [id, sim.items[id].used || 0])), cars: (task.cars || []).map((c, i) => putCar(sim, c, i, task.wreck)) };
  Object.assign(L, { phase: "hold", until: sim.elapsed + HOLD, note: null });
}
// Through the next arrow (near it, or across its line). Past a strict one
// without going through it: "missed".
function followRoute(sim, strict) {
  const c = sim.checkpoints.find((q) => !q.passed);
  if (!c) return null;
  const p = sim.player, q = sim.previousPlayer;
  const along = (b) => (b.x - c.x) * c.dx + (b.z - c.z) * c.dz;
  const side = Math.abs((p.x - c.x) * c.dz - (p.z - c.z) * c.dx);
  const crossed = along(q) < 0 && along(p) >= 0;
  if (Math.hypot(c.x - p.x, c.z - p.z) < (strict ? 3 : c.r) || (crossed && side < (strict ? c.r : 9))) {
    c.passed = true;
    c.passedAt = sim.elapsed;
    sim.events.push({ id: ++sim.eventId, type: "checkpoint", x: c.x, z: c.z, time: sim.elapsed });
  } else if (strict && along(p) > 3 && side < 20) return "missed";
  return null;
}
function updateTasks(sim) {
  const L = run(sim), task = L.tasks[L.index];
  if (L.phase === "hold") {
    // (Waits at its start: the line is read first.)
    if (sim.elapsed < L.until) return place(sim, task.start);
    L.phase = "run";
    return;
  }
  if (L.phase === "ok" || L.phase === "fail") {
    if (sim.elapsed < L.until) return;
    if (L.phase === "fail") return beginTask(sim);
    L.done.push(`${task.area}:${task.id}`);
    if (++L.index < L.tasks.length) return beginTask(sim);
    L.index = L.tasks.length - 1;
    noCoins(sim);
    return completeMission(sim);
  }
  const missed = followRoute(sim, task.strict);
  let v = task.check?.(sim, L.st) ?? null;
  if (!v && missed) v = { fail: "화살표를 지나쳤어요. 다시 해 볼까요?" };
  if (!v && allPassed(sim)) v = "ok";
  if (v?.hint) {
    L.note = v.hint;
    refill(sim);
    L.st.used = Object.fromEntries(sim.slots.map((id) => [id, sim.items[id].used || 0]));
  } else if (v) Object.assign(L, { phase: v === "ok" ? "ok" : "fail", until: sim.elapsed + PAUSE, note: v === "ok" ? null : v.fail, retries: L.retries + (v === "ok" ? 0 : 1) });
}
// The next arrow when it is behind or far.
function routeGuide(sim) {
  const c = sim.checkpoints.find((q) => !q.passed);
  if (!c) return null;
  const p = sim.player, d = Math.hypot(c.x - p.x, c.z - p.z) || 1;
  const ahead = ((c.x - p.x) * -Math.sin(p.angle) + (c.z - p.z) * -Math.cos(p.angle)) / d;
  return d > 34 || ahead < 0.4 ? { x: c.x, z: c.z, name: "체크포인트" } : null;
}

const common = {
  licence: true,
  training: true,
  mapId: "training",
  durationClass: "short",
  timeLimit: null,
  reward: Object.freeze({ type: "credits", amount: 0 }),
  failOn: Object.freeze([]),
  continueOn: Object.freeze([]),
  unit: "개",
};
const quiet = Object.freeze({ police: false, damage: false });

// The car licence: the areas asked for (sim.licenceAreas), task by task.
registerMission({
  ...common,
  id: CAR_LICENSE,
  type: "license",
  title: "차량 라이센스",
  objective: "이 차의 주행과 아이템을 짧게 연습합니다.",
  target: 6,
  rules: quiet,
  progressLabel: "과제",
  progress: (sim) => run(sim)?.done.length || 0,
  setup(sim) {
    const course = COURSES[sim.vehicleId]?.open ? COURSES[sim.vehicleId] : COURSES.starter;
    const areas = sim.licenceAreas?.length ? sim.licenceAreas : AREAS;
    noCoins(sim);
    sim.licence = { kind: "car", areas: [...areas], tasks: areas.flatMap((a) => course[a].map((t) => ({ ...t, area: a }))), index: 0, done: [], retries: 0, st: null };
    beginTask(sim);
  },
  update: updateTasks,
  guide: routeGuide,
  hud: (sim) => `과제 ${run(sim).index + 1} / ${run(sim).tasks.length}`,
});

// PRACTICE: the first steering task's arrows, then as long as wanted.
registerMission({
  ...common,
  id: PRACTICE,
  type: "license",
  title: "자유 연습",
  objective: "기본 조작을 익히고 자유롭게 달립니다.",
  target: 1,
  rules: quiet,
  progressLabel: "연습",
  progress: () => 0,
  setup(sim) {
    noCoins(sim);
    sim.licence = { kind: "practice" };
    place(sim, STARTER.driving[0].start);
    sim.checkpoints = STARTER.driving[0].route.map(checkpoint);
  },
  update(sim) {
    followRoute(sim, false);
    noCoins(sim);
    // (Items as often as wanted: a used one is back.)
    for (const id of sim.slots) if (sim.items[id].count < 1) sim.items[id].count = 3;
  },
  guide: routeGuide,
  hud: () => "자유 연습",
});

const exam = (mode, def) =>
  registerMission({
    ...common,
    id: examId(mode),
    exam: mode,
    title: EXAMS[mode].title,
    objective: EXAMS[mode].text,
    rules: quiet,
    ...def,
    setup(sim) {
      noCoins(sim);
      sim.licence = { kind: "exam", mode };
      place(sim, EXAM.from);
      def.setup?.(sim);
    },
    update(sim) {
      if (mode !== "escape" && sim.elapsed < EXAM.hold) return place(sim, EXAM.from);
      def.update(sim);
      sim.runCoins = 0;
    },
  });

exam("target", {
  type: "hunt",
  target: 1,
  progressLabel: "타깃",
  progress: (sim) => (sim.target?.state === "wrecked" ? 1 : 0),
  setup(sim) {
    const t = (sim.target = createTarget(sim, { min: 24, max: 46 }) || createTarget(sim));
    Object.assign(t, { health: EXAM.targetHealth, cruise: EXAM.targetCruise, speed: EXAM.targetCruise, breakFree: true });
  },
  update(sim) {
    const t = sim.target;
    if (t.state === "wrecked" && sim.elapsed - t.wreckedAt >= 1) completeMission(sim);
  },
});
exam("coin", {
  type: "collect",
  target: EXAM.coins,
  progressLabel: "BIG COIN",
  progress: (sim) => Math.min(EXAM.coins, bigTaken(sim)),
  setup(sim) {
    // One coin van with exactly the coins asked for; COIN RUSH's own rules
    // for the coins (its pressure levels start at the last one: no notices).
    const t = createTarget(sim, { min: 24, max: 46 }) || createTarget(sim);
    Object.assign(t, { carrier: { id: 0, color: "gold", stock: EXAM.coins, hits: 0, damage: 0 }, serial: 1, cruise: EXAM.vanCruise, speed: EXAM.vanCruise, escapeBoost: 1, breakFree: true, fleeRange: 30, approach: 0.6 });
    sim.carriers = [t];
    sim.rush = { level: 2, levelAt: [0, 0, 0], got: 0, note: null };
    sim.pressure = { level: 0, fleet: 0, boss: false };
    sim.barricadeTimes = [];
  },
  update(sim) {
    updateCoinRush(sim);
    // (A coin just beside the car's turning circle: it comes to the car.)
    const p = sim.player;
    for (const c of sim.coins) {
      const d = Math.hypot(p.x - c.x, p.z - c.z);
      if (!c.big || c.taken || sim.elapsed - c.born < 0.6 || d > EXAM.pull || d < 0.1) continue;
      const k = Math.min(1, 0.3 / d);
      c.x += (p.x - c.x) * k;
      c.z += (p.z - c.z) * k;
    }
    if (bigTaken(sim) >= EXAM.coins) completeMission(sim);
  },
  guide: (sim) => rushGuide(sim),
});
exam("cargo", {
  type: "carry",
  target: 1,
  progressLabel: "배달",
  progress: (sim) => sim.cargo?.delivered || 0,
  setup(sim) {
    // One package on the road ahead, one zone: CARGO RUN's own pick-up and
    // unloading.
    const p = EXAM.package, z = { ...EXAM.zone, y: 0, sd: 1, label: "하역 구역" };
    const dest = { key: "DA", kind: "depot", label: "하역 구역", letter: "A", color: 0xf08a3c, zone: z };
    const tag = { ship: "DA", dest: "depot", y: 0 };
    sim.pickups = [
      { ...tag, id: 0, x: p.x, z: p.z, level: 0, taken: false, cargo: true, place: "depot", tint: dest.color, state: "waiting", home: { x: p.x, z: p.z, y: 0, level: 0 }, name: "화물" },
      { ...tag, id: 1, x: z.x, z: z.z, taken: false, drop: true, locked: true, name: "하역 구역" },
      { ...tag, id: 2, x: z.x, z: z.z + 5.5, taken: false, delivered: true, locked: true },
    ];
    sim.cargo = { carried: [], delivered: 0, zones: { DA: z }, dests: { DA: dest }, plan: ["DA"], legs: [], legsOff: 0, shipIds: [], seen: 0, seenImpact: 0, drops: 0, relocations: 0, lastCheck: 0, log: [] };
  },
  update(sim) {
    updateCargo(sim);
    if (sim.cargo.carried.length && !sim.checkpoints.length) sim.checkpoints = EXAM.way.map(checkpoint);
    followRoute(sim, false);
    if (sim.cargo.delivered >= 1) completeMission(sim);
  },
  guide: (sim) => (sim.cargo.carried.length && routeGuide(sim)) || (sim.checkpoints.some((c) => !c.passed) ? null : cargoGuide(sim)),
});
exam("escape", {
  type: "chase",
  target: EXAM.chase,
  progressLabel: "추격",
  unit: "초",
  rules: Object.freeze({ police: true, damage: false, policeCount: 2, fleet: Object.freeze({ start: 2, every: 999, max: 2 }) }),
  failOn: Object.freeze(["arrested"]),
  progress: (sim) => Math.min(sim.elapsed, EXAM.chase),
  update(sim) {
    if (sim.escape.phase === "locked" && sim.elapsed + 1e-7 >= EXAM.chase) {
      // The gate the car is best placed for: ahead of it, and near.
      const p = sim.player, score = (e) => {
        const dx = e.anchor.x - p.x, dz = e.anchor.z - p.z, d = Math.hypot(dx, dz) || 1;
        return (dx * -Math.sin(p.angle) + dz * -Math.cos(p.angle)) / d - d / 120;
      };
      const best = [...(sim.layout.exits || [])].sort((a, b) => score(b) - score(a))[0];
      if (best) sim.escape.exit = best;
      sim.lastExitId = sim.escape.exit.id;
      sim.openEscape();
      sim.mission.status = "escape";
    } else if (sim.escape.phase === "open" && crossedExit(sim.previousPlayer, sim.player, sim.escape.exit)) {
      sim.escape.phase = "escaped";
      completeMission(sim);
    }
  },
});

export const isLicenceRun = (sim) => !!sim.mission?.definition.licence;

// What the practice card says now (ui/license.js): null outside a run of
// these. { kicker, title, text, step, note, mood: "" | "ok" | "fail", item }
export function licenceView(sim) {
  const def = sim.mission?.definition, L = def?.licence && run(sim);
  if (!L) return null;
  if (L.kind === "car") {
    const t = L.tasks[L.index], group = L.tasks.filter((q) => q.area === t.area);
    return {
      kicker: AREA_LABEL[t.area],
      step: `${group.indexOf(t) + 1}/${group.length}`,
      title: t.title,
      text: L.phase === "ok" ? "좋아요!" : L.note || t.text,
      mood: L.phase === "ok" ? "ok" : L.phase === "fail" ? "fail" : "",
      item: L.phase === "run" || L.phase === "hold" ? t.item || null : null,
    };
  }
  if (L.kind === "practice")
    return allPassed(sim)
      ? { kicker: "PRACTICE", step: "", title: "자유 주행", text: "마음껏 달려 보세요. 끝내려면 일시정지를 누르세요.", mood: "", item: null }
      : { kicker: "PRACTICE", step: `${sim.checkpoints.filter((c) => c.passed).length}/${sim.checkpoints.length}`, title: "기본 조작", text: STARTER.driving[0].text, mood: "", item: null };
  const x = EXAMS[L.mode], label = STANDARD_MODES.find((m) => m.mode === L.mode).label;
  const done = sim.mission.progress;
  let text = x.text, step = `${done}/${def.target}`;
  if (L.mode === "target") step = sim.target?.state === "wrecked" ? "격파!" : `${Math.round((Math.max(0, sim.target.health) / EXAM.targetHealth) * 100)}%`;
  if (L.mode === "cargo" && sim.cargo.carried.length) text = "화물을 실었습니다. 화살표를 따라 하역 구역으로 가세요.";
  if (L.mode === "escape") {
    const open = sim.escape.phase !== "locked";
    step = open ? "OPEN" : `${Math.max(1, Math.ceil(EXAM.chase - sim.elapsed))}초`;
    if (open) text = "게이트가 열렸습니다! 화살표를 따라 나가세요.";
  }
  return { kicker: `${label} 시험`, step, title: x.title, text, mood: "", item: null };
}

// ---- saved state ----
const obj = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : null);
// Has this save been played before licences existed? Its four modes were
// all open then, and stay open.
function playedBefore(d) {
  const any = (o) => Object.keys(obj(o) || {}).length > 0;
  return !!(d.lastMission || d.lastMap || d.credits > 0 || any(d.missions) || any(d.standard) || any(d.trophies) || any(d.chaos) || (d.paidRuns || []).length || (d.vehicles?.owned || []).length > 1);
}
// The licences in the save; an older save gets the field here, once.
// (Damaged parts start over; the rest of the save is not touched.)
export function licences(progress) {
  const d = progress.data;
  if (!obj(d.licenses)) {
    const missions = {};
    if (playedBefore(d)) for (const m of MODE_IDS) missions[m] = { earnedAt: null, via: "legacy", runs: 0 };
    d.licenses = { vehicles: {}, missions };
    progress.save();
  }
  const l = d.licenses;
  if (!obj(l.vehicles)) l.vehicles = {};
  if (!obj(l.missions)) l.missions = {};
  return l;
}
// A car's licence: "locked" (not owned), "none" or "earned", and the areas
// already done.
export function carLicence(progress, id, owned = true) {
  const e = obj(licences(progress).vehicles[id]) || {};
  return { state: !owned ? "locked" : e.earnedAt ? "earned" : "none", driving: !!e.driving, item: !!e.item, runs: e.runs || 0 };
}
// Areas practised to the end. Returns { first } - the licence was earned
// just now.
export function recordCarAreas(progress, id, areas, now = Date.now()) {
  const all = licences(progress).vehicles, e = (all[id] = obj(all[id]) || {});
  for (const a of areas) if (AREAS.includes(a)) e[a] ||= now;
  e.runs = (Number.isFinite(e.runs) ? e.runs : 0) + 1;
  const first = !e.earnedAt && AREAS.every((a) => e[a]);
  if (first) e.earnedAt = now;
  progress.save();
  return { first, earned: !!e.earnedAt };
}
// May this mode be played? (CHAOS and anything that is not one of the four:
// always.) Its licence state: "locked", "open" (open from before licences,
// no exam taken) or "earned".
export function modeLicence(progress, mode) {
  if (!MODE_IDS.includes(mode)) return "open";
  const e = obj(licences(progress).missions[mode]);
  if (e?.earnedAt) return "earned";
  return e || DEV_CONFIG.unlockModes ? "open" : "locked";
}
export const modeOpen = (progress, mode) => modeLicence(progress, mode) !== "locked";
// An exam passed: the mode opens; the reward on the first pass only (none
// when the old lesson had paid it already).
export function recordExam(progress, mode, now = Date.now()) {
  const all = licences(progress).missions, e = obj(all[mode]) || {};
  const first = !e.earnedAt, opened = first && !all[mode];
  const reward = first && !(progress.missionRecord(EXAMS[mode].lesson)?.clears > 0) ? examReward(mode) : 0;
  all[mode] = { ...e, earnedAt: e.earnedAt || now, via: "exam", runs: (Number.isFinite(e.runs) ? e.runs : 0) + 1 };
  progress.save();
  return { first, opened, reward };
}

export const exclusiveOf = (id) => ITEMS[slotsFor(id)[2]];
export const carName = (id) => getVehicle(id).name;
