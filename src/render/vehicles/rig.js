// The pieces of a vehicle that move by themselves (the boss: launcher, tube,
// beacons, tracks; ARMORED: its tracks only), each a node of its own, and one function to pose them.
// Only the picture: when to turn or fire is the game's business.
import * as THREE from "three";
import { linkAt } from "./track.js";

// pieces: [{ name, on, at }], mesh(i) its mesh; track: { x, links, long,
// pitch }, linkMesh(count) an InstancedMesh. Everything is added to `inner`.
export function addRig(car, inner, { pieces, mesh, track, linkMesh, rollers }) {
  const node = {};
  pieces.forEach((p, i) => {
    const g = (node[p.name] = new THREE.Group());
    g.position.set(...p.at), g.add(mesh(i)), (p.on ? node[p.on] : inner).add(g);
  });
  const belts = track ? [1, -1].map((s) => { const m = linkMesh(track.links.length); m.userData.side = s; m.frustumCulled = false; inner.add(m); return m; }) : [];
  // (Its rollers turn with the track; they never steer like wheels.)
  const wheels = car.userData.wheels;
  car.userData.wheels = inner.userData.wheels = [];
  car.userData.rig = { node, belts, track, wheels, rollers };
  poseRig(car, {});
  return car;
}
const M = new THREE.Matrix4(), P = [];
// aim: the launcher's heading (rad, 0 = ahead); pitch: the tube's (up is
// positive); beacon: the lamps' angle; left, right: metres each track has run.
export function poseRig(car, { aim, pitch, beacon, left, right }) {
  const r = car.userData.rig, n = r.node;
  if (r.belt && (left != null || right != null)) (r.led = true), r.belt.run(left ?? 0, right ?? 0);
  if (aim != null && n.launcher) n.launcher.rotation.y = aim;
  if (n.tube) n.tube.rotation.x = pitch ?? (n.tube.rotation.x || 0.04);
  if (beacon != null && n.beaconR) (n.beaconR.rotation.y = beacon), (n.beaconL.rotation.y = Math.PI - beacon);
  for (const b of r.belts) {
    const s = b.userData.side, run = (s > 0 ? right : left) ?? 0;
    if (b.userData.run === run) continue;
    b.userData.run = run;
    for (let i = 0; i < r.track.links.length; i++) {
      linkAt(r.track.links, i, run / r.track.long, P);
      // (The link's +y along (z, y) = (cos a, sin a).)
      M.makeRotationX(Math.PI / 2 - P[2]).setPosition(s * r.track.x, P[1], P[0]);
      b.setMatrixAt(i, M);
    }
    b.instanceMatrix.needsUpdate = true;
  }
  r.wheels.forEach((w, i) => { w.rotation.x = -((i % 2 ? left : right) ?? 0) / r.rollers[i >> 1]; });
}

// The in-game models (LOW, MID): both tracks as one mesh, its links moved
// here. The game knows nothing of tracks: it turns "wheels" (empty groups),
// and the tracks follow them, unless poseRig leads.
export function addBelt(car, inner, { pieces = [], mesh, track, link, material }) {
  const node = {};
  pieces.forEach((p, i) => {
    const g = (node[p.name] = new THREE.Group());
    g.position.set(...p.at), g.add(mesh(i)), (p.on ? node[p.on] : inner).add(g);
  });
  const src = link.attributes, v = src.position.count, n = track.links.length, ix = link.index.array, geo = new THREE.BufferGeometry();
  const pos = new Float32Array(v * n * 6), nor = new Float32Array(v * n * 6), uv = new Float32Array(v * n * 4), idx = new Uint16Array(ix.length * n * 2);
  for (let k = 0; k < n * 2; k++) {
    uv.set(src.uv.array, k * v * 2);
    // (The left one mirrored: its open side also faces the car.)
    for (let i = 0; i < ix.length; i++) idx[k * ix.length + i] = k * v + ix[k < n ? i : i - (i % 3) + (2 - (i % 3))];
  }
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3)), geo.setAttribute("normal", new THREE.BufferAttribute(nor, 3)), geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  const was = [NaN, NaN], P = src.position.array, N = src.normal.array;
  const run = (left, right) => {
    [right, left].forEach((metres, side) => {
      const phase = (metres / track.long) % n;
      if (was[side] === phase) return;
      was[side] = phase;
      const s = side ? -1 : 1;
      for (let k = 0; k < n; k++) {
        linkAt(track.links, k, phase, L);
        // (The link's own +y points out of the loop, along (z, y) = (cos a, sin a).)
        const c = Math.cos(L[2]), d = Math.sin(L[2]);
        for (let i = 0, o = (side * n + k) * v * 3; i < v * 3; i += 3, o += 3) {
          pos[o] = s * (track.x + P[i]), pos[o + 1] = L[1] + P[i + 1] * d - P[i + 2] * c, pos[o + 2] = L[0] + P[i + 1] * c + P[i + 2] * d;
          nor[o] = s * N[i], nor[o + 1] = N[i + 1] * d - N[i + 2] * c, nor[o + 2] = N[i + 1] * c + N[i + 2] * d;
        }
      }
      geo.attributes.position.needsUpdate = geo.attributes.normal.needsUpdate = true;
    });
  };
  run(0, 0), geo.computeBoundingSphere(), (geo.boundingSphere.radius += 0.1);
  const belt = Object.assign(new THREE.Mesh(geo, material), { castShadow: true, receiveShadow: true });
  const rig = (car.userData.rig = { node, belts: [], belt: { mesh: belt, run }, track, wheels: [], rollers: [], led: false }), wheel = car.userData.wheels[0];
  belt.onBeforeRender = () => { if (!rig.led) run(-wheel.rotation.x, -wheel.rotation.x); };
  inner.add(belt);
  return car;
}
const L = [];
