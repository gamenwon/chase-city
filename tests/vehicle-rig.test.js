// The boss proposal's moving pieces: separate, each with its own middle,
// and tracks whose links close up evenly round the loop.
import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { linkAt } from "../src/render/vehicles/track.js";
import { addRig, poseRig } from "../src/render/vehicles/rig.js";
import boss from "../src/render/vehicles/boss/high.js";
import armored from "../src/render/vehicles/armored/high.js";

test("boss: launcher, its one tube, two beacons and the tracks are pieces of their own", () => {
  assert.deepEqual(boss.moving.map((p) => [p.name, p.on ?? null]), [["launcher", null], ["tube", "launcher"], ["beaconR", "launcher"], ["beaconL", "launcher"]]);
  assert.ok(boss.track.links.length > 20);
});
test("track: links evenly spaced, lowest ones on the ground, no jump where it closes", () => {
  const { links, long } = boss.track, n = links.length;
  for (let i = 0; i < n; i++) {
    const a = links[i], b = links[(i + 1) % n], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
    assert.ok(d > long * 0.93 && d < long * 1.01, `link ${i}: ${d} of ${long}`);
  }
  const low = Math.min(...links.map((l) => l[1]));
  assert.ok(low > 0 && low < 0.05, `ground ${low}`);
  for (const [a, b] of [[linkAt(links, 0, n), links[0]], [linkAt(links, 3, 1), links[4]], [linkAt(links, 0, -1), links[n - 1]]]) a.forEach((v, k) => assert.ok(Math.abs(v - b[k]) < 1e-9));
});
test("rig: each piece turns by itself", () => {
  const car = new THREE.Group(), inner = new THREE.Group(), geo = new THREE.BoxGeometry(), mat = new THREE.MeshBasicMaterial();
  car.add(inner), (car.userData.wheels = boss.axles.flatMap(() => [new THREE.Group(), new THREE.Group()]));
  addRig(car, inner, { pieces: boss.moving, mesh: () => new THREE.Mesh(geo, mat), track: boss.track, rollers: boss.axles.map((w) => w.r), linkMesh: (k) => new THREE.InstancedMesh(geo, mat, k) });
  const { node, belts, wheels } = car.userData.rig, at = (b) => { const m = new THREE.Matrix4(); return b.getMatrixAt(0, m), m.elements[14]; };
  const was = belts.map(at);
  poseRig(car, { aim: 0.5, pitch: 0.3, beacon: 1, left: 0, right: 0.1 });
  assert.equal(node.launcher.rotation.y, 0.5), assert.equal(node.tube.rotation.x, 0.3);
  assert.notEqual(node.beaconR.rotation.y, node.beaconL.rotation.y);
  assert.notEqual(at(belts[0]), was[0]), assert.equal(at(belts[1]), was[1]);
  assert.ok(wheels[0].rotation.x < 0), assert.ok(!wheels[1].rotation.x);
  assert.deepEqual(car.userData.wheels, [], "nothing for the game to steer");
});
test("armored (proposal): only its tracks move, and they run without a launcher", () => {
  assert.equal(armored.moving, undefined);
  const geo = new THREE.BoxGeometry(), mat = new THREE.MeshBasicMaterial(), car = new THREE.Group(), inner = new THREE.Group();
  car.add(inner), (car.userData.wheels = armored.axles.flatMap(() => [new THREE.Group(), new THREE.Group()]));
  addRig(car, inner, { pieces: [], mesh: null, track: armored.track, rollers: armored.axles.map((w) => w.r), linkMesh: (k) => new THREE.InstancedMesh(geo, mat, k) });
  const at = () => { const m = new THREE.Matrix4(); car.userData.rig.belts[0].getMatrixAt(3, m); return m.elements.slice(12, 15); }, before = at();
  poseRig(car, { aim: 1, pitch: 0.1, beacon: 1, left: 0.05, right: 0.05 });
  assert.notDeepEqual(at(), before);
});
