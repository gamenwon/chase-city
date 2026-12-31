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
