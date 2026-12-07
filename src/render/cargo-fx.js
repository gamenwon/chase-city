// CARGO RUN readability (environment pass). Render only - nothing here
// touches the simulation, a car's collision, weight or handling:
//   - the package riding on the car while it is carried (on the roof or
//     the load bed, fitted to each car model's own size), in its ship's
//     colour with the ship's letter
//   - each ship's flag over its unloading zone (A orange, B blue), always
//     up, and the zone's frame on the deck (bright and pulsing while a
//     package for that ship is on board)
//   - a dropped package: it flies off the car and falls to where the sim
//     put it (deck, bridge or street height), a red "!" marker over it
//     until it is picked up again
//   - a delivery: a burst of coloured confetti and a rising ring at the
//     zone
// The packages waiting in town are drawn by pickups.js (a crate with the
// letter plate and a letter badge over it).
import * as THREE from "three";
import { disposeTree } from "./dispose.js";

const LETTER = new Map();
// A badge texture: a disc in the ship's colour with its letter (or "!").
export function badgeTexture(text, color, ring = "#ffffff") {
  const key = `${text}|${color}|${ring}`;
  if (LETTER.has(key)) return LETTER.get(key);
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  g.beginPath();
  g.arc(64, 64, 58, 0, Math.PI * 2);
  g.fillStyle = ring;
  g.fill();
  g.beginPath();
  g.arc(64, 64, 49, 0, Math.PI * 2);
  g.fillStyle = "#" + color.toString(16).padStart(6, "0");
  g.fill();
  g.font = '900 78px "Arial Black", Impact, sans-serif';
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.lineWidth = 8;
  g.strokeStyle = "rgba(0,0,0,0.45)";
  g.strokeText(text, 64, 69);
  g.fillStyle = "#ffffff";
  g.fillText(text, 64, 69);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  LETTER.set(key, t);
  return t;
}
// A crate (shared by the waiting packages and the carried one): the body
// in the ship's colour, dark corner bands, a white letter plate each side.
// (Geometries and materials shared by every crate: the pickups renderer
// drops its meshes per map without freeing them, as it did the parcels.)
const CRATE = {};
const crateParts = () => {
  if (CRATE.body) return CRATE;
  CRATE.body = new THREE.BoxGeometry(1.4, 1.1, 1.4);
  CRATE.barX = new THREE.BoxGeometry(1.48, 0.14, 0.14);
  CRATE.barZ = new THREE.BoxGeometry(0.14, 0.14, 1.48);
  CRATE.barY = new THREE.BoxGeometry(0.14, 1.1, 0.14);
  CRATE.plate = new THREE.PlaneGeometry(0.8, 0.8);
  CRATE.dark = new THREE.MeshStandardMaterial({ color: 0x2a2420, roughness: 0.8 });
  CRATE.mats = new Map();
  return CRATE;
};
export function crateMesh(color, letter) {
  const P = crateParts(), key = `${color}|${letter}`;
  if (!P.mats.has(key)) P.mats.set(key, { body: new THREE.MeshStandardMaterial({ color, roughness: 0.6 }), plate: new THREE.MeshBasicMaterial({ map: badgeTexture(letter, color), transparent: true }) });
  const M = P.mats.get(key);
  const g = new THREE.Group();
  const body = new THREE.Mesh(P.body, M.body);
  body.castShadow = true;
  g.add(body);
  for (const [geo, x, y, z] of [
    [P.barX, 0, 0.5, 0.67], [P.barX, 0, -0.5, 0.67], [P.barX, 0, 0.5, -0.67], [P.barX, 0, -0.5, -0.67],
    [P.barZ, 0.67, 0.5, 0], [P.barZ, -0.67, 0.5, 0], [P.barZ, 0.67, -0.5, 0], [P.barZ, -0.67, -0.5, 0],
    [P.barY, 0.67, 0, 0.67], [P.barY, -0.67, 0, 0.67], [P.barY, 0.67, 0, -0.67], [P.barY, -0.67, 0, -0.67],
  ]) {
    const m = new THREE.Mesh(geo, P.dark);
    m.position.set(x, y, z);
    g.add(m);
  }
  for (let k = 0; k < 4; k++) {
    const p = new THREE.Mesh(P.plate, M.plate);
    const a = (k * Math.PI) / 2;
    p.position.set(Math.sin(a) * 0.711, 0, Math.cos(a) * 0.711);
    p.rotation.y = a;
    g.add(p);
  }
  const top = new THREE.Mesh(P.plate, M.plate);
  top.rotation.x = -Math.PI / 2;
  top.position.y = 0.556;
  g.add(top);
  return g;
}

// (Per car model: where the package rides - on the load bed of the
// trucks, on the roof of the rest - as a share of the model's own box,
// and its size. Fitted from each model's bounding box, so a new model
// still gets a place.)
const SEAT = {
  starter: { back: 0.12, scale: 1.05 },
  super: { back: 0.18, scale: 1.0 },
  mini: { back: 0.05, scale: 0.9 },
  monster: { back: 0.28, scale: 1.25, bed: true },
  armored: { back: 0.12, scale: 1.25 },
};

export class CargoFx {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.crates = new Map(); // "A|color" -> crate mesh (carried)
    this.carried = null;
    this.flags = [];
    this.frames = [];
    this.falls = [];
    this.bursts = [];
    this.marks = [];
    this.seen = 0;
    this.runKey = null;
    this.seatCache = new Map();
    this.ringGeo = new THREE.RingGeometry(1.2, 1.7, 32);
    this.confGeo = new THREE.BoxGeometry(0.3, 0.06, 0.18);
    this.stats = { falls: 0, bursts: 0, carriedShown: 0 };
  }
  letterOf(sim, ship) {
    return ship === sim.cargo?.shipIds?.[1] ? "B" : "A";
  }
  colorOf(sim, ship) {
    return ship === sim.cargo?.shipIds?.[1] ? 0x4f9be8 : 0xf08a3c;
  }
  // The ships' flags and deck frames, once per run.
  build(sim) {
    this.clearRun();
    const c = sim.cargo;
    for (const [ship, z] of Object.entries(c.zones)) {
      const color = this.colorOf(sim, ship), letter = this.letterOf(sim, ship);
      const g = new THREE.Group();
      g.position.set(z.x, z.y, z.z);
      // Pole and flag (a camera-facing badge on top: readable at any angle).
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 9, 6), new THREE.MeshStandardMaterial({ color: 0xf2ead8 }));
      pole.position.set(0, 4.5, z.sd * 6.5);
      g.add(pole);
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 2.0), new THREE.MeshStandardMaterial({ color, side: THREE.DoubleSide, emissive: color, emissiveIntensity: 0.25 }));
      flag.position.set(1.7, 7.9, z.sd * 6.5);
      g.add(flag);
      const badge = new THREE.Sprite(new THREE.SpriteMaterial({ map: badgeTexture(letter, color), depthTest: false, transparent: true }));
      badge.scale.set(4.2, 4.2, 1);
      badge.position.set(0, 11.6, z.sd * 6.5);
      badge.renderOrder = 5;
      g.add(badge);
      // The unloading frame on the deck: four bars round the zone.
      const frameMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.35, depthWrite: false });
      const W = 13, D = 8;
      for (const [w, d, x, zz] of [[W, 0.5, 0, -D / 2], [W, 0.5, 0, D / 2], [0.5, D, -W / 2, 0], [0.5, D, W / 2, 0]]) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(w, 0.08, d), frameMat);
        bar.position.set(x, 0.12, zz + z.sd * 1.5);
        g.add(bar);
      }
      // Chevrons pointing in, at both ends of the frame.
      for (const s of [-1, 1]) {
        const ch = new THREE.Mesh(new THREE.ConeGeometry(0.9, 1.6, 3), frameMat);
        ch.rotation.set(Math.PI / 2, 0, (s * Math.PI) / 2);
        ch.position.set(s * (W / 2 + 1.5), 0.2, z.sd * 1.5);
        ch.scale.set(1, 1, 0.15);
        g.add(ch);
      }
      this.group.add(g);
      this.flags.push({ ship, g, flag, badge });
      this.frames.push({ ship, mat: frameMat });
    }
  }
  clearRun() {
    // (Removed and freed: a new run - a RETRY, a new map - builds its own
    // flags and frames; shared crate meshes are only re-uploaded if drawn
    // again.)
    for (const o of [...this.flags.map((f) => f.g), ...[...this.bursts, ...this.marks].map((a) => a.obj)]) {
      this.group.remove(o);
      disposeTree(o);
    }
    for (const a of this.falls) this.group.remove(a.obj); // (shared crate parts)
    this.flags = [];
    this.frames = [];
    this.falls = [];
    this.bursts = [];
    this.marks = [];
  }
  crate(sim, ship) {
    const color = this.colorOf(sim, ship), key = `${this.letterOf(sim, ship)}|${color}`;
    if (!this.crates.has(key)) this.crates.set(key, crateMesh(color, this.letterOf(sim, ship)));
    return this.crates.get(key);
  }
  // Where the package sits on this model (its local frame): from the
  // model's own bounding box, measured once per model.
  seat(model, id) {
    if (this.seatCache.has(id)) return this.seatCache.get(id);
    const pos = model.position.clone(), rot = model.rotation.clone();
    model.position.set(0, 0, 0);
    model.rotation.set(0, 0, 0);
    model.updateMatrixWorld(true);
    const box = new THREE.Box3();
    // (The body only: no shadow planes, no x-ray copies, no sprites.)
    model.traverse((o) => {
      if (!o.isMesh || o.userData?.xray || o.material?.transparent) return;
      o.geometry.computeBoundingBox?.();
      const b = o.geometry.boundingBox?.clone().applyMatrix4(o.matrixWorld);
      if (b) box.union(b);
    });
    model.position.copy(pos);
    model.rotation.copy(rot);
    model.updateMatrixWorld(true);
    const s = SEAT[id] || { back: 0.1, scale: 0.85 };
    const size = box.getSize(new THREE.Vector3());
    // The car's long axis is its local z; "back" is toward -z (the car
    // drives toward +z in its own frame).
    const long = size.z >= size.x ? "z" : "x";
    const len = long === "z" ? size.z : size.x;
    const back = s.back * len;
    const top = s.bed ? box.min.y + size.y * 0.62 : box.max.y;
    const seat = { x: long === "x" ? -back : 0, z: long === "z" ? -back : 0, y: top + 0.55 * s.scale, scale: s.scale };
    this.seatCache.set(id, seat);
    return seat;
  }
  update(sim, dt, model, modelId, camera) {
    const c = sim.cargo;
    if (!c?.zones) {
      if (this.runKey) {
        this.clearRun();
        this.runKey = null;
      }
      if (this.carried) this.carried.visible = false;
      return;
    }
    const key = `${sim.runNumber}|${Object.keys(c.zones).join()}`;
    if (this.runKey !== key) {
      this.runKey = key;
      this.build(sim);
      this.seen = sim.eventId || 0;
    }
    const item = c.carried[0];
    // The carried package rides on the car.
    if (item && model) {
      const crate = this.crate(sim, item.ship);
      if (this.carried !== crate) {
        if (this.carried) this.carried.parent?.remove(this.carried);
        this.carried = crate;
      }
      if (crate.parent !== model) model.add(crate);
      const s = this.seat(model, modelId);
      crate.position.set(s.x, s.y + Math.abs(Math.sin(sim.elapsed * 6)) * 0.05, s.z);
      crate.scale.setScalar(s.scale);
      crate.rotation.set(0, 0, 0);
      crate.visible = true;
      this.stats.carriedShown++;
    } else if (this.carried) {
      this.carried.visible = false;
    }
    // Flags: the target ship's waves and pulses; the frames light up.
    for (const f of this.flags) {
      const on = item && item.ship === f.ship;
      f.flag.rotation.y = Math.sin(sim.elapsed * 3 + f.g.position.x) * 0.25;
      const k = on ? 1.15 + 0.15 * Math.sin(sim.elapsed * 6) : 0.85;
      f.badge.scale.set(4.2 * k, 4.2 * k, 1);
    }
    for (const fr of this.frames) fr.mat.opacity = item && item.ship === fr.ship ? 0.6 + 0.3 * Math.sin(sim.elapsed * 6) : 0.22;
    // New events: a drop (the package falls off), a delivery (a burst).
    for (const e of sim.events) {
      if (e.id <= this.seen) continue;
      this.seen = e.id;
      if (e.type === "cargoLost") {
        const q = sim.pickups.find((p) => p.cargo && p.state === "dropped" && Math.hypot(p.x - e.x, p.z - e.z) < 0.5);
        if (q) this.startFall(sim, q);
      } else if (e.type === "pickup" && e.drop) this.burst(sim, e);
    }
    // Falling packages: an arc from the car down to where it lies.
    for (let i = this.falls.length - 1; i >= 0; i--) {
      const a = this.falls[i], t = (sim.elapsed - a.t0) / 0.7;
      if (t >= 1 || a.item.taken) {
        this.group.remove(a.obj); // (shared crate parts: nothing to free)
        this.falls.splice(i, 1);
        continue;
      }
      const u = Math.max(0, t);
      a.obj.position.set(a.from.x + (a.to.x - a.from.x) * u, a.from.y + (a.to.y - a.from.y) * u + Math.sin(u * Math.PI) * 2.2, a.from.z + (a.to.z - a.from.z) * u);
      a.obj.rotation.set(u * 5, u * 3, 0);
    }
    // Dropped-package markers ("!" over it, a pulsing red ring), until
    // it is picked up again.
    for (const q of sim.pickups) {
      if (!q.cargo) continue;
      let m = this.marks.find((k) => k.item === q);
      const show = q.state === "dropped" && !q.taken;
      if (show && !m) {
        const obj = new THREE.Group();
        const bang = new THREE.Sprite(new THREE.SpriteMaterial({ map: badgeTexture("!", 0xe8302a), depthTest: false, transparent: true }));
        bang.scale.set(2.4, 2.4, 1);
        bang.position.y = 6.4;
        bang.renderOrder = 5;
        const ring = new THREE.Mesh(this.ringGeo, new THREE.MeshBasicMaterial({ color: 0xe8302a, transparent: true, opacity: 0.8, depthWrite: false }));
        ring.rotation.x = -Math.PI / 2;
        ring.position.y = 0.25;
        obj.add(bang, ring);
        this.group.add(obj);
        m = { item: q, obj, ring, bang };
        this.marks.push(m);
      }
      if (m) {
        m.obj.visible = show;
        if (show) {
          m.obj.position.set(q.x, q.y || 0, q.z);
          m.ring.scale.setScalar(1.6 + 0.4 * Math.sin(sim.elapsed * 7));
          m.bang.position.y = 6.4 + 0.3 * Math.sin(sim.elapsed * 4);
        }
      }
    }
    // Delivery bursts.
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const b = this.bursts[i], t = sim.elapsed - b.t0;
      if (t > 1.6) {
        this.group.remove(b.obj);
        disposeTree(b.obj);
        this.bursts.splice(i, 1);
        continue;
      }
      b.ring.scale.setScalar(1 + t * 9);
      b.ring.material.opacity = Math.max(0, 0.9 - t * 0.6);
      b.ring.position.y = 0.3 + t * 1.5;
      for (const p of b.bits) {
        p.m.position.set(p.vx * t, 1 + p.vy * t - 4.9 * t * t, p.vz * t);
        p.m.rotation.set(t * p.s, t * p.s * 0.7, 0);
      }
    }
  }
  startFall(sim, q) {
    const p = sim.player, crate = crateMesh(this.colorOf(sim, q.ship), this.letterOf(sim, q.ship));
    this.group.add(crate);
    this.falls.push({ item: q, obj: crate, t0: sim.elapsed, from: { x: p.x, y: (p.y || 0) + 2.2, z: p.z }, to: { x: q.x, y: (q.y || 0) + 0.6, z: q.z } });
    this.stats.falls++;
  }
  burst(sim, e) {
    const z = Object.values(sim.cargo.zones).find((q) => Math.hypot(q.x - e.x, q.z - e.z) < 1) || { x: e.x, z: e.z, y: 0 };
    const ship = Object.entries(sim.cargo.zones).find(([, q]) => q === z)?.[0];
    const color = ship ? this.colorOf(sim, ship) : 0xffd23a;
    const obj = new THREE.Group();
    obj.position.set(z.x, z.y || 0, z.z);
    const ring = new THREE.Mesh(this.ringGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2;
    obj.add(ring);
    const bits = [];
    const cols = [color, 0xffffff, 0xffd23a, 0x4cd9a0];
    for (let i = 0; i < 36; i++) {
      const m = new THREE.Mesh(this.confGeo, new THREE.MeshBasicMaterial({ color: cols[i % cols.length] }));
      const a = (i / 36) * Math.PI * 2, sp = 4 + (i % 5);
      bits.push({ m, vx: Math.cos(a) * sp, vz: Math.sin(a) * sp, vy: 7 + (i % 4) * 1.5, s: 6 + (i % 7) });
      obj.add(m);
    }
    this.group.add(obj);
    this.bursts.push({ obj, ring, bits, t0: sim.elapsed });
    this.stats.bursts++;
  }
  reset() {
    this.clearRun();
    this.runKey = null;
    if (this.carried) this.carried.visible = false;
  }
}
