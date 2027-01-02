// 14th round: collapse dust - one record for the rules and the picture.
// A building brought down in CHAOS raises a cloud (A's DUST rule); the
// police cannot see through it; the picture is handed the very same cloud
// (render/dust-link.js) and draws it where, as wide and as long as it
// hides the car - and keeps it thin round the player's own car.
import test from "node:test";
import assert from "node:assert/strict";
import { Simulation } from "../src/game/simulation.js";
import { mapGenerator } from "../src/world/maps.js";
import { random } from "../scripts/autoplay.js";
import { WANTED, policeSee } from "../src/game/chaos-open.js";
import { chaosDestroyed } from "../src/game/chaos.js";
import { activeDust, dustCovers, dustHides } from "../src/game/dust-cloud.js";
import { DustLink, DUST_VIEW, HIDE, dustStrength, dustThinning } from "../src/render/dust-link.js";
import { qualitySettings, QUALITY_IDS } from "../src/render/quality.js";

const make = (seed = 9) => {
  const s = new Simulation(mapGenerator(seed, "downtown"), { mission: "chaosMode", city: true, cityProfile: "mobile", cityGenerator: mapGenerator, random: random(seed), seed, stageMap: "downtown", vehicle: "starter" });
  s.start();
  return s;
};
let serial = 0;
// An effect that only writes down what it was told.
const recorder = () => {
  const log = [];
  return { log, start: (l) => log.push(["start", l.id, l]), update: (l) => log.push(["update", l.id, l]), end: (id) => log.push(["end", id]) };
};

test("a collapse raises one cloud with the rule's own numbers (A: WANTED.dust), and it is what hides the car", () => {
  const s = make();
  const b = s.layout.buildings.find((q) => !q.level && q.w > 8 && q.d > 8);
  s.elapsed = 40;
  chaosDestroyed(s, "building", `building:r14-${++serial}`, b.x, b.z, 0, true);
  const [d] = activeDust(s);
  assert.ok(d, "a cloud");
  assert.deepEqual({ x: d.x, z: d.z, r: d.r, life: d.until - d.born }, { x: b.x, z: b.z, r: WANTED.dust.radius, life: WANTED.dust.seconds });
  assert.equal(d.born, 40);
  assert.ok(Number.isInteger(d.id));
  // The rule's sight goes through the same record and the same test.
  for (const c of s.police) c.state = "wrecked";
  const cop = s.police[0];
  cop.state = "active";
  const p = s.player;
  Object.assign(p, { x: d.x - 8, z: d.z, level: 0 }), Object.assign(cop, { x: d.x + 8, z: d.z, level: 0 });
  assert.equal(dustCovers(d, cop, p), true);
  assert.equal(dustHides(s, cop, p), true);
  assert.equal(policeSee(s), false, "hidden by the dust");
  s.elapsed = d.until;
  assert.equal(dustHides(s, cop, p), false, "settled at the rule's end");
  // A line that passes beside the cloud (farther than r) is not covered.
  assert.equal(dustCovers(d, { x: d.x - 20, z: d.z + d.r + 0.5 }, { x: d.x + 20, z: d.z + d.r + 0.5 }), false);
  assert.equal(dustCovers(d, { x: d.x - 20, z: d.z + d.r - 0.5 }, { x: d.x + 20, z: d.z + d.r - 0.5 }), true);
});

test("the picture is handed the same cloud: same place, same radius; strong exactly while it hides; gone shortly after", () => {
  const s = make(4);
  const b = s.layout.buildings.find((q) => !q.level && q.w > 8);
  s.elapsed = 10;
  chaosDestroyed(s, "building", `building:r14-${++serial}`, b.x, b.z, 0, true);
  const [d] = activeDust(s), link = new DustLink(), fx = recorder();
  link.setEffect(fx);
  let ended = null;
  for (let t = 10; t < 10 + WANTED.dust.seconds + 2; t += 1 / 60) {
    s.elapsed = t;
    link.update(s);
    const e = fx.log.at(-1);
    if (e[0] === "end") {
      ended ??= t;
      continue;
    }
    const l = e[2];
    assert.deepEqual([l.x, l.z, l.r], [d.x, d.z, d.r], "footprint = the rule's");
    // The rule: hidden while sim.elapsed < until (chaos-open sight).
    const hides = t < d.until;
    assert.equal(l.hides, hides);
    assert.equal(l.strength > HIDE, hides, `strength ${l.strength.toFixed(3)} at ${(t - 10).toFixed(2)} s`);
    assert.ok(l.height <= DUST_VIEW.height && l.opacity <= DUST_VIEW.opacity);
  }
  assert.equal(fx.log.filter((e) => e[0] === "start").length, 1, "started once");
  assert.equal(fx.log.filter((e) => e[0] === "end").length, 1, "ended once");
  assert.ok(ended >= d.until && ended <= d.until + DUST_VIEW.after + 1 / 30, `ended ${ended - d.until} s after the rule`);
  // Full strength in between (not a faint veil that hides the car).
  assert.equal(dustStrength(d, d.born + WANTED.dust.seconds / 2), 1);
  assert.ok(dustStrength(d, d.born) > HIDE, "hides from the first moment");
});

test("the player's view: a low layer, never thick, thinned round the player's car", () => {
  const car = { x: 0, z: 0 };
  assert.ok(DUST_VIEW.opacity <= 0.6 && DUST_VIEW.height <= 4);
  assert.ok(dustThinning(0, 0, car) <= DUST_VIEW.opacity * DUST_VIEW.clear.opacity + 1e-9, "thin over the car");
  assert.ok(dustThinning(DUST_VIEW.clear.radius / 2, 0, car) < DUST_VIEW.opacity, "thinner near it");
  assert.equal(dustThinning(DUST_VIEW.clear.radius + 1, 0, car), DUST_VIEW.opacity, "the layer's cap further out");
  // Thinning grows steadily outwards.
  let last = -1;
  for (let d = 0; d <= DUST_VIEW.clear.radius + 2; d += 0.5) {
    const k = dustThinning(d, 0, car);
    assert.ok(k >= last);
    last = k;
  }
});

test("a new run, or a new effect: every cloud shown is ended; nothing here depends on the graphics quality", () => {
  const s = make(5);
  const b = s.layout.buildings.find((q) => !q.level && q.w > 8);
  s.elapsed = 5;
  chaosDestroyed(s, "building", `building:r14-${++serial}`, b.x, b.z, 0, true);
  const link = new DustLink(), a = recorder(), c = recorder();
  link.setEffect(a), link.update(s);
  assert.equal(link.count, 1);
  link.setEffect(c);
  assert.deepEqual(a.log.at(-1).slice(0, 1), ["end"]);
  link.update(s);
  assert.equal(c.log[0][0], "start");
  link.reset();
  assert.deepEqual(c.log.at(-1).slice(0, 1), ["end"]);
  // (The quality options carry no dust numbers of their own.)
  for (const id of QUALITY_IDS) assert.ok(!Object.keys(qualitySettings(id, true)).some((k) => /dust|sight|police/i.test(k)));
});
