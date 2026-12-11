// A durability plate over a vehicle: a name, an optional value on the
// right and a segmented bar on a dark rounded plate, drawn into a canvas
// sprite that is seen through buildings. Shared by the DESTROYER boss,
// the CHAOS target truck and the player's low-health warning; redrawn
// only when what it shows changes.
import * as THREE from "three";

export class HpPlate {
  // screen: a fixed size on screen (width as a share of the view height x2,
  // as three.js sizes sprites without attenuation), readable at any zoom.
  constructor(scene, { width = 6, label = "", segments = 10, order = 40, screen = false } = {}) {
    this.canvas = document.createElement("canvas");
    this.canvas.width = 256;
    this.canvas.height = 56;
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tex, transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false, sizeAttenuation: !screen }));
    this.sprite.scale.set(width, width * (56 / 256), 1);
    // (Its bottom edge on the anchor point: it sits above what it labels.)
    if (screen) this.sprite.center.set(0.5, 0);
    this.sprite.renderOrder = order;
    this.sprite.visible = false;
    this.label = label;
    this.segments = segments;
    this.drawn = "";
    scene.add(this.sprite);
  }
  get visible() {
    return this.sprite.visible;
  }
  set visible(v) {
    this.sprite.visible = v;
  }
  // k: the share left (0-1); color: the fill; value: text on the right;
  // labelColor: the name's colour; dim: the fill drawn darker (a flash).
  draw({ k, color, value = "", labelColor = "#ff4a3a", dim = false, label = this.label, segments = this.segments }) {
    const sig = `${k.toFixed(3)}|${color}|${value}|${labelColor}|${dim}|${label}|${segments}`;
    if (sig === this.drawn) return;
    this.drawn = sig;
    const g = this.canvas.getContext("2d"), W = 256, Hh = 56;
    g.clearRect(0, 0, W, Hh);
    g.fillStyle = "rgba(12,10,12,0.82)";
    g.beginPath();
    g.roundRect(2, 2, W - 4, Hh - 4, 10);
    g.fill();
    g.font = "900 17px system-ui, sans-serif";
    g.fillStyle = labelColor;
    g.textBaseline = "middle";
    g.textAlign = "left";
    g.fillText(label, 12, 16);
    if (value) {
      g.fillStyle = "#f4e9e0";
      g.textAlign = "right";
      g.fillText(value, W - 12, 16);
      g.textAlign = "left";
    }
    const x0 = 12, y0 = 30, bw = W - 24, bh = 16;
    g.fillStyle = "#2a2226";
    g.fillRect(x0, y0, bw, bh);
    g.globalAlpha = dim ? 0.35 : 1;
    g.fillStyle = color;
    g.fillRect(x0, y0, bw * Math.max(0, Math.min(1, k)), bh);
    g.globalAlpha = 1;
    g.fillStyle = "rgba(12,10,12,0.9)";
    const gap = segments <= 4 ? 4 : 2;
    for (let i = 1; i < segments; i++) g.fillRect(x0 + (bw * i) / segments - gap / 2, y0, gap, bh);
    this.tex.needsUpdate = true;
  }
  at(x, y, z) {
    this.sprite.position.set(x, y, z);
  }
  // Where it is on screen (NDC box) from `camera`, or null (behind it).
  screenBox(camera, v = new THREE.Vector3()) {
    const s = this.sprite;
    v.copy(s.position).applyMatrix4(camera.matrixWorldInverse);
    const depth = -v.z;
    if (depth <= 0.1) return null;
    const t = Math.tan(((camera.fov || 50) * Math.PI) / 360);
    // (World-sized: shrinks with distance; screen-sized: fixed.)
    const k = s.material.sizeAttenuation ? 1 / (depth * t) : 1 / t;
    const h = s.scale.y * k, w = (s.scale.x * k) / (camera.aspect || 1);
    v.copy(s.position).project(camera);
    return { x0: v.x - w / 2, x1: v.x + w / 2, y0: v.y - s.center.y * h, h };
  }
}

// Plates over vehicles close together (the player's HP bar by the TARGET
// truck while ramming it, the boss next to them) must not cover each
// other: in order, each visible plate that overlaps one already placed is
// raised on screen (its own anchor stays) by its height until it is clear.
const BASE_CENTER = new WeakMap();
export function separatePlates(plates, camera) {
  const placed = [], v = new THREE.Vector3();
  for (const p of plates) {
    if (!p) continue;
    const c = p.sprite.center;
    if (!BASE_CENTER.has(p)) BASE_CENTER.set(p, c.y);
    c.y = BASE_CENTER.get(p);
    if (!p.visible) continue;
    const b = p.screenBox(camera, v);
    if (!b) continue;
    const gap = b.h * 0.12;
    const hits = (y0) => placed.some((q) => b.x0 < q.x1 && b.x1 > q.x0 && y0 < q.y0 + q.h + gap && y0 + b.h + gap > q.y0);
    let y0 = b.y0;
    for (let k = 0; k < 4 && hits(y0); k++) {
      // (Up past the highest plate it touches.)
      const top = Math.max(...placed.filter((q) => b.x0 < q.x1 && b.x1 > q.x0 && y0 < q.y0 + q.h + gap && y0 + b.h + gap > q.y0).map((q) => q.y0 + q.h));
      y0 = top + gap;
    }
    if (y0 !== b.y0) c.y -= (y0 - b.y0) / b.h;
    placed.push({ x0: b.x0, x1: b.x1, y0, h: b.h });
  }
}
