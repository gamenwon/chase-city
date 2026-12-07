// Casual visual pass: giant 3D advertising sculptures for shop roofs
// (burger, donut, pizza slice, coffee cup, ice-cream cone, hot dog, apple,
// the fireworks shop's rocket). Chunky low-poly, bright, readable from the
// chase camera. Each is built round its own centre (so it can tumble and
// roll as one piece): `r` its collision radius, `lift` the height of its
// centre when it rests on the ground, `rolls` round enough to roll away
// along the road, `wheel` rolls upright like a wheel (the donut).
// Local frame: +z faces the street, +y up.
import * as THREE from "three";
import { B, G, cyl, add } from "./parts.js";

const seg = (n) => n;
function sphere(p, r, c, x, y, z, sx = 1, sy = 1, sz = 1, ws = 10, hs = 7, phiLen = Math.PI) {
  const m = add(p, new THREE.SphereGeometry(r, ws, hs, 0, Math.PI * 2, 0, phiLen), c, x, y, z);
  m.scale.set(sx, sy, sz);
  return m;
}
function disc(p, r, h, c, x, y, z, n = 14) {
  return cyl(p, r, r, h, c, x, y - h / 2, z, n);
}

function burger(g) {
  // Bun bottom, patty, cheese drips, lettuce, tomato, bun top with seeds.
  disc(g, 1.5, 0.45, 0xd9973c, 0, -0.95, 0);
  disc(g, 1.62, 0.42, 0x5a2e1a, 0, -0.52, 0);
  const cheese = B(g, 2.9, 0.1, 2.9, 0xffc21a, 0, -0.33, 0);
  cheese.rotation.y = Math.PI / 4;
  disc(g, 1.7, 0.14, 0x4fbf3a, 0, -0.18, 0, 12);
  disc(g, 1.45, 0.16, 0xe8402a, 0, -0.04, 0);
  sphere(g, 1.55, 0xe0a24a, 0, 0.02, 0, 1, 0.72, 1, 14, 8, Math.PI / 2);
  for (let i = 0; i < 14; i++) {
    const a = i * 2.39, rr = 0.35 + (i % 4) * 0.27;
    const s = B(g, 0.16, 0.06, 0.08, 0xfff4d6, Math.cos(a) * rr, 0.0 + Math.sqrt(Math.max(0, 1 - (rr / 1.55) ** 2)) * 1.1, Math.sin(a) * rr, a);
    s.rotation.x = 0.3;
  }
}
function donut(g) {
  // Standing upright (its hole facing the street): dough, pink icing,
  // sprinkles.
  const ring = new THREE.Group();
  ring.rotation.x = 0; // torus lies in the x-y plane: faces +z already
  g.add(ring);
  add(ring, new THREE.TorusGeometry(1.15, 0.58, 8, 18), 0xe0a65a, 0, 0, 0);
  const icing = add(ring, new THREE.TorusGeometry(1.15, 0.6, 8, 18, Math.PI * 2), 0xff6fb4, 0, 0, 0.12);
  icing.scale.set(1, 1, 0.75);
  const cols = [0xffffff, 0x4ae8ff, 0xffd23a, 0x5cd65a, 0x8a5aff];
  for (let i = 0; i < 26; i++) {
    const a = i * 0.83, rr = 1.15 + Math.sin(i * 1.7) * 0.35;
    const s = B(g, 0.22, 0.07, 0.07, cols[i % cols.length], Math.cos(a) * rr, Math.sin(a) * rr - 0.035, 0.5 + 0.1 * Math.cos(i));
    s.rotation.z = a * 1.7;
  }
}
function pizza(g) {
  // A slice standing on its crust, tip up and tilted to the street.
  const slice = new THREE.Group();
  slice.rotation.x = -0.35;
  g.add(slice);
  const shape = new THREE.Shape();
  shape.moveTo(-1.35, -1.3);
  shape.lineTo(1.35, -1.3);
  shape.lineTo(0, 1.9);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.22, bevelEnabled: false });
  geo.translate(0, 0, -0.11);
  add(slice, geo, 0xffc83a, 0, 0, 0);
  const crust = B(slice, 2.9, 0.42, 0.42, 0xc8792a, 0, -1.5, 0);
  crust.rotation.x = 0;
  for (const [x, y] of [[-0.5, -0.6], [0.5, -0.7], [0, 0.1], [-0.15, 0.95], [0.6, -0.15]]) {
    const pep = cyl(slice, 0.26, 0.26, 0.06, 0xc8282a, x, y, 0.12, 10);
    pep.rotation.x = Math.PI / 2;
  }
  for (const [x, y] of [[-0.8, -0.95], [0.2, -0.35], [0.95, -0.95]]) {
    const o = B(slice, 0.2, 0.08, 0.06, 0x3a9a3a, x, y, 0.13);
    o.rotation.z = x;
  }
}
function coffee(g) {
  // A takeaway-style cup on its saucer with a handle and steam.
  disc(g, 1.35, 0.14, 0xf4f1ea, 0, -1.05, 0, 16);
  cyl(g, 1.0, 0.75, 1.9, 0xf4f1ea, 0, -0.98, 0, 14);
  cyl(g, 1.02, 1.0, 0.36, 0xd62f2a, 0, -0.2, 0, 14);
  disc(g, 0.92, 0.06, 0x5a3420, 0, 0.9, 0, 14);
  const handle = add(g, new THREE.TorusGeometry(0.42, 0.13, 6, 10, Math.PI * 1.2), 0xf4f1ea, 0.98, -0.05, 0);
  handle.rotation.z = -Math.PI * 0.6;
  for (const [x, h] of [[-0.3, 0.7], [0.25, 0.9]]) {
    const s = cyl(g, 0.12, 0.18, h, 0xffffff, x, 1.0, 0, 6);
    s.rotation.z = x * 0.4;
  }
}
function icecream(g) {
  // A waffle cone with two scoops and a cherry.
  const cone = cyl(g, 0.78, 0.08, 2.0, 0xd9973c, 0, -1.6, 0, 10);
  cone.rotation.y = 0.3;
  for (let i = 0; i < 4; i++) B(g, 1.3 - i * 0.28, 0.05, 0.05, 0xb5742a, 0, -0.95 - i * 0.42, 0.56 - i * 0.11);
  sphere(g, 0.82, 0x7affd8, 0, 0.45, 0, 1, 0.9, 1, 10, 8);
  sphere(g, 0.72, 0xff8ac8, 0.05, 1.3, 0.05, 1, 0.9, 1, 10, 8);
  sphere(g, 0.2, 0xd8202c, 0.1, 2.0, 0.1, 1, 1, 1, 6, 5);
  B(g, 0.04, 0.3, 0.04, 0x3a7a2a, 0.15, 2.12, 0.1);
}
function hotdog(g) {
  // Bun, sausage, mustard zigzag, lying along x.
  for (const s of [-1, 1]) {
    const bun = cyl(g, 0.55, 0.55, 3.2, 0xe0a24a, 0, -1.6, s * 0.38, 10);
    bun.rotation.z = Math.PI / 2;
    bun.position.set(0, -0.15, s * 0.38);
  }
  const saus = cyl(g, 0.42, 0.42, 3.8, 0xb8402a, 0, -1.9, 0, 10);
  saus.rotation.z = Math.PI / 2;
  saus.position.set(0, 0.2, 0);
  for (const s of [-1, 1]) sphere(g, 0.42, 0xb8402a, s * 1.9, 0.2, 0, 1, 1, 1, 8, 6);
  for (let i = 0; i < 9; i++) {
    const m = B(g, 0.46, 0.08, 0.12, 0xffd21a, -1.6 + i * 0.4, 0.58, 0);
    m.rotation.y = i % 2 ? 0.7 : -0.7;
  }
}
function apple(g) {
  sphere(g, 1.25, 0xe02a2a, 0, 0, 0, 1, 0.92, 1, 12, 9);
  sphere(g, 0.5, 0xff6a5a, -0.55, 0.45, 0.85, 1, 0.7, 0.5, 6, 5);
  cyl(g, 0.07, 0.09, 0.6, 0x5a3a24, 0, 1.0, 0, 6);
  const leaf = B(g, 0.7, 0.05, 0.32, 0x4fbf3a, 0.35, 1.35, 0);
  leaf.rotation.z = 0.5;
}
function rocket(g) {
  // The fireworks shop's rocket on its launch frame (red and gold).
  cyl(g, 0.55, 0.55, 2.8, 0xd62f2a, 0, -1.3, 0, 10);
  for (let i = 0; i < 3; i++) cyl(g, 0.57, 0.57, 0.18, 0xffd23a, 0, -1.0 + i * 0.9, 0, 10);
  cyl(g, 0.02, 0.55, 1.2, 0xffd23a, 0, 1.5, 0, 10);
  for (let i = 0; i < 4; i++) {
    const f = B(g, 0.08, 0.9, 0.7, 0x2457c5, 0, -1.6, 0, (i * Math.PI) / 2);
    f.position.set(Math.sin((i * Math.PI) / 2) * 0.55, -1.15, Math.cos((i * Math.PI) / 2) * 0.55);
  }
  const star = B(g, 0.6, 0.6, 0.05, 0xffffff, 0, 0.05, 0.57);
  star.rotation.z = Math.PI / 4;
}


// PORT CITY (environment pass): the harbour town's landmark shops - the
// fishmonger's fish, the crab shack's crab, the lobster house, the
// octopus grill, the shell shop's scallop, the tavern's barrel, the ship
// chandler's anchor. Same frame and scale as the food ones (+z to the
// street), several colourways each (the variant keys below).
function fish(g, c = [0x3f7fc0, 0xdfe8ef, 0x2a4f7a]) {
  // A big fish leaping, head up a little: body, belly, tail, fins, eye,
  // scales as darker bands.
  const f = new THREE.Group();
  f.rotation.z = 0.22;
  g.add(f);
  sphere(f, 1.0, c[0], 0, 0, 0, 1.75, 0.82, 0.55, 14, 10);
  sphere(f, 0.9, c[1], 0.15, -0.22, 0, 1.6, 0.6, 0.5, 12, 8);
  for (let i = 0; i < 4; i++) {
    const x = -0.9 + i * 0.5, rr = Math.sqrt(Math.max(0.05, 1 - (x / 1.75) ** 2));
    const band = cyl(f, rr * 0.83, rr * 0.83, 0.07, c[2], x, -0.035, 0, 12);
    band.rotation.z = Math.PI / 2;
    band.position.set(x, 0, 0);
    band.scale.set(1, 1, 0.66);
  }
  // Tail: two flukes.
  for (const s of [-1, 1]) {
    const t = B(f, 1.05, 0.12, 0.9, c[2], -2.0, -0.06, 0);
    t.rotation.set(Math.PI / 2, 0, s * 0.62);
    t.position.set(-2.1, s * 0.38, 0);
    t.scale.set(1, 1, 0.9);
  }
  const dors = B(f, 1.1, 0.08, 0.7, c[2], -0.1, 0, 0);
  dors.rotation.set(Math.PI / 2, 0, 0.35);
  dors.position.set(-0.1, 0.85, 0);
  for (const s of [-1, 1]) {
    const pec = B(f, 0.55, 0.06, 0.35, c[2], 0.75, -0.25, s * 0.5);
    pec.rotation.set(s * 0.5, 0, -0.5);
    sphere(f, 0.2, 0xffffff, 1.2, 0.2, s * 0.43, 1, 1, 0.5, 8, 6);
    sphere(f, 0.11, 0x111111, 1.24, 0.21, s * 0.5, 1, 1, 0.5, 6, 5);
  }
  // Mouth.
  B(f, 0.3, 0.06, 0.4, 0x6a2a2a, 1.62, -0.12, 0);
}
function crab(g, c = [0xd8402a, 0xf2a07a, 0x8a1e14]) {
  // Body, eye stalks, two raised claws, eight legs.
  sphere(g, 1.0, c[0], 0, -0.2, 0, 1.25, 0.5, 0.95, 14, 8);
  sphere(g, 0.9, c[1], 0, -0.32, 0, 1.15, 0.28, 0.85, 12, 6);
  for (let i = 0; i < 7; i++) sphere(g, 0.12, c[2], -0.8 + i * 0.27, 0.22, 0.5 - Math.abs(i - 3) * 0.05, 1, 0.6, 1, 6, 4);
  for (const s of [-1, 1]) {
    cyl(g, 0.06, 0.07, 0.5, c[0], s * 0.32, 0.1, 0.62, 6);
    sphere(g, 0.15, 0xffffff, s * 0.32, 0.66, 0.62, 1, 1, 1, 8, 6);
    sphere(g, 0.08, 0x111111, s * 0.32, 0.7, 0.74, 1, 1, 1, 6, 5);
    // Claw: an arm up and out, a big pincer.
    const arm = cyl(g, 0.16, 0.2, 1.0, c[0], 0, 0, 0, 8);
    arm.rotation.z = -s * 0.9;
    arm.position.set(s * 1.4, 0.15, 0.55);
    const cl = new THREE.Group();
    cl.position.set(s * 1.8, 0.75, 0.6);
    cl.rotation.z = s * 0.35;
    g.add(cl);
    sphere(cl, 0.48, c[0], 0, 0, 0, 1, 1.2, 0.8, 10, 8);
    const up = B(cl, 0.22, 0.75, 0.3, c[0], 0, 0.35, 0);
    up.rotation.z = s * 0.35;
    const lo = B(cl, 0.2, 0.6, 0.28, c[2], s * 0.28, 0.3, 0);
    lo.rotation.z = -s * 0.25;
    for (let k = 0; k < 4; k++) {
      // Legs: out and down, two joints.
      const z = -0.55 + k * 0.32;
      const l1 = B(g, 0.85, 0.12, 0.14, c[0], s * 1.35, -0.25, z);
      l1.rotation.z = s * 0.35;
      l1.rotation.y = s * (k - 1.5) * 0.25;
      const l2 = B(g, 0.12, 0.7, 0.12, c[2], s * 1.82, -0.95, z * 1.15);
      l2.rotation.z = -s * 0.3;
    }
  }
}
function lobster(g, c = [0xc82a1e, 0x8a1810, 0xf0c070]) {
  // Lying along x: claws forward (+x), the tail curling under at the back.
  sphere(g, 0.65, c[0], 0.6, 0, 0, 1.35, 0.75, 0.8, 12, 8);
  for (let i = 0; i < 5; i++) {
    const r = 0.58 - i * 0.07;
    const seg = sphere(g, r, i % 2 ? c[1] : c[0], -0.45 - i * 0.42, -i * 0.05, 0, 0.75, 0.75, 1, 10, 7);
    seg.rotation.z = -0.1 * i;
  }
  for (const s of [-1, 1]) {
    const fan = B(g, 0.55, 0.07, 0.38, c[1], -2.65, -0.35, s * 0.25);
    fan.rotation.y = s * 0.5;
    fan.rotation.z = 0.4;
    // Claws: arm, crusher.
    const arm = cyl(g, 0.12, 0.14, 1.1, c[0], 0, 0, 0, 7);
    arm.rotation.set(0, 0, -Math.PI / 2 + 0.35);
    arm.rotation.x = s * 0.55;
    arm.position.set(1.65, 0.25, s * 0.45);
    const cl = new THREE.Group();
    cl.position.set(2.35, 0.45, s * 0.85);
    cl.rotation.y = -s * 0.35;
    g.add(cl);
    sphere(cl, 0.45, c[0], 0, 0, 0, 1.6, 0.9, 0.75, 10, 8);
    const j = B(cl, 0.85, 0.16, 0.22, c[1], 0.75, 0.05, 0);
    j.rotation.z = 0.25;
    const j2 = B(cl, 0.7, 0.14, 0.2, c[0], 0.68, -0.2, 0);
    j2.rotation.z = -0.15;
    sphere(g, 0.12, 0x111111, 1.25, 0.42, s * 0.25, 1, 1, 1, 6, 5);
    // Antennae: long and swept back.
    const an = cyl(g, 0.025, 0.04, 2.4, c[2], 0, 0, 0, 5);
    an.rotation.set(s * 0.25, 0, -1.0);
    an.position.set(1.4, 0.4, s * 0.2);
    for (let k = 0; k < 3; k++) {
      const leg = B(g, 0.1, 0.55, 0.1, c[1], 0.3 + k * 0.3, -0.55, s * 0.55);
      leg.rotation.x = s * 0.6;
    }
  }
}
function octopus(g, c = [0x9a4ab8, 0xd896e0, 0x5a2070]) {
  // A big head over eight curling arms with suckers.
  sphere(g, 1.05, c[0], 0, 0.75, -0.15, 1, 1.15, 1, 14, 10);
  for (const s of [-1, 1]) {
    sphere(g, 0.27, 0xffffff, s * 0.38, 0.55, 0.72, 1, 1.15, 0.6, 8, 6);
    sphere(g, 0.14, 0x111111, s * 0.38, 0.52, 0.86, 1, 1.15, 0.6, 6, 5);
  }
  for (let a = 0; a < 8; a++) {
    const th = (a / 8) * Math.PI * 2 + 0.2, cs = Math.cos(th), sn = Math.sin(th);
    for (let k = 0; k < 7; k++) {
      // Out and curling up at the tip.
      const t = k / 6, rad = 0.55 + t * 1.6, y = -0.35 - Math.sin(t * Math.PI) * 0.25 + t * t * 0.6;
      const r = 0.3 - t * 0.2;
      sphere(g, r, k % 2 ? c[0] : c[1], cs * rad, y, sn * rad, 1, 0.8, 1, 8, 6);
    }
  }
  sphere(g, 0.7, c[2], 0, -0.05, 0, 1.2, 0.5, 1.2, 10, 6);
}
function scallop(g, c = [0xf2c8a8, 0xe07a5a, 0xfff0dc]) {
  // A scallop shell standing up, its fan of ribs to the street.
  const n = 11;
  for (let i = 0; i < n; i++) {
    const a = -1.2 + (2.4 * i) / (n - 1);
    const rib = new THREE.Group();
    rib.rotation.z = -a;
    rib.position.set(0, -1.1, 0);
    g.add(rib);
    const len = 2.1 - Math.abs(a) * 0.3;
    const m = B(rib, 0.42, len, 0.32, i % 2 ? c[0] : c[1], 0, 0, 0.12 - Math.abs(a) * 0.1);
    m.rotation.x = -0.12;
    sphere(rib, 0.23, i % 2 ? c[0] : c[1], 0, len, 0.12 - Math.abs(a) * 0.1, 1, 0.7, 0.8, 6, 5);
  }
  sphere(g, 1.45, c[2], 0, -0.25, -0.18, 1.05, 0.9, 0.3, 14, 8); // back
  for (const s of [-1, 1]) B(g, 0.55, 0.45, 0.3, c[1], s * 0.38, -1.4, 0.05); // hinge ears
}
function barrel(g, c = [0x9a6a3a, 0x3a3a40, 0x6a4424]) {
  // An oak barrel on its side on a cradle, iron hoops, a tap.
  const pts = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    pts.push(new THREE.Vector2(1.0 + Math.sin(t * Math.PI) * 0.22, -1.45 + t * 2.9));
  }
  const body = add(g, new THREE.LatheGeometry(pts, 16), c[0], 0, 0, 0);
  body.rotation.z = Math.PI / 2;
  for (const x of [-1.25, -0.55, 0.55, 1.25]) {
    const r = 1.0 + Math.sin(((x + 1.45) / 2.9) * Math.PI) * 0.22 + 0.04;
    const h = cyl(g, r, r, 0.14, c[1], x, -0.07, 0, 16);
    h.rotation.z = Math.PI / 2;
    h.position.set(x, 0, 0);
  }
  for (const s of [-1, 1]) {
    const lid = cyl(g, 0.98, 0.98, 0.06, c[2], 0, 0, 0, 16);
    lid.rotation.z = Math.PI / 2;
    lid.position.set(s * 1.45, 0, 0);
  }
  for (let k = 0; k < 8; k++) {
    const th = (k / 8) * Math.PI * 2;
    B(g, 2.7, 0.05, 0.05, c[2], 0, Math.sin(th) * 1.2 - 0.025, Math.cos(th) * 1.2);
  }
  const tap = cyl(g, 0.12, 0.12, 0.4, 0xb8902a, 1.6, -0.2, 0, 6);
  tap.rotation.z = Math.PI / 2;
  tap.position.set(1.62, -0.35, 0);
  for (const s of [-1, 1]) B(g, 0.35, 0.5, 2.2, c[2], s * 0.9, -1.35, 0); // cradle
}
function anchor(g, c = [0x2f3a48, 0xc8302a, 0xd8b060]) {
  // A ship's anchor standing on its crown: ring, stock, shank, arms,
  // flukes; a coil of rope round the shank.
  cyl(g, 0.17, 0.17, 3.0, c[0], 0, -1.3, 0, 8);
  const ring = add(g, new THREE.TorusGeometry(0.42, 0.1, 6, 14), c[0], 0, 1.95, 0);
  void ring;
  const stock = cyl(g, 0.13, 0.13, 2.2, c[1], 0, 0, 0, 8);
  stock.rotation.z = Math.PI / 2;
  stock.position.set(0, 1.25, 0);
  for (const s of [-1, 1]) sphere(g, 0.18, c[1], s * 1.12, 1.25, 0, 1, 1, 1, 6, 5);
  const arms = add(g, new THREE.TorusGeometry(1.25, 0.16, 6, 16, Math.PI), c[0], 0, -0.25, 0);
  arms.rotation.z = Math.PI;
  for (const s of [-1, 1]) {
    const fl = B(g, 0.6, 0.75, 0.14, c[1], s * 1.25, -0.4, 0);
    fl.rotation.z = -s * 0.6;
  }
  for (let k = 0; k < 4; k++) {
    const t = add(g, new THREE.TorusGeometry(0.3, 0.07, 5, 10), c[2], 0, 0.25 + k * 0.18, 0);
    t.rotation.x = Math.PI / 2 + (k % 2 ? 0.25 : -0.25);
  }
}

// r: radius, lift: centre height lying/resting, mount: centre height
// above the pedestal top, mass (as a car = 1), roll behaviour. Modelled
// at about 3 m and drawn SCALE times that (big enough to read from the
// chase camera, as in the art references).
export const SCALE = 1.65;
const RAW = {
  burger: { build: burger, r: 1.6, mount: 1.15, lift: 1.1, mass: 1.4, rolls: true, wheel: false },
  donut: { build: donut, r: 1.75, mount: 1.8, lift: 0.6, mass: 1.0, rolls: true, wheel: true },
  pizza: { build: pizza, r: 1.7, mount: 1.6, lift: 0.3, mass: 0.9, rolls: false },
  coffee: { build: coffee, r: 1.3, mount: 1.2, lift: 1.0, mass: 1.0, rolls: true, wheel: false },
  icecream: { build: icecream, r: 1.2, mount: 2.65, lift: 0.8, mass: 0.8, rolls: true, wheel: false },
  hotdog: { build: hotdog, r: 1.9, mount: 0.8, lift: 0.6, mass: 1.0, rolls: true, wheel: false },
  apple: { build: apple, r: 1.3, mount: 1.25, lift: 1.15, mass: 1.1, rolls: true, wheel: false },
  rocket: { build: rocket, r: 1.0, mount: 2.7, lift: 0.6, mass: 0.7, rolls: true, wheel: false },
  // PORT CITY: the harbour's landmark shops, in colourways and sizes
  // (`s`: drawn s x SCALE).
  fish: { build: (g) => fish(g), r: 1.9, mount: 1.1, lift: 0.55, mass: 1.0, rolls: false },
  fishGold: { build: (g) => fish(g, [0xe8902a, 0xfff0c8, 0xb8501a]), r: 1.9, mount: 1.1, lift: 0.55, mass: 1.0, rolls: false, s: 1.12 },
  fishTeal: { build: (g) => fish(g, [0x2aa89a, 0xe8f4e8, 0x1a6a6a]), r: 1.9, mount: 1.1, lift: 0.55, mass: 1.0, rolls: false, s: 0.9 },
  crab: { build: (g) => crab(g), r: 2.1, mount: 1.05, lift: 0.95, mass: 1.2, rolls: false },
  crabOrange: { build: (g) => crab(g, [0xf07a2a, 0xffc89a, 0xa83e14]), r: 2.1, mount: 1.05, lift: 0.95, mass: 1.2, rolls: false, s: 1.12 },
  lobster: { build: (g) => lobster(g), r: 2.4, mount: 0.75, lift: 0.6, mass: 1.1, rolls: false },
  octopus: { build: (g) => octopus(g), r: 2.0, mount: 0.75, lift: 0.75, mass: 1.0, rolls: false },
  octopusPink: { build: (g) => octopus(g, [0xe0567a, 0xffb0c8, 0x8a2040]), r: 2.0, mount: 0.75, lift: 0.75, mass: 1.0, rolls: false, s: 0.9 },
  shell: { build: (g) => scallop(g), r: 1.6, mount: 1.45, lift: 0.4, mass: 0.9, rolls: false },
  shellPearl: { build: (g) => scallop(g, [0xf8f0f0, 0xd8a8c8, 0xfff8f0]), r: 1.6, mount: 1.45, lift: 0.4, mass: 0.9, rolls: false, s: 1.1 },
  barrel: { build: (g) => barrel(g), r: 1.6, mount: 1.6, lift: 1.2, mass: 1.5, rolls: true, wheel: false },
  anchor: { build: (g) => anchor(g), r: 1.6, mount: 2.0, lift: 0.3, mass: 1.6, rolls: false },
  anchorGold: { build: (g) => anchor(g, [0x2a2a30, 0xd8b060, 0xf2e6c8]), r: 1.6, mount: 2.0, lift: 0.3, mass: 1.6, rolls: false, s: 1.1 },
};
export const SCULPTURES = Object.fromEntries(
  Object.entries(RAW).map(([k, d]) => [
    k,
    {
      ...d,
      build: (g) => {
        const inner = new THREE.Group();
        inner.scale.setScalar(SCALE * (d.s || 1));
        g.add(inner);
        d.build(inner);
      },
      r: d.r * SCALE * (d.s || 1),
      mount: d.mount * SCALE * (d.s || 1),
      lift: d.lift * SCALE * (d.s || 1),
      mass: d.mass * 1.6,
    },
  ]),
);
void seg;
void G;
