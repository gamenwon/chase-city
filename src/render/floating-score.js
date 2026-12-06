// Floating scores (game/scorefx.js): "+N" in bold gold with a dark outline,
// right above what was destroyed, facing the camera and the same size on
// screen however far the camera is. Each one pops (a quick scale-up), rises,
// fades and is gone after about a second; a chain reaction shows one per
// blast, each at its own wreck, nudged apart when they would sit on top of
// each other.
//
// Built for phones: one glyph atlas ("+0123456789", drawn once), one
// material, one instanced quad geometry, one draw call for every number on
// screen. A fixed pool of popups (the oldest is reused when full); nothing
// is created per explosion, and nothing is drawn when none is showing.
// The shader puts each glyph quad at its anchor's projected position plus a
// pixel offset, so there is no extra pass and no extra camera.
import * as THREE from "three";

export const FLOAT = Object.freeze({
  pool: 20, // popups on screen at most
  chars: 6, // glyphs per popup at most ("+" and up to five digits)
  life: 1.0, // seconds
  pop: 0.12, // scale-up time
  settle: 0.14, // back to size
  popScale: 1.32,
  fadeFrom: 0.55, // share of the life after which it fades
  rise: 1.9, // how far it rises, in glyph heights
  sizeMin: 26, // glyph height (CSS px) on a small screen...
  sizeMax: 42, // ...and at most
  sizeShare: 0.072, // share of the shorter screen side
  stackGap: 1.05, // glyph heights between stacked popups
  stackWindow: 0.6, // s: a newer popup is kept clear of ones this young
});
// Bigger text for bigger destruction (the kind of thing destroyed).
const TIER = { bridge: 1.45, building: 1.45, destroyer: 1.55, target: 1.4, depot: 1.3, gas: 1.3, wheel: 1.25, landmark: 1.25, lighthouse: 1.3, police: 1.18, sculpture: 1.15, fireworks: 1.1 };
export const tierOf = (kind) => TIER[kind] || 1;

const GLYPHS = "+0123456789";
const CELL_W = 80, CELL_H = 112;

function drawAtlas(canvas) {
  const g = canvas.getContext("2d");
  g.clearRect(0, 0, canvas.width, canvas.height);
  g.font = `800 96px "Barlow Condensed", Impact, "Arial Narrow", sans-serif`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.lineJoin = "round";
  const widths = [];
  for (let i = 0; i < GLYPHS.length; i++) {
    const cx = i * CELL_W + CELL_W / 2, cy = CELL_H / 2 + 4;
    // Dark outline, then the gold face with a light top and a deeper bottom.
    g.lineWidth = 15;
    g.strokeStyle = "rgba(24, 12, 2, 0.95)";
    g.strokeText(GLYPHS[i], cx, cy);
    const grad = g.createLinearGradient(0, cy - 40, 0, cy + 40);
    grad.addColorStop(0, "#fff3a6");
    grad.addColorStop(0.45, "#ffd23a");
    grad.addColorStop(1, "#f29a12");
    g.fillStyle = grad;
    g.fillText(GLYPHS[i], cx, cy);
    widths.push(Math.min(CELL_W, g.measureText(GLYPHS[i]).width + 10) / CELL_H);
  }
  return widths; // advance per glyph, in glyph heights
}

const VERT = /* glsl */ `
attribute vec3 aAnchor;
attribute float aGlyph;
attribute vec2 aOff;   // pixel offset of this glyph's centre (x) and lift (y)
attribute vec2 aSA;    // glyph height in pixels, alpha
uniform vec2 uView;    // drawing buffer size in pixels
uniform float uAspect; // cell width / height
uniform float uCells;
varying vec2 vUv;
varying float vA;
void main() {
  vec4 c = projectionMatrix * viewMatrix * vec4(aAnchor, 1.0);
  vec2 px = vec2(position.x * uAspect * aSA.x + aOff.x, position.y * aSA.x + aOff.y);
  c.xy += px * 2.0 / uView * c.w;
  gl_Position = c;
  vUv = vec2((aGlyph + position.x + 0.5) / uCells, position.y + 0.5);
  vA = c.w > 0.0 ? aSA.y : 0.0; // (behind the camera: hidden)
}`;
const FRAG = /* glsl */ `
uniform sampler2D uMap;
varying vec2 vUv;
varying float vA;
void main() {
  vec4 t = texture2D(uMap, vUv);
  float a = t.a * vA;
  if (a < 0.01) discard;
  gl_FragColor = vec4(t.rgb, a);
  #include <colorspace_fragment>
}`;

export class FloatingScores {
  constructor(scene, renderer) {
    this.renderer = renderer;
    const max = FLOAT.pool * FLOAT.chars;
    this.canvas = document.createElement("canvas");
    this.canvas.width = CELL_W * GLYPHS.length;
    this.canvas.height = CELL_H;
    this.advance = drawAtlas(this.canvas);
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.generateMipmaps = false;
    this.texture.minFilter = THREE.LinearFilter;
    // (The web font may arrive after the first draw: redraw the atlas once.)
    document.fonts?.ready?.then(() => {
      this.advance = drawAtlas(this.canvas);
      this.texture.needsUpdate = true;
    });
    const geo = new THREE.InstancedBufferGeometry();
    const quad = new THREE.PlaneGeometry(1, 1);
    geo.index = quad.index;
    geo.setAttribute("position", quad.attributes.position);
    const attr = (n) => new THREE.InstancedBufferAttribute(new Float32Array(max * n), n).setUsage(THREE.DynamicDrawUsage);
    this.aAnchor = attr(3);
    this.aGlyph = attr(1);
    this.aOff = attr(2);
    this.aSA = attr(2);
    geo.setAttribute("aAnchor", this.aAnchor);
    geo.setAttribute("aGlyph", this.aGlyph);
    geo.setAttribute("aOff", this.aOff);
    geo.setAttribute("aSA", this.aSA);
    geo.instanceCount = 0;
    this.geometry = geo;
    this.material = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: {
        uMap: { value: this.texture },
        uView: { value: new THREE.Vector2(1, 1) },
        uAspect: { value: CELL_W / CELL_H },
        uCells: { value: GLYPHS.length },
      },
      transparent: true,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 50; // over smoke and fire
    this.mesh.visible = false;
    scene.add(this.mesh);
    // The pool.
    this.pool = Array.from({ length: FLOAT.pool }, () => ({ live: false, x: 0, y: 0, z: 0, t0: 0, value: 0, digits: [], tier: 1, stack: 0, sx: 0, sy: 0, born: 0 }));
    this.v = new THREE.Vector3();
    this.size = new THREE.Vector2();
    this.reset();
  }
  reset() {
    for (const p of this.pool) p.live = false;
    this.lastId = 0;
    this.run = null;
    this.simRef = null;
    this.geometry.instanceCount = 0;
    this.mesh.visible = false;
    this.stats = { shown: 0, recycled: 0, live: 0 };
  }
  // Glyph height in CSS px for this screen.
  baseSize() {
    const el = this.renderer.domElement;
    const w = el.clientWidth || innerWidth, h = el.clientHeight || innerHeight;
    return Math.max(FLOAT.sizeMin, Math.min(FLOAT.sizeMax, Math.min(w, h) * FLOAT.sizeShare));
  }
  // World point -> CSS px on screen (y up), or null behind the camera.
  screen(x, y, z, camera) {
    this.v.set(x, y, z).project(camera);
    if (this.v.z > 1) return null;
    const el = this.renderer.domElement;
    return { x: (this.v.x * 0.5 + 0.5) * (el.clientWidth || innerWidth), y: (this.v.y * 0.5 + 0.5) * (el.clientHeight || innerHeight) };
  }
  spawn(f, now, camera, base) {
    // A free slot, else the oldest.
    let slot = this.pool.find((p) => !p.live);
    if (!slot) {
      slot = this.pool.reduce((a, b) => (a.t0 <= b.t0 ? a : b));
      this.stats.recycled++;
    }
    const text = `+${Math.min(99999, f.value)}`;
    Object.assign(slot, { live: true, x: f.x, y: f.y, z: f.z, t0: f.time ?? now, value: f.value, digits: [...text].map((ch) => GLYPHS.indexOf(ch)), tier: tierOf(f.kind), stack: 0 });
    // Kept clear of the young popups it would cover (a chain reaction's
    // blasts side by side): lifted above them, one row at a time.
    const s = this.screen(f.x, f.y, f.z, camera);
    if (s) {
      const h = base * slot.tier;
      const w = this.width(slot) * h;
      for (let row = 0; row < 5; row++) {
        const lift = slot.stack;
        const hit = this.pool.some((o) => {
          if (o === slot || !o.live || now - o.t0 > FLOAT.stackWindow) return false;
          const q = this.screen(o.x, o.y, o.z, camera);
          if (!q) return false;
          const oh = base * o.tier, ow = this.width(o) * oh;
          return Math.abs(q.x - s.x) < (w + ow) / 2 && Math.abs(q.y + o.stack - (s.y + lift)) < (h + oh) / 2;
        });
        if (!hit) break;
        slot.stack += h * FLOAT.stackGap;
      }
    }
    this.stats.shown++;
  }
  width(p) {
    let w = 0;
    for (const d of p.digits) w += this.advance[d] ?? 0.6;
    return w;
  }
  // safe: the screen area clear of the HUD (CSS px, y down: top, bottom,
  // left, right), as the camera uses it; a popup is kept inside it, never
  // under the HUD cards or off the edge (a tall building near the top).
  update(sim, camera, safe = null) {
    // A new run (restart, another mission, back to the menu and in again):
    // nothing carried over.
    if (sim !== this.simRef || sim.runNumber !== this.run) {
      this.reset();
      this.simRef = sim;
      this.run = sim.runNumber;
      // (Entries from before: never shown late.)
      this.lastId = sim.scoreFx?.at(-1)?.id ?? 0;
    }
    const now = sim.elapsed;
    const base = this.baseSize();
    for (const f of sim.scoreFx || []) {
      if (f.id <= this.lastId) continue;
      this.lastId = f.id;
      if (now - f.time < FLOAT.life) this.spawn(f, now, camera, base);
    }
    let n = 0, live = 0;
    const ratio = this.renderer.getPixelRatio();
    for (const p of this.pool) {
      if (!p.live) continue;
      const t = (now - p.t0) / FLOAT.life;
      if (t >= 1 || t < -0.05) {
        p.live = false;
        continue;
      }
      live++;
      const u = Math.max(0, t) * FLOAT.life;
      // Pop: up to popScale quickly, then back to size.
      const k = u < FLOAT.pop
        ? 0.6 + (FLOAT.popScale - 0.6) * (1 - (1 - u / FLOAT.pop) ** 2)
        : u < FLOAT.pop + FLOAT.settle
          ? FLOAT.popScale + (1 - FLOAT.popScale) * ((u - FLOAT.pop) / FLOAT.settle)
          : 1;
      const a = t < 0.05 ? t / 0.05 : t > FLOAT.fadeFrom ? 1 - (t - FLOAT.fadeFrom) / (1 - FLOAT.fadeFrom) : 1;
      const h = base * p.tier * k * ratio;
      const rise = (1 - (1 - t) ** 2) * FLOAT.rise * base * p.tier * ratio + p.stack * ratio;
      const total = this.width(p) * h;
      let x = -total / 2;
      let rise2 = rise;
      if (safe) {
        const q = this.screen(p.x, p.y, p.z, camera);
        if (q) {
          // (Device px from here: the CSS rect times the pixel ratio.)
          const el = this.renderer.domElement, H = (el.clientHeight || innerHeight) * ratio;
          const qy = q.y * ratio; // anchor, y up; the text centre is qy + rise2
          const topY = H - safe.top * ratio, botY = H - safe.bottom * ratio;
          rise2 = Math.min(rise2, topY - h / 2 - qy);
          rise2 = Math.max(rise2, botY + h / 2 - qy);
          const cx = q.x * ratio, L = safe.left * ratio, R = safe.right * ratio;
          if (cx - total / 2 < L) x += L - (cx - total / 2);
          else if (cx + total / 2 > R) x -= cx + total / 2 - R;
        }
      }
      for (const d of p.digits) {
        if (n >= FLOAT.pool * FLOAT.chars) break;
        const adv = (this.advance[d] ?? 0.6) * h;
        this.aAnchor.setXYZ(n, p.x, p.y, p.z);
        this.aGlyph.setX(n, d);
        this.aOff.setXY(n, x + adv / 2, rise2);
        this.aSA.setXY(n, h, Math.max(0, a));
        x += adv;
        n++;
      }
    }
    this.stats.live = live;
    this.geometry.instanceCount = n;
    this.mesh.visible = n > 0;
    if (!n) return;
    this.renderer.getDrawingBufferSize(this.size);
    this.material.uniforms.uView.value.copy(this.size);
    for (const at of [this.aAnchor, this.aGlyph, this.aOff, this.aSA]) {
      at.needsUpdate = true;
      at.clearUpdateRanges?.();
      at.addUpdateRange?.(0, n * at.itemSize);
    }
  }
}
