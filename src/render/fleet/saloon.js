// The city's square four-door saloon, shared by the ordinary car, the taxi
// and the patrol car: the same lines, other colours and kit.
import { coach } from "./coach.js";
import { KIT, CHROME, WELL, S } from "../vehicles/planes.js";

export const DOORS = (g = 0) => (x, y, z) => Math.max(Math.abs(z + 0.03) - 0.5 - g, y - 0.962 - g, 0.24 - y);
export const ROOF = (x, y) => 2.075 - y;
export function saloon({ chrome = true, ...o }) {
  const bar = chrome ? { color: CHROME, surf: S.chrome } : { color: KIT, surf: S.satin };
  return coach({
    body: { bottom: 0.17, prof: [[-1.34, 0.17], [-1.42, 0.36], [-1.41, 0.76], [-1.3, 0.85], [-0.76, 0.95], [1.02, 0.97], [1.33, 0.93], [1.41, 0.84], [1.42, 0.4], [1.34, 0.17]], plan: [[-1.42, 0.86], [-1.32, 0.94], [-0.5, 0.965], [0.6, 0.965], [1.32, 0.94], [1.42, 0.87]], sect: [[0.9, 0.17], [0.96, 0.4], [0.965, 0.7], [0.92, 0.97]] },
    cabin: { bottom: 0.8, prof: [[-0.79, 0.9], [-0.47, 2.08], [-0.35, 2.19], [0.84, 2.2], [0.94, 2.1], [1.08, 0.92]], sect: [[0.905, 0.93], [0.755, 2.07], [0.63, 2.19]] },
    side: [0.905, 0.93, 0.755, 2.07], screen: [-0.79, 0.9, -0.47, 2.08], rear: [0.94, 2.1, 1.08, 0.92],
    windows: {
      side: [[[-0.635, 1.03], [-0.395, 1.985], [0.19, 1.985], [0.22, 1.03]], [[0.33, 1.03], [0.3, 1.985], [0.8, 1.985], [0.925, 1.03]]],
      screen: [[[-0.77, 1.02], [-0.64, 1.99], [0.64, 1.99], [0.77, 1.02]]], rear: [[[-0.72, 1.14], [-0.61, 1.98], [0.61, 1.98], [0.72, 1.14]]],
    },
    wheels: [-0.87, 0.87].map((z) => ({ z, x: 0.815, r: 0.32, width: 0.26, ...o.rims })),
    carve: [[0, 0.63, -1.42, 0.42, 0.12, 0.07, 0.03]], grille: [0.63, 0.41, 0.23, 6, -1.4, chrome ? "chrome" : "black"],
    mirror: [1.02, 1.12, -0.6, 0.13, 0.17], handles: [[0.1, 0.88], [0.72, 0.88]],
    seams: [["right", [[-0.53, 0.95], [-0.53, 0.5], [-0.47, 0.25], [0.2, 0.25], [0.27, 0.95]]], ["right", [[0.27, 0.95], [0.27, 0.3], [0.42, 0.3], [0.5, 0.72], [0.64, 0.95]]], ["top", [[-0.8, -1.31], [0.8, -1.31]]], ["rear", [[-0.66, 0.5], [-0.66, 0.88], [0.66, 0.88], [0.66, 0.5], [-0.66, 0.5]]]],
    bumpers: [{ y: 0.33, z: -1.46, size: [1.9, 0.17, 0.16], r: 0.035, ...bar }, { y: 0.35, z: 1.47, size: [1.9, 0.17, 0.15], r: 0.035, ...bar }],
    seats: { y: 0.98, front: 0.22, back: 0.86, dash: -0.52 }, trim: { ring: chrome ? "chrome" : "black" },
    lamps: { head: [0.66, 0.64, -1.47], tail: [0.76, 0.68, 1.47] }, plate: [0, 0.6, 1.45], bounds: { x: 1.0, y: [0, 2.24], z: [-1.62, 1.6], skip: [0.965, 1.0] },
    ...o,
    kit(s, h) {
      // Twin square lamps each side, amber at the corner; upright tail lamps.
      h.square(s, 0.67, 0.64, -1.405, 0.38, 0.2, { ring: chrome ? CHROME : KIT }), s.add(h.box(0.014, 0.2, 0.012, 0.67, 0.64, -1.452, 0.003), KIT, S.satin, h.M);
      s.add(h.box(0.05, 0.13, 0.12, 0.93, 0.64, -1.335, 0.014, 0, 0.6), 0xff7a10, S.amber, h.M);
      h.square(s, 0.77, 0.68, 1.405, 0.2, 0.26, { color: 0xe5101c, surf: S.tail }), s.add(h.box(0.19, 0.07, 0.03, 0.77, 0.77, 1.436, 0.01), 0xff7a10, S.amber, h.M);
      s.add(h.box(0.44, 0.16, 0.03, 0, 0.6, 1.425, 0.008), KIT, S.satin), s.add(h.box(0.9, 0.05, 0.03, 0, 0.8, 1.42, 0.01), chrome ? CHROME : KIT, chrome ? S.chrome : S.satin);
      for (const e of [-1, 1]) s.add(h.box(1.84, 0.045, 0.02, 0, 0.33 + (e > 0 ? 0.02 : 0), e * (e > 0 ? 1.543 : 1.538), 0.006), WELL, S.kit);
      s.add(h.at(h.lathe([[0.034, -0.2], [0.046, -0.2], [0.048, 0.05], [0.04, 0.052], [0.036, -0.08], [0.001, -0.08]], 16, "z"), -0.55, 0.19, 1.42), CHROME, S.chrome);
      h.line(s, "right", [[-1.26, 0.9], [-0.8, 0.945], [1.3, 0.945]], 0.014, chrome ? CHROME : KIT, chrome ? S.chrome : S.satin);
      o.kit?.(s, h);
    },
  });
}
