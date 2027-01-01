// TARGET HUNT / CHAOS: the target vehicle on screen. A heavy long-nose
// road tractor (cartoon.js semiTruck) with a TARGET plate and a
// three-segment durability bar over it (hp-plate.js, shared with the
// boss), a pulsing red marker above it and a ring on the road so it stays easy
// to spot in a busy street, smoke that thickens as its durability drops,
// a flash on every hit, and the takedown: it flips and lands on its roof
// (the persistent burning wreck is drawn by WreckRenderer). Also gives the
// on-screen arrow when the target is off screen (like the parcels).
import * as THREE from "three";
import { look, sizeVehicle } from "./view-test.js";
import { semiTruck, containerTrailer } from "./cartoon.js";
import { HpPlate } from "./hp-plate.js";
import { wreckPose, WRECK_LIFT } from "./wrecks.js";
import { CONFIG } from "../game/config.js";

export class TargetRenderer {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.visible = false;
    scene.add(this.group);
    this.car = semiTruck();
    this.group.add(this.car);
    // CHAOS mission truck: its container trailer (own pose: game/target.js
    // updateTrailer), shown only when the target has one.
    this.trailerRoot = new THREE.Group();
    this.trailerRoot.visible = false;
    scene.add(this.trailerRoot);
    this.trailer = containerTrailer();
    this.trailerRoot.add(this.trailer);
    // TARGET plate: the name and three segments (one per valid hit in a
    // CHAOS mission; the health share elsewhere).
    // (The same size as the DESTROYER's bar: world-sized, 6 m wide.)
    this.plate = new HpPlate(scene, { width: 6, label: "TARGET", segments: 3 });
    this.plate.sprite.center.set(0.5, 0);
    // Marker: an inverted pyramid bobbing over the roof, and a road ring.
    const markMat = new THREE.MeshBasicMaterial({ color: 0xff3048 });
    this.marker = new THREE.Mesh(new THREE.ConeGeometry(0.75, 1.3, 4), markMat);
    this.marker.rotation.x = Math.PI;
    this.group.add(this.marker);
    this.ring = new THREE.Mesh(
      new THREE.RingGeometry(2.6, 3.2, 28),
      new THREE.MeshBasicMaterial({ color: 0xff3048, transparent: true, opacity: 0.55, depthWrite: false }),
    );
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.position.y = 0.16;
    this.group.add(this.ring);
    // Damage smoke and hit sparks (small fixed pools).
    const puff = new THREE.IcosahedronGeometry(1, 0);
    this.smokeMat = new THREE.MeshLambertMaterial({ color: 0x5a575c, flatShading: true });
    this.smoke = Array.from({ length: 10 }, (_, i) => {
      const m = new THREE.Mesh(puff, this.smokeMat);
      m.visible = false;
      scene.add(m);
      return { m, phase: i / 10 };
    });
    this.flash = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1, 0),
      new THREE.MeshBasicMaterial({ color: 0xfff1a0, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    this.flash.visible = false;
    scene.add(this.flash);
    this.lastEvent = 0;
    this.flashAt = -9;
    this.shake = 0;
    this.point = new THREE.Vector3();
    this.view = null;
  }
  // The material pass (pbr.js): the van in its detailed build (see-through
  // glass, interior, paint), or back to the flat one.
  setGfx(gfx) {
    const want = gfx?.on ? gfx : null;
    if (want === (this.gfx || null)) return;
    this.gfx = want;
    this.rebuild();
  }
  // The new look (fleet/fleet.js), or null.
  setFleet(fleet) {
    this.fleet = fleet;
    this.rebuild();
  }
  rebuild() {
    const want = this.gfx, old = this.car;
    this.car = this.fleet ? this.fleet.target("target") : want ? want.model(semiTruck) : semiTruck();
    this.car.position.copy(old.position);
    this.car.rotation.copy(old.rotation);
    this.car.visible = old.visible;
    this.group.remove(old);
    this.group.add(this.car);
    const oldT = this.trailer;
    this.trailer = this.fleet ? this.fleet.target("trailer") : want ? want.model(containerTrailer) : containerTrailer();
    this.trailer.position.copy(oldT.position);
    this.trailer.rotation.copy(oldT.rotation);
    this.trailerRoot.remove(oldT);
    this.trailerRoot.add(this.trailer);
  }
  reset() {
    this.group.visible = false;
    this.trailerRoot.visible = false;
    this.lastEvent = 0;
    this.flashAt = -9;
    for (const s of this.smoke) s.m.visible = false;
    this.flash.visible = false;
    this.plate.visible = false;
    this.view = null;
  }
  // The trailer on its own pose; on the takedown it flips with the cab
  // (the same crash pose, lifted for its height), then WreckRenderer's
  // trailer wreck takes over.
  drawTrailer(t, now, wrecked) {
    const tr = t.trailer;
    this.trailerRoot.visible = !!tr;
    if (!tr) return;
    // (Drawn bigger: further back too, so it does not sink into the cab.)
    const k = wrecked ? 1 : look.car;
    this.trailerRoot.position.set(t.x + (tr.x - t.x) * k, tr.y || t.y || 0, t.z + (tr.z - t.z) * k);
    this.trailerRoot.scale.setScalar(look.car);
    const m = this.trailer;
    if (wrecked) {
      const age = now - t.wreckedAt;
      const pose = wreckPose(age);
      // (Container top 3.05 m: on its roof it rests that high.)
      m.position.y = pose.y * (3.05 / WRECK_LIFT);
      m.rotation.set(pose.pitch, tr.angle, pose.roll);
      m.visible = age < CONFIG.wreckSeconds;
    } else {
      const sway = this.shake * Math.sin(now * 60 + 1) * 0.05;
      m.position.y = 0;
      m.rotation.set(0, tr.angle, sway);
      m.visible = true;
    }
  }
  update(sim, camera, kick) {
    const t = sim.target;
    if (!t) {
      if (this.group.visible) this.reset();
      return;
    }
    const now = sim.elapsed;
    // New hits: a flash at the contact point, the car shakes, the camera
    // gets a kick that follows how hard it was.
    for (const e of sim.events) {
      if (e.id <= this.lastEvent || e.type !== "targetHit") continue;
      this.lastEvent = e.id;
      this.flashAt = now;
      this.flash.position.set(e.x, 1.1, e.z);
      this.flashSize = 1.2 + Math.min(2.4, e.strength * 0.14);
      this.shake = Math.min(1, e.strength / 14);
      kick?.(Math.min(0.5, 0.1 + e.strength / 40));
    }
    const ft = now - this.flashAt;
    this.flash.visible = ft < 0.18;
    if (this.flash.visible) {
      this.flash.scale.setScalar(this.flashSize * (0.6 + ft * 4));
      this.flash.material.opacity = 1 - ft / 0.18;
    }
    this.shake *= 0.85;
    this.group.visible = true;
    this.group.position.set(t.x, t.y || 0, t.z);
    const wrecked = t.state === "wrecked";
    sizeVehicle(this.car);
    this.drawTrailer(t, now, wrecked);
    if (wrecked) {
      // Crash: thrown up, flipped onto its roof (then WreckRenderer's wreck
      // takes over in the same pose).
      const age = now - t.wreckedAt;
      const pose = wreckPose(age);
      this.car.position.y = pose.y * look.car;
      this.car.rotation.set(pose.pitch, t.angle, pose.roll);
      this.car.visible = age < CONFIG.wreckSeconds;
      this.marker.visible = this.ring.visible = false;
      this.plate.visible = false;
    } else {
      const sway = this.shake * Math.sin(now * 60) * 0.08;
      this.car.position.y = 0;
      this.car.rotation.set(0, t.angle + sway, sway * 0.6);
      this.car.visible = true;
      // (The TARGET plate is its marker now; the road ring stays.)
      this.ring.visible = true;
      this.marker.visible = false;
      this.marker.position.y = 4.6 + 0.25 * Math.sin(now * 4);
      this.marker.rotation.y = now * 2.2;
      // The plate: segments left, flashing for a moment after a hit.
      const segs = t.segments || 3;
      const k = t.segments ? t.hitPoints / t.segments : Math.max(0, t.health / 100);
      const left = Math.ceil(k * segs - 1e-6);
      const hitFlash = ft < 0.6 && Math.floor(ft * 10) % 2 === 0;
      this.plate.visible = true;
      this.plate.draw({ k, color: left >= 3 ? "#ffd23a" : left === 2 ? "#ff8a1a" : "#ff3a2a", value: t.segments ? `${t.hitPoints}/${t.segments}` : "", dim: hitFlash });
      this.plate.at(t.x, (t.y || 0) + 3.6 * look.car, t.z);
      const pulse = 1 + 0.1 * Math.sin(now * 6);
      this.ring.scale.setScalar(pulse);
    }
    // Smoke from the bonnet as it gets damaged (grey, then black).
    // (CHAOS truck: from the second valid hit, black.)
    const damage = t.segments ? (t.hitPoints <= t.segments - 2 ? 0.9 : 0) : 1 - t.health / 100;
    const n = wrecked ? 0 : Math.round(Math.max(0, damage - 0.25) * 13);
    this.smokeMat.color.setHex(damage > 0.7 ? 0x2a282c : 0x6a676c);
    const fx = -Math.sin(t.angle), fz = -Math.cos(t.angle);
    this.smoke.forEach((s, i) => {
      s.m.visible = i < n;
      if (!s.m.visible) return;
      const ph = (now * 0.9 + s.phase) % 1;
      s.m.position.set(t.x + fx * 1.6 + ph * 1.2, 1.6 + ph * 3.2, t.z + fz * 1.6 + ph * 0.6);
      s.m.scale.setScalar((0.25 + ph * 0.9) * (1 - ph * 0.6));
    });
    // Arrow to the target when it is off screen (or far).
    if (!sim.started || sim.result || wrecked) {
      this.view = null;
      return;
    }
    this.point.set(t.x, 1, t.z).project(camera);
    const onScreen = Math.abs(this.point.x) < 0.85 && Math.abs(this.point.y) < 0.85 && this.point.z < 1;
    const p = sim.player;
    const distance = Math.hypot(t.x - p.x, t.z - p.z);
    if (onScreen && distance < 70) {
      this.view = null;
      return;
    }
    // Screen-space direction (behind the camera: flip).
    let x = this.point.x, y = this.point.y;
    if (this.point.z > 1) {
      x = -x;
      y = -y;
    }
    this.view = { angle: (Math.atan2(x, y) * 180) / Math.PI, distance, name: "TARGET" };
  }
}
