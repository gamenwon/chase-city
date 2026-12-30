// 8th round: CITY CHAOS's one callout line. A warning - the DESTROYER
// coming (or going down), the police level going up - shows for its
// CALLOUT_SECONDS even while a combo runs; everything else is as before
// (the running combo first, else the latest callout; a cleared mission in
// CHAOS MODE is the centred banner's).
import test from "node:test";
import assert from "node:assert/strict";
import { chaosLine, CALLOUT_SECONDS, CALLOUT_ALERTS } from "../src/ui/interface.js";
import { WANTED } from "../src/game/chaos-open.js";
import { Simulation } from "../src/game/simulation.js";
import { mapGenerator } from "../src/world/maps.js";
import { random } from "../scripts/autoplay.js";
import { chaosReward } from "../src/game/chaos.js";
import { updateChaosRun } from "../src/game/chaos-run.js";

const fake = ({ t = 10, combo = 0, until = 12, feed = [], run = true } = {}) => ({
  elapsed: t,
  chaosRun: run ? {} : null,
  chaos: { combo: { count: combo, until, label: "CITY CHAOS" }, feed },
});

test("a fresh warning shows over a running combo, then the combo comes back", () => {
  for (const kind of CALLOUT_ALERTS) {
    const feed = [{ text: kind === "wanted" ? "POLICE LEVEL 4" : "DESTROYER 출현!", kind, time: 10 }];
    assert.deepEqual(chaosLine(fake({ t: 10, combo: 7, feed })), { text: feed[0].text, kind });
    assert.deepEqual(chaosLine(fake({ t: 10 + CALLOUT_SECONDS - 0.01, combo: 7, until: 20, feed })), { text: feed[0].text, kind });
    assert.deepEqual(chaosLine(fake({ t: 10 + CALLOUT_SECONDS + 0.01, combo: 7, until: 20, feed })), { text: "CITY CHAOS ×7", kind: "combo hot" });
  }
});

test("other callouts still wait for the combo; no combo: the latest callout; a CHAOS MODE mission clear is the banner's", () => {
  const chain = [{ text: "CHAIN ×3", kind: "chain", time: 10 }];
  assert.equal(chaosLine(fake({ combo: 3, feed: chain })).text, "CITY CHAOS ×3");
  assert.deepEqual(chaosLine(fake({ combo: 0, feed: chain })), { text: "CHAIN ×3", kind: "chain" });
  assert.deepEqual(chaosLine(fake({ combo: 1, feed: chain, t: 12 })), { text: "", kind: "" });
  const mission = [{ text: "MISSION CLEAR!", kind: "mission", time: 10 }];
  assert.deepEqual(chaosLine(fake({ feed: mission })), { text: "", kind: "" });
  assert.equal(chaosLine(fake({ feed: mission, run: false })).text, "MISSION CLEAR!");
  // (An older warning under a newer callout: the newer one, as before.)
  const both = [{ text: "DESTROYER 출현!", kind: "destroyer", time: 9.5 }, { text: "CHAIN ×3", kind: "chain", time: 10 }];
  assert.equal(chaosLine(fake({ combo: 4, feed: both })).text, "CITY CHAOS ×4");
  // The combo's sizes are unchanged.
  for (const [n, kind] of [[2, "combo"], [5, "combo hot"], [10, "big"], [20, "big mega"]]) assert.equal(chaosLine(fake({ combo: n })).kind, kind);
  assert.deepEqual(chaosLine({ elapsed: 1, chaos: null }), { text: "", kind: "" });
});

test("in a real CHAOS MODE run: the boss's arrival and the next police level show during a combo", () => {
  const s = new Simulation(mapGenerator(3, "downtown"), { mission: "chaosMode", city: true, cityProfile: "mobile", cityGenerator: mapGenerator, random: random(3), seed: 3, stageMap: "downtown", vehicle: "starter" });
  s.start();
  const c = s.chaos;
  Object.assign(c.combo, { count: 12, until: s.elapsed + 30, label: "MASSIVE DESTRUCTION" });
  assert.match(chaosLine(s).text, /×12$/);
  chaosReward(s, { text: "DESTROYER 출현!", kind: "destroyer" });
  assert.equal(chaosLine(s).text, "DESTROYER 출현!");
  // The police level going up. (11th round, rewritten: the open run's
  // WANTED rises with destruction, not by run time - the level's name with
  // it.)
  s.elapsed = 20;
  s.chaosRun.wanted.heat = WANTED.levels[1] + 1;
  s.chaosRun.wanted.lastGainAt = s.elapsed;
  updateChaosRun(s);
  assert.equal(chaosLine(s).text, `WANTED ★★ · ${WANTED.names[1]}`);
  s.elapsed = 20 + CALLOUT_SECONDS + 0.1;
  c.combo.until = s.elapsed + 5;
  assert.match(chaosLine(s).text, /×12$/);
  // (9th round: then the level's SUPPLY, a warning of its own.)
  s.elapsed = 22.05;
  updateChaosRun(s);
  assert.match(chaosLine(s).text, /^SUPPLY/);
});
