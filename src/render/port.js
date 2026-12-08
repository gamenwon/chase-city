// PORT CITY's own scenery (map-specific; built only while the port is the
// map on screen, disposed with it): the water, the quay edge and its kerb,
// the two cargo ships (hull, deck, bulwarks, bridge house, funnel), their
// gangways (following the mound heights exactly), the ship-to-shore
// cranes, and splashes when something falls in. Low-poly, flat colours,
// like the rest of CHASE CITY. Everything breakable on board (containers,
// railings, cargo) is drawn by the locations runtime as on land.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { groundHeight } from "../game/jumps.js";
import { PORT, PORT_THEME } from "../world/port.js";
import { GARDEN } from "../world/port-gardens.js";

const C = {
  water: 0x2e88b8,
  waterDeep: 0x23709c,
  foam: 0xdff3f7,
  quay: 0xb9b3a7,
  quayTop: 0xf2c230,
  deck: 0x5f6b5c,
  deckLine: 0xe8e2d0,
  white: 0xf4f1ea,
  window: 0x2c3e50,
  rail: 0xe8e2d0,
  gangway: 0x8a8f96,
  crane: 0xf2b705,
  craneRed: 0xd62f2a,
};
function paint(g, hex) {
  const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  g.setAttribute("color", new THREE.BufferAttribute(a, 3));
  if (g.attributes.uv) g.deleteAttribute("uv");
  return g.index ? g.toNonIndexed() : g;
}
// The sea's texture (drawn once, 512 px): base blue, soft swell bands,
// short curved ripple strokes in lighter and darker blues, a few glints.
function waterTexture() {
  if (typeof document === "undefined") return null;
  const S = 512, cv = document.createElement("canvas");
  cv.width = cv.height = S;
  const g = cv.getContext("2d");
  g.fillStyle = "#ffffff";
  g.fillRect(0, 0, S, S);
  let seed = 7;
  const r = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  // Swells: wide soft bands (wrapping, so the tile joins).
  for (let k = 0; k < 6; k++) {
    const y = r() * S, a = 0.05 + r() * 0.05;
    for (const off of [-S, 0, S]) {
      const grd = g.createLinearGradient(0, y + off - 40, 0, y + off + 40);
      grd.addColorStop(0, "rgba(0,40,80,0)");
      grd.addColorStop(0.5, `rgba(0,40,80,${a})`);
      grd.addColorStop(1, "rgba(0,40,80,0)");
      g.fillStyle = grd;
      g.fillRect(0, y + off - 40, S, 80);
    }
  }
  // Ripples: short arcs, light and dark, drawn wrapped at the edges.
  g.lineCap = "round";
  for (let k = 0; k < 420; k++) {
    const x = r() * S, y = r() * S, len = 10 + r() * 26, light = r() < 0.55;
    g.strokeStyle = light ? `rgba(255,255,255,${0.18 + r() * 0.25})` : `rgba(0,30,70,${0.1 + r() * 0.12})`;
    g.lineWidth = 1.5 + r() * 2.5;
    for (const [ox, oy] of [[0, 0], [-S, 0], [S, 0], [0, -S], [0, S]]) {
      g.beginPath();
      g.moveTo(x + ox - len / 2, y + oy);
      g.quadraticCurveTo(x + ox, y + oy - 4 - r() * 3, x + ox + len / 2, y + oy);
      g.stroke();
    }
  }
  for (let k = 0; k < 40; k++) {
    g.fillStyle = `rgba(255,255,255,${0.35 + r() * 0.3})`;
    g.fillRect(r() * S, r() * S, 2 + r() * 4, 1.5);
  }
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
// Quads between two rings of points (same count, closed), one colour.
function loft(list, a, b, hex, flip = false) {
  const pos = [];
  for (let i = 0; i < a.length; i++) {
    const j = (i + 1) % a.length;
    const quad = [a[i], a[j], b[j], a[i], b[j], b[i]];
    if (flip) quad.reverse();
    for (const p of quad) pos.push(p[0], p[1], p[2]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  list.push(paint(g, hex));
}
// A flat polygon (fan from its centroid) at its own heights.
function fan(list, ring, hex, flip = false) {
  const c = ring.reduce((s, p) => [s[0] + p[0] / ring.length, s[1] + p[1] / ring.length, s[2] + p[2] / ring.length], [0, 0, 0]);
  const pos = [];
  for (let i = 0; i < ring.length; i++) {
    const t = [c, ring[i], ring[(i + 1) % ring.length]];
    if (flip) t.reverse();
    for (const p of t) pos.push(p[0], p[1], p[2]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  list.push(paint(g, hex));
}
function box(list, x, y, z, w, h, d, hex, ry = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (ry) g.rotateY(ry);
  g.translate(x, y, z);
  list.push(paint(g, hex));
}

// A park's or square's decor (world/port-gardens.js), at its ground
// height gd.y: decals a hair above it, beds and edging knee-high at most.
function buildGarden(list, gd) {
  const Y = gd.y, F = GARDEN.flowers;
  const flat = (x, z, w, d, hex, ry = 0, dy = 0.012) => box(list, x, Y + dy / 2, z, w, dy, d, hex, ry);
  const annulus = (x, z, r0, r1, hex, n = 40, rx = 1, rz = 1, y = Y + 0.014) => {
    const a = [], b = [];
    for (let k = 0; k < n; k++) {
      const t = (k / n) * Math.PI * 2;
      a.push([x + Math.cos(t) * r1 * rx, y, z + Math.sin(t) * r1 * rz]);
      b.push([x + Math.cos(t) * r0 * rx, y, z + Math.sin(t) * r0 * rz]);
    }
    loft(list, a, b, hex);
  };
  const discAt = (x, z, r, hex, y = Y + 0.012, n = 28) => {
    const ring = [];
    for (let k = 0; k < n; k++) ring.push([x + Math.cos((k / n) * Math.PI * 2) * r, y, z - Math.sin((k / n) * Math.PI * 2) * r]);
    fan(list, ring, hex);
  };
  const blooms = (pts, c) => pts.forEach(([x, z], k) => box(list, x, Y + 0.33, z, 0.3, 0.14, 0.3, k % 3 === 2 ? F[2] : c));
  for (const o of gd.decor) {
    if (o.t === "border") {
      const W = o.x1 - o.x0, D = o.z1 - o.z0, cx = (o.x0 + o.x1) / 2, cz = (o.z0 + o.z1) / 2;
      box(list, cx, Y + 0.06, o.z0, W, 0.12, 0.3, GARDEN.edge);
      box(list, cx, Y + 0.06, o.z1, W, 0.12, 0.3, GARDEN.edge);
      box(list, o.x0, Y + 0.06, cz, 0.3, 0.12, D, GARDEN.edge);
      box(list, o.x1, Y + 0.06, cz, 0.3, 0.12, D, GARDEN.edge);
    } else if (o.t === "path") {
      for (let k = 1; k < o.pts.length; k++) {
        const a = o.pts[k - 1], b = o.pts[k], len = Math.hypot(b.x - a.x, b.z - a.z);
        flat((a.x + b.x) / 2, (a.z + b.z) / 2, len, o.w, o.c, -Math.atan2(b.z - a.z, b.x - a.x));
      }
    } else if (o.t === "oval") {
      // (The same width all round: the inner and outer ellipses offset.)
      const a = [], b = [];
      for (let k = 0; k < 64; k++) {
        const t = (k / 64) * Math.PI * 2, c = Math.cos(t), sn = Math.sin(t);
        a.push([o.x + c * (o.rx + o.w / 2), Y + 0.014, o.z + sn * (o.rz + o.w / 2)]);
        b.push([o.x + c * (o.rx - o.w / 2), Y + 0.014, o.z + sn * (o.rz - o.w / 2)]);
      }
      loft(list, a, b, o.c);
    } else if (o.t === "ring") {
      annulus(o.x, o.z, o.r0, o.r1, o.c);
    } else if (o.t === "disc") {
      discAt(o.x, o.z, o.r, o.c);
    } else if (o.t === "bed") {
      // A raised bed: a stone kerb, soil, rows of blooms.
      box(list, o.x, Y + 0.09, o.z, o.w + 0.3, 0.18, o.d + 0.3, GARDEN.edge, o.ry);
      box(list, o.x, Y + 0.13, o.z, o.w, 0.2, o.d, GARDEN.soil, o.ry);
      const c = Math.cos(o.ry), sn = Math.sin(o.ry), pts = [];
      for (let u = -o.w / 2 + 0.4; u <= o.w / 2 - 0.3; u += 0.75)
        for (let v = -o.d / 2 + 0.35; v <= o.d / 2 - 0.3; v += 0.6) pts.push([o.x + u * c + v * sn, o.z - u * sn + v * c]);
      blooms(pts, o.c);
    } else if (o.t === "round") {
      annulus(o.x, o.z, o.r, o.r + 0.25, GARDEN.edge, 24, 1, 1, Y + 0.12);
      discAt(o.x, o.z, o.r, GARDEN.soil, Y + 0.2, 24);
      const pts = [];
      for (const [rr, n] of [[o.r * 0.75, Math.max(6, Math.round(o.r * 6))], [o.r * 0.35, 5]])
        for (let k = 0; k < n; k++) pts.push([o.x + Math.cos((k / n) * Math.PI * 2) * rr, o.z + Math.sin((k / n) * Math.PI * 2) * rr]);
      blooms(pts, o.c);
      if (o.ring) box(list, o.x, Y + 0.45, o.z, 0.7, 0.5, 0.7, 0x2e7d3a, Math.PI / 4); // (a clipped box bush)
    } else if (o.t === "rose") {
      // A compass rose in two stones round the fountain.
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2, r = k % 2 ? o.r * 0.62 : o.r, w = 0.55;
        const tip = [o.x + Math.cos(a) * r, Y + 0.013, o.z + Math.sin(a) * r];
        const l = [o.x + Math.cos(a + Math.PI / 2) * w * 2, Y + 0.013, o.z + Math.sin(a + Math.PI / 2) * w * 2];
        const rt = [o.x + Math.cos(a - Math.PI / 2) * w * 2, Y + 0.013, o.z + Math.sin(a - Math.PI / 2) * w * 2];
        fan(list, [l, tip, rt, [o.x, Y + 0.013, o.z]], k % 2 ? o.c2 : o.c);
      }
      annulus(o.x, o.z, o.r + 0.3, o.r + 0.75, o.c, 48);
    }
  }
}

export class PortRenderer {
  constructor(scene) {
    this.scene = scene;
    this.group = null;
    this.material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, flatShading: true, side: THREE.DoubleSide });
    // The sea: a static painted texture (soft swells, ripple strokes, a few
    // glints; no animation, no reflections) over a large-scale colour
    // drift in the vertex colours, so the tiling does not show.
    this.waterMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, map: waterTexture(), vertexColors: true, roughness: 0.35, metalness: 0.02 });
    this.splashes = [];
    this.seenEvent = 0;
    // Splash pool: a ring and a few drops per splash (shared, never per map).
    this.ringGeo = new THREE.RingGeometry(0.6, 1.2, 20).rotateX(-Math.PI / 2);
    this.ringMat = new THREE.MeshBasicMaterial({ color: C.foam, transparent: true, opacity: 0.8, depthWrite: false });
    this.dropGeo = new THREE.BoxGeometry(0.35, 0.35, 0.35);
    this.dropMat = new THREE.MeshBasicMaterial({ color: C.foam });
    this.rings = Array.from({ length: 6 }, () => {
      const m = new THREE.Mesh(this.ringGeo, this.ringMat.clone());
      m.visible = false;
      scene.add(m);
      return m;
    });
    this.drops = new THREE.InstancedMesh(this.dropGeo, this.dropMat, 90);
    this.drops.count = 0;
    this.drops.frustumCulled = false;
    scene.add(this.drops);
    this.m4 = new THREE.Matrix4();
  }
  // A new layout: drop the old port scenery, build this one's (if any).
  setLayout(layout) {
    if (this.layout === layout) return;
    this.dispose();
    this.layout = layout;
    if (!layout?.port) return;
    this.group = new THREE.Group();
    this.scene.add(this.group);
    const parts = [];
    // Water: one big flat sheet a little below the quay (a darker band
    // further out), a foam line along the quay and round the hulls.
    for (const w of layout.water) {
      const W = w.x1 - w.x0, D = w.z1 - w.z0, nx = Math.max(1, Math.round(W / 12)), nz = Math.max(1, Math.round(D / 12));
      const g = new THREE.PlaneGeometry(W, D, nx, nz).rotateX(-Math.PI / 2);
      g.translate((w.x0 + w.x1) / 2, -0.9, (w.z0 + w.z1) / 2);
      // World-scale UVs (a tile every 34 m) and a slow colour drift.
      const P = g.attributes.position, uv = g.attributes.uv, col = new Float32Array(P.count * 3);
      const deep = new THREE.Color(0x1f6f9e), shallow = new THREE.Color(0x3a9cc4), tmp = new THREE.Color();
      for (let i = 0; i < P.count; i++) {
        const x = P.getX(i), z = P.getZ(i);
        uv.setXY(i, x / 34, z / 34);
        const g0 = layout.ground ?? { z0: -1e9, z1: 0 };
        const near = Math.max(0, Math.min(1, Math.max(z - g0.z1, g0.z0 - z) / 60));
        const drift = 0.5 + 0.25 * Math.sin(x * 0.043 + z * 0.021) + 0.25 * Math.sin(x * 0.017 - z * 0.051 + 1.3);
        tmp.copy(shallow).lerp(deep, Math.min(1, near * 0.8 + drift * 0.35));
        col.set([tmp.r, tmp.g, tmp.b], i * 3);
      }
      g.setAttribute("color", new THREE.BufferAttribute(col, 3));
      const m = new THREE.Mesh(g, this.waterMaterial);
      m.receiveShadow = true;
      this.group.add(m);
    }
    // (Map redesign: a quay on each side of the town.)
    // (The quay as long as the land: the map's own half size.)
    const QL = layout.ground.x1 - layout.ground.x0;
    for (const q of layout.quays || [layout.ground.z1]) {
      const sd = Math.sign(q) || 1;
      box(parts, 0, -0.88, q + sd * 0.7, QL, 0.04, 1.2, C.foam);
      // The quay face (concrete, down into the water) and its kerb.
      box(parts, 0, -0.55, q + sd * 0.05, QL, 1.1, 0.3, C.quay);
    }
    for (const o of layout.obstacles)
      if (o.kind === "quay") {
        box(parts, o.x, 0.25, o.z, o.w, 0.5, o.d, C.quay);
        for (let x = o.x - o.w / 2 + 1; x < o.x + o.w / 2 - 0.5; x += 4) box(parts, x, 0.51, o.z, 1.6, 0.04, o.d + 0.02, C.quayTop);
      }
    // Ships.
    for (const s of layout.ships) this.buildShip(parts, s, layout);
    // Gangways: a deck strip that follows the mound height exactly, with
    // side rails.
    for (const m of layout.mounds.filter((q2) => q2.ramp)) this.buildGangway(parts, m, layout.mounds);
    // Ship-to-shore cranes (decor; their legs on the apron are solid).
    // (The harbour cranes are breakable now: locations runtime, cranes.js.)
    // (Environment pass: one or two lighthouse piers.)
    if (layout.pier) [layout.pier, ...(layout.piers || [])].forEach((P, i) => this.buildPier(parts, layout, P, (layout.lighthouses || [layout.lighthouse])[i] || layout.lighthouse, i === 0));
    // (Final polish: the parks' and squares' walks, beds, edging and
    // paving rings - world/port-gardens.js; flat or knee-high, drivable.)
    for (const gd of layout.gardens || []) buildGarden(parts, gd);
    const g = mergeGeometries(parts);
    parts.forEach((p) => p.dispose());
    const mesh = new THREE.Mesh(g, this.material);
    mesh.castShadow = mesh.receiveShadow = true;
    this.group.add(mesh);
  }
  buildShip(list, s, layout) {
    // A wooden sailing ship (detail pass): a curved hull lofted in layered
    // planks from a rounded stern to a raked, rising bow, wider at the
    // deck than at the waterline, a coppered bottom, dark wales, a painted
    // strake with gun ports, gilded trim; the stern castle in two tiers
    // with gallery windows and quarter galleries, a raised quarterdeck
    // with stairs, a bowsprit, a figurehead, an anchor. The deck keeps its
    // full usable size (80 x 32 m). Masts, sails, cabins, kegs and cargo
    // are the breakable kit (hazards.js, flyers).
    // (E: the bow's reach past the deck; the two bows face each other
    // across a 22 m gap, so they stay short.)
    const H = s.deckH, b = s.beam, len = s.len, E = 5.5;
    const dir = s.stern === "west" ? 1 : -1; // the bow is toward +x * dir
    const OAK = 0x5a3a22, WALE = 0x7a5232, PLANK = 0xa77b4c, SEAM = 0x6b4a2e, TRIM = 0xe6c46a, COPPER = 0x9c5a2e, BAND = s.color;
    const P = (u, y, v) => [s.x + u * dir, y, s.z + v];
    // One ring of the hull outline at height y (kb, ke: beam and bow
    // scale; rise: the sheer, lifting the bow and a little the stern).
    const ring = (y, kb, ke, rise = 0) => {
      const pts = [], at = (u, v) => {
        const bow = u > len ? ((u - len) / E) ** 2 : 0, stern = u < -len + 3 ? ((-len + 3 - u) / 4) * 0.25 : 0;
        pts.push(P(u, y + rise * (bow + stern), v));
      };
      for (let k = 0; k <= 8; k++) {
        const th = Math.PI / 2 + (k / 8) * Math.PI, c = Math.cos(th);
        at(-len + 3 - 4 * kb * Math.pow(Math.abs(c), 0.35), b * kb * Math.sin(th));
      }
      at(len * 0.5, -b * kb);
      for (let k = 0; k <= 10; k++) {
        const t = k / 10, q = 1 - t;
        // Quadratic curve (len, -b) -> control (len + 0.7E, -0.95b) -> tip.
        at(q * q * len + 2 * q * t * (len + 0.7 * E * ke) + t * t * (len + E * ke), q * q * -b * kb + 2 * q * t * (-0.95 * b * kb));
      }
      for (let k = 9; k >= 0; k--) {
        const t = k / 10, q = 1 - t;
        at(q * q * len + 2 * q * t * (len + 0.7 * E * ke) + t * t * (len + E * ke), -(q * q * -b * kb + 2 * q * t * (-0.95 * b * kb)));
      }
      at(len * 0.5, b * kb);
      return pts;
    };
    // (Map diversity pass: a stronger sheer - the bow and the stern castle
    // rise well above the waist - for a deeper, more voluminous hull; the
    // deck itself stays where it is.)
    const L = [ring(-3, 0.72, 0.55), ring(-0.9, 0.86, 0.78), ring(0.3, 0.92, 0.86, 0.4), ring(1.5, 0.96, 0.92, 0.85), ring(2.5, 0.99, 0.97, 1.3), ring(H - 0.45, 1, 1, 1.9), ring(H - 0.03, 1, 1, 2.3)];
    const bands = [COPPER, 0x3a2a1e, OAK, WALE, BAND, OAK];
    const flip = dir < 0;
    for (let k = 0; k < L.length - 1; k++) loft(list, L[k], L[k + 1], bands[k], flip);
    fan(list, L[0], COPPER, !flip);
    // Plank seams on the topsides (layered strakes, thin darker lines).
    const kbAt = (y) => (y < 0.3 ? 0.86 + (y + 0.9) * 0.05 : y < 1.5 ? 0.92 + (y - 0.3) * 0.033 : y < 2.5 ? 0.96 + (y - 1.5) * 0.03 : 0.99 + (y - 2.5) * 0.0067);
    const riseAt = (y) => (y < 0.3 ? 0.4 : y < 1.5 ? 0.4 + (y - 0.3) * 0.375 : y < 2.5 ? 0.85 + (y - 1.5) * 0.45 : 1.3 + (y - 2.5) * 0.4);
    const out = (r, k) => r.map((p) => [s.x + (p[0] - s.x) * (1 + k * 0.2), p[1], s.z + (p[2] - s.z) * (1 + k)]);
    for (const y of [-0.35, 0.6, 0.95, 1.25, 2.05, 2.75, 3.05, 3.4]) {
      const r0 = ring(y - 0.035, kbAt(y), 0.95, riseAt(y)), r1 = ring(y + 0.035, kbAt(y), 0.95, riseAt(y));
      loft(list, out(r0, 0.012), out(r1, 0.012), SEAM, flip);
    }
    // Two heavy wales standing proud of the planking (dark oak), the
    // deck's edge picked out by a thick rubbing strake under the rail.
    for (const [y, t] of [[0.3, 0.3], [2.5, 0.34], [H - 0.6, 0.26]]) {
      const r0 = ring(y - t / 2, kbAt(y), 0.95, riseAt(y)), r1 = ring(y + t / 2, kbAt(y), 0.95, riseAt(y));
      loft(list, out(r0, 0.028), out(r1, 0.028), 0x2a1c12, flip);
    }
    // Where the hull meets the sea: a dark contact shadow on the water and
    // a thin foam line round the waterline.
    {
      const wl = ring(-0.88, 0.86, 0.78);
      fan(list, out(wl, 0.1).map((p) => [p[0], -0.875, p[2]]), 0x123a55, !flip);
      loft(list, out(wl, 0.012).map((p) => [p[0], -0.86, p[2]]), out(wl, 0.055).map((p) => [p[0], -0.86, p[2]]), 0xe8f4f6, flip);
    }
    // Deck: planks with seams (the drivable surface is the mound), the bow
    // and stern decks on the hull's own outline.
    fan(list, ring(H - 0.07, 1, 1, 0), PLANK, flip);
    box(list, s.x, H - 0.02, s.z, 2 * len - 0.2, 0.06, 2 * b - 0.2, PLANK);
    for (let z = -b + 1.2; z < b - 0.6; z += 1.2) box(list, s.x, H + 0.015, s.z + z, 2 * len - 0.4, 0.015, 0.08, SEAM);
    // Gun ports along the painted strake, both sides.
    for (let u = -len + 8; u <= len - 4; u += 6)
      for (const sd of [-1, 1]) {
        const p = P(u, H - 1.2, sd * (b + 0.03));
        box(list, p[0], p[1], p[2], 0.8, 0.55, 0.06, 0x1f1712);
        box(list, p[0], p[1] + 0.33, p[2] + sd * 0.02, 1.0, 0.1, 0.06, TRIM);
      }
    // (Environment pass: a lower tier of gun ports, lids hinged open and
    // red inside, on an ochre gun-deck band: two rows of ports read as a
    // two-decker, a taller hull, from the chase camera. All on the hull's
    // outside: the deck is untouched.)
    {
      const y0 = 1.45, y1 = 2.15;
      const r0 = ring(y0, kbAt(y0), 0.95, riseAt(y0)), r1 = ring(y1, kbAt(y1), 0.95, riseAt(y1));
      loft(list, out(r0, 0.016), out(r1, 0.016), 0xd8a848, flip);
    }
    for (let u = -len + 11; u <= len - 7; u += 6)
      for (const sd of [-1, 1]) {
        const p = P(u, 1.55, sd * (b * kbAt(1.8) + 0.06));
        box(list, p[0], p[1], p[2], 0.75, 0.5, 0.06, 0x1f1712);
        box(list, p[0], p[1] + 0.02, p[2] + sd * 0.03, 0.5, 0.36, 0.05, 0xa8241c); // (red inside)
        box(list, p[0], p[1] + 0.62, p[2] + sd * 0.22, 0.8, 0.06, 0.45, WALE); // lid, open
      }
    // The bow rail following the curve (decorative: the deck's own edge is
    // the solid bulwark), the figurehead, the bowsprit, an anchor.
    // (Environment pass: the forecastle carried up as a solid planked
    // bulwark round the bow, painted and capped: the bow stands higher
    // than the waist.)
    const top = L[L.length - 1];
    for (let i = 10; i < top.length - 1; i++) {
      const [x0, y0, z0] = top[i], [x1, y1, z1] = top[i + 1];
      // (Only segments wholly round the bow: the outline's last point is
      // back at midship, and the segment to it ran a 20 m forecastle wall
      // along the quay side over the bow gangway's mouth - a wall with no
      // collision, across the way on.)
      if ((x0 - s.x) * dir < len - 0.5 || (x1 - s.x) * dir < len - 0.5) continue;
      const l = Math.hypot(x1 - x0, z1 - z0), g = new THREE.BoxGeometry(l + 0.1, 0.16, 0.22);
      g.rotateY(-Math.atan2(z1 - z0, x1 - x0));
      g.translate((x0 + x1) / 2, (y0 + y1) / 2 + 2.05, (z0 + z1) / 2);
      list.push(paint(g, TRIM));
      const wall = new THREE.BoxGeometry(l + 0.12, 2.0, 0.26);
      wall.rotateY(-Math.atan2(z1 - z0, x1 - x0));
      wall.translate((x0 + x1) / 2, (y0 + y1) / 2 + 0.98, (z0 + z1) / 2);
      list.push(paint(wall, i % 2 ? WALE : OAK));
      const band = new THREE.BoxGeometry(l + 0.14, 0.42, 0.3);
      band.rotateY(-Math.atan2(z1 - z0, x1 - x0));
      band.translate((x0 + x1) / 2, (y0 + y1) / 2 + 1.35, (z0 + z1) / 2);
      list.push(paint(band, BAND));
      box(list, x0, y0 + 1.0, z0, 0.22, 2.0, 0.22, 0x2a1c12);
    }
    // Catheads: the anchor beams jutting from each bow.
    for (const sd of [-1, 1]) {
      const c = P(len + 0.6, H + 1.2, sd * (b * 0.86 + 0.6));
      box(list, c[0], c[1], c[2], 0.5, 0.45, 2.0, OAK);
      box(list, c[0], c[1] + 0.25, c[2] + sd * 0.9, 0.6, 0.12, 0.25, TRIM);
    }
    // Bow wave and a wake at the stern: white water round the hull.
    {
      const wl = ring(-0.88, 0.86, 0.78);
      const bowPts = wl.filter((p) => (p[0] - s.x) * dir > len - 2);
      for (let i = 0; i < bowPts.length - 1; i++) {
        const [x0, , z0] = bowPts[i], [x1, , z1] = bowPts[i + 1];
        const l = Math.hypot(x1 - x0, z1 - z0) + 0.2, g = new THREE.BoxGeometry(l, 0.05, 1.1);
        g.rotateY(-Math.atan2(z1 - z0, x1 - x0));
        const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, nz = Math.sign(cz - s.z) || 1;
        g.translate(cx, -0.83, cz + nz * 0.45);
        list.push(paint(g, 0xf2fafc));
      }
    }
    const tip = P(len + E, H + 1.4, 0);
    box(list, tip[0] + dir * 0.4, H - 0.6, tip[2], 1.0, 1.8, 0.8, TRIM);
    // Bowsprit: from the deck's end up past the bow by 4 m (its tip is
    // where the jib is made fast: hazards.js, port.js BOWSPRIT).
    const spar = new THREE.CylinderGeometry(0.2, 0.38, 10.6, 6);
    spar.rotateZ(dir * (-Math.PI / 2 + 0.42));
    spar.translate(P(len + 4.75, 0, 0)[0], H + 2.15 + 2.1, tip[2]);
    list.push(paint(spar, WALE));
    for (const sd of [-1, 1]) {
      const a = P(len + 2, H - 1.2, sd * (b + 0.15));
      box(list, a[0], a[1] - 1.6, a[2], 0.18, 2.4, 0.12, 0x2a2624);
      box(list, a[0], a[1] - 1.7, a[2], 1.6, 0.18, 0.12, 0x2a2624);
      box(list, a[0], a[1] + 0.6, a[2], 0.7, 0.14, 0.14, 0x2a2624);
    }
    // Bulwarks along the deck (wood, a cap rail) and the stern castle.
    for (const o of layout.obstacles) {
      if (o.ship !== s.id) continue;
      if (o.kind === "bulwark") {
        const onDeck = !o.gangSide; // (deck edge, not a gangway side)
        if (onDeck) {
          // (Map diversity pass: the topsides carried up past the deck as
          // a taller bulwark, painted outside like the hull's band, a cap
          // rail and an open rail on posts above it: more hull to see,
          // the same deck to drive.)
          const along = o.w >= o.d, sgn = along ? Math.sign(o.z - s.z) || 1 : Math.sign(o.x - s.x) || 1;
          box(list, o.x, H + 0.85, o.z, o.w, 1.7, o.d, WALE);
          const ox = along ? 0 : sgn * (o.w / 2 + 0.04), oz = along ? sgn * (o.d / 2 + 0.04) : 0;
          box(list, o.x + ox, H + 1.15, o.z + oz, along ? o.w : 0.06, 0.45, along ? 0.06 : o.d, BAND);
          box(list, o.x + ox, H + 0.35, o.z + oz, along ? o.w : 0.06, 0.12, along ? 0.06 : o.d, TRIM);
          box(list, o.x, H + 1.75, o.z, o.w + 0.1, 0.14, o.d + 0.25, TRIM);
          const span = along ? o.w : o.d;
          for (let k = -span / 2 + 0.4; k <= span / 2 - 0.3; k += 1.6) box(list, o.x + (along ? k : 0), H + 2.15, o.z + (along ? 0 : k), 0.1, 0.7, 0.1, TRIM);
          box(list, o.x, H + 2.5, o.z, along ? o.w : 0.12, 0.1, along ? 0.12 : o.d, TRIM);
          // (Final polish: where the bulwark opens for a gangway, its cut
          // end is closed by a gate post - planked, capped - instead of a
          // bare box end; inside the bulwark's own footprint.)
          if (along)
            for (const ex of [o.x - o.w / 2, o.x + o.w / 2]) {
              if (!(s.gangways || []).some((g) => Math.abs(Math.abs(ex - g) - (PORT.gangwayW + 0.4)) < 0.05)) continue;
              const ix = ex + (ex < o.x ? 0.25 : -0.25);
              box(list, ix, H + 1.3, o.z, 0.5, 2.6, o.d + 0.3, OAK);
              box(list, ix, H + 2.66, o.z, 0.62, 0.14, o.d + 0.42, TRIM);
              box(list, ix, H + 1.15, o.z + sgn * (o.d / 2 + 0.16), 0.52, 0.45, 0.04, BAND);
            }
        }
      }
      if (o.kind === "quarterdeck") {
        // The raised quarterdeck before the castle: planked, a balustrade
        // along its front, a staircase up at each side.
        const sx = -dir; // (toward the stern)
        box(list, o.x, H + o.top / 2 - H / 2, o.z, o.w, o.top - H, o.d, OAK);
        box(list, o.x, o.top - 0.02, o.z, o.w, 0.06, o.d, PLANK);
        const fx = o.x - sx * (o.w / 2 - 0.1);
        for (let z = o.z - o.d / 2 + 0.6; z < o.z + o.d / 2 - 0.4; z += 0.7) box(list, fx, o.top + 0.45, z, 0.12, 0.9, 0.12, TRIM);
        box(list, fx, o.top + 0.95, o.z, 0.16, 0.12, o.d, WALE);
        for (const sd of [-1, 1])
          for (let k = 0; k < 5; k++) box(list, fx - sx * (0.25 + k * 0.32), H + 0.15 + k * 0.28, o.z + sd * (o.d / 2 - 1.6), 0.32 + k * 0.32, 0.12, 2.2, k % 2 ? PLANK : SEAM);
      }
      if (o.kind === "bridgeHouse") {
        const sx = -dir, W = o.w, D = o.d;
        // Lower tier, upper tier set back toward the stern.
        box(list, o.x, H + 1.7, o.z, W, 3.4, D, WALE);
        box(list, o.x, H + 3.45, o.z, W + 0.4, 0.2, D + 0.4, OAK);
        box(list, o.x + sx * 1.2, H + 4.55, o.z, W - 2.4, 2.0, D - 3, OAK);
        box(list, o.x + sx * 1.2, H + 5.6, o.z, W - 2.0, 0.18, D - 2.6, 0x4a3426);
        // Gallery windows (lit) on the stern, a row on the inboard face.
        for (let z = -D / 2 + 2.5; z <= D / 2 - 2.5; z += 2.6) {
          box(list, o.x + sx * (W / 2 + 0.03), H + 1.9, o.z + z, 0.06, 1.6, 1.4, 0xf1d27a);
          box(list, o.x + sx * (W / 2 + 0.06), H + 2.8, o.z + z, 0.08, 0.14, 1.7, TRIM);
          box(list, o.x - sx * (W / 2 + 0.03), H + 2.0, o.z + z, 0.06, 1.1, 1.0, 0xf1d27a);
        }
        for (let z = -D / 2 + 4; z <= D / 2 - 4; z += 3.2) box(list, o.x + sx * (1.2 - (W - 2.4) / 2 - 0.03), H + 4.6, o.z + z, 0.06, 0.9, 1.0, 0xf1d27a);
        // Quarter galleries bulging out of the hull's sides at the stern.
        for (const sd of [-1, 1]) {
          box(list, o.x + sx * 1, H + 1.6, o.z + sd * (D / 2 + 0.7), 4, 2.8, 1.4, WALE);
          box(list, o.x + sx * 1, H + 1.9, o.z + sd * (D / 2 + 1.42), 3, 1.2, 0.06, 0xf1d27a);
          box(list, o.x + sx * 1, H + 3.0, o.z + sd * (D / 2 + 0.7), 4.3, 0.2, 1.6, TRIM);
        }
        // Railing round the castle roof, the ship's wheel, stern lanterns
        // and the ensign.
        for (const zz of [-D / 2 + 0.3, D / 2 - 0.3]) box(list, o.x, H + 4.0, o.z + zz, W, 0.9, 0.15, TRIM);
        box(list, o.x - sx * (W / 2 - 0.2), H + 4.0, o.z, 0.15, 0.9, D, TRIM);
        const wh = new THREE.TorusGeometry(0.75, 0.08, 6, 14);
        wh.rotateY(Math.PI / 2);
        wh.translate(o.x - sx * (W / 2 - 1.4), H + 4.7, o.z);
        list.push(paint(wh, WALE));
        box(list, o.x - sx * (W / 2 - 1.4), H + 3.55, o.z, 0.25, 1.2, 0.25, OAK);
        for (const zz of [-3, 0, 3]) {
          box(list, o.x + sx * (W / 2 - 0.3), H + 5.8, o.z + zz, 0.2, 1.8, 0.2, OAK);
          box(list, o.x + sx * (W / 2 - 0.3), H + 7.6, o.z + zz, 0.8, 1.0, 0.8, 0xffd36a);
        }
        box(list, o.x + sx * 2, H + 5.6, o.z, 0.25, 8, 0.25, OAK);
        box(list, o.x + sx * 0.6, H + 12.4, o.z, 2.6, 1.6, 0.06, BAND);
      }
    }
    // Cargo hatches on the centre line (flush: a low coaming and a
    // grating, drivable), ring bolts and deck lanterns beside them.
    for (const h of s.hatches || []) {
      box(list, h.x, H + 0.05, h.z, h.w + 0.5, 0.1, h.d + 0.5, OAK);
      box(list, h.x, H + 0.09, h.z, h.w, 0.04, h.d, 0x2e2118);
      for (let k = -h.w / 2 + 0.3; k < h.w / 2; k += 0.45) box(list, h.x + k, H + 0.115, h.z, 0.12, 0.03, h.d - 0.1, PLANK);
      for (let k = -h.d / 2 + 0.3; k < h.d / 2; k += 0.45) box(list, h.x, H + 0.12, h.z + k, h.w - 0.1, 0.03, 0.1, WALE);
      for (const sd of [-1, 1]) box(list, h.x, H + 0.06, h.z + sd * (h.d / 2 + 0.6), 0.3, 0.08, 0.3, 0x2a2624);
    }
    // Chainplates and channels: the shrouds' boards on the hull outside.
    for (const mx of s.mastXs || []) {
      const o = { x: mx };
      for (const sd of [-1, 1]) {
        box(list, o.x, H - 0.6, s.z + sd * (b + 0.35), 4.2, 0.16, 0.7, WALE);
        for (let k = -1.6; k <= 1.6; k += 0.8) box(list, o.x + k, H - 1.3, s.z + sd * (b + 0.08), 0.1, 1.4, 0.08, 0x2a2624);
      }
    }
    // Name board on the hull side.
    const nb = P(-len * 0.35, H - 2.3, b + 0.06);
    box(list, nb[0], nb[1], nb[2], 10, 0.7, 0.06, TRIM);
  }
  // A boarding ramp (detail pass): oak planks across it with dark seams,
  // a wooden railing each side (posts, top rail, mid rail). The surface
  // follows the mound height exactly (the same ramp to drive).
  // (Final polish: the railings run only quay edge to deck edge - the
  // mound reaches 0.6 m past each end so a car rolls on without a hop,
  // and railings drawn along all of it ran through the bulwark's end on
  // deck - with a capped newel post at each end, clear of the bulwark.)
  buildGangway(list, m, mounds) {
    const n = 28, len = m.len * 2, w = m.w * 2;
    const z0 = m.z - m.len, x = m.x;
    const r0 = z0 + 0.6, r1 = z0 + len - 0.6; // (quay edge .. deck edge)
    const yAt = (z) => groundHeight(mounds, x, z) - 0.02;
    const pos = [];
    for (let k = 0; k < n; k++) {
      const za = z0 + (len * k) / n, zb = z0 + (len * (k + 1)) / n;
      const ya = yAt(za), yb = yAt(zb);
      const L = x - w / 2, R = x + w / 2;
      pos.push(L, ya, za, R, ya, za, R, yb, zb, L, ya, za, R, yb, zb, L, yb, zb);
      // Underside and sides (a slab 0.5 m thick).
      for (const sx of [L, R]) pos.push(sx, ya, za, sx, yb, zb, sx, yb - 0.6, zb, sx, ya, za, sx, yb - 0.6, zb, sx, ya - 0.6, za);
      // Plank seams across (every 0.7 m) and an edge beam each side.
      for (let z = za; z < zb; z += 0.7) {
        const y = ya + ((yb - ya) * (z - za)) / (zb - za);
        box(list, x, y + 0.012, z, w - 0.2, 0.012, 0.07, 0x5a3a22);
      }
      // Wooden railing: top and mid rails, only over the ramp proper.
      const ca = Math.max(za, r0), cb = Math.min(zb, r1);
      if (cb - ca < 0.01) continue;
      const yca = yAt(ca), ycb = yAt(cb);
      for (const sx of [L - 0.3, R + 0.3])
        for (const [h, t] of [[1.1, 0.14], [0.55, 0.09]]) {
          const bar = new THREE.BoxGeometry(t, t, Math.hypot(cb - ca, ycb - yca) + 0.02);
          bar.rotateX(-Math.atan2(ycb - yca, cb - ca));
          bar.translate(sx, (yca + ycb) / 2 + h, (ca + cb) / 2);
          list.push(paint(bar, 0x7a5232));
        }
    }
    // Posts evenly along the ramp, a heavier capped newel at each end.
    const posts = Math.max(2, Math.round((r1 - r0) / 1.6));
    for (const sx of [x - w / 2 - 0.3, x + w / 2 + 0.3])
      for (let k = 0; k <= posts; k++) {
        const z = r0 + ((r1 - r0) * k) / posts, y = yAt(z), end = k === 0 || k === posts;
        const zz = z + (k === 0 ? 0.14 : k === posts ? -0.14 : 0); // (ends: just inside the ramp)
        if (end) {
          box(list, sx, y + 0.75, zz, 0.28, 1.5, 0.28, 0x4a3020);
          box(list, sx, y + 1.54, zz, 0.38, 0.1, 0.38, 0xe6c46a);
        } else box(list, sx, y + 0.57, zz, 0.18, 1.15, 0.18, 0x5a3a22);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    list.push(paint(g, 0xa77b4c));
  }
  // The lighthouse pier: a stone body from the sea bed up, a cobbled top
  // level with the quay, the parapets (the layout's solids), lamps.
  buildPier(list, L, P = L.pier, light = L.lighthouse, walls = true) {
    const hw = P.w / 2, STONE = 0xa89a84, TOP = PORT_THEME.dock, CAP = 0xd9c6a0;
    const slab = (x0, x1, z0, z1) => {
      box(list, (x0 + x1) / 2, -1.6, (z0 + z1) / 2, x1 - x0, 3.3, z1 - z0, STONE);
      box(list, (x0 + x1) / 2, 0.08, (z0 + z1) / 2, x1 - x0 - 0.2, 0.06, z1 - z0 - 0.2, TOP);
    };
    // (The strip from the quay out to the platform, whichever quay.)
    const qz = P.quayZ ?? L.ground.z1, sz = Math.sign(qz) || 1;
    slab(P.x - hw - 0.6, P.x + hw + 0.6, Math.min(qz - sz * 0.5, sz > 0 ? P.plat.z0 + 0.5 : P.plat.z1 - 0.5), Math.max(qz - sz * 0.5, sz > 0 ? P.plat.z0 + 0.5 : P.plat.z1 - 0.5));
    slab(P.plat.x0, P.plat.x1, P.plat.z0, P.plat.z1);
    if (walls) for (const o of L.obstacles) if (o.kind === "pierWall") {
      box(list, o.x, 0.45, o.z, o.w, 0.9, o.d, STONE);
      box(list, o.x, 0.95, o.z, o.w + 0.1, 0.12, o.d + 0.1, CAP);
    }
    // Lamps along the pier, a ring of bollards round the lighthouse lawn.
    for (let d = 6; d < Math.abs((sz > 0 ? P.plat.z0 : P.plat.z1) - qz); d += 7) for (const sd of [-1, 1]) {
      const z = qz + sz * d;
      box(list, P.x + sd * (hw + 0.3), 2.4, z, 0.18, 3.0, 0.18, 0x2a2624);
      box(list, P.x + sd * (hw + 0.3), 4.0, z, 0.5, 0.5, 0.5, 0xffe6a0);
    }
    const lx = light.x, lz = light.z;
    box(list, lx, 0.06, lz, 12, 0.08, 12, 0x5f8a4a);
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      box(list, lx + Math.cos(a) * 6.3, 0.4, lz + Math.sin(a) * 6.3, 0.35, 0.8, 0.35, 0x2a2624);
    }
  }
  buildQuayCrane(list, c) {
    // An old harbour crane in timber: four posts on the apron (the
    // layout's solid feet), a braced frame, a cabin with a wheel, and a
    // jib over the water with a rope and a hanging crate.
    const H = 11, WOOD = 0x6b4a2e, DARK = 0x4a3426;
    for (const l of c.legs) box(list, l.x, H / 2, l.z, 0.9, H, 0.9, WOOD);
    for (const dz of [-4.5, 4.5]) for (const y of [4, H]) box(list, c.x, y, c.z + dz, 15, 0.6, 0.6, DARK);
    for (const dx of [-7, 7]) box(list, c.x + dx, H, c.z, 0.6, 0.6, 9.6, DARK);
    box(list, c.x, H + 1.6, c.z, 7, 3.2, 7, 0x9a6a3e);
    box(list, c.x, H + 3.4, c.z, 7.8, 0.4, 7.8, 0x7a2f22);
    const wheel = new THREE.CylinderGeometry(2.2, 2.2, 0.5, 12);
    wheel.rotateZ(Math.PI / 2);
    wheel.translate(c.x + 3.8, H + 1.8, c.z);
    list.push(paint(wheel, DARK));
    const jib = new THREE.BoxGeometry(0.7, 0.7, 22);
    jib.rotateX(-0.42);
    jib.translate(c.x, H + 6.2, c.z + 10);
    list.push(paint(jib, WOOD));
    box(list, c.x, H + 1.6, c.z + 19.6, 0.08, 9, 0.08, 0x2a2420); // rope
    box(list, c.x, H + 0.4, c.z + 19.6, 1.6, 1.2, 1.6, 0xa77b4c); // crate
  }
  // Splashes: whatever fell in this step (sim.events "splash").
  update(sim, dt) {
    for (const e of sim.events || []) {
      if (e.id <= this.seenEvent) continue;
      this.seenEvent = e.id;
      if (e.type === "splash") this.splash(e.x, e.z, e.size || 1);
    }
    if (sim.events?.length && sim.events.at(-1).id < this.seenEvent) this.seenEvent = 0; // (a new run)
    let n = 0;
    for (const s of this.splashes) {
      s.t += dt;
      const u = s.t / 1.1;
      s.ring.visible = u < 1;
      if (u < 1) {
        s.ring.scale.setScalar(1 + u * 4 * s.size);
        s.ring.material.opacity = 0.8 * (1 - u);
      }
      for (const d of s.drops) {
        d.vy -= 18 * dt;
        d.x += d.vx * dt;
        d.y += d.vy * dt;
        d.z += d.vz * dt;
        if (d.y > -0.9 && n < 90) this.drops.setMatrixAt(n++, this.m4.makeTranslation(d.x, d.y, d.z));
      }
    }
    this.splashes = this.splashes.filter((s) => s.t < 1.6);
    this.drops.count = n;
    if (n) this.drops.instanceMatrix.needsUpdate = true;
  }
  splash(x, z, size) {
    const ring = this.rings.find((r) => !this.splashes.some((s) => s.ring === r)) || this.rings[0];
    ring.position.set(x, -0.86, z);
    ring.visible = true;
    const drops = Array.from({ length: 14 }, (_, i) => {
      const a = (i / 14) * Math.PI * 2;
      return { x, y: -0.8, z, vx: Math.cos(a) * (2 + Math.random() * 2) * size, vy: 6 + Math.random() * 4, vz: Math.sin(a) * (2 + Math.random() * 2) * size };
    });
    this.splashes.push({ t: 0, ring, drops, size });
  }
  reset() {
    this.splashes = [];
    for (const r of this.rings) r.visible = false;
    this.drops.count = 0;
    this.seenEvent = 0;
  }
  dispose() {
    if (!this.group) return;
    this.scene.remove(this.group);
    this.group.traverse((o) => o.geometry?.dispose?.());
    this.group = null;
    this.layout = null;
  }
}
