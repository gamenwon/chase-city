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

// The monuments of a layout of this map: lots taken, biggest first, spread
// out. (Deterministic: the same layout, the same monuments.)
export function placeMonuments(L, mapId) {
  const set = MONUMENTS[mapId];
  L.monuments = [];
  if (!set || !L?.buildings?.length) return L;
  // (Squarer lots first - a monument's base fills its lot - then bigger.)
  const score = (b) => Math.min(b.w, b.d) * Math.min(1, Math.min(b.w, b.d) / Math.max(b.w, b.d) + 0.35);
  const order = [...L.buildings].sort((a, b) => score(b) - score(a) || a.x - b.x || a.z - b.z);
  for (const m of set) {
    let b = null;
    for (const apart of APART) {
      b = order.find((q) => !q.monument && fit(q, m) && L.monuments.every((o) => Math.hypot(o.x - q.x, o.z - q.z) >= apart));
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
