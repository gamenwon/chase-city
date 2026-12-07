// Narrow passages (any map): gaps between solid buildings wide enough for
// the mini (radius 0.69 m, 1.38 m across) and too narrow for every other
// car (radius 1.15 m and up, police 1.4 m). Nothing invisible enforces it:
// the passage is simply 1.9 m between two walls; the gap fillers between
// buildings (layout.js) leave a passage open.
//
// A passage: { id, kind, axis ("x" / "z": the direction it runs), x0, x1,
// z0, z1 (its corridor), x, z (its middle), width, ends: two points just
// outside its two mouths }. Generators make them (splitForPassage, or
// citygen.cutMiniPassages between terraced houses); passageReport checks
// each with the reachability grid (reach.js): open to the mini, shut to a
// standard car, and connected to the rest of the map at both ends (not a
// dead end: both mouths are reachable with the passage itself blocked).
// The police route round them (navigation.js: its swept-circle checks
// cannot pass a 1.9 m gap) and, when the player is in one, cover its far
// mouth (police.js, passageCover).
import { reachGrid } from "./reach.js";

export const PASSAGE = Object.freeze({
  width: 1.9, // the corridor, wall to wall
  mini: 0.69, // the mini's radius (fits with 0.26 m each side)
  standard: 1.15, // every other car's radius and more: cannot enter
  mouth: 1.8, // how far outside a mouth its end point stands
});

// The two points just outside a passage's mouths.
export function passageEnds(q, out = PASSAGE.mouth) {
  return q.axis === "x"
    ? [{ x: q.x0 - out, z: (q.z0 + q.z1) / 2 }, { x: q.x1 + out, z: (q.z0 + q.z1) / 2 }]
    : [{ x: (q.x0 + q.x1) / 2, z: q.z0 - out }, { x: (q.x0 + q.x1) / 2, z: q.z1 + out }];
}

// Normalise a passage record (fills axis, middle, ends, width).
export function makePassage(q, kind) {
  const axis = q.axis || (q.x1 - q.x0 < q.z1 - q.z0 ? "z" : "x");
  const p = { ...q, kind: q.kind || kind, axis, x: (q.x0 + q.x1) / 2, z: (q.z0 + q.z1) / 2, width: axis === "z" ? q.x1 - q.x0 : q.z1 - q.z0 };
  p.ends = passageEnds(p);
  return p;
}

// Cut building `b` (in `buildings`) in two by a passage running along
// `axis` at cross position `at`. Both halves keep b's look; each must be at
// least `min` m. Returns the passage, or null (b unchanged).
export function splitForPassage(buildings, b, axis, at, kind, width = PASSAGE.width, min = 2.4) {
  const g = width / 2;
  const i = buildings.indexOf(b);
  if (i < 0) return null;
  if (axis === "z") {
    const lo = b.x - b.w / 2, hi = b.x + b.w / 2;
    if (at - g - lo < min || hi - (at + g) < min) return null;
    const a = { ...b, x: (lo + at - g) / 2, w: at - g - lo }, c = { ...b, x: (at + g + hi) / 2, w: hi - at - g };
    buildings.splice(i, 1, a, c);
    return makePassage({ axis, x0: at - g, x1: at + g, z0: b.z - b.d / 2, z1: b.z + b.d / 2 }, kind);
  }
  const lo = b.z - b.d / 2, hi = b.z + b.d / 2;
  if (at - g - lo < min || hi - (at + g) < min) return null;
  const a = { ...b, z: (lo + at - g) / 2, d: at - g - lo }, c = { ...b, z: (at + g + hi) / 2, d: hi - at - g };
  buildings.splice(i, 1, a, c);
  return makePassage({ axis, x0: b.x - b.w / 2, x1: b.x + b.w / 2, z0: at - g, z1: at + g }, kind);
}

// Every passage checked on the finished layout. Returns per passage
// { id, kind, mini (the mini gets through), shut (a standard car cannot),
// both (each mouth reachable with the passage blocked: not a dead end) }.
export function passageReport(L) {
  const P = L.miniPassages || [];
  if (!P.length) return [];
  const mini = reachGrid(L, PASSAGE.mini), std = reachGrid(L, PASSAGE.standard);
  return P.map((q, id) => {
    const mid = { x: (q.x0 + q.x1) / 2, z: (q.z0 + q.z1) / 2 };
    const ends = q.ends || passageEnds(makePassage(q));
    // (Blocked: a plug across the passage's middle.)
    const plug = q.axis === "x" ? { x: mid.x, z: mid.z, w: 0.5, d: q.z1 - q.z0 + 0.4 } : { x: mid.x, z: mid.z, w: q.x1 - q.x0 + 0.4, d: 0.5 };
    const cut = reachGrid(L, PASSAGE.mini, { block: [plug] });
    return {
      id,
      kind: q.kind || "houses",
      mini: mini.reaches(mid.x, mid.z, 0.3),
      shut: !std.reaches(mid.x, mid.z, 0.3),
      both: ends.every((e) => cut.reaches(e.x, e.z, 1.2)),
    };
  });
}
