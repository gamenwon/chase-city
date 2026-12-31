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
import { slotsFor, clearAbilities } from "./abilities.js";
import { makePolice } from "./police.js";
import { addWreck } from "./wrecks.js";
import { getVehicle } from "./vehicles.js";
import { DEV_CONFIG } from "./dev-config.js";

// ---- car licence: what each car practises ----
export const AREAS = Object.freeze(["driving", "item"]);
export const AREA_LABEL = Object.freeze({ driving: "DRIVING", item: "ITEM" });
export const CAR_LICENSE = "license";
export const PRACTICE = "practice";

// Shared by every task of every car: feedback on the practice as a whole
// (pace, what a retry says, how near counts) is changed here, once.
export const PACE = Object.freeze({
  hold: 1.7, // s: the car waits at a task's start while its line is read
  pause: 0.9, // s between a task's end and the next one (or the retry)
  reach: 7, // m: an arrow counts as driven through this near
  see: 1.5, // s an item's effect is watched before the task is done
  ease: 0.5, // m: each failed try of an "avoid" task, the gaps are this
  easeMax: 3, // much wider to each side - at most so many times
  strictTries: 2, // then an arrow need only be passed, not driven through
  tail: 9, // m: how far behind a practice police car stays (at most)
});
export const SAY = Object.freeze({
  ok: "좋아요!",
  missed: "화살표를 지나쳤어요. 다시 해 볼까요?",
  touched: "부딪혔어요. 조금 더 일찍 돌려 보세요.",
  untouched: "길을 막은 차를 들이받아 보세요.",
  itemFirst: (label) => `${label}를 먼저 켜고 부딪혀 보세요.`,
});
const DIRS = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] };
const FACE = { N: 0, S: Math.PI, E: -Math.PI / 2, W: Math.PI / 2 };
const at = (x, z, dir, r = PACE.reach) => ({ x, z, dir, r });
const row = (axis, fixed, list, dir) => list.map((v) => (axis === "x" ? [fixed, v, dir] : [v, fixed, dir]));

// What decides a task (check(sim, st): "ok", { fail: line }, { hint: line }
// or null). Without one, the last arrow does.
const CHECK = {
  // The cars in the way are not to be hit.
  clean: (sim, st) => (touched(sim, st) ? { fail: SAY.touched } : null),
  // At least n of the cars rammed on the way.
  ram: (n = 1, line = SAY.untouched) => (sim, st) => (allPassed(sim) ? (st.cars.filter((c) => c.playerHitAt > st.from).length >= n ? "ok" : { fail: line }) : null),
  // This speed reached.
  speed: (v, line) => (sim) => (Math.hypot(sim.player.vx, sim.player.vz) >= v ? "ok" : allPassed(sim) ? { fail: line } : null),
  // Up on the cars in the way (MONSTER).
  climb: (line) => (sim, st) => {
    if ((sim.player.climbY || 0) > 0.4) st.up = true;
    return allPassed(sim) ? (st.up ? "ok" : { fail: line }) : null;
  },
  // Wrecks shoved out of the way (ARMORED).
  shove: (line) => (sim, st) => (allPassed(sim) ? (shoved(sim, st) ? "ok" : { fail: line }) : null),
  // The police car met head-on.
  headOn: (line) => (sim, st) => {
    const c = st.police[0];
    if (c.state !== "active" || c.playerHitAt > st.from) return "ok";
    return allPassed(sim) ? { fail: line } : null;
  },
  used: (id) => (sim, st) => (used(sim, st, id) ? "ok" : null),
  // The cars (or wrecks) in the way met while the item was on.
  under: (id) => (sim, st) => {
    const t = Math.max(touched(sim, st), shoved(sim, st)), s = sim.items[id];
    const fail = { fail: SAY.itemFirst(ITEMS[id].label) };
    if (t) return used(sim, st, id) && s.lastUsedAt <= t && t <= s.lastUsedAt + ITEMS[id].duration ? "ok" : fail;
    return allPassed(sim) ? { fail: SAY.untouched } : null;
  },
};

// The tasks every car shares; `o` changes the words or the place for one
// car. A task: where it starts, the arrows to follow (route; `strict`: each
// one must be driven through), what stands in the way (cars; wreck: burnt
// out; blocks: police wrecks), a police car (police; tail: it keeps close
// behind), the item it is about.
const TASK = {
  steer: (o) => ({ id: "steer", title: "방향 바꾸기", ...o }),
  avoid: (o) => ({ id: "avoid", title: "장애물 피하기", strict: true, check: CHECK.clean, ...o }),
  ram: (o) => ({ id: "ram", title: "밀고 지나가기", check: CHECK.ram(), ...o }),
  repair: (o) => ({ id: "repair", item: "repair", title: "REPAIR", text: "내구도가 절반 남았습니다. REPAIR를 눌러 회복하세요.", start: at(0, 26, "N"), hp: 0.5, check: CHECK.used("repair"), ...o }),
  shield: (o) => ({ id: "shield", item: "shield", title: "SHIELD", text: "부딪히기 직전에 SHIELD를 켜고 들이받으세요.", start: at(36, 46, "N"), route: [at(36, -26, "N")], cars: [[37.5, -4, "E"], [34.4, -4, "E"]], check: CHECK.under("shield"), ...o }),
  own: (id, o) => ({ id, item: id, title: ITEMS[id].label, ...o }),
};

// Each car: only what is its own - the places, the words, its item.
export const COURSES = Object.freeze({
  starter: {
    focus: "기본 조작과 균형 잡힌 주행",
    driving: [
      TASK.steer({
        text: "차는 스스로 달립니다. 좌우로 돌려 화살표를 따라가세요.",
        start: at(0, 26, "N"),
        route: [at(0, 6, "N"), at(18, 0, "E"), at(36, -18, "N"), at(18, -36, "W"), at(-6, -36, "W")],
      }),
      TASK.avoid({
        text: "서 있는 차에 부딪히지 말고 화살표 쪽으로 빠져나가세요.",
        start: at(-36, 46, "N"),
        route: [at(-32.6, 18, "N", 5), at(-39.4, -9, "N", 5), at(-36, -29, "N")],
        cars: [[-37.6, 18], [-40.4, 18], [-34.4, -9], [-31.6, -9]],
      }),
      TASK.ram({
        text: "막힌 길은 들이받아 뚫을 수 있습니다. 대신 속도가 줄어듭니다.",
        start: at(42, 36, "W"),
        route: [at(-14, 36, "W")],
        cars: [[6, 37.5, "N"], [6, 34.4, "N"]],
      }),
    ],
    item: [
      TASK.repair(),
      TASK.shield(),
      TASK.own("clear", {
        text: "잔해가 길을 막았습니다. 가까이 가서 CLEAR로 치우세요.",
        start: at(-44, -36, "E"),
        route: [at(24, -36, "E")],
        cars: row("x", 2, [-41, -37.7, -34.4, -31], "N"),
        wreck: true,
        check: (sim, st) => {
          const left = st.cars.filter((c) => sim.city.traffic.includes(c)).length;
          if (left < st.cars.length) return "ok";
          if (allPassed(sim)) return { fail: "지나치기 전에 CLEAR를 눌러 보세요." };
          return used(sim, st, "clear") ? { hint: "너무 멀었어요. 잔해 가까이에서 다시 누르세요." } : null;
        },
      }),
    ],
  },
  super: {
    focus: "고속 주행과 코너링",
    driving: [
      TASK.steer({
        id: "speed",
        title: "최고 속도 내기",
        text: "가장 빠른 차입니다. 벽에 닿지 않게 곧게 달려 속도를 올리세요.",
        start: at(36, 48, "N"),
        route: [at(36, -34, "N")],
        check: CHECK.speed(29, "속도가 줄었어요. 벽에 닿지 않게 곧게 달려 보세요."),
      }),
      TASK.steer({
        id: "corner",
        title: "빠른 코너 돌기",
        text: "빠른 만큼 크게 돕니다. 코너보다 한발 먼저 돌리세요.",
        start: at(-36, 40, "N"),
        route: [at(-36, 0, "N"), at(-14, -36, "E"), at(18, -36, "E"), at(36, -12, "S")],
      }),
      TASK.avoid({
        title: "고속으로 피하기",
        text: "빠를수록 장애물이 금방 다가옵니다. 멀리 보고 살짝만 돌리세요.",
        start: at(-46, 36, "E"),
        route: [at(-12, 32.8, "E", 5), at(24, 39.2, "E", 5)],
        cars: [...row("x", -12, [37.8, 40.6], "E"), ...row("x", 24, [34.2, 31.4], "E")],
      }),
    ],
    item: [
      TASK.repair(),
      TASK.shield({ text: "이 차는 부딪히면 크게 느려집니다. 피할 수 없을 때 SHIELD를 켜세요." }),
      TASK.own("bomb", {
        text: "경찰이 바로 뒤에 붙었습니다. BOMB를 떨어뜨려 떼어 내세요.",
        start: at(-46, 0, "E"),
        police: [[-52, 0, "E"]],
        tail: PACE.tail,
        check: (sim, st) => {
          if (st.police.some((c) => c.state !== "active" || c.doomed)) return "ok";
          return used(sim, st, "bomb") && !sim.bombs.length && sim.elapsed > sim.items.bomb.lastUsedAt + 1 ? { hint: "BOMB는 차 뒤에 떨어집니다. 경찰이 뒤에 있을 때 다시 누르세요." } : null;
        },
      }),
    ],
  },
  mini: {
    focus: "좁은 길 주행과 회피",
    driving: [
      TASK.steer({
        title: "급하게 꺾기",
        text: "짧고 민첩한 차입니다. 화살표를 따라 바로바로 꺾으세요.",
        start: at(-36, 20, "N"),
        route: [at(-36, -2, "N", 6), at(-26, -14, "E", 6), at(-14, -24, "N", 6), at(-24, -36, "W", 6)],
      }),
      TASK.avoid({
        id: "gap",
        title: "좁은 틈 지나가기",
        text: "차 사이의 좁은 틈으로 빠져나가세요. 작은 차라서 지나갈 수 있습니다.",
        start: at(-1, 48, "N"),
        route: [at(-1, 18, "N", 3), at(1.5, -10, "N", 3)],
        cars: [...row("z", 18, [-6.8, -4, 2, 4.8], "N"), ...row("z", -10, [-4.3, -1.5, 4.5, 7.3], "N")],
      }),
      TASK.avoid({
        title: "연속으로 피하기",
        text: "좌우로 빠르게 방향을 바꾸며 서 있는 차를 모두 피하세요.",
        start: at(46, 36, "W"),
        route: [at(24, 32.8, "W", 5), at(4, 39.2, "W", 5), at(-16, 32.8, "W", 5)],
        cars: [...row("x", 24, [37.8, 40.6], "E"), ...row("x", 4, [34.2, 31.4], "E"), ...row("x", -16, [37.8, 40.6], "E")],
      }),
    ],
    item: [
      TASK.repair({ text: "작은 차는 충돌에 약합니다. 내구도가 줄면 REPAIR로 회복하세요." }),
      TASK.shield(),
      TASK.own("decoy", {
        text: "경찰이 쫓아옵니다. DECOY를 눌러 가짜 차를 쫓게 하세요.",
        start: at(-46, 0, "E"),
        police: [[-52, 0, "E"]],
        tail: PACE.tail,
        check: (sim, st) => (used(sim, st, "decoy") && sim.elapsed > sim.items.decoy.lastUsedAt + PACE.see ? "ok" : null),
      }),
    ],
  },
  monster: {
    focus: "장애물과 차량 돌파",
    driving: [
      TASK.steer({
        title: "큰 차 돌리기",
        text: "무거워서 천천히 돕니다. 코너에 닿기 전에 미리 돌리세요.",
        start: at(36, 44, "N"),
        route: [at(36, 14, "N"), at(14, -4, "W", 9), at(-14, 0, "W")],
      }),
      TASK.ram({
        id: "climb",
        title: "밟고 넘어가기",
        text: "큰 바퀴로 잔해를 밟고 넘을 수 있습니다. 피하지 말고 그대로 가세요.",
        start: at(-36, 46, "N"),
        route: [at(-36, -4, "N")],
        cars: row("z", 14, [-40.8, -37.6, -34.4, -31.2], "N"),
        wreck: true,
        check: CHECK.climb("잔해를 피하지 말고 그대로 밟고 넘어 보세요."),
      }),
      TASK.ram({
        title: "연속으로 돌파하기",
        text: "길을 막은 차들을 멈추지 말고 모두 뚫고 지나가세요.",
        start: at(46, -36, "W"),
        route: [at(-24, -36, "W")],
        cars: [...row("x", 20, [-37.6, -34.4], "N"), ...row("x", 2, [-37.6, -34.4], "N"), ...row("x", -14, [-37.6, -34.4], "N")],
        check: CHECK.ram(3, "차가 있는 가운데로 곧게 달려 보세요."),
      }),
    ],
    item: [
      TASK.repair(),
      TASK.shield(),
      TASK.own("giant", {
        text: "길이 꽉 막혔습니다. GIANT로 커져서 한 번에 부수고 지나가세요.",
        start: at(0, 48, "N"),
        route: [at(0, -26, "N")],
        cars: [...row("z", 2, [-4.8, -1.6, 1.6, 4.8], "N"), ...row("z", -6, [-4.8, -1.6, 1.6, 4.8], "N")],
        check: CHECK.under("giant"),
      }),
    ],
  },
  armored: {
    focus: "충돌 저항과 강한 돌파",
    driving: [
      TASK.steer({
        title: "느린 출발과 회전",
        text: "출발은 느리지만 제자리에서 돌듯 짧게 돕니다. 화살표를 따라가세요.",
        start: at(0, 30, "N"),
        route: [at(0, 8, "N"), at(-16, 0, "W"), at(-36, 16, "S")],
      }),
      TASK.ram({
        id: "head",
        title: "정면 충돌 버티기",
        text: "앞이 단단해서 잘 멈추지 않습니다. 달려오는 경찰차를 정면으로 받으세요.",
        start: at(36, 46, "N"),
        route: [at(36, -34, "N")],
        police: [[36, -24, "S"]],
        check: CHECK.headOn("경찰차를 피하지 말고 정면으로 받아 보세요."),
      }),
      TASK.ram({
        id: "shove",
        title: "막힌 길 밀어내기",
        text: "잔해가 길을 막았습니다. 속도를 붙여 그대로 밀고 나가세요.",
        start: at(44, 36, "W"),
        route: [at(-16, 36, "W")],
        blocks: row("x", 4, [30.8, 34.4, 38, 41.6], "N"),
        check: CHECK.shove("잔해를 피하지 말고 그대로 밀어 보세요."),
      }),
    ],
    item: [
      TASK.repair(),
      TASK.shield({ text: "SHIELD를 켜면 앞을 막은 것을 훨씬 세게 밀어냅니다. 켜고 들이받으세요." }),
      TASK.own("bulldozer", {
        text: "잔해가 두 겹으로 쌓였습니다. BULLDOZER를 켜고 뚫으세요.",
        start: at(-46, -36, "E"),
        route: [at(28, -36, "E")],
        blocks: [...row("x", 0, [-41.6, -38, -34.4, -30.8], "N"), ...row("x", 5, [-39.8, -36.2, -32.6], "N")],
        check: CHECK.under("bulldozer"),
      }),
    ],
  },
});
export const courseTitles = (id, area) => (COURSES[id]?.[area] || []).map((s) => s.title);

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
// ...and when it last pushed one of its wrecks.
const shoved = (sim, st) => Math.max(0, ...st.blocks.map((w) => (w.bladedAt > st.from ? w.bladedAt : 0)));
const used = (sim, st, id) => (sim.items[id]?.used || 0) > (st.used[id] || 0);

// Nothing of a practice run is worth coins (and none pop up).
const noCoins = (sim) => ((sim.runCoins = 0), (sim.coinKeys = null));
function refill(sim) {
  for (const id of sim.slots || []) Object.assign(sim.items[id], { count: 3, stock: 0 });
}
function place(sim, s) {
  const p = sim.player, a = FACE[s.dir];
  Object.assign(p, { x: s.x, z: s.z, angle: a, vx: 0, vz: 0, speed: 0, turn: 0, steering: 0, slip: 0, lastLegal: { x: s.x, z: s.z } });
  // (Back on its wheels: a MONSTER may have been up on a car, or in the air.)
  Object.assign(p, { air: false, vy: 0, y: 0, climbY: 0, climbPitch: 0, climbRoll: 0, climbing: false });
  for (const k of ["wedge", "postEscape", "recover", "wallStuck", "escapeAngle", "propContact"]) if (p[k]) p[k] = null;
  sim.previousPlayer = { x: s.x, z: s.z };
}
// (st: the task that is over.)
function clearCars(sim, st) {
  clearAbilities(sim); // (an item still on, the DECOY, a BOMB's fuse)
  sim.police = [];
  sim.policeEnabled = false;
  if (sim.wrecks.length) {
    sim.wrecks = [];
    sim.refreshNavigation();
  }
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
// The practice police car: one that only follows. It never arrests, brings
// nobody and blocks nothing (updateTasks, common rules).
function putPolice(sim, [x, z, dir], i) {
  const c = Object.assign(makePolice(700 + i), { x, z, angle: FACE[dir], spawnedAt: sim.elapsed });
  sim.police.push(c);
  sim.policeEnabled = true;
  return c;
}
function putBlock(sim, [x, z, dir]) {
  const w = addWreck(sim, { x, z, angle: FACE[dir] });
  w.born = sim.elapsed - 1; // (it has been lying there)
  return w;
}
// Kept close behind the car until its item has been used: no hurry.
function keepClose(sim, st, task) {
  sim.arrest = 0;
  if (!task.tail || used(sim, st, task.item)) return;
  const p = sim.player;
  for (const c of st.police) {
    const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz);
    if (c.state !== "active" || d <= task.tail) continue;
    const v = Math.hypot(p.vx, p.vz) + 3;
    c.vx = (dx / d) * v;
    c.vz = (dz / d) * v;
  }
}
// Easier after a failed try: the cars to avoid stand further off the gap
// (away from the arrow next to them, across the road).
function eased(task, fails) {
  const m = PACE.ease * Math.min(fails, PACE.easeMax);
  if (!m || !task.strict) return task.cars || [];
  return task.cars.map(([x, z, dir]) => {
    const g = task.route.reduce((a, b) => (Math.hypot(b.x - x, b.z - z) < Math.hypot(a.x - x, a.z - z) ? b : a));
    return DIRS[g.dir][0] ? [x, z + Math.sign(z - g.z) * m, dir] : [x + Math.sign(x - g.x) * m, z, dir];
  });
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
  L.st = { from: sim.elapsed, used: Object.fromEntries((sim.slots || []).map((id) => [id, sim.items[id].used || 0])), cars: eased(task, L.fails).map((c, i) => putCar(sim, c, i, task.wreck)), blocks: (task.blocks || []).map((w) => putBlock(sim, w)), police: (task.police || []).map((c, i) => putPolice(sim, c, i)) };
  Object.assign(L, { phase: "hold", until: sim.elapsed + PACE.hold, note: null });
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
  keepClose(sim, L.st, task);
  if (L.phase === "hold") {
    // (Waits at its start: the line is read first.)
    if (sim.elapsed < L.until) {
      L.st.police.forEach((c, i) => Object.assign(c, { x: task.police[i][0], z: task.police[i][1], angle: FACE[task.police[i][2]], vx: 0, vz: 0 }));
      return place(sim, task.start);
    }
    L.phase = "run";
    return;
  }
  if (L.phase === "ok" || L.phase === "fail") {
    if (sim.elapsed < L.until) return;
    if (L.phase === "fail") return beginTask(sim);
    L.done.push(`${task.area}:${task.id}`);
    L.fails = 0;
    if (++L.index < L.tasks.length) return beginTask(sim);
    L.index = L.tasks.length - 1;
    noCoins(sim);
    return completeMission(sim);
  }
  const missed = followRoute(sim, task.strict && L.fails < PACE.strictTries);
  let v = task.check?.(sim, L.st) ?? null;
  if (!v && missed) v = { fail: SAY.missed };
  if (!v && allPassed(sim)) v = "ok";
  if (v?.hint) {
    L.note = v.hint;
    refill(sim);
    L.st.used = Object.fromEntries(sim.slots.map((id) => [id, sim.items[id].used || 0]));
  } else if (v) Object.assign(L, { phase: v === "ok" ? "ok" : "fail", until: sim.elapsed + PACE.pause, note: v === "ok" ? null : v.fail, retries: L.retries + (v === "ok" ? 0 : 1), fails: L.fails + (v === "ok" ? 0 : 1) });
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
// (A task's police car is put there by the task: no fleet of its own.)
const alone = Object.freeze({ ...quiet, fleet: Object.freeze({ start: 0, every: 999, max: 0 }) });

// The car licence: the areas asked for (sim.licenceAreas), task by task.
registerMission({
  ...common,
  id: CAR_LICENSE,
  type: "license",
  title: "차량 라이센스",
  objective: "이 차의 주행과 아이템을 짧게 연습합니다.",
  target: 6,
  rules: alone,
  progressLabel: "과제",
  progress: (sim) => run(sim)?.done.length || 0,
  setup(sim) {
    const course = COURSES[sim.vehicleId] || COURSES.starter;
    const areas = sim.licenceAreas?.length ? sim.licenceAreas : AREAS;
    noCoins(sim);
    sim.licence = { kind: "car", areas: [...areas], tasks: areas.flatMap((a) => course[a].map((t) => ({ ...t, area: a }))), index: 0, done: [], retries: 0, fails: 0, st: null };
    sim.cordonCooldownUntil = sim.roadblockCooldownUntil = Infinity;
    sim.heliEnabled = false; // (these three are set anew by every game)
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
    place(sim, COURSES.starter.driving[0].start);
    sim.checkpoints = COURSES.starter.driving[0].route.map(checkpoint);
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
      text: L.phase === "ok" ? SAY.ok : L.note || t.text,
      mood: L.phase === "ok" ? "ok" : L.phase === "fail" ? "fail" : "",
      item: L.phase === "run" || L.phase === "hold" ? t.item || null : null,
    };
  }
  if (L.kind === "practice")
    return allPassed(sim)
      ? { kicker: "PRACTICE", step: "", title: "자유 주행", text: "마음껏 달려 보세요. 끝내려면 일시정지를 누르세요.", mood: "", item: null }
      : { kicker: "PRACTICE", step: `${sim.checkpoints.filter((c) => c.passed).length}/${sim.checkpoints.length}`, title: "기본 조작", text: COURSES.starter.driving[0].text, mood: "", item: null };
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
