// BARREL LORRY: oxblood and cream, a bed of casks between stake sides.
import { hauler, stakes, lowStakes, keg, putKegs, lowKegs } from "../hauler.js";

const BED = { z0: -0.26, z1: 1.94, y: 1.02, t: 0.5, wood: 0x9a6a3c, post: 0x54371f };
const KEGS = [...[0.12, 0.8, 1.48].flatMap((z) => [-0.45, 0.45].map((x) => keg(x, 1.08, z, 0.32, 0.72))), keg(0, 1.76, 0.46, 0.29, 0.74, true), keg(0, 1.76, 1.14, 0.29, 0.74, true)];
export default hauler({
  id: "barrels", old: true, top: 2.4, palette: { paint: 0x7a2430, cap: 0xe3cf98, accent: 0xe3cf98, rim: 0xe3cf98 }, zones: [["cap", (x, y) => 2.07 - y]],
  kit(s, h) { stakes(s, h, BED), putKegs(s, KEGS); }, low: () => [...lowStakes(BED), ...lowKegs(KEGS)],
});
