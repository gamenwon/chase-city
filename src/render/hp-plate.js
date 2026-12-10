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
}
