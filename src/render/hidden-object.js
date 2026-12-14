// CHAOS HIDDEN OBJECT on screen (game/chaos-missions.js TEST_MISSIONS):
// the golden piggy bank where it hides, turning slowly - no beam, no ring,
// no marker: it has to be found. With the proximity hint on (HIDDEN_HINT)
// it twinkles once the car is within the hint's "near" distance. Found: it
// pops up, spins and shrinks away.
import * as THREE from "three";
import { piggyBank } from "./cartoon.js";
import { HIDDEN_HINT } from "../game/chaos-missions.js";

const POP = 0.8; // s

export class HiddenObjectRenderer {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.pool = [];
    this.sparkMat = new THREE.MeshBasicMaterial({ color: 0xfff2a0, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    this.sparkGeo = new THREE.OctahedronGeometry(0.16, 0);
  }
  slot(i) {
    if (this.pool[i]) return this.pool[i];
    const root = new THREE.Group();
    const model = piggyBank();
    root.add(model);
    const sparks = Array.from({ length: 3 }, () => {
      const m = new THREE.Mesh(this.sparkGeo, this.sparkMat);
      root.add(m);
      return m;
    });
    this.group.add(root);
    return (this.pool[i] = { root, model, sparks });
  }
  update(sim) {
    const list = (sim.hiddenObjects || []).filter((o) => !o.found || sim.elapsed - o.foundAt < POP);
    const p = sim.player, now = sim.elapsed;
    list.forEach((o, i) => {
      const s = this.slot(i);
      s.root.visible = true;
      s.root.position.set(o.x, o.y || 0, o.z);
      if (o.found) {
        const t = (now - o.foundAt) / POP;
        s.model.position.y = 2.5 * Math.sin(Math.PI * 0.5 * t);
        s.model.rotation.y = t * Math.PI * 4;
        s.model.scale.setScalar(Math.max(0.01, 1.3 - t));
        s.sparks.forEach((m) => (m.visible = false));
        return;
      }
      s.model.scale.setScalar(1);
      s.model.position.y = 0.05 * Math.sin(now * 2.2 + i);
      s.model.rotation.y = now * 0.6 + i;
      const near = HIDDEN_HINT.mode !== "off" && Math.hypot(o.x - p.x, o.z - p.z) <= HIDDEN_HINT.near;
      s.sparks.forEach((m, k) => {
        m.visible = near;
        if (!near) return;
        const a = now * 1.8 + (k * Math.PI * 2) / 3, tw = 0.5 + 0.5 * Math.sin(now * 7 + k * 2);
        m.position.set(Math.cos(a) * 0.9, 1.1 + 0.35 * Math.sin(now * 3 + k), Math.sin(a) * 0.9);
        m.scale.setScalar(0.4 + tw);
      });
    });
    for (let i = list.length; i < this.pool.length; i++) this.pool[i].root.visible = false;
  }
  reset() {
    for (const s of this.pool) s.root.visible = false;
  }
}
