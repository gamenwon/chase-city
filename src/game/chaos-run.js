// CHAOS MODE (V2.0). 11th round: by default the OPEN RUN (chaos-open.js):
// no clock, behaviour-based WANTED 1-5, destruction score and combo, the
// escape gate at a destruction score, ESCAPE / BUSTED / WRECKED, items from
// the city, destruction and supply. Everything below the open run is the
// 9th-round timed run, kept as a developer comparison (CHAOS_DEV.length
// 60 / 90 / 120) and for the preserved sub-missions (CHAOS_DEV.missions):
//
// 9th round: a 90 s survival run on a map whose four
// standard modes are cleared (modes.js). Survive to the end of the clock
// = CHAOS CLEAR (a success); WRECKED or BUSTED before it ends the run.
// The core is the chase, destruction, the combo and the items: no
// sub-missions (their code is kept below and in chaos-missions.js, off
// unless CHAOS_RUN.missions / CHAOS_DEV.missions turns it on).
//
//   clock       CHAOS_RUN.length s (developer mode: 60 / 90 / 120 to
//               compare, CHAOS_DEV.length); the HUD counts it down
//   difficulty  STAGES: by run time, scaled to the run's length (police
//               cars, armoured units, roadblocks, barricades, the boss,
//               how fast a wrecked police car is replaced); no helicopter
//   supply      SUPPLY: at each new police level one item (or a repair)
//               - the in-run item chances the missions' rewards used to
//               give (giveReward)
//   score       chaos.js: destruction score and combo (player-made only),
//               chain bonus; no score for just surviving
//   coins       coins.js: survival (by stage), destruction (capped), the
//               boss, and the CHAOS CLEAR bonus (COINS.chaosClear)
//
// (The preserved sub-missions, when on: picked for this map, this car and
// the world as it is now, revalidated every half second; one at a time
// with a short breather between; each completion gives REWARDS.)
//
// All numbers are here; nothing below is per map.
import { CHAOS_MISSIONS, chaosMission, missionTuning } from "./chaos-missions.js";
import { grantItem, ITEM_CONFIG } from "./items.js";
import { heal } from "./durability.js";
import { scorePopup } from "./scorefx.js";
import { chaosSurvivalCoins, chaosClearCoins } from "./coins.js";
import { completeMission } from "./missions.js";
import { setupOpenRun, updateOpenRun, settleOpenRun, levelStage } from "./chaos-open.js";

// The run's design length: the stage times below are for it, and scale to
// another length (developer comparison runs).
export const CHAOS_DESIGN_LENGTH = 90;

export const CHAOS_RUN = Object.freeze({
  // 11th round: 0 = the open run (no clock). The 9th round's 90 s clear
  // (survive CHAOS_DESIGN_LENGTH s = CHAOS CLEAR) is a developer
  // comparison now: CHAOS_DEV.length 60 / 90 / 120 (the curve scales).
  length: 0,
  lengths: Object.freeze([60, 90, 120]),
  // Sub-missions: off (9th round). The code is kept for later use.
  missions: false,
  // Police by run time ([at] s of the 90 s design, scaled to the run's
  // length): on the road, armoured units, roadblocks, barricades, the
  // boss; respawn: s before a wrecked police car is replaced (CONFIG
  // respawnSeconds 2.5 elsewhere). The last stage holds to the end.
  // pace: added to the police's own chase difficulty (police.js: sprint
  // speed and length, 0-1 over the first minute) - the late stages chase
  // harder, not only with more cars.
  stages: Object.freeze([
    Object.freeze({ at: 0, name: "초반 추격", wanted: 1, fleet: 3, armored: 0, roadblocks: false, barricades: false, boss: false, respawn: 3.5, pace: 0 }),
    Object.freeze({ at: 20, name: "경찰 증원", wanted: 2, fleet: 4, armored: 0, roadblocks: false, barricades: false, boss: false, respawn: 3, pace: 0 }),
    Object.freeze({ at: 40, name: "도로 차단", wanted: 3, fleet: 5, armored: 0, roadblocks: true, barricades: true, boss: false, respawn: 2.5, pace: 0.1 }),
    Object.freeze({ at: 60, name: "보스 트럭", wanted: 4, fleet: 6, armored: 1, roadblocks: true, barricades: true, boss: true, respawn: 2, pace: 0.25 }),
    Object.freeze({ at: 80, name: "최종 추격", wanted: 5, fleet: 7, armored: 2, roadblocks: true, barricades: true, boss: true, respawn: 1.5, pace: 0.4 }),
  ]),
  // Barricades go up this long after their stage starts (s).
  barricadeDelays: Object.freeze([2, 12]),
  // The boss truck: comes in this long after its stage opens (s, out of
  // sight, by the usual spawn rules), with this share of its full
  // durability (destroyer.js DESTROYER.health) - a 20-30 s fight.
  // charge: s its ram gauge takes to fill (destroyer.js chargeSeconds 2
  // elsewhere): in a 30 s fight it has to be a threat.
  boss: Object.freeze({ delay: 3, health: 0.4, charge: 1.2 }),
  // SUPPLY at each new police level (stage 2 on): one item or a repair
  // (giveReward: a hurt car is repaired first). 0: none.
  supply: true,
  supplyDelay: 2, // s after the new level's callout
  // How often missions are checked (s) and how soon the first one shows.
  checkEvery: 0.5,
  // Category weights for the pick (a specific target is preferred while
  // it is there: it will not come back).
  weights: Object.freeze({ destroy: 3, combat: 2, collect: 2, deliver: 1.5, escape: 1.5 }),
  uniqueBonus: 1.5,
  avoidRecent: 3, // the last n mission ids are not picked again (if anything else can be)
  // 6th round: a mission played already this run weighs less each time
  // (weight / (1 + repeatDecay x times played)).
  repeatDecay: 0.6,
  // 6th round: missions are optional. A mission without a clock that the
  // player leaves alone ends quietly after `expire` s (no "failed", no
  // penalty, the streak kept) - unless it made progress in the last
  // `expireGrace` s. A mission with a clock is a CHALLENGE: its clock
  // runs out = TIME OVER, as before.
  expire: 75,
  expireGrace: 20,
  // After a mission is cleared (or failed): this many seconds [min, max]
  // of free play before the next one starts. One mission at a time: none
  // is picked while the wait runs. (5th round: the wait is not shown -
  // no "next mission in N s"; the next one simply starts.)
  nextDelay: Object.freeze([6, 8]),
});

export const REWARDS = Object.freeze({
  // Mission bonus: base, +step for each mission done in a row within
  // streakWindow s of the last, capped.
  bonus: 300,
  streakStep: 0.25,
  streakMax: 2,
  streakWindow: 30,
  // The mission's reward: one of the item (never past ITEM_CONFIG.max), or
  // a repair of this share of the car when it is hurt; a full slot gives a
  // repair instead, or (car whole) this much score.
  heal: 0.25,
  healBelow: 0.7, // a hurt car (below this share) gets the repair first
  fullScore: 200,
});

const REWARD_LABEL = Object.freeze({ heal: "+HP", repair: "+REPAIR", shield: "+SHIELD", exclusive: "+ITEM", score: "+BONUS" });

// What run.gone always keeps (the missions' fixed targets: chaos-missions.js
// goneAt, gasStation).
const KEEP_GONE = new Set(["shop", "building", "sculpture", "gas"]);

// The run's length in s (0: no clock - the 11th-round open run; with the
// preserved sub-missions on, the RC1 endless run their own tests use) and
// whether sub-missions run.
export function chaosLength() {
  const v = CHAOS_DEV.length;
  return v == null ? CHAOS_RUN.length : v;
}
export const chaosMissionsOn = () => CHAOS_DEV.missions ?? CHAOS_RUN.missions;

// The police's own chase clock in CHAOS MODE (police.js: its difficulty
// grows over the first 60 s): scaled to the run's length, so a 60 s or a
// 120 s run ramps up over the same share of it.
export function chaosPoliceClock(sim) {
  const L = sim.chaosRun?.length;
  return L > 0 ? (sim.elapsed * CHAOS_DESIGN_LENGTH) / L : sim.elapsed;
}

// The police stage at a run time; `length` scales the 90 s design's stage
// times (0 / none: the design's own times).
export function chaosStage(elapsed, length = chaosLength()) {
  const k = length > 0 ? length / CHAOS_DESIGN_LENGTH : 1;
  let s = CHAOS_RUN.stages[0], i = 0;
  CHAOS_RUN.stages.forEach((q, n) => {
    if (elapsed + 1e-7 >= q.at * k) (s = q), (i = n);
  });
  return { ...s, index: i, from: s.at * k };
}

export function createChaosRun(sim) {
  const length = chaosLength();
  // (11th round: the open run unless a developer set a clock or turned the
  // preserved sub-missions on.)
  const open = length === 0 && !chaosMissionsOn();
  const run = {
    open,
    length,
    missions: chaosMissionsOn(),
    current: null,
    completed: 0,
    replaced: 0,
    relocated: 0,
    serial: 0,
    history: [], // { id, category, startedAt, doneAt, reward, replaced }
    recent: [],
    gone: [], // every destruction seen: { kind, key, x, z, at, byPlayer }
    goneKeys: new Set(),
    streak: 0,
    lastDoneAt: null,
    lastBossAt: null,
    checkAt: 0,
    stage: chaosStage(0, length),
    stageAt: 0,
    stageLog: [0], // when each stage began (s)
    bestStreak: 0,
    rewards: { heal: 0, repair: 0, shield: 0, exclusive: 0, score: 0 },
    supplies: 0, // SUPPLY handed out
    cleared: false,
    flash: null, // { text, reward, at } the completion banner
    failed: 0, // timed missions (CHALLENGE) whose clock ran out
    expired: 0, // missions without a clock left alone (no penalty)
    failFlash: null, // { text, at } the last one
    nextAt: 0, // no mission is started before this (the breather)
    feed: [],
  };
  sim.chaosRun = run;
  sim.heliEnabled = false; // (no helicopter in CHAOS MODE)
  const c = sim.chaos;
  c.run = run;
  c.timeStages = true;
  c.noTarget = true;
  c.noSurvivalScore = true;
  c.heliFrom = Infinity;
  c.level = run.stage.wanted;
  c.maxLevel = run.stage.wanted;
  c.stage = run.stage;
  // (The boss: only from its stage, or for a BOSS mission; 9th round: soon
  // after its stage opens, with the CHAOS share of its durability.)
  sim.pressure = { level: 0, fleet: run.stage.fleet, boss: false };
  sim.barricadeTimes = [];
  // (Read by destroyer.js and simulation.js while this run is on.)
  run.bossDelay = CHAOS_RUN.boss.delay;
  run.bossHealth = CHAOS_RUN.boss.health;
  run.bossCharge = CHAOS_RUN.boss.charge;
  // What chaos.js reports.
  c.onDestroyed = (ev) => chaosRunEvent(sim, { type: "destroyed", ...ev });
  c.onSeen = (ev) => {
    run.gone.push({ ...ev, at: sim.elapsed });
    run.goneKeys.add(ev.key);
    // (Capped: the oldest props, cars and the like go first. A building,
    // a shop, a sculpture or the gas station is kept - it never comes
    // back, and its destruction is reported only once (chaos.js seen), so
    // a mission on it offered again could never be completed.)
    if (run.gone.length > 600) {
      const k = run.gone.findIndex((g) => !KEEP_GONE.has(g.kind));
      run.gone.splice(k < 0 ? 0 : k, 1);
    }
  };
  c.onBoss = () => chaosRunEvent(sim, { type: "boss" });
  // 11th round: the open run's WANTED, score table, crates, gate, payout.
  if (open) setupOpenRun(sim, run);
  // (Nothing waits from the start: chaos.js placed no target. With the
  // sub-missions on - or a developer's first mission - the first one now.)
  sim.target = null;
  if (run.missions || CHAOS_DEV.first) nextMission(sim, run);
  return run;
}

// Feed a game event to the mission in play.
export function chaosRunEvent(sim, ev) {
  const run = sim.chaosRun, m = run?.current;
  if (!m || sim.result) return;
  // (A link of a chain reaction that began before this mission started -
  // the last one's explosions still going off - is not this mission's.)
  if (ev.type === "destroyed" && ev.chainDepth > 0 && ev.chainAt != null && ev.chainAt < m.startedAt - 1e-6) return;
  m.def.event?.(sim, run, m.inst, ev);
}

// A mission played its most times this run (MISSION_TUNING repeat.maxPerRun;
// a replaced one did not count).
function capped(sim, run, def) {
  const max = missionTuning(def.id, run, sim.elapsed)?.repeat?.maxPerRun;
  return max != null && run.history.filter((h) => h.id === def.id && h.how !== "replaced").length >= max;
}
function weightOf(def, run) {
  const played = run ? run.history.filter((h) => h.id === def.id && h.how !== "replaced").length : 0;
  return ((CHAOS_RUN.weights[def.category] || 1) * (def.repeatable ? 1 : CHAOS_RUN.uniqueBonus)) / (1 + CHAOS_RUN.repeatDecay * played);
}

// Pick and start the next mission. Never the same id as one of the last
// few, and not the same category as the last one, while anything else
// can be played; nothing that is not available now.
// Development / QA: the first mission of a run, by id (?chaosmission= on
// the page URL; a test mission too). null: picked as usual.
// V2.0 4th round, developer test panel (?dev; this page session only,
// never saved): police: the stage's police fleet replaced (0-8, the game's
// cap CONFIG.maxPolice; cars already out stay); boss: 0 none / 1 allowed
// at any stage (the game runs one boss at a time); time: every mission
// started from now gets this clock (s; 0: none). null: the real rules.
// 9th round: length: the run's clock for developer comparison runs (60 /
// 90 / 120 s; 0: no clock, the RC1 endless run); missions: the preserved
// sub-missions on (true) or off (false); null: CHAOS_RUN's own.
// 11th round: wanted: the open run's WANTED level held at 1-5 (null: by
// behaviour); gate: open the escape gate now (devOpenGate does it at once).
export const CHAOS_DEV = { first: null, police: null, boss: null, time: null, length: null, missions: null, wanted: null };
const devOn = () => CHAOS_DEV.police != null || CHAOS_DEV.boss != null;
export function devStage(st) {
  if (!devOn()) return st;
  return {
    ...st,
    fleet: CHAOS_DEV.police ?? st.fleet,
    boss: CHAOS_DEV.boss == null ? st.boss : CHAOS_DEV.boss > 0,
    dev: true,
  };
}
// The panel's mission controls: the real sequencer, nothing faked.
// Start this mission now (the one in play is dropped as "replaced": no
// reward, no penalty). { ok, why }.
export function devStartMission(sim, id) {
  const run = sim?.chaosRun;
  if (!run || sim.result) return { ok: false, why: "CHAOS MODE 진행 중이 아닙니다" };
  const def = chaosMission(id);
  if (!def) return { ok: false, why: `알 수 없는 미션 ${id}` };
  if (def.maps && !def.maps.includes(sim.mapId)) return { ok: false, why: "이 맵에 없는 미션입니다" };
  const data = def.available(sim, run);
  if (!data) return { ok: false, why: "지금 이 맵 상태에서 시작할 수 없습니다 (대상 없음 / 이미 파괴됨 / 갈 수 있는 위치 없음)" };
  stopMission(sim, run, "replaced");
  run.nextAt = 0;
  run.checkAt = sim.elapsed + CHAOS_RUN.checkEvery;
  if (!startMission(sim, run, def, data)) return { ok: false, why: "시작 실패 (생성 위치 없음)" };
  return { ok: true };
}
// The mission in play again from its start (a new target where it has
// one).
export function devRestartMission(sim) {
  const id = sim?.chaosRun?.current?.id;
  if (!id) return { ok: false, why: "진행 중인 미션이 없습니다" };
  return devStartMission(sim, id);
}
// Skip to the next pick now (no breather); not the same mission again.
export function devNextMission(sim) {
  const run = sim?.chaosRun;
  if (!run || sim.result) return { ok: false, why: "CHAOS MODE 진행 중이 아닙니다" };
  const id = run.current?.id;
  stopMission(sim, run, "replaced");
  run.nextAt = 0;
  run.checkAt = sim.elapsed + CHAOS_RUN.checkEvery;
  run.devPick = true;
  const m = nextMission(sim, run, { exclude: id ? [id] : [] });
  run.devPick = false;
  return m ? { ok: true, id: m.id } : { ok: false, why: "지금 고를 수 있는 미션이 없습니다" };
}
export function nextMission(sim, run = sim.chaosRun, { exclude = [] } = {}) {
  if (CHAOS_DEV.first && !run.history.length && !run.devFirstDone) {
    run.devFirstDone = true;
    const def = chaosMission(CHAOS_DEV.first);
    if (def && startMission(sim, run, def)) return run.current;
  }
  // (Sub-missions off: only a developer's own picks start one.)
  if (!run.missions && !run.devPick) {
    run.current = null;
    return null;
  }
  const lastCat = run.history[run.history.length - 1]?.category;
  const tries = [
    (d) => !run.recent.includes(d.id) && d.category !== lastCat && !exclude.includes(d.id),
    (d) => !run.recent.slice(-1).includes(d.id) && !exclude.includes(d.id),
    (d) => !exclude.includes(d.id),
  ];
  for (const ok of tries) {
    const options = [];
    for (const def of CHAOS_MISSIONS) {
      if (!ok(def) || (def.maps && !def.maps.includes(sim.mapId)) || capped(sim, run, def)) continue;
      const data = def.available(sim, run);
      if (data) options.push({ def, data, w: weightOf(def, run) });
    }
    while (options.length) {
      const total = options.reduce((a, o) => a + o.w, 0);
      let r = sim.random() * total, k = 0;
      for (; k < options.length - 1; k++) if ((r -= options[k].w) <= 0) break;
      const o = options.splice(k, 1)[0];
      if (startMission(sim, run, o.def, o.data)) return run.current;
    }
  }
  run.current = null;
  return null;
}

export function startMission(sim, run, def, data = def.available(sim, run)) {
  if (!data) return false;
  run.serial++;
  const inst = def.start(sim, run, data);
  if (!inst) return false;
  inst.startedAt = sim.elapsed;
  if (CHAOS_DEV.time != null) inst.limit = CHAOS_DEV.time > 0 ? CHAOS_DEV.time : 0;
  run.current = { def, inst, id: def.id, category: def.category, startedAt: sim.elapsed, serial: run.serial, seenHave: inst.have, progressAt: sim.elapsed };
  run.recent.push(def.id);
  while (run.recent.length > CHAOS_RUN.avoidRecent) run.recent.shift();
  sim.events.push({ id: ++sim.eventId, type: "chaosMission", phase: "start", mission: def.id, time: sim.elapsed });
  if (sim.events.length > 64) sim.events.shift();
  return true;
}

function stopMission(sim, run, how) {
  const m = run.current;
  if (!m) return;
  m.def.stop?.(sim, run, m.inst);
  run.history.push({ id: m.id, category: m.category, startedAt: m.startedAt, doneAt: sim.elapsed, how, reward: m.reward || null });
  if (run.history.length > 200) run.history.shift();
  run.current = null;
}

// One mission done: reward, bonus, the banner, the next one at once.
function complete(sim, run) {
  const m = run.current, c = sim.chaos;
  run.completed++;
  const now = sim.elapsed;
  run.streak = run.lastDoneAt != null && now - run.lastDoneAt <= REWARDS.streakWindow ? run.streak + 1 : 1;
  run.bestStreak = Math.max(run.bestStreak, run.streak);
  run.lastDoneAt = now;
  const mult = Math.min(REWARDS.streakMax, 1 + REWARDS.streakStep * (run.streak - 1));
  const bonus = Math.round(REWARDS.bonus * mult);
  const reward = giveReward(sim, run, m.def.reward);
  m.reward = reward;
  c.score += bonus + (reward.score || 0);
  c.counts.missions = run.completed;
  scorePopup(sim, bonus + (reward.score || 0), sim.player.x, (sim.player.y || 0) + 3.2, sim.player.z, "mission");
  run.flash = { text: `${m.def.title(m.inst)} 완료!`, reward, bonus, streak: run.streak, at: now };
  // (The HUD's callout line: short, the game never stops for it.)
  c.feed.push({ text: `MISSION CLEAR! ${REWARD_LABEL[reward.kind] || ""}${run.streak > 1 ? ` · STREAK ×${run.streak}` : ""}`.trim(), kind: "mission", time: now });
  if (c.feed.length > 6) c.feed.shift();
  sim.events.push({ id: ++sim.eventId, type: "chaosMission", phase: "done", mission: m.id, reward: reward.kind, bonus, time: now });
  if (sim.events.length > 64) sim.events.shift();
  stopMission(sim, run, "done");
  breather(sim, run);
}

// The wait before the next mission (the game runs on; nothing is picked
// until it is over).
function breather(sim, run) {
  const [a, b] = CHAOS_RUN.nextDelay;
  run.nextAt = Math.round((sim.elapsed + a + sim.random() * (b - a)) * 100) / 100;
  run.checkAt = run.nextAt;
}

// 6th round: a mission without a clock left alone - it simply ends, with
// no penalty (no "failed", the streak kept), and the next one comes after
// the breather. The run itself never depends on missions.
function expire(sim, run) {
  run.expired = (run.expired || 0) + 1;
  sim.events.push({ id: ++sim.eventId, type: "chaosMission", phase: "expired", mission: run.current.id, time: sim.elapsed });
  if (sim.events.length > 64) sim.events.shift();
  stopMission(sim, run, "expired");
  breather(sim, run);
}

// A timed mission (a CHALLENGE) whose clock ran out: no reward, the streak
// broken, the next one after the same breather.
function fail(sim, run) {
  const m = run.current, c = sim.chaos, now = sim.elapsed;
  run.failed = (run.failed || 0) + 1;
  run.streak = 0;
  run.failFlash = { text: m.def.title(m.inst), at: now };
  c.feed.push({ text: "TIME OVER", kind: "mission", time: now });
  if (c.feed.length > 6) c.feed.shift();
  sim.events.push({ id: ++sim.eventId, type: "chaosMission", phase: "fail", mission: m.id, time: now });
  if (sim.events.length > 64) sim.events.shift();
  stopMission(sim, run, "timeout");
  breather(sim, run);
}

// The mission's reward: its preferred item, else a repair, else score.
export function giveReward(sim, run, prefer) {
  const share = sim.maxHp ? sim.hp / sim.maxHp : 1;
  const exclusive = sim.slots?.[2];
  const hurt = share < REWARDS.healBelow;
  const tryItem = (kind) => {
    const id = kind === "exclusive" ? exclusive : kind;
    if (!id || !sim.items?.[id]) return null;
    return grantItem(sim, id, 1) ? { kind, item: id, amount: 1 } : null;
  };
  let r = null;
  if (hurt && prefer !== "repair") r = { kind: "heal", amount: heal(sim, REWARDS.heal) };
  if (!r) r = tryItem(prefer);
  if (!r) for (const k of ["repair", "shield", "exclusive"]) if ((r = tryItem(k))) break;
  if (!r && share < 0.999) r = { kind: "heal", amount: heal(sim, REWARDS.heal) };
  if (!r) r = { kind: "score", score: REWARDS.fullScore };
  run.rewards[r.kind] = (run.rewards[r.kind] || 0) + 1;
  return r;
}

// SUPPLY: a new police level hands out one item or a repair (9th round:
// the in-run item chances the sub-missions' rewards used to give).
function supply(sim, run) {
  if (!CHAOS_RUN.supply) return null;
  // (Hurt: a repair first; else REPAIR, SHIELD, the car's own item in
  // turn - never past a slot's cap.)
  const order = ["repair", "shield", "exclusive"];
  const reward = giveReward(sim, run, order[run.supplies % order.length]);
  run.supplies++;
  const c = sim.chaos;
  c.feed.push({ text: `SUPPLY ${REWARD_LABEL[reward.kind] || ""}`.trim(), kind: "supply", time: sim.elapsed });
  if (c.feed.length > 6) c.feed.shift();
  if (reward.score) c.score += reward.score;
  sim.events.push({ id: ++sim.eventId, type: "chaosSupply", reward: reward.kind, item: reward.item || null, time: sim.elapsed });
  if (sim.events.length > 64) sim.events.shift();
  return reward;
}

// The clock ran out with the car free and whole: CHAOS CLEAR.
function clearRun(sim, run) {
  run.cleared = true;
  const c = sim.chaos;
  chaosClearCoins(sim);
  c.feed.push({ text: "CHAOS CLEAR!", kind: "clear", time: sim.elapsed });
  if (c.feed.length > 6) c.feed.shift();
  if (run.current) stopMission(sim, run, "replaced");
  completeMission(sim);
}

// Each step (CHAOS MODE's update, after physics).
export function updateChaosRun(sim) {
  const run = sim.chaosRun, c = sim.chaos;
  if (!run || !c || sim.result) return;
  const now = sim.elapsed;
  // 11th round: the open run (chaos-open.js). (Developer police / boss
  // overrides on top of the level's pursuit.)
  if (run.open) {
    updateOpenRun(sim, run, { wanted: CHAOS_DEV.wanted, stage: devStage });
    if (sim.result) return;
    c.stage = devStage(run.stage);
    // (A sub-mission a developer started still plays out.)
    return missionStep(sim, run, c, now);
  }
  // Difficulty by run time.
  const st = devStage(chaosStage(now, run.length));
  // (Developer panel values changed mid-stage: in force at once.)
  if (st.index === run.stage.index && (st.dev || run.stage.dev) && (st.fleet !== run.stage.fleet || st.boss !== run.stage.boss || !st.dev)) run.stage = c.stage = st;
  if (st.index !== run.stage.index) {
    run.stage = st;
    run.stageAt = now;
    run.stageLog.push(Math.round(now * 100) / 100);
    c.stage = st;
    c.level = st.wanted;
    c.maxLevel = Math.max(c.maxLevel, st.wanted);
    c.levelUpAt = now;
    c.feed.push({ text: `POLICE LV ${st.index + 1} · ${st.name}`, kind: "wanted", time: now });
    if (c.feed.length > 6) c.feed.shift();
    if (st.barricades && !sim.barricadeTimes?.length) sim.barricadeTimes = CHAOS_RUN.barricadeDelays.map((d) => Math.round((now + d) * 100) / 100);
    // (The SUPPLY after the level's own callout has had its moment.)
    if (!run.missions && CHAOS_RUN.supply) run.supplyAt = Math.round((now + CHAOS_RUN.supplyDelay) * 100) / 100;
  }
  if (run.supplyAt != null && now + 1e-7 >= run.supplyAt) {
    run.supplyAt = null;
    supply(sim, run);
  }
  sim.pressure.fleet = st.fleet;
  sim.pressure.boss = st.boss || !!run.bossCalled;
  // Coins for staying free (coins.js COINS.chaosSurvival), by the real
  // stage (the developer panel's police changes do not move it).
  chaosSurvivalCoins(sim, chaosStage(now, run.length).index);
  // The clock (none in the endless test run).
  if (run.length > 0 && now + 1e-7 >= run.length) return clearRun(sim, run);
  missionStep(sim, run, c, now);
}

// The mission in play (the preserved sub-missions).
function missionStep(sim, run, c, now) {
  const m = run.current;
  if (!m) {
    // (The breather after a mission: nothing new until it is over.)
    if (now >= run.checkAt && now >= (run.nextAt ?? 0)) {
      run.checkAt = now + CHAOS_RUN.checkEvery;
      nextMission(sim, run);
    }
    return;
  }
  m.def.tick?.(sim, run, m.inst);
  if (m.inst.have !== m.seenHave) (m.seenHave = m.inst.have), (m.progressAt = now);
  if (m.inst.have >= m.inst.need) return complete(sim, run);
  if (m.inst.limit && now - m.startedAt >= m.inst.limit) return fail(sim, run);
  if (!m.inst.limit && now - m.startedAt >= CHAOS_RUN.expire && now - (m.progressAt ?? m.startedAt) >= CHAOS_RUN.expireGrace) return expire(sim, run);
  if (now >= run.checkAt) {
    run.checkAt = now + CHAOS_RUN.checkEvery;
    if (!m.def.valid(sim, run, m.inst)) {
      run.replaced++;
      c.feed.push({ text: "미션 변경", kind: "mission", time: now });
      if (c.feed.length > 6) c.feed.shift();
      stopMission(sim, run, "replaced");
      nextMission(sim, run, { exclude: [m.id] });
    }
  }
}

// The run is over (missions.js updateMission, every step once a result is
// set): its outcome and payout (chaos-open.js settleOpenRun).
export function settleChaosRun(sim) {
  return settleOpenRun(sim, sim.chaosRun);
}

// What the HUD and the arrow show.
export function chaosRunView(sim) {
  const run = sim.chaosRun;
  if (!run) return null;
  const m = run.current;
  const wait = !m && run.nextAt > sim.elapsed ? Math.ceil(run.nextAt - sim.elapsed - 1e-6) : 0;
  const limit = m?.inst.limit || 0;
  const W = run.wanted;
  return {
    // (11th round open run: WANTED, the gate.)
    open: !!run.open,
    wanted: W ? W.level : null,
    heat: W ? W.heat : null,
    multLevel: W ? W.multLevel : null,
    gate: run.gate || null,
    // (12th round: the progress toward the gate - the destruction score,
    // hands-off destruction at a share.)
    gateScore: run.gateScore ?? null,
    escaped: run.escapedAt != null,
    // (9th round: the run's own clock and police level.)
    length: run.length,
    left: run.length > 0 ? Math.max(0, run.length - sim.elapsed) : null,
    stageName: run.stage.name,
    missions: run.missions,
    cleared: run.cleared,
    // (Between missions: free driving, nothing announced - no countdown
    // to the next one; it simply starts when the breather is over.)
    title: m ? m.def.title(m.inst) : "CHAOS MODE",
    category: m?.category || null,
    have: m?.inst.have ?? 0,
    need: m?.inst.need ?? 0,
    wait,
    // (A timed mission: its clock.)
    time: limit ? { left: Math.max(0, limit - (sim.elapsed - m.startedAt)), total: limit } : null,
    // (6th round: a mission with a clock is a CHALLENGE - the only kind
    // that can be lost; the others are optional and simply end.)
    challenge: !!limit,
    failed: run.failed || 0,
    completed: run.completed,
    elapsed: sim.elapsed,
    stage: run.stage.index + 1,
    flash: run.flash && sim.elapsed - run.flash.at < 2.4 ? run.flash : null,
    markers: m ? m.def.markers?.(sim, run, m.inst) || [] : [],
  };
}
// The guide panel's names for the markers' labels (a brand's name - a
// landmark, a shop - is shown as it is).
const GUIDE_NAMES = Object.freeze({
  GAS: "주유소",
  LIGHTHOUSE: "등대",
  BUILDING: "건물",
  PILLAR: "고가도로 기둥",
  POLICE: "경찰차",
  BOSS: "보스 트럭",
  BOOM: "폭발물",
  TARGET: "타깃 트럭",
  "BIG COIN": "BIG COIN",
  "COIN VAN": "코인 밴",
  CARGO: "화물",
  DROP: "배달 목적지",
  CHECKPOINT: "체크포인트",
});
export function chaosRunGuide(sim) {
  // (11th round: the open escape gate - the measurement bots recognise it
  // by the exit's name, as for ESCAPE.)
  const run = sim.chaosRun;
  if (run?.open && run.gate && sim.escape?.phase === "open" && !sim.result) return { x: run.gate.x, z: run.gate.z, name: sim.escape.exit.name, only: true, gate: true };
  // (A mission with its own guide: HIDDEN OBJECT's "?" and hint.)
  const m = sim.chaosRun?.current;
  if (m?.def.guide) return sim.result ? null : m.def.guide(sim, sim.chaosRun, m.inst);
  const v = chaosRunView(sim);
  const q = v?.markers?.[0];
  return q ? { x: q.x, z: q.z, y: q.y, name: GUIDE_NAMES[q.label] || q.label || "목표", only: true } : null;
}
export { chaosMission, ITEM_CONFIG, levelStage };
