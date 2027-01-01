// COIN RUSH: the three coin carriers on screen. The same coin van as the
// TARGET (cartoon.js targetCar, one model: every van shares its geometry)
// in its own colour (gold, blue, green: per-van materials that repaint the
// van's blue body and navy roof, nothing else, no shared material
// touched). Over each van a badge in its colour with the BIG COINS it
// still carries, and a ring on the road; a flash on every valid hit;
// light smoke from the third hit, heavy black smoke from the fourth; the
// fifth blows it up (the explosion and the burnt-out wreck are the
// ordinary ones: effects.js, WreckRenderer). No marker once it is gone.
import * as THREE from "three";
import { look, sizeVehicle } from "./view-test.js";
import { targetCar } from "./cartoon.js";
import { wreckPose } from "./wrecks.js";
import { CONFIG } from "../game/config.js";
import { RUSH } from "../game/coinrush.js";

// The van's own paint (cartoon.js targetCar): what gets repainted.
const BLUE = 0x2eaaff, NAVY = 0x1667d9;

// Per-van copy of a material that swaps the van's blue / navy for this
// van's body / roof colour: vertex colours (the baked van) in the shader,
// a plain colour directly.
function tinted(mat, palette, cache) {
  if (cache.has(mat)) return cache.get(mat);
  let out = mat;
  if (mat.vertexColors) {
    out = mat.clone();
    const from1 = new THREE.Color(BLUE), from2 = new THREE.Color(NAVY);
    const to1 = new THREE.Color(palette.body), to2 = new THREE.Color(palette.roof);
    const prev = mat.onBeforeCompile;
    out.onBeforeCompile = (shader, renderer) => {
      prev?.call(out, shader, renderer);
      Object.assign(shader.uniforms, {
        rFrom1: { value: from1 }, rFrom2: { value: from2 }, rTo1: { value: to1 }, rTo2: { value: to2 },
      });
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nuniform vec3 rFrom1, rFrom2, rTo1, rTo2;")
        .replace(
          "#include <color_vertex>",
          `#include <color_vertex>
#ifdef USE_COLOR
  { vec3 c0 = vColor.rgb;
    // (Same hue as the van's blue / navy at any shade: the detailed build
    // bakes its shading into the paint. Repainted at the same shade.)
    float k1 = dot(c0, rFrom1) / dot(rFrom1, rFrom1);
    float k2 = dot(c0, rFrom2) / dot(rFrom2, rFrom2);
    if (k1 > 0.2 && k1 < 1.2 && distance(c0, rFrom1 * k1) < 0.03 * k1 + 0.006) vColor.rgb = rTo1 * k1;
    else if (k2 > 0.2 && k2 < 1.2 && distance(c0, rFrom2 * k2) < 0.03 * k2 + 0.006) vColor.rgb = rTo2 * k2; }
#endif`,
        );
    };
    const key = mat.customProgramCacheKey?.bind(mat);
    out.customProgramCacheKey = () => (key ? key() : "") + "|carrier-" + palette.id;
  } else if (mat.color && !mat.map) {
    const hex = mat.color.getHex();
    if (hex === BLUE || hex === NAVY) {
      out = mat.clone();
      out.color.setHex(hex === BLUE ? palette.body : palette.roof);
    }
  }
  cache.set(mat, out);
  return out;
}
function paint(root, palette) {
  if (palette.body === BLUE) return root; // (the blue van as built)
  const cache = new Map();
  root.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    o.material = Array.isArray(o.material) ? o.material.map((m) => tinted(m, palette, cache)) : tinted(o.material, palette, cache);
  });
  return root;
}
// A copy of the van that shares its geometry (the roof coin found again
// by name: userData is not cloned).
function copyVan(base) {
  const coin = base.userData.coin;
  base.userData.coin = null;
  if (coin) coin.name = "roof-coin";
  const out = base.clone();
  base.userData.coin = coin;
  out.userData.coin = out.getObjectByName("roof-coin") || null;
  return out;
}

// The badge over a van: a disc in its colour, the coins it still carries.
function badge(color) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, depthTest: false, depthWrite: false, transparent: true, toneMapped: false });
  const sprite = new THREE.Sprite(mat);
  sprite.renderOrder = 20;
  sprite.scale.setScalar(2.6);
  const draw = (n) => {
    const g = canvas.getContext("2d");
    if (!g) return;
    g.clearRect(0, 0, 128, 128);
    g.beginPath();
    g.arc(64, 60, 50, 0, Math.PI * 2);
    g.fillStyle = color;
    g.fill();
    g.lineWidth = 9;
    g.strokeStyle = "#ffffff";
    g.stroke();
    g.beginPath();
    g.moveTo(48, 108);
    g.lineTo(80, 108);
    g.lineTo(64, 126);
    g.closePath();
    g.fillStyle = "#ffffff";
    g.fill();
    g.fillStyle = "#102a32";
    g.font = "900 64px 'Barlow Condensed', Impact, sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(String(n), 64, 64);
    tex.needsUpdate = true;
  };
  return { sprite, draw };
}

class CarrierView {
  constructor(scene, palette, base) {
    this.palette = palette;
    this.group = new THREE.Group();
    this.group.visible = false;
    scene.add(this.group);
    this.car = paint(copyVan(base), palette);
    this.group.add(this.car);
    const b = badge(palette.mark);
    this.badge = b.sprite;
    this.drawBadge = b.draw;
    this.shown = null;
    this.group.add(this.badge);
    this.ring = new THREE.Mesh(
      new THREE.RingGeometry(2.6, 3.2, 28),
      new THREE.MeshBasicMaterial({ color: palette.body, transparent: true, opacity: 0.6, depthWrite: false }),
    );
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.position.y = 0.16;
    this.group.add(this.ring);
    const puff = new THREE.IcosahedronGeometry(1, 0);
    this.smokeMat = new THREE.MeshLambertMaterial({ color: 0x6a676c, flatShading: true, transparent: true, opacity: 0.85 });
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
    this.reset();
  }
  setModel(base, fleet = null) {
    const old = this.car;
    this.car = fleet ? fleet.carrier(this.palette, base.userData.coin) : paint(copyVan(base), this.palette);
    this.car.position.copy(old.position);
    this.car.rotation.copy(old.rotation);
    this.car.visible = old.visible;
    this.group.remove(old);
    this.group.add(this.car);
  }
  reset() {
    this.group.visible = false;
    this.lastEvent = 0;
    this.flashAt = -9;
    this.shake = 0;
    for (const s of this.smoke) s.m.visible = false;
    this.flash.visible = false;
  }
  update(sim, t, kick) {
    if (!t) {
      if (this.group.visible) this.reset();
      return;
    }
    const now = sim.elapsed, c = t.carrier;
    for (const e of sim.events) {
      if (e.id <= this.lastEvent || e.type !== "targetHit" || e.carrier !== c.id) continue;
      this.lastEvent = e.id;
      this.flashAt = now;
      this.flash.position.set(e.x, 1.1, e.z);
      this.flashSize = 1 + Math.min(2.2, e.strength * 0.12);
      this.shake = Math.min(1, e.strength / 14);
      kick?.(Math.min(0.5, 0.12 + e.strength / 40));
    }
    const ft = now - this.flashAt;
    this.flash.visible = ft < 0.2;
    if (this.flash.visible) {
      this.flash.scale.setScalar(this.flashSize * (0.6 + ft * 4));
      this.flash.material.opacity = 1 - ft / 0.2;
    }
    this.shake *= 0.85;
    this.group.visible = true;
    this.group.position.set(t.x, t.y || 0, t.z);
    const wrecked = t.state === "wrecked";
    sizeVehicle(this.car);
    if (wrecked) {
      const age = now - t.wreckedAt;
      const pose = wreckPose(age);
      this.car.position.y = pose.y * look.car;
      this.car.rotation.set(pose.pitch, t.angle, pose.roll);
      this.car.visible = age < CONFIG.wreckSeconds;
      this.badge.visible = this.ring.visible = false;
    } else {
      const sway = this.shake * Math.sin(now * 60) * 0.08;
      this.car.position.y = 0;
      this.car.rotation.set(0, t.angle + sway, sway * 0.6);
      this.car.visible = true;
      this.badge.visible = this.ring.visible = true;
      if (this.shown !== c.stock) {
        this.shown = c.stock;
        this.drawBadge(c.stock);
      }
      this.badge.position.y = 6.1 * look.car + 0.2 * Math.sin(now * 4 + c.id);
      if (this.car.userData.coin) this.car.userData.coin.rotation.y = now * 1.6;
      this.ring.scale.setScalar(1 + 0.1 * Math.sin(now * 6 + c.id));
    }
    // Damage smoke: none, light grey (hit 3), heavy black (hit 4).
    const stage = wrecked ? 0 : c.damage || 0;
    const n = stage === 2 ? 10 : stage === 1 ? 4 : 0;
    this.smokeMat.color.setHex(stage === 2 ? 0x2a282c : 0x8a878c);
    const fx = -Math.sin(t.angle), fz = -Math.cos(t.angle);
    this.smoke.forEach((s, i) => {
      s.m.visible = i < n;
      if (!s.m.visible) return;
      const ph = (now * (stage === 2 ? 1.2 : 0.8) + s.phase) % 1;
      s.m.position.set(t.x + fx * 1.4 + ph * 1.2, 1.2 + ph * (stage === 2 ? 4 : 2.6), t.z + fz * 1.4 + ph * 0.6);
      s.m.scale.setScalar((stage === 2 ? 0.35 + ph * 1.2 : 0.22 + ph * 0.7) * (1 - ph * 0.6));
    });
  }
}

export class CarrierRenderer {
  constructor(scene) {
    this.scene = scene;
    this.base = targetCar();
    this.views = RUSH.colors.map((p) => new CarrierView(scene, p, this.base));
  }
  // The material pass: the detailed van (one build shared by the three).
  setGfx(gfx) {
    const want = gfx?.on ? gfx : null;
    if (want === (this.gfx || null)) return;
    this.gfx = want;
    this.base = want ? want.model(targetCar) : targetCar();
    for (const v of this.views) v.setModel(this.base, this.fleet);
  }
  // The new look (fleet/fleet.js), or null.
  setFleet(fleet) {
    this.fleet = fleet;
    for (const v of this.views) v.setModel(this.base, fleet);
  }
  reset() {
    for (const v of this.views) v.reset();
  }
  update(sim, kick) {
    const list = sim.carriers || [];
    this.views.forEach((v, i) => v.update(sim, list[i] || null, kick));
  }
  // (Tests: what each van shows.)
  state() {
    return this.views.map((v) => ({ visible: v.group.visible, car: v.car.visible, badge: v.badge.visible, shown: v.shown, smoke: v.smoke.filter((s) => s.m.visible).length }));
  }
}
