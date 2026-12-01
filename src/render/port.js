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
function box(list, x, y, z, w, h, d, hex, ry = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (ry) g.rotateY(ry);
  g.translate(x, y, z);
  list.push(paint(g, hex));
}

export class PortRenderer {
  constructor(scene) {
    this.scene = scene;
    this.group = null;
    this.material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, flatShading: true });
    this.waterMaterial = new THREE.MeshStandardMaterial({ color: C.water, roughness: 0.28, metalness: 0.05, flatShading: true });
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
      const g = new THREE.PlaneGeometry(w.x1 - w.x0, w.z1 - w.z0, 1, 1).rotateX(-Math.PI / 2);
      g.translate((w.x0 + w.x1) / 2, -0.9, (w.z0 + w.z1) / 2);
      const m = new THREE.Mesh(g, this.waterMaterial);
      m.receiveShadow = true;
      this.group.add(m);
    }
    const q = layout.ground.z1;
    box(parts, 0, -0.88, q + 0.7, 2 * 108, 0.04, 1.2, C.foam);
    // The quay face (concrete, down into the water) and its kerb.
    box(parts, 0, -0.55, q + 0.05, 2 * 108, 1.1, 0.3, C.quay);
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
    for (const c of layout.quayCranes) this.buildQuayCrane(parts, c);
    const g = mergeGeometries(parts);
    parts.forEach((p) => p.dispose());
    const mesh = new THREE.Mesh(g, this.material);
    mesh.castShadow = mesh.receiveShadow = true;
    this.group.add(mesh);
  }
  buildShip(list, s, layout) {
    const H = s.deckH, L = 2 * s.len, B = 2 * s.beam;
    const bowDir = s.stern === "west" ? 1 : -1; // the bow end
    // Hull: the body (from below the water up to the deck), a white band,
    // a pointed bow (wedge), a darker boot-top at the waterline.
    box(list, s.x, (H - 3) / 2 - 0.05, s.z, L, H + 3 - 0.1, B, s.color);
    box(list, s.x, -0.9, s.z, L + 0.1, 0.5, B + 0.1, 0x2a2a30);
    box(list, s.x, H - 0.55, s.z, L + 0.06, 0.35, B + 0.06, C.white);
    // The bow: a pointed prism (extruded triangle) from the keel to the
    // deck, ahead of the hull's end.
    const sh = new THREE.Shape();
    sh.moveTo(0, -s.beam);
    sh.lineTo(bowDir * 9, 0);
    sh.lineTo(0, s.beam);
    sh.closePath();
    const top = H - 0.05, bot = -3;
    const bow = new THREE.ExtrudeGeometry(sh, { depth: top - bot, bevelEnabled: false });
    bow.rotateX(-Math.PI / 2); // extrusion up; shape y -> -z (symmetric)
    bow.translate(s.x + bowDir * s.len, bot, s.z);
    bow.computeVertexNormals();
    list.push(paint(bow, s.color));
    // (Bow deck plate, level with the deck.)
    const plate = new THREE.ExtrudeGeometry(sh, { depth: 0.06, bevelEnabled: false });
    plate.rotateX(-Math.PI / 2);
    plate.translate(s.x + bowDir * s.len, H - 0.05, s.z);
    list.push(paint(plate, C.deck));
    // Deck: plating with hatch lines (the drivable surface is the mound).
    box(list, s.x, H - 0.02, s.z, L - 0.2, 0.06, B - 0.2, C.deck);
    for (let k = -2; k <= 2; k++) box(list, s.x + k * 12, H + 0.02, s.z, 0.18, 0.02, B - 2, C.deckLine);
    // Bulwarks and the bridge house (their solids are the layout's).
    for (const o of layout.obstacles) {
      if (o.ship !== s.id) continue;
      if (o.kind === "bulwark") {
        const onDeck = o.d < 1 && o.w > 1; // (deck edge, not a gangway side)
        if (onDeck) box(list, o.x, H + 0.55, o.z, o.w, 1.1, o.d, C.white);
      }
      if (o.kind === "bridgeHouse") {
        box(list, o.x, H + 3, o.z, o.w, 6, o.d, C.white);
        for (const y of [H + 2, H + 4.6]) box(list, o.x, y, o.z, o.w + 0.05, 0.7, o.d + 0.05, C.window);
        box(list, o.x, H + 6.3, o.z, o.w + 1.2, 0.5, o.d + 1.2, C.white);
        box(list, o.x + (s.stern === "west" ? -1.5 : 1.5), H + 8.2, o.z, 2.2, 3.4, 2.2, s.color); // funnel
        box(list, o.x + (s.stern === "west" ? -1.5 : 1.5), H + 9.95, o.z, 2.3, 0.3, 2.3, 0x222226);
      }
    }
    // Ship name band on the hull side (a plain light strip).
    box(list, s.x - bowDir * 6, H - 1.6, s.z + s.beam + 0.03, 14, 0.9, 0.06, C.white);
  }
  buildGangway(list, m, mounds) {
    const n = 14, len = m.len * 2, w = m.w * 2;
    const z0 = m.z - m.len, x = m.x;
    const pos = [];
    for (let k = 0; k < n; k++) {
      const za = z0 + (len * k) / n, zb = z0 + (len * (k + 1)) / n;
      const ya = groundHeight(mounds, x, za) - 0.02, yb = groundHeight(mounds, x, zb) - 0.02;
      const L = x - w / 2, R = x + w / 2;
      pos.push(L, ya, za, R, ya, za, R, yb, zb, L, ya, za, R, yb, zb, L, yb, zb);
      // Underside and sides (a slab 0.5 m thick).
      for (const sx of [L, R]) pos.push(sx, ya, za, sx, yb, zb, sx, yb - 0.6, zb, sx, ya, za, sx, yb - 0.6, zb, sx, ya - 0.6, za);
      // Side rails (posts and a top bar).
      for (const sx of [L - 0.3, R + 0.3]) {
        const g = new THREE.BoxGeometry(0.12, 1.1, 0.12);
        g.translate(sx, ya + 0.55, za);
        list.push(paint(g, C.rail));
        const bar = new THREE.BoxGeometry(0.1, 0.1, Math.hypot(zb - za, yb - ya));
        bar.rotateX(-Math.atan2(yb - ya, zb - za));
        bar.translate(sx, (ya + yb) / 2 + 1.1, (za + zb) / 2);
        list.push(paint(bar, C.rail));
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    list.push(paint(g, C.gangway));
  }
  buildQuayCrane(list, c) {
    const H = 19;
    for (const l of c.legs) box(list, l.x, H / 2, l.z, 1, H, 1, C.crane);
    for (const dz of [-4.5, 4.5]) box(list, c.x, H, c.z + dz, 16, 1.2, 1.2, C.crane);
    // The boom out over the water and back over the apron.
    for (const dx of [-3.5, 3.5]) box(list, c.x + dx, H + 3, c.z + 14, 0.9, 0.9, 52, C.crane);
    box(list, c.x, H + 1.5, c.z, 9, 3, 9, C.crane);
    box(list, c.x, H + 3.8, c.z - 3, 4, 2.4, 3, C.craneRed); // machinery house
    box(list, c.x, H + 1.2, c.z + 22, 3, 1.4, 3, 0x3a3940); // trolley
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
