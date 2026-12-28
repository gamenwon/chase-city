// 8th round, long CHAOS play: the wreck renderer's slots stay bounded.
// Every wreck persists until RESTART (V1.6), but an off-screen wreck no
// longer holds its render slot (~34 meshes) for the rest of the run once
// more than WRECK_SLOT_KEEP slots are taken - the ones off screen longest
// go back to the pool - and a wreck that comes back into view is drawn
// exactly as before (same pose, scale and fire).
import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { Simulation } from "../src/game/simulation.js";
import { addWreck, updateWrecks } from "../src/game/wrecks.js";
import { WreckRenderer, WRECK_SLOT_KEEP, WRECK_LIFT, WRECK_ROLL } from "../src/render/wrecks.js";

const empty = () => {
  const s = new Simulation({ buildings: [], obstacles: [] }, { reinforcements: false, barricades: false });
  s.start();
  s.police = [];
  return s;
};
const look = (camera, x, z) => {
  camera.position.set(x + 20, 40, z + 40);
  camera.lookAt(x, 0, z);
  camera.updateMatrixWorld(true);
};
// (What a wreck looks like on screen: its parts' world matrices.)
const drawn = (slot) => {
  slot.group.updateMatrixWorld(true);
  return slot.parts.map(({ m }) => m.matrixWorld.elements.map((v) => +v.toFixed(5)));
};

test("a long run's wrecks seen one area at a time: the slot pool stays bounded", () => {
  const s = empty(), scene = new THREE.Scene(), r = new WreckRenderer(scene);
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 300);
  // 240 wrecks in 40 places 400 m apart, six each; the camera visits each
  // place once (as a long run's chase moves across the city).
  const AREAS = 40;
  for (let a = 0; a < AREAS; a++) {
    for (let i = 0; i < 6; i++) addWreck(s, { x: a * 400 + i * 3, z: 0, angle: i * 0.4 });
    s.elapsed += 2;
    updateWrecks(s);
    look(camera, a * 400 + 7, 0);
    r.update(s, camera);
    assert.equal([...r.slots.values()].filter((q) => q.group.visible).length, 6);
  }
  assert.equal(s.wrecks.length, 240); // (the wrecks themselves all stay)
  assert.ok(r.slots.size <= WRECK_SLOT_KEEP + 6, `slots ${r.slots.size}`);
  assert.ok(r.pool.length <= WRECK_SLOT_KEEP + 6, `pool ${r.pool.length}`);
  // Only slots in use, each for a wreck that exists, never two for one.
  const ids = new Set(s.wrecks.map((w) => w.id));
  for (const [id, slot] of r.slots) assert.ok(ids.has(id) && slot.id === id);
  assert.equal(new Set([...r.slots.values()]).size, r.slots.size);
  // Nothing hidden left in the scene; the visible ones are drawn.
  assert.equal(scene.children.filter((o) => o !== r.batchRoot).length, 6);
});

test("a wreck whose slot went back to the pool looks the same when seen again", () => {
  const s = empty(), scene = new THREE.Scene(), r = new WreckRenderer(scene);
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 300);
  const first = addWreck(s, { x: 0, z: 0, angle: 0.7 });
  s.elapsed = 2;
  updateWrecks(s);
  look(camera, 0, 0);
  r.update(s, camera);
  const slot0 = r.slots.get(first.id);
  const before = drawn(slot0);
  assert.equal(slot0.body.position.y, WRECK_LIFT);
  // Elsewhere: more than WRECK_SLOT_KEEP other wrecks come and go.
  for (let a = 1; a <= WRECK_SLOT_KEEP + 10; a++) {
    addWreck(s, { x: a * 400, z: 0, angle: a });
    s.elapsed += 1;
    updateWrecks(s);
    look(camera, a * 400, 0);
    r.update(s, camera);
  }
  assert.ok(!r.slots.has(first.id), "the first wreck's slot was handed back");
  assert.ok(s.wrecks.includes(first));
  // Back to it.
  look(camera, 0, 0);
  r.update(s, camera);
  const slot1 = r.slots.get(first.id);
  assert.ok(slot1 && slot1.group.visible);
  assert.deepEqual([slot1.body.rotation.x, slot1.body.rotation.y, slot1.body.rotation.z], [Math.PI, 0.7, WRECK_ROLL]);
  assert.equal(slot1.body.position.y, WRECK_LIFT);
  assert.deepEqual([slot1.group.position.x, slot1.group.position.z], [0, 0]);
  assert.deepEqual(slot1.body.scale.toArray(), [1, 1, 1]);
  // The burnt shell and scorch are where they were (fire puffs animate).
  const after = drawn(slot1);
  const still = (m) => slot1.parts.findIndex((p) => p.m === m);
  for (const k of [still(slot1.scorch), ...slot1.body.children.map(still)]) assert.deepEqual(after[k], before[k]);
});

test("a trailer wreck's stretched shell does not leak into the next wreck that takes its slot", () => {
  const s = empty(), scene = new THREE.Scene(), r = new WreckRenderer(scene);
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 300);
  addWreck(s, { x: 0, z: 0, angle: 0 }, 0, { w: 2.1, l: 6.2, shape: "trailer" });
  s.elapsed = 2;
  updateWrecks(s);
  look(camera, 0, 0);
  r.update(s, camera);
  for (let a = 1; a <= WRECK_SLOT_KEEP + 4; a++) {
    addWreck(s, { x: a * 400, z: 0, angle: 0 });
    s.elapsed += 1;
    updateWrecks(s);
    look(camera, a * 400, 0);
    r.update(s, camera);
    for (const slot of r.slots.values()) if (slot.group.visible && slot.id !== 1) assert.deepEqual(slot.body.scale.toArray(), [1, 1, 1]);
  }
});
