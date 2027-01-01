// CITY SALOON (proposal): the most common car in town. One model, many
// colours: "paint" is what changes from car to car, the roof stays cream.
import { saloon, ROOF } from "../saloon.js";
import { S } from "../../vehicles/planes.js";

const BAND = (x, y) => Math.abs(y - 0.44) - 0.085; // (a lower band in the second colour)
export default saloon({
  id: "sedan", palette: { paint: 0x2f8f86, cap: 0xf0e8d6, accent: 0xf0e8d6, rim: 0xd9d2c0 },
  zones: [["cap", ROOF], ["accent", (x, y, z) => Math.max(BAND(x, y), 0.85 - Math.abs(x), Math.abs(z) - 1.36)]],
  kit(s, h) { for (const x of [-0.3, 0.3]) h.line(s, "top", [[x, -1.28], [x, -0.84]], 0.03, "accent", S.paint, 0.005); },
});
