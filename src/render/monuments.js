// The city monuments' models (world/monuments.js places them): original
// designs, each one shape you can name from the high chase camera by its
// silhouette and its top alone - far taller than the blocks round it,
// colours no ordinary building has, a bright paved base square marking
// its lot. All inside the lot (the solid box the car meets), a group in
// the building's local frame (origin: the middle of its base), merged into
// the city's building batch like any building (render/world.js) so it
// fades, cracks and comes down as one (collapse-buildings.js).
import * as THREE from "three";
import { add, coloredGeometry } from "./kit.js";

const C = Object.freeze({
  red: 0xd7263d,
  white: 0xf4f1ea,
  gold: 0xffcf33,
  deepGold: 0xc9961a,
  navy: 0x1d2b53,
  teal: 0x17a398,
  magenta: 0xd6337f,
  violet: 0x6a3fb5,
  orange: 0xff8a1f,
  sunset: 0xff5e3a,
  stone: 0xb9b2a3,
  granite: 0x8d8a85,
  dark: 0x1b1b22,
  tile: 0x2a7f78,
  pillar: 0xb3261e,
  sky: 0x3d8fd6,
});

const box = (p, w, h, d, c, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
  const m = add(p, new THREE.BoxGeometry(w, h, d), c, x, y + h / 2, z);
  m.rotation.set(rx, ry, rz);
  return m;
};
const cyl = (p, rt, rb, h, c, x = 0, y = 0, z = 0, seg = 12) => add(p, new THREE.CylinderGeometry(rt, rb, h, seg), c, x, y + h / 2, z);
const sphere = (p, r, c, x, y, z, seg = 14) => add(p, new THREE.SphereGeometry(r, seg, Math.max(6, seg >> 1)), c, x, y, z);
const ring = (p, r, t, c, y, seg = 24) => {
  const m = add(p, new THREE.TorusGeometry(r, t, 6, seg), c, 0, y, 0);
  m.rotation.x = Math.PI / 2;
  return m;
};
// A beam from a to b (a thick strut).
function strut(p, a, b, t, c) {
  const d = new THREE.Vector3(b.x - a.x, b.y - a.y, b.z - a.z);
  const m = add(p, new THREE.BoxGeometry(t, d.length(), t), c, (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  return m;
}
// The paved base square: a bright rim, an inner colour, a ring - the
// monument's lot read from above.
function plaza(p, w, d, rim, inner) {
  box(p, w, 0.35, d, rim);
  box(p, w - 1, 0.4, d - 1, inner);
}

// DOWNTOWN - CROWN SPIRE: a cobalt and white banded tower tapering in
// steps from four splayed legs, a round deck, a gold crown of spikes, a
// needle.
function crownSpire(g, w, d, h) {
  const s = Math.min(w, d) / 2;
  plaza(g, w, d, C.gold, C.navy);
  const leg = s * 0.82, top = s * 0.26, legH = h * 0.42;
  for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    strut(g, { x: sx * leg, y: 0.4, z: sz * leg }, { x: sx * top, y: legH, z: sz * top }, 0.9, C.navy);
    strut(g, { x: sx * leg * 0.72, y: legH * 0.28, z: sz * leg * 0.72 }, { x: -sx * leg * 0.4, y: legH * 0.62, z: sz * leg * 0.4 }, 0.3, C.white);
  }
  // Banded body from the legs' meeting to the deck.
  const bands = 4;
  for (let k = 0; k < bands; k++) {
    const y0 = legH * 0.35 + (legH * 0.65 * k) / bands, hh = (legH * 0.65) / bands;
    const r0 = THREE.MathUtils.lerp(s * 0.55, top, k / bands), r1 = THREE.MathUtils.lerp(s * 0.55, top, (k + 1) / bands);
    const m = cyl(g, r1, r0, hh, k % 2 ? C.white : C.sky, 0, y0, 0, 4);
    m.rotation.y = Math.PI / 4;
  }
  // The deck.
  cyl(g, s * 0.62, s * 0.5, 1.8, C.white, 0, legH, 0, 16);
  ring(g, s * 0.62, 0.22, C.gold, legH + 1.8, 28);
  // Upper shaft, banded.
  const up = h * 0.34;
  for (let k = 0; k < 4; k++) {
    const r0 = THREE.MathUtils.lerp(top * 1.1, top * 0.45, k / 4), r1 = THREE.MathUtils.lerp(top * 1.1, top * 0.45, (k + 1) / 4);
    const m = cyl(g, r1, r0, up / 4, k % 2 ? C.sky : C.white, 0, legH + 1.8 + (up * k) / 4, 0, 4);
    m.rotation.y = Math.PI / 4;
  }
  // The crown.
  const cy = legH + 1.8 + up;
  cyl(g, top * 0.9, top * 0.6, 1.1, C.gold, 0, cy, 0, 16);
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2, r = top * 0.85;
    const sp = add(g, new THREE.ConeGeometry(0.35, 2.4, 5), C.gold, Math.cos(a) * r, cy + 2.2, Math.sin(a) * r);
    sp.rotation.z = -Math.cos(a) * 0.25;
    sp.rotation.x = Math.sin(a) * 0.25;
  }
  // The needle and its ball.
  cyl(g, 0.16, 0.32, h - cy - 1.4, C.white, 0, cy + 1.1, 0, 8);
  sphere(g, 0.75, C.gold, 0, h - 0.6, 0, 10);
}

// DOWNTOWN - ORB TOWER: three teal legs leaning into a white column, a
// great gold sphere with a violet ring round it like a planet, a spike.
function orbTower(g, w, d, h) {
  const s = Math.min(w, d) / 2;
  plaza(g, w, d, C.magenta, C.white);
  const R = Math.min(s * 0.86, 4.6), cy = h - R - 2.2;
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2 + Math.PI / 6;
    strut(g, { x: Math.cos(a) * s * 0.82, y: 0.4, z: Math.sin(a) * s * 0.82 }, { x: Math.cos(a) * 0.6, y: cy - R * 0.55, z: Math.sin(a) * 0.6 }, 0.85, C.teal);
  }
  cyl(g, 0.8, 1.1, cy - R * 0.6, C.white, 0, 0.4, 0, 10);
  // Mid rings on the column.
  ring(g, 1.25, 0.25, C.magenta, (cy - R) * 0.45, 16);
  sphere(g, R, C.gold, 0, cy, 0, 18);
  // (Panel lines: a darker gold equator and two parallels.)
  ring(g, R * 1.005, 0.14, C.deepGold, cy, 32);
  const tilt = add(g, new THREE.TorusGeometry(R * 1.45, 0.32, 6, 36), C.violet, 0, cy, 0);
  tilt.rotation.x = Math.PI / 2 - 0.35;
  tilt.rotation.y = 0.4;
  cyl(g, 0.08, 0.3, h - (cy + R) , C.white, 0, cy + R - 0.1, 0, 6);
}

// DOWNTOWN - SUNSET PYRAMID: five stepped tiers from orange to deep red,
// each with a gold lip, a gold glass cap and a beacon.
function stepPyramid(g, w, d, h) {
  plaza(g, w, d, C.teal, C.white);
  const tiers = 5, capH = h * 0.24, tierH = (h - capH - 1.2) / tiers;
  const cols = [C.orange, 0xff7629, C.sunset, 0xe8432f, C.red];
  let y = 0.4;
  for (let k = 0; k < tiers; k++) {
    const f = 1 - k / (tiers + 0.6);
    const tw = (w - 0.8) * f, td = (d - 0.8) * f;
    box(g, tw, tierH, td, cols[k], 0, y);
    box(g, tw + 0.25, 0.3, td + 0.25, C.gold, 0, y + tierH - 0.3);
    y += tierH;
  }
  const f = 1 - tiers / (tiers + 0.6);
  const cap = add(g, new THREE.ConeGeometry(Math.max(w, d) * f * 0.62, capH, 4), C.gold, 0, y + capH / 2, 0);
  cap.rotation.y = Math.PI / 4;
  cyl(g, 0.12, 0.2, h - y - capH + 0.4, C.white, 0, y + capH - 0.2, 0, 6);
  sphere(g, 0.55, C.white, 0, h - 0.4, 0, 8);
}

// PORT - SAIL TOWER: a tall white sail curving off a blue mast on a stone
// plinth, a red pennant at the top.
function sailTower(g, w, d, h) {
  plaza(g, w, d, C.sky, C.stone);
  const along = w >= d ? "x" : "z", L = Math.max(w, d), S = Math.min(w, d);
  const base = 2.2;
  box(g, w - 1.4, base, d - 1.4, C.granite, 0, 0.4);
  // Mast on one end.
  const mx = -(L / 2 - 1.4);
  const P = (u, v) => (along === "x" ? { x: u, z: v } : { x: v, z: u });
  const m = P(mx, 0);
  cyl(g, 0.38, 0.6, h - base - 0.4, C.navy, m.x, base + 0.4, m.z, 10);
  // The sail: a crescent in plan (bellied to one side), drawn up the
  // mast and narrowing to a point at the top - one smooth white fin.
  const reach = L - 2.6, belly = S * 0.3, H = h - 2.4 - (base + 0.4);
  const shape = new THREE.Shape();
  const n = 16;
  for (let k = 0; k <= n; k++) shape[k ? "lineTo" : "moveTo"](reach * (k / n), Math.sin(Math.PI * (k / n)) * belly);
  for (let k = n; k >= 0; k--) shape.lineTo(reach * (k / n), Math.sin(Math.PI * (k / n)) * (belly - 0.7) - 0.05);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: H, bevelEnabled: false, steps: 10, curveSegments: 1 });
  geo.rotateX(-Math.PI / 2); // extruded straight up
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) / H;
    const f = Math.pow(Math.max(0, 1 - y), 0.8) * 0.94 + 0.06;
    pos.setX(i, pos.getX(i) * f);
    pos.setZ(i, pos.getZ(i) * (0.5 + 0.5 * f));
  }
  geo.computeVertexNormals();
  const sail = add(g, geo, C.white, m.x, base + 0.4, m.z);
  sail.rotation.y = along === "x" ? 0 : -Math.PI / 2;
  // A blue stripe across it low down.
  const st = P(mx + reach * 0.38, belly * 0.75);
  box(g, along === "x" ? reach * 0.55 : 0.8, 0.9, along === "x" ? 0.8 : reach * 0.55, C.sky, st.x, base + 0.4 + H * 0.12, st.z);
  // Pennant.
  const pt = P(mx + 1.4, 0);
  box(g, along === "x" ? 2.6 : 0.12, 1.1, along === "x" ? 0.12 : 2.6, C.red, pt.x, h - 1.6, pt.z);
  sphere(g, 0.5, C.gold, m.x, h - 0.1, m.z, 8);
}

// PORT - HARBOR GATE: a granite gatehouse with a dark arched way through
// it, red columns on top and two tiers of wide sweeping teal roofs with
// turned-up corners and gold ridge ends.
function harborGate(g, w, d, h) {
  plaza(g, w, d, C.gold, C.granite);
  const L = Math.max(w, d), S = Math.min(w, d), alongX = w >= d;
  const P = (u, v) => (alongX ? [u, v] : [v, u]);
  const wb = (lu, lv) => (alongX ? [lu, lv] : [lv, lu]);
  const baseH = h * 0.36;
  const [bw, bd] = wb(L - 0.6, S - 1.6);
  box(g, bw, baseH, bd, C.stone, 0, 0.4);
  // Stone courses.
  for (let k = 1; k < 4; k++) box(g, bw + 0.06, 0.12, bd + 0.06, C.granite, 0, 0.4 + (baseH * k) / 4);
  // The arched way: a dark opening on both long faces, a lighter keystone.
  for (const side of [1, -1]) {
    const [x, z] = alongX ? [0, side * (bd / 2)] : [side * (bw / 2), 0];
    const [aw, ad] = wb(L * 0.28, 0.2);
    box(g, aw, baseH * 0.62, ad, C.dark, x, 0.4, z);
    // (The round top: a disc on the face; its lower half lies on the way.)
    const arch = add(g, new THREE.CylinderGeometry(L * 0.14, L * 0.14, 0.2, 14), C.dark, x, 0.4 + baseH * 0.62, z);
    if (alongX) arch.rotation.x = Math.PI / 2;
    else arch.rotation.z = Math.PI / 2;
    // A gold ship's wheel over the way: the harbour's emblem.
    const [ex, ez] = alongX ? [0, side * (bd / 2 + 0.12)] : [side * (bw / 2 + 0.12), 0];
    const ey = 0.4 + baseH * 0.62 + L * 0.14 + 1.1;
    const wheel = add(g, new THREE.TorusGeometry(0.95, 0.16, 6, 16), C.gold, ex, ey, ez);
    if (!alongX) wheel.rotation.y = Math.PI / 2;
    for (let k = 0; k < 4; k++) {
      const sp = box(g, 0.16, 2.5, 0.16, C.gold, ex, ey - 1.25, ez);
      sp.position.y = ey;
      if (alongX) sp.rotation.z = (k * Math.PI) / 4;
      else sp.rotation.x = (k * Math.PI) / 4;
    }
  }
  // Red columns and a beam.
  const y1 = 0.4 + baseH, colH = h * 0.2;
  const [iw, id] = wb(L - 2.4, S - 3);
  for (let i = 0; i <= 4; i++)
    for (const sv of [-1, 1]) {
      const u = -((alongX ? iw : id) / 2) + ((alongX ? iw : id) * i) / 4;
      const [x, z] = P(u, sv * ((alongX ? id : iw) / 2));
      cyl(g, 0.32, 0.32, colH, C.pillar, x, y1, z, 8);
    }
  box(g, iw + 0.4, 0.6, id + 0.4, C.pillar, 0, y1 + colH - 0.6);
  // Two tiers of roof, each a wide eave slab, a sloped body, corner tips.
  const roof = (y, rw, rd, rh) => {
    box(g, rw, 0.45, rd, C.tile, 0, y);
    const body = add(g, new THREE.CylinderGeometry(Math.SQRT1_2 * 0.38, Math.SQRT1_2, rh, 4, 1), C.tile, 0, y + 0.45 + rh / 2, 0);
    body.rotation.y = Math.PI / 4;
    body.scale.set(rw * 0.92, 1, rd * 0.92);
    for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const t = box(g, 0.5, 0.35, 1.6, C.tile, sx * (rw / 2 - 0.35), y + 0.25, sz * (rd / 2 - 0.35));
      t.rotation.y = Math.atan2(sx, sz);
      t.rotation.x = -0.55;
      sphere(g, 0.22, C.gold, sx * (rw / 2 - 0.1), y + 0.85, sz * (rd / 2 - 0.1), 6);
    }
    const [rw2, rd2] = alongX ? [rw * 0.5, 0.4] : [0.4, rd * 0.5];
    box(g, rw2, 0.4, rd2, C.dark, 0, y + 0.45 + rh - 0.05);
    for (const e of [-1, 1]) {
      const [x, z] = P(e * ((alongX ? rw2 : rd2) / 2), 0);
      box(g, 0.45, 0.9, 0.45, C.gold, x, y + 0.45 + rh - 0.1, z);
    }
  };
  const [r1w, r1d] = wb(L + 0.4, S + 0.2);
  roof(y1 + colH, r1w, r1d, 1.6);
  const y2 = y1 + colH + 2.1;
  const [c2w, c2d] = wb(L * 0.62, S * 0.5);
  box(g, c2w, 1.6, c2d, C.pillar, 0, y2);
  const [r2w, r2d] = wb(L * 0.82, S * 0.78);
  roof(y2 + 1.6, r2w, r2d, Math.max(1.4, h - (y2 + 1.6) - 0.9));
}

// PORT - ANCHOR COLUMN: a white fluted column on a stepped granite base,
// a rope ring round it, a great navy anchor on top with gold flukes.
function anchorColumn(g, w, d, h) {
  plaza(g, w, d, C.red, C.white);
  const s = Math.min(w, d) / 2;
  box(g, w - 1.2, 1, d - 1.2, C.granite, 0, 0.4);
  box(g, (w - 1.2) * 0.72, 1, (d - 1.2) * 0.72, C.stone, 0, 1.4);
  const colTop = h * 0.62;
  cyl(g, s * 0.32, s * 0.4, colTop - 2.4, C.white, 0, 2.4, 0, 12);
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    box(g, 0.18, colTop - 2.6, 0.18, 0xd9d3c7, Math.cos(a) * s * 0.36, 2.5, Math.sin(a) * s * 0.36);
  }
  ring(g, s * 0.42, 0.22, 0xc8a165, colTop * 0.5, 18);
  cyl(g, s * 0.5, s * 0.36, 0.9, C.gold, 0, colTop, 0, 12);
  // The anchor: ring, stock, shank, curved arms, flukes.
  const a0 = colTop + 0.9, A = h - a0;
  const aw = Math.min(s * 0.95, 4.2);
  box(g, 0.9, A * 0.78, 0.9, C.navy, 0, a0 + A * 0.08);
  box(g, aw * 1.15, 0.6, 0.6, C.navy, 0, a0 + A * 0.7);
  sphere(g, 0.45, C.gold, aw * 0.6, a0 + A * 0.73, 0, 6);
  sphere(g, 0.45, C.gold, -aw * 0.6, a0 + A * 0.73, 0, 6);
  const top = ring(g, 0.9, 0.28, C.navy, a0 + A - 1.0, 16);
  top.rotation.x = 0;
  const arm = add(g, new THREE.TorusGeometry(aw * 0.62, 0.42, 6, 18, Math.PI), C.navy, 0, a0 + A * 0.3, 0);
  arm.rotation.z = Math.PI;
  for (const sx of [1, -1]) {
    const f = add(g, new THREE.ConeGeometry(0.7, 1.6, 4), C.gold, sx * aw * 0.62, a0 + A * 0.3 + 0.5, 0);
    f.rotation.z = sx * 0.5;
  }
}

const DRAW = { crownSpire, orbTower, stepPyramid, sailTower, harborGate, anchorColumn };
export const MONUMENT_KINDS = Object.freeze(Object.keys(DRAW));

// A monument's model, in its building's frame.
export function monumentGroup(b) {
  const g = new THREE.Group();
  (DRAW[b.monument] || crownSpire)(g, b.w, b.d, b.h);
  return g;
}

// ---------------------------------------------------------------------------
// V2.0 7th round: the two new landmarks (world/monuments.js MONUMENTS_V7 -
// opt-in until the client's design review: ?landmarks=v7). One a city,
// sized like the blocks round them: they stand out by silhouette, colour
// and finish. Each is drawn in named parts (part()) so it can come down in
// its own way (monumentParts, collapse-buildings.js): the batch still gets
// the whole model as one building, exactly like the six above.
//
// part(g, name, anchor, parent, motion): a group of the model at the
// building's origin; anchor: the point (building frame) it pivots on when
// it falls; parent: the part it rides on; motion: how it moves -
//   moves   [{ axis, angle, at, dur, curve }]: rotations about an axis
//           through the anchor ("fall": the horizontal axis that tips the
//           part's top the way the building was pushed; or [x, y, z]), in
//           order; curve "in" (accelerating: falling) or "ease"
//   squash  { to, at, dur, curve }: its height scale about the anchor
//   shift   { x, y, z, fall, at, dur, curve }: a move (fall: metres the
//           way it was pushed)
// The model's group carries userData.fall = { land, end, cues }: when the
// heavy parts hit the ground (the debris blow), when it is all still, and
// the dust / smoke / fire cues ({ at, kind, x, y, z, size, life, fall }).
function part(g, name, anchor, parent = null, motion = {}) {
  const p = new THREE.Group();
  p.userData.part = { name, anchor, parent, motion };
  g.add(p);
  return p;
}
const T = Object.freeze({
  red: 0xe0412c, // the tower's international orange-red
  redDark: 0xb22a1c,
  white: 0xf6f3ec,
  glass: 0x2b5d86,
  glassDark: 0x1d3a57,
  pave: 0xd9d3c6,
  granite: 0x8d8a85,
  gold: 0xf2c230,
  hull: 0x1f2f57, // the ship: navy topsides
  bottom: 0xb8322a, // anti-fouling red below the waterline
  boot: 0xf4f1ea,
  deck: 0xc9965a, // teak
  house: 0xf7f5ef,
  window: 0x23364f,
  funnel: 0xe8a21a, // buff-gold funnel
  funnelTop: 0x1b1b22,
  boat: 0xf07a1c,
  water: 0x3b9ad9,
  waterDeep: 0x2a7fbf,
  steel: 0x5b6470,
  bronze: 0xd4a23c,
});

// DOWNTOWN - RED STEEL TOWER (7th round). A four-legged steel lattice
// tower: legs splaying out on a concave curve to the corners of the lot,
// a white arch spanning each face at the foot, X-braced panels banded red
// and white, an octagonal two-storey glass observatory a little over a
// third of the way up, a small top deck and a red and white antenna with
// a beacon. (Original proportions: a fatter foot and a lower, wider deck
// than the famous towers, the arches and the drum lobby its own.)
function steelTower(g, w, d, h) {
  const k = h / 24; // the design is drawn for 24 m
  const foot = Math.min(w, d) / 2 - 0.75; // leg feet: half span
  const yTop = 18.2 * k, topHW = 0.55 * k;
  const hw = (y) => topHW + (foot - topHW) * Math.pow(Math.max(0, 1 - y / yTop), 2.05);
  const yA = 3.0 * k, yD = 9.4 * k, deckH = 2.2 * k, yU = yD + deckH;
  const base = part(g, "base", [0, 0, 0], null, { squash: { to: 0.82, at: 0.35, dur: 0.7, curve: "in" } });
  // (It comes down toward the side that was hit: the legs there give
  // first, so the lean and the fold are negative "fall" angles - the top
  // lands on the pavement in front of the car that did it.)
  const lower = part(g, "lower", [0, yA, 0], "base", {
    squash: { to: 0.3, at: 0.3, dur: 1.0, curve: "in" },
    moves: [{ axis: "fall", angle: -0.22, at: 0.3, dur: 1.1 }, { axis: [0, 1, 0], angle: 0.22, at: 0.3, dur: 1.2 }],
  });
  const deck = part(g, "deck", [0, yD, 0], "lower", { moves: [{ axis: "fall", angle: -0.34, at: 0.4, dur: 1.0 }] });
  const upper = part(g, "upper", [0, yU, 0], "deck", { moves: [{ axis: "fall", angle: -1.85, at: 0.45, dur: 1.15, curve: "in" }] });
  // (The antenna whips back as the legs give, then snaps off as the top
  // lands and comes to rest across the heap.)
  const mast = part(g, "antenna", [0, yTop + 1.0 * k, 0], "upper", {
    moves: [
      { axis: "fall", angle: 0.75, at: 0.15, dur: 0.55 },
      { axis: [0, 1, 0], angle: 0.6, at: 0.15, dur: 0.9 },
      { axis: "fall", angle: 3.1, at: 1.15, dur: 0.6, curve: "in" },
    ],
  });
  // Plaza: a red rim, pale paving, a granite pad under each leg, planters.
  plaza(base, w, d, T.red, T.pave);
  box(base, w - 2.2, 0.06, 0.5, T.granite, 0, 0.4);
  box(base, 0.5, 0.06, d - 2.2, T.granite, 0, 0.4);
  const corners = [[1, 1], [1, -1], [-1, -1], [-1, 1]];
  for (const [sx, sz] of corners) {
    box(base, 1.3, 0.7, 1.3, T.granite, sx * foot, 0.35, sz * foot);
    if (w > 9 && d > 9) {
      box(base, 0.9, 0.5, 0.9, 0x6d6a64, sx * (w / 2 - 1.0), 0.4, sz * (d / 2 - 1.0) * 0.2);
      sphere(base, 0.5, 0x3da04a, sx * (w / 2 - 1.0), 1.15, sz * (d / 2 - 1.0) * 0.2, 6);
    }
  }
  // The lobby: a round glass drum with a white roof between the legs.
  cyl(base, 1.35 * k, 1.35 * k, 2.0 * k, T.glass, 0, 0.4, 0, 12);
  cyl(base, 1.6 * k, 1.6 * k, 0.3 * k, T.white, 0, 0.4 + 2.0 * k, 0, 12);
  cyl(base, 0.7 * k, 0.9 * k, 0.4 * k, T.red, 0, 0.7 + 2.0 * k, 0, 8);
  // Levels: the panels' tops; colours band by panel.
  const lowLv = [0.5, yA, 5.3 * k, 7.5 * k, yD];
  const upLv = [yU, 12.6 * k, 14.2 * k, 15.6 * k, 16.9 * k, yTop];
  const lowCol = [T.red, T.white, T.red, T.white];
  const upCol = [T.red, T.white, T.red, T.white, T.red];
  const P = (sx, sz, y) => ({ x: sx * hw(y), y, z: sz * hw(y) });
  const legT = (y) => (0.55 - 0.3 * (y / yTop)) * Math.max(0.8, k);
  // A lattice section: legs, a ring of horizontals at each level, an X in
  // each face panel (the lowest panel: the arch instead of an X).
  const lattice = (grp, lv, cols, archFirst) => {
    for (let i = 0; i + 1 < lv.length; i++) {
      const y0 = lv[i], y1 = lv[i + 1], c = cols[i];
      for (let f = 0; f < 4; f++) {
        const [ax, az] = corners[f], [bx, bz] = corners[(f + 1) % 4];
        strut(grp, P(ax, az, y0), P(ax, az, y1), legT(y0), c === T.white && i ? T.red : T.redDark);
        strut(grp, P(ax, az, y1), P(bx, bz, y1), 0.2 * Math.max(0.8, k), c);
        if (i === 0 && archFirst) continue;
        strut(grp, P(ax, az, y0), P(bx, bz, y1), 0.15 * Math.max(0.8, k), c);
        strut(grp, P(bx, bz, y0), P(ax, az, y1), 0.15 * Math.max(0.8, k), c);
      }
    }
  };
  // The feet (base part): the leg stubs up to the arch level, and the
  // arches - a white curve from leg to leg on every face.
  for (let f = 0; f < 4; f++) {
    const [ax, az] = corners[f], [bx, bz] = corners[(f + 1) % 4];
    strut(base, P(ax, az, 0.4), P(ax, az, yA), legT(0) * 1.1, T.redDark);
    const n = 8, pts = [];
    for (let q = 0; q <= n; q++) {
      const u = q / n, y = 0.9 + (yA - 0.95) * Math.sin(Math.PI * u);
      const A = P(ax, az, y), B = P(bx, bz, y);
      // (Inset a little from the face so it reads in front of the legs.)
      pts.push({ x: A.x + (B.x - A.x) * u, y, z: A.z + (B.z - A.z) * u });
    }
    for (let q = 0; q < n; q++) strut(base, pts[q], pts[q + 1], 0.32 * Math.max(0.8, k), T.white);
  }
  lattice(lower, lowLv.slice(1), lowCol.slice(1), false);
  // Ring under the deck.
  // The observatory: two storeys, octagonal; the lower one straight, the
  // upper one flaring out, white slabs, a red parapet.
  const oct = (grp, rt, rb, hh, c, y) => {
    const m = cyl(grp, rt, rb, hh, c, 0, y, 0, 8);
    m.rotation.y = Math.PI / 8;
    return m;
  };
  const R = Math.max(2.0, Math.min(2.7 * k, foot * 0.72));
  oct(deck, R * 0.8, R * 0.62, 0.35 * k, T.white, yD - 0.05);
  oct(deck, R * 0.86, R * 0.86, 0.75 * k, T.glassDark, yD + 0.3 * k);
  oct(deck, R * 0.95, R * 0.95, 0.18 * k, T.white, yD + 1.05 * k);
  oct(deck, R * 1.02, R * 0.9, 0.7 * k, T.glass, yD + 1.23 * k);
  oct(deck, R * 1.08, R * 1.08, 0.12 * k, T.red, yD + 1.93 * k);
  oct(deck, R * 1.0, R * 1.04, 0.14 * k, T.white, yD + 2.05 * k);
  oct(deck, R * 0.62, R * 0.7, 0.18 * k, T.red, yD + 2.19 * k);
  // (Mullions on the upper glass: thin white posts at the corners.)
  for (let q = 0; q < 8; q++) {
    const a = (q / 8) * Math.PI * 2;
    box(deck, 0.1, 0.7 * k, 0.1, T.white, Math.cos(a) * R * 0.97, yD + 1.23 * k, Math.sin(a) * R * 0.97);
  }
  lattice(upper, upLv, upCol, false);
  // The top deck: a small octagon, white and glass, a red rim.
  oct(upper, 1.05 * k, 0.75 * k, 0.25 * k, T.white, yTop - 0.1);
  oct(upper, 1.0 * k, 1.0 * k, 0.55 * k, T.glassDark, yTop + 0.15 * k);
  oct(upper, 1.12 * k, 1.12 * k, 0.14 * k, T.red, yTop + 0.7 * k);
  oct(upper, 0.95 * k, 1.05 * k, 0.16 * k, T.white, yTop + 0.84 * k);
  // The antenna: red and white bands, two little rings, a beacon.
  const a0 = yTop + 1.0 * k, aH = h - a0 - 0.3;
  for (let q = 0; q < 6; q++) {
    const r0 = 0.32 - 0.2 * (q / 6), r1 = 0.32 - 0.2 * ((q + 1) / 6);
    cyl(mast, r1 * Math.max(0.8, k), r0 * Math.max(0.8, k), aH / 6, q % 2 ? T.white : T.red, 0, a0 + (aH * q) / 6, 0, 6);
  }
  cyl(mast, 0.5 * k, 0.5 * k, 0.14, T.white, 0, a0 + aH * 0.33, 0, 8);
  cyl(mast, 0.4 * k, 0.4 * k, 0.12, T.white, 0, a0 + aH * 0.66, 0, 8);
  sphere(mast, 0.28, 0xff3b2f, 0, h - 0.25, 0, 8);
  g.userData.fall = {
    land: 1.55,
    end: 2.2,
    cues: [
      { at: 0.45, kind: "plume", x: 0, y: yD + 1, z: 0, size: 1.2, life: 7 },
      { at: 1.0, kind: "dust", x: 0, y: 0, z: 0, size: 1.4 },
      { at: 1.5, kind: "dust", x: 0, y: 0, z: 0, fall: -(foot + 1.5), size: 1.8 },
      { at: 1.6, kind: "plume", x: 0, y: 3, z: 0, fall: -1.5, size: 1.4, life: 9 },
    ],
  };
}

// The ship's frame on its lot: the angle its keel runs at (0: along x),
// its length and beam. Along a long lot; across the diagonal of a
// squarish one (more length), its pool and all inside the lot.
export function shipFrame(w, d) {
  const S = Math.min(w, d);
  const B = Math.max(2.8, Math.min(4.4, S * 0.4));
  const padL = 1.8, padB = 2.2, m = 0.35;
  let best = { a: 0, Ls: 0, B };
  for (let q = 0; q <= 24; q++) {
    const a = (q / 24) * (Math.PI / 2), c = Math.cos(a), s = Math.sin(a);
    // (Pool: (Ls + padL) x (B + padB), rotated a: its box inside w x d.)
    const W = B + padB;
    const L1 = c > 1e-3 ? (w - 2 * m - W * s) / c : Infinity, L2 = s > 1e-3 ? (d - 2 * m - W * c) / s : Infinity;
    const Ls = Math.min(L1, L2) - padL;
    if (Ls > best.Ls + 0.4) best = { a, Ls, B };
  }
  for (const a0 of [0, Math.PI / 2]) {
    // (Straight along a side wins a near tie: it looks placed, not dropped.)
    const c = Math.abs(Math.cos(a0)), s = Math.abs(Math.sin(a0));
    const Ls = (c > 0.5 ? w : d) - 2 * m - padL;
    if ((c > 0.5 ? d : w) - 2 * m >= B + padB && Ls >= best.Ls - 1.2) best = { a: a0, Ls, B };
  }
  best.Ls = Math.max(6, Math.min(22, best.Ls));
  best.B = Math.min(best.B, best.Ls * 0.3);
  return best;
}

// Quads -> a flat-shaded geometry.
function quadGeo(quads) {
  const pos = [];
  for (const [a, b, c, e] of quads) pos.push(...a, ...b, ...c, ...a, ...c, ...e);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

// PORT - MEMORIAL SHIP (7th round). A classic steamship museum on land: a
// navy hull with a red bottom and a white boot stripe, a sheer rising to a
// raked bow, a rounded cruiser stern with its bronze propeller and rudder
// showing, a teak deck behind white bulwarks, a two-tier white deckhouse
// with the bridge and its wings forward, a buff funnel with a black top
// aft, two masts dressed with signal flags, orange lifeboats, portholes.
// It sits on three cradles in a shallow blue pool on a granite plinth in a
// paved square (the lot), along the lot or across its diagonal.
function shipMemorial(g, w, d, h) {
  const { a, Ls, B } = shipFrame(w, d);
  const c = Math.cos(a), s = Math.sin(a);
  // Ship frame (x: stern -> bow, z: to port, y: up) -> building frame.
  const toB = (x, y, z) => [x * c + z * s, y, -x * s + z * c];
  const axisB = (x, y, z) => toB(x, y, z);
  const frame = (p) => {
    const f = new THREE.Group();
    f.rotation.y = a;
    p.add(f);
    return f;
  };
  const kS = Math.max(0.7, Math.min(1.15, Ls / 16)); // superstructure scale
  const yPool = 0.62, cradleH = 0.85, yK = yPool + cradleH; // keel
  const D = Math.min(2.9, B * 0.78); // depth at midship
  const xs = -Ls / 2, xb = Ls / 2;
  // Plan half-width at the deck: a rounded stern, parallel middle, a fine
  // bow.
  const hwDeck = (x) => {
    const u = (x - xs) / Ls; // 0 stern .. 1 bow
    if (u < 0.2) return (B / 2) * Math.sqrt(Math.max(0, 1 - Math.pow((0.2 - u) / 0.2, 2) * 0.86));
    if (u > 0.58) return (B / 2) * Math.max(0, 1 - Math.pow((u - 0.58) / 0.42, 1.7));
    return B / 2;
  };
  // Keel (rises at the raked stem and under the overhanging stern) and
  // sheer (the deck rises toward the bow, a little toward the stern).
  const keel = (x) => {
    const u = (x - xs) / Ls;
    if (u > 0.8) return yK + D * 0.95 * Math.pow((u - 0.8) / 0.2, 1.25);
    if (u < 0.1) return yK + D * 0.5 * Math.pow((0.1 - u) / 0.1, 1.4);
    return yK;
  };
  const sheer = (x) => {
    const u = (x - xs) / Ls;
    return yK + D + (u > 0.5 ? 0.45 * D * Math.pow((u - 0.5) / 0.5, 2) : 0.12 * D * Math.pow((0.5 - u) / 0.5, 2));
  };
  // Hull half-width at height y over the keel at x (fuller up high).
  const hwAt = (x, y) => {
    const k0 = keel(x), top = sheer(x), t = Math.max(0, Math.min(1, (y - k0) / Math.max(0.05, top - k0)));
    return hwDeck(x) * (1 - 0.62 * Math.pow(1 - t, 2.4));
  };
  const crackX = xs + Ls * 0.47; // the break: between the funnel and the bridge
  const N = 22;
  const stations = (x0, x1) => {
    const out = [];
    for (let i = 0; i <= N; i++) {
      const x = xs + (Ls * i) / N;
      if (x > x0 + 1e-6 && x < x1 - 1e-6) out.push(x);
    }
    return [x0, ...out, x1];
  };
  // A band of the hull's side between y0 and y1 (ship frame), both sides,
  // over x0..x1 (clipped to the keel and the deck at each station), offset
  // out by `out`.
  const band = (x0, x1, y0, y1, out = 0) => {
    const xsL = stations(x0, x1), quads = [];
    const v = (x, y, side) => {
      const yy = Math.max(keel(x), Math.min(sheer(x), y));
      return [x, yy, side * (hwAt(x, yy) + out)];
    };
    for (let i = 0; i + 1 < xsL.length; i++) {
      const xa = xsL[i], xb2 = xsL[i + 1];
      const steps = 3;
      for (let j = 0; j < steps; j++) {
        const ya = y0 + ((y1 - y0) * j) / steps, yb = y0 + ((y1 - y0) * (j + 1)) / steps;
        // port (+z): outward normal +z
        quads.push([v(xa, ya, 1), v(xb2, ya, 1), v(xb2, yb, 1), v(xa, yb, 1)]);
        quads.push([v(xb2, ya, -1), v(xa, ya, -1), v(xa, yb, -1), v(xb2, yb, -1)]);
      }
    }
    return quadGeo(quads);
  };
  // The deck plate and the bulwark (a thin white wall on the sheer).
  const deckPlate = (x0, x1) => {
    const xsL = stations(x0, x1), quads = [];
    for (let i = 0; i + 1 < xsL.length; i++) {
      const xa = xsL[i], xb2 = xsL[i + 1], ya = sheer(xa), yb = sheer(xb2);
      const wa = hwDeck(xa), wb = hwDeck(xb2);
      quads.push([[xa, ya, wa], [xb2, yb, wb], [xb2, yb, -wb], [xa, ya, -wa]]);
    }
    // (Winding: up-facing.)
    return quadGeo(quads);
  };
  const bulwark = (x0, x1, hgt = 0.32, t = 0.1) => {
    const xsL = stations(x0, x1), quads = [];
    for (let i = 0; i + 1 < xsL.length; i++) {
      const xa = xsL[i], xb2 = xsL[i + 1], ya = sheer(xa), yb = sheer(xb2);
      for (const side of [1, -1]) {
        const oa = hwDeck(xa) * side, ob = hwDeck(xb2) * side, ia = (hwDeck(xa) - t) * side, ib = (hwDeck(xb2) - t) * side;
        const P2 = (x, y, z) => [x, y, z];
        const outer = [P2(xa, ya - 0.02, oa), P2(xb2, yb - 0.02, ob), P2(xb2, yb + hgt, ob), P2(xa, ya + hgt, oa)];
        const inner = [P2(xb2, yb, ib), P2(xa, ya, ia), P2(xa, ya + hgt, ia), P2(xb2, yb + hgt, ib)];
        const top = [P2(xa, ya + hgt, oa), P2(xb2, yb + hgt, ob), P2(xb2, yb + hgt, ib), P2(xa, ya + hgt, ia)];
        if (side < 0) {
          quads.push([outer[1], outer[0], outer[3], outer[2]], [inner[1], inner[0], inner[3], inner[2]], [top[1], top[0], top[3], top[2]]);
        } else quads.push(outer, inner, top);
      }
    }
    return quadGeo(quads);
  };
  // (Stern and bow ends: the bands close as the half-width goes to 0 at the
  // stem; at the stern the rounded plan closes it.)
  const yWL = yK + D * 0.36; // the waterline: red below, a white boot stripe
  const hullHalf = (grp, x0, x1) => {
    const f = frame(grp);
    add(f, band(x0, x1, yK - 0.01, yWL), T.bottom);
    add(f, band(x0, x1, yWL, yWL + 0.22, 0.005), T.boot);
    add(f, band(x0, x1, yWL + 0.22, yK + D * 1.5), T.hull);
    add(f, deckPlate(x0, x1), T.deck);
    // (The stern's transom: the rounded plan stops short of a point.)
    if (x0 === xs) {
      const quads = [], k0 = keel(xs), top = sheer(xs) + 0.3;
      for (let j = 0; j < 4; j++) {
        const ya = k0 + ((top - k0) * j) / 4, yb = k0 + ((top - k0) * (j + 1)) / 4;
        const wa = hwAt(xs, Math.min(ya, sheer(xs))), wb = hwAt(xs, Math.min(yb, sheer(xs)));
        quads.push([[xs, ya, -wa], [xs, ya, wa], [xs, yb, wb], [xs, yb, -wb]]);
      }
      add(f, quadGeo(quads), T.hull);
    }
    add(f, bulwark(x0, x1), T.house);
    // The break's faces: a dark cut across the hull at the crack.
    for (const x of [x0, x1]) {
      if (Math.abs(x - crackX) > 1e-6) continue;
      const hw0 = hwDeck(x), top = sheer(x), k0 = keel(x);
      const cut = add(f, new THREE.BoxGeometry(0.06, top - k0, hw0 * 2 * 0.92), 0x2a2a30, x, (top + k0) / 2, 0);
      cut.userData.cut = true;
    }
    return f;
  };
  // Parts. The halves hinge at the deck over the break: its middle cradle
  // gives, the break drops, the bow and the stern rise off their cradles
  // and the hull tears open from the keel up (a broken back - a dark V
  // between the halves), each rolls a little the way it was pushed.
  const crackB = toB(crackX, sheer(crackX), 0);
  const across = axisB(0, 0, 1);
  const base = part(g, "base", [0, 0, 0]);
  const mid = part(g, "cradleMid", toB(crackX, yPool, 0), "base", { squash: { to: 0.2, at: 0.25, dur: 0.45, curve: "in" } });
  const fall = (sign) => ({
    moves: [
      { axis: across, angle: sign * 0.26, at: 0.3, dur: 0.85, curve: "in" },
      { axis: "fall", angle: sign > 0 ? 0.2 : 0.14, at: 0.45, dur: 0.9 },
    ],
    shift: { y: -cradleH * 0.95, x: axisB(sign * 0.55, 0, 0)[0], z: axisB(sign * 0.55, 0, 0)[2], at: 0.25, dur: 0.6, curve: "in" },
  });
  const bow = part(g, "bow", crackB, "base", fall(1));
  const stern = part(g, "stern", crackB, "base", fall(-1));
  // Plaza, plinth, pool.
  plaza(base, w, d, T.hull, T.pave);
  const fb = frame(base);
  // (The pool: a granite kerb round shallow blue water, above the plaza.)
  const rimH = 0.75;
  box(fb, Ls + 1.8, rimH, 0.35, T.granite, 0, 0, (B + 2.2) / 2 - 0.17);
  box(fb, Ls + 1.8, rimH, 0.35, T.granite, 0, 0, -(B + 2.2) / 2 + 0.17);
  box(fb, 0.35, rimH, B + 1.5, T.granite, (Ls + 1.8) / 2 - 0.17, 0);
  box(fb, 0.35, rimH, B + 1.5, T.granite, -(Ls + 1.8) / 2 + 0.17, 0);
  box(fb, Ls + 1.12, 0.2, B + 1.52, T.water, 0, 0.42);
  // (Ripples: a few lighter strips on the water.)
  for (const [x, z, l] of [[-0.3, 0.55, 0.22], [0.2, -0.6, 0.18], [0.35, 0.62, 0.12], [-0.15, -0.55, 0.15]]) box(fb, Ls * l, 0.03, 0.12, 0x8fd0f0, Ls * x, 0.62, (B / 2 + 0.35) * Math.sign(z));
  // Cradles (the end two stay; the middle one gives).
  for (const u of [0.2, 0.74]) {
    const x = xs + Ls * u;
    box(fb, 0.7, cradleH + 0.05, hwAt(x, yK + 0.3) * 2 + 0.4, T.steel, x, yPool - 0.05);
    box(fb, 0.9, 0.15, hwAt(x, yK + 0.3) * 2 + 0.7, T.steel, x, yPool - 0.05);
  }
  box(frame(mid), 0.7, cradleH + 0.05, hwAt(crackX, yK + 0.3) * 2 + 0.4, T.steel, crackX, yPool - 0.05);
  // Bollards and a plaque on the plaza: along the pool's long sides.
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) cyl(fb, 0.16, 0.2, 0.7, 0x2b2b33, sx * (Ls / 2 - 0.4), 0.4, sz * ((B + 2.2) / 2 + 0.35), 6);
  box(fb, 1.1, 0.8, 0.12, T.bronze, -Ls * 0.3, 0.4, (B + 2.2) / 2 + 0.45);
  // Hull halves.
  const fS = hullHalf(stern, xs, crackX);
  const fB = hullHalf(bow, crackX, xb);
  // Portholes along the topsides.
  const ph = (f, x0, x1) => {
    for (let x = x0 + 0.7; x < x1 - 0.5; x += 0.8 * kS) {
      const y = yK + D * 0.74, r = hwAt(x, y);
      if (hwDeck(x) < B * 0.38) continue;
      for (const side of [1, -1]) {
        const p = add(f, new THREE.CylinderGeometry(0.11, 0.11, 0.06, 6), 0xf4e6b8, x, y, side * (r + 0.02));
        p.rotation.x = Math.PI / 2;
      }
    }
  };
  ph(fS, xs + Ls * 0.12, crackX);
  ph(fB, crackX, xs + Ls * 0.82);
  // Propeller and rudder (on the stern half, showing under the counter).
  const xp = xs + Ls * 0.09, yp = yK + 0.55;
  cyl(fS, 0.12, 0.12, 0.9, T.steel, xp + 0.25, yp - 0.45, 0, 6).rotation.z = Math.PI / 2;
  for (let q = 0; q < 4; q++) {
    const bl = add(fS, new THREE.BoxGeometry(0.08, 1.0, 0.32), T.bronze, xp, yp, 0);
    bl.rotation.x = (q * Math.PI) / 2 + 0.4;
    bl.position.y = yp + Math.cos((q * Math.PI) / 2 + 0.4) * 0.42;
    bl.position.z = -Math.sin((q * Math.PI) / 2 + 0.4) * 0.42;
  }
  sphere(fS, 0.2, T.bronze, xp, yp, 0, 6);
  box(fS, 0.75, 1.3, 0.1, T.bottom, xs + Ls * 0.045, yK - 0.05, 0);
  // Superstructure (ship frame). Aft deckhouse under the funnel; the main
  // house with the bridge forward of the break.
  const yDk = sheer(crackX);
  const hs = 1.05 * kS;
  const fwdH0 = crackX + 0.25, fwdH1 = xs + Ls * 0.72;
  box(fB, fwdH1 - fwdH0, hs, B * 0.74, T.house, (fwdH0 + fwdH1) / 2, yDk - 0.05);
  box(fB, fwdH1 - fwdH0 + 0.02, 0.28 * kS, B * 0.745, T.window, (fwdH0 + fwdH1) / 2, yDk + hs * 0.45);
  const t2a = fwdH0 + 0.5 * kS, t2b = fwdH1 - 0.35 * kS;
  box(fB, t2b - t2a + 0.6, 0.12, B * 0.86, T.house, (t2a + t2b) / 2, yDk + hs - 0.05);
  box(fB, t2b - t2a, hs * 0.95, B * 0.62, T.house, (t2a + t2b) / 2, yDk + hs);
  box(fB, t2b - t2a + 0.02, 0.24 * kS, B * 0.625, T.window, (t2a + t2b) / 2, yDk + hs + hs * 0.42);
  // The bridge: a wheelhouse at the front of the top tier, a wide front of
  // windows, wings out to the ship's side, a white roof with a mast.
  const yBr = yDk + hs * 1.95;
  const brX = t2b - 0.75 * kS;
  box(fB, 1.3 * kS, 0.95 * kS, B * 0.58, T.house, brX, yBr);
  box(fB, 0.06, 0.4 * kS, B * 0.5, T.window, brX + 0.66 * kS, yBr + 0.42 * kS);
  box(fB, 0.9 * kS, 0.1, B * 1.04, T.house, brX + 0.1, yBr + 0.05);
  box(fB, 1.55 * kS, 0.12, B * 0.66, T.house, brX, yBr + 0.95 * kS);
  box(fB, 0.5, 0.06, B * 0.66, T.funnel, brX, yBr + 1.07 * kS);
  cyl(fB, 0.05, 0.07, 1.1 * kS, T.house, brX - 0.2, yBr + 1.07 * kS, 0, 5);
  box(fB, 0.08, 0.08, 0.9 * kS, T.house, brX - 0.2, yBr + 1.9 * kS, 0);
  // Aft deckhouse and the funnel's casing.
  const aH0 = xs + Ls * 0.18, aH1 = crackX - 0.3;
  box(fS, aH1 - aH0, hs * 0.95, B * 0.7, T.house, (aH0 + aH1) / 2, sheer(aH1) - 0.05);
  box(fS, aH1 - aH0 + 0.02, 0.26 * kS, B * 0.705, T.window, (aH0 + aH1) / 2, sheer(aH1) + hs * 0.42);
  box(fS, aH1 - aH0 + 0.4, 0.12, B * 0.82, T.house, (aH0 + aH1) / 2, sheer(aH1) + hs * 0.9);
  // Lifeboats: two a side on the aft house roof, in white davits.
  for (const side of [1, -1])
    for (const q of [0.3, 0.72]) {
      const x = aH0 + (aH1 - aH0) * q, z = side * B * 0.43, y = sheer(aH1) + hs * 0.9 + 0.35;
      const bt = add(fS, new THREE.CylinderGeometry(0.28 * kS, 0.28 * kS, 1.5 * kS, 6), T.boat, x, y, z);
      bt.rotation.z = Math.PI / 2;
      bt.scale.set(1, 1, 0.8);
      box(fS, 1.5 * kS * 0.8, 0.08, 0.5 * kS, T.house, x, y + 0.2 * kS, z);
      for (const e of [-0.5, 0.5]) box(fS, 0.07, 0.6, 0.07, T.house, x + e * kS, y - 0.25, z - side * 0.15);
    }
  // The funnel: buff, raked aft, black top, a red band with a white star.
  const fX = (aH0 + aH1) / 2 + 0.15, fY = sheer(aH1) + hs * 0.9;
  const fH = Math.max(2.0, Math.min(3.4, h - fY - 0.2));
  const funnel = part(g, "funnel", toB(fX, fY, 0), "stern", { moves: [{ axis: "fall", angle: 1.3, at: 0.6, dur: 0.85, curve: "in" }] });
  const ff = frame(funnel);
  const fr = Math.min(0.62 * kS, B * 0.2);
  const fun = new THREE.Group();
  fun.position.set(fX, fY, 0);
  fun.rotation.z = 0.12; // raked aft
  ff.add(fun);
  const fc = (r0, r1, y0, hh, col) => {
    const m = add(fun, new THREE.CylinderGeometry(r1, r0, hh, 10), col, 0, y0 + hh / 2, 0);
    m.scale.set(1.25, 1, 0.85);
    return m;
  };
  fc(fr, fr * 0.97, 0, fH * 0.58, T.funnel);
  fc(fr * 0.97, fr * 0.96, fH * 0.58, fH * 0.16, T.bottom);
  fc(fr * 0.96, fr * 0.95, fH * 0.74, fH * 0.08, T.funnel);
  fc(fr * 0.95, fr * 0.94, fH * 0.82, fH * 0.18, T.funnelTop);
  fc(fr * 0.6, fr * 0.6, fH * 0.99, 0.06, 0x0d0d10);
  // Masts: a foremast forward of the bridge, a mainmast aft; signal flags
  // from the stem to the foremast and from the mainmast to the stern.
  const mastAt = (grp, x, hgt, yard) => {
    const fm = frame(grp);
    const y0 = sheer(x);
    cyl(fm, 0.06, 0.12, hgt, T.house, x, y0, 0, 6);
    box(fm, 0.1, 0.1, yard, T.house, x, y0 + hgt * 0.72, 0);
    sphere(fm, 0.12, T.gold, x, y0 + hgt + 0.05, 0, 6);
    return fm;
  };
  const xF = xs + Ls * 0.8, xM = xs + Ls * 0.12;
  const mF = Math.min(h - sheer(xF) - 0.3, 4.6 * kS), mM = Math.min(h - sheer(xM) - 0.5, 3.8 * kS);
  const foremast = part(g, "foremast", toB(xF, sheer(xF), 0), "bow", { moves: [{ axis: "fall", angle: 1.0, at: 0.5, dur: 0.8, curve: "in" }] });
  const mainmast = part(g, "mainmast", toB(xM, sheer(xM), 0), "stern", { moves: [{ axis: "fall", angle: -0.9, at: 0.55, dur: 0.85, curve: "in" }] });
  const fmF = mastAt(foremast, xF, mF, B * 0.6);
  const fmM = mastAt(mainmast, xM, mM, B * 0.5);
  const flags = [0xd7263d, 0xffcf33, 0x2457c5, 0xf4f1ea, 0x17a398];
  const dress = (fm, ax, ay, bx, by, n) => {
    strut(fm, { x: ax, y: ay, z: 0 }, { x: bx, y: by, z: 0 }, 0.035, 0x2b2b33);
    for (let q = 1; q < n; q++) {
      const u = q / n, x = ax + (bx - ax) * u, y = ay + (by - ay) * u - Math.sin(Math.PI * u) * 0.25;
      const fl = add(fm, new THREE.BoxGeometry(0.26, 0.32, 0.03), flags[q % flags.length], x, y - 0.2, 0);
      fl.rotation.z = Math.atan2(by - ay, bx - ax);
    }
  };
  dress(fmF, xb - 0.15, sheer(xb) + 0.3, xF, sheer(xF) + mF, Math.max(5, Math.round(((xb - xF) + mF) / 0.7)));
  dress(fmM, xM, sheer(xM) + mM, xs + 0.2, sheer(xs) + 0.3, Math.max(4, Math.round(((xM - xs) + mM) / 0.7)));
  // Bow details: an anchor each side, a jack staff; stern: an ensign.
  for (const side of [1, -1]) {
    const x = xs + Ls * 0.9, y = sheer(x) - 0.55;
    const an = box(fB, 0.5, 0.18, 0.08, 0x15151a, x, y, side * (hwAt(x, y) + 0.04));
    an.rotation.y = side * 0.25;
  }
  cyl(fB, 0.03, 0.04, 0.9, T.house, xb - 0.2, sheer(xb), 0, 5);
  box(fB, 0.45, 0.3, 0.03, T.funnel, xb - 0.42, sheer(xb) + 0.6, 0);
  cyl(fS, 0.03, 0.04, 1.0, T.house, xs + 0.25, sheer(xs) + 0.1, 0, 5);
  box(fS, 0.55, 0.36, 0.03, 0xd7263d, xs + 0.5, sheer(xs) + 0.75, 0);
  const crackDeck = toB(crackX, yDk, 0);
  g.userData.fall = {
    land: 1.1,
    end: 1.9,
    cues: [
      { at: 0.3, kind: "dust", x: crackB[0], y: 0, z: crackB[2], size: 1.5 },
      { at: 0.75, kind: "dust", x: crackB[0], y: 0, z: crackB[2], fall: 1.2, size: 1.3 },
      { at: 0.45, kind: "plume", x: crackDeck[0], y: yDk - 0.4, z: crackDeck[2], size: 1.25, life: 10 },
      { at: 0.7, kind: "burn", x: crackDeck[0], y: yDk - 0.9, z: crackDeck[2], size: 0.8 },
      { at: 1.4, kind: "dust", x: toB(fX, 0, 0)[0], y: 0, z: toB(fX, 0, 0)[2], fall: 1.5, size: 1.1 },
    ],
  };
}

Object.assign(DRAW, { steelTower, shipMemorial });
export const MONUMENT_KINDS_V7 = Object.freeze(["steelTower", "shipMemorial"]);

// A monument's parts for its own collapse (7th round designs; null for
// the others): each part's geometry in the building's frame (coloured
// like the batch), its anchor, parent and motion, and the fall's timing.
export function monumentParts(b) {
  if (!MONUMENT_KINDS_V7.includes(b.monument)) return null;
  const g = new THREE.Group();
  (DRAW[b.monument] || crownSpire)(g, b.w, b.d, b.h);
  const parts = g.children.filter((p) => p.userData.part);
  if (!parts.length) return null;
  return {
    fall: g.userData.fall || { land: 1.15, end: 1.8, cues: [] },
    parts: parts.map((p) => ({ ...p.userData.part, geometry: coloredGeometry(p, { dropDown: true }) })),
  };
}
