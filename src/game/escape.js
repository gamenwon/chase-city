import { clearSegment } from "./navigation.js";

// ESCAPE (standard mode, mission survival60; 9th round: a short run).
// Survive `survive` s (the gate is shut, the police build up), then the
// gate opens - one chosen then, by real driving distance from where the
// car is, a short but contested run away - and through it before the
// clock (`time` s) runs out.
//   fleet   police wanted [from s, cars]: the pressure builds all through
//           the survival and again when the gate opens
//   gate    the run to the open gate, m along the roads (to the road end,
//           plus the road out to the gate line): drawn at random among
//           the gates inside [min, max], else the one nearest `ideal`
export const ESCAPE = Object.freeze({
  time: 90, // (RC1: no clock; 60 s survival, then the gate)
  survive: 45,
  reward: 150, // paid on every clear (RC1: 500); about 185 coins a minute, measured
  police: 3, // at the start (RC1: 4, then one more every 10 s up to 8 at 40 s)
  fleet: Object.freeze([[0, 3], [15, 4], [30, 5], [45, 6], [60, 7]]),
  gate: Object.freeze({ min: 260, max: 460, ideal: 360 }),
});
// The police wanted at t s on a [from s, cars] schedule (a mission's own
// pressure, sim.pressure.fleet: ESCAPE here, CARGO RUN in cargo.js).
export const fleetAt = (schedule, t) => schedule.reduce((n, [at, cars]) => (t + 1e-7 >= at ? cars : n), schedule[0][1]);
export const escapeFleet = (t) => fleetAt(ESCAPE.fleet, t);

// Route length (m) along the road graph from a to b; Infinity if none.
export function routeLength(nav, a, b) {
  const path = nav?.findPath({ x: a.x, z: a.z, level: a.level || 0 }, { x: b.x, z: b.z, level: b.level || 0 });
  if (!path?.length) return Infinity;
  let len = 0, prev = a;
  for (const n of [...path, b]) (len += Math.hypot(n.x - prev.x, n.z - prev.z)), (prev = n);
  return len;
}
// The drive from `from` out through exit e: to its road end, then on to
// the gate line.
export function gateRun(nav, from, e) {
  const tail = Math.max(0, (e.gate ?? 140) - (e.anchor.x * e.dx + e.anchor.z * e.dz));
  return routeLength(nav, from, e.anchor) + tail;
}
// The gate to open for a car at `from` (ESCAPE, when the survival is
// over): among the map's exits with a clear road out.
export function pickGate(sim, from = sim.player, rng = sim.random || Math.random) {
  const G = ESCAPE.gate;
  const list = (sim.layout.exits || EXIT_CANDIDATES).filter((e) => clearSegment(e.anchor, e, sim.staticSolids || [], 2));
  const runs = list.map((e) => ({ e, run: gateRun(sim.navigation, from, e) })).filter((r) => Number.isFinite(r.run));
  if (!runs.length) return { exit: sim.escape.exit, run: null };
  const inBand = runs.filter((r) => r.run >= G.min && r.run <= G.max);
  const pick = inBand.length ? inBand[Math.min(inBand.length - 1, Math.floor(rng() * inBand.length))] : runs.sort((a, b) => Math.abs(a.run - G.ideal) - Math.abs(b.run - G.ideal))[0];
  return { exit: pick.e, run: Math.round(pick.run) };
}
export const EXIT_CANDIDATES = Object.freeze([
  ...[-60, 0, 60].flatMap((lane) => [
    {
      id: `north-${lane}`,
      x: lane,
      z: -140,
      dx: 0,
      dz: -1,
      anchor: { x: lane, z: -90 },
      name: "NORTH GATE",
    },
    {
      id: `south-${lane}`,
      x: lane,
      z: 140,
      dx: 0,
      dz: 1,
      anchor: { x: lane, z: 90 },
      name: "SOUTH GATE",
    },
    {
      id: `east-${lane}`,
      x: 140,
      z: lane,
      dx: 1,
      dz: 0,
      anchor: { x: 90, z: lane },
      name: "EAST GATE",
    },
    {
      id: `west-${lane}`,
      x: -140,
      z: lane,
      dx: -1,
      dz: 0,
      anchor: { x: -90, z: lane },
      name: "WEST GATE",
    },
  ]),
]);
export function chooseExit(solids, rng = Math.random, lastId = null, list = EXIT_CANDIDATES) {
  const candidates = list.filter(
    (e) => e.id !== lastId && clearSegment(e.anchor, e, solids, 2),
  );
  if (!candidates.length) throw new Error("No reachable exit road");
  return candidates[
    Math.min(candidates.length - 1, Math.floor(rng() * candidates.length))
  ];
}
export function exitCoordinates(point, exit) {
  return {
    forward: point.x * exit.dx + point.z * exit.dz,
    lateral: (point.x - exit.x) * exit.dz - (point.z - exit.z) * exit.dx,
  };
}
export function crossedExit(previous, player, exit) {
  const a = exitCoordinates(previous, exit),
    b = exitCoordinates(player, exit);
  const gate = exit.gate ?? 140; // (a map's own gate distance; downtown 140)
  return a.forward < gate && b.forward >= gate && Math.abs(b.lateral) <= 7.1;
}
export function constrainToWorld(body, escape, previous = null) {
  const e = escape?.phase === "open" ? escape.exit : null;
  if (e) {
    const g = e.gate ?? 140, coords = exitCoordinates(body, e);
    if (
      (coords.forward >= g - 46 && Math.abs(coords.lateral) <= 9.5) ||
      (coords.forward > g - 34 &&
        previous &&
        exitCoordinates(previous, e).forward > g - 34)
    ) {
      const forward = Math.max(g - 46, Math.min(g + 14, coords.forward));
      const lateral = Math.max(-8, Math.min(8, coords.lateral));
      body.x = e.dx * forward + e.dz * lateral + (e.dx === 0 ? e.x : 0);
      body.z = e.dz * forward - e.dx * lateral + (e.dz === 0 ? e.z : 0);
      return;
    }
  }
  // (The map's own bound: escape.bound; downtown 106.)
  const B = escape?.bound ?? 106;
  body.x = Math.max(-B, Math.min(B, body.x));
  body.z = Math.max(-B, Math.min(B, body.z));
}
