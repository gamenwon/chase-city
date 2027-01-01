// The ordinary buildings of the new DOWNTOWN, made from the city's own list:
// place, size, height, street sides and shop are the city's; this file only
// decides what they wear. The same building always wears the same.
import { Kit, assemble, BRICK } from "./kit.js";
import { C } from "./art.js";
import { sides, on, pic, point, band, parapet, deck, window, awning, fireStairs, balcony, tank, hut, unit, vent, skylight, IRON, TRIM, STONE, BRICKS, ROOF } from "./parts.js";

const dice = (s) => () => ((s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0) / 4294967296);
const GF = 4.05;
// wall, its darker piers, shop front, roof, cloth
const WEAR = [
  { wall: "#b5842f", pier: "#8f6521", shop: "#3a2a24", roof: "#6e5a46", cloth: [C.orange, C.cream], as: BRICKS, windows: "sash" },
  { wall: "#2f7f7a", pier: "#22605d", shop: "#2a2730", roof: "#3f5a5a", cloth: [C.mustard, "#d99421"], as: STONE, windows: "steel", balconies: true, mural: "skater" },
  { wall: "#ddc79c", pier: "#c4a876", shop: "#7e2a22", roof: "#8d8270", cloth: [C.teal, C.cream], as: STONE, windows: "steel", mural: "racer", stripes: [C.red, C.mustard] },
  { wall: "#8a4a38", pier: "#6c3729", shop: "#26343c", roof: "#48444d", cloth: [C.red, C.cream], as: BRICKS, windows: "arch", mural: "piston" },
  { wall: "#54697a", pier: "#405261", shop: "#b8522c", roof: "#59616b", cloth: [C.deep, C.cream], as: BRICKS, windows: "sash", mural: "phones" },
  { wall: "#c9603f", pier: "#a54a2f", shop: C.deep, roof: "#7a4a3a", cloth: [C.cream, "#d9c08c"], as: STONE, windows: "sash", balconies: true, mural: "piston" },
];
const FRONTS = { diner: "shopC", cafe: "shopC", bottles: "shopC", market: "shopD", goods: "shopD", fruit: "shopE", flower: "shopE", electric: "shopB" };

// b: a building of the layout; wear: 0..5, or by its place; type: what its
// shop sells (world/brands.js).
export function ordinaryKit(b, { wear = null, type = "goods", fine = true, cover = {}, paint: turnOf = null } = {}) {
  const k = new Kit(fine), seed = Math.abs(Math.round(b.x * 7 + b.z * 13 + b.h * 3)), R = dice(seed * 97 + 11), W = WEAR[(wear ?? seed) % WEAR.length], { w, d, h: H } = b, X = w / 2, Z = d / 2, F = sides(b), wall = { ...W.as, rough: 0.9 };
  const street = b.street || [true, false, true, false], shown = [[F.z, street[0]], [F.x, street[2]]], floors = Math.max(1, Math.round((H - GF - 0.5) / 3.05)), FH = (H - GF - 0.45) / floors, s = Math.min(1, (FH - 0.62) / 2.3), low = floors === 1;
  const corner = street[0] && street[2], brand = `shop:${b.brand || "books"}`, front = FRONTS[type] || "shopD";
  k.wall("Z", -X, X, 0, H, -Z, W.pier, { ...wall, foot: 0, head: 0 }), k.wall("X", -Z, Z, 0, H, -X, W.pier, { ...wall, foot: 0, head: 0 });

  for (const [f, open] of shown) {
    // (Nothing behind the wall of a neighbour.)
    const L = f.span / 2, hid = cover[f.face] || 0;
    if (hid >= H - 0.5) { k.wall(f.face, -L, L, 0, H, f.at, W.wall, { ...wall, foot: 0 }); continue; }
    k.wall(f.face, -L, L, GF, H, f.at, W.wall, { ...wall, foot: 0.5, dark: 0.7 });
    k.wall(f.face, -L, L, 0, GF, f.at, open ? W.shop : W.wall, { ...(open ? STONE : wall), head: 1 });
    // --- street level
    if (open) {
      const door = 1.4, room = f.span - 0.9 - door - 0.5, n = Math.max(1, Math.round(room / 3)), each = room / n, left = f.face === "x";
      const du = left ? L - 0.45 - door / 2 : -L + 0.45 + door / 2;
      pic(k, f, "door", door, 2.7, du, 0.05, W.shop, { glow: 1.1 });
      for (let i = 0; i < n; i++) { const u = (left ? -L + 0.45 : -L + 0.95 + door) + each * (i + 0.5); pic(k, f, front, each - 0.24, 2.7, u, 0.12, W.shop, { glow: 1.25 }); on(k, f, 0.2, 2.95, 0.12, u - each / 2, 0, 0, W.pier, STONE); }
      for (const q of [-1, 1]) on(k, f, 0.34, 3.0, 0.16, q * (L - 0.2), 0, 0, W.pier, STONE);
      on(k, f, f.span + 0.1, 1.0, 0.22, 0, 3.02, 0, W.shop, STONE);
      const sw = Math.min(f.span - 1.2, 5.2);
      pic(k, f, brand, sw, 0.9, 0, 3.07, W.shop, { glow: 0.9, out: 0.24 });
      if (seed % 5 !== 2 || !low) awning(k, f, -L + 0.35, L - 0.35, 3.02, { a: W.cloth[0], b: W.cloth[1] });
    } else if (f.span > 3 && !hid) {
      pic(k, f, ["tagA", "tagB", "tagD"][seed % 3], 2.3, seed % 3 === 2 ? 1.6 : 1.3, -L * 0.35, 0.7, W.wall, wall), pic(k, f, "steelDoor", 1.2, 2.35, L * 0.55, 0.04, W.wall, wall);
    }
    // --- above: windows, or a painted wall
    const y0 = GF + 0.5, n = Math.max(1, Math.round(f.span / 3.2)), gap = f.span / n, tall = floors * FH - 0.9;
    let painted = null;
    if (W.mural && !hid && f.face === "x" && (!low || W.mural === "racer") && f.span > 5) {
      const size = { skater: [3.6, 4.92], racer: [6.1, 3.41], phones: [2.9, 2.9], piston: [2.65, 4.7] }[W.mural], q = Math.min(1, tall / size[1], (f.span - 0.6) / size[0]), mw = size[0] * q, mh = size[1] * q, u = W.mural === "racer" ? 0 : -L + 0.5 + mw / 2;
      pic(k, f, W.mural, mw, mh, u, y0 + Math.max(0, (tall - mh) * 0.55), W.wall, wall), (painted = [u - mw / 2 - 0.7, u + mw / 2 + 0.7]);
    }
    const kinds = { sash: ["sash", "sashLit", "sashBlind", "sash", "sashCurtain", "sashLit", "sashUnit", "sashPlant"], arch: ["arch", "archLit", "archBlind", "archCurtain"], steel: ["steel", "steelLit", "steel", "steelLit", "steelBroken"] }[W.windows];
    for (let fl = 0; fl < floors; fl++) for (let i = 0; i < n; i++) {
      const u = (i - (n - 1) / 2) * gap, y = y0 + fl * FH, r = kinds[(R() * kinds.length) | 0];
      if (y < hid || (painted && u > painted[0] && u < painted[1])) continue;
      window(k, f, r, u, y, wall, { s, colour: W.wall });
      if (W.balconies && f.face === "z" && fl > 0 && i % 2 === seed % 2) balcony(k, f, u, y - 0.32, 2.2, W.pier);
    }
    if (W.as.kind === BRICK && n > 1 && !hid) for (let i = 0; i <= n; i++) { const u = (i - n / 2) * gap * (i === 0 || i === n ? 1 - 0.5 / f.span : 1); if (!painted || u < painted[0] || u > painted[1]) on(k, f, 0.44, H - GF - 0.9, 0.12, u, GF + 0.3, 0, W.pier, BRICKS); }
    if (W.stripes) W.stripes.forEach((c, i) => on(k, f, f.span + 0.1, 0.2, 0.05, 0, H - 1.1 - i * 0.28, 0, c, STONE));
  }
  if (W.windows === "sash" && !low && street[0] && seed % 2) fireStairs(k, F.z, (Math.round(w / 3.2) - 1) * -0.5 * (w / Math.round(w / 3.2)), GF + 0.42, FH, floors);
  // The shop's name down the corner, read upwards.
  if (corner && !low) {
    const h = Math.min(4.6, H - GF - 2), y = GF + 1;
    k.on(X - 0.1, Z - 0.1, () => { k.box(0.95, h, 0.22, X + 0.75, y, Z + 0.24, IRON, { faces: "xyX" }), k.quad([[X + 0.275, y, Z + 0.36], [X + 1.225, y, Z + 0.36], [X + 1.225, y + h, Z + 0.36], [X + 0.275, y + h, Z + 0.36]], IRON, { rect: brand, spin: true, glow: 1 }); for (const q of [0.5, h - 0.6]) k.box(0.4, 0.1, 0.1, X + 0.15, y + q, Z + 0.24, IRON); });
  }

  // --- top
  if (corner || street[0] || street[2]) band(k, b, GF, 0.26, 0.24, "belt");
  const plain = W.as !== BRICKS || low, T = H - 0.02, Y = T + 0.04;
  plain ? band(k, b, H - 0.42, 0.44, 0.2, null, TRIM) : band(k, b, H - 0.66, 0.68, 0.36, "cornice");
  parapet(k, b, T, plain ? 0.5 : 0.6, W.wall, wall), deck(k, b, Y, W.roof);
  // Where the front steps up.
  if (seed % 3 === 0 && street[0]) k.box(w * 0.42, 0.75, 0.4, 0, T + 0.5, Z - 0.12, W.wall, { ...wall, faces: "xyzXZ" }), k.box(w * 0.42 + 0.25, 0.16, 0.6, 0, T + 1.22, Z - 0.12, TRIM, { ...STONE, faces: "xyzXZ" });

  // --- roof. The middle stays free for the shop's own figure, which the
  // game puts there (and lets cars knock off).
  const spots = [[-X + 1.7, -Z + 1.6], [X - 1.8, -Z + 1.7], [-X + 1.3, Z - 1.5], [X - 1.3, Z - 1.5]].filter(([x, z], i) => i < 2 || (w > 7 && d > 6)), big = w > 7 && d > 5.5;
  // Paint up there: the camera sees more roof than wall.
  const free = big && !b.sculpture && !b.billboard, paint = [["racer", 5.0, 2.8], ["phones", 2.7, 2.7], ["tagA", 4.4, 2.2], ["tagB", 4.2, 2.1], ["tagD", 3.6, 2.5]][(turnOf ?? seed >> 2) % 5];
  if (free) { const q = Math.min(1, (w - 2.4) / paint[1], (d - 3.4) / paint[2]); k.art(paint[0], paint[1] * q, paint[2] * q, 0, 0.75, Y + 0.02, "y", W.roof, ROOF); }
  else if (big && seed % 2) k.art("patch", Math.min(4.6, w - 2), Math.min(2.5, d - 2.2), -0.6, 0.3, Y + 0.02, "y", W.roof, ROOF);
  if (b.sculpture) k.box(1.9, 0.4, 1.9, 0, Y, 0, IRON), k.box(0.5, 1.0, 0.5, 0, Y + 0.4, 0, IRON);
  else if (big && seed % 2 && !free) skylight(k, 0.2, Y, -0.6);
  const order = b.billboard ? ["vent", "vent", "unit", "vent"] : big ? (floors > 1 ? [seed % 3 ? "hut" : "tank", "unit", "unit", "vent"] : ["unit", "unit", "vent", "vent"]) : ["unit", "vent"];
  const turn = seed % 2 && big ? 1 : 0;
  spots.forEach((q, i) => { const [x, z] = spots[i < 2 && turn ? 1 - i : i], what = order[i]; what === "hut" ? hut(k, x, Y, z, W.wall, seed % 2 ? "tagC" : "tagD") : what === "tank" ? tank(k, x, Y, z, W.cloth[0]) : what === "unit" ? unit(k, x, Y, z) : (k.on(x, z, () => (vent(k, x, Y, z), vent(k, x + 0.5, Y, z + 0.15)))); void q; });
  // A board on the roof where the city has one.
  if (b.billboard && !b.sculpture) {
    const f = street[0] ? F.z : F.x, L = Math.min(f.span - 1.2, 6.4), h = L / 5.6 + 0.4, back = -1.1;
    on(k, f, L + 0.3, h + 0.3, 0.18, 0, Y + 1.0, back, IRON), pic(k, f, brand, L, h, 0, Y + 1.15, IRON, { glow: 0.9, out: back + 0.2 });
    for (const u of [-L / 3, 0, L / 3]) on(k, f, 0.12, 1.0, 0.12, u, Y, back, IRON, { faces: "xz" }), k.quad([point(f, u - 0.05, Y, back - 1.2), point(f, u + 0.05, Y, back - 1.2), point(f, u + 0.05, Y + h + 0.8, back), point(f, u - 0.05, Y + h + 0.8, back)], IRON, {});
  }
  // On a hill street: a stone base down to the ground.
  if (b.baseY) k.box(w - 0.02, 0.4 + b.baseY, d - 0.02, 0, -0.4 - b.baseY, 0, "#8f8a80", STONE);
  return k;
}
// How high neighbours standing wall to wall reach up its two sides.
export function covered(b, all) {
  const at = (x, z) => Math.max(0, ...all.filter((q) => q !== b && Math.abs(q.x - x) < q.w / 2 && Math.abs(q.z - z) < q.d / 2).map((q) => q.h + (q.baseY || 0) - (b.baseY || 0)));
  return { z: at(b.x, b.z + b.d / 2 + 0.6), x: at(b.x + b.w / 2 + 0.6, b.z) };
}
export const ordinaryGeometry = (b, o) => assemble(ordinaryKit(b, o), b);
