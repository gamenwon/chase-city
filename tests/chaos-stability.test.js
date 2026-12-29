// V2.0 4th round: CHAOS MODE mission stability. Every mission (the 14 of
// the pool and the HIDDEN OBJECT test mission) on DOWNTOWN and PORT:
// start, completion, the breather, the clock, a target lost to someone
// else, a goal covered by a wreck, the car wrecked / arrested on the step
// the goal is reached, switching, restart - and nothing left behind.
import test from "node:test";
import assert from "node:assert/strict";
import { Simulation } from "../src/game/simulation.js";
import { random } from "../scripts/autoplay.js";
import { mapGenerator } from "../src/world/maps.js";
import { CHAOS_MISSIONS, TEST_MISSIONS, chaosMission, reachableSpots, blocked } from "../src/game/chaos-missions.js";
import { startMission, chaosRunView, chaosRunGuide, CHAOS_RUN, CHAOS_DEV } from "../src/game/chaos-run.js";
import { chaosDestroyed } from "../src/game/chaos.js";
import { breakPillar } from "../src/game/overpass.js";
import { resolveTargetContact } from "../src/game/target.js";
import { wreckDestroyer, placeDestroyer } from "../src/game/destroyer.js";
import { groundHeight } from "../src/game/jumps.js";
import { MissionBanner } from "../src/ui/mission-banner.js";
// 9th round: CHAOS MODE ships with no sub-missions and a 90 s clock
// (tests/chaos-90.test.js). The sub-mission code is kept; these tests
// exercise it as RC1 ran it - sub-missions on, no clock.
CHAOS_DEV.missions = true;
CHAOS_DEV.length = 0;

const ALL = [...CHAOS_MISSIONS, ...TEST_MISSIONS].map((d) => d.id);
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const sims = new Map();
function mk(map, seed) {
  const s = new Simulation(mapGenerator(seed, map), { mission: "chaosMode", city: true, cityProfile: "mobile", cityGenerator: mapGenerator, random: random(seed), seed, stageMap: map, vehicle: "starter" });
  s.start();
  // (The locations runtime, which reports shops, buildings, lighthouses
  // and the gas station breaking, is a browser module: reported by hand.)
  s.liveDestruction = true;
  return s;
}
const calm = (s) => {
  for (const q of s.police) Object.assign(q, { x: 3000 + q.id * 9, z: 3000, vx: 0, vz: 0 });
  s.arrest = 0;
};
const step = (s, n = 1) => {
  for (let i = 0; i < n; i++) s.update(1 / 30, {});
};
// The options panel's way of starting a mission (main.js).
function force(s, id) {
  const r = s.chaosRun;
  if (r.current) {
    r.current.def.stop?.(s, r, r.current.inst);
    r.current = null;
  }
  r.nextAt = 0;
  r.checkAt = s.elapsed;
  if (id === "boss") (r.lastBossAt = null), (s.elapsed = Math.max(s.elapsed, 61));
  return startMission(s, r, chaosMission(id));
}
const ram = (s, t) => {
  if (t.state === "waiting") t.state = "fleeing";
  t.armed = true;
  t.lastHitAt = -99;
  const f = { x: -Math.sin(t.angle), z: -Math.cos(t.angle) };
  Object.assign(s.player, { x: t.x + f.x * 3.4, z: t.z + f.z * 3.4, vx: -f.x * 22, vz: -f.z * 22, level: t.level || 0, y: t.y || 0, air: false });
  resolveTargetContact(s, t);
};
// The goal reached, the way the game reports it.
function achieve(s) {
  const r = s.chaosRun, m = r.current, I = m.inst, p = s.player;
  const tp = (q) => Object.assign(p, { x: q.x, z: q.z, vx: 0, vz: 0, level: 0, y: groundHeight(s.layout.mounds || [], q.x, q.z) });
  switch (m.id) {
    case "gasStation": return chaosDestroyed(s, "gas", `t:gas:${s.elapsed}`, I.g.x, I.g.z, 0, true);
    case "hotdog": case "rumWarehouse": case "landmark": return chaosDestroyed(s, "shop", `t:shop:${I.b.x},${I.b.z}`, I.b.x, I.b.z, 0, true);
    case "lighthouse": return chaosDestroyed(s, "depot", I.key, I.L.x, I.L.z, 0, true);
    case "buildings":
      for (let k = 0; k < 8 && I.have < I.need; k++) {
        const q = m.def.markers(s, r, I)[0];
        chaosDestroyed(s, "building", `t:b:${q.x},${q.z}`, q.x, q.z, 0, true);
      }
      return;
    case "overpass": {
      const q = I.op.pillars.find((x) => x.alive);
      Object.assign(p, { x: q.x + 4, z: q.z, vx: 0, vz: 0 });
      return breakPillar(s, q);
    }
    case "police":
      for (let k = 0; k < 600 && I.have < I.need; k++) {
        const c = s.police.find((q) => q.state === "active");
        if (!c) {
          step(s);
          continue;
        }
        c.lastDamageCause = "rammed";
        s.explodePolice(c);
      }
      return;
    case "boss": {
      if (!s.destroyer || s.destroyer.state === "wrecked") placeDestroyer(s, p.x + 30, p.z);
      s.destroyer.lastCause = "rammed";
      return wreckDestroyer(s, s.destroyer);
    }
    case "chain":
      // (5th round: the car into each of its explosive drums.)
      for (const b of I.bombs) {
        tp(b);
        m.def.tick(s, r, I);
      }
      return;
    case "targetCar":
      for (let k = 0; k < 12 && I.t.state !== "wrecked"; k++) k ? (step(s), ram(s, I.t)) : ram(s, I.t);
      return;
    case "bigCoins":
      for (let k = 0; k < 60 && I.have < I.need && r.current?.inst === I; k++) {
        if (k) step(s);
        const c = (s.coins || []).find((c) => c.big && !c.taken);
        if (c) c.taken = true;
        else ram(s, I.van);
        m.def.tick(s, r, I);
      }
      return;
    case "delivery":
      tp(I.box);
      m.def.tick(s, r, I);
      return tp(I.drop);
    case "checkpoint": return tp(I.cp);
    case "hiddenObject": return tp(I.objs[0]);
  }
}
// Anything of a mission that is not the one in play.
function leftovers(s) {
  const r = s.chaosRun, m = r.current, out = [];
  const own = m ? [m.inst.box, m.inst.drop, m.inst.cp].filter(Boolean) : [];
  for (const q of s.pickups) if (q.chaos && !own.includes(q)) out.push(`pickup ${q.id}`);
  for (const o of s.hiddenObjects || []) if (!o.found && !m?.inst.objs?.includes(o)) out.push(`hidden ${o.id}`);
  for (const b of s.explosives || []) if (b.alive && !m?.inst.bombs?.includes(b)) out.push(`explosive ${b.id}`);
  for (const t of s.carriers) if (t.state !== "wrecked" && m?.inst.van !== t) out.push("coin van");
  if (s.target && s.target.state !== "wrecked" && m?.inst.t !== s.target) out.push("target truck");
  if (!m && (chaosRunView(s).markers.length || chaosRunGuide(s))) out.push("marker / guide");
  if (m?.id !== "boss" && r.bossCalled) out.push("boss call");
  return out;
}
const spotGoals = (s) => {
  const m = s.chaosRun.current, I = m.inst;
  return m.id === "delivery" ? [I.box, I.drop] : m.id === "checkpoint" ? [I.cp] : m.id === "hiddenObject" ? I.objs : m.id === "chain" ? I.bombs : [];
};
const CASES = [["downtown", 7], ["port", 5], ["port", 13]];
const get = (map, seed) => {
  const k = `${map}/${seed}`;
  if (!sims.has(k)) sims.set(k, mk(map, seed));
  return sims.get(k);
};

test("every mission: starts with its goal reachable, completes, then the breather, then the next one; nothing left behind", () => {
  const seen = new Set();
  for (const [map, seed] of CASES) {
    const s = get(map, seed), r = s.chaosRun;
    for (const id of ALL) {
      calm(s);
      // (The car on a clear road point: not boxed in by the last
      // mission's wrecks.)
      const st = s.layout.start || { x: 0, z: 0 };
      Object.assign(s.player, { x: st.x, z: st.z });
      const home = reachableSpots(s).filter((q) => !blocked(s, q, 4)).sort((a, b) => dist(a, st) - dist(b, st))[0];
      Object.assign(s.player, { x: home.x, z: home.z, vx: 0, vz: 0, y: groundHeight(s.layout.mounds || [], home.x, home.z), level: 0 });
      if (!force(s, id)) continue;
      seen.add(id);
      const m = r.current;
      for (const q of spotGoals(s)) {
        assert.ok(!blocked(s, q, 1.2), `${map} ${id}: goal clear`);
        // (From the road point nearest the car, as the spot search.)
        const from = reachableSpots(s).sort((a, b) => dist(a, s.player) - dist(b, s.player))[0];
        const path = s.navigation.findPath(from, q, 1);
        assert.ok(path.length && dist(path.at(-1), q) < 7, `${map} ${id}: a route to its goal (${q.x},${q.z}) from (${from.x},${from.z}) ${path.length}`);
      }
      achieve(s);
      step(s, 6);
      const h = r.history.findLast((x) => x.startedAt === m.startedAt && x.id === id);
      assert.equal(h?.how, "done", `${map} ${id} completed`);
      assert.notEqual(r.current?.serial, m.serial);
      assert.deepEqual(leftovers(s), [], `${map} ${id}`);
      if (!r.current) {
        const wait = r.nextAt - s.elapsed;
        assert.ok(wait > CHAOS_RUN.nextDelay[0] - 0.3 && wait <= CHAOS_RUN.nextDelay[1], `${map} ${id} breather ${wait}`);
        let k = 0;
        for (; !r.current && k < 300; k++) step(s);
        assert.ok(r.current, `${map} ${id}: the next mission after the breather`);
        assert.ok(r.current.startedAt >= r.history.at(-1).doneAt + CHAOS_RUN.nextDelay[0] - 0.05);
      }
    }
  }
  // (Each mission played on at least one of the maps; the lighthouse and
  // the rum warehouse are PORT's, the gas station DOWNTOWN's.)
  assert.deepEqual([...seen].sort(), [...ALL].sort());
});

test("timed missions run out of time, leave nothing behind (the target truck and the coin van leave too); the next after the breather", () => {
  for (const [map, seed] of CASES.slice(0, 2)) {
    const s = get(map, seed), r = s.chaosRun;
    for (const id of ALL) {
      calm(s);
      if (!force(s, id)) continue;
      const m = r.current, I = m.inst;
      if (!I.limit) continue;
      m.startedAt = I.startedAt = s.elapsed - I.limit + 0.05;
      step(s, 4);
      assert.equal(r.history.at(-1).how, "timeout", `${map} ${id}`);
      assert.equal(r.current, null);
      assert.deepEqual(leftovers(s), [], `${map} ${id}`);
      if (id === "targetCar") assert.equal(s.target, null, "the truck still driving left with its mission");
    }
  }
});

test("the target truck: replaced mid-chase it leaves; taken down, its wreck (and the trailer's) stays after the mission", () => {
  const s = get("port", 5), r = s.chaosRun;
  calm(s);
  force(s, "targetCar");
  force(s, "police");
  assert.equal(s.target, null);
  force(s, "targetCar");
  const t = r.current.inst.t, wrecks = s.wrecks.length;
  achieve(s);
  step(s, 3);
  assert.equal(t.state, "wrecked");
  assert.equal(s.wrecks.length - wrecks >= 2, true, "cab and trailer wrecks");
  force(s, "chain");
  assert.equal(s.target, t, "the wreck stays drawn");
  assert.deepEqual(leftovers(s), []);
});

test("a goal on a hill crest (ground over 3 m) can be reached: crate, drop, checkpoint, hidden object", () => {
  const s = mk("downtown", 3), r = s.chaosRun;
  const hi = reachableSpots(s).find((q) => groundHeight(s.layout.mounds, q.x, q.z) > 4);
  assert.ok(hi, "the map has a crest road");
  for (const id of ["hiddenObject", "checkpoint", "delivery"]) {
    calm(s);
    force(s, id);
    const I = r.current.inst;
    for (const q of spotGoals(s)) Object.assign(q, { x: hi.x, z: hi.z });
    Object.assign(s.player, { x: hi.x, z: hi.z, vx: 0, vz: 0, speed: 0 });
    step(s, 2);
    assert.ok(s.player.y > 3, "the car is up on the crest");
    if (id === "delivery") step(s, 2);
    assert.equal(I.have, 1, id);
  }
});

test("a shop or the gas station destroyed early is never offered again, however much is destroyed after it", () => {
  const s = get("downtown", 7), r = s.chaosRun;
  for (const id of ["gasStation", "landmark", "hotdog"]) {
    calm(s);
    if (!force(s, id)) continue;
    const I = r.current.inst, b = I.b || I.g;
    achieve(s);
    step(s, 2);
    for (let k = 0; k < 700; k++) chaosDestroyed(s, "prop", `t:prop:${id}:${k}`, s.player.x + 2, s.player.z, 0, true);
    for (let k = 0; k < 30; k++) {
      const d = chaosMission(id).available(s, r);
      assert.ok(!d || (d.b || d.g) !== b, `${id} offered again`);
    }
  }
});

test("a target lost to someone else replaces the mission; a goal covered by a wreck moves to a clear reachable spot", () => {
  const s = get("port", 13), r = s.chaosRun;
  for (const id of ["landmark", "rumWarehouse", "lighthouse"]) {
    calm(s);
    if (!force(s, id)) continue;
    const m = r.current, I = m.inst, q = I.b || I.L;
    Object.assign(s.player, { x: q.x + 80, z: q.z, vx: 0, vz: 0 });
    if (id === "lighthouse") chaosDestroyed(s, "depot", I.key, q.x, q.z, 0, false);
    else chaosDestroyed(s, "building", `t:other:${q.x}`, q.x, q.z, 0, false);
    step(s, 20);
    assert.equal(r.history.at(-1).how, "replaced", id);
    assert.notEqual(r.current?.serial, m.serial);
  }
  for (const id of ["delivery", "checkpoint", "hiddenObject"]) {
    calm(s);
    force(s, id);
    const q = spotGoals(s)[0];
    s.solids.push({ x: q.x, z: q.z, w: 4, d: 4, kind: "wreck", solid: true });
    step(s, 20);
    assert.equal(r.current?.id, id, "still on");
    assert.ok(!blocked(s, q, 1.2), `${id} moved clear`);
    assert.ok(reachableSpots(s).some((p) => dist(p, q) < 7), `${id} on a reachable road point`);
  }
});

test("the boss mission never sticks: a boss lost to someone else is followed by another; its summon ends with the run", () => {
  const s = mk("downtown", 11), r = s.chaosRun;
  calm(s);
  force(s, "boss");
  step(s, 90);
  const d = s.destroyer || placeDestroyer(s, s.player.x + 120, s.player.z);
  Object.assign(d, { x: s.player.x + 120, lastCause: "wall" });
  wreckDestroyer(s, d);
  let k = 0;
  for (; (!s.destroyer || s.destroyer.state === "wrecked") && k < 30 * 100; k++) {
    step(s);
    calm(s);
  }
  assert.equal(r.current?.id, "boss");
  assert.ok(s.destroyer.state !== "wrecked", `a new boss (${(k / 30).toFixed(0)} s)`);
  achieve(s);
  step(s, 2);
  assert.equal(r.history.at(-1).how, "done");
  // The next run, ESCAPE: no boss of its own, none from the CHAOS summon.
  assert.equal(s.destroyerOption, true);
  s.reset("survival60");
  s.start();
  assert.equal(s.destroyerOption, undefined);
  for (let i = 0; i < 30 * 50 && !s.destroyer; i++) {
    step(s);
    calm(s);
  }
  assert.equal(s.destroyer, null);
});

test("wrecked or arrested on the step the goal is reached: the result wins, no exception, nothing counted late; CONTINUE completes it once", () => {
  const s = get("downtown", 7), r = s.chaosRun;
  for (const how of ["destroyed", "arrested"])
    for (const id of ["hotdog", "police", "checkpoint", "delivery", "hiddenObject", "chain"]) {
      calm(s);
      if (!force(s, id)) continue;
      const m = r.current, before = r.completed;
      achieve(s);
      // (9th round: the car is put down by hand at the goal, and a repair
      // toolbox in reach there mended it from 0 HP before the wreck was
      // decided - about 1 file run in 15. In play the HP only reaches 0
      // inside a step, whose end decides the result at once. The boxes
      // are put out of play for this one step.)
      if (how === "destroyed") {
        s.hp = 0;
        for (const q of s.repairs || []) q.taken ||= "test";
      }
      else s.arrest = 99;
      step(s);
      for (const q of s.repairs || []) if (q.taken === "test") q.taken = false;
      if (!s.result) s.result = "arrested"; // (an arrest is decided over time)
      step(s, 5);
      assert.equal(r.completed, before, `${how} ${id}: not completed after the result`);
      s.mission.continued = false;
      assert.ok(s.revive());
      s.hp = s.maxHp;
      s.health = s.healthWritten = 100;
      calm(s);
      step(s, 3);
      assert.equal(r.completed, before + 1, `${how} ${id}: completed once after CONTINUE`);
      assert.notEqual(r.current?.serial, m.serial);
    }
});

test("switching missions any time and restarting (RETRY, map change) leave nothing of the old ones", () => {
  const s = mk("downtown", 19), r = s.chaosRun;
  for (let n = 0; n < ALL.length * 2; n++) {
    calm(s);
    force(s, ALL[(n * 5) % ALL.length]);
    step(s, 8);
    assert.deepEqual(leftovers(s), [], ALL[(n * 5) % ALL.length]);
  }
  for (const map of ["downtown", "port"]) {
    force(s, "targetCar");
    s.stageMap = map;
    s.reset();
    s.start();
    const run = s.chaosRun;
    assert.equal(s.mapId, map);
    assert.ok(run !== r && run.history.length === 0 && run.completed === 0 && run.gone.length === 0 && !run.bossCalled);
    assert.deepEqual(leftovers(s), []);
    assert.ok(s.pickups.every((q) => !q.chaos || [run.current?.inst.box, run.current?.inst.drop, run.current?.inst.cp].includes(q)));
  }
});

test("mission banner: CONTINUE after a result does not replay the last cards", () => {
  const el = () => ({ hidden: true, style: {}, className: "", textContent: "", children: [], classList: { toggle() {}, add() {}, remove() {} }, setAttribute() {}, removeAttribute() {}, addEventListener() {}, set innerHTML(v) { this.children = Array.from({ length: 5 }, el); }, append() {}, getBoundingClientRect: () => ({ height: 0 }) });
  globalThis.document = { createElement: el, body: { append() {} }, querySelector: () => null };
  try {
    const run = { completed: 0, failed: 0, current: null, flash: null };
    const sim = { runNumber: 1, elapsed: 0, result: null, maxHp: 100, player: { x: 0, z: 0 }, chaosRun: run };
    const cards = [];
    const b = new MissionBanner();
    const frames = (n) => {
      for (let i = 0; i < n; i++) {
        sim.elapsed += 0.1;
        b.update(sim, 0.1);
        if (b.shown && cards.at(-1) !== b.shown) cards.push(b.shown);
      }
    };
    run.current = { id: "police", def: { title: () => "P", markers: () => [] }, inst: {}, serial: 1 };
    frames(40);
    run.completed = 1;
    run.flash = { reward: { kind: "score", score: 200 }, bonus: 300, streak: 1, at: sim.elapsed };
    run.failed = 1;
    run.current = { id: "chain", def: { title: () => "C", markers: () => [] }, inst: {}, serial: 2 };
    frames(80);
    const shown = cards.length;
    assert.ok(shown >= 3);
    sim.result = "destroyed";
    frames(10);
    assert.equal(b.el.hidden, true, "nothing over the result screen");
    sim.result = null;
    frames(40);
    assert.equal(cards.length, shown, "no stale clear / TIME OVER / start card after CONTINUE");
  } finally {
    delete globalThis.document;
  }
});
