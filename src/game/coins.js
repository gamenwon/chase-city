// Gold coins: collected by driving through them, paid into the saved
// balance when the run ends (main.js -> progress.pay, once per run, success
// or failure). Coins are the game's one currency (the former "credits"):
// in-game only, never the company's reward points.
//
// Where they are (placed once per run from the layout, deterministic per
// seed; never inside a building or any solid):
//   roads      a few short rows on ordinary streets
//   alleys     worth more, in the narrow alleys, and up on the elevated
//              road (a risky route: only reached from the deck)
//   ramps      along the real jump arc over the big dirt ramp (computed
//              with the same jump physics as the cars) and a few by the
//              construction site, the plaza, the yard, the park
//   facilities small groups at the gas station, depot, market and other
//              destructible places
// Destruction pays too (selected events only, each object once, chain
// links capped, a per-run cap): see COINS.reward. CHAOS MODE also pays for
// the city's buildings and shop fronts (COINS.chaosCity, same cap) and for
// staying free (COINS.chaosSurvival).
//
// Only the player collects (police and traffic never do); coins are never
// solid. A collected coin does not come back in the same run.
import { groundHeight, updateJump, JUMP } from "./jumps.js";
import { overpassHeight } from "../world/citygen.js";
import { scorePopup } from "./scorefx.js";
import { chaosDestroyed } from "./chaos.js";

export const COINS = Object.freeze({
  radius: 2.6, // forgiving pickup distance (m)
  height: 3.2, // vertical reach (airborne coins)
  value: { road: 1, alley: 2, ramp: 2, facility: 2 },
  // Share of the run's coins by source (initial balance, see report):
  // roads 40 %, alleys 25 %, ramps/special 15 %, destruction 20 %.
  groups: { road: 20, alley: 8, facility: 6 },
  perGroup: { road: 4, alley: 5, facility: 2 },
  reward: {
    police: 2, // a police car blown up
    civilian: 1, // a civilian car that goes up (not every wreck)
    gas: 10, // a fuel island
    depot: 8, // a gas depot tank
    bridge: 12, // a span of the elevated road
    sculpture: 3, // a giant ad off its roof
    landmark: 6, // a statue broken apart
    wheel: 6, // the Ferris wheel off its axle
    fireworks: 5,
    chainLink: 1, // each further link of a chain reaction...
    chainCap: 6, // ...up to this many per run
  },
  // Destruction coins per run at most. CITY CHAOS / CHAOS MODE: 150
  // (destruction is the mode's core; 40 was reached in 15 of 18 measured
  // 5-minute runs, mostly within 3-4 minutes). The standard modes keep 40
  // (short runs that pay a clear reward; they rarely come near it).
  destructionCap: 40,
  chaosDestructionCap: 150,
  // CHAOS MODE only (8th round): city destruction that paid no coins
  // before - a building brought down, a shop front smashed - pays too
  // (attributed to the player as for the score, each one once, under the
  // same per-run cap of 150).
  chaosCity: Object.freeze({ building: 10, shop: 3 }),
  // CHAOS MODE only (8th round): coins for staying free. Every `every` s
  // survived pays pay[police stage] (chaos-run.js STAGES: the later, the
  // harder, the more), but only for a period in which the car drove at
  // least `minMove` m (a car pinned earns nothing) and the player touched
  // the steering at least once (a press, a release, a new stick
  // direction): the car drives itself, so with no hands on it - or one
  // button held down for good - it would still "survive" for a while.
  // Not destruction: not under the cap.
  // (9th round: five police stages in a 90 s run, chaos-run.js; 92 coins
  // for a whole run - with the destruction coins, the boss and the clear
  // bonus about 150-200 coins a minute, bot-measured.)
  chaosSurvival: Object.freeze({ every: 10, pay: Object.freeze([8, 9, 10, 11, 12]), minMove: 40, needInput: true }),
  // CHAOS MODE only (9th round): surviving to the end of the run's clock
  // (CHAOS CLEAR) pays this, on top of what the run earned. Every clear,
  // no first-clear-only rule.
  chaosClear: 40,
});
// The destruction cap that applies to this run.
export const destructionCap = (sim) => (sim?.chaos ? COINS.chaosDestructionCap : COINS.destructionCap);

function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => ((s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0) / 4294967296);
}
const clear = (sim, x, z, pad = 1.2) =>
  Math.max(Math.abs(x), Math.abs(z)) < 103 &&
  !sim.staticSolids.some((q) => Math.abs(q.x - x) < q.w / 2 + pad && Math.abs(q.z - z) < q.d / 2 + pad) &&
  (!sim.navigation?.allowed || sim.navigation.allowed({ x, z }));

// Points along a polyline, every `step` m, from `from` m in.
function along(pts, from, n, step, side = 0) {
  let len = 0;
  const segs = [];
  for (let k = 1; k < pts.length; k++) {
    const a = pts[k - 1], b = pts[k], l = Math.hypot(b.x - a.x, b.z - a.z);
    segs.push({ a, b, l, at: len });
    len += l;
  }
  const out = [];
  for (let i = 0; i < n; i++) {
    const s = from + i * step;
    const g = segs.find((q) => s >= q.at && s <= q.at + q.l);
    if (!g) break;
    const t = (s - g.at) / (g.l || 1), ux = (g.b.x - g.a.x) / (g.l || 1), uz = (g.b.z - g.a.z) / (g.l || 1);
    out.push({ x: g.a.x + (g.b.x - g.a.x) * t - uz * side, z: g.a.z + (g.b.z - g.a.z) * t + ux * side });
  }
  return { pts: out, len };
}

// The arc a car flies over the main ramp at a typical speed (same physics
// as jumps.js), as points every ~2.5 m of flight.
export function rampArc(layout, speed = 22) {
  const m = (layout.mounds || []).find((q) => q.main);
  if (!m) return [];
  const sim = { layout, stats: {}, city: null, elapsed: 0, player: null };
  const body = { x: m.x - m.ux * (m.len + 4), z: m.z - m.uz * (m.len + 4), y: 0, vx: m.ux * speed, vz: m.uz * speed };
  sim.player = body;
  const arc = [];
  let lastX = null;
  for (let f = 0; f < 120; f++) {
    body.x += body.vx / 60;
    body.z += body.vz / 60;
    updateJump(sim, body, 1 / 60, 1);
    if (body.air) {
      if (!lastX || Math.hypot(body.x - lastX.x, body.z - lastX.z) > 2.5) {
        arc.push({ x: body.x, z: body.z, y: body.y });
        lastX = { x: body.x, z: body.z };
      }
    } else if (arc.length) break;
  }
  return arc;
}

export function placeCoins(sim) {
  const L = sim.layout;
  const R = rng((L.seed || 1) * 7919 + 17);
  const coins = [];
  const add = (x, z, kind, y = null) => {
    if (coins.some((c) => Math.hypot(c.x - x, c.z - z) < 1.6)) return;
    if (y == null && !clear(sim, x, z)) return;
    const ground = groundHeight(L.mounds || [], x, z);
    coins.push({ id: coins.length, x, z, y: y ?? ground + 1.0, kind, value: COINS.value[kind], taken: false });
  };
  // Roads: short rows on a lane of random street edges.
  // (The hill road has coins over its crests instead.)
  const roads = (L.graph?.edges || []).filter((e) => e.kind === "road" && !e.hill && e.pts?.length >= 2);
  for (let g = 0, tries = 0; g < COINS.groups.road && tries < 200 && roads.length; tries++) {
    const e = roads[Math.floor(R() * roads.length)];
    const lane = (e.width || 8) / 4 * (R() < 0.5 ? -1 : 1);
    const { len } = along(e.pts, 0, 0, 1);
    if (len < 22) continue;
    const start = 6 + R() * (len - 20);
    const { pts } = along(e.pts, start, COINS.perGroup.road, 3, lane);
    const before = coins.length;
    for (const p of pts) add(p.x, p.z, "road");
    if (coins.length > before) g++;
  }
  // Alleys and shortcuts: worth more.
  // (One group per 14 m of alley, up to the budget.)
  const alleys = L.alleys || [];
  let ag = 0;
  for (const a of alleys) {
    const { len } = along(a.pts, 0, 0, 1);
    const n = Math.max(1, Math.min(3, Math.floor(len / 14)));
    for (let k = 0; k < n && ag < COINS.groups.alley; k++, ag++) {
      const { pts } = along(a.pts, (len * (k + 0.5)) / n - 4.5, COINS.perGroup.alley, 2.4, 0);
      for (const p of pts) add(p.x, p.z, "alley");
    }
  }
  // Risky route: up on the elevated road deck (only a car on the deck
  // reaches them; one under it does not).
  for (const op of L.overpasses || []) {
    const path = op.pts || [op.a, { x: op.a.x + op.u.x * op.L, z: op.a.z + op.u.z * op.L }];
    const { len } = along(path, 0, 0, 1);
    for (const at of [0.3, 0.5, 0.7]) {
      const { pts } = along(path, len * at - 3, 3, 3, 0);
      for (const p of pts) {
        const s0 = len * at;
        const h = overpassHeight(op, Math.max(0, Math.min(op.L, s0)));
        if (h > 2.5) add(p.x, p.z, "alley", h + 1.0);
      }
    }
  }
  // Ramps: along the real jump arc (airborne coins), and one on each
  // small mound.
  for (const p of rampArc(L)) add(p.x, p.z, "ramp", p.y + 0.9);
  for (const m of (L.mounds || []).filter((q) => !q.main)) add(m.x, m.z, "ramp", m.h + 1.0);
  // Facilities: through the yard and the park lanes, by the plaza, the
  // gas station and the depot.
  const feats = L.features || [];
  const lane = (f, n) => {
    const b = f.block;
    if (!b) return;
    const ax = b.alongX ?? true;
    for (let i = 0; i < n; i++) {
      const t = (i - (n - 1) / 2) * 3;
      add(ax ? b.cx + t : b.cx, ax ? b.cz : b.cz + t, "facility");
    }
  };
  for (const f of feats) if (["containers", "funpark", "diner"].includes(f.kind)) lane(f, COINS.perGroup.facility + 1);
  for (const k of ["gas", "gasDepot"]) {
    const l = L.locations?.[k];
    if (!l) continue;
    for (const [dx, dz] of [[0, 12.5], [0, -12.5]]) add(l.x + dx, l.z + dz, "facility");
  }
  return coins;
}

export function resetCoins(sim) {
  // (A map can say no coins lie about: the training ground's missions
  // place their own.)
  sim.coins = sim.layout && sim.layout.coins !== false ? placeCoins(sim) : [];
  sim.runCoins = 0;
  sim.coinStats = { picked: 0, pickedValue: 0, byKind: {}, destruction: 0, chain: 0, rewards: 0, survival: 0, city: 0 };
  sim.coinKeys = new Set();
  sim.chaosSurvival = null; // (CHAOS MODE survival coins: chaosSurvivalCoins)
  sim.coinFx = []; // { x, y, z, value, time, kind: "pick" | "reward" } for the renderer and sound
  sim.scoreFx = []; // floating scores (scorefx.js)
  sim.scoreFxId = 0;
}

// Destruction reward: once per key (object), chain links and the per-run
// total capped.
// `y`: where above the object its floating score shows (null: the ground
// under it plus a lift; scorefx.js).
export function awardCoins(sim, key, kind, x, z, chainDepth = 0, y = null) {
  // (CITY CHAOS: every reward-worthy destruction feeds the combo and the
  // wanted level; it checks who caused it and counts each object once.)
  if (sim.chaos) chaosDestroyed(sim, kind, key, x, z, chainDepth, false, y);
  return payDestruction(sim, key, kind, x, z, chainDepth, y);
}
// The destruction coins themselves (awardCoins; chaos.js for the CHAOS
// MODE city destruction, COINS.chaosCity): once per key, under the cap.
export function payDestruction(sim, key, kind, x, z, chainDepth = 0, y = null, base = null) {
  if (!sim.coinKeys || sim.coinKeys.has(key) || sim.result) return 0;
  sim.coinKeys.add(key);
  const R = COINS.reward;
  let amount = base ?? (R[kind] || 0);
  if (chainDepth > 0 && sim.coinStats.chain < R.chainCap) {
    const extra = Math.min(chainDepth, R.chainCap - sim.coinStats.chain) * R.chainLink;
    sim.coinStats.chain += extra;
    amount += extra;
  }
  amount = Math.min(amount, destructionCap(sim) - sim.coinStats.destruction);
  if (amount <= 0) return 0;
  sim.coinStats.destruction += amount;
  sim.coinStats.rewards++;
  sim.runCoins += amount;
  // (The floating score: the coins the HUD counts; in CITY CHAOS the HUD
  // counts SCORE, shown by chaosDestroyed.)
  if (!sim.chaos) scorePopup(sim, amount, x, y, z, kind);
  sim.coinFx.push({ x, y: 2, z, value: amount, time: sim.elapsed, kind: "reward", reason: kind });
  if (sim.coinFx.length > 40) sim.coinFx.shift();
  return amount;
}

// CHAOS MODE survival coins (COINS.chaosSurvival), every step of the run
// (chaos-run.js). Paid for each whole `every` s survived, at the rate of
// the police stage in force; a period in which the car drove less than
// `minMove` m pays nothing (and is not paid later). Returns the coins paid.
const survivalState = (sim) => (sim.chaosSurvival ||= { paidUpTo: 0, moved: 0, last: { x: sim.player.x, z: sim.player.z }, input: "", touched: 0 });
// The player's steering this step (simulation.js update): a change of it
// counts as a touch for the survival coins.
export function noteSurvivalInput(sim, input = {}) {
  if (!sim.chaosRun || !sim.player) return;
  const v = survivalState(sim), s = input.stick;
  const key = s && Math.hypot(s.x, s.y) > 0.2 ? `s${Math.round(Math.atan2(s.y, s.x) * 4)}` : `${input.left ? "L" : ""}${input.right ? "R" : ""}`;
  if (key !== v.input) v.touched++, (v.input = key);
}
export function chaosSurvivalCoins(sim, stageIndex = 0) {
  if (!sim.chaosRun || sim.result || !sim.coinStats) return 0;
  const S = COINS.chaosSurvival, p = sim.player;
  const v = survivalState(sim);
  // (A jump back - a respawn or recovery glide - is not driving.)
  const step = Math.hypot(p.x - v.last.x, p.z - v.last.z);
  if (step < 12) v.moved += step;
  v.last = { x: p.x, z: p.z };
  if (sim.elapsed + 1e-7 < v.paidUpTo + S.every) return 0;
  v.paidUpTo += S.every;
  const moved = v.moved, touched = v.touched;
  v.moved = 0;
  v.touched = 0;
  if (moved < S.minMove || (S.needInput && !touched)) {
    sim.coinStats.survivalSkipped = (sim.coinStats.survivalSkipped || 0) + 1;
    return 0;
  }
  const amount = S.pay[Math.min(S.pay.length - 1, Math.max(0, stageIndex))];
  sim.runCoins += amount;
  sim.coinStats.survival += amount;
  sim.coinStats.rewards++;
  sim.coinFx.push({ x: p.x, y: 2, z: p.z, value: amount, time: sim.elapsed, kind: "reward", reason: "survival" });
  if (sim.coinFx.length > 40) sim.coinFx.shift();
  return amount;
}

// CHAOS CLEAR (chaos-run.js): the clear bonus, once per run.
export function chaosClearCoins(sim) {
  if (!sim.chaosRun || sim.result || !sim.coinStats || sim.coinStats.clear) return 0;
  const amount = COINS.chaosClear;
  const p = sim.player;
  sim.runCoins += amount;
  sim.coinStats.clear = amount;
  sim.coinStats.rewards++;
  sim.coinFx.push({ x: p.x, y: 2, z: p.z, value: amount, time: sim.elapsed, kind: "reward", reason: "clear" });
  if (sim.coinFx.length > 40) sim.coinFx.shift();
  return amount;
}

// CITY CHAOS coin carrier: every hit throws out one BIG coin worth 10 (it
// arcs out from the van and lands beside it on open ground, never in a
// building); big, and picked up from further away, so it is easy to grab
// while driving. Big coins left lying are capped (the oldest go first).
export const SPILL = Object.freeze({ count: 1, value: 10, size: 2.4, reach: 1.8, r0: 3.2, r1: 4.2, cap: 12, flight: 0.45 });
export function spillCoins(sim, x, z, n = SPILL.count) {
  if (!sim.coins) return 0;
  let made = 0;
  const base = Math.random() * Math.PI * 2;
  for (let i = 0; i < n; i++) {
    const before = made;
    for (let k = 0; k < 6; k++) {
      const a = base + (i / n) * Math.PI * 2 + (Math.random() - 0.5) * 0.5 + k * 0.37;
      const r = SPILL.r0 + Math.random() * (SPILL.r1 - SPILL.r0) - k * 0.3;
      const cx = x + Math.cos(a) * r, cz = z + Math.sin(a) * r;
      if (sim.nearSolids && sim.nearSolids(cx, cz, 0.6).length) continue;
      const ground = groundHeight(sim.layout?.mounds || [], cx, cz);
      sim.coins.push({ id: sim.coins.length, x: cx, z: cz, y: ground + 1.9, kind: "spill", value: SPILL.value, size: SPILL.size, taken: false, born: sim.elapsed, fromX: x, fromZ: z });
      made++;
      break;
    }
    // (No open ground round it, a tight spot: the coin drops where the van
    // is, on its road: a valid hit always pays.)
    if (made === before) {
      sim.coins.push({ id: sim.coins.length, x, z, y: groundHeight(sim.layout?.mounds || [], x, z) + 1.9, kind: "spill", value: SPILL.value, size: SPILL.size, taken: false, born: sim.elapsed, fromX: x, fromZ: z });
      made++;
    }
  }
  // Keep the spilled coins lying about bounded.
  const lying = sim.coins.filter((c) => c.kind === "spill" && !c.taken);
  for (const c of lying.slice(0, Math.max(0, lying.length - SPILL.cap))) c.taken = true;
  sim.coinStats.spilled = (sim.coinStats.spilled || 0) + made;
  return made;
}

// COIN RUSH: a coin carrier lets go of one BIG COIN (the mission's
// objective). Thrown onto the road ahead of it (drivable, clear of
// solids), or round it, or at the player's car if there is no such spot:
// it can always be reached. Never capped or cleared away;
// only the player picking it up takes it.
export const BIG = Object.freeze({ value: 10, size: 3.2 });
export function dropBigCoin(sim, t, carrier) {
  if (!sim.coins) return null;
  const ok = (x, z) =>
    !(sim.nearSolids && sim.nearSolids(x, z, 1.2).length) &&
    (!sim.navigation?.allowed || sim.navigation.allowed({ x, z }));
  // Thrown ahead along the van's road: the player chasing it drives
  // straight over it (behind the van would be behind the player's car, a
  // turn and a lap away). The last one (the van stops, a wreck) to one side
  // so the wreck never covers it. Then round it; never under the van.
  const fx = -Math.sin(t.angle), fz = -Math.cos(t.angle), rx = Math.cos(t.angle), rz = -Math.sin(t.angle);
  const tries = [];
  const sides = t.carrier?.stock === 0 ? [2.6, -2.6] : [0, 1.6, -1.6];
  for (const k of [6, 8, 10, 4.5]) for (const l of sides) tries.push([t.x + fx * k + rx * l, t.z + fz * k + rz * l]);
  const base = Math.random() * Math.PI * 2;
  for (let k = 0; k < 8; k++) {
    const a = base + k * 0.79, r = SPILL.r0 + 1 + Math.random() * (SPILL.r1 - SPILL.r0);
    tries.push([t.x + Math.cos(a) * r, t.z + Math.sin(a) * r]);
  }
  // (Nowhere at all: at the player's car, which has just hit it.)
  let [x, z] = tries.find(([x, z]) => ok(x, z)) || [sim.player.x, sim.player.z];
  const coin = { id: sim.coins.length, x, z, y: groundHeight(sim.layout?.mounds || [], x, z) + 1.9, kind: "big", big: true, rush: true, carrier, value: BIG.value, size: BIG.size, taken: false, born: sim.elapsed, fromX: t.x, fromZ: t.z };
  sim.coins.push(coin);
  sim.coinStats.spilled = (sim.coinStats.spilled || 0) + 1;
  return coin;
}

// Every step: the player drives through coins (never police or traffic).
export function updateCoins(sim) {
  const p = sim.player;
  if (!sim.coins?.length || sim.result) return;
  const py = (p.y || 0) + 0.7;
  const R = sim.vehicle?.stats.coinRadius || COINS.radius;
  for (const c of sim.coins) {
    if (c.taken) continue;
    if (c.born != null && sim.elapsed - c.born < SPILL.flight) continue; // (still flying out)
    // (reach: extra pickup distance a mission gives its coins, e.g. the
    // training coin trail.)
    const r = c.size ? R + SPILL.reach : R + (c.reach || 0);
    if (Math.abs(c.x - p.x) > r || Math.abs(c.z - p.z) > r) continue;
    if (Math.hypot(c.x - p.x, c.z - p.z) > r || Math.abs(c.y - py) > COINS.height) continue;
    c.taken = true;
    c.takenAt = sim.elapsed;
    sim.runCoins += c.value;
    sim.coinStats.picked++;
    sim.coinStats.pickedValue += c.value;
    sim.coinStats.byKind[c.kind] = (sim.coinStats.byKind[c.kind] || 0) + c.value;
    sim.coinFx.push({ x: c.x, y: c.y, z: c.z, value: c.value, time: sim.elapsed, kind: "pick", id: c.id, size: c.size || 1, big: !!c.big });
    if (c.big) sim.events.push({ id: ++sim.eventId, type: "bigCoin", x: c.x, z: c.z, time: sim.elapsed });
    // (A big coin: a call-out on screen too.)
    if (c.size && sim.chaos?.feed) {
      sim.chaos.feed.push({ text: `+${c.value} 코인!`, kind: "big", time: sim.elapsed });
      if (sim.chaos.feed.length > 6) sim.chaos.feed.shift();
    }
    if (sim.coinFx.length > 40) sim.coinFx.shift();
  }
}
void JUMP;
