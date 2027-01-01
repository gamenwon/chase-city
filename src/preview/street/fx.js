// Crash and collapse effects of the test look, solid and faceted like the
// game's own explosions: lumps of wall and beams that fly and stay, bunches
// of puffs for dust, fire and smoke (one mesh: fire cools into its smoke),
// hot sparks, light on the ground. Nothing is a flat picture, nothing is
// see-through but the light: no sorting, little drawn twice. Every piece is
// from a pool made once: nothing is created while driving.
// How much of it there is goes by how much came down, how much is in the
// air already, and the quality option.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// (Dice of its own: the game's must fall the same in every look.)
let seed = 4711;
const dice = () => ((seed = (Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0) / 4294967296);
const around = (r) => (dice() - 0.5) * 2 * r;
const RUBBLE = [0xa94833, 0x8a3d2c, 0xaaa294, 0x7c3527, 0xe0d3b4, 0x8d8478, 0xb5604a].map((h) => new THREE.Color(h)), BEAM = new THREE.Color(0x3a3a44);
const DUST = [0xc9b79c, 0xb9ada0, 0xd6c6aa, 0xa9a099].map((h) => new THREE.Color(h)), SMOKE = [0x4a4248, 0x37323a].map((h) => new THREE.Color(h)), SOOT = new THREE.Color(0x39333a);
// Most clouds, pieces and sparks at once, by the option's budget (presets.js).
export const LIMITS = (budget) => (budget < 0.5 ? { clouds: 64, bits: 130, sparks: 110 } : budget < 0.9 ? { clouds: 120, bits: 260, sparks: 220 } : { clouds: 180, bits: 420, sparks: 340 });
const MAX = LIMITS(1), GLOWS = 16;
const pool = (n, make) => Object.assign(Array.from({ length: n }, make), { next: 0 });

export class StreetFx {
  constructor(view) {
    this.view = view, (this.on = false), (this.budget = 1), (this.limits = MAX), (this.seen = 0), (this.speed = [0, 0]);
    const inst = (g, m, n) => { const q = new THREE.InstancedMesh(g, m, n); (q.frustumCulled = false), (q.count = 0), (q.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3)), view.scene.add(q); return q; };
    this.bits = inst(lumpGeometry(), new THREE.MeshStandardMaterial({ roughness: 0.95, flatShading: true }), MAX.bits);
    this.bits.castShadow = this.bits.receiveShadow = true;
    this.dust = inst(puffGeometry(true), new THREE.MeshLambertMaterial(), MAX.clouds);
    // x: how hot (1 white, 0.5 orange, 0.2 dark red, 0 not burning), y: how
    // much light of a fire falls on it.
    this.look = new THREE.InstancedBufferAttribute(new Float32Array(MAX.clouds * 2), 2);
    this.shapes = [puffGeometry(false), this.dust.geometry]; // (LOW: the coarser)
    for (const g of this.shapes) g.setAttribute("aLook", this.look);
    this.dust.material.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec2 aLook;\nattribute float aShade;\nvarying vec3 vLook;").replace("#include <begin_vertex>", "#include <begin_vertex>\n  vLook = vec3(aLook, aShade);");
      // The crust cools first; the folds between the lumps glow longest.
      s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vLook;").replace("#include <normal_fragment_begin>", "#include <normal_fragment_begin>\n  vec3 facet = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));\n  normal = normalize(mix(normal, facet, vLook.x > 0. ? .6 : .3));").replace("#include <opaque_fragment>", `
  float facing = clamp(dot(normalize(normal), normalize(vViewPosition)), 0., 1.);
  float hot = vLook.x + (.84 - vLook.z) * 1.15 + (facing - .6) * .16;
  vec3 fire = mix(vec3(.05, .025, .03), vec3(.62, .045, .012), smoothstep(.04, .24, hot));
  fire = mix(fire, vec3(1.25, .2, .018), smoothstep(.2, .46, hot));
  fire = mix(fire, vec3(1.5, .62, .07), smoothstep(.42, .7, hot));
  fire = mix(fire, vec3(1.7, 1.35, .6), smoothstep(.7, 1.02, hot));
  outgoingLight = mix(outgoingLight * vLook.z + diffuseColor.rgb * vec3(1.05, .5, .1) * vLook.y * vLook.z, fire, smoothstep(.0, .22, vLook.x));
  #include <opaque_fragment>`);
    };
    // Light of a fire on the ground: a soft round patch, added on.
    this.glow = inst(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), GLOWS);
    this.glow.material.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vAt;").replace("#include <begin_vertex>", "#include <begin_vertex>\n  vAt = position.xz * 2.;");
      s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec2 vAt;").replace("#include <opaque_fragment>", "outgoingLight *= pow(max(0., 1. - length(vAt)), 2.);\n#include <opaque_fragment>");
    };
    this.glow.renderOrder = 5;
    this.sparks = inst(new THREE.BoxGeometry(0.075, 0.075, 1), new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }), MAX.sparks);
    this.sparks.renderOrder = 7;
    this.light = null; // (made only when the preset has it)
    this.flash = 0;
    const p = () => ({ on: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, age: 0, life: 1, wait: 0 });
    this.clouds = pool(MAX.clouds, () => ({ ...p(), size: 1, grow: 1, turn: 0, tilt: 0, spin: 0, drag: 1, lift: 0, c: SOOT, tone: 1, heat: 0, fire: 0 }));
    this.pieces = pool(MAX.bits, () => ({ ...p(), rx: 0, ry: 0, rz: 0, spin: 0, w: 1, h: 1, d: 1, c: SOOT, burn: 0, puff: 0 }));
    this.hot = pool(MAX.sparks, () => ({ ...p(), r: 1, g: 1, b: 1 }));
    this.spare = { ...this.clouds[0] }; // (what found no place goes here, unseen)
    this.lights = pool(GLOWS, () => ({ on: 0, x: 0, z: 0, size: 1, age: 0, life: 1, wait: 0 }));
    (this.trails = pool(12, () => ({ left: 0, fire: 0, spit: 0, every: 0.3, t: 0, x: 0, z: 0, w: 1, d: 1 })));
    this.o = new THREE.Object3D(), (this.c = new THREE.Color()), (this.v = new THREE.Vector3()), (this.cam = new THREE.Vector3()), (this.stats = { clouds: 0 }), (this.sight = [{ least: 0.35 }, { least: 0.6 }]);
  }
  reset() {
    for (const l of [this.clouds, this.pieces, this.hot, this.lights]) { l.next = 0; for (const q of l) q.on = 0; }
    for (const t of this.trails) t.left = t.fire = 0;
    (this.seen = 0), (this.flash = 0), (this.stats = { clouds: 0 });
    this.o.scale.setScalar(0), this.o.updateMatrix();
    for (const m of [this.bits, this.dust, this.glow, this.sparks]) m.count = 0;
  }
  set(on, { budget = 1, light = false } = {}) {
    this.on = on, (this.budget = budget), (this.limits = LIMITS(budget)), this.reset();
    for (const m of [this.bits, this.dust, this.glow, this.sparks]) m.visible = on;
    (this.dust.geometry = this.shapes[budget > 0.5 ? 1 : 0]), (this.dust.castShadow = budget > 0.5); // (dust that throws a shadow stands on the ground)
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
  // One bunch of puffs. size: its width in metres; fire: how hot it starts;
  // heat: how much a fire beside it lights it at first.
  cloud(x, y, z, vx, vy, vz, size, life, { grow = 1.5, c = DUST[(dice() * 4) | 0], wait = 0, drag = 1.6, lift = 0.4, heat = 0, fire = 0, small = false } = {}) {
    return Object.assign(this.place(small), { x, y, z, vx, vy, vz, size, life, grow, c, wait, drag, lift, heat, fire, turn: dice() * 6.3, tilt: around(0.5), spin: around(fire ? 2.4 : 0.9), tone: 0.88 + dice() * 0.22 });
  }
  shine(x, z, size, wait = 0, life = 0.55) { Object.assign(this.take(this.lights, GLOWS), { x, z, size, wait, life }); }
  piece(x, y, z, vx, vy, vz, w, h, d, c) { return Object.assign(this.take(this.pieces, this.limits.bits), { x, y, z, vx, vy, vz, w, h, d, c, burn: 0, puff: 0, rx: dice() * 6, ry: dice() * 6, rz: dice() * 6, spin: (2 + dice() * 7) / Math.max(0.6, w) }); }
  // A burst of fire: tongues outwards, light on the ground, sparks. size in
  // metres.
  blaze(x, y, z, size, { n = 4, wait = 0, dir = [0, 0], glow = true } = {}) {
    for (let i = 0; i < n; i++) { const a = dice() * 6.283, o = size * (0.5 + dice() * 1.3); this.cloud(x + Math.sin(a) * size * 0.3, y + around(size * 0.3), z + Math.cos(a) * size * 0.3, Math.sin(a) * o + dir[0] * o * 1.1, 1 + dice() * size, Math.cos(a) * o + dir[1] * o * 1.1, size * (0.85 + dice() * 0.75), 0.62 + dice() * 0.45, { c: SOOT, fire: 0.66 + dice() * 0.18, grow: 1.15, wait: wait + i * 0.03, lift: 2.6 }); }
    if (glow) this.shine(x, z, size * 5, wait);
  }
  // How much more of it the air can take: 1 empty … 0.3 full.
  get room() { let n = 0; for (const q of this.clouds) n += q.on; return 1 - 0.7 * Math.min(1, n / this.limits.clouds); }
  // A wall hit but standing: a puff, chips, a short flash.
  knock({ x, y = 3.6, z, dir = [0, 1], power = 0.5 }) {
    if (!this.on) return;
    const k = this.budget;
    this.cloud(x, y, z, 0, 0, 0, 1.6 + power, 0.16, { fire: 1.15, grow: 1.4 }), this.shine(x, z, 7 + power * 4, 0, 0.3);
    this.blaze(x + dir[0], y - 0.4, z + dir[1], 1.7 + power * 1.1, { n: 2 + Math.round(3 * k), dir });
    for (let i = 0; i < 1 + 4 * power * k; i++) this.cloud(x + around(0.6), y + around(0.7), z + around(0.6), dir[0] * (2 + dice() * 3) + around(1.2), 0.4 + dice(), dir[1] * (2 + dice() * 3) + around(1.2), 1 + dice() * 0.9 * (1 + power), 0.5 + dice() * 0.45);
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
    this.cloud(cx - blow.x * D * 0.4, 1.6, cz - blow.z * D * 0.4, 0, 0, 0, 2.6 + size * 3, 0.2, { fire: 1.15, grow: 1.5 }), this.shine(cx, cz, 12 + size * 12, 0, 0.35);
    this.fires(cells, h, blow, size, time);
    // The first bang: dust out of the wall where it was struck.
    for (let i = 0; i < many(7 + size * 6); i++) { const c = any(), o = 3 + dice() * 5; this.cloud(c.x, 0.8 + dice() * 3, c.z, -blow.x * o * 0.5 + side[0] * around(4), 0.6 + dice() * 1.2, -blow.z * o * 0.5 + side[1] * around(4), 2.4 + dice() * 1.6 + size * 1.6, 0.8 + dice() * 0.6, { grow: 1.3, heat: 0.9 }); }
    // It comes down: dust from storey after storey, lower and lower.
    for (let i = 0, m = many(13 + size * 26); i < m; i++) { const c = any(), t = i / m; this.cloud(c.x + around(c.w * 0.6), h * (1 - t) * (0.55 + dice() * 0.35) + 1, c.z + around(c.d * 0.6), around(1.6), -1.5 - dice() * 2, around(1.6), 3.1 + dice() * 1.6 + size * 2.3, 1 + dice() * 0.7 + size * 0.6, { wait: t * time + 0.12, grow: 1.1, lift: 1.4, heat: 0.75 }); }
    // It lands: a low roll of dust outwards along the ground.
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
      this.blaze(c.x + side[0] * c.w * 0.9, y, c.z + side[1] * c.d * 0.9, 1.9 + dice() * 0.8 + size * 1.1, { n: 2 + Math.round(2 * k), wait: 0.04 + t * time * 0.85, dir: side, glow: y < h * 0.4 });
      this.spray(c.x + side[0] * c.w, y, c.z + side[1] * c.d, side[0] * 12, side[1] * 12, 9 * k, 4.8, 2.3, 0.5);
    }
    const c = cells[(n / 2) | 0];
    this.blaze(c.x, 1.4, c.z, 2.4 + size * 2.2, { n: 3 + Math.round((2 + size * 4) * k), wait: time * 0.72 });
    for (let i = 0; i < Math.round((2 + size * 4) * k); i++) this.cloud(c.x + around(2), 3 + dice() * 3, c.z + around(2), around(1.5), 3 + dice() * 2, around(1.5), 2 + dice() + size, 1.3 + dice() * 0.8, { c: SMOKE[i % 2], lift: 2.6, wait: time * 0.5 + dice() * 0.5, heat: 0.6 });
    (this.flash = Math.max(this.flash, 0.45 + size * 0.5)), (this.at = [c.x, c.z]);
  }
  explode(e) {
    const k = this.budget, room = this.room;
    this.spray(e.x, 1.2, e.z, 0, 0, 60 * k, 4.8, 2.1, 0.5), this.blaze(e.x, 1.4, e.z, 3.4, { n: 4 + Math.round(4 * k) }), (this.flash = 1), (this.at = [e.x, e.z]);
    for (let i = 0; i < Math.round(9 * (0.4 + 0.6 * k) * room); i++) this.cloud(e.x + around(1.4), 1.2 + dice() * 2.4, e.z + around(1.4), around(2.4), 2 + dice() * 2.6, around(2.4), 2 + dice() * 1.2, 1.3 + dice() * 1.1, { c: SMOKE[i % 2], lift: 2.2, heat: 0.7, wait: 0.05 + dice() * 0.25 });
  }
  spray(x, y, z, vx, vz, n, r, g, b) {
    for (let i = 0; i < n; i++) { const a = dice() * 6.3, s = 3 + dice() * 11; Object.assign(this.take(this.hot, this.limits.sparks), { x, y, z, vx: vx * 0.4 + Math.cos(a) * s, vy: 2 + dice() * 8, vz: vz * 0.4 + Math.sin(a) * s, life: 0.35 + dice() * 0.6, r, g, b, ember: 0 }); }
  }
  update(sim, dt) {
    if (!this.on) return;
    const p = sim.player, k = this.budget, o = this.o, c = this.c;
    // A sudden loss of speed is a knock: sparks where the car's nose is.
    const hit = Math.hypot(p.vx - this.speed[0], p.vz - this.speed[1]);
    if (dt && hit > 4.5) { const s = Math.hypot(...this.speed) || 1, x = p.x + (this.speed[0] / s) * 1.5, z = p.z + (this.speed[1] / s) * 1.5; this.spray(x, 0.7, z, this.speed[0] * 0.5, this.speed[1] * 0.5, Math.min(34, hit * 2.4) * k, 3.4, 1.7, 0.5), this.cloud(x, 0.6, z, 0, 0.6, 0, 1.3, 0.7); }
    this.speed[0] = p.vx, (this.speed[1] = p.vz);
    for (const e of sim.events) if (e.id > this.seen) (this.seen = e.id), e.type === "explosion" && this.explode(e);
    this.flash *= Math.exp(-dt * 4.5);
    if (this.light) (this.light.intensity = this.flash * 420), this.at && this.light.position.set(this.at[0], 3.5, this.at[1]);
    for (const t of this.trails) if (t.left > 0) { (t.t += dt), (t.left -= dt); if (t.t > t.every) (t.t = 0), this.cloud(t.x + around(t.w * 0.4), 0.8, t.z + around(t.d * 0.4), around(0.5), 0.5, around(0.5), 1.6 + dice(), 1.5, { lift: 0.9, grow: 0.9, small: true }); }
    // Small flames on the heap for a few seconds, embers rising from them.
    for (const t of this.trails) if (t.fire > 0) {
      (t.fire -= dt), (t.spit += dt);
      if (t.spit < 0.13 / (0.45 + 0.55 * k)) continue;
      t.spit = 0;
      const i = (dice() * 3) | 0, x = t.x + (i - 1) * t.w * 0.27, z = t.z + ((i * 2) % 3 - 1) * t.d * 0.27, f = Math.min(1, t.fire / 1.2);
      this.cloud(x + around(0.25), 1.6, z + around(0.25), around(0.3), 1.6, around(0.3), (1.6 + dice() * 1.1) * (0.4 + 0.6 * f), 0.5 + dice() * 0.25, { c: SOOT, fire: 0.72 + dice() * 0.15, grow: 0.4, lift: 2.2, small: true });
      if (i === 0) this.shine(t.x, t.z, 6 * f + 2, 0, 0.4);
      if (dice() < 0.7) Object.assign(this.take(this.hot, this.limits.sparks), { x: x + around(0.6), y: 1.2, z: z + around(0.6), vx: around(1.2), vy: 2.5 + dice() * 3, vz: around(1.2), life: 0.9 + dice() * 0.9, r: 4.6, g: 1.7, b: 0.35, ember: 1 });
    }
    this.movePieces(dt), this.moveClouds(p, dt);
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
        if (b.burn > 0 && ((b.burn -= dt), (b.puff += dt) > 0.035 / k)) (b.puff = 0), this.cloud(b.x, b.y, b.z, 0, 0.5, 0, 0.7 + b.w * 0.45, 0.4, { c: SOOT, fire: 0.75, grow: 0.2, small: true });
        const g = 0.2 + b.h * 0.42;
        if (b.y < g) {
          const v = -b.vy;
          (b.y = g), (b.vy *= -0.3), (b.vx *= 0.5), (b.vz *= 0.5), (b.spin *= 0.4);
          if (b.w > 0.9 && v > 6) this.cloud(b.x, 0.5, b.z, 0, 0.5, 0, 1.2, 0.5);
          if (v < 2.6) (b.on = 2), (b.rx = Math.round(b.rx / Math.PI) * Math.PI + 0.12), (b.rz = Math.round(b.rz / Math.PI) * Math.PI - 0.1);
        }
        o.scale.set(b.w, b.h, b.d);
      }
      o.position.set(b.x, b.y, b.z), o.rotation.set(b.rx, b.ry, b.rz), o.updateMatrix(), m.setMatrixAt(i, o.matrix), m.setColorAt(i, b.c);
    });
    m.count = top;
    if (any) m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = true;
  }
  // Clouds swell, drift, tumble, and shrink away at the end. One between the
  // camera and the car (or the road just ahead of it) stays small.
  moveClouds(p, dt) {
    const o = this.o, c = this.c, cam = this.view.camera.getWorldPosition(this.cam), look = this.look.array, sight = this.sight, ahead = 0.45;
    (sight[0].x = p.x), (sight[0].z = p.z), (sight[1].x = p.x + p.vx * ahead), (sight[1].z = p.z + p.vz * ahead);
    for (const l of sight) (l.dx = l.x - cam.x), (l.dy = 0.8 - cam.y), (l.dz = l.z - cam.z), (l.far = Math.hypot(l.dx, l.dy, l.dz)), (l.dx /= l.far), (l.dy /= l.far), (l.dz /= l.far);
    let n = 0;
    for (const d of this.clouds) {
      if (!d.on) continue;
      if (d.wait > 0) { d.wait -= dt; continue; }
      if ((d.age += dt) >= d.life) { d.on = 0; continue; }
      const drag = Math.exp(-d.drag * dt), t = d.age / d.life;
      (d.x += d.vx * dt), (d.y += d.vy * dt), (d.z += d.vz * dt), (d.vx *= drag), (d.vz *= drag), (d.vy += (d.lift - d.vy) * (1 - drag)), (d.turn += d.spin * dt * (1 - t * 0.6)), (d.tilt += d.spin * 0.4 * dt);
      let w = d.size * (0.4 + d.grow * 0.62 * (1 - (1 - t) ** 2.6)) * (t > 0.52 ? 1 - ((t - 0.52) / 0.48) ** 1.9 : 1);
      for (const l of sight) {
        // How far the cloud's middle lies from the line camera – car.
        const x = d.x - cam.x, y = d.y - cam.y, z = d.z - cam.z, s = x * l.dx + y * l.dy + z * l.dz;
        if (s > l.far + 0.5) continue;
        const e = Math.hypot(x - l.dx * s, y - l.dy * s, z - l.dz * s), r = w * 0.5 + 1.7;
        if (e < r) w *= l.least + (1 - l.least) * (e / r) ** 2;
      }
      o.position.set(d.x, Math.max(d.y, w * 0.22), d.z), o.rotation.set(d.tilt, d.turn, d.tilt * 0.7), o.scale.set(w, w * 0.92, w), o.updateMatrix(), this.dust.setMatrixAt(n, o.matrix);
      this.dust.setColorAt(n, c.copy(d.c).multiplyScalar(d.tone));
      // (A fire cools into its own smoke; dust beside one is lit at first.)
      (look[n * 2] = d.fire ? Math.max(0, d.fire * (1 - t * 1.25)) : 0), (look[n * 2 + 1] = d.heat * Math.max(0, 1 - t * 2.4)), n++;
    }
    (this.dust.count = n), (this.stats.clouds = n);
    if (n) this.dust.instanceMatrix.needsUpdate = this.dust.instanceColor.needsUpdate = this.look.needsUpdate = true;
    n = 0;
    for (const g of this.lights) {
      if (!g.on) continue;
      if (g.wait > 0) { g.wait -= dt; continue; }
      if ((g.age += dt) >= g.life) { g.on = 0; continue; }
      const f = 1 - g.age / g.life;
      o.position.set(g.x, 0.42, g.z), o.rotation.set(0, 0, 0), o.scale.set(g.size, 1, g.size), o.updateMatrix(), this.glow.setMatrixAt(n, o.matrix), this.glow.setColorAt(n++, c.setRGB(0.95 * f, 0.34 * f, 0.07 * f));
    }
    (this.glow.count = n), n && (this.glow.instanceMatrix.needsUpdate = this.glow.instanceColor.needsUpdate = true);
  }
}
// One bunch, about 1 m wide: crooked faceted lumps grown into each other. Its
// normals are those of round balls in one round cloud, so the light runs
// softly over it; aShade: darker in the folds between the balls and below.
function puffGeometry(fine) {
  const balls = [[0, -0.02, 0, 0.35], [0.24, -0.06, 0.09, 0.24], [-0.23, 0.04, 0.17, 0.21], [0.07, 0.25, -0.03, 0.22], [-0.16, -0.07, -0.22, 0.25], [0.21, 0.14, -0.2, 0.16], [0.03, 0.06, 0.31, 0.15]].slice(0, fine ? 7 : 5), V = new THREE.Vector3();
  const parts = balls.map(([x, y, z, r], i) => {
    const g = (fine ? new THREE.IcosahedronGeometry(r, 1) : new THREE.DodecahedronGeometry(r, 0)).rotateX(i * 1.3).rotateY(i * 2.1), p = g.attributes.position, n = g.attributes.normal, shade = new Float32Array(p.count);
    // (By the place of the corner, so faces stay joined.)
    for (let k = 0; k < p.count; k++) { const a = p.getX(k) / r, b = p.getY(k) / r, c = p.getZ(k) / r, q = 1 + (fine ? 0.17 : 0.1) * Math.sin(a * 5.1 + i * 2.3 + b * 2.2) * Math.cos(c * 4.7 - i + a * 1.9) + (fine ? 0.1 : 0) * Math.sin(b * 8.3 + c * 6.1 + i); p.setXYZ(k, p.getX(k) * q, p.getY(k) * q * 0.94, p.getZ(k) * q); }
    for (let k = 0; k < p.count; k++) {
      V.fromBufferAttribute(p, k).normalize();
      const X = x + p.getX(k), Y = y + p.getY(k), Z = z + p.getZ(k), l = Math.hypot(X, Y, Z) || 1;
      let fold = 1;
      balls.forEach(([a, b, c, q], m) => { if (m !== i) fold = Math.min(fold, (Math.hypot(X - a, Y - b, Z - c) - q * 0.92) / (q * 0.55)); });
      (shade[k] = (0.62 + 0.38 * Math.max(0, Math.min(1, fold))) * (0.86 + 0.14 * Math.max(-1, Math.min(1, Y * 3)))) * (0.95 + 0.1 * Math.abs(Math.sin(((k / 3) | 0) * 12.9 + i * 4.1))), V.multiplyScalar(0.6).add(new THREE.Vector3(X / l, Y / l, Z / l).multiplyScalar(0.4)).normalize(), n.setXYZ(k, V.x, V.y, V.z);
    }
    return g.translate(x, y, z).setAttribute("aShade", new THREE.BufferAttribute(shade, 1));
  });
  return mergeGeometries(parts);
}
// One crooked lump, about 1 x 1 x 1, for every piece that flies.
function lumpGeometry() {
  const g = new THREE.DodecahedronGeometry(0.58, 0), a = g.attributes.position;
  for (let i = 0; i < a.count; i++) { const [x, y, z] = [a.getX(i), a.getY(i), a.getZ(i)], k = 1 + 0.22 * Math.sin(x * 9.1 + z * 5.3) + 0.12 * Math.cos(y * 11 + x * 3); a.setXYZ(i, Math.max(-0.5, Math.min(0.5, x * k)), Math.max(-0.45, Math.min(0.45, y * k)), Math.max(-0.5, Math.min(0.5, z * k))); }
  return g.computeVertexNormals(), g;
}
