// BOSS (approved): the special police unit's siege
// vehicle, a stubby toy of one: a cube of armour with its edges cut off, on
// two thick side pods that hide the tracks. The whole cube turns; one heavy
// launch tube comes out of a shield on its front. All matt black, no windows.
// CHASE CITY's own design and its own emblem (a horned beetle on a shield):
// no real vehicle, army, police force or model kit.
// Metres, front is -z, tracks on y = 0. Visual only: no weapon rules here.
import * as THREE from "three";
import { Sculpture, meshField, rmax, rmin, sdBox, mix, projector, strip, cut, softBox, plate, lathe, tube, ball, at } from "../sculpt.js";
import { BLACK, WELL, CHROME, STEEL, S as SHINY, V3, prof, sect, plan, plane, solid, run, swellRound, flat, box, M } from "../planes.js";
import { loopOf, outlineOf } from "../track.js";

// Matt black all over (asked for): no clear coat, no polished metal.
const S = { ...SHINY, satin: [0.86, 0, 0, 0], kit: [0.92, 0, 0, 0], steel: [0.7, 0.35, 0, 0], chrome: [0.6, 0.5, 0, 0] };
const PAINT = [0.84, 0, 0, 0], MATT = [0.94, 0, 0, 0], COAL = 0x2a2b2f, INK = 0x121215, GUN = 0x74777e, IRON = 0x2b2c31, RED = 0xd8231c, GLOW = [0.2, 0, 1, 0.75], TRACKS = [0.55, 0.45, 0, 0];
const TRACK = { x: 1.13, width: 0.56 };
// The track runs round these (z, y, radius): sprocket, end rollers, idler.
const LOOP = [[-1.06, 0.62, 0.31], [-0.72, 0.35, 0.3], [0.72, 0.35, 0.3], [1.06, 0.62, 0.31]];
const ROLLERS = [{ z: -1.06, y: 0.62, r: 0.31, kind: "sprocket" }, { z: -0.72, y: 0.35, r: 0.3 }, { z: -0.24, y: 0.29, r: 0.235 }, { z: 0.24, y: 0.29, r: 0.235 }, { z: 0.72, y: 0.35, r: 0.3 }, { z: 1.06, y: 0.62, r: 0.31, kind: "idler" }];

// --------------------------------------------- the pods and what joins them
const pod = solid(0.03,
  prof(-1.14, 0.3, -1.24, 0.42), prof(-1.24, 0.42, -1.24, 1.0), prof(-1.24, 1.0, -1.06, 1.25), prof(-1.06, 1.25, 1.3, 1.25), prof(1.3, 1.25, 1.5, 1.02), prof(1.5, 1.02, 1.5, 0.52), prof(1.5, 0.52, 1.34, 0.3),
  plane([0, -1, 0], [0, 0.3, 0]), sect(1.42, 0.3, 1.58, 0.5), sect(1.58, 0.5, 1.58, 0.98), sect(1.58, 0.98, 1.38, 1.25), plan(-1.24, 1.34, -1.0, 1.58), plan(1.42, 1.58, 1.5, 1.49));
const tub = solid(0.03,
  prof(-1.0, 0.24, -1.2, 0.44), prof(-1.2, 0.44, -1.2, 1.25), prof(1.4, 1.25, 1.4, 0.6), prof(1.4, 0.6, 1.02, 0.24),
  plane([0, -1, 0], [0, 0.24, 0]), plane([0, 1, 0], [0, 1.25, 0]), plane([1, 0, 0], [0.84, 0, 0]));
const channel = (x, y, z) => sdBox(x, y, z, TRACK.x, 0.5, -0.4, 0.31, 0.52, 1.82, 0.02);
const TAIL = [0, 0.98, 1.44, 0.72, 0.14, 0.12, 0.02];
const under = (x, y, z) => rmax(rmin(rmax(pod(x, y, z), -channel(x, y, z), 0.008), tub(x, y, z), 0.01), -sdBox(x, y, z, ...TAIL), 0.008);

// --------------------------------------------------- the cube, which turns
const PIVOT = [0, 1.3, 0], TILT = [0, 2.2, -1.2]; // (what it turns on; the tube's hinge)
const cube = solid(0.03,
  prof(-1.2, 1.3, -1.42, 1.54), prof(-1.42, 1.54, -1.42, 2.56), prof(-1.42, 2.56, -1.04, 2.96), prof(-1.04, 2.96, 1.16, 2.96), prof(1.16, 2.96, 1.5, 2.6), prof(1.5, 2.6, 1.5, 1.52), prof(1.5, 1.52, 1.32, 1.3),
  plane([0, -1, 0], [0, 1.3, 0]), sect(1.36, 1.3, 1.52, 1.5), sect(1.52, 1.5, 1.52, 2.54), sect(1.52, 2.54, 1.12, 2.96), plan(-1.42, 1.0, -1.0, 1.52), plan(1.16, 1.52, 1.5, 1.14));
// The shield round the tube: a thick block down the front that runs back
// over the roof as a low spine.
const shield = solid(0.03,
  prof(-1.4, 1.62, -1.62, 1.84), prof(-1.62, 1.84, -1.62, 2.56), prof(-1.62, 2.56, -1.06, 3.1), prof(-1.06, 3.1, -0.2, 3.1), prof(-0.2, 3.1, 0.02, 2.9), plane([0, -1, 0], [0, 1.62, 0]),
  plane([1, 0, 0], [0.54, 0, 0]), plan(-1.62, 0.42, -1.46, 0.54), sect(0.54, 2.92, 0.4, 3.1));
const CARVE = [
  [0, TILT[1], -1.6, 0.35, 0.34, 0.4, 0.04], // the tube's opening
  [0, 2.06, 1.55, 0.66, 0.36, 0.13, 0.02], // the vent behind
];
const body = (x, y, z) => rmin(cube(x, y, z), shield(x, y, z), 0.012);
const full = (x, y, z) => { let d = body(x, y, z); for (const b of CARVE) d = rmax(d, -sdBox(x, y, z, ...b), 0.008); return d; };
const both = (x, y, z) => Math.min(under(x, y, z), full(x, y, z));
const D = projector(body, [2.6, 0, 0], [0, 0, 1], [0, 1, 0], [-1, 0, 0]);
const F = projector(body, [0, 0, -3], [1, 0, 0], [0, 1, 0], [0, 0, 1]);
const P = projector(pod, [2.6, 0, 0], [0, 0, 1], [0, 1, 0], [-1, 0, 0]);
const darkIn = (list, more) => (sx, y, z) => { const x = Math.abs(sx); let d = more ? more(x, y, z) : 9; for (const b of list) d = Math.min(d, sdBox(x, y, z, ...b) - 0.005); return d; };
const skinOf = (f, b, inner) => {
  const [inside, outside] = cut(meshField(f, { cell: [0.0135, 0.0135, 0.0135], ...b }), inner);
  return new Sculpture().add(inside, WELL, S.well).add(outside, "paint", PAINT).geometry();
};

// ----------------------------------------------------------------- pieces
const hex = (r, turn = 0) => [0, 1, 2, 3, 4, 5].map((i) => [Math.cos((i * Math.PI) / 3 + turn) * r, Math.sin((i * Math.PI) / 3 + turn) * r]);
const bolt = (r = 0.022, h = 0.014) => lathe([[r, 0], [r * 0.8, h], [0.001, h]], 6, "z"); // (towards +z)
// The unit's emblem: a horned beetle in its armour, on a six-sided shield.
// put(outline, lift, colour, surface) lays one outline on what carries it.
const SHIELD = [[0, 1], [0.86, 0.66], [0.86, -0.3], [0, -1.08], [-0.86, -0.3], [-0.86, 0.66]];
const HORN = [[-0.065, 0.24], [0.065, 0.24], [0.06, 0.42], [0.3, 0.56], [0.27, 0.74], [0.21, 0.61], [0, 0.52], [-0.21, 0.61], [-0.27, 0.74], [-0.3, 0.56], [-0.06, 0.42]];
const COLLAR = [[-0.2, 0.25], [0.2, 0.25], [0.35, 0.03], [-0.35, 0.03]], WING = [[0.03, -0.02], [0.37, -0.02], [0.42, -0.28], [0.27, -0.6], [0.03, -0.76]];
const LEGS = [[[0.36, 0.04], [0.5, 0.2], [0.62, 0.16], [0.63, 0.23], [0.48, 0.28], [0.3, 0.12]], [[0.42, -0.2], [0.63, -0.14], [0.64, -0.21], [0.43, -0.28]], [[0.38, -0.42], [0.56, -0.5], [0.53, -0.56], [0.33, -0.49]]];
function emblem(put) {
  const flip = (l) => l.map(([a, b]) => [-a, b]).reverse(), k = (l, q) => l.map(([a, b]) => [a * q, b * q]);
  put(SHIELD, 0.006, GUN, S.steel), put(k(SHIELD, 0.88), 0.01, INK, PAINT);
  for (const l of [HORN, WING, flip(WING), ...LEGS, ...LEGS.map(flip)]) put(l, 0.014, GUN, S.steel);
  put(COLLAR, 0.016, GUN, S.steel);
}
// The number 09 in plain bars, readable from either side.
const BARS = { 0: [[0, 0.5, 1, 0], [0, -0.5, 1, 0], [-0.5, 0, 0, 1], [0.5, 0, 0, 1]], 9: [[0, 0.5, 1, 0], [0, 0, 1, 0], [0, -0.5, 1, 0], [0.5, 0, 0, 1], [-0.5, 0.25, 0, 0.5]] };
const number = (text, h, t, put) => [...text].forEach((c, i) => BARS[c].forEach(([a, b, w, l]) => put((i - (text.length - 1) / 2) * h * 0.86 + a * h * 0.52, b * h, w * h * 0.52 + t, l * h + t)));
const pipe = (pts, r, n = 16, seg = 8) => tube(pts.map((p) => V3(...p)), r, seg, n);

function roller({ r, kind }) {
  const s = new Sculpture(), h = TRACK.width / 2, on = (l) => l.map(([a, b]) => [a * r, b * h]);
  if (kind === "sprocket") {
    s.add(lathe(on([[0.001, 0.62], [0.3, 0.62], [0.34, 0.5], [0.72, 0.46], [0.86, 0.5], [0.86, -0.5], [0.5, -0.6], [0.001, -0.6]]), 24), IRON, S.steel);
    for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2; s.add(at(plate([[-0.055, 0.8], [0.055, 0.8], [0.025, 0.99], [-0.025, 0.99]].map(([z, y]) => [z * r * 1.6, y * r]), 0.05, "x", 0.006), h * 0.42, 0, 0, a), STEEL, S.steel); }
  } else {
    s.add(lathe(on([[0.62, 0.7], [0.7, 0.86], [0.97, 0.86], [1, 0.76], [1, -0.76], [0.97, -0.86], [0.5, -0.8]]), 26), 0x1d1c20, S.rubber);
    s.add(lathe(on([[0.72, 0.84], [0.64, 0.84], [0.58, 0.55], [0.4, 0.5], [0.34, 0.74], [0.26, 0.8], [0.001, 0.8]]), 24), COAL, PAINT);
  }
  if (!kind) for (let i = 0; i < 6; i++) { const a = ((i + 0.5) / 6) * Math.PI * 2; s.add(at(at(bolt(0.026, 0.02), 0, 0, 0, 0, Math.PI / 2), h * (kind === "sprocket" ? 0.49 : 0.54), Math.cos(a) * r * 0.5, Math.sin(a) * r * 0.5), CHROME, S.chrome); }
  s.add(at(plate(hex(0.17 * r), 0.03, "x", 0.004), h * (kind === "sprocket" ? 0.66 : 0.84), 0, 0), GUN, S.steel);
  return s.geometry();
}
// One link, flat, its outside up (+y), as long as its share of the loop.
function link(long) {
  const s = new Sculpture(), w = TRACK.width;
  s.add(box(w, 0.045, long * 0.88, 0, -0.022, 0, 0.01), 0x3a3a3e, TRACKS);
  for (const e of [-1, 1]) s.add(at(plate([[-0.5, -0.3], [0.5, 0.05], [0.5, 0.42], [-0.5, 0.07]].map(([x, z]) => [x * w * 0.5 * -e, z * long]), 0.05, "y", 0.008), e * w * 0.25, 0.012, 0), 0x2c2c30, TRACKS);
  return s.geometry();
}


// ------------------------------------------------------------- the base
const lineOn = (s) => (proj, pts, w, c, f, lift = 0.006, opt = M) => s.add(strip(proj, run(pts, 0.05), w, { lift, round: lift * 0.4 }), c, f, opt);
function details() {
  const s = new Sculpture(), line = lineOn(s);
  // The pods: a raised slab, bolts, three slanting ribs.
  s.add(at(plate([[-0.98, 0.56], [-0.98, 0.94], [1.2, 0.94], [1.2, 0.56]], 0.05, "x", 0.016), 1.595, 0, 0), COAL, MATT, M);
  for (const z of [-0.86, -0.12, 0.62, 1.08]) for (const y of [0.63, 0.87]) s.add(at(at(bolt(0.028, 0.02), 0, 0, 0, 0, Math.PI / 2), 1.62, y, z), GUN, S.steel, M);
  for (let i = 0; i < 3; i++) s.add(at(softBox(0.05, 0.27, 0.075, 0.016), 1.63, 0.75, 0.13 + i * 0.13, 0.35), IRON, S.satin, M);
  line(P, [[-0.92, 1.1], [1.16, 1.1]], 0.02, WELL, S.well, 0.003);
  // Between them: a stepped plate, a round apron below, a hatch, tow hooks.
  s.add(at(plate([[-0.7, 0.72], [0.7, 0.72], [0.7, 1.06], [0.56, 1.2], [-0.56, 1.2], [-0.7, 1.06]], 0.2, "z", 0.03), 0, 0, -1.3), "paint", PAINT);
  s.add(at(plate([[-0.5, 0.78], [0.5, 0.78], [0.5, 1.03], [0.42, 1.12], [-0.42, 1.12], [-0.5, 1.03]], 0.06, "z", 0.016), 0, 0, -1.415), COAL, MATT);
  s.add(at(lathe([[0.001, -0.8], [0.24, -0.8], [0.26, -0.77], [0.26, 0.77], [0.24, 0.8], [0.001, 0.8]], 26), 0, 0.5, -1.14), IRON, S.satin);
  for (const x of [0.42]) for (const y of [0.84, 1.04]) s.add(at(at(bolt(0.026, 0.02), 0, 0, 0, Math.PI), x, y, -1.444), GUN, S.steel, M);
  s.add(at(at(lathe([[0.075, 0], [0.075, 0.025], [0.05, 0.035], [0.001, 0.035]], 18, "z"), 0, 0, 0, Math.PI), -0.18, 0.94, -1.44), GUN, S.steel);
  for (let i = 0; i < 3; i++) s.add(box(0.26, 0.022, 0.02, 0.16, 0.89 + i * 0.05, -1.45, 0.006), IRON, S.steel);
  s.add(at(new THREE.TorusGeometry(0.07, 0.022, 6, 14), 0.6, 0.62, -1.4), IRON, S.steel, M);
  // The ring the cube turns on.
  s.add(at(lathe([[1.28, 0], [1.28, 0.05], [1.2, 0.075], [0.001, 0.075]], 44).rotateZ(Math.PI / 2), 0, 1.24, 0), INK, S.kit);
  // The rear: lamps, a grille, a tow bar and the plate, two exhausts.
  for (const [x, c, f] of [[0.62, 0xe5101c, S.tail], [0.49, 0xff7a10, S.amber]]) s.add(box(0.1, 0.15, 0.04, x, 0.98, 1.35, 0.016), c, f, M);
  for (let i = 0; i < 4; i++) s.add(at(softBox(0.78, 0.026, 0.05, 0.007), 0, 0.895 + i * 0.056, 1.36, 0.4), IRON, S.satin);
  s.add(box(1.2, 0.2, 0.16, 0, 0.62, 1.42, 0.03), COAL, MATT), s.add(at(new THREE.TorusGeometry(0.07, 0.022, 6, 14), 0.42, 0.62, 1.52), IRON, S.steel, M);
  s.add(at(lathe([[0.075, -0.16], [0.09, -0.16], [0.092, 0.08], [0.08, 0.09], [0.072, 0.06], [0.07, -0.05], [0.001, -0.05]], 16, "z"), 1.1, 0.8, 1.56), GUN, S.steel, M);
  return s;
}
// ------------------------------------------------------------- the cube
function cubeDetails() {
  const s = new Sculpture(), line = lineOn(s), out = (g, x, y, z, w = "x") => at(w === "x" ? at(g, 0, 0, 0, 0, Math.PI / 2) : at(g, 0, 0, 0, Math.PI), x, y, z);
  // Flanks: tone on tone, the emblem ahead and the number behind; a row of
  // shutters between them; heavy bolts at the corners.
  for (const e of [1, -1]) {
    emblem((l, lift, c, f) => s.add(flat(l.map(([a, b]) => [a * 0.3 - 0.56, b * 0.3 + 2.06]), (a, b) => [e * (1.522 + lift), b, a], [e, 0, 0]), c, f));
    number("09", 0.42, 0.08, (u, v, w, h) => s.add(box(0.016, h, w, e * 1.524, 2.04 + v, 0.74 - e * u, 0.004), GUN, S.steel));
  }
  for (let i = 0; i < 5; i++) s.add(at(softBox(0.06, 0.1, 0.24, 0.02), 1.53, 1.74 + i * 0.155, 0.1, 0, 0, 0.35), COAL, MATT, M);
  for (const [y, z] of [[2.44, -0.88], [2.44, 1.06], [1.6, -0.88], [1.6, 1.06]]) s.add(out(bolt(0.036, 0.026), 1.52, y, z), GUN, S.steel, M);
  // Clamps over the long upper edges.
  for (const z of [-0.62, 0.42]) s.add(at(softBox(0.34, 0.06, 0.09, 0.02), 1.335, 2.765, z, 0, 0, -0.81), IRON, S.satin, M);
  // Slabs on the front's two cut corners.
  s.add(at(softBox(0.44, 0.74, 0.07, 0.025), 1.285, 2.02, -1.235, 0, -0.891), COAL, MATT, M);
  // The front's wings: a red slit under a lid, a hatch with two hinges, a
  // small pair of lamps low down.
  s.add(box(0.36, 0.16, 0.05, 0.77, 2.36, -1.42, 0.02), INK, S.kit, M), s.add(box(0.28, 0.07, 0.03, 0.77, 2.345, -1.445, 0.012), 0xff1a14, GLOW, M);
  s.add(at(softBox(0.42, 0.05, 0.12, 0.016), 0.77, 2.46, -1.45, 0.25), "paint", PAINT, M);
  s.add(box(0.36, 0.36, 0.05, 0.77, 2.02, -1.425, 0.022), COAL, MATT, M);
  for (const x of [0.66, 0.88]) for (const y of [1.9, 2.14]) s.add(out(bolt(0.024, 0.018), x, y, -1.448, "z"), GUN, S.steel, M);
  s.add(box(0.3, 0.12, 0.05, 0.77, 1.67, -1.42, 0.02), INK, S.kit, M), s.add(box(0.12, 0.07, 0.03, 0.7, 1.67, -1.445, 0.014), 0xfff0c8, S.lens, M), s.add(box(0.1, 0.07, 0.03, 0.84, 1.67, -1.445, 0.014), 0xff7a10, S.amber, M);
  // The shield: a bolted frame round the opening, bolts up its slope.
  s.add(strip(F, swellRound([[-0.35, 1.86], [0.35, 1.86], [0.35, 2.54], [-0.35, 2.54]], 0.03), 0.07, { closed: true, lift: 0.02, round: 0.008 }), IRON, S.satin);
  for (const y of [2.68, 2.92]) s.add(at(at(bolt(0.032, 0.024), 0, 0, 0, Math.PI), 0, 0, 0, 0.8).translate(0.36, y, -1.62 + (y - 2.56) * 1.037), GUN, S.steel, M);
  // The roof: a beacon's drum on the left, a hatch on the right, the emblem
  // for whoever looks from above, a rail round the back.
  for (const [x, z] of [[-0.86, -0.62], [0.86, 0.72]]) s.add(at(lathe([[0.25, 0], [0.25, 0.04], [0.2, 0.07], [0.001, 0.07]], 24).rotateZ(Math.PI / 2), x, 2.95, z), COAL, MATT);
  s.add(at(lathe([[0.32, 0], [0.32, 0.08], [0.27, 0.13], [0.001, 0.14]], 28).rotateZ(Math.PI / 2), 0.8, 2.95, -0.36), COAL, MATT), s.add(box(0.2, 0.035, 0.05, 0.8, 3.1, -0.36, 0.012), IRON, S.steel);
  for (const e of [-1, 1]) s.add(box(0.08, 0.07, 0.1, 0.8 + e * 0.12, 3.0, -0.02, 0.016), IRON, S.steel);
  emblem((l, lift, c, f) => s.add(flat(l.map(([a, b]) => [a * 0.42, b * 0.42]), (a, b) => [a - 0.1, 2.962 + lift, 0.6 - b], [0, 1, 0]), c, f));
  s.add(pipe([[-1.02, 2.92, 0.5], [-1.06, 3.1, 0.52], [-1.06, 3.12, 0.8], [-1.06, 3.12, 1.42], [-0.96, 3.12, 1.56], [0.96, 3.12, 1.56], [1.06, 3.12, 1.42], [1.06, 3.12, 1.2], [1.06, 3.1, 1.06], [1.02, 2.92, 1.04]], 0.035, 60, 8), IRON, S.satin);
  for (const x of [-0.5, 0.5]) s.add(pipe([[x, 2.8, 1.32], [x, 3.0, 1.5], [x, 3.12, 1.56]], 0.028, 6, 7), IRON, S.satin);
  // Behind: a deep vent.
  for (let i = 0; i < 7; i++) s.add(at(softBox(1.26, 0.045, 0.07, 0.01), 0, 1.77 + i * 0.096, 1.47, 0.5), IRON, S.kit);
  return s;
}
// The one launch tube, on its hinge at (0, 0, 0): a ball, a stepped sleeve,
// the barrel, a heavy muzzle with the missile's nose deep inside.
function launcher() {
  const s = new Sculpture(), F1 = (l, c, f, n = 36) => s.add(at(lathe(l, n, "z"), 0, 0, 0, Math.PI), c, f);
  s.add(at(ball(0.33, 24, 14), 0, 0, 0), INK, S.kit);
  F1([[0.001, 0.2], [0.33, 0.2], [0.33, 0.5], [0.31, 0.54], [0.285, 0.55]], COAL, MATT);
  F1([[0.285, 0.5], [0.275, 0.95], [0.3, 0.96], [0.305, 0.98], [0.305, 1.08], [0.3, 1.1], [0.25, 1.11]], "paint", PAINT);
  F1([[0.245, 1.05], [0.235, 1.4]], COAL, MATT);
  F1([[0.235, 1.38], [0.31, 1.4], [0.32, 1.43], [0.32, 1.62], [0.3, 1.66], [0.23, 1.66], [0.215, 1.63], [0.21, 1.4]], IRON, S.steel);
  F1([[0.212, 1.42], [0.001, 1.42]], WELL, S.well), F1([[0.15, 1.42], [0.15, 1.47], [0.13, 1.53], [0.08, 1.59], [0.001, 1.625]], GUN, S.steel, 26);
  // Two straps and a guide along the sleeve, muzzle ports.
  s.add(box(0.12, 0.07, 0.42, 0, 0.3, -0.74, 0.02), IRON, S.satin);
  for (const e of [-1, 1]) s.add(box(0.05, 0.12, 0.13, e * 0.31, 0, -1.03, 0.014), GUN, S.steel);
  for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; s.add(at(softBox(0.09, 0.02, 0.11, 0.008), Math.sin(a) * 0.318, Math.cos(a) * 0.318, -1.525, 0, 0, -a), INK, S.well); }
  return s;
}
// A beacon: a black drum with one lit window, which turns.
function beacon(color) {
  const s = new Sculpture(), wall = (r, from, to, y0, y1) => { const g = new THREE.CylinderGeometry(r, r, y1 - y0, 14, 1, true, from, to); g.deleteAttribute("uv"); return g.translate(0, (y0 + y1) / 2, 0); };
  s.add(at(lathe([[0.17, 0], [0.17, 0.09]], 20).rotateZ(Math.PI / 2), 0, 0, 0), COAL, MATT);
  s.add(wall(0.165, 0, Math.PI * 1.05, 0.08, 0.24), COAL, MATT), s.add(wall(0.155, Math.PI * 1.05, Math.PI * 0.95, 0.08, 0.24), color, [0.2, 0, 1, 1]);
  return s.add(at(lathe([[0.17, 0.23], [0.17, 0.29], [0.13, 0.34], [0.001, 0.34]], 20).rotateZ(Math.PI / 2), 0, 0, 0), COAL, MATT);
}
const glass = () => new Sculpture().add(flat([[-0.3, 1.0], [0.3, 1.0], [0.3, 1.02], [-0.3, 1.02]], (x, y) => [x, y, -1.3], [0, 0, -1]), 0xffffff, S.glass).geometry(); // (no windows: one hidden pane)

const LAMPS = { head: [0.72, 1.67, -1.47], tail: [0.62, 0.98, 1.38] };
const from = (g, [x, y, z]) => g.translate(-x, -y, -z), minus = (a, b) => a.map((v, i) => +(v - b[i]).toFixed(4));
export default {
  id: "boss",
  palette: { paint: 0x1c1d20, accent: COAL, rim: GUN, cap: 0x1c1d20 },
  age: 0,
  budget: { panels: [3600, 0.002], parts: [8500, 0.002], wheel: [560, 0.002], moving: [13000, 0.002], skin: [10000, 0.001], link: [130, 0.002] },
  tracked: true,
  // (Two cars to draw: the turning cube, and as its "kit" the base below.)
  bounds: {
    x: 1.6, y: [1.28, 3.12], z: [-1.68, 1.62], wheel: 0, beside: true, kit: { x: 1.66, y: [0, 1.29], z: [-1.6, 1.74] },
    apart: [{ x: 0.36, y: [1.8, 2.6], z: [-3.2, -1.64] }, { x: 1.4, y: [3.115, 3.6], z: [-2, 2] }], // (the tube; beacons and rail)
    swatches: { paint: [28, 29, 32, 0], coal: [42, 43, 47, 0], tread: [58, 58, 62, 0], gun: [116, 119, 126, 40], red: [255, 58, 34, 120], blue: [80, 150, 255, 120] },
  },
  high() {
    const wheels = ROLLERS.map((w) => ({ x: TRACK.x, y: w.y, z: w.z, r: w.r, geometry: roller(w) })), loop = loopOf(LOOP, 0.03);
    const skin = skinOf(full, { x1: 1.6, y0: 1.24, y1: 3.18, z0: -1.7, z1: 1.58 }, darkIn(CARVE));
    const shade = (g) => { const s = new Sculpture(); return s.parts.push(g), s.occlude(both).geometry(); };
    return {
      dense: new Sculpture().occlude(both).parts.concat(shade(skinOf(under, { x1: 1.66, y0: 0.18, y1: 1.32, z0: -1.4, z1: 1.58 }, darkIn([TAIL], (x, y, z) => channel(x, y, z) - 0.004)))),
      exact: details().occlude(both).geometry(), glass: glass(), wheels, lamps: LAMPS, plate: { rear: [0, 0.62, 1.505] },
      // Pieces with a middle of their own: name, what carries it, where.
      moving: [
        { name: "launcher", at: PIVOT, skin: from(shade(skin), PIVOT), geometry: from(cubeDetails().occlude(full).geometry(), PIVOT) },
        { name: "tube", on: "launcher", at: minus(TILT, PIVOT), geometry: launcher().geometry() },
        { name: "beaconR", on: "launcher", at: minus([0.86, 3.02, 0.72], PIVOT), geometry: beacon(0x2f7bff).geometry() },
        { name: "beaconL", on: "launcher", at: minus([-0.86, 3.02, -0.62], PIVOT), geometry: beacon(0xff1a14).geometry() },
      ],
      track: { x: TRACK.x, links: loop, geometry: link(loop.long) },
    };
  },
  low(fine) {
    const N = fine ? 24 : 8, side = flat(outlineOf(LOOP), (z, y) => [TRACK.x + TRACK.width / 2 - 0.012, y, z], [1, 0, 0]);
    const ahead = (l, color, n = N) => ({ mesh: at(at(lathe(l, n, "z"), 0, 0, 0, Math.PI), ...TILT), color });
    const bar = (a, b) => ({ mesh: tube([V3(...a), V3(...a).lerp(V3(...b), 0.5), V3(...b)], 0.04, fine ? 7 : 3, 1), color: "coal" });
    const lamp = (x, z, color) => {
      const up = (l, from, long, seg) => { const g = new THREE.LatheGeometry(l.map((p) => new THREE.Vector2(...p)), seg, from, long); g.deleteAttribute("uv"); return g.translate(x, 3.02, z); }, k = fine ? 8 : 4;
      return [{ mesh: up([[0.17, 0], [0.17, 0.09]], 0, Math.PI * 2, k * 2), color: "coal" }, { mesh: up([[0.165, 0.09], [0.165, 0.23]], 0, Math.PI, k), color: "coal" }, { mesh: up([[0.165, 0.09], [0.165, 0.23]], Math.PI, Math.PI, k), color }, { mesh: up([[0.17, 0.23], [0.14, 0.33], [0.001, 0.34]], 0, Math.PI * 2, k * 2), color: "coal" }];
    };
    return {
      body: {
        set: "kit-", shell: meshField(under, { x1: 1.66, y0: 0.18, y1: 1.32, z0: -1.4, z1: 1.58, cell: [0.02, 0.02, 0.02] }), triangles: fine ? 2600 : 430,
        parts: [
          { mesh: side, both: true }, { at: [0, 0.94, -1.3], size: [1.4, 0.46, 0.28] }, { at: [0, 0.5, -1.18], size: [1.6, 0.42, 0.36] }, { at: [0, 0.62, 1.42], size: [1.2, 0.2, 0.16] },
          ...(fine ? [{ at: [1.605, 0.75, 0.11], size: [0.04, 0.38, 2.18] }, { mesh: at(lathe([[1.28, 0], [1.28, 0.05], [0.001, 0.055]], 32).rotateZ(Math.PI / 2), 0, 1.24, 0), color: "dark" }, { mesh: at(lathe([[0.075, -0.16], [0.09, 0.08], [0.001, 0.02]], 12, "z"), 1.1, 0.8, 1.56), both: true, color: "gun" }] : []),
        ],
      },
      moving: [
        {
          name: "launcher", at: PIVOT, middle: PIVOT, shell: meshField(body, { x1: 1.6, y0: 1.24, y1: 3.18, z0: -1.7, z1: 1.58, cell: [0.02, 0.02, 0.02] }), triangles: fine ? 2600 : 362,
          parts: [
            bar([-1.06, 3.12, 0.55], [-1.06, 3.12, 1.55]), bar([1.06, 3.12, 1.05], [1.06, 3.12, 1.55]), bar([-1.09, 3.12, 1.56], [1.09, 3.12, 1.56]),
            ...(fine ? [{ mesh: at(lathe([[0.32, 0], [0.32, 0.08], [0.27, 0.13], [0.001, 0.14]], 22).rotateZ(Math.PI / 2), 0.8, 2.95, -0.36), color: "coal" }, { at: [0.77, 2.46, -1.45], size: [0.42, 0.05, 0.12], color: "coal" }, { at: [1.535, 2.05, 0.1], size: [0.05, 0.72, 0.24] }, bar([-0.5, 2.85, 1.36], [-0.5, 3.12, 1.56]), bar([0.5, 2.85, 1.36], [0.5, 3.12, 1.56])] : []),
          ],
        },
        {
          name: "tube", on: "launcher", at: minus(TILT, PIVOT), middle: TILT,
          parts: [ahead([[0.33, 0.1], [0.33, 0.5], [0.285, 0.54]], "coal"), ahead([[0.285, 0.54], [0.3, 1.1], [0.24, 1.11]], "paint"), ahead([[0.24, 1.11], [0.235, 1.39], [0.31, 1.4], [0.32, 1.62], [0.3, 1.66], [0.215, 1.66]], "coal"), ahead([[0.215, 1.66], [0.21, 1.42], [0.15, 1.42]], "dark"), ahead([[0.15, 1.42], [0.001, 1.625]], "gun")],
        },
        { name: "beaconR", on: "launcher", at: minus([0.86, 3.02, 0.72], PIVOT), middle: [0.86, 3.02, 0.72], parts: lamp(0.86, 0.72, "blue") },
        { name: "beaconL", on: "launcher", at: minus([-0.86, 3.02, -0.62], PIVOT), middle: [-0.86, 3.02, -0.62], parts: lamp(-0.86, -0.62, "red") },
      ],
      track: { x: TRACK.x, width: TRACK.width, loop: LOOP, thick: 0.03, pitch: fine ? 0.2 : 0.27 },
      axles: ROLLERS.map((w) => ({ x: TRACK.x, y: w.y, z: w.z, r: w.r })), lamps: LAMPS,
    };
  },
};
