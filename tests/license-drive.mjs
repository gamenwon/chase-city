// Shared by the licence tests: a practice run, and plain drivers for it.
import { Simulation } from "../src/game/simulation.js";
import { PROGRESS_KEY } from "../src/game/progress.js";
import { mapGenerator } from "../src/world/maps.js";
import { generateTraining } from "../src/world/training.js";
import { angleDelta } from "../src/game/config.js";
import { random } from "../scripts/autoplay.js";
import { PACE } from "../src/game/license.js";

export const make = (mission, vehicle = "starter", seed = 1, areas) => {
  const s = new Simulation(generateTraining(), { mission: "trainDrive", vehicle, city: true, cityProfile: "mobile", cityGenerator: mapGenerator, random: random(seed) });
  s.licenceAreas = areas;
  s.reset(mission, vehicle);
  s.start();
  return s;
};
export const store = (data) => {
  const m = new Map(data ? [[PROGRESS_KEY, JSON.stringify(data)]] : []);
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) };
};
export const steer = (s, t, slack = s.slack || 0.05, lead = 0) => {
  const d = angleDelta(Math.atan2(-(t.x - s.player.x), -(t.z - s.player.z)), s.player.angle + lead);
  return { left: d > slack, right: d < -slack };
};
// When a plain driver uses the item a task asks for (its own item where it
// makes sense; near the cars for SHIELD, a second or so after the police
// car has shown up).
export const near = (s, r) => [...s.licence.st.cars, ...s.licence.st.blocks].some((c) => Math.hypot(c.x - s.player.x, c.z - s.player.z) < r);
export const later = (s) => s.elapsed - s.licence.st.from > PACE.hold + 1;
export const WHEN = { repair: () => true, shield: (s) => near(s, 22), clear: (s) => near(s, 10), giant: (s) => near(s, 24), bulldozer: (s) => near(s, 28), bomb: later, decoy: later };
// A plain driver: to the next arrow. s.lag: seconds its hands are behind
// (it allows for what it has already steered, as people do).
export function driver(s) {
  const L = s.licence, task = L.tasks?.[L.index];
  if (task?.item && L.phase === "run" && !s.noItems && WHEN[task.item](s) && s.items[task.item].count === 3) s.useItem(task.item);
  const q = (s.hands ||= []), c = s.checkpoints.find((k) => !k.passed);
  const lead = q.reduce((a, i) => a + (i.left ? 1 : i.right ? -1 : 0), 0) * (s.vehicle.stats.turnRate / 60);
  q.push(c ? steer(s, c, undefined, lead) : {});
  return q.length > (s.lag || 0) * 60 ? q.shift() : {};
}
export function play(s, drive, max = 120) {
  let f = 0;
  for (; f < max * 60 && !s.result; f++) s.update(1 / 60, drive(s));
  return f / 60;
}
