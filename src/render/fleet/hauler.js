// The city's lorry: a short cab with tall windows on a long low body; what
// it carries is the design's own.
import * as THREE from "three";
import { coach } from "./coach.js";
import { KIT, CHROME, S } from "../vehicles/planes.js";
import { lathe, softBox, at } from "../vehicles/sculpt.js";

// old: the harbour's own, with round lamps, a chrome face and swept wings.
export function hauler({ old = false, end = 1.92, ...o }) {
  const rear = end - 0.62;
  return coach({
    body: { bottom: 0.22, prof: [[-1.82, 0.22], [-1.92, 0.42], [-1.91, 0.82], [-1.78, 0.93], [-1.3, 0.99], [end - 0.06, 1.0], [end, 0.92], [end, 0.4], [end - 0.08, 0.22]], plan: [[-1.92, 0.84], [-1.78, 0.93], [-1.2, 0.97], [end - 0.1, 0.99], [end, 0.95]], sect: [[0.92, 0.22], [0.98, 0.42], [0.985, 0.78], [0.95, 1.0]] },
    cabin: { bottom: 0.84, prof: [[-1.62, 0.93], [-1.26, 2.08], [-1.14, 2.19], [-0.42, 2.2], [-0.34, 2.12], [-0.32, 0.95]], sect: [[0.95, 0.96], [0.81, 2.07], [0.67, 2.2]] },
    side: [0.95, 0.96, 0.81, 2.07], screen: [-1.62, 0.93, -1.26, 2.08], rear: [-0.34, 2.12, -0.32, 0.95],
    windows: { side: [[[-1.38, 1.08], [-1.1, 1.98], [-0.5, 1.98], [-0.5, 1.08]]], screen: [[[-0.81, 1.06], [-0.68, 1.99], [0.68, 1.99], [0.81, 1.06]]] },
    wheels: [-1.3, rear].map((z) => ({ z, x: 0.84, r: 0.37, width: 0.28 })), ...(old && { flare: { x: 1.06, wide: 0.1, y: 0.4 } }),
    carve: [[0, 0.63, -1.91, 0.36, 0.13, 0.06, 0.03]], grille: [0.63, 0.35, 0.25, 6, -1.895, old ? "chrome" : "black"], mirror: [1.1, 1.36, -1.34, 0.14, 0.25], handles: [[-0.5, 0.9]],
    seams: [["right", [[-1.42, 0.98], [-1.42, 0.86], [-0.86, 0.3], [-0.42, 0.3], [-0.42, 0.98]]]], seats: { y: 0.98, front: -0.56, w: 0.36, dash: -1.32 }, feet: [-0.8], trim: { ring: old ? "chrome" : "black" },
    bumpers: [{ y: 0.35, z: -1.96, size: [1.96, 0.18, 0.15], ...(old && { color: CHROME, surf: S.chrome }) }, { y: 0.35, z: end + 0.04, size: [1.92, 0.15, 0.12] }],
    lamps: { head: [0.68, 0.64, -1.98], tail: [0.84, 0.66, end + 0.05] }, plate: [0, 0.6, end + 0.02], gloss: old ? [0.55, 0, 0.45, 0] : undefined,
    bounds: { x: old ? 1.1 : 1.08, y: [0, o.top || 2.24], z: [-2.08, end + 0.12], skip: [o.skip ?? (old ? 1.07 : 1.0), 1.1], swatches: o.swatches }, ...o,
    kit(s, h) {
      if (old) h.round(s, 0.67, 0.68, -1.92, 0.17), s.add(at(lathe([[0.001, 0], [0.03, 0], [0.03, 0.05], [0.001, 0.08]], 10).rotateZ(Math.PI / 2), 0, 0.94, -1.76), CHROME, S.chrome);
      else h.square(s, 0.67, 0.64, -1.9, 0.34, 0.2, { ring: CHROME });
      s.add(h.box(0.05, 0.12, 0.1, 0.92, 0.46, -1.84, 0.014, 0, 0.6), 0xff7a10, S.amber, h.M);
      h.square(s, 0.84, 0.66, end - 0.01, 0.14, 0.2, { color: 0xe5101c, surf: S.tail });
      s.add(h.box(0.4, 0.34, 0.03, 0.82, 0.3, end - 0.02, 0.01), 0x1b1b1e, S.rubber, h.M);
      o.kit?.(s, { ...h, end });
    },
  });
}
// A thing on the bed, once for the sculpture and once for the light model.
export const crate = (w, t, d, x, y, z, color, ry = 0) => ({ w, t, d, x, y, z, color, ry });
export const putCrates = (s, h, list, wood = 0x6e4524) => {
  for (const c of list) {
    s.add(h.box(c.w, c.t, c.d, c.x, c.y + c.t / 2, c.z, 0.012, 0, c.ry), c.color, S.kit);
    for (const e of [-1, 1]) for (const k of [0.04, c.t - 0.04]) s.add(at(softBox(c.w + 0.02, 0.07, 0.03, 0.006), c.x + Math.sin(c.ry) * e * c.d / 2, c.y + k, c.z + Math.cos(c.ry) * e * c.d / 2, 0, c.ry), wood, S.kit), s.add(at(softBox(0.03, 0.07, c.d, 0.006), c.x + Math.cos(c.ry) * e * c.w / 2, c.y + k, c.z - Math.sin(c.ry) * e * c.w / 2, 0, c.ry), wood, S.kit);
  }
};
export const lowCrates = (list) => list.map((c) => ({ mesh: new THREE.BoxGeometry(c.w, c.t, c.d).rotateY(c.ry).translate(c.x, c.y + c.t / 2, c.z) }));
export const keg = (x, y, z, r = 0.3, t = 0.72, lying = false) => ({ x, y, z, r, t, lying });
export const putKegs = (s, list, wood = 0x9a5c2e) => {
  for (const { x, y, z, r, t, lying } of list) for (const [l, c, f] of [[[[0.001, -t / 2], [r * 0.84, -t / 2], [r * 0.97, -t / 4], [r, 0], [r * 0.97, t / 4], [r * 0.84, t / 2], [r * 0.78, t / 2 - 0.03], [0.001, t / 2 - 0.03]], wood, S.kit], ...[-0.3, 0.3].map((k) => [[[r * 0.9, (k - 0.05) * t], [r * 0.985, (k - 0.04) * t], [r * 0.985, (k + 0.04) * t], [r * 0.9, (k + 0.05) * t]], 0x2a292e, S.steel])]) { const g = lathe(l, 18); if (!lying) g.rotateZ(Math.PI / 2); s.add(at(g, x, y + (lying ? r : t / 2), z), c, f); }
};
export const lowKegs = (list) => list.map(({ x, y, z, r, t, lying }) => { const g = lathe([[0.001, -t / 2], [r * 0.84, -t / 2], [r, 0], [r * 0.84, t / 2], [0.001, t / 2]], 7); if (!lying) g.rotateZ(Math.PI / 2); return { mesh: g.translate(x, y + (lying ? r : t / 2), z) }; });
// Stake sides round a bed: posts and slats.
export function stakes(s, h, { z0, z1, y, t, wood, post }) {
  const n = 4, zc = (z0 + z1) / 2;
  s.add(h.box(2.0, 0.12, z1 - z0, 0, y, zc, 0.012), post, S.kit);
  for (let i = 0; i <= n; i++) s.add(h.box(0.08, t, 0.09, 0.98, y + t / 2, z0 + 0.05 + ((z1 - z0 - 0.1) * i) / n, 0.01), post, S.kit, h.M);
  for (const k of [0.3, 0.62, 0.94]) s.add(h.box(0.05, 0.13, z1 - z0, 0.97, y + t * k, zc, 0.01), wood, S.kit, h.M), s.add(h.box(1.9, 0.13, 0.05, 0, y + t * k, z1 - 0.03, 0.01), wood, S.kit);
}
export const lowStakes = ({ z0, z1, y, t }) => [{ at: [0, y, (z0 + z1) / 2], size: [2.0, 0.12, z1 - z0] }, { at: [0.98, y + t * 0.62, (z0 + z1) / 2], size: [0.06, t * 0.75, z1 - z0] }, { at: [0, y + t * 0.62, z1 - 0.03], size: [1.9, t * 0.75, 0.05] }];
