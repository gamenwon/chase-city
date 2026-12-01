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
    if (layout.pier) this.buildPier(parts, layout);
    const g = mergeGeometries(parts);
    parts.forEach((p) => p.dispose());
    const mesh = new THREE.Mesh(g, this.material);
    mesh.castShadow = mesh.receiveShadow = true;
    this.group.add(mesh);
  }
  buildShip(list, s, layout) {
    // A wooden sailing ship (the redesign): a dark oak hull with lighter
    // wales and a painted band, a raked bow with a bowsprit, a planked
    // deck, wooden bulwarks with a cap rail, and a stern castle (the
    // layout's bridge house) with gallery windows, a lantern and a flag.
    // Masts, cabins, kegs and cargo on deck are the breakable kit drawn by
    // the locations runtime (hazards.js).
    const H = s.deckH, L = 2 * s.len, B = 2 * s.beam;
    const bowDir = s.stern === "west" ? 1 : -1; // the bow end
    const OAK = 0x5a3a22, WALE = 0x7a5232, BAND = s.color, PLANK = 0xa77b4c, SEAM = 0x6b4a2e, TRIM = 0xe6c46a;
    box(list, s.x, (H - 3) / 2 - 0.05, s.z, L, H + 3 - 0.1, B, OAK);
    box(list, s.x, -0.9, s.z, L + 0.1, 0.5, B + 0.1, 0x2a2420);
    for (const y of [0.6, 1.8]) box(list, s.x, y, s.z, L + 0.08, 0.28, B + 0.08, WALE);
    box(list, s.x, H - 1.3, s.z, L + 0.06, 0.55, B + 0.06, BAND);
    box(list, s.x, H - 0.4, s.z, L + 0.1, 0.18, B + 0.1, TRIM);
    // Gun ports along the band (dark squares), both sides.
    for (let x = -s.len + 6; x <= s.len - 6; x += 6)
      for (const sd of [-1, 1]) box(list, s.x + x, H - 1.3, s.z + sd * (s.beam + 0.06), 0.8, 0.5, 0.04, 0x1f1712);
    // The bow: a pointed prism from the keel to the deck.
    const sh = new THREE.Shape();
    sh.moveTo(0, -s.beam);
    sh.lineTo(bowDir * 8, 0);
    sh.lineTo(0, s.beam);
    sh.closePath();
    const top = H - 0.05, bot = -3;
    const bow = new THREE.ExtrudeGeometry(sh, { depth: top - bot, bevelEnabled: false });
    bow.rotateX(-Math.PI / 2);
    bow.translate(s.x + bowDir * s.len, bot, s.z);
    bow.computeVertexNormals();
    list.push(paint(bow, OAK));
    const plate = new THREE.ExtrudeGeometry(sh, { depth: 0.06, bevelEnabled: false });
    plate.rotateX(-Math.PI / 2);
    plate.translate(s.x + bowDir * s.len, H - 0.05, s.z);
    list.push(paint(plate, PLANK));
    // Bowsprit (a spar out over the water, rising), a figurehead block.
    // (Short and steep: the two bows face each other across the gap.)
    const spar = new THREE.CylinderGeometry(0.22, 0.36, 8, 6);
    spar.rotateZ(bowDir * (-Math.PI / 2 + 0.55));
    spar.translate(s.x + bowDir * (s.len + 5.6), H + 2.0, s.z);
    list.push(paint(spar, WALE));
    box(list, s.x + bowDir * (s.len + 7.2), H - 1.2, s.z, 1.0, 1.4, 0.9, TRIM);
    // Deck: planks with seams along the ship (the drivable surface is the
    // mound).
    box(list, s.x, H - 0.02, s.z, L - 0.2, 0.06, B - 0.2, PLANK);
    for (let z = -s.beam + 1.2; z < s.beam - 0.6; z += 1.2) box(list, s.x, H + 0.015, s.z + z, L - 0.4, 0.015, 0.08, SEAM);
    // Bulwarks (wood, a cap rail) and the stern castle (their solids are
    // the layout's).
    for (const o of layout.obstacles) {
      if (o.ship !== s.id) continue;
      if (o.kind === "bulwark") {
        const onDeck = o.z > s.zN - 1; // (deck edge, not a gangway side)
        if (onDeck) {
          box(list, o.x, H + 0.55, o.z, o.w, 1.1, o.d, WALE);
          box(list, o.x, H + 1.15, o.z, o.w + 0.1, 0.14, o.d + 0.25, TRIM);
        }
      }
      if (o.kind === "bridgeHouse") {
        const sx = s.stern === "west" ? -1 : 1;
        box(list, o.x, H + 2.6, o.z, o.w, 5.2, o.d, WALE);
        box(list, o.x, H + 5.3, o.z, o.w + 0.6, 0.3, o.d + 0.6, OAK);
        // Gallery windows on the inboard face and the stern.
        for (let z = -s.beam + 3; z <= s.beam - 3; z += 3.2) {
          box(list, o.x - sx * (o.w / 2 + 0.03), H + 2.6, o.z + z, 0.06, 1.4, 1.6, 0xf1d27a);
          box(list, o.x + sx * (o.w / 2 + 0.03), H + 2.8, o.z + z, 0.06, 1.6, 1.8, 0xf1d27a);
        }
        box(list, o.x - sx * (o.w / 2 + 0.05), H + 1.0, o.z, 0.08, 2.2, 1.4, 0x3a2416); // door
        // Railing on the castle roof, the stern lantern and a flag.
        for (const zz of [-s.beam + 0.3, s.beam - 0.3]) box(list, o.x, H + 5.9, o.z + zz, o.w, 0.9, 0.15, TRIM);
        box(list, o.x + sx * (o.w / 2 - 0.4), H + 5.45, o.z, 0.5, 2.4, 0.5, OAK);
        box(list, o.x + sx * (o.w / 2 - 0.4), H + 7.9, o.z, 0.9, 1.0, 0.9, 0xffd36a);
        box(list, o.x, H + 5.45, o.z, 0.25, 7, 0.25, OAK);
        box(list, o.x - sx * 1.4, H + 11.2, o.z, 2.6, 1.6, 0.06, BAND);
      }
    }
    // Name board on the hull side.
    box(list, s.x - bowDir * 6, H - 2.3, s.z + s.beam + 0.05, 10, 0.7, 0.06, TRIM);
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
  // The lighthouse pier: a stone body from the sea bed up, a cobbled top
  // level with the quay, the parapets (the layout's solids), lamps.
  buildPier(list, L) {
    const P = L.pier, hw = P.w / 2, STONE = 0xa89a84, TOP = 0x6f6459, CAP = 0xd9c6a0;
    const slab = (x0, x1, z0, z1) => {
      box(list, (x0 + x1) / 2, -1.6, (z0 + z1) / 2, x1 - x0, 3.3, z1 - z0, STONE);
      box(list, (x0 + x1) / 2, 0.08, (z0 + z1) / 2, x1 - x0 - 0.2, 0.06, z1 - z0 - 0.2, TOP);
    };
    slab(P.x - hw - 0.6, P.x + hw + 0.6, L.ground.z1 - 0.5, P.plat.z0 + 0.5);
    slab(P.plat.x0, P.plat.x1, P.plat.z0, P.plat.z1);
    for (const o of L.obstacles) if (o.kind === "pierWall") {
      box(list, o.x, 0.45, o.z, o.w, 0.9, o.d, STONE);
      box(list, o.x, 0.95, o.z, o.w + 0.1, 0.12, o.d + 0.1, CAP);
    }
    // Lamps along the pier, a ring of bollards round the lighthouse lawn.
    for (let z = 8; z < P.plat.z0; z += 14) for (const sd of [-1, 1]) {
      box(list, P.x + sd * (hw + 0.3), 2.4, z, 0.18, 3.0, 0.18, 0x2a2624);
      box(list, P.x + sd * (hw + 0.3), 4.0, z, 0.5, 0.5, 0.5, 0xffe6a0);
    }
    const lx = L.lighthouse.x, lz = L.lighthouse.z;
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
