// DESTROYER on screen (game/destroyer.js): the truck (cartoon.js
// destroyerTruck; the material pass's detailed build when it is on), its
// health over it once hit, charred wrecks left in the street, and the
// circular charge gauge on the ground under the player's car.
//
// Gauge: a flat ring a little wider than the car, world-aligned (it does
// not turn with the car), a dark see-through track and a bright red arc
// filling clockwise; brighter with a soft pulse near the end, a short red
// flash when full; hidden otherwise. One small mesh, one cheap shader.
import * as THREE from "three";
import { destroyerTruck } from "./cartoon.js";
import { jumpPitch } from "../game/jumps.js";

const RING_IN = 2.7, RING_OUT = 3.4;
const PUFFS = 12, FLAMES = 7;
// Damage stages by health left: 0 intact (61-100%), 1 dented and smoking
// lightly (31-60%), 2 torn armour, heavy smoke (11-30%), 3 heavy smoke
// and flames (1-10%).
export function damageStage(k) {
  return k > 0.6 ? 0 : k > 0.3 ? 1 : k > 0.1 ? 2 : 3;
}

export class DestroyerRenderer {
  constructor(scene) {
    this.scene = scene;
    this.gfx = null;
    this.car = destroyerTruck();
    this.car.visible = false;
    scene.add(this.car);
    // Charred wrecks (persistent; the newest few).
    this.charMat = new THREE.MeshStandardMaterial({ color: 0x1c1a1a, roughness: 1, flatShading: true });
    this.wrecks = [];
    // Boss durability bar: a compact plate over the truck (its name and a
    // segmented bar), redrawn only when the health changes.
    this.barCanvas = document.createElement("canvas");
    this.barCanvas.width = 256;
    this.barCanvas.height = 56;
    this.barTex = new THREE.CanvasTexture(this.barCanvas);
    this.barTex.colorSpace = THREE.SRGBColorSpace;
    this.bar = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.barTex, transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false }));
    this.bar.scale.set(6, 1.31, 1);
    this.bar.renderOrder = 40;
    this.bar.visible = false;
    this.barDrawn = -1;
    scene.add(this.bar);
    // Damage: scorch marks and torn plates on the body, smoke, flames.
    this.dmg = new THREE.Group();
    this.buildDamage();
    this.car.add(this.dmg);
    const puff = new THREE.IcosahedronGeometry(0.55, 0);
    this.smokeMat = new THREE.MeshLambertMaterial({ color: 0x6a676c, flatShading: true, transparent: true, opacity: 0.85, depthWrite: false });
    this.puffs = Array.from({ length: PUFFS }, (_, i) => {
      const m = new THREE.Mesh(puff, this.smokeMat);
      m.visible = false;
      scene.add(m);
      return { m, phase: i / PUFFS, side: (i % 3) - 1 };
    });
    const flame = new THREE.ConeGeometry(0.32, 1.1, 5).translate(0, 0.55, 0);
    this.flameMats = [0xff7a1a, 0xffc23a].map((c) => new THREE.MeshBasicMaterial({ color: c, toneMapped: false, transparent: true, opacity: 0.92 }));
    this.flames = Array.from({ length: FLAMES }, (_, i) => {
      const m = new THREE.Mesh(flame, this.flameMats[i % 2]);
      m.visible = false;
      scene.add(m);
      return { m, phase: i * 0.37, ox: ((i % 4) - 1.5) * 0.45, oz: -0.4 + (i % 3) * 0.55 };
    });
    // The gauge.
    const ring = new THREE.RingGeometry(RING_IN, RING_OUT, 72, 1);
    this.gaugeMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      // (Seen through a deck or a building, as the player's own outline.)
      depthTest: false,
      uniforms: { uProgress: { value: 0 }, uPulse: { value: 0 }, uFlash: { value: 0 } },
      vertexShader: `varying vec2 vP; void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        varying vec2 vP;
        uniform float uProgress, uPulse, uFlash;
        void main() {
          // 0 at the top (screen-away side), growing clockwise seen from above.
          float a = atan(vP.x, vP.y);
          float t = fract(a / 6.2831853 + 1.0);
          float r = length(vP);
          float edge = smoothstep(${RING_IN.toFixed(2)}, ${(RING_IN + 0.08).toFixed(2)}, r) * (1.0 - smoothstep(${(RING_OUT - 0.08).toFixed(2)}, ${RING_OUT.toFixed(2)}, r));
          vec3 red = mix(vec3(0.92, 0.08, 0.1), vec3(1.0, 0.32, 0.28), uPulse);
          vec4 c = t <= uProgress ? vec4(red, 0.95) : vec4(0.05, 0.05, 0.06, 0.42);
          c = mix(c, vec4(1.0, 0.25, 0.2, 1.0), uFlash);
          gl_FragColor = vec4(c.rgb, c.a * edge);
        }`,
    });
    this.gauge = new THREE.Mesh(ring, this.gaugeMat);
    this.gauge.rotation.x = -Math.PI / 2;
    this.gauge.renderOrder = 30;
    this.gauge.visible = false;
    scene.add(this.gauge);
    this.lastId = null;
  }
  setGfx(gfx) {
    const want = gfx?.on ? gfx : null;
    if (want === this.gfx) return;
    this.gfx = want;
    const old = this.car;
    this.car = want ? want.model(destroyerTruck) : destroyerTruck();
    this.car.visible = old.visible;
    old.remove(this.dmg);
    this.car.add(this.dmg);
    this.car.position.copy(old.position);
    this.car.rotation.copy(old.rotation);
    this.scene.remove(old);
    this.scene.add(this.car);
  }
  // Scorch patches and torn plates, placed on the truck's own surfaces
  // (its bounding box, local coordinates); stage 1 shows some, stage 2 all.
  buildDamage() {
    const box = new THREE.Box3();
    this.car.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(this.car.matrixWorld).invert();
    this.car.traverse((o) => {
      if (!o.isMesh || o === this.dmg) return;
      o.geometry.computeBoundingBox?.();
      if (o.geometry.boundingBox) box.union(o.geometry.boundingBox.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld)));
    });
    const mn = box.min, mx = box.max;
    const scorch = new THREE.MeshBasicMaterial({ color: 0x0c0b0b, transparent: true, opacity: 0.8, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    const raw = new THREE.MeshStandardMaterial({ color: 0x8a8076, metalness: 0.7, roughness: 0.45, flatShading: true });
    const plate = new THREE.MeshStandardMaterial({ color: 0x1c1c20, roughness: 0.8, flatShading: true });
    this.dmgParts = [];
    const H = (y) => mn.y + (mx.y - mn.y) * y, Z = (z) => mn.z + (mx.z - mn.z) * z;
    // Found on the body itself: a ray from outside in, the patch laid on
    // the first surface it meets (never floating at the tyres' width).
    const meshes = [];
    this.car.traverse((o) => o.isMesh && !o.userData.xray && meshes.push(o));
    const ray = new THREE.Raycaster();
    const place = (from, dir) => {
      ray.set(from, dir);
      const hit = ray.intersectObjects(meshes, false)[0];
      if (!hit) return null;
      const n = hit.face ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld) : dir.clone().negate();
      return { p: hit.point.applyMatrix4(inv), n: n.normalize() };
    };
    const patch = (at, w, h, stage) => {
      if (!at) return;
      const g = new THREE.Group();
      g.add(new THREE.Mesh(new THREE.PlaneGeometry(w, h), scorch));
      const bare = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.4, h * 0.32), raw);
      bare.position.z = 0.01;
      g.add(bare);
      g.position.copy(at.p).addScaledVector(at.n, 0.02);
      g.lookAt(g.position.clone().add(at.n));
      g.userData.stage = stage;
      this.dmg.add(g);
      this.dmgParts.push(g);
    };
    let n = 0;
    for (const sx of [-1, 1])
      for (const [y, z, w, h] of [[0.55, 0.25, 1.1, 0.75], [0.7, 0.55, 0.85, 0.55], [0.5, 0.78, 1.0, 0.6], [0.8, 0.4, 0.7, 0.5]])
        patch(place(new THREE.Vector3(sx * (mx.x + 2), H(y), Z(z)), new THREE.Vector3(-sx, 0, 0)), w, h, n++ % 2 ? 2 : 1);
    // On top: the bonnet and the roof.
    for (const [x, z, w] of [[-0.4, 0.15, 1.1], [0.35, 0.5, 1.0], [0, 0.8, 1.2]])
      patch(place(new THREE.Vector3(x, mx.y + 2, Z(z)), new THREE.Vector3(0, -1, 0)), w, w * 0.7, n++ % 2 ? 2 : 1);
    // Torn plates hanging off the sides (stage 2).
    for (const sx of [-1, 1]) {
      const at = place(new THREE.Vector3(sx * (mx.x + 2), H(0.45), Z(0.5)), new THREE.Vector3(-sx, 0, 0));
      if (!at) continue;
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.55, 0.8), plate);
      m.position.copy(at.p).addScaledVector(at.n, 0.08);
      m.rotation.set(0.35 * sx, 0, 0.5 * sx);
      m.userData.stage = 2;
      this.dmg.add(m);
      this.dmgParts.push(m);
    }
    this.bounds = { mn: mn.clone(), mx: mx.clone() };
    this.dmg.visible = false;
  }
  drawBar(k, stage) {
    const g = this.barCanvas.getContext("2d"), W = 256, Hh = 56;
    g.clearRect(0, 0, W, Hh);
    g.fillStyle = "rgba(12,10,12,0.82)";
    g.beginPath();
    g.roundRect(2, 2, W - 4, Hh - 4, 10);
    g.fill();
    g.font = "900 17px system-ui, sans-serif";
    g.fillStyle = "#ff4a3a";
    g.textBaseline = "middle";
    g.fillText("DESTROYER", 12, 16);
    g.fillStyle = "#f4e9e0";
    g.textAlign = "right";
    g.fillText(`${Math.ceil(k * 100)}%`, W - 12, 16);
    g.textAlign = "left";
    // The bar: 10 segments, colour by stage.
    const x0 = 12, y0 = 30, bw = W - 24, bh = 16;
    g.fillStyle = "#2a2226";
    g.fillRect(x0, y0, bw, bh);
    g.fillStyle = ["#ff3a2a", "#ff7a1a", "#ffb21a", "#ffe23a"][stage];
    g.fillRect(x0, y0, bw * Math.max(0, k), bh);
    g.fillStyle = "rgba(12,10,12,0.9)";
    for (let i = 1; i < 10; i++) g.fillRect(x0 + (bw * i) / 10 - 1, y0, 2, bh);
    this.barTex.needsUpdate = true;
  }
  hideDamage() {
    this.dmg.visible = false;
    for (const p of this.puffs) p.m.visible = false;
    for (const f of this.flames) f.m.visible = false;
  }
  reset() {
    this.hideDamage();
    this.car.visible = this.gauge.visible = this.bar.visible = false;
    for (const w of this.wrecks) this.scene.remove(w);
    this.wrecks = [];
    this.lastId = null;
  }
  addWreck(d) {
    const m = destroyerTruck();
    m.traverse((o) => {
      if (o.isMesh) o.material = this.charMat;
    });
    m.position.set(d.x, d.wreckY ?? d.y ?? 0, d.z);
    m.rotation.set(0.06, d.angle + 0.4, 0.12);
    m.scale.y = 0.9;
    this.scene.add(m);
    this.wrecks.push(m);
    if (this.wrecks.length > 3) this.scene.remove(this.wrecks.shift());
  }
  update(sim, camera) {
    const d = sim.destroyer, now = sim.elapsed;
    if (!d) {
      this.hideDamage();
      this.car.visible = this.gauge.visible = this.bar.visible = false;
      return;
    }
    if (d.state === "wrecked") {
      if (this.car.visible) this.addWreck(d);
      this.hideDamage();
      this.car.visible = this.gauge.visible = this.bar.visible = false;
      return;
    }
    this.car.visible = true;
    this.car.position.set(d.x, d.y || 0, d.z);
    // A rumble while charging, a lean into the lunge.
    const charging = d.state === "charge" ? d.charge : 0;
    const shake = charging > 0 ? Math.sin(now * 40) * 0.03 * charging : 0;
    this.car.rotation.set(jumpPitch(d) + (d.state === "attack" ? -0.06 : 0), d.angle, shake, "YXZ");
    // The boss bar: whenever it is near the player (or was just hit).
    const k = Math.max(0, d.health / d.maxHealth), stage = damageStage(k);
    const p0 = sim.player;
    const showBar = Math.hypot(d.x - p0.x, d.z - p0.z) < 75 || now - (d.lastHitAt ?? -9) < 4;
    this.bar.visible = showBar;
    if (showBar) {
      const pct = Math.ceil(k * 100);
      if (pct !== this.barDrawn) {
        this.barDrawn = pct;
        this.drawBar(k, stage);
      }
      this.bar.position.set(d.x, (d.y || 0) + 7.5, d.z);
    }
    // Damage on the body, smoke, flames.
    this.dmg.visible = stage > 0;
    if (stage > 0) for (const part of this.dmgParts) part.visible = part.userData.stage <= stage;
    const nPuff = [0, 4, 10, 12][stage];
    this.smokeMat.color.setHex(stage >= 2 ? 0x262428 : 0x7a777c);
    const fx = -Math.sin(d.angle), fz = -Math.cos(d.angle), rx = Math.cos(d.angle), rz = -Math.sin(d.angle);
    const top = this.bounds ? this.bounds.mx.y : 2.8, y0 = (d.y || 0) + top * 0.85;
    this.puffs.forEach((pf, i) => {
      pf.m.visible = i < nPuff;
      if (!pf.m.visible) return;
      const ph = (now * (stage >= 2 ? 0.75 : 0.55) + pf.phase) % 1;
      const back = 0.3 + ph * (1.2 + Math.hypot(d.vx, d.vz) * 0.08); // (trails behind when moving)
      pf.m.position.set(d.x + fx * (0.2 - back) + rx * pf.side * 0.5, y0 + ph * (stage >= 2 ? 4.2 : 3), d.z + fz * (0.2 - back) + rz * pf.side * 0.5);
      pf.m.scale.setScalar((stage >= 2 ? 0.7 : 0.45) + ph * (stage >= 2 ? 1.6 : 1.0));
    });
    this.flames.forEach((f, i) => {
      f.m.visible = stage === 3;
      if (!f.m.visible) return;
      const fl = 0.7 + 0.45 * Math.abs(Math.sin(now * 11 + f.phase * 7));
      f.m.position.set(d.x + rx * f.ox + fx * f.oz, y0 - 0.2, d.z + rz * f.ox + fz * f.oz);
      f.m.scale.set(1, fl * (i % 2 ? 1.3 : 1), 1);
      f.m.rotation.y = now * 3 + f.phase;
    });
    // The gauge under the player while it charges (and a flash at 100%).
    const p = sim.player;
    const flash = d.flashAt != null && now - d.flashAt < 0.3 ? 1 - (now - d.flashAt) / 0.3 : 0;
    const show = (d.state === "charge" && d.charge > 0) || flash > 0;
    this.gauge.visible = show;
    if (show) {
      this.gauge.position.set(p.x, (p.y || 0) + 0.14, p.z);
      const prog = flash > 0 ? 1 : d.charge;
      this.gaugeMat.uniforms.uProgress.value = prog;
      this.gaugeMat.uniforms.uPulse.value = prog > 0.75 ? 0.5 + 0.5 * Math.sin(now * 18) : 0;
      this.gaugeMat.uniforms.uFlash.value = flash;
    }
  }
}
