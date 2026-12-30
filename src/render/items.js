import * as THREE from "three";
import { look } from "./view-test.js";
import { shieldActive, ITEMS } from "../game/items.js";

// What the items look like (game/items.js does what they do):
//   REPAIR  a green ring rising round the car, bright sparks going up
//   SHIELD  a translucent blue bubble round the car while it lasts; it
//           flickers in its last second and pops when it ends
//   CLEAR   a shockwave ring racing out to the clear radius; each swept
//           piece of debris slides outward, sinks and fades in a puff of
//           dust (the real pieces are already gone from the game)
// A few small pools made once; nothing is created while driving. Timing
// runs on the game clock, so a paused game freezes the effects.
const GHOSTS = 24, PUFFS = 36, SPARKS = 14;
const UP = new THREE.Vector3(0, 1, 0);

export class ItemEffects {
  constructor(scene) {
    this.scene = scene;
    this.axis = new THREE.Vector3();
    this.group = new THREE.Group();
    this.group.name = "item-effects";
    scene.add(this.group);
    const flatRing = new THREE.RingGeometry(0.86, 1, 48).rotateX(-Math.PI / 2);
    const fade = (color, opacity, extra = {}) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, ...extra });
    // Shield bubble (an ellipsoid round the car) and its ground rim.
    this.bubble = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 3), fade(0x6fd8ff, 0.2, { side: THREE.DoubleSide }));
    this.bubbleEdge = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), fade(0xbff0ff, 0.35, { wireframe: true }));
    this.bubbleRim = new THREE.Mesh(flatRing, fade(0x8fe4ff, 0.55));
    for (const m of [this.bubble, this.bubbleEdge, this.bubbleRim]) {
      m.visible = false;
      m.renderOrder = 5;
      this.group.add(m);
    }
    // Repair ring and CLEAR shockwave (two rings each: a bright edge and a
    // faint wide one behind it).
    this.repairRing = new THREE.Mesh(flatRing, fade(0x5dff8a, 0.8, { blending: THREE.AdditiveBlending }));
    this.wave = new THREE.Mesh(flatRing, fade(0xeaf6ff, 0.9, { blending: THREE.AdditiveBlending }));
    this.waveWide = new THREE.Mesh(new THREE.RingGeometry(0.55, 1, 48).rotateX(-Math.PI / 2), fade(0x9fd2ff, 0.35));
    for (const m of [this.repairRing, this.wave, this.waveWide]) {
      m.visible = false;
      m.renderOrder = 4;
      this.group.add(m);
    }
    const box = new THREE.BoxGeometry(1, 1, 1);
    this.ghosts = Array.from({ length: GHOSTS }, () => {
      const m = new THREE.Mesh(box, new THREE.MeshStandardMaterial({ color: 0x444444, roughness: 1, transparent: true }));
      m.visible = false;
      this.group.add(m);
      return { mesh: m, live: false };
    });
    const puff = new THREE.DodecahedronGeometry(1, 0);
    const dust = new THREE.MeshStandardMaterial({ color: 0xcfc6b4, roughness: 1, flatShading: true });
    this.puffs = Array.from({ length: PUFFS }, () => {
      const m = new THREE.Mesh(puff, dust);
      m.visible = false;
      this.group.add(m);
      return { mesh: m, live: false };
    });
    const spark = new THREE.OctahedronGeometry(0.16, 0);
    const sparkMat = new THREE.MeshBasicMaterial({ color: 0xb6ffcb });
    this.sparks = Array.from({ length: SPARKS }, () => {
      const m = new THREE.Mesh(spark, sparkMat);
      m.visible = false;
      this.group.add(m);
      return m;
    });
    this.reset();
  }
  reset() {
    this.seen = 0;
    this.repair = null;
    this.clear = null;
    this.popAt = null;
    this.wasShielded = false;
    for (const g of this.ghosts) (g.live = false), (g.mesh.visible = false);
    for (const p of this.puffs) (p.live = false), (p.mesh.visible = false);
    for (const s of this.sparks) s.visible = false;
    for (const m of [this.bubble, this.bubbleEdge, this.bubbleRim, this.repairRing, this.wave, this.waveWide]) m.visible = false;
  }
  // onClear(x, z, r): the renderer drops its own landed fragments there.
  update(sim, playerObject, onClear) {
    if (sim.eventId < this.seen) this.seen = 0; // (a new run)
    for (const e of sim.events) {
      if (e.id <= this.seen) continue;
      this.seen = e.id;
      if (e.type !== "item") continue;
      if (e.item === "repair") this.repair = { at: e.time };
      if (e.item === "clear") this.startClear(e, onClear);
    }
    const now = sim.elapsed, at = playerObject.position;
    this.updateShield(sim, now, at);
    this.updateRepair(now, at);
    this.updateClear(now);
  }
  updateShield(sim, now, at) {
    const on = shieldActive(sim);
    if (this.wasShielded && !on) this.popAt = now;
    this.wasShielded = on;
    let s = 0, alpha = 1;
    if (on) {
      const left = sim.shieldUntil - now, age = now - (sim.shieldUntil - ITEMS.shield.duration);
      s = Math.min(1, age / 0.18) * (1 + 0.03 * Math.sin(now * 9));
      // The last second: it flickers (about to go).
      if (left < 1.2) alpha = 0.45 + 0.55 * (Math.sin(now * 28) > 0 ? 1 : 0.3);
    } else if (this.popAt != null && now - this.popAt < 0.25) {
      const k = (now - this.popAt) / 0.25;
      s = 1 + k * 0.5;
      alpha = 1 - k;
    }
    const show = s > 0;
    for (const m of [this.bubble, this.bubbleEdge, this.bubbleRim]) m.visible = show;
    if (!show) return;
    s *= look.car;
    const heading = sim.player.angle || 0;
    this.bubble.position.set(at.x, at.y + 1, at.z);
    this.bubble.rotation.set(0, heading, 0);
    this.bubble.scale.set(2.3 * s, 1.75 * s, 3.1 * s);
    this.bubbleEdge.position.copy(this.bubble.position);
    this.bubbleEdge.rotation.set(0, heading + now * 0.8, 0);
    this.bubbleEdge.scale.copy(this.bubble.scale).multiplyScalar(1.01);
    this.bubbleRim.position.set(at.x, at.y + 0.12, at.z);
    this.bubbleRim.scale.setScalar(2.9 * s);
    this.bubble.material.opacity = 0.2 * alpha;
    this.bubbleEdge.material.opacity = 0.32 * alpha;
    this.bubbleRim.material.opacity = 0.55 * alpha;
  }
  updateRepair(now, at) {
    const r = this.repair, t = r ? now - r.at : Infinity;
    const on = t >= 0 && t < 0.9;
    this.repairRing.visible = on;
    this.sparks.forEach((m, i) => (m.visible = on && t < 0.8));
    if (!on) return;
    const k = t / 0.9;
    this.repairRing.position.set(at.x, at.y + 0.2 + k * 2.4, at.z);
    this.repairRing.scale.setScalar(2.2 + k * 1.2);
    this.repairRing.material.opacity = 0.85 * (1 - k);
    this.sparks.forEach((m, i) => {
      const a = (i / SPARKS) * Math.PI * 2 + t * 3, rad = 1.6 + 0.4 * Math.sin(i * 1.7);
      m.position.set(at.x + Math.cos(a) * rad, at.y + 0.5 + t * (3 + (i % 3)), at.z + Math.sin(a) * rad);
      m.rotation.y = t * 8 + i;
      m.scale.setScalar(1 - t / 0.8);
    });
  }
  startClear(e, onClear) {
    this.clear = { at: e.time, x: e.x, z: e.z, y: e.y || 0, r: e.radius || 15 };
    onClear?.(e.x, e.z, e.radius || 15);
    let g = 0, p = 0;
    // Police (and the boss) shoved out by the same ring: a burst of dust
    // on the side the wave hits, the moment it gets there (sim: clear.js
    // clearShove), trailing out with the slide.
    for (const s of e.shoved || []) {
      for (let k = 0; k < 3 && p < PUFFS; k++) {
        const pf = this.puffs[p++];
        const side = (k - 1) * 1.1;
        Object.assign(pf, { live: true, at: s.at + k * 0.04, x: s.x - s.ux * 1.2 - s.uz * side, y: s.y || 0, z: s.z - s.uz * 1.2 + s.ux * side, ux: s.ux, uz: s.uz, size: s.kind === "boss" ? 1.8 : 1.35 });
      }
    }
    for (const d of e.cleared || []) {
      const dx = d.x - e.x, dz = d.z - e.z, l = Math.hypot(dx, dz) || 1;
      const delay = (l / (e.radius || 15)) * 0.32; // (when the wave gets there)
      if (g < GHOSTS) {
        const gh = this.ghosts[g++];
        Object.assign(gh, { live: true, at: e.time + delay, x: d.x, y: d.y || 0, z: d.z, ux: dx / l, uz: dz / l, angle: d.angle || 0, w: d.w, d: d.d, h: d.kind === "rubble" ? 0.9 : d.kind === "prop" ? 0.5 : 1.3 });
        gh.mesh.material.color.setHex(d.color ?? 0x444444);
        gh.mesh.material.opacity = 1;
        gh.mesh.visible = false;
      }
      for (let k = 0; k < 2 && p < PUFFS; k++) {
        const pf = this.puffs[p++];
        const a = Math.random() * Math.PI * 2;
        Object.assign(pf, { live: true, at: e.time + delay, x: d.x + Math.cos(a) * 0.8, y: d.y || 0, z: d.z + Math.sin(a) * 0.8, ux: dx / l, uz: dz / l, size: 0.9 + Math.random() * 0.7 });
      }
    }
    for (; g < GHOSTS; g++) (this.ghosts[g].live = false), (this.ghosts[g].mesh.visible = false);
    for (; p < PUFFS; p++) (this.puffs[p].live = false), (this.puffs[p].mesh.visible = false);
  }
  updateClear(now) {
    const c = this.clear, t = c ? now - c.at : Infinity;
    const waveOn = t >= 0 && t < 0.55;
    this.wave.visible = this.waveWide.visible = waveOn;
    if (waveOn) {
      const k = t / 0.55, r = 1 + (c.r - 1) * (1 - (1 - k) * (1 - k));
      this.wave.position.set(c.x, c.y + 0.25, c.z);
      this.wave.scale.setScalar(r);
      this.wave.material.opacity = 0.95 * (1 - k * k);
      this.waveWide.position.set(c.x, c.y + 0.18, c.z);
      this.waveWide.scale.setScalar(r * 0.97);
      this.waveWide.material.opacity = 0.35 * (1 - k);
    }
    for (const g of this.ghosts) {
      if (!g.live) continue;
      const k = (now - g.at) / 0.85;
      if (k < 0) continue;
      if (k >= 1) {
        g.live = false;
        g.mesh.visible = false;
        continue;
      }
      const push = 4.5 * (1 - (1 - k) * (1 - k));
      g.mesh.visible = true;
      g.mesh.position.set(g.x + g.ux * push, g.y + g.h / 2 + Math.sin(k * Math.PI) * 0.6 - k * k * g.h, g.z + g.uz * push);
      g.mesh.quaternion.setFromAxisAngle(UP, g.angle);
      g.mesh.rotateOnAxis(this.axis.set(g.uz, 0, -g.ux), -k * 0.6);
      const s = 1 - 0.45 * k;
      g.mesh.scale.set(g.w * s, g.h * s, g.d * s);
      g.mesh.material.opacity = 1 - k;
    }
    for (const p of this.puffs) {
      if (!p.live) continue;
      const k = (now - p.at) / 0.9;
      if (k < 0) continue;
      if (k >= 1) {
        p.live = false;
        p.mesh.visible = false;
        continue;
      }
      p.mesh.visible = true;
      p.mesh.position.set(p.x + p.ux * 3 * k, p.y + 0.5 + k * 1.6, p.z + p.uz * 3 * k);
      p.mesh.scale.setScalar(p.size * Math.sin(Math.PI * Math.min(1, k * 1.2)) + 0.01);
    }
  }
  dispose() {
    this.scene.remove(this.group);
    this.group.traverse((o) => {
      o.geometry?.dispose();
      o.material?.dispose();
    });
  }
}
