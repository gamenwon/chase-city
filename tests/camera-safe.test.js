// Camera safe area (render/camera.js): the car is never drawn under the
// HUD (top bar, durability + item slots, steering arrows), in portrait or
// landscape, also when the view lags far behind (teleport, crash), at the
// city edge where the view stops, and on a raised deck. Camera only: the
// car itself is not moved.
import test from "node:test";
import assert from "node:assert/strict";
import { ChaseCamera } from "../src/render/camera.js";

const VIEWS = {
  portrait: { w: 390, h: 844, rect: { top: 70, bottom: 733, left: 4, right: 386 } },
  landscape: { w: 844, h: 390, rect: { top: 61, bottom: 295, left: 4, right: 840 } },
};
function screenBox(cam, p) {
  const pts = [];
  for (const lx of [-1.2, 1.2]) for (const lz of [-2.3, 2.3]) for (const ly of [0, 1.6]) {
    const ca = Math.cos(p.angle || 0), sa = Math.sin(p.angle || 0);
    const v = cam.ndc.clone().set(p.x + lx * ca + lz * sa, (p.y || 0) + ly, p.z - lx * sa + lz * ca).project(cam.camera);
    pts.push({ x: ((v.x + 1) / 2) * cam.safe.px.width, y: ((1 - v.y) / 2) * cam.safe.px.height, z: v.z });
  }
  return { l: Math.min(...pts.map((q) => q.x)), r: Math.max(...pts.map((q) => q.x)), t: Math.min(...pts.map((q) => q.y)), b: Math.max(...pts.map((q) => q.y)), behind: pts.some((q) => q.z > 1) };
}
for (const [name, V] of Object.entries(VIEWS)) {
  test(`camera safe area (${name}): the car stays inside the HUD-free box in every case`, () => {
    const cam = new ChaseCamera(V.w, V.h);
    cam.bounds = 120;
    cam.setSafeArea(V.rect, V.w, V.h);
    const cases = [];
    // Driving hard in 16 directions, with the view lagging (big dt jumps).
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      cases.push({ start: { x: 0, z: 0 }, a, speed: 34 });
    }
    // At each city edge and corner, heading out (the view stops there).
    for (const [x, z] of [[0, 110], [0, -110], [110, 0], [-110, 0], [105, 105], [-105, -105]]) cases.push({ start: { x, z }, a: Math.atan2(-x, -z) + Math.PI, speed: 30 });
    let frames = 0;
    for (const c of cases) {
      const p = { x: c.start.x, z: c.start.z, y: 0, angle: c.a, vx: -Math.sin(c.a) * c.speed, vz: -Math.cos(c.a) * c.speed };
      cam.reset();
      for (let i = 0; i < 30; i++) cam.update(p, 1 / 30);
      for (let f = 0; f < 120; f++) {
        // Swerves, a sudden reversal (crash), a teleport-sized jump.
        if (f === 60) (p.vx *= -1), (p.vz *= -1), (p.angle += Math.PI);
        if (f === 90) (p.x += 25), (p.z -= 18);
        p.x += p.vx / 60;
        p.z += p.vz / 60;
        cam.update(p, f % 10 === 0 ? 0.25 : 1 / 60);
        const b = screenBox(cam, p);
        frames++;
        assert.ok(!b.behind, `${name} case ${cases.indexOf(c)} frame ${f}: car behind the view`);
        assert.ok(b.t >= V.rect.top - 1 && b.b <= V.rect.bottom + 1 && b.l >= V.rect.left - 1 && b.r <= V.rect.right + 1, `${name} case ${cases.indexOf(c)} frame ${f}: car box ${JSON.stringify(b)} outside ${JSON.stringify(V.rect)}`);
      }
    }
    assert.ok(frames > 2000);
  });
}
test("camera safe area: on a raised deck (y 6 m) too; and a resize to the other orientation takes the new box", () => {
  const cam = new ChaseCamera(390, 844);
  cam.setSafeArea(VIEWS.portrait.rect, 390, 844);
  const p = { x: 10, z: 10, y: 6, angle: Math.PI, vx: 0, vz: 30 };
  for (let f = 0; f < 120; f++) {
    p.z += p.vz / 60;
    cam.update(p, 1 / 60);
    const b = screenBox(cam, p);
    assert.ok(b.b <= VIEWS.portrait.rect.bottom + 1 && b.t >= VIEWS.portrait.rect.top - 1, `frame ${f} ${JSON.stringify(b)}`);
  }
  cam.resize(844, 390);
  cam.setSafeArea(VIEWS.landscape.rect, 844, 390);
  cam.update(p, 1 / 60);
  const b = screenBox(cam, p);
  assert.ok(b.b <= VIEWS.landscape.rect.bottom + 1 && b.t >= VIEWS.landscape.rect.top - 1, JSON.stringify(b));
});
