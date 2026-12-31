// TURBO TAPES: the record and car-radio shop on the corner. The building
// the rest of the new DOWNTOWN is measured by (in review).
import { Kit, assemble, PLAIN } from "./kit.js";
import { C } from "./art.js";
import { sides, band, parapet, deck, window, fireStairs, tank, hut, unit, vent, skylight, IRON, TRIM, STONE as stone, BRICKS as brick, ROOF as tar } from "./parts.js";

export const RECORDS = { w: 9.975, d: 8.535, h: 13.5, storeys: 4 };
const BR = "#a94833", BD = "#87392a", SHOP = C.deep, ROOF = "#4a4650";
const GF = 4.05, FH = 3.05; // the shop, the floors above it

function build(k, { w: W, d: D, h: H }) {
  const X = W / 2, Z = D / 2, F = sides(RECORDS);
  // Walls. (The two the camera never sees: only for their shadow and what
  // shows through a hole.)
  k.wall("z", -X, X, GF, H, Z, BR, { ...brick, foot: 0.5, dark: 0.7 }), k.wall("x", -Z, Z, GF, H, X, BR, { ...brick, foot: 0.5, dark: 0.7 });
  k.wall("z", -X, X, 0, GF, Z, SHOP, { ...stone, head: 1 }), k.wall("x", -Z, -Z + 4.1, 0, GF, X, SHOP, { ...stone, head: 1 }), k.wall("x", -Z + 4.1, Z, 0, GF, X, BR, { ...brick, foot: 2 });
  k.wall("Z", -X, X, 0, H, -Z, BD, { ...brick, foot: 0, head: 0 }), k.wall("X", -Z, Z, 0, H, -X, BD, { ...brick, foot: 0, head: 0 });

  // --- shop: windows, door, sign, awning round the corner
  const at = Z + 0.02, side = X + 0.02;
  k.art("shopA", 3.35, 2.75, -2.75, 1.5, at, "z", SHOP, { glow: 1.25 }), k.art("shopB", 3.35, 2.75, 2.7, 1.5, at, "z", SHOP, { glow: 1.25 }), k.art("door", 1.45, 2.75, 0, 1.4, at, "z", SHOP, { glow: 1.1 });
  k.art("shopA", 3.1, 2.75, -Z + 2.15, 1.5, side, "x", SHOP, { glow: 1.25 });
  for (const x of [-X + 0.24, -0.92, 0.92, X - 0.24]) k.box(0.36, 3.05, 0.16, x, 0, Z + 0.06, "#2c5560", stone);
  for (const z of [Z - 0.24, Z - 4.0]) k.box(0.16, 3.05, 0.36, X + 0.06, 0, z, "#2c5560", stone);
  k.box(1.7, 0.16, 0.5, 0, 0, Z + 0.25, "#9a948c", stone);
  k.box(W + 0.2, 1.02, 0.26, 0.05, 3.02, Z + 0.1, SHOP, { faces: "xy", ...stone }), k.art("sign", 7.75, 0.98, 0, 3.53, Z + 0.235, "z", SHOP, { glow: 0.8 });
  for (const s of [-1, 1]) k.quad([[s * 4.45 - 0.62, 3.02, Z + 0.235], [s * 4.45 + 0.62, 3.02, Z + 0.235], [s * 4.45 + 0.62, 4.04, Z + 0.235], [s * 4.45 - 0.62, 4.04, Z + 0.235]], SHOP, stone);
  k.box(0.26, 1.02, 4.1, X + 0.1, 3.02, Z - 2.05, SHOP, { faces: "y", ...stone }), k.art("sign2", 4.1, 1.0, -Z + 2.05, 3.53, X + 0.235, "x", SHOP, { glow: 0.8, crop: [0, 0, 0.62, 1] });
  const slope = (p, u, o) => k.quad(p, C.red, { rect: "awning", rough: 0.9, crop: u, ...o }), val = (p, u) => k.quad(p, C.red, { rect: "valance", rough: 0.9, crop: u });
  const ya = 3.02, yb = 2.42, out = 1.05, zi = Z + 0.22, zo = Z + out, xi = X + 0.22, xo = X + out, x0 = -X + 0.1, z0 = Z - 4.0;
  slope([[x0, yb, zo], [xo, yb, zo], [xi, ya, zi], [x0, ya, zi]], [0, 0, 1, 1]), slope([[xo, yb, zo], [xo, yb, z0], [xi, ya, z0], [xi, ya, zi]], [0, 0, 0.5, 1]);
  val([[x0, yb - 0.32, zo], [xo, yb - 0.32, zo], [xo, yb, zo], [x0, yb, zo]], [0, 0, 1, 1]), val([[xo, yb - 0.32, zo], [xo, yb - 0.32, z0], [xo, yb, z0], [xo, yb, zo]], [0, 0, 0.5, 1]);
  // The rest of the side: painted brick, posters, the delivery door.
  k.art("tagA", 2.9, 1.45, -0.55 + 1.35, 1.5, side, "x", BR, { ...brick }), k.art("steelDoor", 1.25, 2.45, Z - 1.25, 1.24, side, "x", BR, brick), k.art("posters", 1.9, 1.15, 0.95, 2.95, side, "x", BR, brick);
  k.box(0.5, 0.1, 1.5, X + 0.25, 2.62, -Z + 1.25, IRON, { rough: 0.6 }), k.box(0.34, 0.16, 0.34, X + 0.2, 3.1, -Z + 1.25, C.mustard, { rough: 0.5 });

  // --- upper floors
  band(k, RECORDS, GF, 0.3, 0.34, "belt");
  for (const x of [-X + 0.25, -1.62, 1.62, X - 0.25]) k.box(0.46, H - GF - 0.9, 0.13, x, GF + 0.3, Z + 0.05, BD, brick);
  for (const z of [Z - 0.25, -Z + 2.15, -Z + 0.25]) k.box(0.13, H - GF - 0.9, 0.46, X + 0.05, GF + 0.3, z, BD, brick);
  const FRONT = [["sashCurtain", "sashLit", "sashUnit"], ["sashLit", "sashBlind", "sash"], ["archLit", "arch", "archCurtain"]], SIDE = ["sashPlant", "sash", "archBlind"];
  FRONT.forEach((row, f) => row.forEach((r, i) => window(k, F.z, r, (i - 1) * 3.2, GF + 0.62 + f * FH, brick, { colour: BR })));
  SIDE.forEach((r, f) => window(k, F.x, r, Z - 1.2, GF + 0.62 + f * FH, brick, { colour: BR }));
  k.art("mural", 5.75, 7.84, -0.95, GF + 0.42 + 3.92, side, "x", BR, { ...brick, glow: 1 });
  // Lamps over the mural.
  for (const z of [2.9, 0.95, -1.0]) k.on(X, z, () => { k.box(0.6, 0.07, 0.07, X + 0.3, 12.62, z, IRON, { faces: "zy" }), k.tube(0.24, 0.24, X + 0.6, 12.42, z, C.mustard, { top: 0.1, seg: 6, rough: 0.5 }); });
  // Fire stairs down the left bay.
  k.on(-3.2, Z, () => fireStairs(k, F.z, -3.2, GF + 0.42, FH, 3));
  // The tall sign at the corner.
  k.on(X - 0.1, Z - 0.1, () => { k.box(1.12, 4.0, 0.26, X + 0.86, 6.3, Z + 0.24, IRON, { faces: "xyX" }), k.art("blade", 1.12, 4.0, X + 0.86, 8.3, Z + 0.375, "z", IRON, { glow: 1.1 }); for (const y of [6.9, 9.6]) k.box(0.4, 0.1, 0.1, X + 0.2, y, Z + 0.24, IRON); });
  // Rain pipe.
  k.box(0.13, H - 0.8, 0.13, X + 0.09, 0, -Z + 2.62, "#5c6068", { faces: "xz", rough: 0.6 });

  // --- cornice, parapet
  const T = H - 0.02;
  band(k, RECORDS, H - 0.72, 0.74, 0.42, "cornice"), k.box(W + 1.1, 0.16, 0.62, 0.05, T, Z + 0.28, TRIM, stone), k.box(0.62, 0.16, D + 0.3, X + 0.28, T, -0.1, TRIM, stone);
  parapet(k, RECORDS, T, 0.62, BD, brick);
  // The front steps up in the middle, with a record for a badge.
  k.on(0, Z - 0.2, () => { k.box(3.5, 0.95, 0.42, 0, T + 0.5, Z - 0.1, BD, { ...brick, faces: "xyzXZ" }), k.box(3.8, 0.17, 0.62, 0, T + 1.45, Z - 0.1, TRIM, { ...stone, faces: "xyzXZ" }); disc(k, 0, T + 0.98, Z + 0.13, 0.62, IRON), disc(k, 0, T + 0.98, Z + 0.16, 0.24, C.mustard), disc(k, 0, T + 0.98, Z + 0.18, 0.06, C.cream); });

  // --- roof
  const Y = T + 0.04;
  deck(k, RECORDS, Y, ROOF);
  k.art("roofArt", 5.0, 2.6, 0.9, 2.25, Y + 0.03, "y", ROOF, tar), k.art("patch", 4.6, 2.5, -2.3, 1.2, Y + 0.02, "y", ROOF, tar);
  tank(k, -2.75, Y, -2.05), hut(k, 2.95, Y, -2.55, "#c99b62"), skylight(k, 0.05, Y, -2.35), unit(k, -3.55, Y, 1.0), unit(k, -3.55, Y, 2.55);
  k.on(-2.2, 0.35, () => { k.box(0.42, 0.42, 1.9, -2.3, Y + 0.15, 0.4, "#8f9590", { rough: 0.5, metal: 0.2 }), k.box(1.0, 0.42, 0.42, -2.75, Y + 0.15, 1.1, "#8f9590", { rough: 0.5, metal: 0.2 }); });
  k.on(2, -0.5, () => (vent(k, 1.6, Y, -0.6), vent(k, 2.3, Y, -0.5)));
  // Somewhere to sit up here: crates, a cooler.
  k.on(3.7, 0.2, () => { k.box(0.6, 0.45, 0.6, 3.75, Y, 0.35, "#a87445", { turn: 0.3 }), k.box(0.75, 0.45, 0.45, 3.6, Y, -0.55, C.red, { turn: -0.2, rough: 0.5 }), k.box(0.77, 0.1, 0.47, 3.6, Y + 0.45, -0.55, C.cream, { turn: -0.2, rough: 0.5 }); });
}
function disc(k, x, y, z, r, colour, n = 14) { k.poly(Array.from({ length: n }, (_, i) => [x + Math.cos((i / n) * Math.PI * 2) * r, y + Math.sin((i / n) * Math.PI * 2) * r, z]), [0, 0, 1], colour, { kind: PLAIN, rough: 0.5 }); }
export function recordsGeometry(fine, cells) {
  const k = new Kit(fine);
  build(k, RECORDS);
  return assemble(k, RECORDS, cells);
}
