// CHASE CITY gameplay measurement harness (9th round): the real Simulation
// and the real LocationsRuntime (renderer stubbed) driven headless by a bot,
// one JSON line per run. It measures ANY tree passed as ROOT, so the same
// script compares RC1 with a redesigned branch. Nothing in the game is
// edited; the bots press only left / right (and the item buttons, through
// sim.useItem, the same call the HUD makes).
//
// Commands (run from any directory; ROOT is the tree to measure):
//
//   One cell (JSON lines on stdout):
//     node scripts/gameplay-measure.mjs run --root /home/user/gp-measure \
//       --mode target --map downtown --car starter --seeds 1,2,3 [--bot smart|basic] [--cap 900] [--opts '{"k":1}']
//
//   The whole matrix (5 modes x 2 maps x 5 cars x N seeds x bots) with J
//   parallel jobs, then the restart check and the report:
//     node scripts/gameplay-measure.mjs matrix --root /home/user/gp-measure --tag rc1 \
//       [--jobs 2] [--seeds 6] [--bots smart,basic] [--modes target,coin,cargo,escape,chaos] \
//       [--maps downtown,port] [--cars starter,super,mini,monster,armored] [--cap 900] [--out out/gameplay]
//     -> out/gameplay/<tag>/<bot>-<mode>-<map>-<car>.jsonl, restart.json,
//        report.json, report.md (scripts/gameplay-report.mjs)
//     (A cell whose .jsonl already has all its seeds is skipped: rerunning
//     the same command resumes an interrupted matrix. --seed0 N: first seed
//     (default 1); --restart 0: no restart check. Long runs: start it with
//     `setsid nohup ... &` so a shell timeout does not stop it.)
//     RC1 baseline (600 runs, 2 jobs on a shared 4-core box): about 2 h 15 m
//     of wall time, most of it CHAOS (no clock on RC1, cap 900 s); a tree
//     whose modes all end by 90 s needs well under an hour.
//
//   Restart check only (sim.reset between runs leaves no state behind):
//     node scripts/gameplay-measure.mjs restart --root ROOT [--seed 7] > restart.json
//
//   Continuous-play soak (one Simulation, N runs in a row; see cmdSoak):
//     node --expose-gc scripts/gameplay-measure.mjs soak [--runs 300] [--cap 30]
//       [--bot smart+escape --chaos-cap 200]  (11th round: CHAOS runs to their own end)
//
//   Compare two matrices (e.g. RC1 vs the redesign):
//     node scripts/gameplay-report.mjs out/gameplay/rc1 [out/gameplay/new]
//
// Modes: target | coin | cargo | escape | chaos (aliases resolved through
// ROOT's own src/game/modes.js), or a mission id (targetHunt, ...).
// --opts: extra Simulation constructor options as JSON (e.g. a CHAOS length
// switch a later tree adds), passed through unchanged.
// --cap: the longest a run may last (s) when the mission has no clock or a
// longer one; such runs end as "cut". Every mission with its own time limit
// ends by its own rules (timeout) before the cap if the cap is longer.
//
// Bots (both legal-input only, both read the mission definition at run time
// - guide(), timeLimit, progress, escape phase, pickups - never RC1 counts):
//   smart  drives the guide target along the road graph, leads a moving
//          guide target (a fleeing target car, a coin carrier) to ram it,
//          takes a BIG COIN within 40 m first, goes through an open escape
//          gate, wanders away from the police when there is no goal, and
//          uses items: REPAIR under 45 % HP, SHIELD / the car's own item
//          when the police close in or the boss is near, GIANT / BULLDOZER
//          also when the guide target is close ahead; one item per 4 s.
//   basic  the RC1 test driver's plain logic (scripts/missionbot.js as of
//          RC1, frozen here so it is the same in every tree): straight
//          route to the goal, random wander, no items, no leading.
//   Variant flags for bot-artifact checks (10th round): "smart+wall" lets
//   the game's own wall turn-out work (it needs the steering released)
//   before the bot's random unstick; "smart+look" switches to the next
//   waypoint earlier at speed (a fast car starts its turn before the
//   corner). Both still press only left / right.
// Bot results are not human fun: they show time, pressure and economy
// trends, not whether a person enjoys the run.
//
// --diag (10th round, vehicle gap analysis): adds a `diag` field per run -
// arrest countdowns (start pose, police within 5 / 10 / 20 m, how it ended),
// the final arrest's snapshot, slow-downs below the cordon start speed and
// what touched the car just before (wall / police / post / traffic),
// cordons formed, wall hits and the speed before each, time stuck, damage
// by source. Read-only: the run plays exactly as without it.
// --probe-tree DIR (with --diag): when an arrest countdown nears its end,
// also run DIR's own src/game/pin.js escape probe (a patched copy) on the
// same moment and record both answers (the run itself is not changed).
// scripts/vehicle-gap-report.mjs summarises diag runs per car (Wilson CIs).
//
// 11th round (CHAOS as an open destruction run; docs/v2.0-r11-measurement.md):
// every CHAOS run line gains an `r11` field (read-only, nothing else in the
// line changes): outcome (escaped / clear / busted / wrecked / capped),
// WANTED per 10 s bin and every level change (drops = release moments),
// the gate (opening time, score, level), the escape, running totals per
// 10 s (score, building collapses, police, chain links, coins), item
// grants by source, and the payout with its invariant check
// (scripts/r11-metrics.mjs). It reads the R9/R10 90 s run (time stages, no
// gate) and the R11 open run (sim.chaosRun.open) alike.
// Open-run bot policies, as bot flags (r11-metrics.mjs policyDecision):
//   smart+escape   go for the gate as soon as it opens
//   smart+greedy   keep destroying after it opens until WANTED >= 4, HP
//                  under 35 % or 60 s, then go
//   smart+stay     never go (the --cap ends it: "capped")
//   smart+pump     exploit probe: once open, stay near the gate until
//                  WANTED 5 (or HP low / 90 s), then cross at once
//   smart+pumphold as pump, but waits at WANTED 5 for 17 s (the game pays
//                  the lowest level held over its last 15 s) before crossing
//   smart+farm     exploit probe: roam 90 m around the start, never go
//                  before 240 s
//   idle           exploit probe: no input at all
//   +noitem        (with any of them) never presses an item button
//   +chaos         (with any of them) goes to break buildings when it has
//                  nothing else to go to (the core branch's flag, same logic)
// The open run never ends by itself: give such matrices an explicit --cap
// (e.g. 300) and read "capped" as "still running at the cap".
// Report: scripts/chaos-r11-report.mjs LABEL=DIR ... (R9/R10 vs R11).
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { classifyOutcome, createWantedTrack, trackWanted, levelDrops, policyDecision, policyOf, POLICY_DEFAULTS, itemSources, payoutViolations, heldLevelFromLog } from "./r11-metrics.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ALL_MODES = ["target", "coin", "cargo", "escape", "chaos"];
const ALL_MAPS = ["downtown", "port"];
const ALL_CARS = ["starter", "super", "mini", "monster", "armored"];

function parseArgs(argv) {
  const o = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const k = a.slice(2);
      const v = argv[i + 1] != null && !argv[i + 1].startsWith("--") ? argv[++i] : "1";
      o[k] = v;
    } else o._.push(a);
  }
  return o;
}

// ---- headless environment (canvas / document stubs for the renderer-free
// modules that still touch a canvas when built) ----
function installStubs() {
  const fake = new Proxy(function () {}, {
    get: (t, k) =>
      k === Symbol.toPrimitive ? () => 0
        : k === "width" || k === "height" ? 64
          : k === "measureText" ? () => ({ width: 10 })
            : k === "getImageData" ? (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) })
              : k === "then" ? undefined : fake,
    apply: () => fake,
    set: () => true,
  });
  globalThis.document ||= { createElement: () => ({ width: 64, height: 64, getContext: () => fake, style: {} }) };
  globalThis.window ||= { devicePixelRatio: 1, innerWidth: 800, innerHeight: 600, addEventListener() {} };
}

async function loadTree(root) {
  installStubs();
  const R = path.resolve(root) + "/";
  const imp = (p) => import(R + p);
  const THREE = await imp("node_modules/three/build/three.module.js");
  const { Simulation } = await imp("src/game/simulation.js");
  const { mapGenerator } = await imp("src/world/maps.js");
  const { LocationsRuntime } = await imp("src/preview/locations/runtime.js");
  const { setLocations } = await imp("src/preview/locations/layout-consts.js");
  const { angleDelta } = await imp("src/game/config.js");
  const modes = await imp("src/game/modes.js");
  const missions = await imp("src/game/missions.js");
  const pinA = await imp("src/game/pin.js");
  // (11th round, optional: the open run's reward rule, for the payout check.)
  let open11 = null;
  if (fs.existsSync(R + "src/game/chaos-open.js")) open11 = await imp("src/game/chaos-open.js").catch(() => null);
  return { open11, pinA, R, THREE, Simulation, mapGenerator, LocationsRuntime, setLocations, angleDelta, modes, missions };
}

function missionIdOf(T, mode) {
  if (T.missions.MISSIONS[mode]) return mode;
  if (mode === "chaos") return T.modes.CHAOS_MISSION || "chaosMode";
  const id = T.modes.missionOfMode?.(mode);
  if (!id) throw new Error(`unknown mode ${mode}`);
  return id;
}
const modeAlias = (T, missionId) => (missionId === (T.modes.CHAOS_MISSION || "chaosMode") ? "chaos" : T.modes.modeOfMission?.(missionId) || missionId);

// Seeded LCG (same as scripts/autoplay.js random(), copied so the bot does
// not depend on the tree).
function rng(seed) {
  let n = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) >>> 0;
  return () => ((n = (Math.imul(n, 1664525) + 1013904223) >>> 0), n / 4294967296);
}

// ---------------------------------------------------------------- bots ----
function gateGoal(sim) {
  const e = sim.escape.exit, p = sim.player;
  const rx = p.x - e.anchor.x, rz = p.z - e.anchor.z;
  const along = rx * e.dx + rz * e.dz, side = Math.abs(rx * e.dz - rz * e.dx);
  const out = along > -12 && side < 12;
  return out ? { x: e.anchor.x + e.dx * (along + 40), z: e.anchor.z + e.dz * (along + 40), gate: true, moving: true } : { x: e.anchor.x, z: e.anchor.z, gate: true };
}
// 11th round: the CHAOS escape gate (shared interface sim.chaosRun.gate
// {x, z, ...}). Through it the way the ESCAPE gate is driven when the game
// also keeps an escape.js exit there (or the gate carries its own exit
// direction dx / dz); else to the point and on past it along the car's
// heading (crossing is the game's own rule).
function chaosGateOf(sim) {
  const g = sim.chaosRun?.gate;
  return g && Number.isFinite(g.x) && Number.isFinite(g.z) ? g : null;
}
function openGateGoal(sim, g) {
  const p = sim.player;
  const e = sim.escape?.exit;
  if (e?.anchor && Math.hypot(e.anchor.x - g.x, e.anchor.z - g.z) < 40) return gateGoal(sim);
  const ex = g.exit || g;
  const ax = ex.anchor?.x ?? g.x, az = ex.anchor?.z ?? g.z, dx = ex.dx, dz = ex.dz;
  if (Number.isFinite(dx) && Number.isFinite(dz)) {
    const rx = p.x - ax, rz = p.z - az, along = rx * dx + rz * dz, side = Math.abs(rx * dz - rz * dx);
    if (along > -12 && side < 12) return { x: ax + dx * (along + 40), z: az + dz * (along + 40), gate: true, moving: true };
    return { x: ax, z: az, gate: true };
  }
  const d = Math.hypot(ax - p.x, az - p.z);
  if (d < 8) {
    const h = Math.hypot(p.vx || 0, p.vz || 0) > 1 ? Math.atan2(-(p.vx || 0), -(p.vz || 0)) : p.angle;
    return { x: p.x - Math.sin(h) * 30, z: p.z - Math.cos(h) * 30, gate: true, moving: true };
  }
  return { x: ax, z: az, gate: true };
}
// RC1 missionGoal, frozen (basic bot), with `lead` for the smart bot.
// (11th round, open CHAOS run: `avoid` = a gate the policy is not taking
// now; a guide point at it is ignored.)
function goalOf(sim, smart, mem, avoid = null) {
  const p = sim.player;
  {
    let coin = null, cd = 40;
    for (const c of sim.coins || []) {
      if (c.taken || !c.big) continue;
      const d = Math.hypot(c.x - p.x, c.z - p.z);
      if (d < cd) (cd = d), (coin = { x: c.x, z: c.z, moving: d < 22 });
    }
    if (coin) return coin;
  }
  let g = null;
  try { g = sim.mission?.definition?.guide?.(sim); } catch { g = null; }
  if (g && avoid && Number.isFinite(g.x) && Math.hypot(g.x - avoid.x, g.z - avoid.z) < 30) g = null;
  if (g && Number.isFinite(g.x)) {
    if (sim.escape?.phase === "open" && sim.escape.exit && g.name === sim.escape.exit.name) return gateGoal(sim);
    if (smart) {
      // A guide point that moves (a fleeing car, a coin carrier): aim ahead
      // of it, by its own velocity, about the time to get there.
      const last = mem.guide;
      mem.guide = { x: g.x, z: g.z, t: sim.elapsed };
      if (last && sim.elapsed > last.t && Math.hypot(g.x - last.x, g.z - last.z) < 8) {
        const dt = sim.elapsed - last.t;
        const vx = (g.x - last.x) / dt, vz = (g.z - last.z) / dt;
        mem.gv = { x: (mem.gv?.x ?? vx) * 0.8 + vx * 0.2, z: (mem.gv?.z ?? vz) * 0.8 + vz * 0.2 };
        const sp = Math.hypot(mem.gv.x, mem.gv.z);
        if (sp > 3) {
          const d = Math.hypot(g.x - p.x, g.z - p.z), mySp = Math.max(10, Math.hypot(p.vx || 0, p.vz || 0));
          const lead = Math.min(1.2, d / mySp);
          return { x: g.x + mem.gv.x * lead, z: g.z + mem.gv.z * lead, moving: d < 30, chase: true };
        }
      } else mem.gv = null;
    }
    return { x: g.x, z: g.z };
  }
  if (sim.escape?.phase === "open" && !avoid) return gateGoal(sim);
  let best = null, bd = Infinity;
  for (const q of sim.pickups || []) {
    if (q.taken || q.locked || q.delivered || q.drop) continue;
    const d = Math.hypot(q.x - p.x, q.z - p.z);
    if (d < bd) (bd = d), (best = { x: q.x, z: q.z });
  }
  if (best) return best;
  const t = sim.target;
  if (t && t.state === "fleeing") return { x: t.x, z: t.z, moving: true };
  for (const c of sim.carriers || []) if (c.state !== "wrecked") return { x: c.x, z: c.z, moving: true };
  return null;
}

function policeAround(sim) {
  const p = sim.player;
  let n15 = 0, n20 = 0, n40 = 0, cx = 0, cz = 0, k = 0;
  for (const c of sim.police || []) {
    if (c.state !== "active") continue;
    const d = Math.hypot(c.x - p.x, c.z - p.z);
    if (d < 15) n15++;
    if (d < 20) n20++;
    if (d < 40) n40++, (cx += c.x), (cz += c.z), k++;
  }
  return { n15, n20, n40, cx: k ? cx / k : null, cz: k ? cz / k : null };
}

function makeBot(kindFull, seed, T) {
  const [kind, ...flags] = String(kindFull).split("+");
  const LOOK = flags.includes("look"), WALL = flags.includes("wall");
  // 11th round: "+noitem" never presses an item button; an open-run policy
  // flag (r11-metrics.mjs policyDecision: escape | greedy | stay | pump |
  // farm) or the "idle" bot (no input). Only read while an open CHAOS run
  // (sim.chaosRun.open) is on, except idle / farm's local roaming.
  const NOITEM = flags.includes("noitem");
  // ("+chaos", the core branch's destruction-seeking flag, same logic: with
  // nothing to go to - no guide target, the escape gate shut or not taken
  // by the policy - the bot goes to break things, as a CHAOS player does:
  // a building 25-130 m off (rammed until it falls, or given up after
  // 14 s), an item crate only when it is within 40 m.)
  const CHAOS = flags.includes("chaos");
  // 12th round "+hunt" (with +chaos): a stronger stand-in for a player who
  // goes looking for destruction - an item crate within 70 m first; a heavy
  // car (rams police: impact > 1) aims straight at a police car 8-35 m
  // ahead; else a building ahead of the car rather than behind it, rammed
  // for at most 8 s (hit and move on). Still left / right and items only.
  const HUNT = flags.includes("hunt");
  let wreckGoal = null;
  const huntGoal = (sim) => {
    const p = sim.player, fx = -Math.sin(p.angle), fz = -Math.cos(p.angle);
    let best = null, bs = Infinity;
    for (const q of sim.pickups || []) {
      if (q.taken) continue;
      const d = Math.hypot(q.x - p.x, q.z - p.z);
      if (d < 70 && d < bs) (bs = d), (best = { x: q.x, z: q.z, moving: d < 26 });
    }
    if (best) return best;
    if ((sim.vehicle?.stats?.impact || 1) > 1) {
      for (const c of sim.police) {
        if (c.state !== "active") continue;
        const dx = c.x - p.x, dz = c.z - p.z, d = Math.hypot(dx, dz);
        if (d < 8 || d > 35 || (dx * fx + dz * fz) / d < 0.5) continue;
        if (d < bs) (bs = d), (best = { x: c.x, z: c.z, moving: true });
      }
      if (best) return best;
    }
    return null;
  };
  const destructGoal = (sim) => {
    if (HUNT) {
      const h = huntGoal(sim);
      if (h) return h;
    }
    const p = sim.player, seen = sim.chaos?.seen;
    if (wreckGoal && (seen?.has(`building:${wreckGoal.i}`) || sim.elapsed - wreckGoal.at > (HUNT ? 8 : 14))) wreckGoal = null;
    if (!wreckGoal) {
      const bs = sim.layout.buildings;
      let best = null, bd = Infinity;
      for (let k = 0; k < 24; k++) {
        const i = Math.floor(rand() * bs.length), b = bs[i];
        if (!b || b.level || seen?.has(`building:${i}`) || (wreckGoal?.skip || []).includes(i)) continue;
        const d = Math.hypot(b.x - p.x, b.z - p.z);
        if (d < 25 || d > 130) continue;
        // (+hunt: a building ahead of the car first.)
        const ahead = HUNT ? ((b.x - p.x) * -Math.sin(p.angle) + (b.z - p.z) * -Math.cos(p.angle)) / d : 0;
        const sc = d + rand() * 30 - ahead * 40;
        if (sc < bd) (bd = sc), (best = { i, x: b.x, z: b.z, at: sim.elapsed });
      }
      wreckGoal = best;
    }
    if (!wreckGoal) return null;
    const d = Math.hypot(wreckGoal.x - p.x, wreckGoal.z - p.z);
    return { x: wreckGoal.x, z: wreckGoal.z, moving: d < 26 };
  };
  const policy = policyOf(kindFull);
  const pol = { committed: false, decidedAt: null, levelAtDecision: null, start: null, action: null, highSince: null };
  const rand = rng(seed * 7 + 1);
  const smart = kind === "smart";
  let unstickN = 0;
  const mem = { lastUse: -9 };
  let route = [], replanAt = 0, wander = null, lastMoveAt = 0, lastPos = null, unstickUntil = -1, unstickDir = 1, sinceT = 0;
  const tried = {};
  const useItems = (sim) => {
    if (!sim.items || sim.result) return;
    const p = sim.player, near = policeAround(sim);
    const d = sim.destroyer && sim.destroyer.state !== "wrecked" ? Math.hypot(sim.destroyer.x - p.x, sim.destroyer.z - p.z) : Infinity;
    const arrest = sim.arrest || 0;
    const hp = sim.health ?? 100;
    let g = null;
    try { g = sim.mission?.definition?.guide?.(sim); } catch { g = null; }
    const gd = g && Number.isFinite(g.x) ? Math.hypot(g.x - p.x, g.z - p.z) : Infinity;
    const pressed = arrest > 0.3 || near.n15 >= 2;
    for (const id of Object.keys(sim.items)) {
      const slot = sim.items[id];
      if (!slot || slot.count <= 0) continue;
      if (sim.elapsed - (tried[id] ?? -9) < 1.5) continue;
      let want = false;
      if (id === "repair") want = hp < 45;
      else if (id === "shield") want = pressed || d < 18 || (hp < 30 && near.n20 >= 1);
      else if (id === "clear") want = pressed;
      else if (id === "bomb") want = near.n20 >= 2 || arrest > 0.3 || d < 15;
      else if (id === "decoy") want = near.n40 >= 3 || arrest > 0.3;
      else if (id === "giant" || id === "bulldozer") want = pressed || d < 20 || (mem.gv && gd < 25);
      else want = pressed;
      // (One item at a time, as a player would: 4 s after the last one,
      // REPAIR excepted.)
      if (want && id !== "repair" && sim.elapsed - mem.lastUse < 4) want = false;
      if (want) {
        tried[id] = sim.elapsed;
        if (sim.useItem(id)?.ok && id !== "repair") mem.lastUse = sim.elapsed;
      }
    }
  };
  const step = (sim) => {
    const p = sim.player;
    if (sim.elapsed < sinceT) (lastMoveAt = 0), (unstickUntil = -1), (lastPos = null), (pol.committed = false), (pol.decidedAt = null), (pol.start = null), (pol.highSince = null);
    sinceT = sim.elapsed;
    // (Open-run policy: what to do now; the driving below is the same.)
    let dec = null, gate = null;
    if (policy) {
      pol.start ||= { x: p.x, z: p.z };
      gate = chaosGateOf(sim);
      const open = sim.chaosRun?.open === true;
      if (policy === "idle") return {};
      if (open || policy === "farm") {
        const level = sim.chaosRun?.wanted?.level ?? sim.chaos?.level ?? 1;
        const hpShare = sim.maxHp ? sim.hp / sim.maxHp : (sim.health ?? 100) / 100;
        if (level >= POLICY_DEFAULTS.pumpLevel) pol.highSince ??= sim.elapsed;
        else pol.highSince = null;
        dec = policyDecision(policy, { gateOpen: !!gate, gateAt: gate?.openedAt ?? sim.elapsed, elapsed: sim.elapsed, level, hpShare, committed: pol.committed, highSince: pol.highSince });
        if (dec.action === "escape" && !pol.committed) (pol.committed = true), (pol.decidedAt = sim.elapsed), (pol.levelAtDecision = level);
        pol.action = dec.action;
      }
    }
    if (smart && !NOITEM) useItems(sim);
    if (!lastPos || Math.hypot(p.x - lastPos.x, p.z - lastPos.z) > 3) (lastPos = { x: p.x, z: p.z }), (lastMoveAt = sim.elapsed);
    // (+wall: leave a car pressed on a wall to the game's own turn-out - it
    // needs the steering released - before the bot's random unstick.)
    if (WALL && (p.wallStuck || p.postEscape) && sim.elapsed - lastMoveAt > 0.4 && sim.elapsed - lastMoveAt < 3.2) return {};
    if (sim.elapsed - lastMoveAt > 2.2 && sim.elapsed > unstickUntil + 1.5) {
      unstickN++;
      unstickUntil = sim.elapsed + 1.1;
      unstickDir = rand() < 0.5 ? 1 : -1;
      route = [];
      lastMoveAt = sim.elapsed;
    }
    if (sim.elapsed < unstickUntil) return { left: unstickDir > 0, right: unstickDir < 0 };
    const going = dec?.action === "escape" && gate;
    const center = dec?.action === "local" ? (dec.center === "gate" ? gate : pol.start) : null;
    let goal = going ? openGateGoal(sim, gate) : goalOf(sim, smart, mem, dec && !going ? gate : null);
    if (CHAOS && sim.chaosRun && !going && ((dec && dec.action !== "escape") || sim.escape?.phase !== "open") && (!goal || (sim.pickups?.length && !sim.mission?.definition?.guide?.(sim) && Math.hypot(goal.x - p.x, goal.z - p.z) > 40))) goal = destructGoal(sim) || goal;
    // (A local policy: a goal outside its area is dropped for local roaming.)
    if (goal && center && !goal.gate && Math.hypot(goal.x - center.x, goal.z - center.z) > dec.radius) goal = null;
    if (!goal && center && wander && Math.hypot(wander.x - center.x, wander.z - center.z) > dec.radius) wander = null;
    if (!goal) {
      if (!wander || Math.hypot(wander.x - p.x, wander.z - p.z) < 12 || sim.elapsed - lastMoveAt > 4) {
        const nodes = sim.navigation?.nodes || [];
        const near = smart ? policeAround(sim) : null;
        let best = null, bs = -Infinity;
        for (let k = 0; k < (center ? 80 : smart ? 12 : 30); k++) {
          const n = nodes[Math.floor(rand() * nodes.length)];
          if (!n || n.level || Math.hypot(n.x - p.x, n.z - p.z) <= (center ? 25 : 50)) continue;
          // (11th round policies: roam inside the local area; never toward
          // a gate the policy is not taking.)
          if (center && Math.hypot(n.x - center.x, n.z - center.z) > dec.radius) continue;
          if (dec && gate && !going && Math.hypot(n.x - gate.x, n.z - gate.z) < (center === gate ? 25 : 60)) continue;
          if (!smart) { best = n; break; }
          // (Smart: away from the police around, toward the open city.)
          const s = near.cx == null ? rand() : Math.hypot(n.x - near.cx, n.z - near.cz) - Math.hypot(n.x - p.x, n.z - p.z) * 0.3 + rand() * 10;
          if (s > bs) (bs = s), (best = n);
        }
        if (best) wander = { x: best.x, z: best.z };
      }
      goal = wander;
    }
    if (!goal) return {};
    const close = Math.hypot(goal.x - p.x, goal.z - p.z);
    if (close < 22 || goal.moving) route = [goal];
    else if (sim.elapsed >= replanAt || !route.length) {
      route = [...(sim.navigation.findPath({ x: p.x, z: p.z, level: p.level }, goal) || []), goal];
      replanAt = sim.elapsed + 0.8;
    }
    // (+look: switch to the next waypoint earlier at speed - turning radius
    // grows with speed - so a fast car starts its turn before the corner.)
    const reach = LOOK ? Math.max(6, Math.hypot(p.vx || 0, p.vz || 0) * 0.45) : 6;
    while (route.length > 1 && Math.hypot(route[0].x - p.x, route[0].z - p.z) < reach) route.shift();
    const tg = route[0] || goal;
    const d = T.angleDelta(Math.atan2(-(tg.x - p.x), -(tg.z - p.z)), p.angle);
    return { left: d > 0.05, right: d < -0.05 };
  };
  step.unstick = () => unstickN;
  step.policy = () => (policy ? { name: policy, noItems: NOITEM, decidedAt: pol.decidedAt, levelAtDecision: pol.levelAtDecision, lastAction: pol.action } : { name: null, noItems: NOITEM });
  return step;
}

// ------------------------------------------------------------- one run ----
function makeSim(T, missionId, map, car, seed, extra = {}) {
  const s = new T.Simulation(T.mapGenerator(seed, map), { mission: missionId, city: true, cityProfile: "mobile", cityGenerator: T.mapGenerator, random: rng(seed), seed, stageMap: map, vehicle: car, ...extra });
  return s;
}
// A run as the game starts one (main.js newRun): the Simulation already
// exists with a locations runtime attached (which sets liveDestruction, read
// by CHAOS MODE's mission draw), then reset() to the mission, then a new
// runtime for the new city.
function prepareRun(T, missionId, map, car, seed, extra = {}) {
  const s = makeSim(T, missionId, map, car, seed, extra);
  attachRuntime(T, s);
  s.random = rng(seed);
  s.reset(missionId, car, { seed });
  return s;
}
function attachRuntime(T, s) {
  if (s.layout.locations) T.setLocations(s.layout.locations);
  const geo = new T.THREE.BoxGeometry(1, 1, 1).toNonIndexed();
  geo.setAttribute("color", new T.THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 3).fill(0.5), 3));
  const world = { entries: s.layout.buildings.map((b, i) => ({ batchId: i, visualBounds: { max: { y: b.h } }, geometry: geo })), batch: { setVisibleAt() {} }, buildingMaterial: new T.THREE.MeshBasicMaterial() };
  return new T.LocationsRuntime(new T.THREE.Scene(), s, { world }, s.layout);
}
const r1 = (v) => Math.round(v * 10) / 10;
const r2 = (v) => Math.round(v * 100) / 100;
const END = { success: "clear", timeout: "timeout", destroyed: "wrecked", arrested: "busted" };
const PROP_KINDS = new Set(["trash", "sign", "lamp", "tree"]);

// Play one run on `s` (already reset, not started) to its end or the cap.
function playRun(T, s, { mode, map, car, seed, bot: botKind, cap, diag = false, probeTree = null }) {
  s.start();
  const rt = attachRuntime(T, s);
  const bot = makeBot(botKind, seed, T);
  const def = s.mission.definition;
  const dt = 1 / 60;
  const itemIds = Object.keys(s.items || {});
  const items = Object.fromEntries(itemIds.map((id) => [id, { start: s.items[id].count, picked: 0, used: 0 }]));
  const lastCount = Object.fromEntries(itemIds.map((id) => [id, s.items[id].count]));
  const lastUsed = Object.fromEntries(itemIds.map((id) => [id, s.items[id].used || 0]));
  const first = { hit: null, destroy: null, coin: null };
  let lastColl = s.collisions || 0, lastKeys = s.coinKeys?.size || 0, lastTally = s.tally?.total || 0, lastCoins = s.runCoins || 0;
  let lastEvent = 0, chainLinks = 0, explosionsEv = 0;
  let bossSpawn = null, bossSpawns = 0, prevBoss = null;
  const timeline = [];
  let bin = { f: 0, act: 0, n60: 0, n30: 0, maxN60: 0, maxAct: 0, boss: 0 }, binEnd = 10;
  let moved = 0, px = s.player.x, pz = s.player.z, hpLost = 0, lastHp = s.health;
  let aliveAt90 = null;
  let frames = 0;
  // ---- 11th round CHAOS metrics (read-only; any CHAOS run, old or open) ----
  const X = s.chaosRun ? r11Start(s, rt) : null;
  // ---- --diag (vehicle gap analysis; read-only) ----
  const D = { probeCheck: [], slowEps: 0, slowCause: {}, slowToArrest: {}, slowDur: [], cordons: 0, stuckS: 0, slowS: 0, wallHits: 0, wallHitSpeeds: [], policeTouches: 0, episodes: [], pinStarts: { pinned: 0, standoff: 0, cordon: 0 }, botUnstick: 0, near5S: 0 };
  let probed = false, slow = null, lastCordon = s.cordonId || 0, lastTrafficAt = null, lastCiv = 0, lastWallAt = null, ep = null, prevWallFrame = -9, prevArrest = 0, prevWall = s.player.wallContacts || 0, prevGS = 0, prevContact = s.player.policeContactAt, gsHist = [];
  const nearN = (r) => { let n = 0; for (const c of s.police || []) if (c.state === "active" && Math.hypot(c.x - s.player.x, c.z - s.player.z) < r) n++; return n; };
  const wreckN = (r) => { let n = 0; for (const b of s.solids || []) if (b.kind === "wreck" && Math.hypot(b.x - s.player.x, b.z - s.player.z) < r) n++; return n; };
  const snap = () => {
    const p = s.player, bd = s.destroyer && s.destroyer.state !== "wrecked" ? Math.hypot(s.destroyer.x - p.x, s.destroyer.z - p.z) : null;
    return { t: r2(s.elapsed), x: r1(p.x), z: r1(p.z), n5: nearN(5), n10: nearN(10), n20: nearN(20), wrecks6: wreckN(6), sp: r1(p.speed || 0), gs: r1(gsHist.length ? gsHist.reduce((a, b) => a + b, 0) / gsHist.length : 0), pin: s.pin?.reason, standoff: !!s.pin?.standoff, pinTrapped: !!s.pin?.trapped, encl: s.enclosure?.reason, boss: bd == null ? null : r1(bd), hp: Math.round(s.health), sinceWall: lastWallAt != null ? r1(s.elapsed - lastWallAt) : null, sinceTouch: p.policeContactAt != null ? r1(s.elapsed - p.policeContactAt) : null, phase: s.escape?.phase ?? null, level: p.level || 0 };
  };
  // Running totals at the end of each 10 s bin (any cutoff - 60 / 90 / 120 s
  // - can be read back from them): coins earned so far (run coins; the
  // mission reward only comes with a clear), hits, objects destroyed, chain
  // links, police destroyed, items picked / used.
  const cum = () => {
    let pk = 0, us = 0;
    for (const id of itemIds) (pk += items[id].picked), (us += items[id].used);
    let pol = 0, props = 0;
    for (const k of s.coinKeys || []) if (k.startsWith("police:")) pol++;
    for (const [k, v] of Object.entries(s.tally?.counts || {})) if (PROP_KINDS.has(k)) props += v;
    return { coins: s.runCoins || 0, hits: s.collisions || 0, destroyed: (s.coinKeys?.size || 0) + props, chains: chainLinks, police: pol, picked: pk, used: us };
  };
  const wall0 = performance.now();
  while (!s.result && s.elapsed < cap - 1e-9) {
    const input = bot(s) || {};
    s.update(dt, input);
    rt.step(s, dt);
    frames++;
    const p = s.player, t = s.elapsed;
    const st = Math.hypot(p.x - px, p.z - pz);
    if (st < 12) moved += st;
    px = p.x; pz = p.z;
    if (diag) {
      const gs = p.groundSpeed || 0;
      gsHist.push(gs); if (gsHist.length > 60) gsHist.shift();
      if (t > 1.5 && gs < 1.5) D.stuckS += dt;
      if (t > 1.5 && gs < 6) D.slowS += dt;
      if ((p.wallContacts || 0) > prevWall && prevWallFrame !== frames - 1) { D.wallHits++; D.wallHitSpeeds.push(r1(prevGS)); lastWallAt = t; }
      if ((p.wallContacts || 0) > prevWall) { prevWallFrame = frames; lastWallAt = t; }
      prevWall = p.wallContacts || 0; prevGS = gs;
      if (p.policeContactAt !== prevContact && p.policeContactAt != null) { if (prevContact == null || p.policeContactAt - prevContact > 0.3) D.policeTouches++; prevContact = p.policeContactAt; }
      if (nearN(5) >= 1) D.near5S += dt;
      const a = s.arrest || 0;
      if (a > 0 && prevArrest === 0) {
        const kind = s.pin?.standoff ? "standoff" : s.pin?.trapped ? "pinned" : "cordon";
        D.pinStarts[kind]++;
        ep = { start: snap(), kind };
      }
      if (ep && a === 0 && prevArrest > 0) { ep.escapedAfter = r2(t - ep.start.t); ep.max = r2(ep.maxA || prevArrest); ep.how = s.pin?.reason; D.episodes.push({ kind: ep.kind, start: ep.start, escapedAfter: ep.escapedAfter, how: ep.how }); ep = null; }
      if (ep) ep.maxA = Math.max(ep.maxA || 0, a);
      prevArrest = a;
      // slowdown episodes (netSpeed <= 8, the cordon start speed) and their cause
      const ns = p.netSpeed ?? 24;
      if (ns <= 8 && !slow && t > 3) {
        slow = { t };
        const recent = (x) => x != null && t - x < 1.0;
        const kinds = [];
        if (recent(lastWallAt)) kinds.push("wall:" + (p.lastObstacleKind || "wall"));
        if (recent(p.policeContactAt)) kinds.push("police");
        if (p.propContact && recent(p.propContact.at)) kinds.push("post");
        if (recent(lastTrafficAt)) kinds.push("traffic");
        const k = kinds.length ? kinds.join("+") : "other";
        D.slowCause[k] = (D.slowCause[k] || 0) + 1;
        D.slowEps++;
        slow.cause = k;
      } else if (slow && ns > 12) { D.slowDur.push(r1(t - slow.t)); slow = null; }
      if (slow && a > 0 && !slow.arr) { slow.arr = true; D.slowToArrest[slow.cause] = (D.slowToArrest[slow.cause] || 0) + 1; }
      if (probeTree && a >= 2.75 && !probed) {
        probed = true;
        const A = T.pinA.probeEscape(s), B = probeTree.probeEscape(s);
        D.probeCheck.push({ t: r2(t), kind: s.pin?.trapped ? (s.pin.standoff ? "standoff" : "pinned") : "cordon", orig: A.escaped, origBest: r1(A.best), fixed: B.escaped, fixedBest: r1(B.best) });
      }
      if (a === 0) probed = false;
      if ((s.cordonId || 0) > lastCordon) { D.cordons += (s.cordonId || 0) - lastCordon; lastCordon = s.cordonId || 0; }
      { const cv = s.damageStats?.byKind?.civilian || 0; if (cv > lastCiv) { lastTrafficAt = t; lastCiv = cv; } }
    }
    if (s.health < lastHp) hpLost += lastHp - s.health;
    lastHp = s.health;
    // Items: a slot count going up is a pickup / reward; `used` counts uses.
    for (const id of itemIds) {
      const sl = s.items[id];
      const used = sl.used || 0;
      const du = used - lastUsed[id];
      if (du > 0) items[id].used += du;
      // (count rises net of what a use took away this frame)
      const rise = sl.count - lastCount[id] + du * (s.itemsUnlimited ? 0 : 1);
      if (rise > 0) items[id].picked += rise;
      lastCount[id] = sl.count;
      lastUsed[id] = used;
    }
    // Core fun: the first hit, destruction and coin.
    if (first.hit == null && (s.collisions || 0) > lastColl) first.hit = r2(t);
    lastColl = s.collisions || 0;
    const keys = s.coinKeys?.size || 0, tally = s.tally?.total || 0;
    if (first.destroy == null && (keys > lastKeys || tally > lastTally)) first.destroy = r2(t);
    lastKeys = keys; lastTally = tally;
    if (first.coin == null && (s.runCoins || 0) > lastCoins) first.coin = r2(t);
    lastCoins = s.runCoins || 0;
    // Explosion events (chain links: chainDepth > 0), read by id.
    for (const e of s.events || []) {
      if (e.id <= lastEvent) continue;
      lastEvent = e.id;
      if (e.type === "explosion" && !e.dust) {
        explosionsEv++;
        if ((e.chainDepth || 0) > 0) chainLinks++;
      }
    }
    // Boss.
    const boss = s.destroyer && s.destroyer.state !== "wrecked" ? s.destroyer : null;
    if (boss && boss !== prevBoss) (bossSpawns++, bossSpawn ??= r1(t));
    prevBoss = boss;
    // Police pressure, 10 s bins.
    let a = 0, n60 = 0, n30 = 0;
    for (const c of s.police || []) {
      if (c.state !== "active") continue;
      a++;
      const d = Math.hypot(c.x - p.x, c.z - p.z);
      if (d < 60) n60++;
      if (d < 30) n30++;
    }
    bin.f++; bin.act += a; bin.n60 += n60; bin.n30 += n30; bin.maxN60 = Math.max(bin.maxN60, n60); bin.maxAct = Math.max(bin.maxAct, a); if (boss) bin.boss++;
    if (t + 1e-7 >= binEnd) {
      timeline.push({ t: Math.round(binEnd), act: r2(bin.act / bin.f), n60: r2(bin.n60 / bin.f), n30: r2(bin.n30 / bin.f), maxN60: bin.maxN60, maxAct: bin.maxAct, boss: r2(bin.boss / bin.f), fleet: s.pressure?.fleet ?? null, hp: Math.round(s.health), cum: cum() });
      bin = { f: 0, act: 0, n60: 0, n30: 0, maxN60: 0, maxAct: 0, boss: 0 };
      binEnd += 10;
    }
    if (aliveAt90 == null && t + 1e-7 >= 90) aliveAt90 = !s.result || s.result === "success";
    if (X) r11Frame(X, s, rt, dt, chainLinks);
  }
  if (bin.f > 30) timeline.push({ t: r1(s.elapsed), partial: true, act: r2(bin.act / bin.f), n60: r2(bin.n60 / bin.f), n30: r2(bin.n30 / bin.f), maxN60: bin.maxN60, maxAct: bin.maxAct, boss: r2(bin.boss / bin.f), fleet: s.pressure?.fleet ?? null, hp: Math.round(s.health), cum: cum() });
  const T_ = s.elapsed, min = T_ / 60;
  const keysBy = {};
  for (const k of s.coinKeys || []) { const pre = k.split(":")[0]; keysBy[pre] = (keysBy[pre] || 0) + 1; }
  const tallyCounts = { ...(s.tally?.counts || {}) };
  const props = Object.entries(tallyCounts).filter(([k]) => PROP_KINDS.has(k)).reduce((x, [, v]) => x + v, 0);
  const destroyed = (s.coinKeys?.size || 0) + props;
  const cs = s.coinStats || {};
  const success = s.result === "success";
  const reward = success ? s.credits || 0 : 0;
  const run = s.runCoins || 0;
  const picked = cs.pickedValue || 0, destr = cs.destruction || 0, surv = cs.survival || 0;
  const result = s.result || "cut";
  const timeLimit = def.timeLimit == null ? null : def.timeLimit + (s.mission.extraTime || 0);
  if (aliveAt90 == null) aliveAt90 = T_ >= 90 - 1e-6 ? true : success;
  const firstAny = [first.hit, first.destroy, first.coin].filter((v) => v != null);
  return {
    mode, mission: s.missionId, map, mapPlayed: s.mapId, car, seed, bot: botKind, cap, timeLimit,
    result, end: END[result] || (result === "cut" ? "cut" : "other"),
    t: r2(T_), completedAt: s.mission.completedAt != null ? r2(s.mission.completedAt) : null,
    progress: s.mission.progress, target: def.target, status: s.mission.status,
    coins: { total: run + reward, run, reward, picked, destruction: destr, chain: cs.chain || 0, city: cs.city || 0, survival: surv, other: run - picked - destr - surv, byKind: cs.byKind || {} },
    coinStats: cs,
    collisions: s.collisions || 0, wallCollisions: s.stats?.wallCollisions || 0, pairCollisions: s.stats?.pairCollisions || 0,
    destroyed, destroyedKeys: keysBy, tally: tallyCounts, propsBroken: props,
    collapsed: rt.buildingCollapse?.stats?.collapsed ?? 0, cracked: rt.buildingCollapse?.stats?.cracked ?? 0,
    explosions: s.stats?.explosions || 0, chainExplosions: s.stats?.chainExplosions || 0, explosionEvents: explosionsEv, chainLinks,
    policeDestroyed: keysBy.police || 0,
    items, itemRefused: s.itemStats?.refused || 0,
    first: { ...first, any: firstAny.length ? Math.min(...firstAny) : null },
    bossSpawn, bossSpawns, bossKills: s.destroyerStats?.kills || 0,
    aliveAt90,
    chaos: s.chaos ? { score: Math.round(s.chaos.score || 0), counts: s.chaos.counts, comboBest: s.chaos.combo?.best ?? null, missionsDone: s.chaosRun?.completed ?? null, missionsFailed: s.chaosRun?.failed ?? null, stage: s.chaosRun?.stage?.index ?? null } : null,
    hpEnd: Math.round(s.health), hpLost: Math.round(hpLost), moved: Math.round(moved),
    perMin: min > 0 ? { coins: r1((run + reward) / min), collisions: r2(s.collisions / min), destroyed: r2(destroyed / min), chains: r2(chainLinks / min), police: r2((keysBy.police || 0) / min) } : null,
    timeline,
    wallS: r1((performance.now() - wall0) / 1000), frames,
    ...(X ? { r11: r11End(Object.assign(X, { payLevel: T.open11?.payLevel || null }), s, rt, bot, { chainLinks, coinsTotal: run + reward, rule: T.open11?.PAYOUT || null }) } : {}),
    ...(diag ? { diag: { ...D, stuckS: r1(D.stuckS), slowS: r1(D.slowS), near5S: r1(D.near5S), final: result === "arrested" ? { ...snap(), kind: ep?.kind ?? null, epStart: ep?.start ?? null } : null, openEpisode: ep ? ep.kind : null, damage: { ...(s.damageStats?.byKind || {}) }, shielded: s.damageStats?.shielded || 0, botUnstick: bot.unstick?.() ?? null } } : {}),
  };
}

// ---------------------------------------------- 11th round CHAOS metrics ----
// Read-only, every frame of a CHAOS run (the R9/R10 90 s run and the R11 open
// run alike; feature-detected through sim.chaosRun.open): WANTED level and
// heat (R11 chaosRun.wanted, else chaos.level / heat) per 10 s bin and every
// change (drops = release moments), the gate (opening time and score), the
// escape, building collapses / police / chain links / score / coins running
// totals per 10 s, item grants by source (R11 chaosRun.itemLog; R9/R10: the
// SUPPLY events vs the rest), the payout breakdown (R11 chaosRun.payout) and
// its invariants (r11-metrics.mjs payoutViolations).
const lvlOf = (s) => s.chaosRun?.wanted?.level ?? s.chaos?.level ?? null;
const heatOf = (s) => s.chaosRun?.wanted?.heat ?? s.chaos?.heat ?? null;
function r11Start(s, rt) {
  return { open: s.chaosRun.open === true, track: createWantedTrack(10), lastEv: s.eventId || 0, gains: [], supplies: [], gate: null, bins: [], binEnd: 10, policeKeys0: 0 };
}
function r11Cum(s, rt, chainLinks) {
  let pol = 0;
  for (const k of s.coinKeys || []) if (k.startsWith("police:")) pol++;
  const c = s.chaos || {};
  return { score: Math.round(c.score || 0), collapsed: rt.buildingCollapse?.stats?.collapsed ?? 0, collapses: c.counts?.collapses ?? null, buildings: c.counts?.buildings || 0, police: c.counts?.police || 0, policeKeys: pol, chains: chainLinks, coins: s.runCoins || 0, hp: Math.round(s.health ?? 0) };
}
function r11Frame(X, s, rt, dt, chainLinks) {
  const t = s.elapsed;
  trackWanted(X.track, t, lvlOf(s), dt, heatOf(s));
  if (!X.gate && s.chaosRun.gate) {
    const g = s.chaosRun.gate;
    X.gate = { openedAt: g.openedAt != null ? r2(g.openedAt) : r2(t), seenAt: r2(t), score: g.score ?? Math.round(s.chaos?.score || 0), level: lvlOf(s), dist: Math.round(Math.hypot(g.x - s.player.x, g.z - s.player.z)) };
  }
  for (const e of s.events || []) {
    if (e.id <= X.lastEv) continue;
    X.lastEv = e.id;
    if (e.type === "itemGain") X.gains.push({ at: r2(e.time ?? t), item: e.item, amount: e.amount || 1 });
    else if (e.type === "chaosSupply") X.supplies.push({ at: r2(e.time ?? t), item: e.item || null, reward: e.reward || null });
  }
  if (t + 1e-7 >= X.binEnd) {
    X.bins.push({ t: Math.round(X.binEnd), ...r11Cum(s, rt, chainLinks) });
    X.binEnd += 10;
  }
}
function r11End(X, s, rt, bot, { chainLinks, coinsTotal, rule }) {
  const run = s.chaosRun, w = run.wanted || null;
  const escapedAt = run.escapedAt ?? null;
  const outcome = classifyOutcome({ result: s.result, escapedAt, open: X.open, payoutOutcome: run.payout?.outcome ?? run.outcome ?? null });
  // Item grants: the game's own log when it keeps one, else the itemGain
  // events, a SUPPLY one when a chaosSupply event came in the same frame.
  let log = Array.isArray(run.itemLog) ? run.itemLog.map((e) => ({ at: r2(e.at ?? 0), item: e.item, source: e.source || "unknown", amount: e.amount || 1 })) : null;
  if (!log) {
    const sup = [...X.supplies];
    log = X.gains.map((g) => {
      const k = sup.findIndex((q) => Math.abs(q.at - g.at) < 0.02 && (!q.item || q.item === g.item));
      if (k >= 0) { sup.splice(k, 1); return { ...g, source: "supply" }; }
      return { ...g, source: "pickup" };
    });
  }
  const payout = run.payout ? { ...run.payout } : null;
  const levelEnd = lvlOf(s);
  const wlog = Array.isArray(w?.log) ? w.log : null;
  // (12th round tree: an escape pays the lower of the WANTED level held and
  // the level the player's own actions hold - the tree's own payLevel.)
  const held = X.open && escapedAt != null && wlog && rule?.hold != null ? (w.actLog && X.payLevel ? X.payLevel(w, escapedAt) : heldLevelFromLog(wlog, escapedAt, rule.hold)) : null;
  return {
    open: X.open, length: run.length ?? null, gameOutcome: run.outcome ?? null,
    policy: bot.policy?.() ?? null,
    outcome, t: r2(s.elapsed),
    gate: X.gate, escapedAt: escapedAt != null ? r2(escapedAt) : null,
    wanted: {
      end: levelEnd, peak: w?.peak ?? X.track.max, heatEnd: heatOf(s) == null ? null : r1(heatOf(s)),
      drops: X.track.drops, rises: X.track.rises, firstAt: X.track.firstAt,
      changes: X.track.changes.slice(0, 80),
      gameDrops: wlog ? levelDrops(wlog).length : null,
      byCause: w?.byCause ? Object.fromEntries(Object.entries(w.byCause).map(([k, v]) => [k, r1(v || 0)])) : null,
      bins: X.track.bins,
    },
    score: Math.round(s.chaos?.score || 0), counts: { ...(s.chaos?.counts || {}) }, scoreBy: s.chaos?.scoreBy ? { ...s.chaos.scoreBy } : null,
    climbs: s.stats?.crushedByPlayer || 0, climbedCordon: s.stats?.climbedCordon ?? null, cordons: s.cordonId || 0,
    crates: run.crates ? { ...run.crates } : null,
    collapsed: rt.buildingCollapse?.stats?.collapsed ?? 0, chainLinks, chainExplosions: s.stats?.chainExplosions || 0,
    bins: X.bins,
    items: { sources: itemSources(log), log: log.slice(0, 60), grants: log.reduce((x, e) => x + (e.amount || 1), 0) },
    coinsRun: s.runCoins || 0, coinsTotal,
    payout, payoutViolations: payout && X.open ? payoutViolations(payout, { outcome, runCoins: s.runCoins || 0, rule, heldLevel: held }) : null,
    heldLevel: held, levelAtDecision: bot.policy?.()?.levelAtDecision ?? null,
    // (12th round, read when the tree keeps them: the credit split - own,
    // live collateral, idle collateral, counts and score -, shake-offs,
    // the game's own rises / drops, seconds at each level, the actions'
    // level at the end.)
    r12: w && w.dwell ? { credit: run.credit ? JSON.parse(JSON.stringify(run.credit)) : null, shakes: w.shakes || 0, rises: w.rises || 0, drops: w.drops || 0, dwell: w.dwell.map(r1), actLevel: w.actLevel ?? null, actPeak: w.actLog ? Math.max(...w.actLog.map((e) => e.level)) : null } : null,
  };
}

async function cmdRun(o) {
  const T = await loadTree(o.root);
  const missionId = missionIdOf(T, o.mode);
  const mode = modeAlias(T, missionId);
  const extra = o.opts ? JSON.parse(o.opts) : {};
  const cap = +(o.cap || 900);
  const diag = o.diag === "1" || !!o["probe-tree"];
  const probeTree = o["probe-tree"] ? await import(path.resolve(o["probe-tree"]) + "/src/game/pin.js") : null;
  for (const seed of String(o.seeds || "1").split(",").map(Number)) {
    const s = prepareRun(T, missionId, o.map, o.car, seed, extra);
    const res = playRun(T, s, { mode, map: o.map, car: o.car, seed, bot: o.bot || "smart", cap, diag, probeTree });
    if (o.opts) res.opts = extra;
    process.stdout.write(JSON.stringify(res) + "\n");
  }
}

// ------------------------------------------------------- restart check ----
// The state a fresh run starts from, as a flat signature (sizes and
// primitives of every top-level field, one level into plain objects);
// compared between a fresh Simulation and one that has just played another
// mode and been reset.
function signature(s) {
  const out = {};
  const skip = new Set(["runNumber", "cameraRig", "onCityEvent", "onStockUse", "random", "layout", "staticSolids", "navigation", "city", "timeOfDay"]);
  const desc = (v) => {
    if (v == null) return String(v);
    if (Array.isArray(v)) return `array(${v.length})`;
    if (v instanceof Set || v instanceof Map) return `${v.constructor.name}(${v.size})`;
    if (typeof v === "function") return "fn";
    if (typeof v === "number") return Number.isFinite(v) ? String(Math.round(v * 1000) / 1000) : String(v);
    if (typeof v === "object") return `obj(${Object.keys(v).length})`;
    return String(v);
  };
  const plain = (v) => v && typeof v === "object" && Object.getPrototypeOf(v) === Object.prototype;
  const walk = (v, pre, depth) => {
    out[pre] = desc(v);
    if (depth < 3 && plain(v)) for (const k2 of Object.keys(v)) walk(v[k2], `${pre}.${k2}`, depth + 1);
  };
  for (const k of Object.keys(s)) if (!skip.has(k)) walk(s[k], k, 1);
  return out;
}
// Fields that differ after a reset by design or that nothing in play reads
// at the start of a run (checked in RC1's code): the last escape exit and
// the gate it leads to (a different one is chosen on purpose), physics /
// routing caches rebuilt on demand (solidGrid*, wallsOnly*, magnetScratch;
// pushedWrecks, emptied at the end of every collision pass),
// last-frame values (lastDt, cameraKick, chainRootAt), the last hit's time
// (written, never read), the magnet pull counter (statistics).
// NOT benign, so reported: structureHit / structureFall (render/impact-fx.js
// takes their `at` as "already shown" when it meets the new run, so a
// building hit / collapse cue of the next run is skipped until its clock
// passes the old time).
const BENIGN = /^(lastExitId|escape\.exit\..*|lastDt|cameraKick|chainRootAt|lastHitAt|magnetScratch|magnetStats(\..*)?|solidGrid.*|wallsOnly.*|pushedWrecks)$/;
async function cmdRestart(o) {
  const T = await loadTree(o.root);
  const seed = +(o.seed || 7), map = o.map || "downtown", car = o.car || "starter";
  const cap = +(o.cap || 45);
  const ids = ALL_MODES.map((m) => missionIdOf(T, m));
  const pairs = [];
  for (const a of ids) for (const b of ids) if (a !== b) pairs.push([a, b]);
  const checks = [];
  for (const [a, b] of pairs) {
    const s = prepareRun(T, a, map, car, seed);
    playRun(T, s, { mode: a, map, car, seed, bot: "smart", cap });
    s.random = rng(seed);
    s.reset(b, car, { seed });
    const reused = signature(s);
    const fresh = signature(prepareRun(T, b, map, car, seed));
    const diff = [], benign = [];
    for (const k of new Set([...Object.keys(reused), ...Object.keys(fresh)])) if (reused[k] !== fresh[k]) (BENIGN.test(k) ? benign : diff).push({ key: k, reused: reused[k], fresh: fresh[k] });
    // Then the reset run itself plays and ends normally.
    const run = playRun(T, s, { mode: b, map, car, seed, bot: "smart", cap: 30 });
    checks.push({ from: a, to: b, diffs: diff, benign: benign.map((d) => d.key), ok: diff.length === 0, replay: { result: run.result, t: run.t, coins: run.coins.total } });
  }
  process.stdout.write(JSON.stringify({ root: path.resolve(o.root), map, car, seed, capA: cap, pairs: checks.length, failed: checks.filter((c) => !c.ok).length, checks }, null, 1) + "\n");
}

// ----------------------------------------------------------- soak check ----
// 10th round (continuous play): ONE Simulation and ONE scene for N runs in a
// row, the way the page keeps them (main.js: sim.reset() per run, the
// locations runtime disposed and rebuilt for each new city), cycling
// modes x maps x cars. After every reset and at every run's end: the size of
// every array / Map / Set on the Simulation (two levels deep), the city's
// and the locations runtime's lists, the scene's children, the blast
// listeners, and the heap after a forced GC (run node with --expose-gc).
// One JSON line per run; the last line is a summary that flags any size
// still growing between the first and the last tenth of the runs.
//   node --expose-gc scripts/gameplay-measure.mjs soak [--runs 300] [--cap 30] [--seed 1]
function sizes(obj, pre, out, depth) {
  for (const k of Object.keys(obj)) {
    const v = obj[k];
    if (v == null || typeof v !== "object") continue;
    const key = pre ? `${pre}.${k}` : k;
    if (Array.isArray(v)) out[key] = v.length;
    else if (v instanceof Map || v instanceof Set) out[key] = v.size;
    else if (depth < 2 && Object.getPrototypeOf(v) === Object.prototype) sizes(v, key, out, depth + 1);
  }
  return out;
}
const SOAK_SKIP = new Set(["layout", "staticSolids", "navigation", "cameraRig", "random", "solids", "buildingCells", "overpasses", "chokes"]);
function soakSizes(s, rt, scene) {
  const o = {};
  const shallow = Object.fromEntries(Object.entries(s).filter(([k]) => !SOAK_SKIP.has(k)));
  sizes(shallow, "", o, 0);
  if (s.city) sizes(s.city, "city", o, 1);
  if (rt) for (const k of ["fx", "pending", "flyers", "chunks", "items"]) if (Array.isArray(rt[k])) o[`rt.${k}`] = rt[k].length;
  o["scene.children"] = scene.children.length;
  o["sim.blastListeners"] = s.blastListeners?.length ?? 0;
  return o;
}
async function cmdSoak(o) {
  const T = await loadTree(o.root);
  const runs = +(o.runs || 300), cap = +(o.cap || 30), seed0 = +(o.seed || 1);
  const modes = (o.modes || ALL_MODES.join(",")).split(","), maps = (o.maps || ALL_MAPS.join(",")).split(","), cars = (o.cars || ALL_CARS.join(",")).split(",");
  const scene = new T.THREE.Scene();
  let rt = null;
  const attach = (s) => {
    rt?.dispose();
    if (s.layout.locations) T.setLocations(s.layout.locations);
    const geo = new T.THREE.BoxGeometry(1, 1, 1).toNonIndexed();
    geo.setAttribute("color", new T.THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 3).fill(0.5), 3));
    const world = { entries: s.layout.buildings.map((b, i) => ({ batchId: i, visualBounds: { max: { y: b.h } }, geometry: geo })), batch: { setVisibleAt() {} }, buildingMaterial: new T.THREE.MeshBasicMaterial() };
    rt = new T.LocationsRuntime(scene, s, { world }, s.layout);
  };
  const s = makeSim(T, missionIdOf(T, modes[0]), maps[0], cars[0], seed0);
  attach(s);
  const heap = () => (globalThis.gc ? (gc(), gc(), process.memoryUsage().heapUsed) : process.memoryUsage().heapUsed);
  const rows = [];
  const t0 = performance.now();
  for (let i = 0; i < runs; i++) {
    const mode = modes[i % modes.length], map = maps[Math.floor(i / modes.length) % maps.length], car = cars[Math.floor(i / (modes.length * maps.length)) % cars.length];
    const id = missionIdOf(T, mode), seed = seed0 + i;
    s.stageMap = map;
    s.random = rng(seed);
    s.reset(id, car, { seed });
    attach(s);
    const afterReset = soakSizes(s, rt, scene);
    s.start();
    const bot = makeBot(o.bot || "smart", seed, T);
    const peak = {};
    let frames = 0;
    // (11th round: --chaos-cap lets CHAOS runs go on to their own end -
    // with --bot smart+escape, the escape - so the payout is checked.)
    const capR = s.chaosRun && o["chaos-cap"] ? +o["chaos-cap"] : cap;
    while (!s.result && s.elapsed < capR) {
      s.update(1 / 60, bot(s) || {});
      rt.step(s, 1 / 60);
      if (++frames % 300 === 0) for (const [k, v] of Object.entries(soakSizes(s, rt, scene))) peak[k] = Math.max(peak[k] || 0, v);
    }
    const atEnd = soakSizes(s, rt, scene);
    for (const [k, v] of Object.entries(atEnd)) peak[k] = Math.max(peak[k] || 0, v);
    const row = { i, mode, map, car, seed, result: s.result || "cut", t: Math.round(s.elapsed * 10) / 10, runNumber: s.runNumber, heapMB: Math.round(heap() / 1048576 * 10) / 10, afterReset, peak };
    // (11th round: the open run's end and its payout invariants.)
    if (s.chaosRun?.open) {
      const run = s.chaosRun, oc = classifyOutcome({ result: s.result, escapedAt: run.escapedAt ?? null, open: true });
      const held = run.escapedAt != null && run.wanted?.log && T.open11?.PAYOUT ? (run.wanted.actLog && T.open11.payLevel ? T.open11.payLevel(run.wanted, run.escapedAt) : heldLevelFromLog(run.wanted.log, run.escapedAt, T.open11.PAYOUT.hold)) : null;
      row.r11 = { outcome: oc, gateAt: run.gate?.openedAt ?? null, payout: run.payout || null, violations: s.result ? payoutViolations(run.payout, { outcome: oc, runCoins: s.runCoins || 0, rule: T.open11?.PAYOUT || null, heldLevel: held }) : [] };
    }
    rows.push(row);
    process.stdout.write(JSON.stringify(row) + "\n");
  }
  // Growth: a size after reset (or a heap) whose mean over the last tenth of
  // the runs is above the mean over the first tenth of the SAME mode / map
  // cell is reported (sizes that depend on the city differ between cells).
  const tenth = Math.max(1, Math.floor(runs / 10));
  const growth = [];
  const cellMean = (list, f) => {
    const by = {};
    for (const r of list) (by[`${r.mode}/${r.map}`] ||= []).push(f(r));
    return by;
  };
  const keys = new Set(rows.flatMap((r) => Object.keys(r.afterReset)));
  for (const k of [...keys, "heapMB"]) {
    const f = (r) => (k === "heapMB" ? r.heapMB : r.afterReset[k] ?? 0);
    const a = cellMean(rows.slice(0, Math.max(tenth, modes.length * maps.length)), f), b = cellMean(rows.slice(-Math.max(tenth, modes.length * maps.length)), f);
    for (const cell of Object.keys(b)) {
      if (!a[cell]) continue;
      const ma = a[cell].reduce((x, y) => x + y, 0) / a[cell].length, mb = b[cell].reduce((x, y) => x + y, 0) / b[cell].length;
      if (mb > ma * 1.1 + (k === "heapMB" ? 2 : 0.5)) growth.push({ key: k, cell, first: Math.round(ma * 10) / 10, last: Math.round(mb * 10) / 10 });
    }
  }
  const peaks = {};
  for (const r of rows) for (const [k, v] of Object.entries(r.peak)) peaks[k] = Math.max(peaks[k] || 0, v);
  const heapAt = (n) => rows[Math.min(rows.length, n) - 1]?.heapMB;
  const r11rows = rows.filter((r) => r.r11);
  const r11 = r11rows.length ? { open: r11rows.length, outcomes: r11rows.reduce((m, r) => ((m[r.r11.outcome] = (m[r.r11.outcome] || 0) + 1), m), {}), payoutViolations: r11rows.filter((r) => r.r11.violations.length).map((r) => ({ i: r.i, v: r.r11.violations })) } : undefined;
  process.stdout.write(JSON.stringify({ summary: true, ...(r11 ? { r11 } : {}), runs, cap, wallS: Math.round((performance.now() - t0) / 1000), heapMB: { 1: heapAt(1), 10: heapAt(10), 50: heapAt(50), 100: heapAt(100), 200: heapAt(200), [runs]: heapAt(runs) }, results: rows.reduce((m, r) => ((m[r.result] = (m[r.result] || 0) + 1), m), {}), growth, peaks }) + "\n");
}

// --------------------------------------------------------------- matrix ----
async function cmdMatrix(o) {
  const tag = o.tag || "run";
  const outDir = path.resolve(o.out || "out/gameplay", tag);
  fs.mkdirSync(outDir, { recursive: true });
  const modes = (o.modes || ALL_MODES.join(",")).split(",");
  const maps = (o.maps || ALL_MAPS.join(",")).split(",");
  const cars = (o.cars || ALL_CARS.join(",")).split(",");
  const bots = (o.bots || "smart,basic").split(",");
  const nSeeds = +(o.seeds || 6), seed0 = +(o.seed0 || 1);
  const seeds = Array.from({ length: nSeeds }, (_, i) => seed0 + i);
  const jobs = Math.max(1, +(o.jobs || 2));
  const cap = o.cap || "900";
  const self = fileURLToPath(import.meta.url);
  const queue = [];
  // (Long cells first: CHAOS, then the rest.)
  const order = [...modes].sort((a, b) => (b === "chaos") - (a === "chaos"));
  for (const bot of bots) for (const mode of order) for (const map of maps) for (const car of cars) {
    const file = path.join(outDir, `${bot}-${mode}-${map}-${car}.jsonl`);
    let have = 0;
    if (fs.existsSync(file)) have = fs.readFileSync(file, "utf8").split("\n").filter(Boolean).length;
    if (have >= seeds.length) continue;
    queue.push({ bot, mode, map, car, file, seeds: seeds.slice(have) });
  }
  const t0 = Date.now();
  console.error(`[matrix] ${queue.length} cells to run, ${jobs} jobs -> ${outDir}`);
  let done = 0;
  const total = queue.length;
  const runOne = (c) => new Promise((res) => {
    const args = [self, "run", "--root", o.root, "--mode", c.mode, "--map", c.map, "--car", c.car, "--seeds", c.seeds.join(","), "--bot", c.bot, "--cap", cap];
    if (o.opts) args.push("--opts", o.opts);
    if (o.diag) args.push("--diag");
    if (o["probe-tree"]) args.push("--probe-tree", o["probe-tree"]);
    const out = fs.openSync(c.file, "a"), err = fs.openSync(path.join(outDir, "err.log"), "a");
    const p = spawn(process.execPath, args, { stdio: ["ignore", out, err] });
    p.on("close", (code) => {
      fs.closeSync(out); fs.closeSync(err);
      done++;
      console.error(`[matrix] ${done}/${total} ${c.bot} ${c.mode} ${c.map} ${c.car} exit ${code} (${Math.round((Date.now() - t0) / 1000)} s)`);
      res();
    });
  });
  const workers = Array.from({ length: jobs }, async () => { while (queue.length) await runOne(queue.shift()); });
  await Promise.all(workers);
  if (o.restart !== "0") {
    const rf = path.join(outDir, "restart.json");
    if (!fs.existsSync(rf)) {
      console.error("[matrix] restart check");
      await new Promise((res) => {
        const out = fs.openSync(rf, "w");
        const p = spawn(process.execPath, [self, "restart", "--root", o.root], { stdio: ["ignore", out, "inherit"] });
        p.on("close", () => (fs.closeSync(out), res()));
      });
    }
  }
  fs.writeFileSync(path.join(outDir, "meta.json"), JSON.stringify({ root: path.resolve(o.root), tag, modes, maps, cars, bots, seeds, cap: +cap, opts: o.opts || null, jobs, wallS: Math.round((Date.now() - t0) / 1000), host: os.cpus().length + " cpus", at: new Date().toISOString() }, null, 1));
  await new Promise((res) => {
    const p = spawn(process.execPath, [path.join(HERE, "gameplay-report.mjs"), outDir], { stdio: "inherit" });
    p.on("close", res);
  });
}

const o = parseArgs(process.argv.slice(2));
const cmd = o._[0];
if (!o.root && cmd !== "help") o.root = path.resolve(HERE, "..");
if (cmd === "run") await cmdRun(o);
else if (cmd === "matrix") await cmdMatrix(o);
else if (cmd === "restart") await cmdRestart(o);
else if (cmd === "soak") await cmdSoak(o);
else {
  const src = fs.readFileSync(fileURLToPath(import.meta.url), "utf8").split("\n");
  console.error(src.slice(0, src.findIndex((l) => !l.startsWith("//"))).join("\n"));
  process.exit(cmd ? 1 : 0);
}
