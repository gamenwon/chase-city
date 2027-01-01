import * as THREE from "three";
import { look } from "./view-test.js";
import { CONFIG } from "../game/config.js";

// V1.8: a wreck is the burnt-out police car itself, resting on its roof in
// exactly the pose the crash animation ends in (see wreckPose), with a scorch
// mark, ground fragments, a fire that keeps burning and a tall smoke column.
// Everything persists until RESTART; offscreen wrecks keep their data and slot
// but are detached from the scene so they cost nothing to draw.
export const WRECK_ROLL = 0.18;
export const WRECK_LIFT = 1.75;
export const FLAME_COUNT = 5;
export const SMOKE_COUNT = 6;
export const EMBER_COUNT = 4;
// Off-screen wrecks that keep their render slot (see update()).
export const WRECK_SLOT_KEEP = 64;

// Extra fire intensity when a nearby explosion re-ignites a wreck.
export function flareBoost(wreck, elapsed) {
  if (wreck.flaredAt === undefined || elapsed < wreck.flaredAt) return 0;
  return 1.2 * Math.exp(-(elapsed - wreck.flaredAt) / 1.5);
}

// Crash animation pose for a police car t seconds after its explosion. At
// t >= CONFIG.wreckSeconds it equals the persistent wreck pose.
export function wreckPose(t) {
  const time = Math.max(0, t),
    f = Math.min(1, time / CONFIG.wreckSeconds);
  return {
    y: Math.max(0, 9 * time - 10 * time * time) * (1 - f) + WRECK_LIFT * f,
    pitch: Math.PI * f,
    roll: WRECK_ROLL * f,
  };
}

// Which car a new wreck was: the one that went up where it lies.
function kindOf(sim, w) {
  if (w.shape === "trailer") return "trailer";
  const here = (c) => c && Math.hypot(c.x - w.sx, c.z - w.sz) < 0.6;
  if (sim.target?.state === "wrecked" && here(sim.target)) return "target";
  if ((sim.carriers || []).some((c) => c.state === "wrecked" && here(c))) return "carrier";
  return (sim.police || []).find((c) => c.state !== "active" && here(c))?.heavy || "patrol";
}
export class WreckRenderer {
  constructor(scene) {
    this.scene = scene;
    this.kinds = new WeakMap(); // (wreck -> which car it was)
    this.geometry = new THREE.BoxGeometry(1, 1, 1);
    this.puff = new THREE.IcosahedronGeometry(1, 0);
    this.disc = new THREE.CircleGeometry(1, 20);
    const standard = (color) =>
      new THREE.MeshStandardMaterial({ color, roughness: 1 });
    // Shared by every wreck: 0 charred paint, 1 black, 2 orange flame,
    // 3 yellow flame, 4 dark smoke, 5 grey smoke, 6 dim red lamp,
    // 7 dim blue lamp, 8 scorch decal, 9 ember glow, 10 sparks.
    this.materials = [
      standard(0x8a877f),
      standard(0x0b0d0e),
      new THREE.MeshBasicMaterial({ color: 0xff6b00 }),
      new THREE.MeshBasicMaterial({ color: 0xffd520 }),
      standard(0x17191b),
      standard(0x4b4f52),
      standard(0x5a1418),
      standard(0x13304f),
      new THREE.MeshBasicMaterial({
        color: 0x050505,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      }),
      new THREE.MeshBasicMaterial({
        color: 0xff7a18,
        transparent: true,
        opacity: 0.38,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        polygonOffset: true,
        polygonOffsetFactor: -3,
      }),
      new THREE.MeshBasicMaterial({
        color: 0xffc23a,
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    ];
    this.createSlot = () => {
      const group = new THREE.Group();
      group.visible = false;
      const parts = [];
      // (Every part is drawn through the shared batches - see draw(); the
      // slot's own meshes only hold its transforms.)
      const part = (m, geo, mat) => {
        m.visible = false;
        parts.push({ m, key: `${geo}:${mat}`, shell: m.userData.shell });
        return m;
      };
      const box = (parent, x, y, z, w, h, d, mat = 0) => {
        const mesh = new THREE.Mesh(this.geometry, this.materials[mat]);
        mesh.userData.shell = parent !== group; // (the car's own)
        const m = part(mesh, "box", mat);
        m.position.set(x, y, z);
        m.scale.set(w, h, d);
        parent.add(m);
        return m;
      };
      // Same proportions as the live police car model in scene.js.
      const body = new THREE.Group();
      body.rotation.order = "XYZ";
      group.add(body);
      box(body, 0, 0.65, 0, 1.8, 0.65, 3.4, 0);
      box(body, 0, 1.15, 0.15, 1.5, 0.6, 1.6, 1);
      box(body, 0, 1.5, 0.2, 1.55, 0.12, 1.45, 0);
      box(body, 0, 0.72, -0.95, 1.82, 0.15, 0.65, 1);
      box(body, -0.4, 1.65, 0.2, 0.65, 0.22, 0.4, 6);
      box(body, 0.4, 1.65, 0.2, 0.65, 0.22, 0.4, 7);
      for (const x of [-0.95, 0.95])
        for (const z of [-1.05, 1.05]) box(body, x, 0.4, z, 0.3, 0.65, 0.65, 1);
      const scorch = part(new THREE.Mesh(this.disc, this.materials[8]), "disc", 8);
      scorch.rotation.x = -Math.PI / 2;
      scorch.position.y = 0.2;
      scorch.scale.setScalar(3.4);
      group.add(scorch);
      const glow = part(new THREE.Mesh(this.disc, this.materials[9]), "disc", 9);
      glow.rotation.x = -Math.PI / 2;
      glow.position.y = 0.22;
      group.add(glow);
      for (let i = 0; i < 4; i++) {
        const m = box(
          group,
          Math.sin(i * 2.4) * 2.5,
          0.22,
          Math.cos(i * 2.4) * 2.5,
          0.45,
          0.25,
          0.7,
          i % 2,
        );
        m.rotation.y = i;
      }
      const flames = Array.from({ length: FLAME_COUNT }, (_, i) => {
        const m = part(new THREE.Mesh(this.puff, this.materials[2 + (i % 2)]), "puff", 2 + (i % 2));
        group.add(m);
        return m;
      });
      const smoke = Array.from({ length: SMOKE_COUNT }, (_, i) => {
        const m = part(new THREE.Mesh(this.puff, this.materials[4 + (i % 2)]), "puff", 4 + (i % 2));
        group.add(m);
        return m;
      });
      const embers = Array.from({ length: EMBER_COUNT }, () => {
        const m = part(new THREE.Mesh(this.puff, this.materials[10]), "puff", 10);
        group.add(m);
        return m;
      });
      return { group, body, scorch, glow, flames, smoke, embers, parts, id: null };
    };
    // V2.0 performance: all wrecks are drawn as one instanced batch per
    // (shape, material) - the same parts, transforms and shared materials
    // as before, a dozen draw calls however many wrecks burn on screen
    // (each wreck's ~34 parts used to be one draw call each). Created in
    // the order the parts were (scorch before glow before sparks, as the
    // transparent ones were drawn within a wreck).
    this.batches = new Map();
    this.batchRoot = null;
    this.pool = Array.from(
      { length: CONFIG.initialWreckSlots },
      this.createSlot,
    );
    this.slots = new Map();
    this.frustum = new THREE.Frustum();
    this.matrix = new THREE.Matrix4();
    this.sphere = new THREE.Sphere(new THREE.Vector3(), 8);
  }
  update(sim, camera) {
    this.frustum.setFromProjectionMatrix(
      this.matrix.multiplyMatrices(
        camera.projectionMatrix,
        camera.matrixWorldInverse,
      ),
    );
    for (const w of sim.wrecks) {
      this.sphere.center.set(w.x, (w.y || 0) + 4, w.z);
      const visible =
        this.frustum.intersectsSphere(this.sphere) &&
        sim.elapsed - w.born >= CONFIG.wreckSeconds;
      let slot = this.slots.get(w.id);
      // Offscreen data survives without allocating or animating render objects.
      if (!visible) {
        if (slot && slot.group.visible) {
          slot.group.visible = false;
          slot.hiddenAt = sim.elapsed;
          this.scene.remove(slot.group);
        }
        continue;
      }
      if (!slot) {
        slot = this.pool.find((s) => s.id === null);
        if (!slot) {
          slot = this.createSlot();
          this.pool.push(slot);
        }
        slot.id = w.id;
        slot.lastEffectTime = -Infinity;
        this.slots.set(w.id, slot);
        slot.group.position.set(w.x, w.y || 0, w.z);
        // Identical Euler (order XYZ) to the police mesh in scene.js, so the
        // car does not jump when the crash animation hands over to the wreck.
        slot.body.rotation.set(Math.PI, w.angle, WRECK_ROLL);
        slot.body.position.y = WRECK_LIFT;
        // The target truck's container trailer: the same burnt shell
        // stretched to its 6.2 x 2.1 m box and crushed onto its roof;
        // a wider scorch. (Pooled slots: always set back.)
        const long = w.shape === "trailer";
        slot.body.scale.set(long ? 1.17 : 1, long ? 2 : 1, long ? 1.82 : 1);
        if (long) slot.body.position.y = 2.05;
        if (!this.kinds.has(w)) this.kinds.set(w, kindOf(sim, w));
        slot.kind = this.kinds.get(w);
        if (this.fleet) slot.body.scale.setScalar(1);
        slot.scorch.scale.setScalar(long ? 5 : 3.4);
      }
      // (On the surface it lies on: a deck, a slope, the street. A wreck
      // can be shoved, or drop with a fallen deck span.)
      slot.group.position.set(w.x, w.y || 0, w.z);
      slot.group.scale.setScalar(look.car);
      const reentered = !slot.group.visible;
      if (!slot.group.parent) this.scene.add(slot.group);
      slot.group.visible = true;
      const distance = camera.position.distanceTo(slot.group.position);
      const interval = distance > 100 ? 0.2 : distance > 60 ? 0.1 : 0;
      if (!reentered && sim.elapsed - slot.lastEffectTime < interval) continue;
      slot.lastEffectTime = sim.elapsed;
      const age = sim.elapsed - w.born;
      // A fresh wreck burns hardest, then settles into a steady fire that
      // never goes out before RESTART.
      const flare = flareBoost(w, sim.elapsed);
      const fury = 1 + 0.6 * Math.exp(-Math.max(0, age - 0.9) / 4) + flare;
      slot.glow.scale.setScalar(2.4 + Math.sin(age * 9) * 0.25 + fury * 0.4);
      slot.flames.forEach((m, i) => {
        const t = age * 5.5 + i * 1.7;
        m.position.set(
          Math.sin(i * 2.4) * 0.7,
          1.9 + Math.abs(Math.sin(t)) * 0.45 * fury + (i % 2) * 0.2,
          Math.cos(i * 2.4) * 1.1,
        );
        m.scale.set(
          0.45 * fury,
          (0.75 + Math.sin(t) * 0.25) * fury,
          0.45 * fury,
        );
      });
      slot.smoke.forEach((m, i) => {
        const t = (age * 0.45 + i / SMOKE_COUNT) % 1;
        m.position.set(
          Math.sin(i * 2.4) * t * 1.4 + t * 1.2,
          2.4 + t * 8,
          Math.cos(i * 2.4) * t * 1.4,
        );
        m.scale.setScalar(
          (0.35 + t * 1.3) * Math.sin(Math.PI * t) * (1 + flare * 0.4),
        );
      });
      // Sparks shoot up out of the fire and drift with the smoke.
      slot.embers.forEach((m, i) => {
        const t = (age * (0.9 + i * 0.17) + i / EMBER_COUNT) % 1;
        m.position.set(
          Math.sin(i * 1.9 + age) * (0.4 + t * 1.2),
          2 + t * (4 + flare * 3),
          Math.cos(i * 1.9 + age) * (0.4 + t),
        );
        m.scale.setScalar(0.11 * (1 - t) * (1 + flare));
      });
    }
    // Wrecks swept away (CLEAR item): their slots go back to the pool.
    if (this.slots.size && (sim.stats?.cleared || 0) !== this.clearedSeen) {
      this.clearedSeen = sim.stats?.cleared || 0;
      const ids = new Set(sim.wrecks.map((w) => w.id));
      for (const [id, slot] of this.slots) if (!ids.has(id)) this.release(id, slot);
    }
    // 8th round: an off-screen wreck keeps its slot (it comes back into
    // view in the same one) only while there are at most WRECK_SLOT_KEEP
    // slots; past that, the ones off screen longest go back to the pool.
    // Before, every wreck ever seen held a slot (~34 meshes) until RESTART,
    // so a long run's memory grew with every police car wrecked. A slot
    // keeps nothing of its own - pose, scale and the fire's animation are
    // set from the wreck's data when it is taken again - so nothing on
    // screen changes; the pool is now as big as the most wrecks ever on
    // screen together (or WRECK_SLOT_KEEP).
    if (this.slots.size > WRECK_SLOT_KEEP) {
      const hidden = [];
      for (const [id, slot] of this.slots) if (!slot.group.visible) hidden.push([id, slot]);
      hidden.sort((a, b) => (a[1].hiddenAt ?? 0) - (b[1].hiddenAt ?? 0));
      for (const [id, slot] of hidden) {
        if (this.slots.size <= WRECK_SLOT_KEEP) break;
        this.release(id, slot);
      }
    }
    this.draw();
  }
  // A slot back to the pool (its wreck off screen or gone).
  release(id, slot) {
    slot.id = null;
    slot.group.visible = false;
    this.scene.remove(slot.group);
    this.slots.delete(id);
  }
  // The new look (fleet/fleet.js): each wreck the burnt shell of its own
  // model instead of the boxes; null: the boxes.
  setFleet(fleet) {
    this.fleet = fleet;
    this.reset();
  }
  addShell(slot, need) {
    const key = `shell:${slot.kind}`;
    let b = this.batches.get(key);
    if (!b || b.instanceMatrix.count < need) {
      const { geometry, material } = this.fleet.wreck(slot.kind), next = new THREE.InstancedMesh(geometry, material, Math.max(16, 2 ** Math.ceil(Math.log2(need))));
      (next.frustumCulled = false), (next.castShadow = next.receiveShadow = true), (next.name = `wreck-batch-${key}`), (next.count = b?.count || 0);
      if (b) next.instanceMatrix.array.set(b.instanceMatrix.array), this.batchRoot.remove(b), b.dispose();
      this.batches.set(key, (b = next)), this.batchRoot.add(next);
    }
    b.setMatrixAt(b.count++, slot.body.matrixWorld);
  }
  // The batch for one (shape, material), grown (doubled) when full.
  batch(key, need) {
    let b = this.batches.get(key);
    if (b && b.instanceMatrix.count >= need) return b;
    const [geo, mat] = key.split(":");
    const size = Math.max(64, 2 ** Math.ceil(Math.log2(need)));
    const geometry = geo === "box" ? this.geometry : geo === "disc" ? this.disc : this.puff;
    const next = new THREE.InstancedMesh(geometry, this.materials[+mat], size);
    next.frustumCulled = false; // (each wreck is culled on its own above)
    next.count = 0;
    next.name = `wreck-batch-${key}`;
    // (The see-through ground decals - scorch, glow - first among the
    // see-through things, as the ground they lie on; additive sparks do
    // not care.)
    if (geo === "disc") next.renderOrder = -1;
    if (b) {
      this.batchRoot?.remove(b);
      b.dispose(); // (its instance buffer; shape and material are shared)
    }
    this.batches.set(key, next);
    this.batchRoot?.add(next);
    return next;
  }
  // Copy every on-screen wreck part's world matrix into its batch.
  draw() {
    const shown = [];
    for (const slot of this.slots.values()) if (slot.group.parent && slot.group.visible) shown.push(slot);
    if (!shown.length) {
      if (this.batchRoot?.parent) this.scene.remove(this.batchRoot);
      return;
    }
    if (!this.batchRoot) {
      this.batchRoot = new THREE.Group();
      this.batchRoot.name = "wreck-batches";
      this.batchRoot.matrixAutoUpdate = false;
      // (Batches made in the parts' order: the first slot lists them.)
      for (const { key } of this.pool[0]?.parts || []) this.batch(key, 1);
    }
    if (!this.batchRoot.parent) this.scene.add(this.batchRoot);
    const need = new Map();
    for (const { key, shell } of shown[0].parts) if (!shell || !this.fleet) need.set(key, (need.get(key) || 0) + shown.length);
    for (const b of this.batches.values()) b.count = 0;
    for (const [key, n] of need) this.batch(key, n).count = 0;
    for (const slot of shown) {
      slot.group.updateMatrixWorld(true);
      if (this.fleet) this.addShell(slot, shown.length);
      for (const { m, key, shell } of slot.parts) {
        if (shell && this.fleet) continue;
        const b = this.batches.get(key);
        b.setMatrixAt(b.count++, m.matrixWorld);
      }
    }
    for (const b of this.batches.values()) b.instanceMatrix.needsUpdate = true;
  }
  reset() {
    this.slots.clear();
    for (const s of this.pool) {
      s.id = null;
      s.group.visible = false;
      this.scene.remove(s.group);
    }
    if (this.batchRoot) {
      this.scene.remove(this.batchRoot);
      for (const b of this.batches.values()) b.count = 0;
    }
  }
}
