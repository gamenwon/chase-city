// 13th round: how far ahead the driver sees, headless (the game's own
// ChaseCamera, no page). Phone portrait 390 x 844 unless --size W,H.
//   node scripts/camera-sight.mjs [--size 390,844] [--zooms 1,1.2] [--json]
// For each camera (classic = before the 13th round, ahead = look-ahead), each
// zoom and each speed (STARTER and SUPER top speeds), a car driving straight
// N / E / S / W from the map's middle: seconds until the screen's edge along
// the way it drives (the top 60 px and the bottom 20 px left out, as in
// docs/CAMERA_COORDINATION.md), and where the car stands on the screen.
// Then two turns at speed (90 degrees in 0.6 s, a U-turn in 1.2 s): the
// car's fastest move across the screen (screen heights per second) and
// whether it ever left the screen's middle 90 %.
import * as THREE from "three";
import { ChaseCamera } from "../src/render/camera.js";
import { getVehicle } from "../src/game/vehicles.js";

const arg = (k, d) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > 0 ? process.argv[i + 1] : d;
};
const [W, H] = arg("size", "390,844").split(",").map(Number);
const zooms = arg("zooms", "1,1.2").split(",").map(Number);
const top = getVehicle("starter"), sup = getVehicle("super");
const speeds = [["STARTER", top.stats?.topSpeed ?? top.topSpeed], ["SUPER", sup.stats?.topSpeed ?? sup.topSpeed]];
const DT = 1 / 60, TOPPX = 60, BOTPX = 20;

function rig(mode, zoom) {
  const c = new ChaseCamera(W, H);
  c.lookAhead = mode === "ahead";
  c.viewZoom = zoom;
  c.bounds = null;
  c.reset();
  return c;
}
// The drawn camera (the game draws with the rig camera zoomed: scene.js).
function drawn(c) {
  const d = c.camera.clone();
  d.position.add(c.drawOffset); // (the drawn view: scene.js syncCamera)
  d.zoom = c.viewZoom;
  d.updateProjectionMatrix();
  d.updateMatrixWorld(true);
  return d;
}
const yTop = 1 - (2 * TOPPX) / H, yBot = -1 + (2 * BOTPX) / H;
function sight(cam, p, dx, dz, v) {
  let d = 0;
  const q = new THREE.Vector3();
  while (d < 300) {
    q.set(p.x + dx * d, 0, p.z + dz * d).project(cam);
    if (Math.abs(q.x) > 1 || q.y > yTop || q.y < yBot) break;
    d += 0.25;
  }
  return d / v;
}
function straight(mode, zoom, v) {
  const out = {};
  for (const [k, dx, dz] of [["N", 0, -1], ["E", 1, 0], ["S", 0, 1], ["W", -1, 0]]) {
    const c = rig(mode, zoom), p = { x: -dx * 60, y: 0, z: -dz * 60, vx: 0, vz: 0 };
    let s = 0, n = 0, pos;
    for (let i = 0; i < 360; i++) {
      // (Speeding up over the first second, then flat out.)
      const sp = Math.min(v, (v * i) / 60);
      (p.vx = dx * sp), (p.vz = dz * sp), (p.x += p.vx * DT), (p.z += p.vz * DT);
      c.update(p, DT);
      if (i < 240) continue;
      const cam = drawn(c);
      s += sight(cam, p, dx, dz, v), n++;
      const q = new THREE.Vector3(p.x, 1, p.z).project(cam);
      pos = [Math.round(((q.x + 1) / 2) * W), Math.round(((1 - q.y) / 2) * H)];
    }
    out[k] = { s: +(s / n).toFixed(2), px: pos };
  }
  return out;
}
function turn(mode, zoom, v, angle, secs) {
  const c = rig(mode, zoom), p = { x: 0, y: 0, z: 60, vx: 0, vz: -v };
  let h = Math.PI, maxMove = 0, outside = 0, prev = null;
  for (let i = 0; i < 600; i++) {
    const t = i * DT;
    if (t > 3 && t < 3 + secs) h += (angle / secs) * DT;
    (p.vx = Math.sin(h) * v), (p.vz = Math.cos(h) * v), (p.x += p.vx * DT), (p.z += p.vz * DT);
    c.update(p, DT);
    if (i < 120) continue;
    const q = new THREE.Vector3(p.x, 1, p.z).project(drawn(c));
    if (Math.abs(q.x) > 0.9 || Math.abs(q.y) > 0.9) outside++;
    if (prev) maxMove = Math.max(maxMove, Math.hypot(((q.x - prev.x) * W) / H, q.y - prev.y) / 2 / DT);
    prev = q.clone();
  }
  return { maxScreenPerS: +maxMove.toFixed(2), outsideFrames: outside };
}

const rows = [];
for (const mode of ["classic", "ahead"])
  for (const zoom of zooms)
    for (const [name, v] of speeds) {
      const s = straight(mode, zoom, v);
      rows.push({ mode, zoom, car: name, v: +v.toFixed(1), ...Object.fromEntries(Object.entries(s).map(([k, r]) => [k, r.s])), min: Math.min(...Object.values(s).map((r) => r.s)), pos: Object.fromEntries(Object.entries(s).map(([k, r]) => [k, r.px])), turn90: turn(mode, zoom, v, Math.PI / 2, 0.6), uturn: turn(mode, zoom, v, Math.PI, 1.2) });
    }
if (process.argv.includes("--json")) console.log(JSON.stringify(rows, null, 1));
else {
  console.log(`screen ${W}x${H}; seconds of road ahead (N E S W, min); car px at speed; turns: fastest car move (screen heights/s), frames outside the middle 90 %`);
  for (const r of rows) console.log(`${r.mode.padEnd(7)} ${String(Math.round(r.zoom * 100)).padStart(3)}% ${r.car.padEnd(7)} ${r.v} m/s | N ${r.N} E ${r.E} S ${r.S} W ${r.W} | min ${r.min.toFixed(2)} | px N${r.pos.N} E${r.pos.E} S${r.pos.S} W${r.pos.W} | 90deg ${r.turn90.maxScreenPerS}/${r.turn90.outsideFrames} U ${r.uturn.maxScreenPerS}/${r.uturn.outsideFrames}`);
}
