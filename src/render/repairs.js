// Repair toolboxes (game/repairs.js) and the player car's damage effects.
//
// Toolbox: a red cartoon toolbox with a handle and a white wrench badge on
// both sides, floating and turning; picked up (magnetic, game/magnet.js):
// it flies to the car in MAGNET.pull s - lifting, spinning faster and
// shrinking into it - then pops with green sparks at the car (and a rising
// chime, sound.js). No reach circle is drawn round the car.
// Damage warning (by durability, every car and mode): under 50 % now and
// then a light puff from the bonnet; 30 % and below steady darker smoke and
// an HP bar over the car (hp-plate.js, the boss bar's); 15 % and below
// thick dark smoke and the bar flashing (sound.js adds a warning beep);
// 10-1 % flames too. Repaired above a tier, its effects go. Looks only:
// the car drives the same.
// The smoke drifts back from the car (away from the road ahead) and stays
// thin enough to see the car through. Pooled instanced meshes.
import * as THREE from "three";
import { look } from "./view-test.js";
import { pieceGeometry, B } from "../preview/locations/parts.js";
import { MAGNET } from "../game/magnet.js";
import { HpPlate } from "./hp-plate.js";

// Durability tiers (%) of the damage warning.
export const HP_WARN = Object.freeze({ smoke: 50, bar: 30, critical: 15, fire: 10 });

function toolbox(g) {
  B(g, 0.95, 0.5, 0.48, 0xd62f2a, 0, -0.25, 0);
  B(g, 0.97, 0.12, 0.5, 0x9e2420, 0, 0.22, 0);
  B(g, 0.08, 0.22, 0.08, 0x8a8d94, -0.28, 0.32, 0);
  B(g, 0.08, 0.22, 0.08, 0x8a8d94, 0.28, 0.32, 0);
  B(g, 0.64, 0.08, 0.1, 0x8a8d94, 0, 0.52, 0);
  B(g, 0.16, 0.1, 0.52, 0xf5c01a, 0, -0.02, 0); // latch
  for (const s of [-1, 1]) {
    B(g, 0.5, 0.3, 0.02, 0xf4f4f0, 0, -0.2, s * 0.25);
    const w = B(g, 0.36, 0.07, 0.03, 0x2a292e, 0, -0.09, s * 0.26);
    w.rotation.z = 0.7;
    const h = B(g, 0.12, 0.12, 0.03, 0x2a292e, 0.13, -0.02, s * 0.26);
    h.rotation.z = 0.7;
  }
}

export class RepairRenderer {
  constructor(scene) {
    // (The same size as the DESTROYER's bar: world-sized, 6 m wide.)
    this.hpBar = new HpPlate(scene, { width: 6, label: "HP", segments: 10, order: 41 });
    this.hpBar.sprite.center.set(0.5, 0);
    this.box = new THREE.InstancedMesh(pieceGeometry(toolbox), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, flatShading: true, emissive: 0x220000, emissiveIntensity: 0.4 }), 12);
    this.box.frustumCulled = false;
    this.box.count = 0;
    this.box.castShadow = true;
    scene.add(this.box);
    this.ring = new THREE.InstancedMesh(new THREE.RingGeometry(0.9, 1.15, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x4cd964, transparent: true, opacity: 0.55, depthWrite: false }), 12);
    this.ring.frustumCulled = false;
    this.ring.count = 0;
    scene.add(this.ring);
    this.parts = new THREE.InstancedMesh(new THREE.BoxGeometry(0.3, 0.3, 0.3), new THREE.MeshBasicMaterial({ toneMapped: false }), 120);
    this.parts.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(360), 3);
    this.parts.frustumCulled = false;
    this.parts.count = 0;
    scene.add(this.parts);
    // Player damage: smoke puffs and flame cones.
    this.smoke = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.5, 0), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.5, depthWrite: false }), 24);
    this.smoke.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(72), 3);
    this.smoke.frustumCulled = false;
    this.smoke.count = 0;
    scene.add(this.smoke);
    const fg = new THREE.ConeGeometry(0.32, 1.0, 6);
    fg.translate(0, 0.5, 0);
    this.flames = new THREE.InstancedMesh(fg, new THREE.MeshBasicMaterial({ color: 0xff7a1a, transparent: true, opacity: 0.9, toneMapped: false, depthWrite: false }), 3);
    this.flames.frustumCulled = false;
    this.flames.count = 0;
    scene.add(this.flames);
    this.m = new THREE.Matrix4();
    this.q = new THREE.Quaternion();
    this.v = new THREE.Vector3();
    this.s = new THREE.Vector3();
    this.c = new THREE.Color();
    this.reset();
  }
  reset() {
    this.list = [];
    this.puffs = [];
    this.seen = new WeakSet();
    this.nextPuff = 0;
    this.run = null;
  }
  update(sim, dt) {
    if (sim.runNumber !== this.run) {
      this.reset();
      this.run = sim.runNumber;
    }
    const now = sim.elapsed, p = sim.player;
    // Toolboxes.
    let n = 0;
    for (const r of sim.repairs || []) {
      if (r.taken) {
        // (Flying in: from where it stood to the car, on a little arc.)
        const t = r.pull ? (now - r.pull.at) / MAGNET.pull : 1;
        if (t < 0 || t >= 1) continue;
        const e = t * t * (3 - 2 * t), py = (p.y || 0) + 1.1;
        const x = r.pull.x + (p.x - r.pull.x) * e, z = r.pull.z + (p.z - r.pull.z) * e;
        const y = r.y + 0.6 + (py - r.y - 0.6) * e + Math.sin(Math.PI * t) * 1.4;
        this.q.setFromAxisAngle(this.v.set(0, 1, 0), now * 9 + r.id);
        this.m.compose(this.v.set(x, y, z), this.q, this.s.setScalar(2.1 * (1 - 0.55 * e)));
        this.box.setMatrixAt(n, this.m);
        this.m.compose(this.v.set(x, -50, z), this.q.identity(), this.s.setScalar(0.001));
        this.ring.setMatrixAt(n++, this.m);
        continue;
      }
      this.q.setFromAxisAngle(this.v.set(0, 1, 0), now * 1.6 + r.id);
      this.m.compose(this.v.set(r.x, r.y + Math.sin(now * 2 + r.id) * 0.25 + 0.6, r.z), this.q, this.s.setScalar(2.1));
      this.box.setMatrixAt(n, this.m);
      const k = 1 + 0.15 * Math.sin(now * 3 + r.id);
      this.m.compose(this.v.set(r.x, 0.08, r.z), this.q.identity(), this.s.set(1.6 * k, 1, 1.6 * k));
      this.ring.setMatrixAt(n++, this.m);
    }
    this.box.count = this.ring.count = n;
    this.box.visible = this.ring.visible = n > 0;
    this.box.instanceMatrix.needsUpdate = this.ring.instanceMatrix.needsUpdate = true;
    for (const f of sim.repairFx || []) {
      if (this.seen.has(f)) continue;
      // (The sparks once the toolbox reaches the car.)
      if (f.from && now - f.time < MAGNET.pull) continue;
      this.seen.add(f);
      const bx = f.from ? p.x : f.x, bz = f.from ? p.z : f.z, by = (f.from ? p.y || 0 : 0) + 1.2;
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2;
        this.list.push({ x: bx, y: by, z: bz, vx: Math.cos(a) * 4.5, vy: 4 + (i % 3), vz: Math.sin(a) * 4.5, life: 0.9, color: i % 2 ? 0x4cd964 : 0xffffff });
      }
    }
    // Damage smoke and flames from the bonnet.
    const hp = sim.health ?? 100, W = HP_WARN;
    // The HP bar over the car (30 % and below; flashing from 15 %).
    const showBar = !sim.result && sim.started && hp <= W.bar && hp > 0;
    this.hpBar.visible = showBar;
    if (showBar) {
      const crit = hp <= W.critical, blink = crit && Math.floor(now * 4) % 2 === 0;
      this.hpBar.draw({ k: hp / 100, color: crit ? "#ff2a2a" : "#ff9a1a", value: `${Math.ceil(hp)}%`, labelColor: crit ? "#ff5a4a" : "#ffd23a", dim: blink });
      this.hpBar.at(p.x, (p.y || 0) + 2.4 + ((sim.vehicleScale || 1) * look.car - 1) * 2 + (sim.vehicle?.stats.climbs ? 0.6 : 0), p.z);
    }
    if (!sim.result && hp < W.smoke) {
      const rate = hp > W.bar ? 0.7 : hp > W.critical ? 0.2 : 0.08;
      if (now >= this.nextPuff || now < this.nextPuff - 2) {
        this.nextPuff = now + rate * (0.7 + Math.random() * 0.6);
        const fx = -Math.sin(p.angle), fz = -Math.cos(p.angle);
        this.puffs.push({ x: p.x + fx * 1.2, y: (p.y || 0) + 1.2, z: p.z + fz * 1.2, vx: -(p.vx || 0) * 0.45, vz: -(p.vz || 0) * 0.45, born: now, dark: hp <= W.critical ? 0x26262a : hp <= W.bar ? 0x55585c : 0xa8acb0, size: hp <= W.critical ? 2.5 : hp <= W.bar ? 1.9 : 1.4 });
        if (this.puffs.length > 24) this.puffs.shift();
      }
    }
    let ns = 0;
    this.puffs = this.puffs.filter((q) => now - q.born < 1.6);
    for (const q of this.puffs) {
      const a = (now - q.born) / 1.6;
      q.x += q.vx * dt;
      q.z += q.vz * dt;
      q.y += 1.6 * dt;
      this.m.compose(this.v.set(q.x, q.y, q.z), this.q.identity(), this.s.setScalar(q.size * (0.5 + a)));
      this.smoke.setMatrixAt(ns, this.m);
      this.smoke.setColorAt(ns++, this.c.setHex(q.dark));
    }
    this.smoke.count = ns;
    this.smoke.visible = ns > 0;
    this.smoke.instanceMatrix.needsUpdate = true;
    if (this.smoke.instanceColor) this.smoke.instanceColor.needsUpdate = true;
    let nf = 0;
    if (!sim.result && hp <= W.fire && hp > 0) {
      const fx = -Math.sin(p.angle), fz = -Math.cos(p.angle), rx = Math.cos(p.angle), rz = -Math.sin(p.angle);
      for (const [lx, lz] of [[0, 1.15], [0.35, 0.9], [-0.35, 0.95]]) {
        const f = 0.75 + 0.25 * Math.sin(now * 19 + lx * 7);
        this.m.compose(this.v.set(p.x + fx * lz + rx * lx, (p.y || 0) + 0.95, p.z + fz * lz + rz * lx), this.q.identity(), this.s.set(1.6, f * 2.0, 1.6));
        this.flames.setMatrixAt(nf++, this.m);
      }
    }
    this.flames.count = nf;
    this.flames.visible = nf > 0;
    this.flames.instanceMatrix.needsUpdate = true;
    // Pickup sparks.
    let np = 0;
    this.list = this.list.filter((q) => (q.life -= dt) > 0);
    for (const q of this.list) {
      q.vy -= 6 * dt;
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      q.z += q.vz * dt;
      this.m.compose(this.v.set(q.x, q.y, q.z), this.q.identity(), this.s.setScalar(Math.min(1, q.life * 2)));
      this.parts.setMatrixAt(np, this.m);
      this.parts.setColorAt(np++, this.c.setHex(q.color));
    }
    this.parts.count = np;
    this.parts.visible = np > 0;
    this.parts.instanceMatrix.needsUpdate = true;
    if (this.parts.instanceColor) this.parts.instanceColor.needsUpdate = true;
  }
}
