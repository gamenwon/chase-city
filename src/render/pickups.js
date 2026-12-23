// V2.0 collect-mission items: a parcel with a soft light column so it reads
// from the chase camera, and the on-screen arrow to the nearest one.
import * as THREE from "three";
import { crateMesh, badgeTexture } from "./cargo-fx.js";

const MAX = 16; // (CARGO RUN: 6 crates, the drop zone, 6 delivered)

export class PickupRenderer {
  constructor(scene) {
    this.group = new THREE.Group();
    scene.add(this.group);
    const box = new THREE.BoxGeometry(1.4, 1.1, 1.4);
    const tape = new THREE.BoxGeometry(1.45, 0.18, 1.45);
    const beam = new THREE.CylinderGeometry(1.6, 1.6, 9, 16, 1, true);
    const ring = new THREE.RingGeometry(2.4, 3.1, 32);
    const boxMat = new THREE.MeshStandardMaterial({
      color: 0xf4b26b,
      roughness: 0.8,
    });
    const tapeMat = new THREE.MeshStandardMaterial({ color: 0xfff1cf });
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xffe08a,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xfff3b0,
      transparent: true,
      opacity: 0.75,
      depthWrite: false,
    });
    this.items = Array.from({ length: MAX }, () => {
      const g = new THREE.Group();
      const parcel = new THREE.Mesh(box, boxMat);
      parcel.position.y = 1.2;
      parcel.castShadow = true;
      parcel.add(new THREE.Mesh(tape, tapeMat));
      const b = new THREE.Mesh(beam, beamMat);
      b.position.y = 4.5;
      const r = new THREE.Mesh(ring, ringMat);
      r.rotation.x = -Math.PI / 2;
      r.position.y = 0.2;
      g.add(parcel, b, r);
      g.userData = { parcel, ring: r, beam: b };
      g.visible = false;
      this.group.add(g);
      return g;
    });
    // (CARGO RUN: a package and its ship's zone in the ship's colour.)
    this.boxMat = boxMat;
    this.ringMat = ringMat;
    this.tints = new Map();
    this.point = new THREE.Vector3();
    this.heroPoint = new THREE.Vector3();
    this.view = null;
  }
  update(sim, camera) {
    const list = sim.pickups || [];
    this.items.forEach((g, i) => {
      const item = list[i];
      // (Training: a parcel waiting its turn is not shown yet.)
      // (CHAOS MODE's delivery crate: render/mission-objects.js.)
      g.visible = !!item && !item.taken && !item.locked && !item.chaosCargo;
      if (!g.visible) return;
      // (y: an item up on a ship's deck. CARGO RUN: the drop zone is a
      // big ring and light, no parcel; a delivered crate sits still.)
      g.position.set(item.x, item.y || 0, item.z);
      const u = g.userData;
      const dest = item.ship ? sim.cargo?.dests?.[item.ship] : null;
      const tint = item.tint ?? dest?.color ?? (item.ship ? (item.ship === sim.cargo?.shipIds?.[1] ? 0x4f9be8 : 0xf08a3c) : null);
      u.parcel.material = tint == null ? this.boxMat : this.tinted(tint).box;
      u.ring.material = tint == null || !item.drop ? this.ringMat : this.tinted(tint).ring;
      // (CARGO RUN, environment pass: a package is a shipping crate in its
      // ship's colour with the ship's letter on every side and a letter
      // badge floating over it - nothing like the town's own crates.)
      const letter = item.cargo || item.delivered ? dest?.letter ?? (item.ship === sim.cargo?.shipIds?.[1] ? "B" : "A") : null;
      if (u.crate && u.crateKey !== `${letter}|${tint}`) {
        g.remove(u.crate, u.badge);
        u.crate = u.badge = null;
      }
      if (letter && !u.crate) {
        u.crate = crateMesh(tint, letter);
        u.badge = new THREE.Sprite(new THREE.SpriteMaterial({ map: badgeTexture(letter, tint), depthTest: false, transparent: true }));
        u.badge.scale.set(2.2, 2.2, 1);
        u.badge.renderOrder = 4;
        u.crateKey = `${letter}|${tint}`;
        g.add(u.crate, u.badge);
      }
      if (u.crate) {
        u.crate.visible = !item.drop;
        u.badge.visible = !item.drop && !item.delivered;
      }
      u.parcel.visible = !item.drop && !u.crate;
      u.beam.visible = !item.delivered;
      u.ring.visible = !item.delivered;
      if (item.delivered) {
        u.parcel.rotation.y = 0;
        u.parcel.position.y = 0.6;
        if (u.crate) u.crate.position.set(0, 0.56, 0), u.crate.rotation.set(0, 0, 0);
        return;
      }
      u.parcel.rotation.y = sim.elapsed * 1.6 + i;
      u.parcel.position.y = 1.2 + 0.25 * Math.sin(sim.elapsed * 3 + i);
      if (u.crate) {
        u.crate.rotation.y = sim.elapsed * 1.2 + i;
        u.crate.position.y = 1.0 + 0.2 * Math.sin(sim.elapsed * 3 + i);
        u.badge.position.y = 4.6 + 0.25 * Math.sin(sim.elapsed * 2.4 + i);
      }
      u.ring.scale.setScalar((item.drop ? 2 : 1) * (1 + 0.08 * Math.sin(sim.elapsed * 4 + i)));
    });
    // Arrow to the nearest parcel still out there (or where the mission
    // says: training coins, the next coin of the route).
    const p = sim.player;
    let best = sim.mission?.definition.guide?.(sim) || null;
    // (only: the mission's target is the one to go to, e.g. CARGO RUN's
    // drop zone with a full car; no nearer crate takes the arrow.)
    // (CHAOS MODE: only the mission's own target, nothing between missions.)
    if (!best?.only && !sim.chaosRun) for (const item of list)
      if (
        !item.taken &&
        !item.locked &&
        !item.delivered &&
        (!best ||
          Math.hypot(item.x - p.x, item.z - p.z) <
            Math.hypot(best.x - p.x, best.z - p.z))
      )
        best = item;
    if (!best || !sim.started || sim.result) {
      this.view = null;
      return;
    }
    // (CHAOS HIDDEN OBJECT: no direction, no distance - "?" and a hint.)
    if (best.hidden) {
      this.view = { hidden: true, name: best.name, hint: best.hint || "" };
      return;
    }
    this.point.set(best.x, 1, best.z).project(camera);
    this.heroPoint.set(p.x, 1, p.z).project(camera);
    let dx = this.point.x - this.heroPoint.x,
      dy = this.point.y - this.heroPoint.y;
    if (this.point.z > 1) {
      dx = -dx;
      dy = -dy;
    }
    this.view = {
      angle: (Math.atan2(dx, dy) * 180) / Math.PI,
      distance: Math.hypot(best.x - p.x, best.z - p.z),
      name: best.name || "택배",
      // (CARGO RUN: the arrow in the colour of where it points - a
      // package's ship, the ship's zone, green for the way out.)
      color: best.tint ?? best.color ?? null,
    };
  }
  tinted(color) {
    let t = this.tints.get(color);
    if (!t) {
      t = { box: new THREE.MeshStandardMaterial({ color, roughness: 0.7 }), ring: new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, depthWrite: false }) };
      this.tints.set(color, t);
    }
    return t;
  }
  reset() {
    this.view = null;
    for (const g of this.items) g.visible = false;
  }
}
