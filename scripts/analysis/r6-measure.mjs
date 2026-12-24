// Headless measurement: standard modes and CHAOS MODE driven by the repo's route bot.
import { Simulation } from "../../src/game/simulation.js";
import { mapGenerator } from "../../src/world/maps.js";
import { random } from "../autoplay.js";
import { missionBot } from "../missionbot.js";
const [kind, map, mission, vehicle, seedsArg, policeArg, godArg] = process.argv.slice(2);
const seeds = seedsArg.split(",").map(Number), police = policeArg === "on", god = godArg === "god";
for (const seed of seeds) {
  const s = new Simulation(mapGenerator(seed, map), { mission, city: true, cityProfile: "mobile", cityGenerator: mapGenerator, random: random(seed), seed, stageMap: map, vehicle });
  s.start();
  if (!police) { s.policeEnabled = false; s.police = []; }
  const bot = missionBot(random(seed * 7 + 1));
  const limit = kind === "chaos" ? 480 : (s.mission.definition.timeLimit || 240) + 2;
  const log = [];
  let cur = null, curAt = 0, t0 = Date.now();
  while (!s.result && s.elapsed < limit) {
    if (god) { s.hp = s.maxHp; s.health = 100; }
    if (!police) s.police = [];
    s.update(1 / 60, bot(s));
    const r = s.chaosRun;
    if (r) {
      const id = r.current?.id || null;
      if (id !== cur) {
        if (cur) { const h = r.history[r.history.length - 1]; log.push(`${cur}:${h && h.id === cur ? h.how || (h.replaced ? "replaced" : "done") : "?"}:${(s.elapsed - curAt).toFixed(0)}s`); }
        cur = id; curAt = s.elapsed;
      }
    }
  }
  const out = { kind, map, mission, vehicle, seed, police, god, result: s.result || "timeout", t: +s.elapsed.toFixed(1), credits: s.result === "success" ? s.credits : 0, runCoins: s.runCoins || 0, hp: Math.round(s.hp), ms: Date.now() - t0 };
  if (s.chaosRun) Object.assign(out, { completed: s.chaosRun.completed, failed: s.chaosRun.failed, replaced: s.chaosRun.replaced, score: Math.round(s.chaos.score), stage: s.chaosRun.stage?.index, log: log.join(" ") });
  console.log(JSON.stringify(out));
}
