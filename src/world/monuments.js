// City monuments (V2.0 5th round): the LANDMARK mission's targets.
// Original symbolic structures, one design set per city, each readable by
// its silhouette alone from the high chase camera: far taller (or, the
// gate, far wider-roofed) than the blocks around them and in colours no
// ordinary building uses. (The commercial rooftop sculptures - burger,
// donut, hot dog... - are shops, not landmarks: no longer the targets.)
//
// Each takes over one ordinary building lot (its footprint stays the solid
// box it was - no route opens or closes; it cracks and comes down like any
// building, collapse-buildings.js). The look: render/monuments.js.
//
//   kind       the design (render/monuments.js draws each)
//   name       its HUD / mission label
//   h          its height (m): the building's height, for the collapse,
//              the marker and the camera fade
//   minSide    the smallest lot side (m) it needs
export const MONUMENTS = Object.freeze({
  downtown: Object.freeze([
    Object.freeze({ kind: "crownSpire", name: "크라운 스파이어", h: 40, minSide: 6 }),
    Object.freeze({ kind: "orbTower", name: "오브 타워", h: 30, minSide: 6 }),
    Object.freeze({ kind: "stepPyramid", name: "선셋 피라미드", h: 28, minSide: 6 }),
  ]),
  port: Object.freeze([
    Object.freeze({ kind: "sailTower", name: "세일 타워", h: 34, minSide: 6 }),
    Object.freeze({ kind: "harborGate", name: "하버 게이트", h: 20, minSide: 8 }),
    Object.freeze({ kind: "anchorColumn", name: "앵커 기념탑", h: 26, minSide: 6 }),
  ]),
});
// V2.0 7th round (awaiting the client's design review - NOT the default):
// one landmark per city, sized like its neighbours (it stands out by its
// silhouette and finish, not by being two to four times taller):
//   DOWNTOWN  a red and white steel lattice observation tower. Ordinary
//             downtown blocks (12 seeds, 816 lots): median 10 m, p90 15 m,
//             tallest 19.5 m - the tower's 24 m is a slender lattice just
//             over the tallest block (the old set: 28-40 m solid towers).
//   PORT      a memorial ship displayed on land, on cradles on a plinth.
//             Ordinary port buildings: median 7.5 m, p90 10.5 m, tallest
//             15 m - the ship is 8-10 m to its funnel top (h 10); it wants a long
//             lot (it lies along it, or across the diagonal of a square
//             one: render/monuments.js shipFrame).
//   shape     the lot it prefers: "square" (the tower's four legs) or
//             "long" (the ship).
export const MONUMENTS_V7 = Object.freeze({
  downtown: Object.freeze([Object.freeze({ kind: "steelTower", name: "레드 스틸 타워", h: 24, minSide: 7.5, shape: "square" })]),
  port: Object.freeze([Object.freeze({ kind: "shipMemorial", name: "해오름호 기념관", h: 10, minSide: 7, shape: "long" })]),
});
// The landmark sets: v7 (the two approved designs, one a city - the
// default since the 8th round) and v6 (the earlier six, three a city -
// kept only for comparison, ?landmarks=v6).
export const LANDMARK_SETS = Object.freeze({ v6: MONUMENTS, v7: MONUMENTS_V7 });
export const LANDMARK_SET_DEFAULT = "v7";
// Which set a new layout gets: setLandmarkSet() (node tests, tools), else
// the page's ?landmarks=v6|v7 (development comparison), else CHASE_LANDMARKS in
// the environment (node scripts), else the default.
let override = null;
export function setLandmarkSet(id) {
  override = id && LANDMARK_SETS[id] ? id : null;
  return landmarkSet();
}
export function landmarkSet() {
  if (override) return override;
  let id = null;
  try {
    if (typeof location !== "undefined" && location.search) id = new URLSearchParams(location.search).get("landmarks");
  } catch {
    id = null;
  }
  if (!id && typeof process !== "undefined") id = process.env?.CHASE_LANDMARKS || null;
  return id && LANDMARK_SETS[id] ? id : LANDMARK_SET_DEFAULT;
}

// Monuments at least this far apart (m): wider first, then closer if the
// map has too few lots for the first.
const APART = [60, 35];
// Shops the other missions need, and lots that are something special.
const KEEP_BRANDS = new Set(["hotdog", "rum"]);

const fit = (b, m) =>
  !b.destructible && !b.special && !b.landmark && !b.back && !b.pier &&
  !(b.warehouse && b.brand) && !b.distillery && !b.barrelStore && !b.market && !b.cafe && !b.workshop && !b.flatRoof &&
  b.style !== "western" && !KEEP_BRANDS.has(b.brand) && !b.sculpture &&
  Math.min(b.w, b.d) >= m.minSide && b.street?.some(Boolean);

// 7th round: how well a lot suits a design. square: the tower's legs fill
// a square lot (its smaller side, and squareness); long: the ship's length
// on the lot (along it, or across the diagonal of a squarish one).
const streets = (b) => (b.street || []).filter(Boolean).length;
function shapeScore(b, m) {
  const S = Math.min(b.w, b.d), L = Math.max(b.w, b.d);
  if (m.shape === "long") return Math.max(L - 1.6, Math.hypot(S, L) * 0.78) + Math.min(S, 11) * 0.35 + streets(b) * 0.6;
  return Math.min(S, 12) * Math.min(1, S / L + 0.25) + streets(b) * 0.6;
}
// The monuments of a layout of this map: lots taken, biggest first, spread
// out. (Deterministic: the same layout, the same monuments.)
export function placeMonuments(L, mapId, setId = landmarkSet()) {
  const set = (LANDMARK_SETS[setId] || MONUMENTS)[mapId];
  L.monuments = [];
  if (!set || !L?.buildings?.length) return L;
  // (Squarer lots first - a monument's base fills its lot - then bigger.)
  const score = (b) => Math.min(b.w, b.d) * Math.min(1, Math.min(b.w, b.d) / Math.max(b.w, b.d) + 0.35);
  const order = [...L.buildings].sort((a, b) => score(b) - score(a) || a.x - b.x || a.z - b.z);
  for (const m of set) {
    // (7th round: the design's own lot preference, and a lot with more
    // street sides first - easier to reach for the LANDMARK mission.)
    const list = m.shape ? [...order].sort((a, b) => shapeScore(b, m) - shapeScore(a, m) || a.x - b.x || a.z - b.z) : order;
    let b = null;
    for (const apart of APART) {
      b = list.find((q) => !q.monument && fit(q, m) && L.monuments.every((o) => Math.hypot(o.x - q.x, o.z - q.z) >= apart));
      if (b) break;
    }
    if (!b) continue;
    b.monument = m.kind;
    b.monumentName = m.name;
    b.formerBrand = b.brand || null;
    b.brand = null;
    b.billboard = null;
    b.h = m.h;
    L.monuments.push(b);
  }
  return L;
}
