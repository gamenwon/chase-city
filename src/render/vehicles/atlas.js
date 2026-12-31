// The LOW model's one texture: five straight views of the HIGH model
// (both sides, top, front, rear), a wheel and a few plain swatches. The
// same layout for every vehicle, sized from its bounds. Used by the tool
// that maps the mesh (scripts/vehicle-assets.mjs) and by the one that
// draws the picture (src/dev/vehicle-studio.js). Metres; front is -z.
const PAD = 0.05;
export const SWATCHES = ["dark", "paint", "chrome", "tyre"];
// kit: the box of what stands on the body and would hide it (an engine). It
// is left out of the body's pictures and gets five small ones of its own.
// wheel: the size of the wheel's picture (m), for wheels over 0.8 m.
// (0: no wheels, it runs on tracks.) beside: the kit is as big as the rest
// (the base under a turning body); its pictures get a column of their own.
// swatches: more plain colours, or others for the usual ones (0-255, gloss).
export function atlasLayout({ x, y, z, kit, wheel = 0.8, beside = false, swatches: more = {} }) {
  const L = z[1] - z[0], W = x * 2, H = y[1] - y[0], cy = (y[0] + y[1]) / 2, cz = (z[0] + z[1]) / 2;
  const KL = kit && kit.z[1] - kit.z[0], KW = kit && kit.x * 2, KH = kit && kit.y[1] - kit.y[0], column = beside ? Math.max(KL, KW) : 0;
  const size = beside ? Math.max(L + W + column + PAD * 4, H * 2 + W + PAD * 3, H * 2 + KW + PAD * 3) : Math.max(L + W, H * 2 + W) + PAD * 3, views = {};
  const view = (name, f, u, w, h, c, px, py) => {
    const r = [f[1] * u[2] - f[2] * u[1], f[2] * u[0] - f[0] * u[2], f[0] * u[1] - f[1] * u[0]];
    views[name] = { f, u, r, w, h, c, x: px / size, y: py / size, s: 1 / size };
  };
  view("left", [-1, 0, 0], [0, 1, 0], L, H, [0, cy, cz], 0, 0);
  view("front", [0, 0, 1], [0, 1, 0], W, H, [0, cy, cz], L + PAD, 0);
  view("right", [1, 0, 0], [0, 1, 0], L, H, [0, cy, cz], 0, H + PAD);
  view("rear", [0, 0, -1], [0, 1, 0], W, H, [0, cy, cz], L + PAD, H + PAD);
  view("top", [0, -1, 0], [1, 0, 0], L, W, [0, cy, cz], 0, (H + PAD) * 2);
  if (wheel) view("wheel", [-1, 0, 0], [0, 1, 0], wheel, wheel, [0, 0, 0], L + PAD, (H + PAD) * 2);
  if (kit && beside) {
    const c = [0, (kit.y[0] + kit.y[1]) / 2, (kit.z[0] + kit.z[1]) / 2], x0 = L + W + PAD * 2, row = KH + PAD;
    view("kit-left", [-1, 0, 0], [0, 1, 0], KL, KH, c, x0, 0);
    view("kit-right", [1, 0, 0], [0, 1, 0], KL, KH, c, x0, row);
    view("kit-front", [0, 0, 1], [0, 1, 0], KW, KH, c, x0, row * 2);
    view("kit-rear", [0, 0, -1], [0, 1, 0], KW, KH, c, x0, row * 3);
    view("kit-top", [0, -1, 0], [1, 0, 0], KL, KW, c, L + PAD, (H + PAD) * 2);
  } else if (kit) {
    const l = kit.z[1] - kit.z[0], w = kit.x * 2, h = kit.y[1] - kit.y[0], c = [0, (kit.y[0] + kit.y[1]) / 2, (kit.z[0] + kit.z[1]) / 2], x0 = L + PAD, y0 = (H + PAD) * 2 + wheel + PAD;
    view("kit-left", [-1, 0, 0], [0, 1, 0], l, h, c, x0, y0);
    view("kit-right", [1, 0, 0], [0, 1, 0], l, h, c, x0 + l + PAD, y0);
    view("kit-front", [0, 0, 1], [0, 1, 0], w, h, c, x0 + (l + PAD) * 2, y0);
    view("kit-rear", [0, 0, -1], [0, 1, 0], w, h, c, x0 + (l + PAD) * 2 + w + PAD, y0);
    view("kit-top", [0, -1, 0], [1, 0, 0], l, w, c, x0, y0 + h + PAD);
  }
  const x0 = beside ? L + W + PAD * 3 : L + PAD + wheel + 0.1, y0 = beside ? (KH + PAD) * 4 + 0.05 : (H + PAD) * 2 + 0.05;
  const swatches = Object.fromEntries([...new Set([...SWATCHES, ...Object.keys(more)])].map((k, i) => [k, { x: (x0 + (i % 2) * 0.3) / size, y: (y0 + (i >> 1) * 0.3) / size, w: 0.26 / size }]));
  return { size, views, swatches };
}
// What a view leaves out, as a test on the car's own point (GLSL): parts
// off the sides (skip), what stands on the body (apart, a list of boxes); in
// the kit's views, all but the kit.
export const uncut = ({ skip = [9, 9], kit, apart = [] }, p) => {
  const f = (v) => v.toFixed(3), inside = (b) => `(abs(${p}.x) < ${f(b.x)} && ${p}.y > ${f(b.y[0])} && ${p}.y < ${f(b.y[1])} && ${p}.z > ${f(b.z[0])} && ${p}.z < ${f(b.z[1])})`;
  const off = [`(abs(${p}.x) > ${f(skip[0])} && ${p}.y > ${f(skip[1])})`, ...[...(kit ? [kit] : []), ...apart].map(inside)].join(" || ");
  return kit ? `if (uKit > .5 ? !${inside(kit)} : (${off})) discard;` : `if (${off}) discard;`;
};
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
// Texture coordinates (from the top left) of a point seen in a view.
export function viewUV(v, p) {
  const q = [p[0] - v.c[0], p[1] - v.c[1], p[2] - v.c[2]];
  return [v.x + (dot(q, v.r) + v.w / 2) * v.s, v.y + (v.h / 2 - dot(q, v.u)) * v.s];
}
export function facing(views, n, set = "") {
  let best = null, most = 0.05;
  for (const k of ["left", "right", "top", "front", "rear"]) {
    const d = -dot(views[set + k].f, n) * (k === "top" ? 1.05 : 1);
    if (d > most) (most = d), (best = set + k);
  }
  return best;
}
