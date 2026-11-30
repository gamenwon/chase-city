// (Helper for the training tests, not a test file.) A legal autopilot:
// left/right only, as a player drives: it looks a few metres ahead along
// the road points (pure pursuit), then, if the mission has a guide arrow,
// heads where the arrow points.
import { angleDelta } from "../src/game/config.js";
export function follow(points, look = 7) {
  let i = 1, done = false;
  return (sim) => {
    const p = sim.player;
    let t;
    if (!done) {
      // Advance along the polyline: the closest point on the current leg,
      // then `look` metres further along the route.
      for (;;) {
        const a = points[i - 1], b = points[i], L = Math.hypot(b.x - a.x, b.z - a.z);
        const s = ((p.x - a.x) * (b.x - a.x) + (p.z - a.z) * (b.z - a.z)) / L;
        if (s > L - 2 && i < points.length - 1) { i++; continue; }
        let rest = s + look, k = i;
        while (k < points.length) {
          const A = points[k - 1], B = points[k], LL = Math.hypot(B.x - A.x, B.z - A.z);
          if (rest <= LL || k === points.length - 1) {
            const u = Math.min(rest, LL) / LL;
            t = { x: A.x + (B.x - A.x) * u, z: A.z + (B.z - A.z) * u };
            break;
          }
          rest -= LL;
          k++;
        }
        if (i === points.length - 1 && s > L - 3) done = true;
        break;
      }
    }
    if (done || !t) t = sim.mission.definition.guide?.(sim) || points.at(-1);
    const want = Math.atan2(-(t.x - p.x), -(t.z - p.z));
    const d = angleDelta(want, p.angle);
    return { left: d > 0.03, right: d < -0.03 };
  };
}
