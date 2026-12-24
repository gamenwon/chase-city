// The city monuments' models (world/monuments.js places them): original
// designs, each one shape you can name from the high chase camera by its
// silhouette and its top alone - far taller than the blocks round it,
// colours no ordinary building has, a bright paved base square marking
// its lot. All inside the lot (the solid box the car meets), a group in
// the building's local frame (origin: the middle of its base), merged into
// the city's building batch like any building (render/world.js) so it
// fades, cracks and comes down as one (collapse-buildings.js).
import * as THREE from "three";
import { add } from "./kit.js";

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
