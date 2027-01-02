// Dust clouds (14th round): the one record shared by the rules and the
// picture.
//
// A building brought down in CHAOS raises a cloud (chaos-open.js, the
// 12th-round DUST rule: WANTED.dust radius and seconds, A's numbers). The
// police cannot see the car through it. The same record is what the
// picture draws (render/dust-link.js): where it stands, how far it reaches
// and how long it lasts are read from here and nowhere else, so what the
// player sees and what hides the car from the police cannot drift apart.
//
//   { id, x, z, r, born, until }   metres, and seconds of sim.elapsed
//
// Rules only: nothing here depends on the graphics quality or the screen.

let next = 0;
// A new cloud where a building came down (the rule's own numbers).
export function raiseDust(sim, run, x, z, spec) {
  run.dust = activeDust(sim, run);
  const cloud = { id: ++next, x, z, r: spec.radius, born: sim.elapsed, until: sim.elapsed + spec.seconds };
  run.dust.push(cloud);
  return cloud;
}
// The clouds standing now.
export function activeDust(sim, run = sim.chaosRun) {
  return (run?.dust || []).filter((d) => d.until > sim.elapsed);
}
// Whether a cloud lies across the line from `a` to `b` (ground plane): the
// closest point of the segment is inside the cloud's radius.
export function dustCovers(cloud, a, b) {
  const dx = b.x - a.x, dz = b.z - a.z, L = dx * dx + dz * dz || 1;
  const t = Math.max(0, Math.min(1, ((cloud.x - a.x) * dx + (cloud.z - a.z) * dz) / L));
  return Math.hypot(a.x + dx * t - cloud.x, a.z + dz * t - cloud.z) < cloud.r;
}
// Whether any standing cloud hides `b` from `a` at this moment.
export function dustHides(sim, a, b, run = sim.chaosRun) {
  for (const d of run?.dust || []) if (d.until > sim.elapsed && dustCovers(d, a, b)) return true;
  return false;
}
