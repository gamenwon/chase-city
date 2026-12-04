// V2.0 common mission system.
//
// Every mission is one data entry with its own goal, time limit, success and
// failure conditions, reward and map. The simulation runs the same driving,
// collision and city code for all of them; a mission only says which systems
// are on (rules), what to check each step (update) and what the HUD shows.
//
// Mission entry fields:
//   id, title, objective, type ("chase", "collect", later "carry",
//     "stealth", "evade"...), mapId, durationClass ("short" 30-90 s,
//     "challenge" 2-3 min)
//   timeLimit   seconds, or null for no clock (fails with "timeout")
//   target      number the progress counts up to (seconds, items...)
//   reward      { type: "credits", amount } - game credits only
//   rules       { police } - systems this mission uses
//   failOn      results that end the run as a failure
//   continueOn  failures an ad continue may revive (once per run)
//   setup(sim)  after reset, before START (place items...)
//   update(sim) each step after physics, unless the run already ended
//   hud(sim)    the mission card line on the HUD
//
// Order on the select screen is not here: see catalog.js.
import { crossedExit } from "./escape.js";
import { createTarget, TARGET } from "./target.js";
import { createChaos, updateChaos } from "./chaos.js";
import { RUSH, RUSH_TOTAL, setupCoinRush, updateCoinRush, rushGuide, bigTaken } from "./coinrush.js";
import { TRAINING_PLACEMENTS as TP } from "../world/training.js";

const SURVIVAL_SECONDS = 60;
// Map missions: COIN RUSH (downtown) and CARGO RUN (port).
export const COIN_RUSH = Object.freeze({ groups: 8, perGroup: 4, step: 3 });
export const CARGO = Object.freeze({ count: 6, capacity: 1, time: 240, pickRadius: 4.2, dropRadius: 6 });
const TRAINING_SURVIVAL = 40;
// DESERT MINE: MINE ESCAPE. The mine is sealed for the first `lockdown`
// seconds (the police barricades up, the gates shut), then the target gate
// opens; through it before the clock runs out. (First settings, to be
// tuned in play: a clean drive from the pit to a gate is 11-20 s.)
export const MINE_ESCAPE = Object.freeze({ time: 120, lockdown: 45 });

export const MISSIONS = Object.freeze({
  // CITY CHAOS (chaos.js): every activity at once in one city, no clock,
  // until BUSTED or WRECKED. Score, not a single goal.
  cityChaos: Object.freeze({
    id: "cityChaos",
    type: "chaos",
    title: "CITY CHAOS",
    objective: "경찰을 따돌리며 타깃 차량 추격, 코인 수집, 도시 파괴를 자유롭게! 체포되거나 차가 부서질 때까지 최고 점수에 도전하세요.",
    mapId: "downtown",
    // (Map management: CITY CHAOS runs on any built main-stage map; the
    // map is chosen on the main screen.)
    stageMap: true,
    durationClass: "challenge",
    timeLimit: null,
    target: 0,
    reward: Object.freeze({ type: "credits", amount: 0 }),
    rules: Object.freeze({ police: true, chaos: true }),
    failOn: Object.freeze(["arrested", "destroyed"]),
    continueOn: Object.freeze(["arrested", "destroyed"]),
    progressLabel: "점수",
    unit: "",
    progress: (sim) => sim.chaos?.score || 0,
    setup(sim) {
      createChaos(sim);
    },
    update(sim) {
      updateChaos(sim, sim.lastDt || 1 / 60);
    },
    hud: (sim) => `SCORE ${(sim.chaos?.score || 0).toLocaleString("en-US")}`,
  }),
  // The V1.x police chase, unchanged, as one mission among others.
  survival60: Object.freeze({
    id: "survival60",
    type: "chase",
    title: "도시 탈출",
    objective: "60초간 버틴 뒤 외곽 탈출 도로의 최종 게이트를 통과하세요.",
    mapId: "downtown",
    durationClass: "short",
    timeLimit: null,
    target: SURVIVAL_SECONDS,
    reward: Object.freeze({ type: "credits", amount: 500 }),
    rules: Object.freeze({ police: true }),
    failOn: Object.freeze(["arrested", "destroyed"]),
    continueOn: Object.freeze(["arrested", "destroyed"]),
    progressLabel: "생존",
    unit: "초",
    progress: (sim) => Math.min(sim.elapsed, SURVIVAL_SECONDS),
    isComplete: (sim) =>
      sim.escape.phase === "open" &&
      crossedExit(sim.previousPlayer, sim.player, sim.escape.exit),
    update(sim) {
      const m = sim.mission;
      if (sim.elapsed + 1e-7 >= SURVIVAL_SECONDS && sim.escape.phase === "locked") {
        sim.openEscape();
        m.status = "escape";
        return;
      }
      if (this.isComplete(sim)) {
        sim.escape.phase = "escaped";
        completeMission(sim);
      }
    },
    hud: (sim) =>
      sim.escape.phase === "locked"
        ? `생존 ${Math.floor(sim.mission.progress)} / ${SURVIVAL_SECONDS}초`
        : "탈출 · 최종 게이트로 이동",
  }),

  // ---- Map missions (main stage, one per map, with the police and the
  // DESTROYER boss as in a chase): listed under each map's CITY CHAOS.

  // DOWNTOWN: COIN RUSH (coinrush.js). Three coin carriers (gold, blue,
  // green), five BIG COINS each: ram one to knock a coin out (the fifth
  // hit blows it up). Ten BIG COINS open the escape gate; through it before
  // the clock runs out. The map's ordinary coins are only score.
  coinRush: Object.freeze({
    id: "coinRush",
    type: "collect",
    mapMission: true,
    title: "코인 러시",
    objective: "코인 차량 3대를 들이받아 BIG COIN을 빼앗으세요. 10개를 모으면 탈출 게이트가 열립니다. 게이트를 통과하면 성공!",
    mapId: "downtown",
    durationClass: "challenge",
    timeLimit: RUSH.timeLimit,
    target: RUSH.need,
    reward: Object.freeze({ type: "credits", amount: 700 }),
    rules: Object.freeze({ police: true, boss: true }),
    failOn: Object.freeze(["arrested", "destroyed", "timeout"]),
    continueOn: Object.freeze(["arrested", "destroyed", "timeout"]),
    progressLabel: "BIG COIN",
    unit: "개",
    progress: (sim) => bigTaken(sim),
    setup(sim) {
      setupCoinRush(sim);
    },
    update(sim) {
      updateCoinRush(sim);
      if (sim.escape.phase === "open" && crossedExit(sim.previousPlayer, sim.player, sim.escape.exit)) {
        sim.escape.phase = "escaped";
        completeMission(sim);
      }
    },
    guide: (sim) => rushGuide(sim),
    hud: (sim) =>
      sim.escape.phase === "locked"
        ? `BIG COIN ${bigTaken(sim)} / ${RUSH.need} · 남은 ${Math.max(0, Math.ceil(timeLeft(sim)))}초`
        : `탈출 · ${sim.escape.exit.name} (BIG COIN ${bigTaken(sim)}/${RUSH_TOTAL})`,
  }),

  // DESERT MINE: MINE ESCAPE. From the pit floor up to the rim and out
  // through the open gate before the clock runs out; several ways up (the
  // street ramps, the monster truck's rocky ramps, the mini's cracks and
  // adits), the trestles, police, barricades and the boss truck.
  mineEscape: Object.freeze({
    id: "mineEscape",
    type: "chase",
    mapMission: true,
    title: "광산 탈출",
    objective: "광산 바닥에서 출발합니다. 45초 봉쇄 동안 경찰을 따돌린 뒤, 제한 시간 안에 위쪽 가장자리의 탈출 게이트를 통과하세요. 바리케이드와 보스 트럭이 막아섭니다.",
    mapId: "mine",
    durationClass: "challenge",
    timeLimit: MINE_ESCAPE.time,
    target: 1,
    reward: Object.freeze({ type: "credits", amount: 900 }),
    rules: Object.freeze({ police: true, boss: true }),
    failOn: Object.freeze(["arrested", "destroyed", "timeout"]),
    continueOn: Object.freeze(["arrested", "destroyed", "timeout"]),
    progressLabel: "탈출",
    unit: "",
    progress: (sim) => (sim.escape?.phase === "escaped" ? 1 : 0),
    update(sim) {
      const e = sim.escape.exit, p = sim.player;
      void p;
      if (sim.escape.phase === "locked" && sim.elapsed + 1e-7 >= MINE_ESCAPE.lockdown) {
        sim.openEscape();
        sim.mission.status = "escape";
      }
      if (sim.escape.phase === "open" && crossedExit(sim.previousPlayer, sim.player, e)) {
        sim.escape.phase = "escaped";
        completeMission(sim);
      }
    },
    guide: (sim) => ({ x: sim.escape.exit.anchor.x + sim.escape.exit.dx * 16, z: sim.escape.exit.anchor.z + sim.escape.exit.dz * 16, name: sim.escape.exit.name, only: true }),
    hud: (sim) => `${sim.escape.phase === "open" ? `${sim.escape.exit.name} 열림 · 탈출` : `봉쇄 해제까지 ${Math.max(0, Math.ceil(MINE_ESCAPE.lockdown - sim.elapsed))}초`} · 남은 ${Math.max(0, Math.ceil(timeLeft(sim)))}초`,
  }),

  // PORT CITY: CARGO RUN. Crates wait on ship 1's deck (moored off the
  // north quay); drive up its gangway, pick one up (one at a time), down,
  // across the town and up onto ship 2 (off the south quay), into the
  // marked zone. Every crate across before the clock runs out. Falling in
  // the harbour loses the carried crate: it goes back to ship 1.
  cargoRun: Object.freeze({
    id: "cargoRun",
    type: "carry",
    mapMission: true,
    title: "화물 운송",
    objective: "위쪽 1번 배의 화물을 모두 아래쪽 2번 배의 하역 구역으로 옮기세요. 한 번에 1개만 실을 수 있고, 바다에 빠지면 싣고 있던 화물은 1번 배로 돌아갑니다. 경찰과 보스 트럭이 쫓아옵니다.",
    mapId: "port",
    durationClass: "challenge",
    timeLimit: CARGO.time,
    target: CARGO.count,
    reward: Object.freeze({ type: "credits", amount: 800 }),
    rules: Object.freeze({ police: true, boss: true }),
    failOn: Object.freeze(["arrested", "destroyed", "timeout"]),
    continueOn: Object.freeze(["arrested", "destroyed", "timeout"]),
    progressLabel: "운송",
    unit: "개",
    progress: (sim) => sim.cargo?.delivered || 0,
    setup(sim) {
      setupCargo(sim);
    },
    update(sim) {
      updateCargo(sim);
      if (sim.cargo.delivered >= CARGO.count) completeMission(sim);
    },
    // The arrow: to the drop zone when the car is full (or nothing is left
    // to pick up), otherwise to the nearest crate or the zone.
    guide: (sim) => {
      const c = sim.cargo;
      if (!c) return null;
      const left = sim.pickups.some((q) => q.cargo && !q.taken);
      if (c.carried.length >= CARGO.capacity || (c.carried.length && !left)) return { x: c.drop.x, z: c.drop.z, name: "하역 구역", only: true };
      return null;
    },
    hud: (sim) => `운송 ${sim.cargo?.delivered || 0} / ${CARGO.count} · 적재 ${sim.cargo?.carried.length || 0}/${CARGO.capacity} · 남은 ${Math.max(0, Math.ceil(timeLeft(sim)))}초`,
  }),

  // A short no-police mission: proves the system carries other mission
  // types (collect) on the same map, car and city.
  parcels: Object.freeze({
    id: "parcels",
    type: "collect",
    title: "택배 수거",
    objective: "제한 시간 안에 도시 곳곳의 택배 5개를 모두 수거하세요.",
    mapId: "downtown",
    durationClass: "short",
    timeLimit: 80,
    target: 5,
    reward: Object.freeze({ type: "credits", amount: 300 }),
    rules: Object.freeze({ police: false }),
    failOn: Object.freeze(["destroyed", "timeout"]),
    continueOn: Object.freeze(["destroyed", "timeout"]),
    progressLabel: "수거",
    unit: "개",
    pickupRadius: 4.5,
    progress: (sim) => sim.pickups.filter((p) => p.taken).length,
    setup(sim) {
      sim.pickups = placePickups(sim, this.target);
    },
    update(sim) {
      for (const item of sim.pickups) {
        if (item.taken) continue;
        if (Math.hypot(item.x - sim.player.x, item.z - sim.player.z) < this.pickupRadius) {
          item.taken = true;
          item.takenAt = sim.elapsed;
          sim.events.push({
            id: ++sim.eventId,
            type: "pickup",
            x: item.x,
            z: item.z,
            time: sim.elapsed,
          });
        }
      }
      if (sim.pickups.every((p) => p.taken)) completeMission(sim);
    },
    hud: (sim) =>
      `수거 ${sim.mission.progress} / 5 · 남은 ${Math.max(0, Math.ceil(timeLeft(sim)))}초`,
  }),

  // TARGET HUNT: the player is the hunter. One fleeing target car, no
  // police, no clock (first version: chase quality first). Ram it until
  // it is destroyed.
  targetHunt: Object.freeze({
    id: "targetHunt",
    type: "hunt",
    title: "타깃 헌트",
    objective: "도망치는 타깃 차량을 추격해 들이받아 파괴하세요. 세게 부딪힐수록 큰 피해를 줍니다.",
    mapId: "downtown",
    durationClass: "short",
    timeLimit: null,
    target: 100,
    reward: Object.freeze({ type: "credits", amount: 600 }),
    rules: Object.freeze({ police: false }),
    failOn: Object.freeze(["destroyed"]),
    continueOn: Object.freeze(["destroyed"]),
    progressLabel: "타깃 손상",
    unit: "%",
    progress: (sim) => (sim.target ? Math.round(TARGET.health - sim.target.health) : 0),
    setup(sim) {
      sim.target = createTarget(sim);
    },
    update(sim) {
      const t = sim.target;
      if (t?.state === "wrecked" && sim.elapsed - t.wreckedAt >= TARGET.winDelay) completeMission(sim);
    },
    hud: (sim) => {
      const t = sim.target;
      if (!t) return "";
      if (t.state === "wrecked") return "타깃 파괴!";
      const d = Math.round(Math.hypot(t.x - sim.player.x, t.z - sim.player.z));
      return `타깃 내구도 ${Math.ceil(t.health)}% · ${d} m`;
    },
  }),

  // ---- Training Mode (phase 1): the four single missions on the training
  // ground (world/training.js), easiest first. Optional and replayable;
  // placements come from the map's data, the logic is the missions'.

  // 0. Driving practice, the very first lesson: follow the floating yellow
  // arrows through their checkpoints (straight, left, right, a U-turn;
  // facing all four ways). No police, enemies, parcels or coins, no clock,
  // no damage; leaving the route costs nothing (the next checkpoint stays
  // shown, with the guide arrow when it is behind or far).
  trainDrive: Object.freeze({
    id: "trainDrive",
    type: "drive",
    training: true,
    title: "드라이빙 연습",
    objective: "노란 화살표를 따라 체크포인트를 차례로 통과하세요. 직진, 좌회전, 우회전, 유턴을 연습합니다. 경찰·제한 시간·차량 손상이 없습니다.",
    mapId: "training",
    durationClass: "short",
    timeLimit: null,
    target: TP.drive.length,
    reward: Object.freeze({ type: "credits", amount: 50 }),
    rules: Object.freeze({ police: false, damage: false }),
    failOn: Object.freeze([]),
    continueOn: Object.freeze([]),
    progressLabel: "체크포인트",
    unit: "개",
    // Passed: within this distance of the checkpoint, or across its line
    // (the width of the road) going either way.
    passRadius: 7,
    progress: (sim) => sim.checkpoints.filter((c) => c.passed).length,
    setup(sim) {
      const V = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] };
      sim.checkpoints = TP.drive.map((c, i) => ({ id: i, x: c.x, z: c.z, dx: V[c.dir][0], dz: V[c.dir][1], passed: false, passedAt: null }));
    },
    update(sim) {
      const c = sim.checkpoints.find((q) => !q.passed);
      if (c) {
        const p = sim.player, q = sim.previousPlayer;
        const near = Math.hypot(c.x - p.x, c.z - p.z) < this.passRadius;
        const along = (b) => (b.x - c.x) * c.dx + (b.z - c.z) * c.dz;
        const side = Math.abs((p.x - c.x) * c.dz - (p.z - c.z) * c.dx);
        const crossed = q && along(q) < 0 && along(p) >= 0 && side < 9;
        if (near || crossed) {
          c.passed = true;
          c.passedAt = sim.elapsed;
          sim.events.push({ id: ++sim.eventId, type: "checkpoint", x: c.x, z: c.z, time: sim.elapsed });
        }
      }
      if (sim.checkpoints.every((q) => q.passed)) {
        sim.mission.progress = sim.checkpoints.length;
        completeMission(sim);
      }
    },
    // The guide arrow: only when the next checkpoint is behind the car or
    // far away (otherwise the floating arrows show the way).
    guide: (sim) => {
      const c = sim.checkpoints.find((q) => !q.passed);
      if (!c) return null;
      const p = sim.player, d = Math.hypot(c.x - p.x, c.z - p.z);
      const fx = -Math.sin(p.angle), fz = -Math.cos(p.angle);
      const ahead = ((c.x - p.x) * fx + (c.z - p.z) * fz) / (d || 1);
      return d > 30 || ahead < 0.5 ? { x: c.x, z: c.z, name: "체크포인트" } : null;
    },
    hud: (sim) => `체크포인트 ${sim.mission.progress} / ${TP.drive.length}`,
  }),

  // 1. Package collection, the first lesson: no police, no clock, no
  // damage. One parcel at a time (the next one shows when one is picked
  // up) along a route with left and right turns.
  trainParcels: Object.freeze({
    id: "trainParcels",
    type: "collect",
    training: true,
    title: "택배 수거",
    objective: "기본 조작 연습 · 화살표를 따라 택배 7개를 차례로 수거하세요. 경찰·제한 시간·차량 손상이 없습니다.",
    mapId: "training",
    durationClass: "short",
    timeLimit: null,
    target: TP.parcels.length,
    reward: Object.freeze({ type: "credits", amount: 100 }),
    rules: Object.freeze({ police: false, damage: false }),
    failOn: Object.freeze([]),
    continueOn: Object.freeze([]),
    progressLabel: "수거",
    unit: "개",
    pickupRadius: 4.5,
    progress: (sim) => sim.pickups.filter((p) => p.taken).length,
    setup(sim) {
      sim.pickups = TP.parcels.map((p, i) => ({ id: i, x: p.x, z: p.z, taken: false, locked: i > 0 }));
    },
    update(sim) {
      const next = sim.pickups.find((p) => !p.taken);
      if (next && Math.hypot(next.x - sim.player.x, next.z - sim.player.z) < this.pickupRadius) {
        next.taken = true;
        next.takenAt = sim.elapsed;
        sim.events.push({ id: ++sim.eventId, type: "pickup", x: next.x, z: next.z, time: sim.elapsed });
      }
      const after = sim.pickups.find((p) => !p.taken);
      if (after) after.locked = false;
      else {
        sim.mission.progress = sim.pickups.length;
        completeMission(sim);
      }
    },
    hud: (sim) => `수거 ${sim.mission.progress} / ${TP.parcels.length}`,
  }),

  // 2. Coin collection: a figure of eight of coins on the roads, both ways
  // round; collect them all. No police, no clock, no damage.
  trainCoins: Object.freeze({
    id: "trainCoins",
    type: "collect",
    training: true,
    title: "코인 수집",
    objective: "도로 위 코인 길을 따라 달리며 코인을 모두 모으세요. 좌회전·우회전이 번갈아 나옵니다. 경찰·제한 시간·차량 손상이 없습니다.",
    mapId: "training",
    durationClass: "short",
    timeLimit: null,
    target: 0, // (set by the route: see setup)
    reward: Object.freeze({ type: "credits", amount: 100 }),
    rules: Object.freeze({ police: false, damage: false }),
    failOn: Object.freeze([]),
    continueOn: Object.freeze([]),
    progressLabel: "코인",
    unit: "개",
    progress: (sim) => (sim.coins || []).filter((c) => c.route && c.taken).length,
    setup(sim) {
      sim.coins = coinRoute(TP.coinRoute, TP.coinStep).map((p, i) => ({ id: i, x: p.x, z: p.z, y: 1, kind: "road", value: 1, taken: false, route: i, reach: 1.2 }));
    },
    update(sim) {
      const route = sim.coins.filter((c) => c.route != null);
      if (route.length && route.every((c) => c.taken)) {
        sim.mission.progress = route.length;
        completeMission(sim);
      }
    },
    // The arrow: the first coin of the route still out there.
    guide: (sim) => {
      const c = sim.coins.find((q) => q.route != null && !q.taken);
      return c ? { x: c.x, z: c.z, name: "코인" } : null;
    },
    hud: (sim) => `코인 ${sim.mission.progress} / ${sim.coins.filter((c) => c.route != null).length}`,
  }),

  // 3. Target chase: TARGET HUNT on the training ground (the target car
  // starts closer). No police, no clock.
  trainHunt: Object.freeze({
    id: "trainHunt",
    type: "hunt",
    training: true,
    title: "타깃 추격",
    objective: "도망치는 타깃 차량을 쫓아가 들이받아 파괴하세요. 세게 부딪힐수록 큰 피해를 줍니다. 경찰은 나오지 않습니다.",
    mapId: "training",
    durationClass: "short",
    timeLimit: null,
    target: 100,
    reward: Object.freeze({ type: "credits", amount: 150 }),
    rules: Object.freeze({ police: false }),
    failOn: Object.freeze(["destroyed"]),
    continueOn: Object.freeze(["destroyed"]),
    progressLabel: "타깃 손상",
    unit: "%",
    progress: (sim) => (sim.target ? Math.round(TARGET.health - sim.target.health) : 0),
    setup(sim) {
      sim.target = createTarget(sim, TP.target);
    },
    update(sim) {
      const t = sim.target;
      if (t?.state === "wrecked" && sim.elapsed - t.wreckedAt >= TARGET.winDelay) completeMission(sim);
    },
    hud: (sim) => MISSIONS.targetHunt.hud(sim),
  }),

  // 4. City escape: the police chase (first time in the training). Survive
  // 40 s, then out through the open gate. Two police cars to start.
  trainEscape: Object.freeze({
    id: "trainEscape",
    type: "chase",
    training: true,
    title: "도시 탈출",
    objective: `경찰 추격 연습 · ${TRAINING_SURVIVAL}초간 붙잡히지 않고 버틴 뒤 열린 게이트로 빠져나가세요.`,
    mapId: "training",
    durationClass: "short",
    timeLimit: null,
    target: TRAINING_SURVIVAL,
    reward: Object.freeze({ type: "credits", amount: 200 }),
    // (The police themselves as in the city; fewer of them on the small
    // ground: two to start, one more every 15 s, four at most.)
    rules: Object.freeze({ police: true, policeCount: 2, fleet: Object.freeze({ start: 2, every: 15, max: 4 }) }),
    failOn: Object.freeze(["arrested", "destroyed"]),
    continueOn: Object.freeze(["arrested", "destroyed"]),
    progressLabel: "생존",
    unit: "초",
    progress: (sim) => Math.min(sim.elapsed, TRAINING_SURVIVAL),
    update(sim) {
      const m = sim.mission;
      if (sim.elapsed + 1e-7 >= TRAINING_SURVIVAL && sim.escape.phase === "locked") {
        sim.openEscape();
        m.status = "escape";
        return;
      }
      if (sim.escape.phase === "open" && crossedExit(sim.previousPlayer, sim.player, sim.escape.exit)) {
        sim.escape.phase = "escaped";
        completeMission(sim);
      }
    },
    hud: (sim) =>
      sim.escape.phase === "locked"
        ? `생존 ${Math.floor(sim.mission.progress)} / ${TRAINING_SURVIVAL}초`
        : "탈출 · 열린 게이트로 이동",
  }),
});

// Coins every `step` m along a route of road points: none in the last 5 m
// before a turn (a car turning cuts the corner) or the first 11 m after
// one (a car straightening up swings wide), none twice in one place.
export function coinRoute(route, step) {
  const out = [];
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1], b = route[i], L = Math.hypot(b.x - a.x, b.z - a.z);
    const turn = (k) => {
      if (k <= 0 || k >= route.length - 1) return false;
      const p = route[k - 1], q = route[k], r = route[k + 1];
      return Math.abs((q.x - p.x) * (r.z - q.z) - (q.z - p.z) * (r.x - q.x)) > 1e-6;
    };
    for (let s = turn(i - 1) ? 11 : 0; s <= L - (turn(i) ? 5 : 0) + 1e-6; s += step) {
      const p = { x: a.x + ((b.x - a.x) * s) / L, z: a.z + ((b.z - a.z) * s) / L };
      if (out.every((q) => Math.hypot(q.x - p.x, q.z - p.z) > step * 0.6)) out.push(p);
    }
  }
  return out;
}

export const timeLeft = (sim) =>
  sim.mission.definition.timeLimit === null
    ? Infinity
    : sim.mission.definition.timeLimit + sim.mission.extraTime - sim.elapsed;

export function getMission(id) {
  const definition = MISSIONS[id];
  if (!definition) throw new Error(`Unknown mission: ${id}`);
  return definition;
}

export function createMission(id = "survival60") {
  return {
    definition: getMission(id),
    progress: 0,
    status: "pending",
    rewardGranted: false,
    continued: false,
    extraTime: 0,
  };
}

// Success: grant the mission reward once and end the run.
export function completeMission(sim) {
  const m = sim.mission;
  m.status = "completed";
  m.completedAt ??= sim.elapsed;
  if (!m.rewardGranted) {
    sim.credits += m.definition.reward.amount;
    m.rewardGranted = true;
  }
  sim.result = "success";
}

export function updateMission(sim) {
  const m = sim.mission,
    def = m.definition;
  m.progress = def.progress(sim);
  if (sim.result) {
    m.status = "failed";
    return;
  }
  if (def.timeLimit !== null && timeLeft(sim) <= 1e-7) {
    sim.result = "timeout";
    m.status = "failed";
    return;
  }
  def.update(sim);
}

// Five parcels on road centre lines, spread over the city, none at the
// start. Deterministic per run (the simulation's random source).
function placePickups(sim, count) {
  const roads = [-90, -60, -30, 0, 30, 60, 90];
  const spots = [];
  // V2.1 generated city: on the road network (navigation nodes away from
  // junctions, alleys included).
  if (sim.layout.graph)
    for (const n of sim.navigation.nodes)
      if (n.id < (sim.navigation.baseNodeCount ?? sim.navigation.nodes.length) && n.neighbors.length === 2 && !n.level && !n.foot) spots.push({ x: n.x, z: n.z });
  if (!sim.layout.graph)
  for (const line of roads)
    for (const mid of [-75, -45, -15, 15, 45, 75]) {
      spots.push({ x: line, z: mid });
      spots.push({ x: mid, z: line });
    }
  const start = sim.player;
  const pool = spots.filter(
    (s) =>
      Math.hypot(s.x - start.x, s.z - start.z) > 30 &&
      Math.hypot(s.x - start.x, s.z - start.z) < 95,
  );
  const picked = [];
  let guard = 0;
  while (picked.length < count && guard++ < 500) {
    const s = pool[Math.floor(sim.random() * pool.length)];
    if (picked.every((q) => Math.hypot(q.x - s.x, q.z - s.z) > 32))
      picked.push(s);
  }
  return picked.map((s, i) => ({ id: i, x: s.x, z: s.z, taken: false }));
}

// COIN RUSH coins: groups of four along the centre of road edges spread
// over the whole city (farthest from the start and from each other first),
// none on a hill street; the run's only coins.
export function coinRushCoins(sim) {
  const L = sim.layout, p = L.start || { x: 0, z: 0 };
  const roads = (L.graph?.edges || []).filter((e) => e.kind === "road" && !e.hill && !e.deck && e.pts?.length >= 2 && e.a != null);
  const mids = roads.map((e) => {
    const a = e.pts[0], b = e.pts.at(-1), len = Math.hypot(b.x - a.x, b.z - a.z);
    return { e, a, b, len, x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
  }).filter((m) => m.len >= 22 && Math.abs(m.x) < 100 && Math.abs(m.z) < 100);
  const chosen = [];
  const R = sim.random || Math.random;
  while (chosen.length < COIN_RUSH.groups && mids.length) {
    let best = null, bd = -1;
    for (const m of mids) {
      if (chosen.includes(m)) continue;
      const d = Math.min(Math.hypot(m.x - p.x, m.z - p.z) * 0.6, ...chosen.map((c) => Math.hypot(c.x - m.x, c.z - m.z))) + R() * 8;
      if (d > bd) (bd = d), (best = m);
    }
    if (!best) break;
    chosen.push(best);
  }
  const coins = [];
  for (const m of chosen) {
    const ux = (m.b.x - m.a.x) / m.len, uz = (m.b.z - m.a.z) / m.len;
    for (let k = 0; k < COIN_RUSH.perGroup; k++) {
      const s = m.len / 2 + (k - (COIN_RUSH.perGroup - 1) / 2) * COIN_RUSH.step;
      coins.push({ id: coins.length, x: m.a.x + ux * s, z: m.a.z + uz * s, y: 1.0, kind: "road", value: 2, taken: false, rush: true, reach: 0.8 });
    }
  }
  return coins;
}

// CARGO RUN: the crates on ship 1's deck (on its loop lanes, where a car
// drives), the drop zone on ship 2's.
export function setupCargo(sim) {
  const L = sim.layout, [A, Bs] = L.ships || [];
  if (!A || !Bs) {
    sim.cargo = { carried: [], delivered: 0, drop: { x: 0, z: 0 }, seen: 0 };
    sim.pickups = [];
    return;
  }
  const H = A.deckH;
  const [g0, g1] = [...A.gangways].sort((a, b) => a - b);
  const xs = [g0 + 9, (g0 + g1) / 2, g1 - 9];
  sim.pickups = [];
  for (const z of [A.z - 7, A.z + 7]) for (const x of xs) sim.pickups.push({ id: sim.pickups.length, x, z, y: H, taken: false, cargo: true, home: { x, z }, name: "화물" });
  const [h0, h1] = [...Bs.gangways].sort((a, b) => a - b);
  // (On ship 2's lane nearer the quay, whichever side of the town it is.)
  const sb = Bs.side || 1;
  const drop = { x: (h0 + h1) / 2, z: Bs.z - sb * 7, y: H };
  // The drop zone (shown when the car carries something) and the crates
  // stacked there as they arrive.
  sim.pickups.push({ id: sim.pickups.length, ...drop, taken: false, drop: true, locked: true, name: "하역 구역" });
  for (let k = 0; k < CARGO.count; k++) sim.pickups.push({ id: sim.pickups.length, x: drop.x - 3.75 + (k % 4) * 2.5, z: drop.z + sb * (3.2 + Math.floor(k / 4) * 2.2), y: H, taken: false, delivered: true, locked: true });
  sim.cargo = { carried: [], delivered: 0, drop, seen: sim.eventId || 0 };
}
export function updateCargo(sim) {
  const c = sim.cargo, p = sim.player;
  if (!c) return;
  const py = p.y || 0;
  // Fell in the harbour: what it carried goes back to ship 1.
  for (const e of sim.events) {
    if (e.id <= c.seen) continue;
    c.seen = e.id;
    if (e.type === "splash" && e.who === "player" && c.carried.length) {
      for (const item of c.carried) item.taken = false;
      c.carried = [];
      sim.events.push({ id: ++sim.eventId, type: "cargoLost", x: p.x, z: p.z, time: sim.elapsed });
      c.note = { text: "화물을 바다에 빠뜨렸습니다 · 1번 배로 돌아갑니다", at: sim.elapsed };
    }
  }
  // Pick up (up on the deck, room in the car).
  if (c.carried.length < CARGO.capacity && py > 2)
    for (const item of sim.pickups) {
      if (!item.cargo || item.taken || c.carried.length >= CARGO.capacity) continue;
      if (Math.hypot(item.x - p.x, item.z - p.z) < CARGO.pickRadius) {
        item.taken = true;
        item.takenAt = sim.elapsed;
        c.carried.push(item);
        c.note = { text: c.carried.length >= CARGO.capacity ? "적재 완료 · 2번 배 하역 구역으로!" : `화물 적재 ${c.carried.length}/${CARGO.capacity}`, at: sim.elapsed };
        sim.events.push({ id: ++sim.eventId, type: "pickup", x: item.x, z: item.z, time: sim.elapsed });
      }
    }
  // Drop off (in the zone on ship 2's deck).
  const zone = sim.pickups.find((q) => q.drop);
  zone.locked = !c.carried.length;
  if (c.carried.length && py > 2 && Math.hypot(c.drop.x - p.x, c.drop.z - p.z) < CARGO.dropRadius) {
    for (const item of c.carried) {
      item.delivered = true;
      const shown = sim.pickups.find((q) => q.delivered && q.locked && !q.cargo);
      if (shown) shown.locked = false;
    }
    c.delivered += c.carried.length;
    c.note = { text: `하역 완료 · ${c.delivered}/${CARGO.count}`, at: sim.elapsed };
    c.carried = [];
    sim.events.push({ id: ++sim.eventId, type: "pickup", x: c.drop.x, z: c.drop.z, time: sim.elapsed, drop: true });
  }
  while (sim.events.length > 64) sim.events.shift();
}
