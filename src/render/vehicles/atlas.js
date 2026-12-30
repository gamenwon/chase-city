// The LOW model's one texture: five straight views of the HIGH model
// (both sides, top, front, rear), a wheel and a few plain swatches. The
// same layout for every vehicle, sized from its bounds. Used by the tool
// that maps the mesh (scripts/vehicle-assets.mjs) and by the one that
// draws the picture (src/dev/vehicle-studio.js). Metres; front is -z.
const PAD = 0.05;
export const SWATCHES = ["dark", "paint", "chrome", "tyre"];
export function atlasLayout({ x, y, z }) {
  const L = z[1] - z[0], W = x * 2, H = y[1] - y[0], cy = (y[0] + y[1]) / 2, cz = (z[0] + z[1]) / 2;
  const size = Math.max(L + W, H * 2 + W) + PAD * 3, views = {};
  const view = (name, f, u, w, h, c, px, py) => {
    const r = [f[1] * u[2] - f[2] * u[1], f[2] * u[0] - f[0] * u[2], f[0] * u[1] - f[1] * u[0]];
    views[name] = { f, u, r, w, h, c, x: px / size, y: py / size, s: 1 / size };
  };
  view("left", [-1, 0, 0], [0, 1, 0], L, H, [0, cy, cz], 0, 0);
  view("front", [0, 0, 1], [0, 1, 0], W, H, [0, cy, cz], L + PAD, 0);
  view("right", [1, 0, 0], [0, 1, 0], L, H, [0, cy, cz], 0, H + PAD);
  view("rear", [0, 0, -1], [0, 1, 0], W, H, [0, cy, cz], L + PAD, H + PAD);
  view("top", [0, -1, 0], [1, 0, 0], L, W, [0, cy, cz], 0, (H + PAD) * 2);
  view("wheel", [-1, 0, 0], [0, 1, 0], 0.8, 0.8, [0, 0, 0], L + PAD, (H + PAD) * 2);
  const swatches = Object.fromEntries(SWATCHES.map((k, i) => [k, { x: (L + PAD + 0.9 + (i % 2) * 0.3) / size, y: ((H + PAD) * 2 + 0.05 + (i >> 1) * 0.3) / size, w: 0.26 / size }]));
  return { size, views, swatches };
}
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
// Texture coordinates (from the top left) of a point seen in a view.
export function viewUV(v, p) {
  const q = [p[0] - v.c[0], p[1] - v.c[1], p[2] - v.c[2]];
  return [v.x + (dot(q, v.r) + v.w / 2) * v.s, v.y + (v.h / 2 - dot(q, v.u)) * v.s];
}
export function facing(views, n) {
  let best = null, most = 0.05;
  for (const k of ["left", "right", "top", "front", "rear"]) {
    const d = -dot(views[k].f, n) * (k === "top" ? 1.05 : 1);
    if (d > most) (most = d), (best = k);
  }
  return best;
}
