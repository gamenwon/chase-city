// Chokepoints (any map): the narrow ways a police car can only take a few
// at a time - a ship's gangway, the lighthouse pier strip, an elevated
// road's ramps. Found from the layout, each as a rectangle along an axis:
// { id, kind, x, z (middle), ux, uz (its axis), half (half its length),
// w (half its width), lanes (cars side by side it holds), mouths (a point
// just outside each end) }.
//
// What the police do with them (police.js, steerPolice):
// - entry: a car about to enter yields to a colleague nearer the mouth (no
//   merging into one at the mouth), and waits outside while the way is full
//   (its lanes taken over its length) or a car is coming the other way
//   through a one-lane one;
// - routes: a car whose route runs through a chokepoint that is full (cars
//   in it and queuing for it) plans again with it penalised, so the fleet
//   spreads over a ship's two gangways and the other ways round;
// - reinforcements never spawn in one or near its mouths (navigation.js);
// - a car that has made no headway for a while backs off and plans again
//   with the spot it was stuck at penalised (unstick).
// Nothing here moves a car other than by its own steering, removes a
// wreck or turns a collision off: the waits and detours are driving.
import { CONFIG } from "./config.js";

const CAR = 2 * CONFIG.policeRadius + 0.8; // a lane: a police car and a margin
const SPACING = 7.5; // a car's length and a gap, along a lane

export function findChokepoints(layout, overpasses = []) {
  const out = [];
  const add = (kind, x, z, ux, uz, half, w, extra = {}) => {
    const lanes = Math.max(1, Math.floor((2 * w) / CAR));
    const c = { id: out.length, kind, x, z, ux, uz, half, w, lanes, capacity: lanes * Math.max(1, Math.floor((2 * half) / SPACING)), ...extra };
    c.mouths = [-1, 1].map((s) => ({ x: x + ux * s * (half + 2), z: z + uz * s * (half + 2), side: s }));
    out.push(c);
  };
  // Gangways onto the ships (mounds marked ramp; len and w are halves).
  for (const m of layout.mounds || []) if (m.ramp) add("gangway", m.x, m.z, m.ux, m.uz, m.len, m.w, { ship: m.ship });
  // Narrow strips of dry ground out over the water (the lighthouse pier).
  for (const d of layout.dry || []) {
    const wx = d.x1 - d.x0, wz = d.z1 - d.z0;
    // (Up to 16 m across: the lighthouse strip is 12 m between its
    // parapets since the access pass.)
    if (Math.min(wx, wz) > 16) continue;
    const alongZ = wz >= wx;
    add("pier", (d.x0 + d.x1) / 2, (d.z0 + d.z1) / 2, alongZ ? 0 : 1, alongZ ? 1 : 0, (alongZ ? wz : wx) / 2, (alongZ ? wx : wz) / 2 - 0.6);
  }
  // Elevated road ramps (the first and last R m of each straight one).
  for (const op of overpasses || []) {
    if (!op.pts?.length || op.curved) continue;
    const a = op.pts[0], b = op.pts.at(-1), L = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    const ux = (b.x - a.x) / L, uz = (b.z - a.z) / L, R = Math.min(op.R ?? 28, L / 3);
    for (const [px, pz, s] of [[a.x, a.z, 1], [b.x, b.z, -1]]) add("ramp", px + ux * s * (R / 2), pz + uz * s * (R / 2), ux, uz, R / 2, (op.W ?? 8.6) / 2, { op: op.id });
  }
  return out;
}

// Where a point is relative to a chokepoint: along its axis and across it.
export function chokeLocal(c, p) {
  const dx = p.x - c.x, dz = p.z - c.z;
  return { along: dx * c.ux + dz * c.uz, lat: -dx * c.uz + dz * c.ux };
}
export const insideChoke = (c, p, margin = 0) => {
  const q = chokeLocal(c, p);
  return Math.abs(q.along) <= c.half + margin && Math.abs(q.lat) <= c.w + margin;
};
// Near a chokepoint or its mouths (no reinforcement spawns there).
export const nearChoke = (c, p, around = 12) => {
  const q = chokeLocal(c, p);
  return Math.abs(q.along) <= c.half + around && Math.abs(q.lat) <= c.w + around * 0.6;
};

// Per frame: who is in each chokepoint and who is about to enter it.
// A car "approaches" when it is within `reach` m outside a mouth, roughly in
// line with it, and its heading takes it in.
export function chokeTraffic(chokes, fleet, reach = 14) {
  const state = chokes.map(() => ({ inside: [], approach: [] }));
  for (const car of fleet) {
    if (car.state !== "active" || (car.level || 0) !== 0 && !car.onRamp) continue;
    const v = Math.hypot(car.vx, car.vz);
    chokes.forEach((c, i) => {
      const q = chokeLocal(c, car);
      if (Math.abs(q.lat) > c.w + 3.5 || Math.abs(q.along) > c.half + reach) return;
      const dir = v > 0.5 ? Math.sign(car.vx * c.ux + car.vz * c.uz) : 0;
      if (Math.abs(q.along) <= c.half + 0.5) state[i].inside.push({ car, dir, along: q.along });
      else {
        const side = Math.sign(q.along); // the mouth it is at
        const inward = -side; // the direction into the chokepoint
        const heading = { x: -Math.sin(car.angle), z: -Math.cos(car.angle) };
        const aims = heading.x * c.ux * inward + heading.z * c.uz * inward;
        if (aims > 0.35 || dir === inward) state[i].approach.push({ car, side, dist: Math.abs(q.along) - c.half, dir: inward });
      }
    });
  }
  return state;
}

// The speed cap for a police car at a chokepoint mouth (null: none), and
// why: "yield" (a colleague is nearer the mouth), "full" (no room inside),
// "oncoming" (a car coming the other way through a one-lane way).
export function chokeGate(car, chokes, traffic, player) {
  let cap = null, why = null;
  chokes.forEach((c, i) => {
    const t = traffic[i];
    const me = t.approach.find((a) => a.car === car);
    if (!me) return;
    // (The player inside: the chase goes on in, one after another.)
    const playerIn = insideChoke(c, player, 1);
    const oncoming = t.inside.some((o) => o.dir === -me.dir);
    const sameWay = t.inside.filter((o) => o.dir !== -me.dir).length;
    const ahead = t.approach.filter((a) => a.car !== car && a.side === me.side && a.dist < me.dist - 0.3);
    let stopAt = null;
    if (oncoming && (c.lanes < 2 || !playerIn)) (stopAt = 3), (why = "oncoming");
    else if (sameWay >= c.capacity) (stopAt = 3), (why = "full");
    // Merging: a colleague nearer the mouth goes first, with a car's gap.
    for (const a of ahead) {
      const gap = Math.hypot(a.car.x - car.x, a.car.z - car.z);
      if (gap < 9) {
        const s = Math.max(0, gap - 5.5) * 2.2 + Math.hypot(a.car.vx, a.car.vz) * 0.8;
        if (cap === null || s < cap) (cap = s), (why = "yield");
      }
    }
    if (stopAt !== null) {
      const s = Math.max(0, me.dist - stopAt) * 1.8;
      if (cap === null || s < cap) cap = s;
    }
  });
  return cap === null ? null : { cap, why };
}

// How loaded a chokepoint is (cars in it and queuing for it) against what
// it holds: >= 1 means a car arriving now waits.
export function chokeLoad(c, t) {
  return (t.inside.length + t.approach.length) / Math.max(1, c.capacity);
}

// The chokepoints a route runs through.
export function routeChokes(route, chokes, from = null) {
  const hit = new Set();
  const pts = from ? [from, ...(route || [])] : route || [];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 2));
    for (let k = 0; k <= n; k++) {
      const p = { x: a.x + ((b.x - a.x) * k) / n, z: a.z + ((b.z - a.z) * k) / n };
      for (const c of chokes) if (insideChoke(c, p, 0.5)) hit.add(c.id);
    }
  }
  return [...hit];
}
