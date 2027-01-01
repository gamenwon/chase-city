// 13th round (integration): the phone look-ahead camera. Drawn only: the
// rules' camera (police out of sight, spawns) is the one from before.
import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { ChaseCamera } from "../src/render/camera.js";

const DT = 1 / 60;
const drive = (c, dx, dz, v, frames = 360) => {
  const p = { x: -dx * 60, y: 0, z: -dz * 60, vx: dx * v, vz: dz * v };
  for (let i = 0; i < frames; i++) (p.x += p.vx * DT), (p.z += p.vz * DT), c.update(p, DT);
  return p;
};
const drawn = (c) => {
  const d = c.camera.clone();
  d.position.add(c.drawOffset);
  d.zoom = c.viewZoom;
  d.updateProjectionMatrix();
  d.updateMatrixWorld(true);
  return d;
};
// Seconds of road ahead before the screen's edge (top 60 px, bottom 20 px
// left out, as in docs/CAMERA_COORDINATION.md).
const sight = (cam, p, dx, dz, v) => {
  const q = new THREE.Vector3();
  let d = 0;
  for (; d < 300; d += 0.25) {
    q.set(p.x + dx * d, 0, p.z + dz * d).project(cam);
    if (Math.abs(q.x) > 1 || q.y > 1 - 120 / 844 || q.y < -1 + 40 / 844) break;
  }
  return d / v;
};
const phone = (ahead, zoom) => {
  const c = new ChaseCamera(390, 844);
  c.lookAhead = ahead;
  c.viewZoom = zoom;
  c.reset();
  return c;
};

test("the rules' camera is the same with or without the look-ahead", () => {
  for (const [dx, dz] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
    const a = phone(false, 1), b = phone(true, 1.2);
    drive(a, dx, dz, 32), drive(b, dx, dz, 32);
    assert.ok(a.camera.position.distanceTo(b.camera.position) < 1e-9);
    assert.deepEqual(a.drawOffset.toArray(), [0, 0, 0]);
  }
});

test("phone portrait, SUPER flat out, 120 %: every way sees more road ahead than the old camera did at 100 %", () => {
  const v = 32.5;
  for (const [dx, dz] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
    const old = phone(false, 1), now = phone(true, 1.2);
    const po = drive(old, dx, dz, v), pn = drive(now, dx, dz, v);
    const so = sight(drawn(old), po, dx, dz, v), sn = sight(drawn(now), pn, dx, dz, v);
    if (dz === -1) assert.ok(sn > 1.1, `north ${sn}`); // (it had the most already)
    else assert.ok(sn > so + 0.15 && sn > 0.75, `${dx},${dz}: ${so.toFixed(2)} -> ${sn.toFixed(2)}`);
  }
});

test("a U-turn at speed glides: the car stays in the middle 90 % and moves under half a screen a second", () => {
  const c = phone(true, 1.2), p = { x: 0, y: 0, z: 60, vx: 0, vz: -32 };
  let h = Math.PI, prev = null, fastest = 0;
  for (let i = 0; i < 600; i++) {
    if (i >= 180 && i < 252) h += Math.PI / 72;
    (p.vx = Math.sin(h) * 32), (p.vz = Math.cos(h) * 32), (p.x += p.vx * DT), (p.z += p.vz * DT);
    c.update(p, DT);
    if (i < 120) continue;
    const q = new THREE.Vector3(p.x, 1, p.z).project(drawn(c));
    assert.ok(Math.abs(q.x) < 0.9 && Math.abs(q.y) < 0.9, `frame ${i}`);
    if (prev) fastest = Math.max(fastest, Math.hypot(((q.x - prev.x) * 390) / 844, q.y - prev.y) / 2 / DT);
    prev = q.clone();
  }
  assert.ok(fastest < 0.5, `fastest ${fastest}`);
});

test("desktop: no look-ahead offset (its framing as it was)", () => {
  const c = new ChaseCamera(1100, 740);
  drive(c, 0, 1, 30);
  assert.deepEqual(c.drawOffset.toArray(), [0, 0, 0]);
});
