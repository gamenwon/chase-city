// What every police car carries, so the force reads as one: black and white,
// one cobalt slash, the beetle shield, the lamp bar and a big roof number.
import * as THREE from "three";
import { KIT, BLACK, S } from "../vehicles/planes.js";
import { write, badge } from "./marks.js";

export const FORCE = { paint: 0x15161a, cap: 0xf1efe8, accent: 0x1f5bff, rim: 0xb9bcc2 };
const WHITE = 0xf1efe8, INK = 0x15161a, GLOW = [0.2, 0, 1, 0.55];
// Red over the driver's side, blue over the other; dim until they flash.
export function lampBar(s, h, { y, z, w, t = 0.13, d = 0.3 }) {
  s.add(h.box(w, 0.06, d + 0.06, 0, y, z, 0.02), BLACK, S.satin);
  for (const [e, c] of [[-1, 0xf0121e], [1, 0x1a48ff]]) s.add(h.box(w * 0.4, t, d, e * w * 0.28, y + 0.03 + t / 2, z, 0.035), c, GLOW), s.add(h.box(0.012, t + 0.006, d + 0.006, e * w * 0.28, y + 0.03 + t / 2, z, 0.003), KIT, S.satin);
  s.add(h.box(w * 0.13, t * 0.9, d * 0.94, 0, y + 0.03 + t / 2, z, 0.02), 0xf4f4f0, S.lens);
  for (const e of [-1, 1]) s.add(h.box(0.05, 0.08, 0.12, e * w * 0.4, y - 0.05, z, 0.014), BLACK, S.kit);
}
export const barBoxes = ({ y, z, w, t = 0.13, d = 0.3 }) => [
  { at: [0, y, z], size: [w, 0.06, d + 0.06], color: "dark" }, { at: [0, y + 0.03 + t / 2, z], size: [w * 0.14, t, d], color: "chrome" },
  // (One lamp each side: red left, blue right.)
  ...[[-1, "red"], [1, "blue"]].map(([e, color]) => ({ mesh: new THREE.BoxGeometry(w * 0.4, t, d).translate(e * w * 0.28, y + 0.03 + t / 2, z), color })),
];
// For a design's bounds: the bar is left out of the body's pictures.
export const barBounds = ({ y, z, w, d = 0.3 }) => ({ apart: [{ x: w / 2 + 0.05, y: [y - 0.1, y + 0.6], z: [z - d, z + d] }], swatches: { red: [190, 18, 30, 150], blue: [26, 60, 210, 150] } });
export const beacons = ({ y, z, w, t = 0.13, d = 0.3 }) => ({ red: { at: [-w * 0.28, y + 0.03 + t / 2, z], size: [w * 0.41, t + 0.03, d + 0.03] }, blue: { at: [w * 0.28, y + 0.03 + t / 2, z], size: [w * 0.41, t + 0.03, d + 0.03] } });
export function livery(s, h, { word, shield, roof, tail }) {
  const surf = S.paint;
  for (const on of ["right", "left"]) {
    if (word) write(s, h.P[on], on, "POLICE", { color: word.color ?? INK, surf, ...word });
    if (shield) badge(s, h.P[on], on, { colors: [INK, WHITE, INK], surf, ...shield });
  }
  if (roof) write(s, h.P.top, "top", roof.text, { color: INK, surf, ...roof });
  if (tail) write(s, h.P.rear, "rear", "POLICE", { color: WHITE, surf, ...tail });
}
