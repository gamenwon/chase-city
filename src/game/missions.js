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
import { TRAINING_PLACEMENTS as TP } from "../world/training.js";

const SURVIVAL_SECONDS = 60;
const TRAINING_SURVIVAL = 40;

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
