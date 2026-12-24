// Hit feedback (sim.hitFx, durability.js pushHitFx): what makes a hit read.
//
//   player hurt      a red flash over the car (0.2 s), the HP actually
//                    lost floating up in red with a dark outline (0.8 s)
//   DESTROYER ram    all of that bigger: a stronger, longer flash, a large
//                    number, a cartoon shock ring on the ground, sparks and
//                    a few chunks, a camera kick, the durability box lit red
//   player hits the  DESTROYER: its own red flash, sparks, the damage dealt
//                    in yellow; coin carrier: a bright flash and sparks (its
//                    coin and getaway are the game's); police: sparks
//
// Everything is pooled (number sprites, rings, one instanced spark mesh) and
// only drawn while it plays. The flash is an overlay on the car's own meshes
// (its materials and colours are never touched).
import * as THREE from "three";

const NUMBERS = 8, RINGS = 3, SPARKS = 64;

export class HitFx {
  constructor(scene, cameraRig) {
    this.scene = scene;
    this.cameraRig = cameraRig;
    this.seen = 0;
    this.flashes = new Map(); // model -> { mat, until, peak, dur }
    // Floating numbers.
    this.numbers = Array.from({ length: NUMBERS }, () => {
      const c = document.createElement("canvas");
      c.width = 256;
      c.height = 128;
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false }));
      s.renderOrder = 45;
      s.visible = false;
      scene.add(s);
      return { s, c, tex, t0: -9, life: 0.8, x: 0, y: 0, z: 0 };
    });
    this.nextNumber = 0;
    // Shock rings.
    const ringGeo = new THREE.RingGeometry(0.75, 1, 40).rotateX(-Math.PI / 2);
    this.rings = Array.from({ length: RINGS }, () => {
      const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xfff1d0, transparent: true, depthWrite: false, toneMapped: false }));
      m.renderOrder = 8;
      m.visible = false;
      scene.add(m);
      return { m, t0: -9 };
    });
    this.nextRing = 0;
    // Sparks and chunks: one instanced mesh.
    this.sparkMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.28, 0.28, 0.28), new THREE.MeshBasicMaterial({ toneMapped: false }), SPARKS);
    this.sparkMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.sparkMesh.frustumCulled = false;
    this.sparkMesh.count = 0;
    scene.add(this.sparkMesh);
    this.sparks = Array.from({ length: SPARKS }, () => ({ alive: false }));
    this.nextSpark = 0;
    this.m = new THREE.Matrix4();
    this.q = new THREE.Quaternion();
    this.v = new THREE.Vector3();
    this.sc = new THREE.Vector3();
    this.col = new THREE.Color();
    this.hpBox = typeof document !== "undefined" ? document.getElementById("hp-box") : null;
    if (this.hpBox && !document.getElementById("hitfx-style")) {
      const st = document.createElement("style");
      st.id = "hitfx-style";
      st.textContent = "#hp-box.hit-flash{box-shadow:0 0 0 2px #ff3a30,0 0 18px #ff2a20;transition:box-shadow .08s}#hp-box{transition:box-shadow .5s}";
      document.head.appendChild(st);
    }
  }
  reset() {
    this.seen = 0;
    for (const n of this.numbers) n.s.visible = false;
    for (const r of this.rings) r.m.visible = false;
    for (const s of this.sparks) s.alive = false;
    this.sparkMesh.count = 0;
    for (const f of this.flashes.values()) f.until = -9;
  }
  // The flash overlay of a model (built once per model).
  overlay(model) {
    let f = this.flashes.get(model);
    if (f) return f;
    const mat = new THREE.MeshBasicMaterial({ color: 0xff2418, transparent: true, opacity: 0, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    const meshes = [];
    model.traverse((o) => {
      if (!o.isMesh || o.isInstancedMesh || o.userData.xray || o.userData.flashOverlay) return;
      meshes.push(o);
    });
    for (const o of meshes) {
      const m = new THREE.Mesh(o.geometry, mat);
      m.userData.flashOverlay = true;
      m.renderOrder = (o.renderOrder || 0) + 1;
      m.visible = false;
      o.add(m);
    }
    f = { mat, until: -9, dur: 0.2, peak: 0.55, overlays: [] };
    model.traverse((o) => o.userData.flashOverlay && f.overlays.push(o));
    this.flashes.set(model, f);
    return f;
  }
  flash(model, now, { color = 0xff2418, dur = 0.2, peak = 0.55 } = {}) {
    if (!model) return;
    const f = this.overlay(model);
    f.mat.color.setHex(color);
    Object.assign(f, { until: now + dur, dur, peak });
  }
  number(text, x, y, z, now, { color = "#ff3026", big = false } = {}) {
    const n = this.numbers[this.nextNumber++ % NUMBERS];
    const g = n.c.getContext("2d");
    g.clearRect(0, 0, 256, 128);
    g.font = `900 ${big ? 92 : 70}px system-ui, sans-serif`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.lineJoin = "round";
    g.lineWidth = big ? 16 : 12;
    g.strokeStyle = "rgba(18,8,8,0.92)";
    // (6th round: words too - "COLLAPSE!" - squeezed to the canvas.)
    g.strokeText(text, 128, 66, 240);
    g.fillStyle = color;
    g.fillText(text, 128, 66, 240);
    n.tex.needsUpdate = true;
    Object.assign(n, { t0: now, life: 0.8, x, y, z, big });
    n.s.visible = true;
  }
  ring(x, y, z, now) {
    const r = this.rings[this.nextRing++ % RINGS];
    r.t0 = now;
    r.m.position.set(x, y + 0.15, z);
    r.m.visible = true;
  }
  burst(x, y, z, n, now, { color = 0xffc040, speed = 7, chunks = 0 } = {}) {
    for (let i = 0; i < n + chunks; i++) {
      const s = this.sparks[this.nextSpark++ % SPARKS];
      const a = Math.random() * Math.PI * 2, up = 2 + Math.random() * 4;
      const v = speed * (0.5 + Math.random() * 0.7);
      const chunk = i >= n;
      Object.assign(s, { alive: true, t0: now, life: chunk ? 0.9 : 0.45 + Math.random() * 0.25, x, y: y + 0.6, z, vx: Math.cos(a) * v, vy: up * (chunk ? 1.2 : 1), vz: Math.sin(a) * v, size: chunk ? 2.2 : 1, color: chunk ? 0x2a2a30 : color });
    }
  }
  update(sim, dt, models) {
    const now = sim.elapsed, fx = sim.hitFx || [];
    // New events.
    for (const e of fx) {
      if (e.id <= this.seen) continue;
      this.seen = e.id;
      if (now - e.t > 0.5) continue; // (stale: a paused frame, a reset)
      if (e.kind === "player") {
        const p = sim.player;
        const big = e.special;
        this.flash(models.player, now, big ? { dur: 0.35, peak: 0.85 } : { dur: 0.2, peak: 0.55 });
        this.number(`-${Math.max(1, Math.round(e.hp))}`, p.x, (p.y || 0) + 3.6, p.z, now, { big });
        if (big) {
          this.ring(p.x, p.y || 0, p.z, now);
          this.burst(p.x, p.y || 0, p.z, 18, now, { chunks: 6, speed: 9 });
          this.cameraRig?.kick?.(0.7);
          if (this.hpBox) {
            this.hpBox.classList.add("hit-flash");
            clearTimeout(this.hpTimer);
            this.hpTimer = setTimeout(() => this.hpBox.classList.remove("hit-flash"), 600);
          }
        }
      } else if (e.kind === "destroyer") {
        this.flash(models.destroyer, now, { dur: 0.22, peak: 0.7 });
        this.burst(e.x, 0, e.z, 12, now, { speed: 7 });
        this.number(`-${Math.round(e.hp)}`, e.x, 4.2, e.z, now, { color: "#ffd23a" });
      } else if (e.kind === "coin") {
        this.flash(models.target, now, { color: 0xffffff, dur: 0.18, peak: 0.6 });
        this.burst(e.x, 0, e.z, 10, now, { color: 0xffe066, speed: 6 });
      } else if (e.kind === "police") {
        this.burst(e.x, 0, e.z, 6, now, { speed: 5 });
      }
    }
    // Flashes.
    for (const f of this.flashes.values()) {
      const k = f.until > now ? (f.until - now) / f.dur : 0;
      const on = k > 0;
      f.mat.opacity = f.peak * k;
      for (const o of f.overlays) o.visible = on;
    }
    // Numbers: rise and fade.
    for (const n of this.numbers) {
      if (!n.s.visible) continue;
      const a = (now - n.t0) / n.life;
      if (a >= 1 || a < 0) {
        n.s.visible = false;
        continue;
      }
      n.s.position.set(n.x, n.y + a * 1.8, n.z);
      const sc = (n.big ? 8 : 5.2) * (a < 0.12 ? 0.7 + (a / 0.12) * 0.3 : 1);
      n.s.scale.set(sc, sc / 2, 1);
      n.s.material.opacity = a < 0.55 ? 1 : 1 - (a - 0.55) / 0.45;
    }
    // Rings: grow and fade.
    for (const r of this.rings) {
      if (!r.m.visible) continue;
      const a = (now - r.t0) / 0.45;
      if (a >= 1 || a < 0) {
        r.m.visible = false;
        continue;
      }
      const sc = 1.5 + a * 7.5;
      r.m.scale.set(sc, 1, sc);
      r.m.material.opacity = 0.9 * (1 - a);
    }
    // Sparks.
    let k = 0;
    for (const s of this.sparks) {
      if (!s.alive) continue;
      const a = (now - s.t0) / s.life;
      if (a >= 1 || a < 0) {
        s.alive = false;
        continue;
      }
      s.vy -= 22 * dt;
      s.x += s.vx * dt;
      s.y = Math.max(0.1, s.y + s.vy * dt);
      s.z += s.vz * dt;
      const sz = s.size * (1 - a * 0.6);
      this.m.compose(this.v.set(s.x, s.y, s.z), this.q, this.sc.set(sz, sz, sz));
      this.sparkMesh.setMatrixAt(k, this.m);
      this.sparkMesh.setColorAt(k, this.col.setHex(s.color));
      k++;
    }
    this.sparkMesh.count = k;
    this.sparkMesh.visible = k > 0;
    if (k) {
      this.sparkMesh.instanceMatrix.needsUpdate = true;
      if (this.sparkMesh.instanceColor) this.sparkMesh.instanceColor.needsUpdate = true;
    }
  }
}
