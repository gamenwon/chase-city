// Driving practice (training): floating yellow 3D arrows over the road,
// pointing the way to drive through each checkpoint. The next checkpoint's
// arrow is full size with a ring on the road under it; the two after it
// are smaller and see-through (the road ahead); passed ones pop and go.
// A gentle up-and-down float keeps them easy to spot.
import * as THREE from "three";

const AHEAD = 3; // the next checkpoint and the two after it
const POP = 0.35; // s: a passed arrow swells and fades

function arrowGeometry() {
  // Flat, chunky arrow (tip along +y in the shape), extruded for depth,
  // then laid down so the tip points along -z (north), thickness up.
  const s = new THREE.Shape();
  const pts = [[0, 2.1], [1.7, 0.4], [0.7, 0.4], [0.7, -1.6], [-0.7, -1.6], [-0.7, 0.4], [-1.7, 0.4]];
  s.moveTo(...pts[0]);
  for (const p of pts.slice(1)) s.lineTo(...p);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.45, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.08, bevelSegments: 1 });
  g.rotateX(-Math.PI / 2);
  g.computeVertexNormals();
  return g;
}

export class CheckpointRenderer {
  constructor(scene) {
    this.group = new THREE.Group();
    scene.add(this.group);
    const geo = arrowGeometry();
    this.items = Array.from({ length: AHEAD + 1 }, () => {
      const mat = new THREE.MeshStandardMaterial({ color: 0xffcf19, emissive: 0x7a5a00, emissiveIntensity: 0.55, roughness: 0.45, transparent: true });
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = true;
      m.visible = false;
      this.group.add(m);
      return m;
    });
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(3.4, 4.1, 40),
      new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0.7, depthWrite: false }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.18;
    ring.visible = false;
    this.ring = ring;
    this.group.add(ring);
    this.popping = null;
  }
  update(sim) {
    const list = sim.checkpoints || [];
    const t = sim.elapsed;
    const next = list.findIndex((c) => !c.passed);
    // The arrow just passed (pop and fade).
    const last = next < 0 ? list.at(-1) : list[next - 1];
    const popAge = last?.passed ? t - last.passedAt : Infinity;
    this.items.forEach((m, k) => {
      if (k === AHEAD) {
        m.visible = popAge < POP;
        if (!m.visible) return;
        const u = popAge / POP;
        place(m, last, 3.2 + u * 1.5, 1.15 + u * 0.8);
        m.material.opacity = 1 - u;
        return;
      }
      const c = next < 0 ? null : list[next + k];
      m.visible = !!c;
      if (!c) return;
      const bob = 0.35 * Math.sin(t * 2.4 + c.id * 1.3);
      place(m, c, 3.2 + bob, k === 0 ? 1.15 : 0.8);
      m.material.opacity = k === 0 ? 1 : 0.45;
      m.material.emissiveIntensity = k === 0 ? 0.55 + 0.25 * Math.sin(t * 5) : 0.3;
    });
    const c = next < 0 ? null : list[next];
    this.ring.visible = !!c;
    if (c) {
      this.ring.position.x = c.x;
      this.ring.position.z = c.z;
      this.ring.scale.setScalar(1 + 0.06 * Math.sin(t * 4));
    }
  }
  reset() {
    for (const m of this.items) m.visible = false;
    this.ring.visible = false;
  }
}
function place(m, c, y, s) {
  m.position.set(c.x, y, c.z);
  m.rotation.y = Math.atan2(-c.dx, -c.dz);
  m.scale.setScalar(s);
}
