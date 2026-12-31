// CITY CHAOS: the integrated mode. Not a sequence of missions: every
// activity runs at once in one city, for as long as the player stays free
// and the car holds together (BUSTED or WRECKED end it; nothing else does).
//
//   police      the normal pursuit, cordons and arrests, with a wanted
//               level (1-5) that grows with time and with what the player
//               destroys: more cars, roadblocks from level 3, heavy police
//               SUVs and the helicopter from 4, an armored truck at 5
//   target      one fleeing target car at a time; taken down -> score and
//               coins, a new one comes in off screen after a short delay
//   parcels     a few on the roads; driving through picks one up (any
//               number can be carried); a drop-off point appears while
//               carrying; driving through it delivers them all
//   destruction everything the city already does, plus a combo: each
//               player-made destruction within CHAOS.combo.window s of the
//               last raises the multiplier (capped)
//   coins, repairs  as in every mission (coins.js, repairs.js)
//
// Nothing here resets the city: destroyed things stay destroyed.
// Every number is in CHAOS (evaluation build: balance later).
import { scorePopup } from "./scorefx.js";
import { createTarget } from "./target.js";
import { spawnView, inspectSpawn } from "./spawning.js";
import { COINS, payDestruction } from "./coins.js";

export const CHAOS = Object.freeze({
  // Start calm: two cars a little way back, the wanted level grows.
  startPolice: 2,
  heat: {
    perSecond: 1, // survival
    police: 5, // a police car the player took out
    civilian: 2, // a civilian car wrecked / blown up
    major: 10, // gas station, depot tank, bridge span, landmark...
    shop: 2, // a shop front
    prop: 0.2, // a sign, a lamp, a bin
    target: 10,
    chainLink: 3, // each further link of a chain reaction
  },
  // Heat needed for wanted level 1..5 (survival alone: 2 at 1:00, 3 at
  // 2:30, 4 at 4:20, 5 at 6:20; a steady rampage gets to 4 in 2-3 min).
  levels: [0, 60, 150, 260, 380],
  // Police cars wanted on the road per level, and how many of them heavy.
  fleet: [2, 4, 5, 6, 7],
  // (Evaluation lineup: patrol cars, the armored truck and the helicopter;
  // the heavy SUV stays available but is not sent.)
  heavySuv: [0, 0, 0, 0, 0],
  armored: [0, 0, 0, 1, 2],
  roadblockFrom: 3,
  helicopterFrom: 4,
  // Destruction counts for the player when the player did it (rammed,
  // crushed, its own blast) or it happened within this range of the car.
  attributeRange: 45,
  combo: {
    window: 3, // s to the next destruction to keep the combo
    step: 0.25, // multiplier per further destruction
    maxMultiplier: 5,
  },
  score: {
    prop: 10,
    traffic: 60, // a civilian car wrecked
    shop: 60,
    civilian: 90, // a civilian car blown up
    police: 150,
    sculpture: 200,
    fireworks: 250,
    landmark: 300,
    wheel: 300,
    depot: 350,
    gas: 400,
    bridge: 500,
    chainLink: 40,
    target: 1000,
    parcel: 150,
    delivery: 400, // per parcel delivered
    survivalPerSecond: 2,
  },
  coins: { target: 8, delivery: 3 }, // per target / per parcel delivered
  target: { respawn: 5, min: 75, max: 120 },
  // Parcels and drop-offs: off in the evaluation build (the parcel mission
  // still has them); the code stays for later.
  parcels: { enabled: false, onMap: 4, respawn: 6, radius: 4.5, minGap: 40, deliveryRadius: 7, deliveryMin: 60, deliveryMax: 130 },
});

export const MAJOR = new Set(["gas", "depot", "bridge", "landmark", "wheel", "sculpture", "fireworks"]);

// Road points for parcels and drop-offs: plain stretches of road (not
// junctions, not up on the elevated road).
function roadSpots(sim) {
  const nav = sim.navigation, out = [];
  for (const n of nav.nodes)
    if (n.id < (nav.baseNodeCount ?? nav.nodes.length) && n.neighbors.length === 2 && !n.level && !n.foot) out.push({ x: n.x, z: n.z });
  return out;
}
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export function createChaos(sim) {
  const c = {
    level: 1,
    maxLevel: 1,
    heat: 0,
    score: 0,
    combo: { count: 0, multiplier: 1, until: -1, best: 0, chain: false, label: "" },
    counts: { police: 0, civilian: 0, facilities: 0, props: 0, targets: 0, parcels: 0, deliveries: 0 },
    carried: 0,
    delivery: null, // { x, z } while carrying
    targetDueAt: null,
    targetSerial: 1,
    parcelSerial: 0,
    spots: roadSpots(sim),
    feed: [], // { text, kind, time } short callouts for the HUD
    levelUpAt: -9,
    survivalScored: 0,
    heliFrom: CHAOS.helicopterFrom,
  };
  sim.chaos = c;
  sim.pickups = [];
  if (CHAOS.parcels.enabled) for (let i = 0; i < CHAOS.parcels.onMap; i++) sim.pickups.push(placeParcel(sim, c));
  sim.target = createTarget(sim);
  if (sim.target) sim.target.serial = c.targetSerial;
  return c;
}

function placeParcel(sim, c) {
  const p = sim.player;
  const others = sim.pickups.filter((q) => !q.taken);
  const pool = c.spots.filter((s) => dist(s, p) > 35 && dist(s, p) < 110 && others.every((q) => dist(q, s) > CHAOS.parcels.minGap));
  const list = pool.length ? pool : c.spots;
  const s = list[Math.floor(sim.random() * list.length)] || { x: p.x + 40, z: p.z };
  return { id: ++c.parcelSerial, x: s.x, z: s.z, taken: false };
}

function pickDelivery(sim, c) {
  const p = sim.player;
  const pool = c.spots.filter((s) => dist(s, p) >= CHAOS.parcels.deliveryMin && dist(s, p) <= CHAOS.parcels.deliveryMax);
  const list = pool.length ? pool : c.spots;
  const s = list[Math.floor(sim.random() * list.length)];
  return s ? { x: s.x, z: s.z, since: sim.elapsed } : null;
}

function callout(c, sim, text, kind) {
  c.feed.push({ text, kind, time: sim.elapsed });
  if (c.feed.length > 6) c.feed.shift();
}

// DESTROYER (destroyer.js): a feed line, and on its wreck coins, score and
// heat (works outside CITY CHAOS too: then only the coins).
export function chaosReward(sim, { text, kind = "destroyer", coins = 0, score = 0, heat = 0, x = sim.player.x, z = sim.player.z, y = null }) {
  const c = sim.chaos;
  if (c) {
    if (text) callout(c, sim, text, kind);
    // (CHAOS MODE: the boss is down - a BOSS mission counts it.)
    if (kind === "destroyer" && coins) c.onBoss?.();
    c.score += Math.round(score);
    scorePopup(sim, Math.round(score), x, y, z, kind);
    // (11th round open run: the boss's heat goes to its WANTED.)
    if (c.onRewardHeat) c.onRewardHeat(kind, heat);
    else c.heat += heat;
    if (coins) (c.counts.destroyers = (c.counts.destroyers || 0) + 1);
  }
  if (coins) payCoins(sim, coins, x, z, kind, y);
}

// Coins for an activity (not destruction: not under the destruction cap).
function payCoins(sim, amount, x, z, reason, y = null) {
  if (!amount || sim.result) return;
  sim.runCoins += amount;
  // (Floating score: the coins, when the HUD counts coins.)
  if (!sim.chaos) scorePopup(sim, amount, x, y, z, reason);
  sim.coinStats.rewards++;
  sim.coinFx.push({ x, y: 2, z, value: amount, time: sim.elapsed, kind: "reward", reason });
  if (sim.coinFx.length > 40) sim.coinFx.shift();
}

function addScore(c, base) {
  c.score += Math.round(base);
}

// Something was destroyed (coins.js awardCoins, storefronts, the tally):
// kind as in CHAOS.score, key unique per object, `byPlayer` when the cause
// is known to be the player's own.
export function chaosDestroyed(sim, kind, key, x, z, chainDepth = 0, byPlayer = false, y = null) {
  const c = sim.chaos;
  if (!c || sim.result || !sim.started) return false;
  c.seen ||= new Set();
  if (c.seen.has(key)) return false;
  c.seen.add(key);
  const gap = Math.hypot(x - sim.player.x, z - sim.player.z);
  const near = gap <= CHAOS.attributeRange;
  // (CHAOS MODE: everything destroyed, by anyone - a target gone is gone.)
  c.onSeen?.({ kind, key, x, z, byPlayer: byPlayer || near });
  if (!byPlayer && !near) return false;
  // Counters for the result screen.
  if (kind === "police") c.counts.police++;
  else if (kind === "civilian" || kind === "traffic") c.counts.civilian++;
  else if (kind === "prop") c.counts.props++;
  else c.counts.facilities++;
  // (11th round: more counters - added, none renamed.)
  if (kind === "building") c.counts.collapses = (c.counts.collapses || 0) + 1;
  if (MAJOR.has(kind)) c.counts.landmarks = (c.counts.landmarks || 0) + 1;
  if (chainDepth > 0) c.counts.chainLinks = (c.counts.chainLinks || 0) + 1;
  // (Buildings: each one once, its shop fronts or its collapse.)
  if (kind === "shop" || kind === "building") {
    c.buildingKeys ||= new Set();
    const bk = `${Math.round(x / 4)},${Math.round(z / 4)}`;
    if (!c.buildingKeys.has(bk)) c.buildingKeys.add(bk), (c.counts.buildings = (c.counts.buildings || 0) + 1);
    // (CHAOS MODE: the city's own destruction pays coins too, under the
    // destruction cap; COINS.chaosCity.)
    if (c.run && sim.coinStats) {
      const paid = payDestruction(sim, `city:${key}`, kind, x, z, 0, y, COINS.chaosCity[kind] || 0);
      sim.coinStats.city = (sim.coinStats.city || 0) + paid;
    }
  }
  // Wanted heat. (11th round CHAOS MODE open run: its own behaviour-based
  // WANTED, chaos-run.js - c.wanted takes the event and returns the score
  // weight for it.)
  const H = CHAOS.heat, pace = sim.chaosPace || 1;
  let weight = 1;
  // (12th round: the open run also learns whether the player did it -
  // byPlayer, or right at the car - and how far away it was.)
  if (c.wanted) weight = c.wanted(kind, chainDepth, x, z, byPlayer, gap);
  else {
    c.heat += pace * (kind === "police" ? H.police : kind === "civilian" || kind === "traffic" ? H.civilian : MAJOR.has(kind) ? H.major : kind === "shop" ? H.shop : H.prop);
    if (chainDepth > 0) c.heat += H.chainLink * pace;
  }
  // Combo.
  const now = sim.elapsed, k = c.combo;
  if (now <= k.until) k.count++;
  else {
    k.count = 1;
    k.chain = false;
  }
  if (chainDepth > 0) k.chain = true;
  k.until = now + (c.comboRule || CHAOS.combo).window;
  // (11th round open run: its own, flatter combo curve - comboRule.)
  const CR = c.comboRule || CHAOS.combo;
  k.multiplier = Math.min(CR.maxMultiplier, 1 + CR.step * (k.count - 1));
  k.best = Math.max(k.best, k.count);
  k.label = k.count >= 20 ? "CITY CHAOS" : k.count >= 10 ? "MASSIVE DESTRUCTION" : k.chain ? "CHAIN REACTION" : "COMBO";
  const S = c.scoreTable || CHAOS.score, before = c.score;
  // (11th round table: a chain link is worth more the deeper it is, up to
  // chainDepthMax links.)
  const link = chainDepth > 0 ? S.chainLink * (c.scoreTable ? Math.min(chainDepth, S.chainDepthMax || 1) : 1) : 0;
  addScore(c, ((S[kind] ?? S.prop) * weight + link) * k.multiplier);
  scorePopup(sim, c.score - before, x, y, z, kind);
  // (11th round: the score by kind, for the measurement and the docs.)
  c.scoreBy ||= {};
  c.scoreBy[kind || "prop"] = (c.scoreBy[kind || "prop"] || 0) + (c.score - before);
  c.onScored?.(kind, key, x, z, chainDepth, c.score - before);
  // (CHAOS MODE: the mission in play counts the player's destruction.)
  // (chainAt: when the chain reaction this link belongs to began - blast.js
  // keeps it while a chain plays out - so a mission started meanwhile
  // can tell an old chain from one of its own.)
  c.onDestroyed?.({ kind, key, x, z, chainDepth, chainAt: chainDepth > 0 ? sim.chainRootAt ?? now : now });
  return true;
}

function setLevel(sim, c) {
  let level = 1;
  CHAOS.levels.forEach((h, i) => {
    if (c.heat >= h) level = i + 1;
  });
  // (Never back down within a run.)
  if (level > c.level) {
    c.level = level;
    c.levelUpAt = sim.elapsed;
    c.maxLevel = Math.max(c.maxLevel, level);
    callout(c, sim, `WANTED ${"★".repeat(level)}`, "wanted");
  }
}

// Police cars wanted on the road now, and of which kind the next one is.
export function chaosFleet(sim) {
  // (CHAOS MODE: its stage by survival time, chaos-run.js.)
  if (sim.chaos?.stage) return sim.chaos.stage.fleet;
  return CHAOS.fleet[(sim.chaos?.level || 1) - 1];
}
export function chaosNextPoliceKind(sim) {
  const c = sim.chaos;
  if (!c) return null;
  const i = c.level - 1, active = sim.police.filter((q) => q.state === "active");
  const armored = c.stage ? c.stage.armored : CHAOS.armored[i];
  // (12th round: a CHAOS MODE stage may ask for heavy SUV units too.)
  const suv = c.stage ? c.stage.suv || 0 : CHAOS.heavySuv[i];
  if (active.filter((q) => q.heavy === "armored").length < armored) return "armored";
  if (active.filter((q) => q.heavy === "suv").length < suv) return "suv";
  return null;
}

function hiddenFrom(sim) {
  const view = spawnView(sim.cameraRig?.camera);
  return view ? (pos) => inspectSpawn(view, pos, 0, 6).outside : null;
}

export function updateChaos(sim, dt) {
  const c = sim.chaos;
  if (!c || sim.result) return;
  const p = sim.player, now = sim.elapsed;
  // Survival: heat and a trickle of score. (CHAOS MODE: the police
  // follow the time stages instead, and surviving alone scores nothing.)
  if (!c.timeStages) {
    c.heat += CHAOS.heat.perSecond * dt * (sim.chaosPace || 1);
    setLevel(sim, c);
  }
  const whole = Math.floor(now);
  if (whole > c.survivalScored) {
    if (!c.noSurvivalScore) addScore(c, CHAOS.score.survivalPerSecond * (whole - c.survivalScored));
    c.survivalScored = whole;
  }
  if (now > c.combo.until && c.combo.count) {
    c.combo.count = 0;
    c.combo.multiplier = 1;
  }
  // Target: taken down -> reward; then a new one comes in off screen.
  const t = sim.target;
  if (t && t.state === "wrecked" && !t.rewarded) {
    t.rewarded = true;
    c.counts.targets++;
    c.heat += CHAOS.heat.target;
    addScore(c, CHAOS.score.target);
    scorePopup(sim, CHAOS.score.target, t.x, (t.y || 0) + 2.4, t.z, "target");
    payCoins(sim, CHAOS.coins.target, t.x, t.z, "target");
    callout(c, sim, "TARGET DOWN!", "target");
    // (CHAOS MODE: a target car comes only with its mission.)
    c.targetDueAt = c.noTarget ? null : now + CHAOS.target.respawn;
  }
  if ((!t || t.state === "wrecked") && c.targetDueAt != null && now >= c.targetDueAt) {
    const next = createTarget(sim, { min: CHAOS.target.min, max: CHAOS.target.max, hidden: hiddenFrom(sim) });
    if (next) {
      next.serial = ++c.targetSerial;
      sim.target = next;
      c.targetDueAt = null;
      callout(c, sim, "NEW TARGET", "target");
    } else c.targetDueAt = now + 1; // try again shortly
  }
  // Parcels: pick up by driving through (never from the air). (CHAOS MODE:
  // the pickups are its missions' own.)
  if (c.run) return;
  const R = CHAOS.parcels;
  for (let i = 0; i < sim.pickups.length; i++) {
    const q = sim.pickups[i];
    if (q.taken) {
      if (now - q.takenAt >= R.respawn) sim.pickups[i] = placeParcel(sim, c);
      continue;
    }
    if ((p.y || 0) > 3 || Math.hypot(q.x - p.x, q.z - p.z) > R.radius) continue;
    q.taken = true;
    q.takenAt = now;
    c.carried++;
    c.counts.parcels++;
    addScore(c, CHAOS.score.parcel);
    sim.events.push({ id: ++sim.eventId, type: "pickup", x: q.x, z: q.z, time: now });
    if (sim.events.length > 64) sim.events.shift();
    if (!c.delivery) c.delivery = pickDelivery(sim, c);
    callout(c, sim, c.carried > 1 ? `택배 ${c.carried}개` : "택배 획득", "parcel");
  }
  // Drop-off: drive through it while carrying.
  if (c.delivery && c.carried > 0 && (p.y || 0) < 3 && Math.hypot(c.delivery.x - p.x, c.delivery.z - p.z) <= R.deliveryRadius) {
    const n = c.carried;
    c.counts.deliveries++;
    c.delivered = (c.delivered || 0) + n;
    addScore(c, CHAOS.score.delivery * n);
    payCoins(sim, CHAOS.coins.delivery * n, c.delivery.x, c.delivery.z, "delivery");
    sim.events.push({ id: ++sim.eventId, type: "delivery", x: c.delivery.x, z: c.delivery.z, count: n, time: now });
    if (sim.events.length > 64) sim.events.shift();
    callout(c, sim, `배송 완료 ×${n}`, "delivery");
    c.carried = 0;
    c.delivery = null;
  }
}
