// CHASE CITY exaggerated cartoon vehicles (art direction: the vehicle
// reference sheet). The identity is the cabin: an extremely tall cabin
// with an oversized trapezoid windshield leaning back, tall side windows
// with angular frames and planar glass highlights, sitting on a low, very
// short lower body (stubby hood and tail, short wheelbase, small wheels
// at the corners) with a chunky grille, square lamps and blocky bumpers.
// Built from a few angular primitives (no rounded toy shapes):
//   hexa(p, v8, color)   any six-sided solid from 8 corners (tapers, wedges)
//   panel(p, quad, t, c) a thin plate laid on a face (glass, decals, seams)
//   facePt(quad, u, v)   a point on a face, for insets and stripes
// and baked like every game car (kit.js bakeVehicle: one mesh per material,
// wheels kept as groups that spin). Front is -z; visual only: the game's
// collision shapes are unchanged.
import * as THREE from "three";
import { ConvexGeometry } from "three/addons/geometries/ConvexGeometry.js";
import { add, bakeVehicle, scaled, coloredGeometry, CAR_SCALE } from "./kit.js";
// (Art polish proposal: B's player cars and patrol car. 13th round
// integration: the vehicle models are C's (render/vehicles, render/fleet);
// these stay, as PLAYER_MODELS_V20B and policeCarV20B, to compare. The
// game's fallback - the look before the new models load, and ?cars=classic -
// is the earlier set below.)
import { coupeV20, supercarV20, miniV20, monsterV20, armoredV20, patrolV20 } from "./cars-v20.js";

export const GLASS = 0x2a74c8;
export const GLASS_HI = 0x9fd6ff;
export const TRIM = 0x2b2a30; // rubber, grille, mirrors
export const STEEL = 0x9aa0a8; // bumpers, rims
export const LAMP = { emissive: 0xffc94a, emissiveIntensity: 1.1 };
export const TAIL = { emissive: 0xc0101c, emissiveIntensity: 0.55 };
const GLASS_OPTS = { roughness: 0.25 };
// Detailed-build colours (material pass only; pbr.js maps them to their
// surface classes): seats/dash, headliner, clear lamp lenses, rubber.
export const INTERIOR = 0x5a4c46, DASH = 0x2e2d33, LENS = 0xe6eef2, RUBBER = 0x1d1c21, CHROME = 0xb9bdc4;

const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
// (Body parts are merged with the angular solids: no index buffers.)
const ni = (geo) => {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute("uv");
  return g;
};
const lerp = (a, b, t) => a.clone().lerp(b, t);
// Bilinear point on a quad [bl, br, tr, tl] (u along the bottom edge, v up).
export function facePt(q, u, v) {
  return lerp(lerp(q[0], q[1], u), lerp(q[3], q[2], u), v);
}
export function subQuad(q, u0, u1, v0, v1, skew = 0) {
  return [facePt(q, u0, v0), facePt(q, u1, v0), facePt(q, u1 + skew, v1), facePt(q, u0 + skew, v1)];
}

// Six-sided solid from 8 corners: b0..b3 the bottom loop, t0..t3 the top
// loop above them (any shape: tapers, wedges, slanted fronts). Flat shaded
// with outward faces (each triangle is checked against the centre).
export function hexa(p, v, color, o) {
  if (DETAIL) {
    const b = bevelled(v);
    if (b) return add(p, b, color, 0, 0, 0, o);
  }
  const faces = [[0, 1, 2, 3], [4, 7, 6, 5], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]];
  const c = v.reduce((a, q) => a.add(q), v3(0, 0, 0)).multiplyScalar(1 / 8);
  const pos = [];
  const tri = (a, b, d) => {
    const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(d, a));
    const mid = a.clone().add(b).add(d).multiplyScalar(1 / 3).sub(c);
    if (n.dot(mid) < 0) pos.push(a.x, a.y, a.z, d.x, d.y, d.z, b.x, b.y, b.z);
    else pos.push(a.x, a.y, a.z, b.x, b.y, b.z, d.x, d.y, d.z);
  };
  for (const [a, b, d, e] of faces) {
    tri(v[a], v[b], v[d]);
    tri(v[a], v[d], v[e]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return add(p, g, color, 0, 0, 0, o);
}
// Detailed build: the same 8-corner solid with its edges chamfered (each
// corner cut back along its three edges, then the convex hull): catches a
// thin line of light on every edge. Only for chunky solids; thin plates
// stay sharp. (The silhouette is unchanged: a few centimetres.)
const NB = [[1, 3, 4], [2, 0, 5], [3, 1, 6], [0, 2, 7], [5, 7, 0], [6, 4, 1], [7, 5, 2], [4, 6, 3]];
function bevelled(v) {
  let minLen = Infinity;
  for (let i = 0; i < 8; i++) for (const j of NB[i]) {
    const l = v[i].distanceTo(v[j]);
    if (l > 1e-4) minLen = Math.min(minLen, l);
  }
  if (!(minLen > 0.12)) return null;
  const b = Math.min(0.045, minLen * 0.16);
  const pts = [];
  for (let i = 0; i < 8; i++) for (const j of NB[i]) {
    const d = v[j].clone().sub(v[i]), l = d.length();
    pts.push(l > 1e-4 ? v[i].clone().addScaledVector(d, b / l) : v[i].clone());
  }
  try {
    const g = ni(new ConvexGeometry(pts));
    g.computeVertexNormals();
    return g;
  } catch {
    return null;
  }
}
// Axis box by centre-bottom, as a hexa (so it bakes like the rest).
export function box(p, w, h, d, color, x = 0, y = 0, z = 0, o) {
  const X = [x - w / 2, x + w / 2], Z = [z - d / 2, z + d / 2];
  return hexa(p, [v3(X[0], y, Z[0]), v3(X[1], y, Z[0]), v3(X[1], y, Z[1]), v3(X[0], y, Z[1]), v3(X[0], y + h, Z[0]), v3(X[1], y + h, Z[0]), v3(X[1], y + h, Z[1]), v3(X[0], y + h, Z[1])], color, o);
}
// A plate of thickness t laid on face quad q, pushed out along the face
// normal (away from `inside`).
export function panel(p, q, t, color, inside, o) {
  const n = new THREE.Vector3().subVectors(q[1], q[0]).cross(new THREE.Vector3().subVectors(q[3], q[0])).normalize();
  const mid = q.reduce((a, b) => a.add(b), v3(0, 0, 0)).multiplyScalar(0.25);
  if (inside && n.dot(mid.clone().sub(inside)) < 0) n.negate();
  const lift = (a, k) => a.clone().addScaledVector(n, k);
  return hexa(p, [lift(q[0], 0.002), lift(q[1], 0.002), lift(q[2], 0.002), lift(q[3], 0.002), lift(q[0], t), lift(q[1], t), lift(q[2], t), lift(q[3], t)], color, o);
}
// Glass pane on a face. (It used to carry painted white highlight
// stripes; they read as artificial lines, so the glass is plain now and
// its shine comes from the lighting. `stripes` is kept for callers.)
export function glass(p, q, inside, { tint = GLASS } = {}) {
  panel(p, q, 0.03, tint, inside, GLASS_OPTS);
}
// A chunky cartoon wheel (spins and steers: kept as a group).
export function wheel(p, x, z, r, w, rim = STEEL, tread = false) {
  const g = new THREE.Group();
  g.position.set(x, r, z);
  g.rotation.order = "YXZ";
  p.add(g);
  const s = Math.sign(x) || 1;
  const cyl = (rr, len, c, dx, seg) => {
    const m = add(g, ni(new THREE.CylinderGeometry(rr, rr, len, seg)), c, dx, 0, 0);
    m.rotation.z = Math.PI / 2;
    return m;
  };
  cyl(r, w, 0x1d1c21, 0, 12);
  cyl(r * 0.6, w + 0.03, rim, s * 0.01, 8);
  cyl(r * 0.22, w + 0.07, 0x55535c, s * 0.02, 6);
  if (DETAIL && !tread) {
    // Tyre: a sidewall step, a fine block tread; wheel: five spokes, hub
    // cap and nuts on a darker barrel.
    cyl(r * 0.86, w + 0.02, 0x26252b, 0, 12);
    for (let i = 0, n = 18; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const lug = add(g, ni(new THREE.BoxGeometry(w * 0.86, 0.03, r * 0.2)), 0x141317, 0, Math.sin(a) * (r - 0.004), Math.cos(a) * (r - 0.004));
      lug.rotation.x = -a;
    }
    cyl(r * 0.62, w + 0.04, 0x55535c, s * 0.005, 10);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const sp = add(g, ni(new THREE.BoxGeometry(0.04, r * 0.5, 0.08)), rim, s * (w / 2 + 0.035), Math.sin(a) * r * 0.3, Math.cos(a) * r * 0.3);
      sp.rotation.x = -a;
    }
    const ring = add(g, ni(new THREE.TorusGeometry(r * 0.56, 0.025, 4, 12)), rim, s * (w / 2 + 0.03), 0, 0);
    ring.rotation.y = Math.PI / 2;
    cyl(r * 0.16, w + 0.12, CHROME, s * 0.02, 8);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + 0.6;
      cyl(0.022, w + 0.14, 0x55535c, s * 0.02, 6).position.set(s * 0.02, Math.sin(a) * r * 0.1, Math.cos(a) * r * 0.1);
    }
  }
  if (tread)
    for (let i = 0, n = r > 0.7 ? 16 : 10; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const lug = add(g, new THREE.BoxGeometry(w * 0.9, 0.09, Math.min(0.22, r * 0.3)), 0x141317, 0, Math.sin(a) * (r + 0.02), Math.cos(a) * (r + 0.02));
      lug.rotation.x = -a;
    }
  (p.userData.wheels ||= []).push(g);
  return g;
}
// Square lamp with a chrome-free dark bezel.
export function lamp(p, w, h, x, y, z, color = 0xffe58a, o = LAMP, face = -1) {
  box(p, w + 0.08, h + 0.08, 0.06, TRIM, x, y - 0.04, z - face * 0.005);
  if (!DETAIL) {
    box(p, w, h, 0.08, color, x, y, z + face * 0.02, o);
    return;
  }
  // Detailed: a chrome reflector bowl, one or two glowing projector
  // lenses in it, a clear cover lens in front.
  box(p, w, h, 0.07, CHROME, x, y, z + face * 0.005);
  const n = w > 0.34 ? 2 : 1, rr = Math.min(h * 0.36, (w / n) * 0.34);
  for (let i = 0; i < n; i++) {
    const bx = x + (n === 2 ? (i ? 1 : -1) * w * 0.24 : 0);
    const m = add(p, ni(new THREE.CylinderGeometry(rr, rr * 1.15, 0.06, 10)), color, bx, y + h / 2, z + face * 0.045, o);
    m.rotation.x = Math.PI / 2;
  }
  box(p, w, h, 0.02, LENS, x, y, z + face * 0.075);
}
// A flat text decal (canvas texture), facing +x/-x/-z/+z or up.
export function decal(text, bg, fg, w, h, { font = "Arial Black", weight = 900 } = {}) {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = Math.max(32, Math.round((256 * h) / w));
  const g = c.getContext("2d");
  if (bg) {
    g.fillStyle = bg;
    g.fillRect(0, 0, c.width, c.height);
  }
  g.fillStyle = fg;
  g.font = `${weight} ${Math.round(c.height * 0.66)}px "${font}", Impact, sans-serif`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(text, c.width / 2, c.height / 2 + 2);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t, transparent: !bg }));
}
// A police star badge decal.
export function badge(size = 0.5) {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  g.fillStyle = "#1f3f8f";
  g.beginPath();
  g.moveTo(64, 6);
  g.lineTo(118, 26);
  g.lineTo(108, 92);
  g.lineTo(64, 122);
  g.lineTo(20, 92);
  g.lineTo(10, 26);
  g.closePath();
  g.fill();
  g.fillStyle = "#f5c01a";
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 18 : 40;
    g.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r);
  }
  g.closePath();
  g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ map: t, transparent: true }));
}
// Bake a model, keeping textured decals (and blinking lenses) as their own
// meshes: the colour bake would drop their textures.
// (Material test pass, render/pbr.js: buildRaw(make) builds a model
// without baking, so its parts can get their own surface materials.)
let RAW = false, DETAIL = false;
// Detailed build (material pass): the same model with bevelled solids, a
// hollow cabin with an interior, set-in glass, detailed wheels, lamps,
// grille and bumpers; unbaked like buildRaw.
export function buildDetailed(make) {
  DETAIL = true;
  try {
    return buildRaw(make);
  } finally {
    DETAIL = false;
  }
}
export function buildRaw(make) {
  RAW = true;
  try {
    return make();
  } finally {
    RAW = false;
  }
}
export function bake(g, keep = []) {
  if (RAW) return;
  const decals = [];
  g.traverse((o) => {
    if (o.isMesh && o.material?.map) decals.push(o);
  });
  bakeVehicle(g, [...keep, ...decals]);
}
export function sideDecal(g, mesh, x, y, z) {
  for (const s of [-1, 1]) {
    const m = s < 0 ? mesh : mesh.clone();
    m.position.set(s * x, y, z);
    m.rotation.y = (s * Math.PI) / 2;
    g.add(m);
  }
}
// Red/blue light bar lenses (the renderer blinks them: kept unbaked).
export function lightBar(g, y, z, w = 1.4, d = 0.38) {
  box(g, w, 0.1, d, TRIM, 0, y, z);
  const lens = (color, emissive, x) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w * 0.4, 0.2, d - 0.04), new THREE.MeshStandardMaterial({ color, emissive, emissiveIntensity: 0.9, flatShading: true }));
    m.position.set(x, y + 0.2, z);
    g.add(m);
    return m;
  };
  const red = lens(0xff2a3c, 0xff2040, -w * 0.27);
  const blue = lens(0x2a6dff, 0x2a60ff, w * 0.27);
  box(g, w * 0.14, 0.2, d - 0.04, 0xf4f4f0, 0, y + 0.1, z);
  return { red, blue };
}

// ------------------------------------------------------------- the shell
// A tall-cabin car shell. Returns the group and the named faces so each
// model can lay its own decals, stripes and parts on it.
//   W, L       width and length of the lower body
//   clear      lower body bottom; belt its top (hood height at the cabin)
//   hood       hood length (front of body to the windshield base)
//   tail       rear overhang behind the cabin base
//   cabH       cabin height above the belt
//   lean       how far the windshield top leans back
//   taper      cabin top width / bottom width
export function shell(opts) {
  const o = {
    W: 1.86, L: 3.0, clear: 0.32, belt: 1.02, hood: 0.42, tail: 0.12, cabH: 1.66, lean: 0.56, backLean: 0.1, taper: 0.74,
    noseDrop: 0.06, body: 0xf1ead8, cabin: null, roof: null, r: 0.44, wheelZ: null, rim: STEEL, tread: false, wheelW: 0.38,
    ...opts,
  };
  const g = new THREE.Group();
  const { W, L, clear, belt } = o;
  const zf = -L / 2, zb = L / 2;
  // Lower body: a slab whose front top edge drops toward the nose (a
  // short sloped hood) and whose front face leans in a little.
  const lb = [
    v3(-W / 2, clear, zf + 0.06), v3(W / 2, clear, zf + 0.06), v3(W / 2, clear, zb), v3(-W / 2, clear, zb),
    v3(-W / 2, belt - o.noseDrop, zf), v3(W / 2, belt - o.noseDrop, zf), v3(W / 2, belt, zb), v3(-W / 2, belt, zb),
  ];
  hexa(g, lb, o.body);
  // Cabin: tapered, windshield leaning far back, rear nearly upright.
  const cf = zf + o.hood, cb = zb - o.tail, top = belt + o.cabH;
  const w0 = W - 0.04, w1 = W * o.taper;
  const cab = {
    bl: v3(-w0 / 2, belt, cf), br: v3(w0 / 2, belt, cf), rbl: v3(-w0 / 2, belt, cb), rbr: v3(w0 / 2, belt, cb),
    tl: v3(-w1 / 2, top, cf + o.lean), tr: v3(w1 / 2, top, cf + o.lean), rtl: v3(-w1 / 2, top, cb - o.backLean), rtr: v3(w1 / 2, top, cb - o.backLean),
  };
  const cabColor = o.cabin ?? o.body;
  if (!DETAIL) hexa(g, [cab.bl, cab.br, cab.rbr, cab.rbl, cab.tl, cab.tr, cab.rtr, cab.rtl], cabColor);
  const inside = v3(0, (belt + top) / 2, (cf + cb) / 2);
  const faces = {
    front: [cab.bl, cab.br, cab.tr, cab.tl],
    back: [cab.rbr, cab.rbl, cab.rtl, cab.rtr],
    left: [cab.rbl, cab.bl, cab.tl, cab.rtl],
    right: [cab.br, cab.rbr, cab.rtr, cab.tr],
    top: [cab.tl, cab.tr, cab.rtr, cab.rtl],
  };
  // Roof cap, a touch proud of the cabin.
  const rc = o.roof ?? cabColor;
  const tq = faces.top;
  hexa(g, [tq[0].clone().add(v3(-0.04, 0, -0.04)), tq[1].clone().add(v3(0.04, 0, -0.04)), tq[2].clone().add(v3(0.04, 0, 0.04)), tq[3].clone().add(v3(-0.04, 0, 0.04)),
    tq[0].clone().add(v3(-0.02, 0.1, -0.02)), tq[1].clone().add(v3(0.02, 0.1, -0.02)), tq[2].clone().add(v3(0.02, 0.1, 0.02)), tq[3].clone().add(v3(-0.02, 0.1, 0.02))], rc);
  // Glass: an oversized windshield, tall side windows split by a B pillar,
  // a rear window.
  const WIN = {
    front: [[0.08, 0.92, 0.06, 0.93]],
    left: [[0.06, 0.47, 0.1, 0.9], [0.55, 0.94, 0.1, 0.9]],
    right: [[0.06, 0.45, 0.1, 0.9], [0.53, 0.94, 0.1, 0.9]],
    back: [[0.12, 0.88, 0.2, 0.88]],
  };
  if (DETAIL) hollowCabin(g, faces, inside, WIN, cabColor, { cf, cb, belt, top, w0, w1, lean: o.lean });
  else for (const [f, list] of Object.entries(WIN)) for (const [u0, u1, v0, v1] of list) glass(g, subQuad(faces[f], u0, u1, v0, v1), inside);
  // Wipers, mirrors.
  for (const u of [0.28, 0.62]) panel(g, subQuad(faces.front, u, u + 0.2, 0.06, 0.1, 0.03), 0.06, TRIM, inside);
  // Big cartoon side mirrors on short stalks.
  for (const s of [-1, 1]) {
    box(g, 0.2, 0.06, 0.08, TRIM, s * (W / 2 + 0.06), belt + 0.34, cf + 0.28);
    box(g, 0.12, 0.34, 0.26, TRIM, s * (W / 2 + 0.18), belt + 0.24, cf + 0.28);
  }
  // Wheels at the corners.
  const wz = o.wheelZ ?? L / 2 - o.r - 0.05;
  for (const z of [-wz, wz]) for (const s of [-1, 1]) wheel(g, s * (W / 2 - 0.1), z, o.r, o.wheelW, o.rim, o.tread);
  if (DETAIL) {
    // Angular wheel-arch liners (dark recesses behind the tyres) and the
    // belt height for the joint shading (pbr.js).
    for (const z of [-wz, wz]) for (const sx of [-1, 1]) {
      const x0 = sx * (W / 2 - 0.004), x1 = sx * (W / 2 + 0.012), lo = clear, hi = Math.min(belt - 0.08, o.r * 2 + 0.06);
      const a = o.r + 0.12, c = o.r * 0.6;
      hexa(g, [v3(x0, lo, z - a), v3(x1, lo, z - a), v3(x1, lo, z + a), v3(x0, lo, z + a), v3(x0, hi, z - c), v3(x1, hi, z - c), v3(x1, hi, z + c), v3(x0, hi, z + c)], RUBBER);
    }
    g.userData.belt = belt;
  }
  return { g, o, faces, inside, cab, zf, zb, cf, cb, top, belt };
}
// Detailed build: the cabin as a hollow frame (pillars and rails around
// the window openings, a roof panel), the glass set into it with rubber
// mouldings, and a simple interior seen through the glass: dashboard,
// steering wheel, two front seats, a rear bench, a dark headliner.
function hollowCabin(g, faces, inside, WIN, color, c) {
  const len = (a, b) => a.distanceTo(b);
  for (const [f, list] of Object.entries(WIN)) {
    const q = faces[f];
    const W = len(q[0], q[1]), H = len(q[0], q[3]);
    const ws = [...list].sort((a, b) => a[0] - b[0]);
    const v0 = Math.min(...ws.map((w) => w[2])), v1 = Math.max(...ws.map((w) => w[3]));
    // Frame strips: below and above the openings, then the posts between.
    panel(g, subQuad(q, 0, 1, 0, v0), 0.05, color, inside);
    panel(g, subQuad(q, 0, 1, v1, 1), 0.05, color, inside);
    let u = 0;
    for (const [a, b] of ws) {
      if (a > u) panel(g, subQuad(q, u, a, v0, v1), 0.05, color, inside);
      u = b;
    }
    if (u < 1) panel(g, subQuad(q, u, 1, v0, v1), 0.05, color, inside);
    for (const [a, b, va, vb] of ws) {
      // Glass, set back from the frame face; a rubber moulding round it.
      panel(g, subQuad(q, a, b, va, vb), 0.022, GLASS, inside, GLASS_OPTS);
      const du = 0.028 / W, dv = 0.028 / H;
      for (const qq of [subQuad(q, a, b, va, va + dv), subQuad(q, a, b, vb - dv, vb), subQuad(q, a, a + du, va, vb), subQuad(q, b - du, b, va, vb)]) panel(g, qq, 0.036, RUBBER, inside);
    }
  }
  panel(g, faces.top, 0.03, color, inside);
  // Interior (local frame: front -z; driver on the left, -x).
  const { cf, cb, belt, top, w0, w1, lean } = c;
  const L = cb - cf;
  box(g, w0 - 0.08, 0.04, L - 0.06, DASH, 0, belt + 0.002, (cf + cb) / 2); // floor
  box(g, w1 - 0.1, 0.03, L - lean - 0.2, DASH, 0, top - 0.06, (cf + lean + cb) / 2 + 0.02); // headliner
  const dz = cf + 0.12 + lean * 0.15;
  hexa(g, [v3(-w0 / 2 + 0.06, belt, dz - 0.08), v3(w0 / 2 - 0.06, belt, dz - 0.08), v3(w0 / 2 - 0.06, belt, dz + 0.32), v3(-w0 / 2 + 0.06, belt, dz + 0.32),
    v3(-w0 / 2 + 0.08, belt + 0.38, dz + 0.1), v3(w0 / 2 - 0.08, belt + 0.38, dz + 0.1), v3(w0 / 2 - 0.08, belt + 0.3, dz + 0.42), v3(-w0 / 2 + 0.08, belt + 0.3, dz + 0.42)], DASH);
  const sw = add(g, ni(new THREE.TorusGeometry(0.15, 0.028, 4, 10)), 0x1f1e24, -w0 * 0.22, belt + 0.5, dz + 0.5);
  sw.rotation.x = -0.55;
  box(g, 0.05, 0.05, 0.22, 0x1f1e24, -w0 * 0.22, belt + 0.38, dz + 0.4);
  const seat = (x, z, wd) => {
    box(g, wd, 0.2, 0.46, INTERIOR, x, belt + 0.08, z);
    hexa(g, [v3(x - wd / 2, belt + 0.26, z + 0.18), v3(x + wd / 2, belt + 0.26, z + 0.18), v3(x + wd / 2, belt + 0.26, z + 0.32), v3(x - wd / 2, belt + 0.26, z + 0.32),
      v3(x - wd / 2 + 0.03, belt + 0.92, z + 0.3), v3(x + wd / 2 - 0.03, belt + 0.92, z + 0.3), v3(x + wd / 2 - 0.03, belt + 0.92, z + 0.42), v3(x - wd / 2 + 0.03, belt + 0.92, z + 0.42)], INTERIOR);
  };
  const fz = cf + L * 0.42;
  seat(-w0 * 0.22, fz, 0.5);
  seat(w0 * 0.22, fz, 0.5);
  for (const x of [-w0 * 0.22, w0 * 0.22]) box(g, 0.28, 0.16, 0.1, INTERIOR, x, belt + 0.96, fz + 0.38); // headrests
  seat(0, Math.min(cb - 0.5, fz + 0.78), w0 - 0.24);
}
// Common lower-body face details: grille, lamps, bumpers, taillights,
// door seams and handles.
export function faceKit(s, { grille = 0x55535c, bumper = STEEL, lampW = 0.44, lampH = 0.3, round = false, bumperH = 0.26, grilleW = 0.78 } = {}) {
  const { g, o, zf, zb } = s;
  const fy = o.clear + 0.16;
  const fh = Math.max(0.3, o.belt - o.noseDrop - fy - 0.1);
  if (DETAIL) {
    // A recessed grille: dark back plate, chrome surround, deep slats.
    box(g, grilleW, fh, 0.04, 0x141317, 0, fy, zf + 0.04);
    for (const [w, h, x, y] of [[grilleW + 0.06, 0.04, 0, fy - 0.03], [grilleW + 0.06, 0.04, 0, fy + fh - 0.01], [0.04, fh, -grilleW / 2 - 0.01, fy], [0.04, fh, grilleW / 2 + 0.01, fy]]) box(g, w, h, 0.1, CHROME, x, y, zf + 0.0);
    for (let i = 0; i < 4; i++) box(g, grilleW - 0.06, 0.035, 0.12, grille, 0, fy + 0.07 + (i * (fh - 0.14)) / 3, zf + 0.02);
    box(g, 0.035, fh - 0.04, 0.11, grille, 0, fy + 0.02, zf + 0.02);
  } else {
    box(g, grilleW, fh, 0.08, TRIM, 0, fy, zf + 0.02);
    for (let i = 0; i < 4; i++) box(g, grilleW - 0.08, 0.04, 0.1, grille, 0, fy + 0.05 + (i * (fh - 0.1)) / 3, zf + 0.0);
  }
  // Where the lamps are (night.js puts its glow dots on them).
  g.userData.lamps = {
    head: [o.W / 2 - 0.3, round ? fy + 0.2 : fy + fh - lampH / 2 - 0.02, zf - 0.06],
    tail: [o.W / 2 - 0.26, o.clear + 0.48, zb + 0.03],
  };
  for (const sx of [-1, 1]) {
    if (round) {
      const m = add(g, ni(new THREE.CylinderGeometry(lampH, lampH, 0.1, 10)), 0xfff3c4, sx * (o.W / 2 - 0.3), fy + 0.2, zf - 0.02, LAMP);
      m.rotation.x = Math.PI / 2;
    } else lamp(g, lampW, lampH, sx * (o.W / 2 - 0.3), fy + fh - lampH - 0.02, zf + 0.0);
    box(g, 0.14, 0.12, 0.08, 0xffa020, sx * (o.W / 2 - 0.08), fy + 0.12, zf + 0.03, { emissive: 0xff8a00, emissiveIntensity: 0.4 }); // turn signal
    box(g, 0.32, 0.24, 0.07, 0xd8202c, sx * (o.W / 2 - 0.26), o.clear + 0.36, zb - 0.02, TAIL);
    if (DETAIL) {
      // Tail lamp: a dark bezel, a reversing lamp segment, a clear red cover.
      box(g, 0.38, 0.3, 0.05, TRIM, sx * (o.W / 2 - 0.26), o.clear + 0.33, zb - 0.03);
      box(g, 0.1, 0.24, 0.075, 0xf2f2ee, sx * (o.W / 2 - 0.26) - sx * 0.11, o.clear + 0.36, zb - 0.015);
      box(g, 0.34, 0.03, 0.08, TRIM, sx * (o.W / 2 - 0.26), o.clear + 0.47, zb - 0.01);
    }
  }
  box(g, o.W + 0.06, bumperH, 0.18, bumper, 0, o.clear - 0.08, zf - 0.05);
  box(g, o.W + 0.04, bumperH * 0.9, 0.16, bumper, 0, o.clear - 0.08, zb + 0.04);
  if (DETAIL) {
    // Bumpers in layers: a black lower lip and corner blocks, plate
    // recesses with white plates.
    box(g, o.W - 0.1, 0.08, 0.24, RUBBER, 0, o.clear - 0.16, zf - 0.06);
    box(g, o.W - 0.1, 0.08, 0.22, RUBBER, 0, o.clear - 0.16, zb + 0.05);
    for (const [z, d] of [[zf - 0.15, -1], [zb + 0.13, 1]]) {
      box(g, 0.52, 0.18, 0.03, TRIM, 0, o.clear - 0.06, z + d * 0.005);
      box(g, 0.46, 0.13, 0.03, 0xf4f4f0, 0, o.clear - 0.035, z + d * 0.02);
    }
  }
  // Door seams and handles (thin dark plates on the sides).
  for (const sx of [-1, 1]) {
    const x = sx * (o.W / 2 + 0.005);
    box(g, 0.02, o.belt - o.clear - 0.12, 0.03, TRIM, x, o.clear + 0.06, s.cf + 0.05);
    box(g, 0.02, o.belt - o.clear - 0.12, 0.03, TRIM, x, o.clear + 0.06, (s.cf + s.cb) / 2 + 0.1);
    box(g, 0.03, 0.06, 0.22, TRIM, x, o.belt - 0.22, s.cf + 0.4);
  }
}
// Racing stripes along the hood, cabin top and tail.
export function stripes(s, color, xs = [-0.22, 0.22], wd = 0.2) {
  const { g, o, faces, inside, zf, cf } = s;
  for (const x of xs) {
    const y0 = o.belt - o.noseDrop, y1 = o.belt;
    hexa(g, [v3(x - wd / 2, y0 + 0.004, zf + 0.02), v3(x + wd / 2, y0 + 0.004, zf + 0.02), v3(x + wd / 2, y1 + 0.004, cf), v3(x - wd / 2, y1 + 0.004, cf),
      v3(x - wd / 2, y0 + 0.02, zf + 0.02), v3(x + wd / 2, y0 + 0.02, zf + 0.02), v3(x + wd / 2, y1 + 0.02, cf), v3(x - wd / 2, y1 + 0.02, cf)], color);
    const u = (x + o.W * o.taper * 0.5) / (o.W * o.taper);
    panel(g, subQuad(faces.top, u - wd / (2 * o.W * o.taper), u + wd / (2 * o.W * o.taper), 0, 1), 0.13, color, inside);
  }
}

// ======================================================= PLAYER VEHICLES
// Coupe: pink, white racing stripes, angular lamps, a sharp front bumper
// and a rear spoiler; the cabin as tall as the police car's.
export function coupe() {
  const PINK = 0xf0479a;
  const s = shell({ body: PINK, cabin: PINK, roof: 0xffffff, hood: 0.52 });
  faceKit(s, { bumper: 0xf4f4f0, lampW: 0.42, lampH: 0.18 });
  stripes(s, 0xffffff);
  const { g, o, zb, cb } = s;
  // Chin splitter and a spoiler on the tail.
  box(g, o.W + 0.2, 0.06, 0.34, TRIM, 0, o.clear - 0.14, s.zf - 0.14);
  for (const x of [-0.7, 0.7]) box(g, 0.08, 0.36, 0.1, TRIM, x, o.belt, zb - 0.12);
  hexa(g, [v3(-1.05, o.belt + 0.36, zb - 0.32), v3(1.05, o.belt + 0.36, zb - 0.32), v3(1.05, o.belt + 0.36, zb + 0.06), v3(-1.05, o.belt + 0.36, zb + 0.06),
    v3(-1.05, o.belt + 0.46, zb - 0.28), v3(1.05, o.belt + 0.46, zb - 0.28), v3(1.05, o.belt + 0.52, zb + 0.08), v3(-1.05, o.belt + 0.52, zb + 0.08)], PINK);
  const num = decal("01", "#ffffff", "#e0367a", 0.4, 0.3);
  sideDecal(g, num, o.W / 2 + 0.03, o.belt + 0.25, cb - 0.3);
  bake(g);
  return scaled(g);
}
// Supercar: yellow with black accents, a very short angular wedge nose,
// black air intakes, slit lamps, a big rear wing; the cabin stays tall.
export function supercar() {
  const YEL = 0xffcf1f, BLK = 0x1f1e24;
  const s = shell({ body: YEL, cabin: YEL, roof: BLK, W: 1.94, L: 3.15, hood: 0.66, noseDrop: 0.4, belt: 0.88, clear: 0.24, cabH: 1.56, lean: 0.7, r: 0.44, wheelW: 0.44 });
  const { g, o, zf, zb, faces, inside } = s;
  // Slit headlamps on the wedge, black intakes, splitter, side intakes.
  for (const sx of [-1, 1]) {
    lamp(g, 0.46, 0.1, sx * 0.6, o.clear + 0.26, zf + 0.02);
    box(g, 0.42, 0.22, 0.1, BLK, sx * 0.55, o.clear + 0.0, zf - 0.02);
    hexa(g, [v3(sx * (o.W / 2 + 0.01), o.clear + 0.12, 0.1), v3(sx * (o.W / 2 + 0.06), o.clear + 0.12, 0.1), v3(sx * (o.W / 2 + 0.06), o.clear + 0.12, 0.9), v3(sx * (o.W / 2 + 0.01), o.clear + 0.12, 0.9),
      v3(sx * (o.W / 2 + 0.01), o.belt - 0.18, 0.5), v3(sx * (o.W / 2 + 0.06), o.belt - 0.18, 0.5), v3(sx * (o.W / 2 + 0.06), o.belt - 0.18, 0.9), v3(sx * (o.W / 2 + 0.01), o.belt - 0.18, 0.9)], BLK);
    box(g, 0.36, 0.2, 0.07, 0xd8202c, sx * (o.W / 2 - 0.26), o.clear + 0.34, zb - 0.02, TAIL);
  }
  g.userData.lamps = { head: [0.6, o.clear + 0.31, zf - 0.04], tail: [o.W / 2 - 0.26, o.clear + 0.44, zb + 0.03] };
  box(g, 0.5, 0.14, 0.1, BLK, 0, o.clear + 0.0, zf - 0.02);
  box(g, o.W + 0.1, 0.06, 0.24, BLK, 0, o.clear - 0.12, zf - 0.08);
  box(g, o.W + 0.06, 0.2, 0.2, BLK, 0, o.clear - 0.06, zb + 0.04);
  // Black hood stripes and the big wing on struts.
  stripes(s, BLK, [-0.26, 0.26], 0.16);
  for (const x of [-0.6, 0.6]) box(g, 0.08, 0.52, 0.12, BLK, x, o.belt, zb - 0.14);
  hexa(g, [v3(-1.15, o.belt + 0.52, zb - 0.4), v3(1.15, o.belt + 0.52, zb - 0.4), v3(1.15, o.belt + 0.52, zb + 0.1), v3(-1.15, o.belt + 0.52, zb + 0.1),
    v3(-1.15, o.belt + 0.6, zb - 0.36), v3(1.15, o.belt + 0.6, zb - 0.36), v3(1.15, o.belt + 0.7, zb + 0.12), v3(-1.15, o.belt + 0.7, zb + 0.12)], BLK);
  for (const sx of [-1, 1]) box(g, 0.06, 0.3, 0.56, BLK, sx * 1.15, o.belt + 0.46, zb - 0.15);
  void faces, inside;
  bake(g);
  return scaled(g);
}

// ============================================================ POLICE UNITS
// Standard police car: black-and-white, extremely tall cabin, short nose
// and tail, angular grille, red/blue light bar, door badge and POLICE.
export function policeCarV20B() {
  return patrolV20();
}
export const policeCarClassic = () => policeCar();
export function policeCar() {
  // Classic black-and-white: hood, trunk, nose and tail black; the doors
  // (a white panel along each side between the axles) and the cabin and
  // roof white.
  const BLK = 0x19191e, WHT = 0xf6f6f2; // (BLK: black paint, not trim plastic)
  const s = shell({ body: BLK, cabin: WHT, roof: WHT });
  faceKit(s, { bumper: 0x8c9198, grille: 0x8c9198 });
  const { g, o, cf, cb } = s;
  // The white doors fill the side between the wheel arches.
  const wz = o.L / 2 - o.r - 0.05, dz0 = -wz + o.r + 0.06, dz1 = wz - o.r - 0.06;
  for (const sx of [-1, 1]) {
    const x0 = sx * (o.W / 2 - 0.004), x1 = sx * (o.W / 2 + 0.008), y0 = o.clear + 0.05, y1 = o.belt - 0.004, z0 = dz0, z1 = dz1;
    hexa(g, [v3(x0, y0, z0), v3(x1, y0, z0), v3(x1, y0, z1), v3(x0, y0, z1), v3(x0, y1, z0), v3(x1, y1, z0), v3(x1, y1, z1), v3(x0, y1, z1)], WHT);
    // Door seams and handles again on top of the white panel.
    box(g, 0.02, 0.05, 0.16, BLK, sx * (o.W / 2 + 0.014), o.belt - 0.16, dz0 + 0.16);
  }
  // On the white doors: the star badge over POLICE.
  sideDecal(g, decal("POLICE", null, "#1f1e24", 0.82, 0.24), o.W / 2 + 0.03, o.clear + 0.2, 0);
  sideDecal(g, badge(0.28), o.W / 2 + 0.03, o.clear + 0.51, 0);
  // Push bar.
  for (const x of [-0.42, 0.42]) box(g, 0.08, 0.5, 0.08, TRIM, x, o.clear - 0.12, s.zf - 0.24);
  box(g, 1.0, 0.07, 0.08, TRIM, 0, o.clear + 0.26, s.zf - 0.24);
  const lens = lightBar(g, s.top + 0.1, (s.cf + s.o.lean + s.cb) / 2 - 0.1);
  // POLICE across the roof for the camera above.
  const roofText = decal("POLICE", null, "#1f1e24", 1.1, 0.3);
  roofText.rotation.set(-Math.PI / 2, 0, Math.PI / 2);
  roofText.position.set(0, s.top + 0.112, cb - 0.55);
  g.add(roofText);
  bake(g, [lens.red, lens.blue]);
  const out = scaled(g);
  out.userData.red = lens.red;
  out.userData.blue = lens.blue;
  return out;
}
// Police armored truck: van proportions (tall windshield, very short nose),
// dark navy armour panels with rivets, a reinforced bumper with yellow /
// black warning stripes, caged side windows, light bar, POLICE.
export function policeArmored() {
  const NV = 0x27324f, PL = 0x334064, YEL = 0xf5c01a;
  const s = shell({ body: NV, cabin: NV, roof: PL, W: 2.16, L: 3.35, clear: 0.42, belt: 1.36, hood: 0.36, tail: 0.04, cabH: 1.66, lean: 0.34, backLean: 0.02, taper: 0.88, noseDrop: 0.06, r: 0.5, wheelW: 0.46, rim: 0x6a717b });
  faceKit(s, { bumper: 0x1d1c22, grille: 0x6a717b, lampW: 0.32, lampH: 0.2, bumperH: 0.4 });
  const { g, o, faces, inside, zf, zb, cf, cb } = s;
  // Warning stripes across the ram bumper.
  for (let i = 0; i < 7; i++) {
    const x = -o.W / 2 + 0.12 + i * 0.34;
    hexa(g, [v3(x, o.clear - 0.08, zf - 0.215), v3(x + 0.16, o.clear - 0.08, zf - 0.215), v3(x + 0.16, o.clear - 0.08, zf - 0.2), v3(x, o.clear - 0.08, zf - 0.2),
      v3(x + 0.12, o.clear + 0.32, zf - 0.215), v3(x + 0.28, o.clear + 0.32, zf - 0.215), v3(x + 0.28, o.clear + 0.32, zf - 0.2), v3(x + 0.12, o.clear + 0.32, zf - 0.2)], YEL);
  }
  // Armour plates and rivets on the cabin sides; cages over the windows.
  for (const side of ["left", "right"]) {
    const q = faces[side];
    panel(g, subQuad(q, 0.03, 0.97, 0.0, 0.08), 0.05, PL, inside);
    for (let i = 0; i < 6; i++) for (const v of [0.04, 0.95]) panel(g, subQuad(q, 0.08 + i * 0.165, 0.11 + i * 0.165, v, v + 0.03), 0.08, 0x8a92a0, inside);
    for (let i = 0; i < 4; i++) panel(g, subQuad(q, 0.1 + i * 0.1, 0.12 + i * 0.1, 0.12, 0.88), 0.07, 0x1d1c22, inside);
  }
  for (const sx of [-1, 1]) for (let i = 0; i < 4; i++) box(g, 0.05, 0.05, 0.05, 0x8a92a0, sx * (o.W / 2 + 0.02), o.clear + 0.5, cf + 0.2 + i * 0.75);
  sideDecal(g, decal("POLICE", null, "#f4f4f0", 1.2, 0.34), o.W / 2 + 0.03, o.clear + 0.5, (cf + cb) / 2 + 0.25);
  sideDecal(g, badge(0.5), o.W / 2 + 0.03, o.clear + 0.5, cf + 0.35);
  // Roof gear, lamps and light bar.
  box(g, 0.9, 0.16, 0.7, 0x1d1c22, 0, s.top + 0.1, cb - 0.6);
  const lens = lightBar(g, s.top + 0.1, cf + s.o.lean + 0.25, 1.7);
  void zb;
  bake(g, [lens.red, lens.blue]);
  const out = scaled(g);
  out.userData.red = lens.red;
  out.userData.blue = lens.blue;
  return out;
}

// --------------------------------------------------------- the helicopter
// Police helicopter body for render/helicopter.js (pieceGeometry build):
// a tall, compact angular cockpit with oversized windows, short fuselage,
// a clearly defined tail boom and fin, skids, a searchlight under the
// nose; white and blue. Nose toward -z, same size as before.
export function heliBody(g) {
  const WHT = 0xf6f6f2, BLU = 0x2552b8, D = 0x2b2a30;
  // Fuselage: a tapered angular pod (wide bottom, narrower top).
  hexa(g, [v3(-1.15, -0.9, -1.4), v3(1.15, -0.9, -1.4), v3(1.15, -0.9, 2.1), v3(-1.15, -0.9, 2.1),
    v3(-0.95, 1.9, -0.2), v3(0.95, 1.9, -0.2), v3(0.95, 1.9, 1.9), v3(-0.95, 1.9, 1.9)], WHT);
  // Blue belly band and lower sides.
  hexa(g, [v3(-1.17, -0.92, -1.42), v3(1.17, -0.92, -1.42), v3(1.17, -0.92, 2.12), v3(-1.17, -0.92, 2.12),
    v3(-1.12, -0.25, -1.1), v3(1.12, -0.25, -1.1), v3(1.12, -0.25, 2.12), v3(-1.12, -0.25, 2.12)], BLU);
  // Nose: a slanted angular cockpit, mostly glass.
  const nose = [v3(-1.1, -0.9, -2.5), v3(1.1, -0.9, -2.5), v3(1.15, -0.9, -1.4), v3(-1.15, -0.9, -1.4),
    v3(-0.8, 1.5, -1.0), v3(0.8, 1.5, -1.0), v3(0.95, 1.9, -0.2), v3(-0.95, 1.9, -0.2)];
  hexa(g, nose, WHT);
  const inside = v3(0, 0.4, -0.6);
  glass(g, subQuad([nose[0], nose[1], nose[5], nose[4]], 0.06, 0.94, 0.25, 0.96), inside);
  glass(g, subQuad([nose[4], nose[5], nose[6], nose[7]], 0.08, 0.92, 0.05, 0.85), inside, { stripes: 1 });
  for (const sx of [-1, 1]) {
    const q = sx < 0 ? [nose[3], nose[0], nose[4], nose[7]] : [nose[1], nose[2], nose[6], nose[5]];
    glass(g, subQuad(q, 0.1, 0.92, 0.32, 0.92), inside, { stripes: 1 });
    // Big side door windows.
    const side = sx < 0 ? [v3(-1.15, -0.9, 2.1), v3(-1.15, -0.9, -1.4), v3(-0.95, 1.9, -0.2), v3(-0.95, 1.9, 1.9)] : [v3(1.15, -0.9, -1.4), v3(1.15, -0.9, 2.1), v3(0.95, 1.9, 1.9), v3(0.95, 1.9, -0.2)];
    glass(g, subQuad(side, sx < 0 ? 0.42 : 0.1, sx < 0 ? 0.9 : 0.58, 0.45, 0.88), v3(0, 0.4, 0.4), { stripes: 1 });
  }
  // Engine housing, mast.
  hexa(g, [v3(-0.7, 1.9, 0.0), v3(0.7, 1.9, 0.0), v3(0.7, 1.9, 2.0), v3(-0.7, 1.9, 2.0), v3(-0.5, 2.5, 0.3), v3(0.5, 2.5, 0.3), v3(0.5, 2.5, 1.8), v3(-0.5, 2.5, 1.8)], 0xdfe3ea);
  box(g, 0.24, 0.6, 0.24, 0x55585f, 0, 2.5, 0.4);
  // Tail boom (tapering), fin, stabiliser, blue stripe.
  hexa(g, [v3(-0.45, 0.4, 1.9), v3(0.45, 0.4, 1.9), v3(0.2, 0.75, 6.7), v3(-0.2, 0.75, 6.7), v3(-0.45, 1.3, 1.9), v3(0.45, 1.3, 1.9), v3(0.2, 1.15, 6.7), v3(-0.2, 1.15, 6.7)], WHT);
  hexa(g, [v3(-0.47, 0.92, 1.95), v3(0.47, 0.92, 1.95), v3(0.22, 0.92, 6.7), v3(-0.22, 0.92, 6.7), v3(-0.47, 1.08, 1.95), v3(0.47, 1.08, 1.95), v3(0.22, 1.02, 6.7), v3(-0.22, 1.02, 6.7)], BLU);
  hexa(g, [v3(-0.12, 0.8, 6.1), v3(0.12, 0.8, 6.1), v3(0.12, 0.8, 6.9), v3(-0.12, 0.8, 6.9), v3(-0.1, 2.5, 6.6), v3(0.1, 2.5, 6.6), v3(0.1, 2.5, 7.1), v3(-0.1, 2.5, 7.1)], BLU);
  box(g, 2.0, 0.1, 0.5, WHT, 0, 1.0, 5.7);
  // Skids.
  for (const sx of [-1, 1]) {
    box(g, 0.14, 0.12, 4.0, 0x6a6e76, sx * 1.2, -1.45, 0.3);
    hexa(g, [v3(sx * 1.2 - 0.07, -1.45, -1.62), v3(sx * 1.2 + 0.07, -1.45, -1.62), v3(sx * 1.2 + 0.07, -1.33, -1.7), v3(sx * 1.2 - 0.07, -1.33, -1.7),
      v3(sx * 1.2 - 0.07, -1.3, -2.05), v3(sx * 1.2 + 0.07, -1.3, -2.05), v3(sx * 1.2 + 0.07, -1.2, -2.0), v3(sx * 1.2 - 0.07, -1.2, -2.0)], 0x6a6e76);
    for (const z of [-0.7, 1.3]) box(g, 0.1, 0.62, 0.1, 0x6a6e76, sx * 1.08, -1.4, z);
  }
  // Searchlight under the nose.
  box(g, 0.44, 0.3, 0.44, D, 0, -1.2, -1.7);
  box(g, 0.32, 0.22, 0.06, 0xfff3c4, 0, -1.16, -1.95, LAMP);
}

// Mini car: red, twin white stripes, an extremely short wheelbase, a tall
// narrow cabin, small wheels, round lamps and a bar of roof lamps.
export function miniCar() {
  const RED = 0xe0262e;
  const s = shell({ body: RED, cabin: RED, roof: 0xffffff, W: 1.74, L: 2.6, hood: 0.36, tail: 0.08, cabH: 1.74, taper: 0.76, r: 0.36, wheelW: 0.32, wheelZ: 0.9 });
  faceKit(s, { round: true, lampH: 0.17, grilleW: 0.6, bumper: 0xf4f4f0 });
  stripes(s, 0xffffff, [-0.18, 0.18], 0.16);
  const { g, o, top, cf, cb } = s;
  // Roof lamp bar: three round lamps on a black rail.
  box(g, 1.2, 0.08, 0.16, TRIM, 0, top + 0.1, cf + o.lean + 0.18);
  for (const x of [-0.38, 0, 0.38]) {
    const m = add(g, ni(new THREE.CylinderGeometry(0.16, 0.16, 0.12, 10)), 0xffe58a, x, top + 0.34, cf + o.lean + 0.14, LAMP);
    m.rotation.x = Math.PI / 2;
    const r = add(g, ni(new THREE.CylinderGeometry(0.19, 0.19, 0.08, 10)), TRIM, x, top + 0.34, cf + o.lean + 0.2);
    r.rotation.x = Math.PI / 2;
  }
  // Checker decal on the sides.
  for (const sx of [-1, 1]) for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) if ((i + j) % 2 === 0) box(g, 0.02, 0.1, 0.1, 0xffffff, sx * (o.W / 2 + 0.01), o.clear + 0.3 + j * 0.1, cb - 0.55 + i * 0.1);
  bake(g);
  // (Smaller than the other cars, like its collision radius: 80% of
  // its first size.)
  const out = scaled(g);
  out.scale.setScalar(0.672);
  return out;
}
// Monster truck: purple body high on huge treaded tyres with yellow coil
// springs, yellow flame decals, a compact tall cabin, a roof lamp bar.
export function monsterTruck() {
  const PUR = 0x7b3fd1, YEL = 0xf7c51e;
  const R = 0.92, lift = 0.95;
  const s = shell({ body: PUR, cabin: PUR, roof: PUR, W: 1.96, L: 2.9, clear: lift, belt: lift + 0.7, hood: 0.44, tail: 0.1, cabH: 1.46, taper: 0.78, r: R, wheelW: 0.66, wheelZ: 1.12, tread: true, rim: 0xb9bdc4 });
  const { g, o, top, cf, zf, zb } = s;
  // Push the wheels out (wide stance) and add axles and springs.
  for (const w of g.userData.wheels) w.position.x = Math.sign(w.position.x) * (o.W / 2 + 0.2);
  for (const z of [-o.wheelZ, o.wheelZ]) {
    box(g, o.W + 0.5, 0.16, 0.16, TRIM, 0, R - 0.08, z);
    for (const sx of [-1, 1]) {
      box(g, 0.1, lift - R + 0.3, 0.1, 0x55535c, sx * 0.62, R, z);
      for (let i = 0; i < 4; i++) {
        const c = add(g, ni(new THREE.TorusGeometry(0.13, 0.035, 4, 8)), YEL, sx * 0.62, R + 0.06 + i * 0.1, z);
        c.rotation.x = Math.PI / 2;
      }
    }
  }
  faceKit(s, { bumper: 0x3a3940, grilleW: 0.7, lampW: 0.36, lampH: 0.24 });
  // Flame decals along the sides (angular tongues).
  for (const sx of [-1, 1]) {
    const x = sx * (o.W / 2 + 0.02);
    for (let i = 0; i < 4; i++) {
      const z0 = zf + 0.5 + i * 0.42, y0 = o.clear + 0.1;
      hexa(g, [v3(x - 0.01, y0, z0), v3(x + 0.01, y0, z0), v3(x + 0.01, y0, z0 + 0.34), v3(x - 0.01, y0, z0 + 0.34),
        v3(x - 0.01, y0 + 0.42, z0 + 0.42), v3(x + 0.01, y0 + 0.42, z0 + 0.42), v3(x + 0.01, y0 + 0.2, z0 + 0.5), v3(x - 0.01, y0 + 0.2, z0 + 0.5)], i % 2 ? 0xff8a1a : YEL);
    }
  }
  // Roof lamp bar.
  box(g, 1.3, 0.08, 0.16, TRIM, 0, top + 0.1, cf + o.lean + 0.2);
  for (const x of [-0.45, -0.15, 0.15, 0.45]) {
    const m = add(g, ni(new THREE.CylinderGeometry(0.13, 0.13, 0.12, 10)), 0xffe58a, x, top + 0.3, cf + o.lean + 0.16, LAMP);
    m.rotation.x = Math.PI / 2;
  }
  void zb;
  bake(g);
  return scaled(g);
}
// Armored truck (player): a compact tracked box after the reference
// design: a tall matte-black cabin, short and wide, on continuous tracks
// (road wheels and toothed sprockets that spin), a big sloped windshield
// behind a mesh grille and a tubular cage, meshed side windows, a ribbed
// roof, a heavy bumper with a tow hitch, four round headlamps (two big
// white, two small amber), bold yellow "05", stripes and a plate. No
// weapons. Clearly not the bulldozer (yellow) or the DESTROYER (red).
function armorGraphic() {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 256;
  const g = c.getContext("2d");
  const Y = "#f5c01a";
  g.fillStyle = Y;
  g.font = '900 170px "Arial Black", Impact, sans-serif';
  g.textBaseline = "middle";
  g.fillText("05", 250, 104);
  for (let i = 0; i < 4; i++) g.fillRect(40, 70 + i * 34, 150, 20);
  g.strokeStyle = Y;
  g.lineWidth = 6;
  g.strokeRect(232, 190, 268, 46);
  g.font = '900 25px "Arial Black", Impact, sans-serif';
  g.textAlign = "center";
  g.fillText("WORLD CLASS TANK", 366, 214, 250);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.85), new THREE.MeshBasicMaterial({ map: t, transparent: true }));
}
function rod(p, a, b, r, color) {
  const len = a.distanceTo(b);
  const m = add(p, ni(new THREE.CylinderGeometry(r, r, len, 6)), color, (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  m.quaternion.setFromUnitVectors(v3(0, 1, 0), b.clone().sub(a).normalize());
  return m;
}
export function armoredTruck() {
  const BLK = 0x1b1b1f, CH = 0x2c2c32, MESH = 0x55535c, RUB = 0x151418, YEL = 0xf5c01a;
  const g = new THREE.Group();
  const W = 2.4, L = 3.2, TW = 0.46, TH = 0.86, tx = W / 2 - TW / 2 - 0.03;
  const zf = -L / 2, zb = L / 2;
  // Tracks: a rounded belt each side, five road wheels, sprockets, top rollers.
  const shape = new THREE.Shape();
  const R0 = TH / 2, l = L / 2 - R0;
  shape.moveTo(-l, 0.04);
  shape.lineTo(l, 0.04);
  shape.absarc(l, R0, R0 - 0.04, -Math.PI / 2, Math.PI / 2, false);
  shape.lineTo(-l, TH - 0.04);
  shape.absarc(-l, R0, R0 - 0.04, Math.PI / 2, (3 * Math.PI) / 2, false);
  const wheels = [];
  for (const sx of [-1, 1]) {
    const belt = new THREE.ExtrudeGeometry(shape, { depth: TW, bevelEnabled: false, curveSegments: 8 });
    belt.rotateY(Math.PI / 2);
    belt.translate(sx * tx - TW / 2, 0, 0);
    add(g, ni(belt), RUB, 0, 0, 0);
    // Tread lugs along the top and the ground run.
    for (let i = 0; i < 9; i++) {
      const z = -l + (i * 2 * l) / 8;
      box(g, TW + 0.04, 0.05, 0.1, 0x26252b, sx * tx, TH - 0.04, z);
      box(g, TW + 0.04, 0.05, 0.1, 0x26252b, sx * tx, 0.0, z);
    }
    // Spinning wheels (each nested at z = 0 so the renderer never steers them).
    const spin = (z, r, teeth) => {
      const holder = new THREE.Group();
      holder.position.set(0, 0, z);
      g.add(holder);
      const w = new THREE.Group();
      w.position.set(sx * (tx + TW / 2 + 0.01), R0, 0);
      holder.add(w);
      const c1 = add(w, ni(new THREE.CylinderGeometry(r, r, 0.08, 12)), CH, 0, 0, 0);
      c1.rotation.z = Math.PI / 2;
      const hub = add(w, ni(new THREE.CylinderGeometry(r * 0.38, r * 0.38, 0.12, 8)), 0x6a6a72, sx * 0.03, 0, 0);
      hub.rotation.z = Math.PI / 2;
      for (let k = 0; k < (teeth ? 8 : 3); k++) {
        const a = (k / (teeth ? 8 : 3)) * Math.PI * 2;
        box(w, 0.1, teeth ? 0.12 : 0.06, teeth ? 0.1 : r * 1.4, 0x3a3a42, sx * 0.02, teeth ? r - 0.04 : -0.03, 0).rotation.x = a;
      }
      wheels.push(w);
    };
    spin(-l, R0 - 0.15, true);
    spin(l, R0 - 0.15, true);
    for (let i = 1; i <= 3; i++) spin(-l + (i * 2 * l) / 4, 0.3, false);
  }
  g.userData.wheels = wheels;
  // Hull between the tracks.
  // The hull is as wide as the tracks: they tuck in under it, only their
  // lower half showing (no wheel sticks out of the body).
  const hy = 0.56, top = 1.32;
  const hz0 = zf + 0.24, hz1 = zb - 0.04;
  box(g, W, top - hy, hz1 - hz0, BLK, 0, hy, (hz0 + hz1) / 2);
  box(g, W + 0.04, 0.06, hz1 - hz0 + 0.02, CH, 0, top - 0.03, (hz0 + hz1) / 2); // the step to the cabin
  // Cabin, as in the reference: a tall block with a flat bonnet at
  // mid-height, a modest sloped windshield above it, small square side
  // windows up near the roof, dark glass behind mesh, mostly black body.
  const cy0 = top, hoodY = 2.1, cy1 = 3.0, w0 = W - 0.14;
  const cf0 = zf + 0.3, cfh = zf + 0.88, cf1 = zf + 1.22, cb = zb - 0.12;
  const DARK = { tint: 0x1a2028 };
  // Lower block (bonnet height) and the upper cabin with its sloped front.
  box(g, w0, hoodY - cy0, cb - cf0, BLK, 0, cy0, (cf0 + cb) / 2);
  hexa(g, [v3(-w0 / 2, hoodY, cfh), v3(w0 / 2, hoodY, cfh), v3(w0 / 2, hoodY, cb), v3(-w0 / 2, hoodY, cb), v3(-w0 / 2, cy1, cf1), v3(w0 / 2, cy1, cf1), v3(w0 / 2, cy1, cb), v3(-w0 / 2, cy1, cb)], BLK);
  box(g, w0 + 0.04, 0.05, cfh - cf0 + 0.04, CH, 0, hoodY - 0.02, (cf0 + cfh) / 2); // the bonnet
  const inside = v3(0, (hoodY + cy1) / 2, (cf1 + cb) / 2);
  const front = [v3(-w0 / 2, hoodY, cfh), v3(w0 / 2, hoodY, cfh), v3(w0 / 2, cy1, cf1), v3(-w0 / 2, cy1, cf1)];
  const left = [v3(-w0 / 2, hoodY, cb), v3(-w0 / 2, hoodY, cfh), v3(-w0 / 2, cy1, cf1), v3(-w0 / 2, cy1, cb)];
  const right = [v3(w0 / 2, hoodY, cfh), v3(w0 / 2, hoodY, cb), v3(w0 / 2, cy1, cb), v3(w0 / 2, cy1, cf1)];
  // Windshield behind its mesh grille (inside a black frame).
  glass(g, subQuad(front, 0.08, 0.92, 0.12, 0.9), inside, DARK);
  for (let i = 0; i <= 9; i++) panel(g, subQuad(front, 0.08 + i * 0.0933 - 0.005, 0.08 + i * 0.0933 + 0.005, 0.12, 0.9), 0.06, MESH, inside);
  for (let j = 0; j <= 5; j++) panel(g, subQuad(front, 0.08, 0.92, 0.12 + j * 0.156 - 0.008, 0.12 + j * 0.156 + 0.008), 0.065, MESH, inside);
  // Small square side windows: one behind the windshield, one on the
  // rear door; meshed.
  const V0 = 0.1, V1 = 0.82;
  for (const [q, u0, u1] of [[left, 0.6, 0.9], [left, 0.06, 0.38], [right, 0.1, 0.4], [right, 0.62, 0.94]]) {
    glass(g, subQuad(q, u0, u1, V0, V1), inside, DARK);
    for (let i = 0; i <= 5; i++) panel(g, subQuad(q, u0 + (i * (u1 - u0)) / 5 - 0.005, u0 + (i * (u1 - u0)) / 5 + 0.005, V0, V1), 0.05, MESH, inside);
    for (let j = 0; j <= 5; j++) panel(g, subQuad(q, u0, u1, V0 + (j * (V1 - V0)) / 5 - 0.007, V0 + (j * (V1 - V0)) / 5 + 0.007), 0.055, MESH, inside);
  }
  // Door seams and a handle.
  for (const sx of [-1, 1]) {
    box(g, 0.02, cy1 - cy0 - 0.1, 0.03, 0x111114, sx * (w0 / 2 + 0.005), cy0 + 0.05, 0.05);
    box(g, 0.04, 0.05, 0.22, MESH, sx * (w0 / 2 + 0.02), hoodY - 0.25, -0.15);
  }
  // Ribbed roof.
  box(g, w0 + 0.04, 0.08, cb - cf1 + 0.06, CH, 0, cy1, (cf1 + cb) / 2);
  for (let i = 0; i < 7; i++) box(g, 0.05, 0.06, cb - cf1 - 0.1, 0x3a3a42, -w0 / 2 + 0.25 + i * ((w0 - 0.5) / 6), cy1 + 0.08, (cf1 + cb) / 2);
  // The tall front face under the bonnet: lamps, the yellow tab.
  const ff = zf + 0.26;
  box(g, W - 0.04, hoodY - hy, 0.06, CH, 0, hy, ff - 0.03);
  const lampY = 1.2, ambY = 1.62;
  for (const sx of [-1, 1]) {
    const bez = add(g, ni(new THREE.CylinderGeometry(0.24, 0.24, 0.1, 16)), 0x8a8a92, sx * 0.66, lampY, ff - 0.06, { metalness: 0.6, roughness: 0.35 });
    bez.rotation.x = Math.PI / 2;
    const big = add(g, ni(new THREE.CylinderGeometry(0.19, 0.19, 0.08, 16)), 0xfffbe8, sx * 0.66, lampY, ff - 0.12, { emissive: 0xfff2c0, emissiveIntensity: 1.3 });
    big.rotation.x = Math.PI / 2;
    const bez2 = add(g, ni(new THREE.CylinderGeometry(0.14, 0.14, 0.1, 14)), 0x8a8a92, sx * 0.66, ambY, ff - 0.06, { metalness: 0.6, roughness: 0.35 });
    bez2.rotation.x = Math.PI / 2;
    const small = add(g, ni(new THREE.CylinderGeometry(0.105, 0.105, 0.08, 14)), 0xffc23a, sx * 0.66, ambY, ff - 0.12, { emissive: 0xffa820, emissiveIntensity: 1.1 });
    small.rotation.x = Math.PI / 2;
  }
  box(g, 0.34, 0.11, 0.04, YEL, 0, ambY - 0.05, ff - 0.08); // yellow front tab
  g.userData.lamps = { head: [0.66, lampY, ff - 0.16], tail: [0.8, hy + 0.42, zb + 0.03] };
  // Heavy bumper, tow hitch, front plate "05".
  box(g, W - 0.1, 0.36, 0.34, CH, 0, 0.24, zf - 0.05);
  box(g, W - 0.08, 0.06, 0.36, 0x3a3a42, 0, 0.58, zf - 0.05);
  const hitch = add(g, ni(new THREE.CylinderGeometry(0.09, 0.09, 0.28, 10)), 0x3a3a42, 0, 0.38, zf - 0.28);
  hitch.rotation.x = Math.PI / 2;
  const plate = decal("05", "#1b1b1f", "#f5c01a", 0.3, 0.22);
  plate.position.set(W / 2 - 0.4, 0.42, zf - 0.225);
  plate.rotation.y = Math.PI;
  g.add(plate);
  // Tubular cage: posts from the bumper up past the bonnet and in front of
  // the windshield to the roof, bars across; a push bar over the lamps.
  for (const sx of [-1, 1]) {
    const x = sx * (W / 2 - 0.02);
    rod(g, v3(x, 0.62, zf - 0.02), v3(x, hoodY + 0.05, ff - 0.16), 0.045, MESH);
    rod(g, v3(x, hoodY + 0.05, ff - 0.16), v3(x, cy1 + 0.04, cf1 - 0.12), 0.045, MESH);
  }
  rod(g, v3(-W / 2 + 0.02, cy1 + 0.04, cf1 - 0.12), v3(W / 2 - 0.02, cy1 + 0.04, cf1 - 0.12), 0.045, MESH);
  rod(g, v3(-W / 2 + 0.02, hoodY + 0.05, ff - 0.16), v3(W / 2 - 0.02, hoodY + 0.05, ff - 0.16), 0.04, MESH);
  rod(g, v3(-W / 2 + 0.1, (lampY + ambY) / 2, ff - 0.2), v3(W / 2 - 0.1, (lampY + ambY) / 2, ff - 0.2), 0.04, MESH);
  // Mirrors.
  for (const sx of [-1, 1]) box(g, 0.1, 0.32, 0.22, 0x111114, sx * (w0 / 2 + 0.12), hoodY + 0.05, cfh + 0.1);
  // Yellow graphics: the big side "05", stripes and plate, a lower stripe.
  const gr = armorGraphic();
  gr.scale.setScalar(1.08);
  sideDecal(g, gr, w0 / 2 + 0.03, hoodY - 0.3, 0.62);
  for (const sx of [-1, 1]) box(g, 0.02, 0.07, L - 0.7, YEL, sx * (W / 2 + 0.005), hy + 0.5, 0.25);
  // Rear: twin doors (meshed windows, handles), a ladder, yellow chevrons,
  // tail lamps, a rear "05".
  const back = [v3(w0 / 2, cy0, cb), v3(-w0 / 2, cy0, cb), v3(-w0 / 2, cy1, cb), v3(w0 / 2, cy1, cb)];
  for (const [u0, u1] of [[0.07, 0.48], [0.52, 0.93]]) {
    panel(g, subQuad(back, u0, u1, 0.06, 0.94), 0.04, CH, inside);
    glass(g, subQuad(back, u0 + 0.09, u1 - 0.09, 0.62, 0.88), inside, DARK);
    for (let i = 0; i <= 4; i++) panel(g, subQuad(back, u0 + 0.09 + (i * (u1 - u0 - 0.18)) / 4 - 0.005, u0 + 0.09 + (i * (u1 - u0 - 0.18)) / 4 + 0.005, 0.62, 0.88), 0.07, MESH, inside);
    for (let j = 0; j <= 3; j++) panel(g, subQuad(back, u0 + 0.09, u1 - 0.09, 0.62 + (j * 0.26) / 3 - 0.007, 0.62 + (j * 0.26) / 3 + 0.007), 0.075, MESH, inside);
  }
  for (const sx of [-1, 1]) box(g, 0.05, 0.05, 0.12, MESH, sx * 0.12, cy0 + 0.7, cb + 0.08);
  for (const x of [-0.82, -0.58]) rod(g, v3(x, hy + 0.85, zb + 0.06), v3(x, cy1 + 0.05, zb + 0.06), 0.03, MESH);
  for (let i = 0; i < 6; i++) rod(g, v3(-0.82, hy + 1.0 + i * 0.3, zb + 0.06), v3(-0.58, hy + 1.0 + i * 0.3, zb + 0.06), 0.022, MESH);
  box(g, W - 0.1, 0.1, 0.05, YEL, 0, hy + 0.12, zb - 0.04);
  for (const sx of [-1, 1]) {
    box(g, 0.3, 0.2, 0.06, 0x2a0a0c, sx * 0.78, hy + 0.4, zb - 0.05);
    box(g, 0.24, 0.15, 0.06, 0xd8202c, sx * 0.78, hy + 0.425, zb - 0.03, TAIL);
    box(g, 0.24, 0.08, 0.06, 0xffb02a, sx * 0.78, hy + 0.28, zb - 0.03, { emissive: 0xff9a20, emissiveIntensity: 0.5 });
  }
  const rplate = decal("05", "#1b1b1f", "#f5c01a", 0.42, 0.3);
  rplate.position.set(0.25, hy + 0.45, zb + 0.0);
  g.add(rplate);
  bake(g);
  return scaled(g);
}

// DESTROYER (hostile): a monster truck crossed with an armoured truck,
// short and wide on huge treaded tyres, black and charcoal armour with
// vivid red accents, a massive red-edged ram, a slit of a windshield
// behind an armour visor, flared arches, red lamps. No weapons: it rams.
export function destroyerTruck() {
  const BLK = 0x18181c, CH = 0x3a3a42, RED = 0xe3141f, R = 1.0, lift = 0.92;
  const s = shell({ body: BLK, cabin: CH, roof: BLK, W: 2.36, L: 3.0, clear: lift, belt: lift + 0.78, hood: 0.56, tail: 0.06, cabH: 1.04, lean: 0.22, backLean: 0.04, taper: 0.84, noseDrop: 0.04, r: R, wheelW: 0.8, wheelZ: 1.04, tread: true, rim: CH });
  const { g, o, faces, inside, top, cf, cb, zf, zb } = s;
  // Wide stance: wheels out, chunky axles; red hub caps.
  for (const w of g.userData.wheels) {
    const sx = Math.sign(w.position.x);
    w.position.x = sx * (o.W / 2 + 0.26);
    const hub = add(w, ni(new THREE.CylinderGeometry(0.34, 0.34, 0.08, 8)), RED, sx * (o.wheelW / 2 + 0.03), 0, 0);
    hub.rotation.z = Math.PI / 2;
    const nut = add(w, ni(new THREE.CylinderGeometry(0.12, 0.12, 0.1, 6)), BLK, sx * (o.wheelW / 2 + 0.07), 0, 0);
    nut.rotation.z = Math.PI / 2;
  }
  for (const z of [-o.wheelZ, o.wheelZ]) {
    box(g, o.W + 0.62, 0.2, 0.2, TRIM, 0, R - 0.1, z);
    for (const sx of [-1, 1]) box(g, 0.16, lift - R + 0.36, 0.16, CH, sx * 0.66, R - 0.02, z);
  }
  faceKit(s, { bumper: CH, grille: 0x2a2a30, grilleW: 0.9, lampW: 0.36, lampH: 0.2, bumperH: 0.34 });
  // Red headlamps over the standard ones (an angry squint).
  for (const sx of [-1, 1]) box(g, 0.46, 0.17, 0.06, RED, sx * (o.W / 2 - 0.3), o.belt - o.noseDrop - 0.3, zf - 0.05, { emissive: 0xff1020, emissiveIntensity: 1.0 });
  box(g, o.W - 0.2, 0.08, 0.08, BLK, 0, o.belt - o.noseDrop - 0.17, zf - 0.06); // brow over them
  // The ram: a wide, deep bumper block with a red face, a wedge plow
  // below it and two push posts back to the frame.
  const ry = lift - 0.32, rz = zf - 0.42;
  box(g, o.W + 0.7, 0.62, 0.36, CH, 0, ry, rz);
  box(g, o.W + 0.74, 0.18, 0.06, RED, 0, ry + 0.4, rz - 0.2);
  for (let i = -3; i <= 3; i++) box(g, 0.26, 0.3, 0.06, i % 2 ? BLK : RED, i * 0.38, ry + 0.06, rz - 0.2); // chevron-ish blocks
  hexa(g, [v3(-o.W / 2 - 0.36, ry - 0.26, rz - 0.52), v3(o.W / 2 + 0.36, ry - 0.26, rz - 0.52), v3(o.W / 2 + 0.36, ry - 0.26, rz + 0.1), v3(-o.W / 2 - 0.36, ry - 0.26, rz + 0.1),
    v3(-o.W / 2 - 0.36, ry, rz - 0.2), v3(o.W / 2 + 0.36, ry, rz - 0.2), v3(o.W / 2 + 0.36, ry, rz + 0.1), v3(-o.W / 2 - 0.36, ry, rz + 0.1)], BLK); // plow
  for (const sx of [-1, 1]) box(g, 0.18, 0.18, 0.5, CH, sx * 0.7, ry + 0.2, zf - 0.12);
  // Armour visor over the windshield: plates top and bottom leave a slit.
  panel(g, subQuad(faces.front, 0.0, 1.0, 0.0, 0.42), 0.08, CH, inside);
  panel(g, subQuad(faces.front, 0.0, 1.0, 0.7, 1.0), 0.08, CH, inside);
  panel(g, subQuad(faces.front, 0.47, 0.53, 0.42, 0.7), 0.08, CH, inside);
  // Side windows mostly armoured too (small ports), red side stripes.
  for (const side of ["left", "right"]) {
    panel(g, subQuad(faces[side], 0.0, 1.0, 0.0, 0.55), 0.07, CH, inside);
    panel(g, subQuad(faces[side], 0.0, 1.0, 0.0, 0.08), 0.1, RED, inside);
  }
  // Flared wheel arches: a thick charcoal brow over each tyre (top and
  // two sloped ends), a red lip along the top.
  for (const z of [-o.wheelZ, o.wheelZ]) for (const sx of [-1, 1]) {
    const x = sx * (o.W / 2 + 0.26), yt = R * 2 + 0.02;
    box(g, 0.92, 0.16, 1.0, CH, x, yt, z);
    box(g, 0.94, 0.05, 1.02, RED, x, yt + 0.16, z);
    for (const e of [-1, 1]) {
      // (A slab sloping down from the brow's end: listed low z to high z.)
      let A = [z + e * 0.5, yt], Bq = [z + e * 1.0, yt - 0.48];
      if (e < 0) [A, Bq] = [Bq, A];
      const X0 = x - 0.45, X1 = x + 0.45;
      hexa(g, [v3(X0, A[1], A[0]), v3(X1, A[1], A[0]), v3(X1, Bq[1], Bq[0]), v3(X0, Bq[1], Bq[0]),
        v3(X0, A[1] + 0.16, A[0]), v3(X1, A[1] + 0.16, A[0]), v3(X1, Bq[1] + 0.16, Bq[0]), v3(X0, Bq[1] + 0.16, Bq[0])], CH);
    }
  }
  // Body armour plates along the flanks with rivets; a red band.
  for (const sx of [-1, 1]) {
    const x = sx * (o.W / 2 + 0.03);
    box(g, 0.06, 0.5, o.L - 0.6, CH, x, lift + 0.12, 0.05);
    box(g, 0.07, 0.1, o.L - 0.5, RED, x, lift + 0.66, 0.05);
    for (let i = 0; i < 5; i++) box(g, 0.05, 0.06, 0.06, 0x6a6a72, sx * (o.W / 2 + 0.07), lift + 0.5, zf + 0.5 + i * 0.5);
  }
  // Roof: an armour cap and a row of red lamps (no police bar).
  box(g, o.W * o.taper - 0.1, 0.12, cb - cf - o.lean - 0.2, CH, 0, top + 0.1, (cf + o.lean + cb) / 2);
  for (const x of [-0.5, -0.17, 0.17, 0.5]) {
    const m = add(g, ni(new THREE.CylinderGeometry(0.12, 0.12, 0.12, 10)), RED, x, top + 0.32, cf + o.lean + 0.18, { emissive: 0xff1020, emissiveIntensity: 0.9 });
    m.rotation.x = Math.PI / 2;
  }
  // Rear: a heavy step bumper with red tail plates.
  box(g, o.W + 0.3, 0.36, 0.3, CH, 0, lift - 0.1, zb + 0.12);
  for (const sx of [-1, 1]) box(g, 0.4, 0.14, 0.05, RED, sx * (o.W / 2 - 0.1), lift + 0.12, zb + 0.28, TAIL);
  bake(g);
  return scaled(g);
}

// ====================================================== CIVILIAN TRAFFIC
// One coloured geometry per type (instanced in the city; civilian cars
// keep one material). Built from the same shell, a little simpler.
export function cityCar() {
  const s = shell({ body: 0xf1e7cf, cabin: 0xf1e7cf, roof: 0xf7f2e4 });
  faceKit(s, {});
  return s.g;
}
export function compactCar() {
  const s = shell({ body: 0xd83a3a, cabin: 0xd83a3a, roof: 0xffffff, W: 1.72, L: 2.6, hood: 0.36, tail: 0.08, cabH: 1.7, r: 0.36, wheelW: 0.32, wheelZ: 0.88 });
  faceKit(s, { round: true, lampH: 0.16, grilleW: 0.58 });
  stripes(s, 0xffffff, [0], 0.3);
  return s.g;
}
export function taxi() {
  const YEL = 0xffcc1f;
  const s = shell({ body: YEL, cabin: YEL, roof: YEL });
  faceKit(s, {});
  const { g, o, top, cf, cb } = s;
  const zc = (cf + o.lean + cb) / 2;
  box(g, 0.9, 0.34, 0.3, YEL, 0, top + 0.1, zc);
  box(g, 0.92, 0.06, 0.32, 0x1f1e24, 0, top + 0.1, zc);
  // "TAXI" in block letters on both faces (geometry: instancing has no
  // textures): T A X I as small dark bars.
  for (const f of [-1, 1]) {
    const z = zc + f * 0.16;
    // (Mirrored on the front face so it reads left to right from both ends.)
    const bar = (x, y, w, h) => box(g, w, h, 0.02, 0x1f1e24, x * f, top + 0.2 + y, z);
    bar(-0.33, 0.14, 0.16, 0.04); bar(-0.33, 0, 0.05, 0.16);
    bar(-0.12, 0, 0.04, 0.17); bar(-0.04, 0, 0.04, 0.17); bar(-0.08, 0.14, 0.12, 0.04); bar(-0.08, 0.07, 0.12, 0.03);
    bar(0.1, 0, 0.04, 0.17); bar(0.18, 0, 0.04, 0.17); bar(0.14, 0.07, 0.06, 0.04);
    bar(0.33, 0, 0.05, 0.17);
  }
  for (const sx of [-1, 1]) for (let i = 0; i < 6; i++) for (let j = 0; j < 2; j++) if ((i + j) % 2 === 0) box(g, 0.02, 0.1, 0.12, 0x1f1e24, sx * (o.W / 2 + 0.01), o.clear + 0.36 + j * 0.1, cf + 0.2 + i * 0.12);
  return s.g;
}
export function van() {
  const TQ = 0x3fc2b0;
  const s = shell({ body: TQ, cabin: TQ, roof: 0xf4f4f0, W: 1.98, L: 3.3, belt: 1.02, hood: 0.36, tail: 0.04, cabH: 1.78, lean: 0.38, backLean: 0.02, taper: 0.88 });
  faceKit(s, {});
  const { g, o, top, cf, cb } = s;
  // Roof rack and luggage.
  for (const z of [cf + o.lean + 0.2, (cf + cb) / 2 + 0.2, cb - 0.2]) box(g, o.W * 0.86, 0.06, 0.08, 0x2b2a30, 0, top + 0.18, z);
  for (const sx of [-1, 1]) box(g, 0.06, 0.16, cb - cf - o.lean - 0.2, 0x2b2a30, sx * o.W * 0.42, top + 0.1, (cf + o.lean + cb) / 2 + 0.05);
  box(g, 0.5, 0.36, 0.6, 0x3a6b3a, -0.38, top + 0.24, (cf + cb) / 2 + 0.05);
  box(g, 0.42, 0.3, 0.5, 0xd9822b, 0.2, top + 0.24, (cf + cb) / 2 + 0.6);
  box(g, 0.36, 0.26, 0.4, 0x2f5fb0, 0.3, top + 0.24, (cf + cb) / 2 - 0.3);
  return s.g;
}
export function bus() {
  const WHT = 0xf6f6f2, BLU = 0x2552b8;
  const s = shell({ body: BLU, cabin: WHT, roof: WHT, W: 2.2, L: 4.6, clear: 0.34, belt: 0.96, hood: 0.12, tail: 0.04, cabH: 2.0, lean: 0.12, backLean: 0.02, taper: 0.94, noseDrop: 0.02, r: 0.46, wheelW: 0.4, wheelZ: 1.6 });
  const { g, o, faces, inside, top } = s;
  // Big windscreen already; add the tall passenger windows as a strip and
  // the route number board.
  for (const side of ["left", "right"]) for (let i = 0; i < 4; i++) glass(g, subQuad(faces[side], 0.08 + i * 0.22, 0.26 + i * 0.22, 0.22, 0.84), inside, { stripes: 1 });
  for (const sx of [-1, 1]) box(g, 0.04, 0.24, o.L - 0.3, BLU, sx * (o.W / 2 + 0.02), o.belt + 0.06, 0);
  // Route board over the windscreen: dark plate with an amber "102".
  panel(g, subQuad(faces.front, 0.24, 0.76, 0.84, 0.97), 0.05, 0x1f1e24, inside);
  for (const [u0, u1] of [[0.33, 0.36], [0.42, 0.5], [0.42, 0.45], [0.47, 0.5], [0.56, 0.64], [0.56, 0.59], [0.61, 0.64]]) panel(g, subQuad(faces.front, u0, u1, 0.87, 0.94), 0.07, 0xffc23a, inside);
  faceKit(s, { grilleW: 0.9 });
  return s.g;
}
export function cargoTruck() {
  const WHT = 0xf4f4f0, ORG = 0xf28a1e;
  const s = shell({ body: WHT, cabin: WHT, roof: WHT, W: 2.0, L: 4.2, belt: 1.0, hood: 0.36, tail: 2.2, cabH: 1.56, lean: 0.36, backLean: 0.02, taper: 0.86, wheelZ: 1.5 });
  faceKit(s, {});
  const { g, o, zb } = s;
  // The cargo box: taller than the cab, overhanging it a little.
  const z0 = zb - 2.3, z1 = zb + 0.05;
  box(g, o.W + 0.16, 2.0, z1 - z0, ORG, 0, o.belt - 0.08, (z0 + z1) / 2);
  box(g, o.W + 0.2, 0.1, z1 - z0 + 0.04, 0xd8741a, 0, o.belt + 1.9, (z0 + z1) / 2);
  // A white box logo on both sides (geometry, no texture).
  for (const sx of [-1, 1]) {
    const x = sx * (o.W / 2 + 0.09), zc = (z0 + z1) / 2, y = o.belt + 0.6;
    for (const [dz, dy, w, h] of [[0, 0, 0.8, 0.08], [0, 0.72, 0.8, 0.08], [-0.36, 0, 0.08, 0.8], [0.36, 0, 0.08, 0.8], [0, 0.36, 0.08, 0.4]]) box(g, 0.03, h, w, 0xffffff, x, y + dy, zc + dz);
  }
  return s.g;
}
// PORT CITY's own civilian traffic (only there): period harbour trucks
// with long bonnets, separate fenders and wooden beds.
// A long-bonnet cab (vintage), its fenders and running boards; the bed
// starts behind the cab (returned z range).
function oldCab(body, trim, opts = {}) {
  const s = shell({ body, cabin: body, roof: trim, W: 1.96, L: 4.3, belt: 1.02, hood: 1.05, tail: 2.3, cabH: 1.26, lean: 0.16, backLean: 0.02, taper: 0.9, noseDrop: 0.16, r: 0.46, wheelZ: 1.5, ...opts });
  faceKit(s, { round: true, grilleW: 0.62, grille: 0xc9c2ae, lampW: 0.34 });
  const { g, o, zf, zb } = s;
  for (const sx of [-1, 1]) {
    // Front fender over the wheel, a running board along to the bed.
    box(g, 0.34, 0.2, 1.3, trim, sx * (o.W / 2 + 0.1), o.r * 2 - 0.04, -o.wheelZ);
    box(g, 0.3, 0.12, 0.5, trim, sx * (o.W / 2 + 0.1), o.r * 2 - 0.2, -o.wheelZ + 0.75);
    box(g, 0.3, 0.06, 1.0, 0x2b2a30, sx * (o.W / 2 + 0.1), o.r * 2 - 0.32, -o.wheelZ + 1.35);
    box(g, 0.34, 0.2, 1.2, trim, sx * (o.W / 2 + 0.1), o.r * 2 - 0.04, o.wheelZ);
  }
  // Bonnet centre seam and a radiator cap.
  box(g, 0.06, 0.03, 1.0, trim, 0, o.belt - 0.06, zf + 0.55);
  box(g, 0.12, 0.1, 0.12, 0xc9c2ae, 0, o.belt - 0.1, zf + 0.1);
  return { s, g, o, z0: zb - 2.25, z1: zb + 0.05 };
}
// A wooden stake bed: plank floor, stake sides (open slats), tailboard.
function stakeBed(g, o, z0, z1, h = 0.75, wood = 0x9a6a3c, dark = 0x5a3a22) {
  const zc = (z0 + z1) / 2, L = z1 - z0, y = o.belt - 0.12;
  box(g, o.W + 0.1, 0.16, L, dark, 0, y, zc);
  for (let x = -o.W / 2 + 0.2; x < o.W / 2; x += 0.34) box(g, 0.28, 0.03, L - 0.06, wood, x, y + 0.16, zc);
  for (const sx of [-1, 1]) {
    for (let z = z0 + 0.1; z <= z1 - 0.05; z += L / 4) box(g, 0.1, h, 0.1, dark, sx * (o.W / 2 + 0.02), y + 0.16, z);
    for (const k of [0.35, 0.8]) box(g, 0.06, 0.12, L - 0.1, wood, sx * (o.W / 2 + 0.03), y + 0.16 + h * k, zc);
  }
  for (const k of [0.35, 0.8]) box(g, o.W, 0.12, 0.06, wood, 0, y + 0.16 + h * k, z1 - 0.03);
  box(g, o.W, h, 0.08, wood, 0, y + 0.16, z0 + 0.04);
  return y + 0.19;
}
function barrelAt(g, x, y, z, r = 0.3, h = 0.72, upright = true) {
  const m = add(g, ni(new THREE.CylinderGeometry(r, r * 0.92, h, 10)), 0x8a5a32, x, y + (upright ? h / 2 : r), z);
  const b1 = add(g, ni(new THREE.CylinderGeometry(r + 0.015, r + 0.015, 0.05, 10)), 0x2e2a28, x, y + (upright ? h * 0.2 : r), z);
  const b2 = add(g, ni(new THREE.CylinderGeometry(r + 0.015, r + 0.015, 0.05, 10)), 0x2e2a28, x, y + (upright ? h * 0.8 : r), z);
  if (!upright) for (const q of [m, b1, b2]) q.rotation.z = Math.PI / 2;
  if (!upright) { b1.position.x -= h * 0.3; b2.position.x += h * 0.3; }
}
// Vintage cargo truck: green cab, stake bed under a canvas tarp.
export function harbourTruck() {
  const { g, o, z0, z1 } = oldCab(0x2f6b4f, 0xe8dcc0);
  const y = stakeBed(g, o, z0, z1, 0.7);
  const zc = (z0 + z1) / 2, L = z1 - z0;
  box(g, o.W - 0.1, 0.9, L - 0.2, 0xc8b88a, 0, y, zc);
  for (let k = -0.35; k <= 0.35; k += 0.35) box(g, o.W - 0.04, 0.1, 0.06, 0x7a6a48, 0, y + 0.9, zc + k * L);
  box(g, o.W - 0.3, 0.14, L - 0.4, 0xb7a676, 0, y + 0.9, zc);
  return g;
}
// Fish truck: pale blue cab, a white insulated box with a blue band and a
// fish on each side, crates on the roof rack.
export function fishTruck() {
  const { g, o, z0, z1 } = oldCab(0x2f6f8f, 0xf2ead2);
  const zc = (z0 + z1) / 2, L = z1 - z0;
  // (Pale sea-green box with a navy band: not white, so it never reads as
  // an ambulance.)
  box(g, o.W + 0.12, 1.7, L, 0xbfe0d8, 0, o.belt - 0.12, zc);
  box(g, o.W + 0.16, 0.22, L + 0.02, 0x23405e, 0, o.belt + 0.2, zc);
  box(g, o.W + 0.16, 0.08, L + 0.04, 0x8fb8ae, 0, o.belt + 1.56, zc);
  for (const sx of [-1, 1]) {
    // An orange fish: body, a diamond tail, an eye.
    const x = sx * (o.W / 2 + 0.07), y = o.belt + 0.62, zf = zc - 0.35;
    box(g, 0.04, 0.44, 0.8, 0xf08a3a, x, y, zf);
    box(g, 0.04, 0.26, 0.2, 0xf08a3a, x, y + 0.09, zf - 0.48);
    box(g, 0.04, 0.6, 0.14, 0xf08a3a, x, y - 0.08, zf + 0.5);
    box(g, 0.04, 0.3, 0.12, 0xf08a3a, x, y + 0.07, zf + 0.6);
    box(g, 0.05, 0.08, 0.08, 0x1f1e24, x, y + 0.26, zf - 0.22);
  }
  box(g, o.W, 0.08, 0.06, 0x8b8a8f, 0, o.belt - 0.12, z1 + 0.03);
  for (const [x, z] of [[-0.45, zc - 0.5], [0.4, zc + 0.3]]) {
    box(g, 0.7, 0.3, 0.5, 0xb98a52, x, o.belt + 1.64, z);
    box(g, 0.72, 0.05, 0.52, 0x7a5232, x, o.belt + 1.78, z);
  }
  return g;
}
// Wooden flatbed: rust-red cab, a plank deck with lashed crates and
// timber.
export function flatbed() {
  const { g, o, z0, z1 } = oldCab(0xa8452e, 0x2b2a30);
  const zc = (z0 + z1) / 2, L = z1 - z0, y = o.belt - 0.12;
  box(g, o.W + 0.2, 0.18, L + 0.1, 0x5a3a22, 0, y, zc);
  for (let x = -o.W / 2 + 0.15; x < o.W / 2 + 0.1; x += 0.3) box(g, 0.25, 0.03, L, 0xb78450, x, y + 0.18, zc);
  box(g, o.W + 0.1, 0.9, 0.1, 0x5a3a22, 0, y + 0.18, z0 + 0.05);
  box(g, 0.8, 0.7, 0.8, 0xc49a5c, -0.45, y + 0.21, zc - 0.5);
  box(g, 0.8, 0.6, 0.7, 0xb58a4c, 0.45, y + 0.21, zc - 0.55);
  box(g, 0.7, 0.5, 0.7, 0xd0a868, -0.4, y + 0.91, zc - 0.5);
  for (let k = 0; k < 3; k++) for (let j = 0; j < 2; j++) box(g, 0.32, 0.22, 1.1, 0xd9b27a, -0.5 + k * 0.34, y + 0.21 + j * 0.22, zc + 0.6);
  for (const z of [zc - 0.5, zc + 0.6]) box(g, o.W + 0.24, 0.04, 0.06, 0xe0cfa0, 0, y + 1.0, z);
  return g;
}
// Barrel truck: oxblood cab, a stake bed of rum barrels standing and one
// row lying on top.
export function barrelTruck() {
  const { g, o, z0, z1 } = oldCab(0x6b2a2a, 0xd9c48c);
  const y = stakeBed(g, o, z0, z1, 0.55);
  const zc = (z0 + z1) / 2;
  for (const dz of [-0.7, 0, 0.7]) for (const dx of [-0.45, 0.45]) barrelAt(g, dx, y, zc + dz);
  for (const dz of [-0.35, 0.35]) barrelAt(g, 0, y + 0.72, zc + dz, 0.28, 0.66, false);
  return g;
}
// Harbour utility: a short mustard work truck with a toolbox, a coil of
// rope, a beacon on the cab.
export function harbourUtility() {
  const s = shell({ body: 0xe0a020, cabin: 0xe0a020, roof: 0xf4f4f0, W: 1.84, L: 3.4, belt: 1.0, hood: 0.5, tail: 1.5, cabH: 1.4, lean: 0.24, backLean: 0.02, taper: 0.88, r: 0.4, wheelZ: 1.12 });
  faceKit(s, { grilleW: 0.6 });
  const { g, o, top, cb, zb } = s;
  const z0 = cb + 0.05, z1 = zb, zc = (z0 + z1) / 2, L = z1 - z0;
  for (const sx of [-1, 1]) box(g, 0.08, 0.45, L, 0xc88a18, sx * (o.W / 2 - 0.04), o.belt, zc);
  box(g, o.W, 0.45, 0.08, 0xc88a18, 0, o.belt, z1 - 0.04);
  box(g, o.W - 0.2, 0.4, 0.5, 0x3a3f48, 0, o.belt, z0 + 0.32);
  const coil = add(g, ni(new THREE.TorusGeometry(0.28, 0.09, 6, 12)), 0xc9a86a, 0.3, o.belt + 0.1, zc + 0.3);
  coil.rotation.x = Math.PI / 2;
  barrelAt(g, -0.45, o.belt - 0.02, zc + 0.35, 0.22, 0.5);
  box(g, 0.3, 0.18, 0.3, 0xff7a1a, 0, top, (s.cf + o.lean + cb) / 2, LAMP);
  box(g, o.W * 0.9, 0.06, 0.08, 0x2b2a30, 0, top + 0.02, cb - 0.15);
  return g;
}
export const TRAFFIC_TYPES = Object.freeze({ city: cityCar, compact: compactCar, taxi, van, bus, cargo: cargoTruck, harbourTruck, fishTruck, flatbed, barrelTruck, harbourUtility });
// Types only PORT CITY's traffic uses (other maps never pick them).
export const PORT_TRAFFIC = Object.freeze(["harbourTruck", "fishTruck", "flatbed", "barrelTruck", "harbourUtility"]);

// The five player cars of the evaluation lineup (ids as in vehicles.js).
export const PLAYER_MODELS = Object.freeze({ starter: coupe, super: supercar, mini: miniCar, monster: monsterTruck, armored: armoredTruck });
export const PLAYER_MODELS_CLASSIC = PLAYER_MODELS;
export const PLAYER_MODELS_V20B = Object.freeze({ starter: coupeV20, super: supercarV20, mini: miniV20, monster: monsterV20, armored: armoredV20 });
// Civilian types as single bakeable groups for previews.
export function civilian(type) {
  const g = TRAFFIC_TYPES[type]();
  bake(g);
  return scaled(g);
}

// Civilian traffic geometry for the city's instanced cars (one coloured
// mesh per type, same scale as the game cars).
export function trafficGeometry(type) {
  const g = TRAFFIC_TYPES[type]();
  g.scale.setScalar(CAR_SCALE);
  const wrap = new THREE.Group();
  wrap.add(g);
  return coloredGeometry(wrap);
}

// TARGET: the fleeing getaway car, orange-red with black stripes and bags
// on a roof rack (never confused with the yellow taxi).
// A gold coin face (canvas): rim, a darker inner disc and a star, for the
// coin carrier's sides and its roof coin.
function coinFace(size = 0.6) {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  g.fillStyle = "#b8860b";
  g.beginPath();
  g.arc(64, 64, 62, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "#ffd23a";
  g.beginPath();
  g.arc(64, 64, 54, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "#f2b712";
  g.beginPath();
  g.arc(64, 64, 42, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "#fff3b0";
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 13 : 30;
    g.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r);
  }
  g.closePath();
  g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ map: t, transparent: true }));
}

// TARGET: the coin carrier (CITY CHAOS / TARGET HUNT: take it down and
// it bursts into coins). Exaggerated cartoon van in vivid blue: a very
// tall cabin with big windows over a short bonnet, angular body, a gold
// band and coin symbols on the sides, and a giant gold coin on the roof
// on a stand (it spins: render/target.js), so it reads at a glance from
// the phone camera and is never taken for traffic.
export function targetCar() {
  // (A bright azure body: it stands out in any street, day or night.)
  const BLUE = 0x2eaaff, NAVY = 0x1667d9, GOLD = 0xffc61a, GOLD2 = 0xe0a000;
  const s = shell({ body: BLUE, cabin: BLUE, roof: NAVY, W: 2.0, L: 3.3, belt: 1.0, hood: 0.34, tail: 0.04, cabH: 1.82, lean: 0.36, backLean: 0.02, taper: 0.88 });
  faceKit(s, { bumper: NAVY, grille: GOLD2, lampW: 0.36, lampH: 0.24 });
  const { g, o, top, cf, cb } = s;
  // Gold band along the sides, gold kerb plates at the sills.
  for (const sx of [-1, 1]) {
    box(g, 0.03, 0.16, o.L - 0.5, GOLD, sx * (o.W / 2 + 0.012), o.belt - 0.3, 0.1);
    box(g, 0.03, 0.08, o.L - 0.6, GOLD2, sx * (o.W / 2 + 0.012), o.clear + 0.08, 0.1);
  }
  // Coin symbols on both sides of the body.
  sideDecal(g, coinFace(0.5), o.W / 2 + 0.03, o.clear + 0.36, (cf + cb) / 2 + 0.1);
  // Roof: a stand and the giant coin (kept apart from the bake: it spins).
  const zc = (cf + o.lean + cb) / 2;
  box(g, 0.9, 0.12, 0.7, NAVY, 0, top + 0.1, zc);
  box(g, 0.16, 0.42, 0.16, 0x55535c, 0, top + 0.2, zc);
  const coin = new THREE.Group();
  coin.position.set(0, top + 1.42, zc);
  g.add(coin);
  const lit = { emissive: 0x6b4a00, emissiveIntensity: 0.35 };
  const disc = add(coin, ni(new THREE.CylinderGeometry(0.8, 0.8, 0.24, 20)), GOLD, 0, 0, 0, lit);
  disc.rotation.z = Math.PI / 2;
  const rim = add(coin, ni(new THREE.TorusGeometry(0.8, 0.06, 6, 20)), GOLD2, 0, 0, 0, lit);
  rim.rotation.y = Math.PI / 2;
  for (const sx of [-1, 1]) {
    const f = coinFace(1.42);
    f.position.set(sx * 0.125, 0, 0);
    f.rotation.y = (sx * Math.PI) / 2;
    coin.add(f);
  }
  const keep = [];
  coin.traverse((q) => q.isMesh && keep.push(q));
  bake(g, keep);
  const out = scaled(g);
  out.userData.coin = coin;
  return out;
}

// TARGET (CITY CHAOS / TARGET HUNT): a heavy long-nose road tractor in
// CHASE CITY colours. A long square bonnet over the front axle, an upright
// windscreen, a tall cab with a sleeper section, twin chrome exhaust
// stacks, chrome fuel tanks, a big chrome grille and bumper, and a bare
// rear frame with a fifth-wheel plate over two rear axles. Built from the
// same shell kit as every car (original design, not a real model).
export function semiTruck() {
  const RED = 0xd8262f, DARK = 0x8f1219, CREAM = 0xffe7b0;
  const s = shell({
    body: RED, cabin: RED, roof: CREAM, W: 2.1, L: 4.6, clear: 0.5, belt: 1.18, hood: 1.55, tail: 1.35,
    cabH: 1.34, lean: 0.16, backLean: 0.02, taper: 0.94, noseDrop: 0.1, r: 0.5, wheelZ: 1.75, wheelW: 0.42,
  });
  faceKit(s, { bumper: CHROME, grille: 0x2b2a30, lampW: 0.3, lampH: 0.26, bumperH: 0.34, grilleW: 1.2 });
  const { g, o, top, cf, cb, zf, zb } = s;
  const { W, belt, clear } = o;
  // Second rear axle (tandem) just behind the cab.
  for (const sx of [-1, 1]) wheel(g, sx * (W / 2 - 0.1), 1.0, o.r, o.wheelW, o.rim, o.tread);
  // Big chrome grille surround standing proud of the nose, a hood
  // ornament and a sun visor over the windscreen.
  box(g, 1.32, 0.08, 0.08, CHROME, 0, belt - 0.12, zf - 0.03);
  box(g, 0.08, 0.6, 0.08, CHROME, -0.62, belt - 0.42, zf - 0.03);
  box(g, 0.08, 0.6, 0.08, CHROME, 0.62, belt - 0.42, zf - 0.03);
  box(g, 0.1, 0.1, 0.22, CHROME, 0, belt + 0.02, zf + 0.2);
  box(g, W * 0.96, 0.08, 0.3, DARK, 0, top - 0.04, cf + o.lean - 0.12);
  // Cream stripe along the bonnet and cab, dark fender caps over the
  // front wheels.
  for (const sx of [-1, 1]) {
    box(g, 0.03, 0.14, o.L - 1.6, CREAM, sx * (W / 2 + 0.012), belt - 0.26, zf + (o.L - 1.6) / 2 + 0.1);
    box(g, 0.2, 0.08, 1.3, DARK, sx * (W / 2 - 0.05), o.r * 2 + 0.12, -1.75);
  }
  // Rear frame: dark rails, the fifth-wheel plate, mudflaps.
  box(g, W - 0.3, 0.06, zb - cb - 0.1, 0x2b2a30, 0, belt + 0.03, (zb + cb) / 2);
  // (The fifth wheel sits where the CHAOS truck's trailer hitches:
  // game/target.js TRAILER.hitch, 1.38 m behind the centre.)
  const fw = add(g, ni(new THREE.CylinderGeometry(0.45, 0.45, 0.1, 14)), 0x3a3940, 0, belt + 0.1, 1.85);
  fw.userData.part = "fifth";
  box(g, 0.24, 0.06, 0.4, 0x1d1c21, 0, belt + 0.16, 1.6);
  for (const sx of [-1, 1]) box(g, 0.42, 0.5, 0.04, 0x1d1c21, sx * (W / 2 - 0.1), clear + 0.05, zb + 0.02);
  // Twin chrome exhaust stacks behind the cab, chrome fuel tanks below
  // the doors, amber roof marker lamps and air horns.
  for (const sx of [-1, 1]) {
    const st = add(g, ni(new THREE.CylinderGeometry(0.08, 0.08, top - belt + 0.7, 8)), CHROME, sx * (W / 2 - 0.12), (top + belt + 0.7) / 2, cb + 0.14);
    st.userData.part = "stack";
    box(g, 0.2, 0.08, 0.2, 0x2b2a30, sx * (W / 2 - 0.12), top + 0.72, cb + 0.14);
    const tank = add(g, ni(new THREE.CylinderGeometry(0.26, 0.26, 0.9, 10)), CHROME, sx * (W / 2 + 0.08), clear + 0.12, (cf + cb) / 2 + 0.1);
    tank.rotation.x = Math.PI / 2;
    for (const k of [-1, 0, 1]) box(g, 0.08, 0.08, 0.06, 0xffa51f, k * 0.3 + sx * 0.0, top + 0.13, cf + o.lean - 0.02);
    box(g, 0.12, 0.12, 0.42, CHROME, sx * 0.35, top + 0.16, (cf + o.lean + cb) / 2);
  }
  // Sleeper fairing on the roof, so the silhouette steps up behind the
  // driver like a long-haul cab.
  box(g, W * 0.9, 0.36, 0.95, RED, 0, top + 0.26, cb - 0.55);
  box(g, W * 0.92, 0.06, 0.97, CREAM, 0, top + 0.46, cb - 0.55);
  bake(g);
  // The shell is centred on the full length; slide it so the cab sits
  // over the collision centre.
  g.position.z = -0.25;
  const out = scaled(g);
  // (A heavy truck: a size up from the cars, still within its collision
  // circle's lane.)
  g.scale.setScalar(1.0);
  return out;
}

// CHAOS target truck's container trailer (V2.0 3rd round): a teal
// corrugated box container on a dark skeletal chassis behind semiTruck,
// with a cream TARGET band on the sides, rear doors with chrome lock bars,
// red/white hazard stripes on the underride bar, landing legs and a
// tandem axle. Unlike the civilian cargo truck (white/orange box on one
// chassis) and the boss truck (black, giant wheels). Built in world
// metres (no car scale), centred on its own collision box (6.2 x 2.1 m,
// game/target.js TRAILER), front -z.
export function containerTrailer() {
  const TEAL = 0x14857a, RIB = 0x0f6d64, FRAME = 0x0b4b45, CREAM = 0xffe7b0, DARKF = 0x2b2a30, RED = 0xd8262f;
  const g = new THREE.Group();
  const L = 6.2, W = 2.1, y0 = 1.2, H = 1.85, y1 = y0 + H, zf = -L / 2, zb = L / 2;
  // Chassis: two rails, cross members, the kingpin plate under the front.
  for (const sx of [-1, 1]) box(g, 0.16, 0.2, L - 0.3, DARKF, sx * 0.55, y0 - 0.22, 0);
  for (let z = zf + 0.6; z < zb - 0.3; z += 1.1) box(g, W - 0.5, 0.08, 0.1, DARKF, 0, y0 - 0.1, z);
  box(g, 1.0, 0.08, 1.0, 0x3a3940, 0, y0 - 0.16, zf + 0.55);
  // The container: body, top and bottom frame rails, corner posts and
  // castings, vertical corrugation ribs along both sides.
  box(g, W, H, L, TEAL, 0, y0, 0);
  for (const y of [y0, y1 - 0.1]) for (const sx of [-1, 1]) box(g, 0.06, 0.1, L + 0.02, FRAME, sx * (W / 2 + 0.01), y, 0);
  box(g, W + 0.02, 0.08, 0.08, FRAME, 0, y1 - 0.08, zf - 0.01);
  box(g, W + 0.02, 0.08, 0.08, FRAME, 0, y1 - 0.08, zb + 0.01);
  for (const sx of [-1, 1])
    for (const z of [zf, zb]) {
      box(g, 0.1, H, 0.1, FRAME, sx * (W / 2 - 0.03), y0, z - Math.sign(z) * 0.03);
      for (const y of [y0 - 0.02, y1 - 0.12]) box(g, 0.16, 0.14, 0.16, 0x3a3940, sx * (W / 2 - 0.05), y, z - Math.sign(z) * 0.05);
    }
  for (const sx of [-1, 1])
    for (let z = zf + 0.35; z < zb - 0.2; z += 0.36) box(g, 0.04, H - 0.24, 0.12, RIB, sx * (W / 2 + 0.015), y0 + 0.12, z);
  for (let x = -W / 2 + 0.3; x < W / 2 - 0.2; x += 0.36) box(g, 0.12, H - 0.24, 0.04, RIB, x, y0 + 0.12, zf - 0.015);
  // Roof seams.
  for (let z = zf + 0.8; z < zb - 0.4; z += 1.2) box(g, W - 0.1, 0.03, 0.06, RIB, 0, y1, z);
  // Cream band with TARGET on both sides (over the ribs).
  for (const sx of [-1, 1]) box(g, 0.03, 0.42, L - 0.9, CREAM, sx * (W / 2 + 0.045), y0 + 0.7, 0.1);
  sideDecal(g, decal("TARGET", null, "#d8262f", 3.0, 0.4), W / 2 + 0.065, y0 + 0.91, 0.1);
  // Rear doors: the split, four chrome lock bars with handles, hinges.
  box(g, 0.04, H - 0.2, 0.04, FRAME, 0, y0 + 0.1, zb + 0.02);
  for (const x of [-0.75, -0.3, 0.3, 0.75]) {
    box(g, 0.05, H - 0.3, 0.05, CHROME, x, y0 + 0.15, zb + 0.05);
    box(g, 0.08, 0.2, 0.08, CHROME, x + Math.sign(x) * -0.06, y0 + 0.7, zb + 0.08);
  }
  for (const sx of [-1, 1]) for (const y of [y0 + 0.3, y0 + 0.95, y0 + 1.6]) box(g, 0.12, 0.1, 0.06, DARKF, sx * (W / 2 - 0.08), y, zb + 0.04);
  // Underride bar with hazard stripes, tail and marker lamps, mudflaps.
  box(g, W - 0.1, 0.18, 0.1, DARKF, 0, 0.5, zb - 0.05);
  for (let i = 0; i < 6; i++) box(g, 0.3, 0.16, 0.02, i % 2 ? 0xf4f4f0 : RED, -W / 2 + 0.3 + i * ((W - 0.6) / 5), 0.51, zb + 0.01);
  for (const sx of [-1, 1]) {
    box(g, 0.08, 0.5, 0.08, DARKF, sx * 0.8, 0.55, zb - 0.06);
    lamp(g, 0.3, 0.14, sx * (W / 2 - 0.25), y0 - 0.32, zb + 0.02, 0xff2a2a, TAIL, 1);
    box(g, 0.08, 0.08, 0.04, 0xffa51f, sx * (W / 2 - 0.02), y1 - 0.2, zb + 0.03, LAMP);
    box(g, 0.04, 0.08, 0.08, 0xffa51f, sx * (W / 2 + 0.03), y0 + 0.2, 0, LAMP);
    box(g, 0.42, 0.5, 0.04, RUBBER, sx * (W / 2 - 0.2), 0.12, zb - 0.55);
  }
  // Landing legs (cranked up) and their feet.
  for (const sx of [-1, 1]) {
    box(g, 0.12, 0.66, 0.12, 0x55535c, sx * 0.62, 0.3, zf + 1.6);
    box(g, 0.24, 0.06, 0.24, DARKF, sx * 0.62, 0.26, zf + 1.6);
  }
  box(g, 1.3, 0.06, 0.06, 0x55535c, 0, 0.62, zf + 1.6);
  // Tandem axle under the rear: four wheels, the axle beams, a toolbox.
  const r = 0.48, axleZ = zb - 1.4;
  for (const dz of [-0.55, 0.55]) {
    box(g, W - 0.3, 0.12, 0.14, DARKF, 0, r - 0.06, axleZ + dz);
    for (const sx of [-1, 1]) wheel(g, sx * (W / 2 - 0.2), axleZ + dz, r, 0.4);
  }
  box(g, 0.5, 0.4, 0.9, 0x3a3940, 0.45, 0.6, zf + 2.8);
  bake(g);
  const out = new THREE.Group();
  out.add(g);
  out.userData.wheels = g.userData.wheels;
  return out;
}

// The whole CHAOS target rig (the mission picture): the tractor and its
// trailer straight behind it (hitch 1.38 m + kingpin to centre 2.7 m).
export function semiTrailerRig() {
  const g = new THREE.Group();
  g.add(semiTruck());
  const tr = containerTrailer();
  tr.position.z = 1.38 + 2.7;
  g.add(tr);
  return g;
}

// CHAOS HIDDEN OBJECT: a small golden piggy bank (about 1.4 m long, so it
// can hide by a kerb), a coin slot on its back, an outlined snout, ears,
// stubby legs and a curly tail. Original prop design; world metres.
export function piggyBank() {
  const GOLD = 0xffc61a, GOLD2 = 0xe09a00, PINK = 0xff8fb0, DARK = 0x3a2a10;
  const lit = { emissive: 0x6b4a00, emissiveIntensity: 0.35 };
  const g = new THREE.Group();
  const body = add(g, new THREE.IcosahedronGeometry(0.55, 1), GOLD, 0, 0.72, 0, { ...lit, flatShading: true });
  body.scale.set(0.95, 0.85, 1.25);
  const snout = add(g, new THREE.CylinderGeometry(0.2, 0.22, 0.2, 10), GOLD2, 0, 0.72, -0.72, lit);
  snout.rotation.x = Math.PI / 2;
  for (const sx of [-1, 1]) {
    box(g, 0.05, 0.08, 0.03, DARK, sx * 0.07, 0.68, -0.83);
    const ear = add(g, new THREE.ConeGeometry(0.13, 0.24, 4), GOLD2, sx * 0.26, 1.18, -0.35, lit);
    ear.rotation.set(-0.3, Math.PI / 4, sx * -0.25);
    box(g, 0.08, 0.1, 0.04, DARK, sx * 0.2, 0.92, -0.62);
    box(g, 0.03, 0.04, 0.02, 0xffffff, sx * 0.21, 0.95, -0.645);
    for (const z of [-0.35, 0.38]) add(g, new THREE.CylinderGeometry(0.11, 0.13, 0.34, 8), GOLD2, sx * 0.27, 0.17, z, lit);
    box(g, 0.1, 0.06, 0.03, PINK, sx * 0.3, 0.56, -0.68);
  }
  box(g, 0.08, 0.03, 0.4, DARK, 0, 1.18, 0.05);
  const tail = add(g, new THREE.TorusGeometry(0.1, 0.03, 6, 10, Math.PI * 1.6), GOLD2, 0, 0.85, 0.72, lit);
  tail.rotation.y = Math.PI / 2;
  // A coin waiting in the slot.
  const coin = add(g, new THREE.CylinderGeometry(0.16, 0.16, 0.04, 14), 0xfff07a, 0, 1.27, 0.05, { emissive: 0x806000, emissiveIntensity: 0.5 });
  coin.rotation.z = Math.PI / 2;
  return g;
}

// Lamp positions per car (local metres, x = half the lamp spacing, y up,
// z toward the rear), for night.js's glow dots: keys are player ids,
// "police:<kind>", "civ:<type>" and "target". Built once per key.
const LAMP_SPOTS = new Map();
const LAMP_MAKERS = {
  ...PLAYER_MODELS,
  "police:patrol": policeCar, "police:armored": policeArmored, target: semiTruck,
  ...Object.fromEntries(Object.entries(TRAFFIC_TYPES).map(([k, f]) => ["civ:" + k, f])),
};
export function lampSpot(key) {
  if (LAMP_SPOTS.has(key)) return LAMP_SPOTS.get(key);
  let spot = null;
  const make = LAMP_MAKERS[key];
  if (make) {
    const out = buildRaw(make);
    let holder = null;
    out.traverse((o) => { if (!holder && o.userData.lamps) holder = o; });
    // Player/police/target models come wrapped (CAR_SCALE inside, the
    // mini's own scale outside); raw civilian groups are instanced at
    // CAR_SCALE.
    let k = holder === out ? CAR_SCALE : 1;
    for (let o = holder; o; o = o === out ? null : o.parent) k *= o.scale.x;
    const lamps = holder?.userData.lamps;
    if (lamps) spot = { head: lamps.head.map((v) => v * k), tail: lamps.tail.map((v) => v * k) };
  }
  spot ||= { head: [0.62, 0.62, -1.3], tail: [0.62, 0.66, 1.3] };
  LAMP_SPOTS.set(key, spot);
  return spot;
}
