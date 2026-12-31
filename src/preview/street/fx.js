// Crash and collapse effects of the test look: bricks and beams that fly
// and stay, soft dust, hot sparks, one flash of light. Everything in four
// instanced meshes with fixed budgets.
import * as THREE from "three";

const soft = () => {
  const c = Object.assign(document.createElement("canvas"), { width: 64, height: 64 }), g = c.getContext("2d");
  let s = 3;
  const R = () => ((s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0) / 4294967296);
  for (let i = 0; i < 22; i++) { const a = R() * 6.3, d = R() * 15, x = 32 + Math.cos(a) * d, y = 32 + Math.sin(a) * d, r = 7 + R() * 9, q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, "rgba(255,255,255,.34)"), q.addColorStop(1, "rgba(255,255,255,0)"), (g.fillStyle = q), g.fillRect(0, 0, 64, 64); }
  return new THREE.CanvasTexture(c);
};
// (Dice of its own: the game's must fall the same in every look.)
let seed = 4711;
const dice = () => ((seed = (Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0) / 4294967296);
const RUBBLE = [0xb8452f, 0x9c3a2a, 0xa39b90, 0x8c3326, 0xe9dfcd, 0x3a3a44, 0xb8452f];
export class StreetFx {
  constructor(view) {
    this.view = view, (this.on = false), (this.budget = 1), (this.seen = 0), (this.speed = [0, 0]);
    const inst = (g, m, n) => { const q = new THREE.InstancedMesh(g, m, n); (q.frustumCulled = false), (q.count = 0), (q.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3)), view.scene.add(q); return q; };
    this.bits = inst(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.9 }), 420);
    this.bits.castShadow = this.bits.receiveShadow = true;
    this.dust = inst(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: soft(), transparent: true, depthWrite: false }), 200);
    this.dust.material.userData.sign = false;
    this.alpha = new THREE.InstancedBufferAttribute(new Float32Array(200), 1);
    this.dust.geometry.setAttribute("aAlpha", this.alpha);
    this.dust.material.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute float aAlpha;\nvarying float vA;").replace("#include <begin_vertex>", "#include <begin_vertex>\n  vA = aAlpha;");
      s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vA;").replace("#include <opaque_fragment>", "diffuseColor.a *= vA;\n#include <opaque_fragment>");
    };
    this.dust.renderOrder = 6;
    this.sparks = inst(new THREE.BoxGeometry(0.05, 0.05, 1), new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }), 260);
    this.sparks.renderOrder = 7;
    this.light = null; // (made only when the preset has it)
    this.flash = 0;
    this.live = { bits: [], dust: [], sparks: [] }, (this.lying = 0);
    this.o = new THREE.Object3D(), (this.c = new THREE.Color()), (this.v = new THREE.Vector3());
  }
  reset() {
    this.live = { bits: [], dust: [], sparks: [] }, (this.lying = 0), (this.seen = 0), (this.flash = 0);
    for (const m of [this.bits, this.dust, this.sparks]) m.count = 0;
  }
  set(on, { budget = 1, light = false } = {}) {
    this.on = on, (this.budget = budget);
    for (const m of [this.bits, this.dust, this.sparks]) m.visible = on;
    if (light && !this.light) this.light = new THREE.PointLight(0xffa04a, 0, 34, 1.6), this.view.scene.add(this.light);
    if (this.light) this.light.visible = on && light;
    // (The game's own fire, bright enough to spill light.)
    this.view.effects.fire.mesh.material.color.setRGB(...(on ? [2.1, 1.25, 0.8] : [1, 1, 1])), this.view.effects.glow.mesh.material.color.setRGB(...(on ? [0.6, 0.4, 0.24] : [1, 1, 1]));
  }
  collapse({ x, z, w, d, h, blow }) {
    if (!this.on) return;
    const R = dice, k = this.budget;
    for (let i = 0; i < 24 * k; i++) {
      const a = (R() - 0.5) * 1.9, ca = Math.cos(a), sa = Math.sin(a), sp = 1.5 + R() * blow.speed * 0.42, y = 0.6 + R() * h * 0.85, beam = R() < 0.13;
      this.live.bits.push({ x: x + (R() - 0.5) * w, y, z: z + (R() - 0.5) * d, vx: (blow.x * ca - blow.z * sa) * sp, vy: R() * 4.5 - y * 0.12, vz: (blow.x * sa + blow.z * ca) * sp, rx: R() * 6, ry: R() * 6, rz: R() * 6, spin: 3 + R() * 8, s: beam ? [0.1, 0.1, 1.2 + R()] : [0.18 + R() * 0.42, 0.13 + R() * 0.2, 0.2 + R() * 0.34], c: beam ? 0x3a3a44 : RUBBLE[(R() * 7) | 0] });
    }
    for (let i = 0; i < 6 * k; i++) this.puff(x + (R() - 0.5) * w, 0.6 + R() * h * 0.6, z + (R() - 0.5) * d, blow.x * 3 * R(), blow.z * 3 * R(), 1.8 + R() * 1.4, 0xc7ab98, 1.6 + R() * 1.4);
    this.spray(x, 2 + R() * 3, z, blow.x * 7, blow.z * 7, 9 * k, [0.35, 0.85, 1.4]);
  }
  puff(x, y, z, vx, vz, size, colour, life) { this.live.dust.push({ x, y, z, vx, vy: 0.5 + dice() * 1.3, vz, size, c: colour, life, age: 0, turn: dice() * 6 }); }
  spray(x, y, z, vx, vz, n, colour) {
    for (let i = 0; i < n; i++) { const a = dice() * 6.3, s = 3 + dice() * 11; this.live.sparks.push({ x, y, z, vx: vx * 0.4 + Math.cos(a) * s, vy: 2 + dice() * 8, vz: vz * 0.4 + Math.sin(a) * s, age: 0, life: 0.3 + dice() * 0.6, c: colour }); }
  }
  update(sim, dt) {
    if (!this.on) return;
    const p = sim.player, night = this.view.tod === "night", k = this.budget;
    // A sudden loss of speed is a knock: sparks where the car's nose is.
    const hit = Math.hypot(p.vx - this.speed[0], p.vz - this.speed[1]);
    if (dt && hit > 4.5) { const s = Math.hypot(...this.speed) || 1; this.spray(p.x + (this.speed[0] / s) * 1.5, 0.7, p.z + (this.speed[1] / s) * 1.5, this.speed[0] * 0.5, this.speed[1] * 0.5, Math.min(34, hit * 2.4) * k, [3.4, 1.7, 0.5]), this.puff(p.x + (this.speed[0] / s) * 1.6, 0.6, p.z + (this.speed[1] / s) * 1.6, 0, 0, 1.3, 0xb8b0a8, 0.8); }
    this.speed = [p.vx, p.vz];
    for (const e of sim.events) if (e.id > this.seen) {
      this.seen = e.id;
      if (e.type !== "explosion") continue;
      this.spray(e.x, 1.2, e.z, 0, 0, 40 * k, [4.5, 2, 0.5]), (this.flash = 1), (this.at = [e.x, e.z]);
      for (let i = 0; i < 7 * k; i++) this.puff(e.x + (dice() - 0.5) * 3, 1 + dice() * 2, e.z + (dice() - 0.5) * 3, (dice() - 0.5) * 4, (dice() - 0.5) * 4, 2.2, 0x4a4248, 2.4);
    }
    this.flash *= Math.exp(-dt * 4.5);
    if (this.light) (this.light.intensity = this.flash * 420), this.at && this.light.position.set(this.at[0], 3.5, this.at[1]);
    const o = this.o, c = this.c, L = this.live;
    // Pieces: fall, bounce once or twice, then lie where they are.
    let n = Math.min(this.lying, 420);
    if (L.bits.length + n > 420) n = this.lying = Math.max(0, 420 - L.bits.length), L.bits.length > 420 && L.bits.splice(0, L.bits.length - 420);
    const flying = [];
    for (const b of L.bits) {
      (b.vy -= 19 * dt), (b.x += b.vx * dt), (b.y += b.vy * dt), (b.z += b.vz * dt), (b.rx += b.spin * dt), (b.rz += b.spin * 0.6 * dt);
      let rest = false;
      const g = 0.16 + b.s[1] / 2;
      if (b.y < g) (b.y = g), (rest = Math.abs(b.vy) < 2.6), (b.vy *= -0.32), (b.vx *= 0.55), (b.vz *= 0.55), (b.spin *= 0.4), rest && ((b.rx = 0), (b.rz = 0));
      o.position.set(b.x, b.y, b.z), o.rotation.set(b.rx, b.ry, b.rz), o.scale.set(...b.s), o.updateMatrix();
      const i = rest ? this.lying : -1;
      if (rest) this.bits.setMatrixAt(i, o.matrix), this.bits.setColorAt(i, c.setHex(b.c)), this.lying++;
      else flying.push({ b, m: o.matrix.clone() });
    }
    flying.forEach(({ b, m }, i) => (this.bits.setMatrixAt(this.lying + i, m), this.bits.setColorAt(this.lying + i, c.setHex(b.c))));
    L.bits = flying.map((f) => f.b);
    if (this.bits.count !== this.lying + flying.length || flying.length) (this.bits.count = this.lying + flying.length), (this.bits.instanceMatrix.needsUpdate = this.bits.instanceColor.needsUpdate = true);
    // Dust: grows, drifts, thins out; lit by the time of day.
    n = 0;
    L.dust = L.dust.filter((d) => (d.age += dt) < d.life).slice(-200);
    for (const d of L.dust) {
      const t = d.age / d.life;
      (d.x += d.vx * dt), (d.y += d.vy * dt), (d.z += d.vz * dt), (d.vx *= 1 - dt), (d.vz *= 1 - dt);
      o.position.set(d.x, d.y, d.z), o.quaternion.copy(this.view.camera.quaternion), o.rotateZ(d.turn + t * 0.5), o.scale.setScalar(d.size * (1 + t * 1.9)), o.updateMatrix();
      this.dust.setMatrixAt(n, o.matrix), this.dust.setColorAt(n, c.setHex(d.c).multiplyScalar(night ? 0.28 : 0.95)), (this.alpha.array[n++] = Math.min(1, t * 9) * (1 - t) ** 1.3 * 0.8);
    }
    (this.dust.count = n), n && (this.dust.instanceMatrix.needsUpdate = this.dust.instanceColor.needsUpdate = this.alpha.needsUpdate = true);
    n = 0;
    L.sparks = L.sparks.filter((s) => (s.age += dt) < s.life).slice(-260);
    for (const s of L.sparks) {
      (s.vy -= 20 * dt), (s.x += s.vx * dt), (s.y = Math.max(0.15, s.y + s.vy * dt)), (s.z += s.vz * dt);
      const v = Math.hypot(s.vx, s.vy, s.vz), f = 1 - s.age / s.life;
      o.position.set(s.x, s.y, s.z), o.lookAt(this.v.set(s.x + s.vx, s.y + s.vy, s.z + s.vz)), o.scale.set(1, 1, Math.min(1.1, v * 0.055)), o.updateMatrix();
      this.sparks.setMatrixAt(n, o.matrix), this.sparks.setColorAt(n++, c.setRGB(s.c[0] * f, s.c[1] * f * f, s.c[2] * f * f));
    }
    (this.sparks.count = n), n && (this.sparks.instanceMatrix.needsUpdate = this.sparks.instanceColor.needsUpdate = true);
  }
}
