// Gate barrier (shared model for every map's edge gates): the striped
// red-and-white boom on its yellow post, as it always was, with a NO ENTRY
// sign in the middle of the boom: a red disc with a white X on both faces
// (readable from either side), a white rim. Low-poly, flat colours, no
// animation or light of its own; it rides on the boom, so when the escape
// opens a gate the sign lifts with it.
//
// These barriers stand at the map's edge, where the world bound already
// stops every car (game/escape.js constrainToWorld): nothing drives through
// or breaks them. They are not police barricades (game/barricades.js),
// which are breakable and never carry this sign.
//
//   buildGateBoom() -> { group, pivot }
//     group: place at the gate, rotation.y along the road (as world.js)
//     pivot: rotation.z lifts the boom (0 closed .. ~1.45 open)
import * as THREE from "three";

export const GATE_BOOM = Object.freeze({
  length: 12.3, // boom length from the pivot
  height: 1.15, // boom centre above the road
  pivotX: -6.1, // pivot (post) offset across the road
  signRadius: 1.45, // the NO ENTRY disc (2.9 m across: reads from the chase camera)
  signLift: 0.5, // disc centre above the boom (clear of the road)
  // Leaned back 35 degrees: the face toward the city (local -z) turns up
  // to the high chase camera (readable at every gate, whichever way the
  // gate faces on screen); the outer face still shows its X.
  signTilt: 0.6,
});

let shared = null;
function parts() {
  if (shared) return shared;
  const R = GATE_BOOM.signRadius;
  // X: two crossed bars, a little proud of each face of the disc.
  const bar = new THREE.BoxGeometry(R * 1.5, R * 0.34, 0.06);
  shared = {
    segment: new THREE.BoxGeometry(2.05, 0.22, 0.22),
    red: new THREE.MeshStandardMaterial({ color: 0xd62f2a, roughness: 0.6 }),
    white: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 }),
    post: new THREE.BoxGeometry(0.5, 1.4, 0.5),
    yellow: new THREE.MeshStandardMaterial({ color: 0xf5c01a }),
    // Sign: disc (faces along z), white rim, X.
    disc: new THREE.CylinderGeometry(R, R, 0.16, 16).rotateX(Math.PI / 2),
    rim: new THREE.CylinderGeometry(R + 0.12, R + 0.12, 0.12, 16).rotateX(Math.PI / 2),
    bar,
    signRed: new THREE.MeshStandardMaterial({ color: 0xe0201c, roughness: 0.55, flatShading: true }),
    signWhite: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, flatShading: true }),
  };
  return shared;
}

// The NO ENTRY sign alone (a disc facing along z, both faces marked).
export function noEntrySign() {
  const p = parts();
  const g = new THREE.Group();
  g.name = "no-entry-sign";
  const rim = new THREE.Mesh(p.rim, p.signWhite);
  const disc = new THREE.Mesh(p.disc, p.signRed);
  g.add(rim, disc);
  for (const z of [-0.11, 0.11])
    for (const a of [Math.PI / 4, -Math.PI / 4]) {
      const x = new THREE.Mesh(p.bar, p.signWhite);
      x.rotation.z = a;
      x.position.z = z;
      g.add(x);
    }
  g.traverse((o) => o.isMesh && (o.castShadow = true));
  return g;
}

export function buildGateBoom() {
  const p = parts();
  const group = new THREE.Group();
  const pivot = new THREE.Group();
  pivot.position.set(GATE_BOOM.pivotX, GATE_BOOM.height, 0);
  group.add(pivot);
  for (let k = 0; k < 6; k++) {
    const m = new THREE.Mesh(p.segment, k % 2 ? p.white : p.red);
    m.position.x = 1.05 + k * 2.05;
    m.castShadow = true;
    pivot.add(m);
  }
  // The sign, centred on the boom.
  const sign = noEntrySign();
  sign.position.set(GATE_BOOM.length / 2, GATE_BOOM.signLift, 0);
  sign.rotation.x = GATE_BOOM.signTilt;
  pivot.add(sign);
  const post = new THREE.Mesh(p.post, p.yellow);
  post.position.set(GATE_BOOM.pivotX, 0.7, 0);
  group.add(post);
  return { group, pivot, sign };
}
