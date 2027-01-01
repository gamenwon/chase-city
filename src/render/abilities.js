// What the vehicle-exclusive items look like (game/abilities.js does what
// they do). Render only: nothing here changes the game.
//   BOMB       a black charge with a red lamp blinking faster and faster,
//              fuse sparks, a red danger ring on the ground showing its
//              radius; a little drop-and-bounce when it is put down
//   DECOY      a second MINI (the same model and paint) driving where the
//              decoy is, see-through (a ghost of the player's car, about
//              60 % opaque, with a faint cyan shimmer and no shadow): it slides
//              out of the player's car as a solid copy and fades to the
//              ghost (the split), with a cyan flash and rings; a flicker in
//              its last moment, a puff of smoke when it goes. Each police
//              car it pulls away gets a cyan arrow over it for a moment,
//              pointing at the decoy; off screen, a HUD edge marker
//              (decoyMark) shows where it is
//   GIANT      the truck itself is scaled by the scene (sim.vehicleScale);
//              here an orange shock ring and sparks as it grows, a soft
//              glow ring under it while big, a ring as it shrinks back
//   BULLDOZER  a black-and-yellow blade unfolding from the front armour on
//              two arms (and folding back and away when it ends); sparks
//              and a flash ring wherever it strikes head-on
//   (GIANT crushing a police car: a shock ring, sparks and dust)
// Small fixed pools; models built once and reused. Timing runs on the game
// clock, so a paused game freezes the effects.
import * as THREE from "three";
import { look } from "./view-test.js";
import { ITEMS } from "../game/items.js";
import { disposeTree } from "./dispose.js";

const BOMBS = 4, PUFFS = 14, SPARKS = 16;
const fade = (color, opacity, extra = {}) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, ...extra });
const ease = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

// Hazard stripes (black / yellow) for the blade.
function stripeTexture() {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 64;
  const g = c.getContext("2d");
  g.fillStyle = "#f6c21a";
  g.fillRect(0, 0, 256, 64);
  g.fillStyle = "#151515";
  for (let x = -64; x < 320; x += 48) {
    g.beginPath();
    g.moveTo(x, 64);
    g.lineTo(x + 24, 64);
    g.lineTo(x + 48, 0);
    g.lineTo(x + 24, 0);
    g.closePath();
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

export class AbilityEffects {
  // makeModel(id): a fresh car model for the decoy (the scene's own
  // factory, so the decoy looks exactly like the player's MINI).
  constructor(scene, makeModel) {
    this.scene = scene;
    this.makeModel = makeModel;
    this.group = new THREE.Group();
    this.group.name = "ability-effects";
    scene.add(this.group);
    const flatRing = new THREE.RingGeometry(0.86, 1, 48).rotateX(-Math.PI / 2);
    // Bombs.
    const shell = new THREE.SphereGeometry(0.42, 16, 12);
    const band = new THREE.TorusGeometry(0.43, 0.06, 6, 20).rotateX(Math.PI / 2);
    const cap = new THREE.CylinderGeometry(0.12, 0.14, 0.2, 8);
    const lamp = new THREE.SphereGeometry(0.13, 10, 8);
    const black = new THREE.MeshStandardMaterial({ color: 0x1c1c22, roughness: 0.45, metalness: 0.4 });
    const steel = new THREE.MeshStandardMaterial({ color: 0x8a8f99, roughness: 0.4, metalness: 0.7 });
    this.bombs = Array.from({ length: BOMBS }, () => {
      const g = new THREE.Group();
      const body = new THREE.Mesh(shell, black);
      body.position.y = 0.42;
      body.castShadow = true;
      const b = new THREE.Mesh(band, steel);
      b.position.y = 0.42;
      const c = new THREE.Mesh(cap, steel);
      c.position.y = 0.9;
      const l = new THREE.Mesh(lamp, new THREE.MeshBasicMaterial({ color: 0xff2a1a }));
      l.position.y = 1.04;
      const halo = new THREE.Mesh(new THREE.SphereGeometry(0.34, 10, 8), fade(0xff3a1a, 0.5, { blending: THREE.AdditiveBlending }));
      halo.position.y = 1.04;
      const ring = new THREE.Mesh(flatRing, fade(0xff3322, 0.45));
      ring.renderOrder = 4;
      const inner = new THREE.Mesh(new THREE.RingGeometry(0.0, 1, 40).rotateX(-Math.PI / 2), fade(0xff5533, 0.08));
      inner.renderOrder = 3;
      g.add(body, b, c, l, halo);
      const sparks = Array.from({ length: 5 }, () => {
        const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.06, 0), new THREE.MeshBasicMaterial({ color: 0xffd36a }));
        g.add(m);
        return m;
      });
      g.visible = ring.visible = inner.visible = false;
      this.group.add(g, ring, inner);
      return { g, lamp: l, halo, ring, inner, sparks, id: null };
    });
    // Rings and flashes (decoy split, giant grow / shrink).
    this.rings = Array.from({ length: 6 }, () => {
      const m = new THREE.Mesh(flatRing, fade(0xffffff, 0.8, { blending: THREE.AdditiveBlending }));
      m.visible = false;
      m.renderOrder = 4;
      this.group.add(m);
      return { m, live: false };
    });
    const puff = new THREE.DodecahedronGeometry(1, 0);
    const smoke = new THREE.MeshStandardMaterial({ color: 0xbfc3c8, roughness: 1, flatShading: true, transparent: true, opacity: 0.85 });
    this.puffs = Array.from({ length: PUFFS }, () => {
      const m = new THREE.Mesh(puff, smoke);
      m.visible = false;
      this.group.add(m);
      return { m, live: false };
    });
    const spark = new THREE.OctahedronGeometry(0.18, 0);
    this.sparkMat = new THREE.MeshBasicMaterial({ color: 0xffb347 });
    this.sparks = Array.from({ length: SPARKS }, () => {
      const m = new THREE.Mesh(spark, this.sparkMat);
      m.visible = false;
      this.group.add(m);
      return { m, live: false };
    });
    // GIANT glow under the truck.
    this.glow = new THREE.Mesh(new THREE.RingGeometry(0.5, 1, 40).rotateX(-Math.PI / 2), fade(0xff8a2a, 0.3, { blending: THREE.AdditiveBlending }));
    this.glow.visible = false;
    this.glow.renderOrder = 3;
    this.group.add(this.glow);
    // The decoy's car (built on first use) and its hologram shell.
    this.decoyModel = null;
    this.decoyMats = [];
    // Lured police: an arrow over each, pointing at the decoy.
    const arrowGeo = new THREE.ConeGeometry(0.75, 2, 4).rotateX(Math.PI / 2); // (points along +z)
    const arrowMat = fade(0x6ff3ff, 0.95, { depthTest: false });
    this.lureArrows = Array.from({ length: 10 }, () => {
      const m = new THREE.Mesh(arrowGeo, arrowMat);
      m.visible = false;
      m.renderOrder = 6;
      this.group.add(m);
      return m;
    });
    this.v3 = new THREE.Vector3();
    this.h3 = new THREE.Vector3();
    this.blades = new Map(); // player model -> blade rig
    this.stripes = null;
    this.reset();
  }
  reset() {
    this.seen = 0;
    this.decoyAt = null;
    for (const b of this.bombs) (b.g.visible = b.ring.visible = b.inner.visible = false), (b.id = null);
    for (const r of this.rings) (r.live = false), (r.m.visible = false);
    for (const p of this.puffs) (p.live = false), (p.m.visible = false);
    for (const s of this.sparks) (s.live = false), (s.m.visible = false);
    this.glow.visible = false;
    if (this.decoyModel) this.decoyModel.visible = false;
    for (const a of this.lureArrows) a.visible = false;
    for (const rig of this.blades.values()) (rig.g.visible = false), (rig.k = 0), (rig.at = null);
    this.drops = new Map();
  }
  ring(at, x, y, z, r0, r1, color, life = 0.5) {
    const slot = this.rings.find((q) => !q.live) || this.rings[0];
    Object.assign(slot, { live: true, at, x, y, z, r0, r1, life });
    slot.m.material.color.setHex(color);
    return slot;
  }
  burst(at, x, y, z, color, n = 8, speed = 6) {
    this.sparkMat.color.setHex(color);
    let k = 0;
    for (const s of this.sparks) {
      if (s.live || k >= n) continue;
      const a = (k / n) * Math.PI * 2 + Math.random() * 0.4;
      Object.assign(s, { live: true, at, x, y, z, vx: Math.cos(a) * speed, vz: Math.sin(a) * speed, vy: 4 + Math.random() * 3 });
      k++;
    }
  }
  smoke(at, x, y, z, n = 8) {
    let k = 0;
    for (const p of this.puffs) {
      if (p.live || k >= n) continue;
      const a = (k / n) * Math.PI * 2;
      Object.assign(p, { live: true, at, x: x + Math.cos(a) * 0.9, y, z: z + Math.sin(a) * 0.9, ux: Math.cos(a), uz: Math.sin(a), size: 0.8 + Math.random() * 0.6 });
      k++;
    }
  }
  // model: the player's car model this frame.
  update(sim, model) {
    if (sim.eventId < this.seen) this.reset();
    const now = sim.elapsed;
    for (const e of sim.events) {
      if (e.id <= this.seen) continue;
      this.seen = e.id;
      if (e.type !== "item") continue;
      const y = e.y || 0;
      if (e.item === "bomb" && !e.phase) {
        this.drops.set(e.bombId, { at: e.time, from: model.position.y + 0.9 });
        this.ring(e.time, e.x, y + 0.1, e.z, 0.4, 2.2, 0xffd36a, 0.35);
      } else if (e.item === "decoy" && !e.phase) {
        // Splitting off the car: flashes at both ends.
        this.decoyAt = e.time;
        this.ring(e.time, sim.player.x, (sim.player.y || 0) + 0.15, sim.player.z, 0.5, 4.5, 0x6ff3ff, 0.45);
        this.ring(e.time + 0.05, e.x, y + 0.15, e.z, 0.5, 3.5, 0x9ffcff, 0.45);
        this.burst(e.time, e.x, y + 0.8, e.z, 0x8ff6ff, 8, 4);
      } else if (e.item === "decoy" && e.phase === "vanish") {
        this.smoke(e.time, e.x, y + 0.4, e.z, 10);
        this.ring(e.time, e.x, y + 0.15, e.z, 0.5, 3, 0xd8dde2, 0.4);
      } else if (e.item === "giant" && !e.phase) {
        this.ring(e.time, e.x, y + 0.15, e.z, 1, 9, 0xff9a2a, 0.6);
        this.ring(e.time + 0.12, e.x, y + 0.15, e.z, 1, 6, 0xffe08a, 0.5);
        this.burst(e.time, e.x, y + 1, e.z, 0xffb347, 12, 7);
      } else if (e.item === "giant" && e.phase === "end") {
        this.ring(e.time, e.x, y + 0.15, e.z, 5, 1.2, 0xffc27a, 0.5);
      } else if (e.item === "giant" && e.phase === "hit") {
        // The stomp on a crushed police car: a shock ring the width of the
        // shove and dust thrown up.
        this.ring(e.time, e.x, y + 0.15, e.z, 1, e.strength || 6, 0xffb347, 0.45);
        this.burst(e.time, e.x, y + 0.6, e.z, 0xffd08a, 10, 6);
        this.smoke(e.time, e.x, y + 0.3, e.z, 4);
      } else if (e.item === "bulldozer" && e.phase === "hit") {
        // The blade strikes: a spray of sparks and a small flash ring.
        this.burst(e.time, e.x, y + 0.9, e.z, 0xffe14a, 12, 7);
        this.ring(e.time, e.x, y + 0.3, e.z, 0.4, 2.6, 0xfff1a0, 0.3);
      } else if (e.item === "bulldozer" && !e.phase) {
        this.burst(e.time, e.x, y + 0.8, e.z, 0xffd21a, 8, 4);
      }
    }
    this.updateBombs(sim, now);
    this.updateDecoy(sim, now);
    this.updateGiant(sim, now, model);
    this.updateBlade(sim, now, model);
    // Rings, sparks, smoke.
    for (const r of this.rings) {
      if (!r.live) continue;
      const k = (now - r.at) / r.life;
      if (k < 0) {
        r.m.visible = false;
        continue;
      }
      if (k >= 1) {
        r.live = false;
        r.m.visible = false;
        continue;
      }
      r.m.visible = true;
      r.m.position.set(r.x, r.y, r.z);
      r.m.scale.setScalar(r.r0 + (r.r1 - r.r0) * ease(k));
      r.m.material.opacity = 0.9 * (1 - k);
    }
    for (const s of this.sparks) {
      if (!s.live) continue;
      const t = now - s.at;
      if (t > 0.7 || t < 0) {
        s.live = t < 0;
        s.m.visible = false;
        continue;
      }
      s.m.visible = true;
      s.m.position.set(s.x + s.vx * t, s.y + s.vy * t - 9 * t * t, s.z + s.vz * t);
      s.m.scale.setScalar(1 - t / 0.7);
    }
    for (const p of this.puffs) {
      if (!p.live) continue;
      const k = (now - p.at) / 1.1;
      if (k >= 1 || k < 0) {
        p.live = k < 0;
        p.m.visible = false;
        continue;
      }
      p.m.visible = true;
      p.m.position.set(p.x + p.ux * 1.6 * k, p.y + k * 1.8, p.z + p.uz * 1.6 * k);
      p.m.scale.setScalar(p.size * (0.4 + k) * (1 - k * 0.6));
    }
  }
  updateBombs(sim, now) {
    const list = sim.bombs || [];
    this.bombs.forEach((slot, i) => {
      const b = list[i];
      const show = !!b;
      slot.g.visible = slot.ring.visible = slot.inner.visible = show;
      if (!show) return;
      const fuse = b.def?.delay ?? ITEMS.bomb.delay, left = Math.max(0, b.fuseAt - now), k = 1 - left / fuse;
      // Put down: drops from the car's height and bounces once.
      const drop = this.drops.get(b.id), dt = drop ? now - drop.at : 1;
      let lift = 0;
      if (drop && dt < 0.35) {
        const u = dt / 0.35;
        lift = u < 0.6 ? (drop.from - b.y) * (1 - u / 0.6) ** 2 : Math.sin(((u - 0.6) / 0.4) * Math.PI) * 0.25;
      }
      slot.g.position.set(b.x, b.y + Math.max(0, lift), b.z);
      slot.g.rotation.y = now * 0.6;
      // The lamp blinks faster and faster; the ring pulses with it.
      const rate = 3 + 14 * k * k, on = Math.sin(now * rate * Math.PI * 2) > 0;
      slot.lamp.material.color.setHex(on ? 0xff2a1a : 0x4a0a08);
      slot.halo.visible = on;
      slot.halo.scale.setScalar(1 + k * 0.8);
      const R = b.def?.radius ?? ITEMS.bomb.radius;
      slot.ring.position.set(b.x, b.y + 0.12, b.z);
      slot.ring.scale.setScalar(R * (0.96 + (on ? 0.04 : 0)));
      slot.ring.material.opacity = (on ? 0.55 : 0.25) * Math.min(1, dt * 4);
      slot.inner.position.set(b.x, b.y + 0.1, b.z);
      slot.inner.scale.setScalar(R);
      slot.inner.material.opacity = 0.05 + 0.1 * k * (on ? 1 : 0.5);
      // Fuse sparks over the cap.
      slot.sparks.forEach((m, j) => {
        const a = now * 13 + j * 1.3, r = 0.12 + ((now * 7 + j) % 1) * 0.25;
        m.position.set(Math.cos(a) * r, 1.05 + ((now * 5 + j * 0.37) % 1) * 0.45, Math.sin(a) * r);
      });
    });
  }
  updateDecoy(sim, now) {
    const d = sim.decoy;
    this.updateLureArrows(sim, now);
    if (!d) {
      if (this.decoyModel) this.decoyModel.visible = false;
      return;
    }
    if (!this.decoyModel) {
      // The player's MINI, with its own copies of the materials (the
      // originals are shared with the player's car) made see-through.
      const m = this.makeModel("mini");
      m.name = "decoy-car";
      // (The same approved size as the player's MINI.)
      m.userData.baseScale = m.scale.x || 1;
      const seen = new Map();
      m.traverse((o) => {
        if (!o.isMesh) return;
        o.castShadow = false;
        const swap = (mat) => {
          if (!mat) return mat;
          if (!seen.has(mat)) {
            const c = mat.clone();
            c.transparent = true;
            c.userData.baseOpacity = mat.transparent ? mat.opacity : 1;
            if (c.emissive) c.userData.ghostEmissive = true;
            seen.set(mat, c);
          }
          return seen.get(mat);
        };
        o.material = Array.isArray(o.material) ? o.material.map(swap) : swap(o.material);
      });
      this.decoyMats = [...seen.values()];
      this.scene.add(m);
      this.decoyModel = m;
    }
    const m = this.decoyModel;
    m.visible = true;
    // The split: from the player's car out to its own spot over 0.3 s, a
    // solid copy fading to the ghost (about 58 %).
    const age = now - (this.decoyAt ?? d.bornAt), left = (sim.abilities?.decoy?.until ?? now + 1) - now;
    const k = ease(age / 0.3), from = d.split || d;
    m.position.set(from.x + (d.x - from.x) * k, (from.y ?? d.y ?? 0) + ((d.y || 0) - (from.y ?? d.y ?? 0)) * k, from.z + (d.z - from.z) * k);
    m.rotation.order = "YXZ";
    m.rotation.set(0, d.angle, 0);
    m.scale.setScalar((m.userData.baseScale || 1) * look.car);
    const shimmer = 0.04 * Math.sin(now * 9);
    const alpha = 1 - (1 - 0.6) * k + shimmer * k;
    for (const mat of this.decoyMats) {
      mat.opacity = mat.userData.baseOpacity * alpha;
      // (A faint cyan shimmer only: the paint stays the player's.)
      if (mat.userData.ghostEmissive) mat.emissive.setRGB(0.02 * k, 0.1 * k * (0.7 + 0.3 * Math.sin(now * 6)), 0.12 * k);
    }
    if (left < 0.6 && Math.floor(now * 18) % 2) m.visible = false;
    for (const w of m.userData.wheels || []) {
      w.rotation.x = -now * (d.speed || 0);
    }
  }
  // Police (and the boss) the decoy pulled away: an arrow over each for
  // 1.6 s from the moment it turned, pointing at the decoy.
  updateLureArrows(sim, now) {
    const d = sim.decoy;
    let n = 0;
    if (d) {
      const cars = sim.police.filter((c) => c.state === "active" && c.lureUntil != null && now - (c.luredAt ?? -9) < 1.6);
      if (sim.destroyer?.lureUntil != null && now - (sim.destroyer.luredAt ?? -9) < 1.6) cars.push(sim.destroyer);
      for (const c of cars) {
        if (n >= this.lureArrows.length) break;
        const a = this.lureArrows[n++], t = now - c.luredAt;
        a.visible = true;
        a.position.set(c.x, (c.y || 0) + 3.6 + 0.3 * Math.sin(now * 8), c.z);
        a.rotation.set(0, Math.atan2(d.x - c.x, d.z - c.z), 0);
        a.scale.setScalar(Math.min(1, t * 6) * (c === sim.destroyer ? 1.5 : 1));
      }
    }
    for (; n < this.lureArrows.length; n++) this.lureArrows[n].visible = false;
  }
  // The decoy off screen: where a HUD marker goes on the screen edge (0..1
  // from the top left), the arrow's direction and the distance; null while
  // it is on screen or there is none.
  decoyMark(sim, camera) {
    const d = sim.decoy, p = sim.player;
    if (!d || !camera || sim.result) return null;
    const v = this.v3.set(d.x, (d.y || 0) + 0.8, d.z).project(camera);
    const behind = v.z > 1;
    if (!behind && Math.abs(v.x) < 0.92 && Math.abs(v.y) < 0.88) return null;
    const h = this.h3.set(p.x, (p.y || 0) + 0.8, p.z).project(camera);
    let x = v.x - h.x, y = v.y - h.y;
    if (behind) (x = -x), (y = -y);
    const k = 1 / Math.max(Math.abs(x) / 0.9, Math.abs(y) / 0.8, 1e-6);
    return { sx: 0.5 + (h.x + x * k) * 0.5, sy: 0.5 - (h.y + y * k) * 0.5, angle: (Math.atan2(x, y) * 180) / Math.PI, hx: 0.5 + h.x * 0.5, hy: 0.5 - h.y * 0.5, dx: x * camera.aspect, dy: -y, distance: Math.round(Math.hypot(d.x - p.x, d.z - p.z)) };
  }
  updateGiant(sim, now, model) {
    const g = sim.abilities?.giant;
    this.glow.visible = !!g;
    if (!g) return;
    const k = sim.vehicleScale || 1;
    this.glow.position.set(model.position.x, (sim.player.y || 0) + 0.1, model.position.z);
    this.glow.scale.setScalar(2.6 * k + 0.2 * Math.sin(now * 8));
    this.glow.material.opacity = 0.18 + 0.12 * Math.sin(now * 6);
  }
  // The blade: one rig per car model (built on first use, from the model's
  // own front and width), a child of the model so it follows every pose.
  bladeRig(model) {
    if (this.blades.has(model)) return this.blades.get(model);
    const pos = model.position.clone(), rot = model.rotation.clone(), sc = model.scale.clone();
    model.position.set(0, 0, 0);
    model.rotation.set(0, 0, 0);
    model.scale.set(1, 1, 1);
    model.updateMatrixWorld(true);
    const box = new THREE.Box3();
    model.traverse((o) => {
      if (!o.isMesh || o.userData?.xray || o.material?.transparent || o.userData?.bladePart) return;
      o.geometry.computeBoundingBox?.();
      const b = o.geometry.boundingBox?.clone().applyMatrix4(o.matrixWorld);
      if (b) box.union(b);
    });
    model.position.copy(pos);
    model.rotation.copy(rot);
    model.scale.copy(sc);
    model.updateMatrixWorld(true);
    this.stripes ||= stripeTexture();
    const W = Math.max(2.4, box.max.x - box.min.x + 0.5), H = 0.95;
    const g = new THREE.Group();
    g.name = "bulldozer-blade";
    // Hinged at the front armour, low: it unfolds forward and down.
    const hinge = new THREE.Group();
    hinge.position.set(0, box.min.y + 0.55, box.min.z + 0.15);
    g.add(hinge);
    const face = new THREE.MeshStandardMaterial({ map: this.stripes, roughness: 0.55, metalness: 0.35 });
    face.map.repeat.set(W / 1.2, 1);
    const dark = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.6, metalness: 0.5 });
    const yellow = new THREE.MeshStandardMaterial({ color: 0xf2b90f, roughness: 0.5, metalness: 0.3 });
    const blade = new THREE.Group();
    blade.position.set(0, 0, -0.75);
    const plate = new THREE.Mesh(new THREE.BoxGeometry(W, H, 0.16), [yellow, yellow, yellow, yellow, dark, face]);
    // (BoxGeometry faces: +x, -x, +y, -y, +z, -z; the striped one faces out.)
    plate.castShadow = true;
    const edge = new THREE.Mesh(new THREE.BoxGeometry(W + 0.1, 0.12, 0.3), dark);
    edge.position.set(0, -H / 2 + 0.02, -0.06);
    const lip = new THREE.Mesh(new THREE.BoxGeometry(W + 0.1, 0.1, 0.28), yellow);
    lip.position.set(0, H / 2, 0.02);
    const sideL = new THREE.Mesh(new THREE.BoxGeometry(0.1, H, 0.5), yellow);
    sideL.position.set(-W / 2, 0, 0.15);
    const sideR = sideL.clone();
    sideR.position.x = W / 2;
    blade.add(plate, edge, lip, sideL, sideR);
    hinge.add(blade);
    for (const sx of [-1, 1]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.9), dark);
      arm.position.set(sx * W * 0.3, 0, -0.35);
      hinge.add(arm);
      const ram = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.7, 8), new THREE.MeshStandardMaterial({ color: 0xc9ccd2, metalness: 0.8, roughness: 0.3 }));
      ram.rotation.x = Math.PI / 2 - 0.5;
      ram.position.set(sx * W * 0.3, 0.25, -0.4);
      hinge.add(ram);
    }
    g.traverse((o) => o.isMesh && (o.userData.bladePart = true));
    g.visible = false;
    model.add(g);
    const rig = { g, hinge, blade, k: 0 };
    this.blades.set(model, rig);
    return rig;
  }
  updateBlade(sim, now, model) {
    const on = !!sim.blade;
    const known = this.blades.get(model);
    if (!on && !known) return;
    const rig = known || this.bladeRig(model);
    // Unfolding (deploy) and folding away: the hinge swings the blade from
    // flat against the armour (pointing up) to upright in front; the
    // blade widens out from the armour's width.
    const target = on ? 1 : 0;
    // (On the game clock: a paused game holds it where it is.)
    const step = Math.max(0, Math.min(0.1, now - (rig.at ?? now)));
    rig.at = now;
    const dk = (on ? 1 / (ITEMS.bulldozer.deploy || 0.45) : 1 / 0.35) * step;
    rig.k += Math.sign(target - rig.k) * Math.min(Math.abs(target - rig.k), dk);
    rig.g.visible = rig.k > 0.01;
    if (!rig.g.visible) return;
    const e = ease(rig.k);
    rig.hinge.rotation.x = -(1 - e) * 1.35;
    rig.hinge.scale.set(0.55 + 0.45 * e, 0.6 + 0.4 * e, 0.4 + 0.6 * e);
    rig.blade.position.y = (1 - e) * 0.25;
  }
  // (Graphics switched: the decoy's model and the blades are built again
  // for the new car models.)
  dropModels() {
    for (const rig of this.blades.values()) {
      rig.g.parent?.remove(rig.g);
      disposeTree(rig.g);
    }
    this.blades.clear();
    this.stripes = null;
    // (Its geometry and materials may be shared with the player's car:
    // removed, not freed.)
    if (this.decoyModel) {
      this.scene.remove(this.decoyModel);
      this.decoyModel = null;
    }
    for (const m of this.decoyMats) m.dispose();
    this.decoyMats = [];
  }
  dispose() {
    for (const rig of this.blades.values()) {
      rig.g.parent?.remove(rig.g);
      disposeTree(rig.g);
    }
    this.blades.clear();
    if (this.decoyModel) this.scene.remove(this.decoyModel);
    for (const m of this.decoyMats) m.dispose();
    this.scene.remove(this.group);
    disposeTree(this.group);
  }
}
