// DESERT MINE: the developer planning overlay (`?plan` in the URL only):
// what the terrain keeps free for later content (world/mine-plan.js).
//   yellow    building / facility zones (both levels)
//   cyan      mining railway routes (white: the short trestle gaps)
//   magenta   MINI passage and adit pair (T1 up top, T2 below)
//   blue      MONSTER chutes M1 M2;  red labels: slopes (1)(2)(3)
//   green     coin spots;  orange: police reinforcement junctions;
//   red       barricade spots (only stretches with a way round);
//   purple    boss arenas;  white rings: gate candidates (filled: in use)
// Flat ribbons a little over the ground; labels as sprites. Never built in
// the normal game.
import * as THREE from "three";
import { groundHeight } from "../game/jumps.js";

export function planOverlay(L) {
  const P = L.plan, g = new THREE.Group();
  if (!P) return g;
  const H = (x, z) => groundHeight(L.mounds, x, z) + 0.35;
  const mats = new Map();
  const mat = (hex, op = 0.95) => {
    const k = hex + "|" + op;
    if (!mats.has(k)) mats.set(k, new THREE.MeshBasicMaterial({ color: hex, transparent: op < 1, opacity: op, depthWrite: false, side: THREE.DoubleSide }));
    return mats.get(k);
  };
  const ribbon = (pts, w, hex, dashed = false, op = 0.95, order = 10) => {
    const pos = [];
    for (let k = 1; k < pts.length; k++) {
      if (dashed && k % 2) continue;
      const a = pts[k - 1], b = pts[k], L2 = Math.hypot(b.x - a.x, b.z - a.z) || 1, nx = (-(b.z - a.z) / L2) * w / 2, nz = ((b.x - a.x) / L2) * w / 2;
      const ya = a.y ?? H(a.x, a.z), yb = b.y ?? H(b.x, b.z);
      pos.push(a.x + nx, ya, a.z + nz, b.x + nx, yb, b.z + nz, b.x - nx, yb, b.z - nz, a.x + nx, ya, a.z + nz, b.x - nx, yb, b.z - nz, a.x - nx, ya, a.z - nz);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    const m = new THREE.Mesh(geo, mat(hex, op));
    m.renderOrder = order;
    g.add(m);
  };
  const along = (pts, step = 1) => {
    const out = [];
    for (let k = 1; k < pts.length; k++) {
      const a = pts[k - 1], b = pts[k], n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / step));
      for (let i = k === 1 ? 0 : 1; i <= n; i++) out.push({ x: a.x + ((b.x - a.x) * i) / n, z: a.z + ((b.z - a.z) * i) / n });
    }
    return out;
  };
  const ring = (x, z, r, hex, w = 0.6) => {
    const pts = [];
    for (let k = 0; k <= 20; k++) pts.push({ x: x + Math.cos((k / 20) * 6.283) * r, z: z + Math.sin((k / 20) * 6.283) * r });
    ribbon(pts, w, hex);
  };
  const disc = (x, z, r, hex) => {
    const m = new THREE.Mesh(new THREE.CircleGeometry(r, 10), mat(hex, 0.9));
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, H(x, z) + 0.05, z);
    m.renderOrder = 11;
    g.add(m);
  };
  const label = (text, x, z, hex, size = 11, lift = 6) => {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 128;
    const t = c.getContext("2d");
    t.fillStyle = "rgba(20,18,16,0.82)";
    t.beginPath();
    t.roundRect(8, 16, 240, 96, 28);
    t.fill();
    t.fillStyle = "#" + hex.toString(16).padStart(6, "0");
    t.font = "bold 64px sans-serif";
    t.textAlign = "center";
    t.textBaseline = "middle";
    t.fillText(text, 128, 66);
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false }));
    s.scale.set(size, size / 2, 1);
    s.position.set(x, H(x, z) + lift, z);
    s.renderOrder = 20;
    g.add(s);
  };
  // Building zones (dashed outlines, a faint fill).
  for (const q of P.zones) {
    const box = [{ x: q.x0, z: q.z0 }, { x: q.x1, z: q.z0 }, { x: q.x1, z: q.z1 }, { x: q.x0, z: q.z1 }, { x: q.x0, z: q.z0 }];
    ribbon(along(box, 2), 0.9, 0xffd21f, true);
    ribbon(along([{ x: q.x0, z: q.z }, { x: q.x1, z: q.z }], 2), q.d, 0xffd21f, false, 0.16);
  }
  // Railways (trestle gaps white).
  for (const r of P.railways) {
    ribbon(r.pts.map((p) => ({ x: p.x, z: p.z, y: Math.max(p.y, p.ground) + 0.3 })), 1.6, 0x2fd6ff);
    for (const sp of r.spans) ribbon(r.pts.slice(sp.k0, sp.k1 + 1).map((p) => ({ x: p.x, z: p.z, y: p.y + 0.5 })), 3.2, 0xffffff, false, 1, 12);
  }
  // MINI: passage and adits.
  const m = P.mini;
  ribbon(along([m.passage.a, m.passage.b], 1), 1.2, 0xff3df0, true);
  label("MINI", m.passage.x, m.passage.z, 0xff3df0, 10);
  m.adits.forEach((t) => {
    ring(t.b.x, t.b.z, 3, 0xff3df0, 0.9);
    ring(t.a.x, t.a.z, 3, 0xff3df0, 0.9);
    label("T1", t.b.x, t.b.z, 0xff3df0);
    label("T2", t.a.x, t.a.z, 0xff3df0);
  });
  // MONSTER chutes and the slopes' labels.
  L.steepRamps.forEach((q) => label(q.label || "M", (q.a.x + q.b.x) / 2, (q.a.z + q.b.z) / 2, 0x4d7dff, 13, 10));
  for (const r of L.ramps) {
    const e = L.graph.edges.find((q) => q.ramp === r.name);
    const p = e.pts[Math.floor(e.pts.length / 2)];
    label(["①", "②", "③"][+r.label - 1] || r.label, p.x, p.z, 0xff4040, 13, 9);
  }
  // Candidates.
  const C = P.candidates;
  for (const q of C.coins) disc(q.x, q.z, 0.9, 0x3ddc5a);
  for (const q of C.repairs) disc(q.x, q.z, 1.2, 0x9bf5ff);
  for (const q of C.police) ring(q.x, q.z, 3.2, 0xff8a1f, 0.7);
  for (const q of C.barricades) ribbon(along([{ x: q.x - Math.cos(q.ang) * 5.5, z: q.z + Math.sin(q.ang) * 5.5 }, { x: q.x + Math.cos(q.ang) * 5.5, z: q.z - Math.sin(q.ang) * 5.5 }], 1), 1.1, 0xff2d2d);
  for (const q of C.boss) ring(q.x, q.z, 6, 0xb25bff, 0.9);
  for (const q of C.gates) {
    ring(q.x, q.z, 4, 0xffffff, 0.8);
    if (q.inUse) disc(q.x, q.z, 2.2, 0xffffff);
  }
  return g;
}
