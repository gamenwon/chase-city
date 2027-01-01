// FLATBED: rust red and black, crates and planks lashed down.
import { hauler, crate, putCrates, lowCrates } from "../hauler.js";
import { S } from "../../vehicles/planes.js";

const LOAD = [crate(0.84, 0.72, 0.84, -0.46, 1.12, 0.3, 0xc49a5c), crate(0.8, 0.6, 0.74, 0.46, 1.12, 0.28, 0xb58a4c, 0.08), crate(0.68, 0.5, 0.68, -0.4, 1.86, 0.3, 0xd0a868, -0.12), crate(1.2, 0.36, 1.0, 0, 1.12, 1.36, 0xd9b27a)];
export default hauler({
  id: "flatbed", old: true, top: 2.42, palette: { paint: 0xb0452a, cap: 0x232228, accent: 0x232228, rim: 0xe8dcc0 }, zones: [["cap", (x, y) => 2.07 - y]],
  kit(s, h) {
    s.add(h.box(2.1, 0.13, 2.26, 0, 1.05, 0.82, 0.014), 0x54371f, S.kit); for (let i = 0; i < 7; i++) s.add(h.box(0.26, 0.02, 2.24, -0.87 + i * 0.29, 1.12, 0.82, 0.006), 0xa87646, S.kit);
    for (const x of [-0.8, -0.27, 0.27, 0.8]) s.add(h.box(0.1, 0.86, 0.07, x, 1.5, -0.24, 0.01), 0x54371f, S.kit); s.add(h.box(1.9, 0.12, 0.08, 0, 1.88, -0.24, 0.01), 0x54371f, S.kit);
    putCrates(s, h, LOAD); for (const [z, y] of [[0.3, 1.86], [1.36, 1.5]]) s.add(h.box(2.08, 0.02, 0.07, 0, y, z, 0.005), 0xffb400, S.kit), s.add(h.box(0.02, y - 1.1, 0.07, 1.03, (y + 1.1) / 2, z, 0.005), 0xffb400, S.kit, h.M);
    for (let i = 0; i < 4; i++) s.add(h.box(1.16, 0.012, 0.012, 0, 1.485, 1.0 + i * 0.24, 0.003), 0x6e4524, S.kit);
  },
  low: () => [{ at: [0, 1.06, 0.82], size: [2.1, 0.15, 2.26] }, { at: [0, 1.5, -0.24], size: [1.8, 0.86, 0.07] }, ...lowCrates(LOAD)],
});
