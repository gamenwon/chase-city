// The vehicles standing on parking lots, depots and building sites
// (preview/locations/vehicles.js moves and breaks them): their models and
// one texture for all, so they are a single draw call.
import * as THREE from "three";
import { lowParts } from "../vehicles/low.js";
import { wholeCar, jolt } from "./wreck.js";

// (kind there -> model)
export const PARKED = Object.freeze({ sedan: "sedan", van: "longvan", pickup: "pickup", iceTruck: "icevan", dumpTruck: "dump" });
const SIZE = 256, COLS = 3, ROWS = 2;
export function yardParts() {
  const kinds = Object.keys(PARKED), c = Object.assign(document.createElement("canvas"), { width: SIZE * COLS, height: SIZE * ROWS }), g = c.getContext("2d");
  kinds.forEach((k, i) => g.drawImage(lowParts(PARKED[k]).map.image, (i % COLS) * SIZE, Math.floor(i / COLS) * SIZE, SIZE, SIZE));
  const map = new THREE.CanvasTexture(c);
  (map.colorSpace = THREE.SRGBColorSpace), (map.anisotropy = 4);
  // The model of a kind, as long as the game says it is, middle on its middle.
  const geometry = (kind, length) => {
    const i = kinds.indexOf(kind), part = wholeCar(lowParts(PARKED[kind])).toNonIndexed(), uv = part.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, ((i % COLS) + uv.getX(k)) / COLS, 1 - (Math.floor(i / COLS) + 1 - uv.getY(k)) / ROWS);
    part.computeBoundingBox();
    const { min, max } = part.boundingBox, s = length / (max.z - min.z);
    part.translate(0, 0, -(min.z + max.z) / 2).scale(s, s, s);
    return part.setAttribute("aSoot", new THREE.BufferAttribute(new Float32Array(uv.count).fill(1), 1));
  };
  return { map, geometry };
}
// How burnt each panel of a wrecked one is (its colour still shows).
export function soot(g, stage) {
  const p = g.attributes.position, a = g.attributes.aSoot;
  for (let i = 0; i < p.count; i += 3) {
    const v = stage === 1 ? 0.86 : jolt(Math.round(p.getX(i) * 1.5), Math.round(p.getY(i) * 1.5), Math.round(p.getZ(i) * 1.5), 7) > 0.1 ? 0.12 : 0.34;
    for (let k = 0; k < 3; k++) a.setX(i + k, v);
  }
  return g;
}
