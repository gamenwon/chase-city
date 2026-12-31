// Crash and collapse effects of the test look: lumps of wall and beams that
// fly and stay, clouds of dust, fire, its smoke, a shock ring, hot sparks, one
// flash of light. Three instanced meshes, one picture (downtown/fx.webp),
// every piece from a pool made once: nothing is created while driving.
// How much of it there is goes by how much came down, how much is in the
// air already, and the quality option.
import * as THREE from "three";
import fxUrl from "../../render/downtown/fx.webp";
import { FX, FX_COLS, FX_ROWS } from "../../render/downtown/fxart.js";

// (Dice of its own: the game's must fall the same in every look.)
let seed = 4711;
const dice = () => ((seed = (Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0) / 4294967296);
const around = (r) => (dice() - 0.5) * 2 * r;
const RUBBLE = [0xa94833, 0x8a3d2c, 0xaaa294, 0x7c3527, 0xe0d3b4, 0x8d8478, 0xb5604a].map((h) => new THREE.Color(h)), BEAM = new THREE.Color(0x3a3a44);
const DUST = [0xc9b79c, 0xb9ada0, 0xd6c6aa, 0xa9a099].map((h) => new THREE.Color(h)), SMOKE = [0x4a4248, 0x37323a].map((h) => new THREE.Color(h)), WHITE = new THREE.Color(0xfff1d8), HOT = new THREE.Color(1.28, 1.2, 1.1), FLASH = new THREE.Color(2.4, 1.45, 0.5), GLOW = new THREE.Color(2.2, 0.85, 0.22), WARM = new THREE.Color(1.5, 0.55, 0.16);
// Most clouds, pieces and sparks at once, and how many screenfuls the clouds
// may cover together, by the option's budget (presets.js).
export const LIMITS = (budget) => (budget < 0.5 ? { clouds: 64, bits: 130, sparks: 110, cover: 0.9 } : budget < 0.9 ? { clouds: 120, bits: 260, sparks: 220, cover: 1.8 } : { clouds: 180, bits: 420, sparks: 340, cover: 3 });
const MAX = LIMITS(1);
const pool = (n, make) => Object.assign(Array.from({ length: n }, make), { next: 0 });

export class StreetFx {
  constructor(view) {
    this.view = view, (this.on = false), (this.budget = 1), (this.limits = MAX), (this.seen = 0), (this.speed = [0, 0]);
    const inst = (g, m, n) => { const q = new THREE.InstancedMesh(g, m, n); (q.frustumCulled = false), (q.count = 0), (q.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3)), view.scene.add(q); return q; };
    this.bits = inst(lumpGeometry(), new THREE.MeshStandardMaterial({ roughness: 0.95, flatShading: true }), MAX.bits);
    this.bits.castShadow = this.bits.receiveShadow = true;
    const map = Object.assign(new THREE.TextureLoader().load(fxUrl), { colorSpace: THREE.SRGBColorSpace });
    this.dust = inst(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false }), MAX.clouds);
    this.dust.material.userData.sign = false;
    // (x: how solid, y: which picture; below 0: mirrored)
    this.look = new THREE.InstancedBufferAttribute(new Float32Array(MAX.clouds * 2), 2);
    this.dust.geometry.setAttribute("aLook", this.look);
    this.dust.material.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec2 aLook;\nvarying float vA;")
        .replace("#include <uv_vertex>", `#include <uv_vertex>\n  float tile = abs(aLook.y) - 1.;\n  vMapUv = (vec2(mod(tile, ${FX_COLS}.), ${FX_ROWS - 1}. - floor(tile / ${FX_COLS}.)) + vec2(aLook.y < 0. ? 1. - uv.x : uv.x, uv.y) * .98 + .01) / vec2(${FX_COLS}., ${FX_ROWS}.);\n  vA = aLook.x;`);
      s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vA;").replace("#include <opaque_fragment>", "diffuseColor.a *= vA;\n#include <opaque_fragment>");
    };
    this.dust.renderOrder = 6;
    this.sparks = inst(new THREE.BoxGeometry(0.075, 0.075, 1), new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }), MAX.sparks);
    this.sparks.renderOrder = 7;
    this.light = null; // (made only when the preset has it)
    this.flash = 0;
    const p = () => ({ on: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, age: 0, life: 1, wait: 0 });
    this.clouds = pool(MAX.clouds, () => ({ ...p(), size: 1, grow: 1, solid: 1, tile: 0, turn: 0, flat: false, drag: 1, lift: 0, c: WHITE, near: 0, tone: 1, heat: 0, bright: false }));
    this.pieces = pool(MAX.bits, () => ({ ...p(), rx: 0, ry: 0, rz: 0, spin: 0, w: 1, h: 1, d: 1, c: WHITE, burn: 0, puff: 0 }));
    this.hot = pool(MAX.sparks, () => ({ ...p(), r: 1, g: 1, b: 1 }));
    this.spare = { ...this.clouds[0] }; // (what found no place goes here, unseen)
    this.order = [], (this.trails = pool(12, () => ({ left: 0, fire: 0, spit: 0, every: 0.3, t: 0, x: 0, z: 0, w: 1, d: 1 })));
    this.o = new THREE.Object3D(), (this.c = new THREE.Color()), (this.v = new THREE.Vector3()), (this.cam = new THREE.Vector3()), (this.fwd = new THREE.Vector3());
  }
  reset() {
    for (const l of [this.clouds, this.pieces, this.hot]) { l.next = 0; for (const q of l) q.on = 0; }
    for (const t of this.trails) t.left = t.fire = 0;
    (this.seen = 0), (this.flash = 0), (this.stats = { covered: 0, clouds: 0 });
    this.o.scale.setScalar(0), this.o.updateMatrix();
    for (const m of [this.bits, this.dust, this.sparks]) m.count = 0;
  }
  set(on, { budget = 1, light = false } = {}) {
    this.on = on, (this.budget = budget), (this.limits = LIMITS(budget)), this.reset();
    for (const m of [this.bits, this.dust, this.sparks]) m.visible = on;
    if (light && !this.light) this.light = new THREE.PointLight(0xffa04a, 0, 34, 1.6), this.view.scene.add(this.light);
    if (this.light) this.light.visible = on && light;
    // (The game's own fire, bright enough to spill light.)
    this.view.effects.fire.mesh.material.color.setRGB(...(on ? [2.1, 1.25, 0.8] : [1, 1, 1])), this.view.effects.glow.mesh.material.color.setRGB(...(on ? [0.6, 0.4, 0.24] : [1, 1, 1]));
  }
  // The next free one of a pool (or the oldest), within the option's limit.
  take(list, limit) { const q = list[list.next % limit]; list.next = (list.next + 1) % limit; return (q.on = 1), (q.age = 0), (q.wait = 0), q; }
  // A place for a cloud: a free one; else the one furthest through its life,
  // but never for a small one (small: a third stays kept for large ones).
  place(small) {
    const list = this.clouds, n = this.limits.clouds, most = small ? n * 0.66 : n;
    let used = 0, free = null, old = list[0];
    for (let i = 0; i < n; i++) { const q = list[i]; if (!q.on) free ||= q; else used++, q.age / q.life > old.age / old.life && (old = q); }
    if (small && (used >= most || !free)) return this.spare;
    const q = free || old;
    return (q.on = 1), (q.age = q.wait = 0), q;
  }
  cloud(x, y, z, vx, vy, vz, size, life, { grow = 1.5, solid = 0.95, tiles = FX.dust, c = DUST[(dice() * 4) | 0], wait = 0, drag = 1.6, lift = 0.4, flat = false, heat = 0, bright = false, small = false } = {}) {
    const q = this.place(small), tile = Array.isArray(tiles) ? tiles[(dice() * tiles.length) | 0] : tiles;
    return Object.assign(q, { x, y, z, vx, vy, vz, size, life, grow, solid, c, wait, drag, lift, flat, heat, bright, tile: (tile + 1) * (dice() < 0.5 || flat ? 1 : -1), turn: flat ? 0 : around(bright ? 3 : 0.35), tone: 0.86 + dice() * 0.2 });
  }
  piece(x, y, z, vx, vy, vz, w, h, d, c) { return Object.assign(this.take(this.pieces, this.limits.bits), { x, y, z, vx, vy, vz, w, h, d, c, burn: 0, puff: 0, rx: dice() * 6, ry: dice() * 6, rz: dice() * 6, spin: (2 + dice() * 7) / Math.max(0.6, w) }); }
  // A burst of fire: tongues outwards, light on the ground, sparks. size in
  // metres.
  blaze(x, y, z, size, { n = 4, wait = 0, dir = [0, 0], glow = true } = {}) {
    for (let i = 0; i < n; i++) { const a = dice() * 6.283, o = size * (0.4 + dice() * 1.1); this.cloud(x + Math.sin(a) * size * 0.25, y + around(size * 0.3), z + Math.cos(a) * size * 0.25, Math.sin(a) * o + dir[0] * o * 1.4, 0.8 + dice() * size, Math.cos(a) * o + dir[1] * o * 1.4, size * (1.15 + dice() * 0.7), 0.42 + dice() * 0.32, { tiles: FX.fire, c: HOT, grow: 0.85, solid: 1, wait: wait + i * 0.035, lift: 2.4, bright: true }); }
    if (glow) this.cloud(x, 0.5, z, 0, 0, 0, size * 3.6, 0.5, { tiles: FX.glow, c: GLOW, grow: 0.7, solid: 0.6, wait, flat: true, bright: true });
  }
  // How much more of it the air can take: 1 empty … 0.3 full.
  get room() { let n = 0; for (const q of this.clouds) n += q.on; return 1 - 0.7 * Math.min(1, n / this.limits.clouds); }
  // A wall hit but standing: a puff, chips, a short flash.
  knock({ x, y = 3.6, z, dir = [0, 1], power = 0.5 }) {
    if (!this.on) return;
    const k = this.budget;
    this.cloud(x, y, z, 0, 0, 0, 3 + power * 2, 0.16, { tiles: FX.flash, c: FLASH, grow: 0.8, solid: 1, bright: true });
    this.blaze(x, y - 0.6, z, 1.3 + power * 0.9, { n: 2 + Math.round(2 * k), dir });
    for (let i = 0; i < 2 + 4 * power * k; i++) this.cloud(x + around(0.6), y + around(0.7), z + around(0.6), dir[0] * (2 + dice() * 3) + around(1.2), 0.4 + dice(), dir[1] * (2 + dice() * 3) + around(1.2), 1 + dice() * 0.9 * (1 + power), 0.5 + dice() * 0.45);
    for (let i = 0; i < (6 + 10 * power) * k; i++) { const s = 0.1 + dice() * 0.2; this.piece(x + around(0.5), y + around(0.8), z + around(0.5), dir[0] * (2 + dice() * 5) + around(2.5), 1.5 + dice() * 4, dir[1] * (2 + dice() * 5) + around(2.5), s * 1.5, s, s, RUBBLE[(dice() * 7) | 0]); }
    this.spray(x, y, z, dir[0] * 6, dir[1] * 6, (16 + 20 * power) * k, 4.6, 2.1, 0.5);
  }
  // Parts of a building coming down together. cells: [{ x, z, w, d }] in
  // the world; time: how long they take to fall; size: 0 (one part) … 1 (the
  // whole building).
  collapse({ cells, h, blow, size = 0, time = 0.7 }) {
    if (!this.on || !cells.length) return;
    const k = this.budget, room = this.room, n = cells.length, side = [-blow.z, blow.x];
    let cx = 0, cz = 0, x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (const c of cells) (cx += c.x / n), (cz += c.z / n), (x0 = Math.min(x0, c.x - c.w / 2)), (x1 = Math.max(x1, c.x + c.w / 2)), (z0 = Math.min(z0, c.z - c.d / 2)), (z1 = Math.max(z1, c.z + c.d / 2));
    const W = x1 - x0, D = z1 - z0, any = () => cells[(dice() * n) | 0], many = (a) => Math.max(1, Math.round(a * (0.45 + 0.55 * k) * room));
    this.cloud(cx - blow.x * D * 0.4, 1.6, cz - blow.z * D * 0.4, 0, 0, 0, 6 + size * 7, 0.18, { tiles: FX.flash, c: FLASH, grow: 0.8, solid: 1, bright: true });
    this.fires(cells, h, blow, size, time);
    // The first bang: dust out of the wall where it was struck.
    for (let i = 0; i < many(7 + size * 6); i++) { const c = any(), o = 3 + dice() * 5; this.cloud(c.x, 0.8 + dice() * 3, c.z, -blow.x * o * 0.5 + side[0] * around(4), 0.6 + dice() * 1.2, -blow.z * o * 0.5 + side[1] * around(4), 2.4 + dice() * 1.6 + size * 1.6, 0.8 + dice() * 0.6, { grow: 1.3, heat: 0.9 }); }
    // It comes down: dust from storey after storey, lower and lower.
    for (let i = 0, m = many(13 + size * 26); i < m; i++) { const c = any(), t = i / m; this.cloud(c.x + around(c.w * 0.6), h * (1 - t) * (0.55 + dice() * 0.35) + 1, c.z + around(c.d * 0.6), around(1.6), -1.5 - dice() * 2, around(1.6), 3.1 + dice() * 1.6 + size * 2.3, 1 + dice() * 0.7 + size * 0.6, { wait: t * time + 0.12, grow: 1.1, lift: 1.4, heat: 0.75 }); }
    // It lands: a ring along the ground, and a low roll of dust outwards.
    if (n > 1) this.cloud(cx, 0.55, cz, 0, 0, 0, 5 + size * 9, 0.32, { tiles: FX.ring, c: DUST[2], grow: 1.6, solid: 0.55, wait: time * 0.75, flat: true });
    for (let i = 0, m = many(8 + size * 18); i < m; i++) { const a = (i / m) * 6.283 + around(0.2), o = 4 + dice() * 3 + size * 5, s = Math.sin(a), u = Math.cos(a); this.cloud(cx + s * W * 0.4, 0.8 + dice() * 0.5, cz + u * D * 0.4, s * o, 0.3, u * o, 2.3 + dice() * 1.2 + size * 2, 1 + dice() * 0.5 + size * 0.9, { wait: time * (0.7 + dice() * 0.15), grow: 1.5, drag: 2.2, lift: 0.5 }); }
    // Pieces: a few as big as a door, seen through the dust, many small.
    const big = many(2 + size * 8), small = Math.round((14 + size * 60) * k * (0.5 + 0.5 * room));
    for (let i = 0; i < big; i++) { const c = any(), s = 0.75 + dice() * 0.75, o = 2.5 + dice() * 4 + size * 2, a = around(1.2), u = Math.cos(a), q = Math.sin(a); const p = this.piece(c.x + around(c.w / 2), 1.5 + dice() * h * 0.7, c.z + around(c.d / 2), (blow.x * u - blow.z * q) * o, 2 + dice() * 4, (blow.x * q + blow.z * u) * o, s * 1.25, s * 0.7, s, RUBBLE[[0, 2, 5, 1][i % 4]]); (p.wait = dice() * time * 0.6), i % 2 || (p.burn = 1.3); }
    for (let i = 0; i < small; i++) {
      const c = any(), a = around(size > 0.6 ? 3.1 : 1), u = Math.cos(a), q = Math.sin(a), y = 0.6 + dice() * h * 0.8, o = 1.5 + dice() * (3 + Math.min(20, blow.speed) * 0.38), beam = dice() < 0.1, s = 0.14 + dice() ** 2 * 0.5;
      const p = this.piece(c.x + around(c.w / 2), y, c.z + around(c.d / 2), (blow.x * u - blow.z * q) * o, dice() * 5 - y * 0.12, (blow.x * q + blow.z * u) * o, beam ? 0.1 : s * 1.4, beam ? 0.1 : s, beam ? 1.3 + dice() : s * 1.1, beam ? BEAM : RUBBLE[(dice() * 7) | 0]);
      p.wait = dice() * time * 0.7;
    }
    this.spray(cx, 1.5 + dice() * 2, cz, blow.x * 7, blow.z * 7, (30 + size * 40) * k, 4.8, 2.1, 0.5);
    // Afterwards a little still rises from the heap.
    const t = this.trails[this.trails.next]; (this.trails.next = (this.trails.next + 1) % 12), Object.assign(t, { left: 1.6 + size * 2.4 + time, fire: 4 + size * 4 + time, spit: -time, every: 0.42 / (0.5 + k), t: -time * 1.2, x: cx, z: cz, w: W, d: D });
  }
  // What burns while it comes down: bursts out of the open sides from storey
  // to storey, one large one where it lands.
  fires(cells, h, blow, size, time) {
    const k = this.budget, n = cells.length, bangs = Math.max(2, Math.round((2 + size * 5) * (0.5 + 0.5 * k)));
    for (let i = 0; i < bangs; i++) {
      const c = cells[(dice() * n) | 0], t = i / bangs, side = dice() < 0.5 ? [1, 0] : [0, 1], y = h * (0.12 + 0.62 * (i % 2 ? t : 1 - t));
      this.blaze(c.x + side[0] * c.w * 0.6, y, c.z + side[1] * c.d * 0.6, 1.9 + dice() * 0.8 + size * 1.1, { n: 2 + Math.round(2 * k), wait: 0.04 + t * time * 0.85, dir: side, glow: y < h * 0.4 });
      this.spray(c.x + side[0] * c.w, y, c.z + side[1] * c.d, side[0] * 12, side[1] * 12, 9 * k, 4.8, 2.3, 0.5);
    }
    const c = cells[(n / 2) | 0];
    this.blaze(c.x, 1.4, c.z, 2.4 + size * 2.2, { n: 3 + Math.round((2 + size * 4) * k), wait: time * 0.72 });
    for (let i = 0; i < Math.round((2 + size * 4) * k); i++) this.cloud(c.x + around(2), 3 + dice() * 3, c.z + around(2), around(1.5), 3 + dice() * 2, around(1.5), 2 + dice() + size, 1.3 + dice() * 0.8, { tiles: FX.smoke, c: SMOKE[i % 2], lift: 2.6, solid: 0.7, wait: time * 0.5 + dice() * 0.5, heat: 0.8 });
    (this.flash = Math.max(this.flash, 0.45 + size * 0.5)), (this.at = [c.x, c.z]);
  }
  explode(e) {
    const k = this.budget, room = this.room;
    this.spray(e.x, 1.2, e.z, 0, 0, 60 * k, 4.8, 2.1, 0.5), this.blaze(e.x, 1.4, e.z, 3.4, { n: 4 + Math.round(4 * k) }), (this.flash = 1), (this.at = [e.x, e.z]);
    for (let i = 0; i < Math.round(9 * (0.4 + 0.6 * k) * room); i++) this.cloud(e.x + around(1.4), 1.2 + dice() * 2.4, e.z + around(1.4), around(2.4), 2 + dice() * 2.6, around(2.4), 2 + dice() * 1.2, 1.3 + dice() * 1.1, { tiles: FX.smoke, c: SMOKE[i % 2], lift: 2.2, solid: 0.8, heat: 0.9, wait: 0.05 + dice() * 0.25 });
  }
  spray(x, y, z, vx, vz, n, r, g, b) {
    for (let i = 0; i < n; i++) { const a = dice() * 6.3, s = 3 + dice() * 11; Object.assign(this.take(this.hot, this.limits.sparks), { x, y, z, vx: vx * 0.4 + Math.cos(a) * s, vy: 2 + dice() * 8, vz: vz * 0.4 + Math.sin(a) * s, life: 0.35 + dice() * 0.6, r, g, b, ember: 0 }); }
  }
  update(sim, dt) {
    if (!this.on) return;
    const p = sim.player, night = this.view.tod === "night", k = this.budget, o = this.o, c = this.c;
    // A sudden loss of speed is a knock: sparks where the car's nose is.
    const hit = Math.hypot(p.vx - this.speed[0], p.vz - this.speed[1]);
    if (dt && hit > 4.5) { const s = Math.hypot(...this.speed) || 1, x = p.x + (this.speed[0] / s) * 1.5, z = p.z + (this.speed[1] / s) * 1.5; this.spray(x, 0.7, z, this.speed[0] * 0.5, this.speed[1] * 0.5, Math.min(34, hit * 2.4) * k, 3.4, 1.7, 0.5), this.cloud(x, 0.6, z, 0, 0.6, 0, 1.3, 0.7); }
    this.speed[0] = p.vx, (this.speed[1] = p.vz);
    for (const e of sim.events) if (e.id > this.seen) (this.seen = e.id), e.type === "explosion" && this.explode(e);
    this.flash *= Math.exp(-dt * 4.5);
    if (this.light) (this.light.intensity = this.flash * 420), this.at && this.light.position.set(this.at[0], 3.5, this.at[1]);
    for (const t of this.trails) if (t.left > 0) { (t.t += dt), (t.left -= dt); if (t.t > t.every) (t.t = 0), this.cloud(t.x + around(t.w * 0.4), 0.8, t.z + around(t.d * 0.4), around(0.5), 0.5, around(0.5), 1.6 + dice(), 1.5, { solid: 0.34, lift: 0.9, grow: 1.2, small: true }); }
    // Small flames on the heap for a few seconds, embers rising from them.
    for (const t of this.trails) if (t.fire > 0) {
      (t.fire -= dt), (t.spit += dt);
      if (t.spit < 0.13 / (0.45 + 0.55 * k)) continue;
      t.spit = 0;
      const i = (dice() * 3) | 0, x = t.x + (i - 1) * t.w * 0.27, z = t.z + ((i * 2) % 3 - 1) * t.d * 0.27, f = Math.min(1, t.fire / 1.2);
      this.cloud(x + around(0.25), 1.6, z + around(0.25), around(0.3), 1.6, around(0.3), (1.6 + dice() * 1.1) * (0.4 + 0.6 * f), 0.34 + dice() * 0.2, { tiles: FX.fire, c: HOT, grow: 0.5, solid: 1, lift: 2.6, bright: true, small: true });
      if (dice() < 0.7) Object.assign(this.take(this.hot, this.limits.sparks), { x: x + around(0.6), y: 1.2, z: z + around(0.6), vx: around(1.2), vy: 2.5 + dice() * 3, vz: around(1.2), life: 0.9 + dice() * 0.9, r: 4.6, g: 1.7, b: 0.35, ember: 1 });
    }
    this.movePieces(dt), this.moveClouds(p, dt, night);
    let n = 0;
    for (const s of this.hot) {
      if (!s.on) continue;
      if ((s.age += dt) >= s.life) { s.on = 0; continue; }
      (s.vy -= (s.ember ? 0.5 : 20) * dt), (s.x += s.vx * dt), (s.y = Math.max(0.15, s.y + s.vy * dt)), (s.z += s.vz * dt);
      const v = Math.hypot(s.vx, s.vy, s.vz), f = 1 - s.age / s.life;
      o.position.set(s.x, s.y, s.z), o.lookAt(this.v.set(s.x + s.vx, s.y + s.vy, s.z + s.vz)), o.scale.set(1, 1, s.ember ? 0.16 : Math.min(1.5, v * 0.075)), o.updateMatrix();
      this.sparks.setMatrixAt(n, o.matrix), this.sparks.setColorAt(n++, c.setRGB(s.r * f, s.g * f * f, s.b * f * f));
    }
    (this.sparks.count = n), n && (this.sparks.instanceMatrix.needsUpdate = this.sparks.instanceColor.needsUpdate = true);
  }
  // Pieces fall, bounce once or twice, then lie where they are (and cost
  // nothing more until their place in the pool is wanted again).
  movePieces(dt) {
    const o = this.o, m = this.bits, k = this.budget;
    let top = 0, any = false;
    this.pieces.forEach((b, i) => {
      if (!b.on) return;
      top = i + 1;
      if (b.on === 2) return;
      any = true;
      if (b.wait > 0) (b.wait -= dt), o.scale.setScalar(0);
      else {
        (b.vy -= 21 * dt), (b.x += b.vx * dt), (b.y += b.vy * dt), (b.z += b.vz * dt), (b.rx += b.spin * dt), (b.rz += b.spin * 0.6 * dt);
        if (b.burn > 0 && ((b.burn -= dt), (b.puff += dt) > 0.035 / k)) (b.puff = 0), this.cloud(b.x, b.y, b.z, 0, 0.5, 0, 0.7 + b.w * 0.45, 0.26, { tiles: FX.fire, c: HOT, grow: 0.35, solid: 0.95, bright: true, small: true });
        const g = 0.2 + b.h * 0.42;
        if (b.y < g) {
          const v = -b.vy;
          (b.y = g), (b.vy *= -0.3), (b.vx *= 0.5), (b.vz *= 0.5), (b.spin *= 0.4);
          if (b.w > 0.9 && v > 6) this.cloud(b.x, 0.5, b.z, 0, 0.5, 0, 1.2, 0.5, { solid: 0.6 });
          if (v < 2.6) (b.on = 2), (b.rx = Math.round(b.rx / Math.PI) * Math.PI + 0.12), (b.rz = Math.round(b.rz / Math.PI) * Math.PI - 0.1);
        }
        o.scale.set(b.w, b.h, b.d);
      }
      o.position.set(b.x, b.y, b.z), o.rotation.set(b.rx, b.ry, b.rz), o.updateMatrix(), m.setMatrixAt(i, o.matrix), m.setColorAt(i, b.c);
    });
    m.count = top;
    if (any) m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = true;
  }
  // Clouds grow, drift and thin out. One between the camera and the car (or
  // the road just ahead of it) stays thin; too many at once thin sooner.
  moveClouds(p, dt, night) {
    const o = this.o, c = this.c, V = this.view.camera, cam = V.getWorldPosition(this.cam), f = V.getWorldDirection(this.fwd), list = this.order, tall = 2 * Math.tan((V.fov * Math.PI) / 360) / V.zoom, wide = tall * V.aspect;
    list.length = 0;
    let cover = 0;
    const hurry = this.stats?.covered > this.limits.cover ? 2.2 : 1, ahead = 0.45;
    const lines = [[p.x, p.z, 0.2], [p.x + p.vx * ahead, p.z + p.vz * ahead, 0.45]];
    for (const d of this.clouds) {
      if (!d.on) continue;
      if (d.wait > 0) { d.wait -= dt; continue; }
      if ((d.age += dt * (d.age > d.life * 0.4 ? hurry : 1)) >= d.life) { d.on = 0; continue; }
      const drag = Math.exp(-d.drag * dt);
      (d.x += d.vx * dt), (d.y = Math.max(0.5, d.y + d.vy * dt)), (d.z += d.vz * dt), (d.vx *= drag), (d.vz *= drag), (d.vy += (d.lift - d.vy) * (1 - drag));
      const t = d.age / d.life;
      d.now = d.size * (d.flat ? 0.25 + d.grow * Math.sqrt(t) : 0.55 + d.grow * (1 - (1 - t) ** 2.2)), (d.near = (d.x - cam.x) * f.x + (d.y - cam.y) * f.y + (d.z - cam.z) * f.z);
      let a = Math.min(1, d.age * 14) * (d.flat || d.life < 0.2 ? (1 - t) ** 0.8 : Math.min(1, (1 - t) * 1.7) ** 1.3) * d.solid;
      if (d.bright && !d.flat) a = Math.min(1, (1 - t) * 2.6) * d.solid;
      if (!d.flat) for (const [x, z, least] of lines) {
        // How far the cloud's middle lies from the line camera – car.
        const lx = x - cam.x, ly = 0.8 - cam.y, lz = z - cam.z, L = Math.hypot(lx, ly, lz), s = ((d.x - cam.x) * lx + (d.y - cam.y) * ly + (d.z - cam.z) * lz) / L;
        if (s > L + 0.5) continue;
        const e = Math.hypot(d.x - cam.x - (lx / L) * s, d.y - cam.y - (ly / L) * s, d.z - cam.z - (lz / L) * s), r = d.now * 0.5 + 1.6;
        if (e < r) a *= least + (1 - least) * (e / r) ** 2;
      }
      (d.a = a), (cover += Math.min(1, (d.now * 0.62) ** 2 / (d.near * d.near * tall * wide))), d.bright && !d.flat && (d.near -= 1.6), list.push(d);
    }
    list.sort((a, b) => b.near - a.near);
    list.forEach((d, n) => {
      // (Drawn a little nearer the camera than it is: no hard edge where it
      // meets a wall or the ground.)
      const pull = d.flat ? 0 : Math.min(d.now * 0.45, 3) / Math.max(1, d.near);
      o.position.set(d.x + (cam.x - d.x) * pull, d.y + (cam.y - d.y) * pull, d.z + (cam.z - d.z) * pull);
      if (d.flat) o.rotation.set(-Math.PI / 2, 0, 0);
      else o.quaternion.copy(V.quaternion), o.rotateZ(d.turn);
      o.scale.setScalar(d.now * (1 - pull)), o.updateMatrix(), this.dust.setMatrixAt(n, o.matrix);
      if (d.bright) c.copy(d.c);
      else {
        c.copy(d.c).multiplyScalar(d.tone), night && ((c.r *= 0.34), (c.g *= 0.34), (c.b *= 0.42));
        // (Dust near the fire is lit by it at first.)
        const warm = d.heat * Math.max(0, 1 - (d.age / d.life) * 2.6);
        if (warm > 0) c.lerp(WARM, warm * 0.75);
      }
      this.dust.setColorAt(n, c);
      (this.look.array[n * 2] = d.a), (this.look.array[n * 2 + 1] = d.tile);
    });
    this.dust.count = list.length, (this.stats = { covered: cover, clouds: list.length });
    if (list.length) this.dust.instanceMatrix.needsUpdate = this.dust.instanceColor.needsUpdate = this.look.needsUpdate = true;
  }
}
// One crooked lump, about 1 x 1 x 1, for every piece that flies.
function lumpGeometry() {
  const g = new THREE.DodecahedronGeometry(0.58, 0), a = g.attributes.position;
  for (let i = 0; i < a.count; i++) { const [x, y, z] = [a.getX(i), a.getY(i), a.getZ(i)], k = 1 + 0.22 * Math.sin(x * 9.1 + z * 5.3) + 0.12 * Math.cos(y * 11 + x * 3); a.setXYZ(i, Math.max(-0.5, Math.min(0.5, x * k)), Math.max(-0.45, Math.min(0.45, y * k)), Math.max(-0.5, Math.min(0.5, z * k))); }
  return g.computeVertexNormals(), g;
}
