// A police car's two lamps, lit: thin shells over the lamp bar drawn on the
// model, shown and hidden by the game (userData.red, userData.blue).
import * as THREE from "three";

const COLOR = { red: 0xff1a2e, blue: 0x2a5cff };
export function addBeacons(car, spots) {
  if (!spots) return;
  for (const k of ["red", "blue"]) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(...spots[k].size), new THREE.MeshStandardMaterial({ color: COLOR[k], emissive: COLOR[k], emissiveIntensity: 1.5, roughness: 0.3 }));
    m.position.set(...spots[k].at), (m.castShadow = false);
    car.children[0].add((car.userData[k] = m));
  }
}
