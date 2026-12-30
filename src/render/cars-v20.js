// CHASE CITY art polish (claude/v20-art-polish): the five player cars and
// the patrol car after the approved UI samples - low, wide, 80s-angular
// bodies in the game's own colours (cream / teal hero coupe) instead of the
// tall-cabin toys. Visual only: footprints stay inside the game's
// 2.1 x 3.6 m car shape, collision and handling are untouched, and every
// model keeps the contract the renderer relies on:
//   front is -z; built at 1 / CAR_SCALE and wrapped by scaled()
//   userData.wheels  spinning wheel groups (front ones at z < 0)
//   userData.lamps   { head: [x, y, z], tail: [x, y, z] } (night glow)
//   userData.belt    the cabin / body joint (pbr.js joint shading)
//   police           userData.red / blue lenses kept unbaked (they blink)
// Built from side profiles (prism: a z/y outline extruded across the car
// with chamfered edges), glass houses with painted frames, and the shared
// box / hexa / panel helpers of cartoon.js.
// (No top-level use of cartoon.js values: the two modules import each other.)
import * as THREE from "three";
import { add, scaled } from "./kit.js";
import { box, hexa, panel, subQuad, bake, lightBar, sideDecal, decal, TRIM, STEEL, LAMP, TAIL } from "./cartoon.js";

export const PAINT = Object.freeze({
  cream: 0xf4ead2, teal: 0x14a3a3, red: 0xe02a26, blue: 0x2f74d6, yellow: 0xffc21a, gunmetal: 0x3d4148, black: 0x1e2027, white: 0xf3f2ec,
});
const TINT = 0x141c26; // smoked glass (painted: glossy, opaque, no interior)
const SEAM = 0x101116;
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
const flat = (geo) => {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute("uv");
  g.computeVertexNormals();
  return g;
};

// A side outline [[z, y], ...] extruded from x0 to x1, edges chamfered.
function prism(p, pts, x0, x1, color, { bevel = 0.05, o } = {}) {
  const shape = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(-z, y)));
  const b = Math.min(bevel, (x1 - x0) * 0.4);
  const g = new THREE.ExtrudeGeometry(shape, { depth: x1 - x0 - 2 * b, bevelEnabled: b > 0, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: 1, curveSegments: 1 });
  g.rotateY(Math.PI / 2);
  g.translate(x0 + b, 0, 0);
  return add(p, flat(g), color, 0, 0, 0, o);
}
// Points of a wheel arch from its rear foot to its front foot at height y0
// (walking the underside from the tail to the nose), clipped at yMax.
function arch(zc, yc, r, y0, n = 8) {
  const a0 = Math.asin(Math.max(-1, Math.min(1, (y0 - yc) / r)));
  const out = [];
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((Math.PI - 2 * a0) * i) / n;
    out.push([zc + Math.cos(a) * r, yc + Math.sin(a) * r]);
  }
  return out;
}
// The raised lip around a wheel opening (flared arches).
function flare(p, zc, yc, r, t, x, out, color, y0) {
  const o = arch(zc, yc, r + t, y0, 8), i = arch(zc, yc, r, y0, 8).reverse();
  for (const s of [-1, 1]) prism(p, [...o, ...i], s < 0 ? -x - out : x - 0.08, s < 0 ? -x + 0.08 : x + out, color, { bevel: 0.025 });
}
// Deep-dish wheel: tyre, dark barrel, five angular spokes, centre cap.
function rim(p, x, z, r, w, { color = 0x8d939c, dish = 0x33363d, spokes = 5, lugs = 0, face = 0.66 } = {}) {
  const g = new THREE.Group();
  g.position.set(x, r, z);
  g.rotation.order = "YXZ";
  p.add(g);
  const s = Math.sign(x) || 1;
  const cyl = (rr, r2, len, c, dx, seg) => {
    const m = add(g, flat(new THREE.CylinderGeometry(rr, r2, len, seg)), c, dx, 0, 0);
    m.rotation.z = Math.PI / 2;
    return m;
  };
  cyl(r, r, w - 0.06, 0x1d1c21, 0, 18);
  cyl(r * 0.93, r * 0.93, w, 0x26252b, 0, 18);
  cyl(r * face, r * face, w + 0.02, color, 0, 14);
  cyl(r * (face - 0.09), r * (face - 0.09), w + 0.03, dish, 0, 14);
  for (let i = 0; i < spokes; i++) {
    const a = (i / spokes) * Math.PI * 2;
    const m = add(g, flat(new THREE.BoxGeometry(0.05, r * (face - 0.1), r * 0.17)), color, s * (w / 2 + 0.012), Math.cos(a) * r * (face - 0.1) * 0.52, Math.sin(a) * r * (face - 0.1) * 0.52);
    m.rotation.x = a;
  }
  cyl(r * 0.15, r * 0.15, w + 0.09, 0x55535c, 0, 8);
  for (let i = 0; i < lugs; i++) {
    const a = (i / lugs) * Math.PI * 2;
    for (const k of [-1, 1]) {
      const m = add(g, flat(new THREE.BoxGeometry(w * 0.5, 0.13, r * 0.21)), 0x141317, k * w * 0.23, Math.cos(a + k * 0.09) * (r + 0.02), Math.sin(a + k * 0.09) * (r + 0.02));
      m.rotation.x = a + k * 0.09;
    }
  }
  (p.userData.wheels ||= []).push(g);
  return g;
}

// The glass house: smoked glass block, painted pillars, rails and roof.
//   y0,y1  belt and roof heights; f0,f1 / b0,b1 windshield and rear-window
//   z at belt and roof; w0,w1 half widths at belt and roof
//   posts  side pillars [[u0, u1], ...] along the side from front to rear
function house(p, c) {
  const { y0, y1, f0, f1, b0, b1, w0, w1, paint, roof = paint, posts = [], rail = 0.13, aPost = 0.07, cPost = 0.1, sill = 0.05, front = 0.07, back = 0.1, slab = 0.07 } = c;
  const lo = [v3(-w0, y0, f0), v3(w0, y0, f0), v3(w0, y0, b0), v3(-w0, y0, b0)], hi = [v3(-w1, y1, f1), v3(w1, y1, f1), v3(w1, y1, b1), v3(-w1, y1, b1)];
  hexa(p, [...lo, ...hi], TINT, { roughness: 0.25 });
  const inside = v3(0, (y0 + y1) / 2, (f0 + b0) / 2), t = 0.035;
  for (const s of [-1, 1]) {
    // (u: 0 at the windshield, 1 at the rear window.)
    const q = s < 0 ? [lo[0], lo[3], hi[3], hi[0]] : [lo[1], lo[2], hi[2], hi[1]];
    const put = (a, color = paint) => panel(p, a, t, color, inside);
    put(subQuad(q, 0, 1, 1 - rail, 1));
    put(subQuad(q, 0, 1, 0, sill), SEAM);
    put(subQuad(q, 0, aPost, 0, 1));
    put(subQuad(q, 1 - cPost, 1, 0, 1));
    for (const [u0, u1, dark] of posts) put(subQuad(q, u0, u1, 0, 1), dark ? SEAM : paint);
  }
  const fq = [lo[0], lo[1], hi[1], hi[0]], bq = [lo[2], lo[3], hi[3], hi[2]];
  for (const q of [fq, bq]) {
    const k = q === fq ? front : back;
    for (const [u0, u1] of [[0, k], [1 - k, 1]]) panel(p, subQuad(q, u0, u1, 0, 1), t, paint, inside);
    panel(p, subQuad(q, 0, 1, 0.92, 1), t, roof, inside);
  }
  // Wipers.
  for (const u of [0.2, 0.55]) panel(p, subQuad(fq, u, u + 0.27, 0.05, 0.085, 0.02), 0.05, SEAM, inside);
  // Roof: a chamfered slab.
  const e = 0.02;
  hexa(p, [v3(-w1 - e, y1 - 0.02, f1 - e), v3(w1 + e, y1 - 0.02, f1 - e), v3(w1 + e, y1 - 0.02, b1 + e), v3(-w1 - e, y1 - 0.02, b1 + e),
    v3(-w1 + 0.07, y1 + slab, f1 + 0.1), v3(w1 - 0.07, y1 + slab, f1 + 0.1), v3(w1 - 0.07, y1 + slab, b1 - 0.1), v3(-w1 + 0.07, y1 + slab, b1 - 0.1)], roof);
}
function mirrors(p, x, y, z, color, size = 1) {
  for (const s of [-1, 1]) {
    box(p, 0.12, 0.05, 0.06, SEAM, s * (x + 0.02), y, z);
    hexa(p, [v3(s * (x + 0.05), y, z - 0.09 * size), v3(s * (x + 0.29 * size), y, z - 0.02), v3(s * (x + 0.29 * size), y, z + 0.09), v3(s * (x + 0.05), y, z + 0.07),
      v3(s * (x + 0.07), y + 0.17 * size, z - 0.05 * size), v3(s * (x + 0.28 * size), y + 0.17 * size, z), v3(s * (x + 0.28 * size), y + 0.17 * size, z + 0.09), v3(s * (x + 0.07), y + 0.17 * size, z + 0.07)], color);
  }
}
// Door shut lines and a handle on the body side.
function doors(p, x, y0, y1, zs, handleZ, handleY) {
  for (const s of [-1, 1]) {
    for (const z of zs) box(p, 0.012, y1 - y0, 0.018, SEAM, s * (x + 0.002), y0, z);
    for (const z of [].concat(handleZ)) box(p, 0.03, 0.045, 0.17, SEAM, s * (x + 0.012), handleY, z);
  }
}
const glow = (p, w, h, x, y, z, color = 0xffe9a8, o = LAMP, d = 0.05) => box(p, w, h, d, color, x, y, z, o);

// ------------------------------------------------------------ the notchback
// Shared by the COUPE and the patrol car: a long-hood, three-box 80s body.
function notchback({ upper, lower, hoodStripe, sedan = false, bumper = 0x24262c, wheel = {}, sideStripe = true }) {
  const g = new THREE.Group();
  const W = 1.0, zf = -2.02, zb = 2.0, r = 0.41, wf = -1.25, wr = 1.22, ar = r + 0.07, sill = 0.25, mid = 0.6, belt = 0.96;
  // Body: nose, hood rising to the cowl, tail deck; open wheel arches.
  prism(g, [
    [zf, 0.42], [zf - 0.02, 0.74], [zf + 0.06, 0.8], [-0.86, belt - 0.02], [1.18, belt], [zb - 0.08, belt - 0.02], [zb, belt - 0.08], [zb - 0.03, 0.42], [zb - 0.12, sill],
    ...arch(wr, r, ar, sill), ...arch(wf, r, ar, sill), [zf + 0.12, sill],
  ], -W + 0.05, W - 0.05, upper, { bevel: 0.06 });
  // Dark wheel wells (seen through the arches).
  box(g, 1.3, 0.62, 3.5, 0x101116, 0, 0.2, 0);
  // The lower body in its own colour: sill between the wheels, corners.
  const x = W - 0.035;
  const front = arch(wf, r, ar + 0.01, sill).filter(([z, y]) => z < wf && y <= mid), rearF = arch(wf, r, ar + 0.01, sill).filter(([z, y]) => z > wf && y <= mid);
  const rearA = arch(wr, r, ar + 0.01, sill).filter(([z, y]) => z < wr && y <= mid), rearB = arch(wr, r, ar + 0.01, sill).filter(([z, y]) => z > wr && y <= mid);
  for (const s of [-1, 1]) {
    const X = s < 0 ? [-x, -x + 0.2] : [x - 0.2, x];
    prism(g, [[rearF[rearF.length - 1][0] - 0.0, mid], [rearA[0][0], mid], ...rearA, ...rearF.filter((q) => q[1] < mid)].filter((q, i, a) => !i || Math.hypot(q[0] - a[i - 1][0], q[1] - a[i - 1][1]) > 0.004), X[0], X[1], lower, { bevel: 0.03 });
    prism(g, [[zf + 0.02, mid], ...front, [zf + 0.1, sill]], X[0], X[1], lower, { bevel: 0.02 });
    prism(g, [...rearB, [zb - 0.02, mid], [zb - 0.1, sill]], X[0], X[1], lower, { bevel: 0.02 });
  }
  flare(g, wf, r, ar, 0.1, W - 0.05, 0.05, lower, sill + 0.02);
  flare(g, wr, r, ar, 0.1, W - 0.05, 0.05, lower, sill + 0.02);
  // Black rub strip, character line above it.
  if (sideStripe) for (const s of [-1, 1]) box(g, 0.03, 0.05, 1.42, SEAM, s * (W - 0.035), mid - 0.015, -0.015);
  // Bumpers with chamfered corners.
  for (const [z0, z1] of [[zf - 0.14, zf + 0.12], [zb + 0.12, zb - 0.12]]) {
    const y0 = 0.33, y1 = 0.55, wb = W + 0.02;
    hexa(g, [v3(-wb + 0.12, y0, z0), v3(wb - 0.12, y0, z0), v3(wb, y0, z1), v3(-wb, y0, z1), v3(-wb + 0.12, y1, z0), v3(wb - 0.12, y1, z0), v3(wb, y1, z1), v3(-wb, y1, z1)], bumper);
  }
  box(g, 1.7, 0.09, 0.12, SEAM, 0, 0.23, zf + 0.04); // chin
  // Face: a black grille band with square lamps set in it.
  box(g, 1.76, 0.21, 0.06, SEAM, 0, 0.56, zf - 0.02);
  for (let i = 0; i < 3; i++) box(g, 0.86, 0.018, 0.02, 0x55535c, 0, 0.6 + i * 0.055, zf - 0.05);
  for (const s of [-1, 1]) {
    box(g, 0.42, 0.17, 0.04, STEEL, s * 0.65, 0.58, zf - 0.04);
    glow(g, 0.36, 0.125, s * 0.65, 0.602, zf - 0.055, 0xfff0b8);
    glow(g, 0.18, 0.055, s * 0.66, 0.415, zf - 0.13, 0xff9a2a, { emissive: 0xff7a10, emissiveIntensity: 0.7 }, 0.05);
    glow(g, 0.03, 0.08, s * (W - 0.03), 0.64, zf + 0.22, 0xff9a2a, { emissive: 0xff7a10, emissiveIntensity: 0.6 }, 0.16);
  }
  // Tail: a full-width black panel, ribbed lamps.
  box(g, 1.78, 0.24, 0.05, SEAM, 0, 0.6, zb - 0.0);
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) glow(g, 0.17, 0.16, s * (0.42 + i * 0.19), 0.64, zb + 0.02, 0xe0202c, TAIL);
  box(g, 0.42, 0.13, 0.03, 0xe6e2d4, 0, 0.65, zb + 0.02);
  // Hood: a raised centre and the off-centre double slash.
  const hy = (z) => 0.8 + ((z - (zf + 0.06)) / (-0.86 - (zf + 0.06))) * (belt - 0.02 - 0.8);
  const hoodAt = (x0, x1, z0, z1, lift, h, color, skew = 0) => {
    const y = (z) => hy(z) + lift;
    hexa(g, [v3(x0, y(z0), z0), v3(x1, y(z0), z0), v3(x1 + skew, y(z1), z1), v3(x0 + skew, y(z1), z1), v3(x0, y(z0) + h, z0), v3(x1, y(z0) + h, z0), v3(x1 + skew, y(z1) + h, z1), v3(x0 + skew, y(z1) + h, z1)], color);
  };
  hoodAt(-0.5, 0.5, zf + 0.2, -0.98, -0.01, 0.03, upper);
  if (hoodStripe != null) {
    hoodAt(-0.44, -0.14, zf + 0.21, -0.98, 0.012, 0.014, hoodStripe);
    hoodAt(-0.08, 0.0, zf + 0.21, -0.98, 0.012, 0.014, hoodStripe);
  }
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) hoodAt(s * 0.34 - 0.09, s * 0.34 + 0.09, -1.2 + i * 0.07, -1.165 + i * 0.07, 0.022, 0.014, SEAM);
  // Cabin.
  const H = { y0: belt - 0.03, y1: 1.5, f0: -0.86, f1: -0.2, b0: sedan ? 1.42 : 1.5, b1: sedan ? 0.98 : 0.72, w0: 0.86, w1: 0.68, paint: upper, posts: sedan ? [[0.36, 0.42], [0.72, 0.77]] : [[0.5, 0.56]], cPost: sedan ? 0.16 : 0.24 };
  house(g, H);
  mirrors(g, 0.86, belt - 0.0, -0.58, upper);
  doors(g, W - 0.05, sill + 0.08, belt - 0.03, sedan ? [-0.66, 0.1, 0.78] : [-0.66, 0.66], sedan ? [-0.02, 0.68] : 0.5, 0.8);
  // Ducktail.
  if (!sedan) hexa(g, [v3(-0.86, belt - 0.03, zb - 0.34), v3(0.86, belt - 0.03, zb - 0.34), v3(0.86, belt - 0.05, zb - 0.0), v3(-0.86, belt - 0.05, zb - 0.0), v3(-0.84, belt, zb - 0.28), v3(0.84, belt, zb - 0.28), v3(0.84, belt + 0.1, zb + 0.05), v3(-0.84, belt + 0.1, zb + 0.05)], lower);
  for (const s of [-1, 1]) for (const z of [wf, wr]) rim(g, s * (W - 0.16), z, r, 0.33, wheel);
  g.userData.lamps = { head: [0.65, 0.66, zf - 0.08], tail: [0.6, 0.72, zb + 0.05] };
  g.userData.belt = belt;
  return { g, W, zf, zb, belt, H };
}

// COUPE: cream over teal, the CHASE CITY hero car.
export function coupeV20() {
  const { g } = notchback({ upper: PAINT.cream, lower: PAINT.teal, hoodStripe: PAINT.teal, wheel: { color: 0x9aa0a8 } });
  bake(g);
  return scaled(g);
}
// The patrol car: the same platform as a four-door, black with white doors
// and roof, push bar, light bar.
export function patrolV20() {
  const { g, W, zf, belt, H } = notchback({ upper: PAINT.black, lower: PAINT.black, sedan: true, sideStripe: false, bumper: 0x2e3036, wheel: { color: 0x6a6e76, dish: 0x1d1c21 } });
  for (const s of [-1, 1]) {
    const x0 = s * (W - 0.05), x1 = s * (W - 0.028);
    hexa(g, [v3(x0, 0.36, -0.66), v3(x1, 0.36, -0.66), v3(x1, 0.36, 0.64), v3(x0, 0.36, 0.64), v3(x0, belt - 0.05, -0.66), v3(x1, belt - 0.05, -0.66), v3(x1, belt - 0.05, 0.78), v3(x0, belt - 0.05, 0.78)], PAINT.white);
    box(g, 0.012, 0.52, 0.018, SEAM, s * (W - 0.024), 0.38, 0.1);
    for (const z of [-0.02, 0.66]) box(g, 0.03, 0.04, 0.15, SEAM, s * (W - 0.016), 0.8, z);
  }
  // White roof and pillars over the black body.
  const e = 0.03;
  hexa(g, [v3(-H.w1 - e, H.y1 - 0.05, H.f1 - e), v3(H.w1 + e, H.y1 - 0.05, H.f1 - e), v3(H.w1 + e, H.y1 - 0.05, H.b1 + e), v3(-H.w1 - e, H.y1 - 0.05, H.b1 + e),
    v3(-H.w1 + 0.06, H.y1 + 0.085, H.f1 + 0.1), v3(H.w1 - 0.06, H.y1 + 0.085, H.f1 + 0.1), v3(H.w1 - 0.06, H.y1 + 0.085, H.b1 - 0.1), v3(-H.w1 + 0.06, H.y1 + 0.085, H.b1 - 0.1)], PAINT.white);
  sideDecal(g, decal("POLICE", null, "#17181d", 0.86, 0.24), W - 0.02, 0.58, -0.02);
  // Push bar.
  for (const x of [-0.4, 0.4]) box(g, 0.09, 0.44, 0.09, TRIM, x, 0.3, zf - 0.22);
  for (const y of [0.42, 0.62]) box(g, 0.9, 0.06, 0.07, TRIM, 0, y, zf - 0.22);
  const lens = lightBar(g, H.y1 + 0.09, 0.32, 1.36, 0.32);
  const roofText = decal("POLICE", null, "#17181d", 0.86, 0.24);
  roofText.rotation.set(-Math.PI / 2, 0, Math.PI / 2);
  roofText.position.set(0, H.y1 + 0.1, 0.66);
  roofText.rotation.z = 0;
  g.add(roofText);
  bake(g, [lens.red, lens.blue]);
  const out = scaled(g);
  out.userData.red = lens.red;
  out.userData.blue = lens.blue;
  return out;
}

// SUPER: a red wedge, cab forward, wide hips, big rear wing.
export function supercarV20() {
  const g = new THREE.Group(), RED = PAINT.red, BLK = 0x1c1d23;
  const W = 1.05, zf = -2.08, zb = 1.98, r = 0.41, rr = 0.45, wf = -1.27, wr = 1.2, sill = 0.17, belt = 0.86;
  // Centre body: a single wedge line from the nose to the tail.
  // (The nose is lower than the front wheels: only the outer thirds are
  // cut by the wheel openings, the centre stays whole.)
  const wedge = [[zf, 0.24], [zf + 0.02, 0.36], [-0.95, 0.72], [0.9, belt + 0.02], [zb - 0.04, belt], [zb, 0.7], [zb - 0.1, 0.3], [zb - 0.3, sill]];
  prism(g, [...wedge, [zf + 0.1, sill]], -0.62, 0.62, RED, { bevel: 0.03 });
  for (const s of [-1, 1]) {
    const X = s < 0 ? [-W + 0.12, -0.55] : [0.55, W - 0.12];
    prism(g, [[wf + r + 0.06, 0.66], [0.9, belt], [wr - rr - 0.07, belt], ...arch(wr, rr, rr + 0.07, sill).slice(5), ...arch(wf, r, r + 0.06, sill).slice(0, 3)], X[0], X[1], RED, { bevel: 0.03 });
    box(g, 0.36, 0.2, 0.3, RED, s * 0.74, sill + 0.02, zf + 0.26);
  }
  box(g, 1.7, 0.5, 2.6, 0x101116, 0, 0.18, 0.4);
  for (const s of [-1, 1]) {
    // Front wing: a blade rising over the wheel; rear haunch, wider.
    hexa(g, [v3(s * 0.5, 0.3, zf + 0.04), v3(s * 0.9, 0.28, zf + 0.22), v3(s * W, 0.6, -0.72), v3(s * 0.5, 0.6, -0.72), v3(s * 0.52, 0.42, zf + 0.12), v3(s * 0.88, 0.45, zf + 0.34), v3(s * (W - 0.1), 0.85, -0.86), v3(s * 0.6, 0.8, -0.72)].map((q) => q), RED);
    const X = s < 0 ? [-W - 0.05, -W + 0.2] : [W - 0.2, W + 0.05];
    prism(g, [[0.36, 0.74], [0.86, belt + 0.06], [1.5, belt + 0.08], [zb - 0.02, belt], [zb - 0.02, 0.42], ...arch(wr, rr, rr + 0.07, sill + 0.1), [0.52, 0.34]], X[0], X[1], RED, { bevel: 0.05 });
    flare(g, wf, r, r + 0.055, 0.07, W - 0.09, 0.08, RED, sill + 0.08);
    // Door blade and the black intake ahead of the rear wheel.
    hexa(g, [v3(s * (W - 0.13), 0.3, -0.78), v3(s * (W - 0.02), 0.3, -0.78), v3(s * (W + 0.0), 0.3, 0.56), v3(s * (W - 0.13), 0.3, 0.56), v3(s * (W - 0.16), 0.76, -0.8), v3(s * (W - 0.12), 0.76, -0.8), v3(s * (W - 0.16), 0.84, 0.4), v3(s * (W - 0.2), 0.84, 0.4)], RED);
    hexa(g, [v3(s * (W - 0.1), 0.36, 0.26), v3(s * (W + 0.02), 0.36, 0.26), v3(s * (W + 0.03), 0.36, 0.62), v3(s * (W - 0.1), 0.36, 0.62), v3(s * (W - 0.12), 0.8, 0.44), v3(s * (W - 0.02), 0.74, 0.44), v3(s * (W + 0.03), 0.78, 0.66), v3(s * (W - 0.12), 0.8, 0.66)], BLK);
    box(g, 0.14, 0.1, 1.5, BLK, s * (W - 0.03), 0.16, -0.0); // side skirt
    // Slanted slit lamps on the nose.
    const q = [v3(s * 0.46, 0.44, zf + 0.12), v3(s * 0.88, 0.47, zf + 0.34), v3(s * 0.86, 0.565, zf + 0.62), v3(s * 0.62, 0.52, zf + 0.4)];
    panel(g, q, 0.03, BLK, v3(0, 0, -1));
    const c = q.reduce((a, b) => a.add(b), v3(0, 0, 0)).multiplyScalar(0.25);
    panel(g, q.map((a) => a.clone().lerp(c, 0.2).add(v3(0, 0.012, 0))), 0.04, 0xfff3cf, v3(0, 0, -1), { emissive: 0xffe2a0, emissiveIntensity: 1.2 });
    box(g, 0.46, 0.13, 0.12, BLK, s * 0.56, 0.2, zf + 0.06); // front intakes
    for (let i = 0; i < 2; i++) glow(g, 0.3, 0.055, s * 0.62, 0.6 + i * 0.085, zb + 0.0, 0xff2430, { emissive: 0xe0101c, emissiveIntensity: 0.9 });
  }
  // Splitter, rear black panel, diffuser, exhausts.
  hexa(g, [v3(-1.0, 0.1, zf + 0.28), v3(1.0, 0.1, zf + 0.28), v3(0.8, 0.1, zf - 0.12), v3(-0.8, 0.1, zf - 0.12), v3(-1.0, 0.16, zf + 0.28), v3(1.0, 0.16, zf + 0.28), v3(0.8, 0.16, zf - 0.12), v3(-0.8, 0.16, zf - 0.12)], BLK);
  box(g, 1.7, 0.26, 0.06, BLK, 0, 0.55, zb - 0.02);
  box(g, 1.7, 0.2, 0.24, BLK, 0, 0.2, zb - 0.12);
  for (const x of [-0.16, 0.16]) add(g, flat(new THREE.CylinderGeometry(0.08, 0.08, 0.16, 10)), STEEL, x, 0.38, zb + 0.02).rotation.x = Math.PI / 2;
  // Hood creases and vents.
  for (const s of [-1, 1]) hexa(g, [v3(s * 0.2, 0.47, -1.7), v3(s * 0.24, 0.47, -1.7), v3(s * 0.42, 0.7, -1.0), v3(s * 0.14, 0.7, -1.0), v3(s * 0.2, 0.485, -1.7), v3(s * 0.24, 0.485, -1.7), v3(s * 0.42, 0.735, -1.0), v3(s * 0.14, 0.735, -1.0)], BLK);
  house(g, { y0: 0.76, y1: 1.24, f0: -1.0, f1: -0.08, b0: 1.5, b1: 0.5, w0: 0.84, w1: 0.56, paint: RED, posts: [[0.5, 0.58]], cPost: 0.34, aPost: 0.05, back: 0.2, rail: 0.1, slab: 0.045 });
  // Engine louvres on the sloping back.
  for (let i = 0; i < 4; i++) box(g, 0.74, 0.03, 0.11, BLK, 0, 1.18 - i * 0.095, 0.72 + i * 0.2);
  mirrors(g, 0.8, 0.86, -0.62, RED, 0.9);
  // Wing.
  for (const s of [-1, 1]) {
    hexa(g, [v3(s * 0.66, belt, zb - 0.42), v3(s * 0.73, belt, zb - 0.42), v3(s * 0.73, belt, zb - 0.16), v3(s * 0.66, belt, zb - 0.16), v3(s * 0.66, 1.2, zb - 0.26), v3(s * 0.73, 1.2, zb - 0.26), v3(s * 0.73, 1.2, zb - 0.02), v3(s * 0.66, 1.2, zb - 0.02)], BLK);
    hexa(g, [v3(s * 1.05, 1.1, zb - 0.36), v3(s * 1.1, 1.1, zb - 0.36), v3(s * 1.1, 1.12, zb + 0.16), v3(s * 1.05, 1.12, zb + 0.16), v3(s * 1.05, 1.27, zb - 0.3), v3(s * 1.1, 1.27, zb - 0.3), v3(s * 1.1, 1.37, zb + 0.16), v3(s * 1.05, 1.37, zb + 0.16)], RED);
  }
  hexa(g, [v3(-1.07, 1.18, zb - 0.34), v3(1.07, 1.18, zb - 0.34), v3(1.07, 1.22, zb + 0.12), v3(-1.07, 1.22, zb + 0.12), v3(-1.07, 1.22, zb - 0.32), v3(1.07, 1.22, zb - 0.32), v3(1.07, 1.3, zb + 0.14), v3(-1.07, 1.3, zb + 0.14)], RED);
  for (const s of [-1, 1]) {
    rim(g, s * (W - 0.15), wf, r, 0.34, { color: 0x7d838d, spokes: 5, face: 0.72 });
    rim(g, s * (W - 0.15), wr, rr, 0.44, { color: 0x7d838d, spokes: 5, face: 0.72 });
  }
  g.userData.lamps = { head: [0.7, 0.52, zf + 0.2], tail: [0.62, 0.68, zb + 0.04] };
  g.userData.belt = 0.8;
  bake(g);
  return scaled(g);
}

// MINI: a blue two-box city hatch, upright and short.
export function miniV20() {
  const g = new THREE.Group(), BLU = PAINT.blue;
  const W = 0.98, zf = -1.47, zb = 1.43, r = 0.38, wf = -0.88, wr = 0.84, ar = r + 0.07, sill = 0.27, belt = 1.02;
  prism(g, [[zf, 0.44], [zf, 0.84], [zf + 0.1, 0.92], [-0.72, belt], [zb - 0.04, belt], [zb, belt - 0.06], [zb, 0.44], [zb - 0.1, sill], ...arch(wr, r, ar, sill), ...arch(wf, r, ar, sill), [zf + 0.1, sill]], -W + 0.05, W - 0.05, BLU, { bevel: 0.06 });
  box(g, 1.3, 0.6, 2.5, 0x101116, 0, 0.22, 0);
  flare(g, wf, r, ar, 0.09, W - 0.05, 0.05, 0x24262c, sill + 0.02);
  flare(g, wr, r, ar, 0.09, W - 0.05, 0.05, 0x24262c, sill + 0.02);
  for (const s of [-1, 1]) {
    box(g, 0.05, 0.13, 0.78, 0x24262c, s * (W - 0.04), sill, -0.02);
    box(g, 0.03, 0.05, 0.78, SEAM, s * (W - 0.04), 0.66, -0.02);
    box(g, 0.46, 0.27, 0.05, SEAM, s * 0.62, 0.55, zf - 0.02);
    glow(g, 0.34, 0.2, s * 0.64, 0.585, zf - 0.045, 0xfff0b8);
    glow(g, 0.24, 0.05, s * 0.6, 0.41, zf - 0.13, 0xff9a2a, { emissive: 0xff7a10, emissiveIntensity: 0.7 });
    glow(g, 0.16, 0.34, s * 0.8, 0.58, zb + 0.01, 0xe0202c, TAIL);
    glow(g, 0.16, 0.09, s * 0.8, 0.48, zb + 0.01, 0xff9a2a, { emissive: 0xff7a10, emissiveIntensity: 0.4 });
  }
  box(g, 0.84, 0.22, 0.05, SEAM, 0, 0.575, zf - 0.02);
  for (let i = 0; i < 4; i++) box(g, 0.8, 0.018, 0.02, 0x55535c, 0, 0.6 + i * 0.05, zf - 0.05);
  box(g, 0.13, 0.11, 0.03, 0xe6e2d4, 0, 0.63, zf - 0.06);
  for (const [z0, z1] of [[zf - 0.13, zf + 0.12], [zb + 0.12, zb - 0.12]])
    hexa(g, [v3(-W + 0.14, 0.31, z0), v3(W - 0.14, 0.31, z0), v3(W, 0.31, z1), v3(-W, 0.31, z1), v3(-W + 0.14, 0.52, z0), v3(W - 0.14, 0.52, z0), v3(W, 0.52, z1), v3(-W, 0.52, z1)], 0x24262c);
  box(g, 0.4, 0.12, 0.03, 0xe6e2d4, 0, 0.6, zb + 0.01);
  // White bonnet stripes.
  for (const s of [-1, 1]) hexa(g, [v3(s * 0.12, 0.925, zf + 0.12), v3(s * 0.3, 0.925, zf + 0.12), v3(s * 0.3, belt + 0.004, -0.74), v3(s * 0.12, belt + 0.004, -0.74), v3(s * 0.12, 0.94, zf + 0.12), v3(s * 0.3, 0.94, zf + 0.12), v3(s * 0.3, belt + 0.018, -0.74), v3(s * 0.12, belt + 0.018, -0.74)], PAINT.white);
  house(g, { y0: belt - 0.03, y1: 1.72, f0: -0.7, f1: -0.26, b0: zb - 0.06, b1: 1.08, w0: 0.88, w1: 0.74, paint: BLU, posts: [[0.44, 0.5]], cPost: 0.14, rail: 0.1, slab: 0.06 });
  // Roof stripes, a small hatch spoiler.
  for (const s of [-1, 1]) box(g, 0.18, 0.02, 1.12, PAINT.white, s * 0.21, 1.775, 0.41);
  hexa(g, [v3(-0.7, 1.7, 0.98), v3(0.7, 1.7, 0.98), v3(0.68, 1.7, 1.3), v3(-0.68, 1.7, 1.3), v3(-0.68, 1.78, 0.98), v3(0.68, 1.78, 0.98), v3(0.66, 1.76, 1.32), v3(-0.66, 1.76, 1.32)], BLU);
  mirrors(g, 0.86, belt, -0.48, BLU, 0.95);
  doors(g, W - 0.05, sill + 0.1, belt - 0.03, [-0.46, 0.5], 0.36, 0.84);
  for (const s of [-1, 1]) for (const z of [wf, wr]) rim(g, s * (W - 0.15), z, r, 0.3, { color: 0xa6acb5, spokes: 6 });
  g.userData.lamps = { head: [0.64, 0.68, zf - 0.07], tail: [0.8, 0.75, zb + 0.04] };
  g.userData.belt = belt;
  bake(g);
  // (The MINI's approved size: 0.672, about 1.3 x 1.8 m, the smallest car.)
  const out = scaled(g);
  out.scale.setScalar(0.672);
  return out;
}

// MONSTER: a yellow pickup high on huge lugged tyres.
export function monsterV20() {
  const g = new THREE.Group(), YEL = PAINT.yellow, BLK = 0x1f2026;
  const R = 0.86, W = 1.06, zf = -1.94, zb = 1.94, wz = 1.2, y = 1.2, belt = y + 0.66;
  prism(g, [[zf, y + 0.06], [zf, y + 0.44], [zf + 0.1, y + 0.52], [-0.78, belt - 0.02], [zb, belt - 0.02], [zb, y + 0.08], [zb - 0.1, y - 0.04], ...arch(wz, R - 0.06, 0.98, y - 0.04, 6), ...arch(-wz, R - 0.06, 0.98, y - 0.04, 6), [zf + 0.1, y - 0.04]], -W + 0.08, W - 0.08, YEL, { bevel: 0.05 });
  for (const z of [-wz, wz]) flare(g, z, R - 0.06, 0.93, 0.12, W - 0.08, 0.12, BLK, y - 0.02);
  // Chassis: rails, axles, coil-overs, links.
  for (const s of [-1, 1]) {
    box(g, 0.14, 0.18, 3.3, 0x2b2a30, s * 0.42, y - 0.22, 0);
    for (const z of [-wz, wz]) {
      for (const k of [-0.2, 0.2]) {
        const sh = add(g, flat(new THREE.CylinderGeometry(0.075, 0.075, 0.62, 8)), 0xd8202c, s * 0.56, R + 0.3, z + k);
        sh.rotation.x = k * 0.9;
      }
      box(g, 0.08, 0.08, 0.95, 0x55535c, s * 0.3, R - 0.12, z * 0.62);
    }
  }
  for (const z of [-wz, wz]) {
    box(g, 1.9, 0.17, 0.17, 0x55535c, 0, R - 0.085, z);
    add(g, flat(new THREE.IcosahedronGeometry(0.24, 0)), 0x55535c, 0, R, z);
  }
  // Face.
  box(g, 1.6, 0.34, 0.06, BLK, 0, y + 0.08, zf - 0.02);
  for (let i = 0; i < 5; i++) box(g, 0.08, 0.26, 0.03, YEL, -0.32 + i * 0.16, y + 0.12, zf - 0.05);
  for (const s of [-1, 1]) {
    glow(g, 0.27, 0.2, s * 0.62, y + 0.15, zf - 0.05, 0xfff0b8);
    glow(g, 0.12, 0.3, s * 0.78, y + 0.14, zb, 0xe0202c, TAIL);
  }
  hexa(g, [v3(-0.8, y - 0.14, zf - 0.22), v3(0.8, y - 0.14, zf - 0.22), v3(0.95, y - 0.14, zf + 0.1), v3(-0.95, y - 0.14, zf + 0.1), v3(-0.8, y + 0.04, zf - 0.22), v3(0.8, y + 0.04, zf - 0.22), v3(0.95, y + 0.04, zf + 0.1), v3(-0.95, y + 0.04, zf + 0.1)], BLK);
  box(g, 1.6, 0.16, 0.16, BLK, 0, y - 0.06, zb + 0.06);
  // Hood scoop and black hood stripe.
  hexa(g, [v3(-0.3, y + 0.53, zf + 0.25), v3(0.3, y + 0.53, zf + 0.25), v3(0.3, belt - 0.02, -0.84), v3(-0.3, belt - 0.02, -0.84), v3(-0.24, y + 0.62, zf + 0.42), v3(0.24, y + 0.62, zf + 0.42), v3(0.26, belt + 0.06, -0.86), v3(-0.26, belt + 0.06, -0.86)], BLK);
  // Black side slashes.
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
    const x0 = s * (W - 0.085), x1 = s * (W - 0.065), z0 = -0.22 + i * 0.22;
    hexa(g, [v3(x0, y + 0.1, z0), v3(x1, y + 0.1, z0), v3(x1, y + 0.1, z0 + 0.12), v3(x0, y + 0.1, z0 + 0.12), v3(x0, belt - 0.12, z0 + 0.2), v3(x1, belt - 0.12, z0 + 0.2), v3(x1, belt - 0.12, z0 + 0.32), v3(x0, belt - 0.12, z0 + 0.32)], BLK);
  }
  // Cab, bed, roll bar with lamps.
  house(g, { y0: belt - 0.03, y1: belt + 0.56, f0: -0.78, f1: -0.34, b0: 0.6, b1: 0.5, w0: 0.92, w1: 0.78, paint: YEL, posts: [], cPost: 0.16, aPost: 0.09, slab: 0.06 });
  hexa(g, [v3(-0.72, belt - 0.04, 0.72), v3(0.72, belt - 0.04, 0.72), v3(0.72, belt - 0.04, zb - 0.12), v3(-0.72, belt - 0.04, zb - 0.12), v3(-0.72, belt + 0.0, 0.72), v3(0.72, belt + 0.0, 0.72), v3(0.72, belt + 0.0, zb - 0.12), v3(-0.72, belt + 0.0, zb - 0.12)], 0x101116);
  for (const s of [-1, 1]) {
    box(g, 0.1, 0.07, 1.22, YEL, s * 0.83, belt - 0.03, 1.28);
    box(g, 0.09, 0.72, 0.09, BLK, s * 0.72, belt - 0.03, 0.74);
    hexa(g, [v3(s * 0.68, belt, 1.42), v3(s * 0.76, belt, 1.42), v3(s * 0.76, belt, 1.54), v3(s * 0.68, belt, 1.54), v3(s * 0.68, belt + 0.66, 0.72), v3(s * 0.76, belt + 0.66, 0.72), v3(s * 0.76, belt + 0.66, 0.84), v3(s * 0.68, belt + 0.66, 0.84)], BLK);
  }
  box(g, 1.54, 0.09, 0.1, BLK, 0, belt + 0.66, 0.74);
  for (const x of [-0.54, -0.18, 0.18, 0.54]) {
    box(g, 0.24, 0.19, 0.12, BLK, x, belt + 0.75, 0.74);
    glow(g, 0.19, 0.135, x, belt + 0.778, 0.67, 0xfff0b8);
  }
  mirrors(g, 0.84, belt + 0.02, -0.56, BLK);
  doors(g, W - 0.08, y + 0.02, belt - 0.03, [-0.6, 0.56], 0.42, belt - 0.13);
  for (const s of [-1, 1]) for (const z of [-wz, wz]) rim(g, s * 1.16, z, R, 0.62, { color: 0xc3c8cf, dish: 0x2b2d33, spokes: 6, lugs: 14, face: 0.54 });
  g.userData.lamps = { head: [0.62, y + 0.25, zf - 0.08], tail: [0.78, y + 0.29, zb + 0.04] };
  g.userData.belt = belt;
  bake(g);
  return scaled(g);
}

// ARMORED: a gunmetal six-window security truck on run-flat tyres.
export function armoredV20() {
  const g = new THREE.Group(), GM = PAINT.gunmetal, DK = 0x24262c, LT = 0x565b64;
  const W = 1.1, zf = -2.0, zb = 2.0, r = 0.54, wf = -1.24, wr = 1.22, ar = r + 0.08, sill = 0.42, belt = 1.34;
  prism(g, [[zf, 0.6], [zf, 1.12], [zf + 0.12, 1.22], [-1.02, belt - 0.02], [zb, belt], [zb, 0.6], [zb - 0.12, sill], ...arch(wr, r, ar, sill), ...arch(wf, r, ar, sill), [zf + 0.14, sill]], -W + 0.06, W - 0.06, GM, { bevel: 0.07 });
  box(g, 1.4, 0.8, 3.4, 0x101116, 0, 0.36, 0);
  flare(g, wf, r, ar, 0.13, W - 0.06, 0.07, DK, sill + 0.02);
  flare(g, wr, r, ar, 0.13, W - 0.06, 0.07, DK, sill + 0.02);
  // Tall armoured cabin: near-vertical sides, small thick windows.
  const y1 = 2.12, f0 = -1.0, f1 = -0.62, b0 = zb - 0.02, b1 = zb - 0.14, w0 = W - 0.1, w1 = W - 0.24;
  const lo = [v3(-w0, belt - 0.03, f0), v3(w0, belt - 0.03, f0), v3(w0, belt - 0.03, b0), v3(-w0, belt - 0.03, b0)], hi = [v3(-w1, y1, f1), v3(w1, y1, f1), v3(w1, y1, b1), v3(-w1, y1, b1)];
  hexa(g, [...lo, ...hi], GM);
  const inside = v3(0, 1.7, 0.4);
  const win = (q, u0, u1, v0, v1) => {
    panel(g, subQuad(q, u0, u1, v0, v1), 0.05, DK, inside);
    const du = 0.018, dv = 0.07;
    panel(g, subQuad(q, u0 + du, u1 - du, v0 + dv, v1 - dv), 0.062, TINT, inside, { roughness: 0.25 });
  };
  for (const s of [-1, 1]) {
    const q = s < 0 ? [lo[0], lo[3], hi[3], hi[0]] : [lo[1], lo[2], hi[2], hi[1]];
    win(q, 0.08, 0.31, 0.2, 0.86);
    win(q, 0.36, 0.55, 0.2, 0.86);
    win(q, 0.61, 0.76, 0.3, 0.8);
    win(q, 0.8, 0.95, 0.3, 0.8);
    // Rivet rows, belt armour plate, step.
    for (let i = 0; i < 9; i++) box(g, 0.03, 0.045, 0.045, LT, s * (W - 0.055), belt - 0.13, -0.95 + i * 0.35);
    box(g, 0.05, 0.3, 1.02, LT, s * (W - 0.05), 0.72, -0.01);
    box(g, 0.2, 0.07, 1.06, DK, s * (W + 0.0), 0.4, -0.01);
    box(g, 0.03, 0.045, 0.2, 0x101116, s * (W - 0.04), belt - 0.26, 0.42);
    box(g, 0.03, 0.045, 0.2, 0x101116, s * (W - 0.04), belt - 0.26, -0.42);
    // Yellow class stripe.
    box(g, 0.02, 0.05, 1.02, PAINT.yellow, s * (W - 0.018), 0.96, -0.01);
  }
  const fq = [lo[0], lo[1], hi[1], hi[0]];
  win(fq, 0.05, 0.485, 0.14, 0.9);
  win(fq, 0.515, 0.95, 0.14, 0.9);
  const bq = [lo[2], lo[3], hi[3], hi[2]];
  win(bq, 0.1, 0.45, 0.35, 0.85);
  win(bq, 0.55, 0.9, 0.35, 0.85);
  // Roof: slab, rack, amber lamp row.
  hexa(g, [v3(-w1 - 0.03, y1 - 0.02, f1 - 0.03), v3(w1 + 0.03, y1 - 0.02, f1 - 0.03), v3(w1 + 0.03, y1 - 0.02, b1 + 0.03), v3(-w1 - 0.03, y1 - 0.02, b1 + 0.03), v3(-w1 + 0.06, y1 + 0.08, f1 + 0.1), v3(w1 - 0.06, y1 + 0.08, f1 + 0.1), v3(w1 - 0.06, y1 + 0.08, b1 - 0.08), v3(-w1 + 0.06, y1 + 0.08, b1 - 0.08)], DK);
  for (const s of [-1, 1]) box(g, 0.06, 0.1, 1.9, LT, s * 0.62, y1 + 0.08, 0.72);
  for (let i = 0; i < 4; i++) box(g, 1.24, 0.05, 0.07, LT, 0, y1 + 0.14, -0.05 + i * 0.5);
  for (const x of [-0.5, -0.17, 0.17, 0.5]) {
    box(g, 0.26, 0.15, 0.14, DK, x, y1 + 0.08, f1 + 0.24);
    glow(g, 0.2, 0.1, x, y1 + 0.105, f1 + 0.16, 0xffd676, { emissive: 0xffb020, emissiveIntensity: 1.2 });
  }
  // Face: vertical bars, square lamps, a tube guard and a ram bumper.
  box(g, 1.86, 0.44, 0.06, 0x101116, 0, 0.68, zf - 0.02);
  for (let i = 0; i < 6; i++) box(g, 0.07, 0.38, 0.05, LT, -0.375 + i * 0.15, 0.71, zf - 0.05);
  for (const s of [-1, 1]) {
    box(g, 0.34, 0.32, 0.05, DK, s * 0.72, 0.74, zf - 0.04);
    glow(g, 0.26, 0.2, s * 0.72, 0.8, zf - 0.06, 0xfff0b8);
    glow(g, 0.14, 0.32, s * 0.9, 0.78, zb, 0xe0202c, TAIL);
    box(g, 0.09, 0.62, 0.09, LT, s * 0.5, 0.5, zf - 0.24);
  }
  for (const yy of [0.74, 1.04]) box(g, 1.1, 0.075, 0.08, LT, 0, yy, zf - 0.24);
  hexa(g, [v3(-0.9, 0.36, zf - 0.22), v3(0.9, 0.36, zf - 0.22), v3(W, 0.36, zf + 0.1), v3(-W, 0.36, zf + 0.1), v3(-0.9, 0.64, zf - 0.22), v3(0.9, 0.64, zf - 0.22), v3(W, 0.64, zf + 0.1), v3(-W, 0.64, zf + 0.1)], DK);
  box(g, 2.0, 0.2, 0.18, DK, 0, 0.44, zb + 0.05);
  for (const s of [-1, 1]) box(g, 0.16, 0.12, 0.03, PAINT.yellow, s * 0.68, 0.44, zf - 0.23);
  // Hood plate with bolts and vents.
  hexa(g, [v3(-0.66, 1.21, zf + 0.22), v3(0.66, 1.21, zf + 0.22), v3(0.7, belt - 0.03, -1.1), v3(-0.7, belt - 0.03, -1.1), v3(-0.64, 1.26, zf + 0.24), v3(0.64, 1.26, zf + 0.24), v3(0.68, belt + 0.025, -1.1), v3(-0.68, belt + 0.025, -1.1)], LT);
  mirrors(g, W - 0.1, belt + 0.08, -0.78, DK, 1.25);
  for (const s of [-1, 1]) for (const z of [wf, wr]) rim(g, s * (W - 0.16), z, r, 0.42, { color: 0x6a6e76, dish: 0x24262c, spokes: 8, lugs: 14, face: 0.56 });
  g.userData.lamps = { head: [0.72, 0.9, zf - 0.08], tail: [0.9, 0.94, zb + 0.04] };
  g.userData.belt = belt;
  bake(g);
  return scaled(g);
}

// Player id -> model.
export const V20_PLAYER = { starter: coupeV20, super: supercarV20, mini: miniV20, monster: monsterV20, armored: armoredV20 };
