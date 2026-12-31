// Shared by the sculpted cars' designs (<id>/design.js): the materials and
// the flat-faced shapes that make them one family. Modelling tool only.
import * as THREE from "three";
import { rmax, mix, outline, softBox, at } from "./sculpt.js";

const BLACK = 0x17161a, KIT = 0x222126, WELL = 0x0a0a0c, TYRE = 0x18171a, CHROME = 0xd2d0c8, STEEL = 0x9a9ea6, HIDE = 0x6e2f1c;
// [roughness, metalness, clear coat, glow]
const S = {
  paint: [0.5, 0, 0.6, 0], satin: [0.46, 0, 0.3, 0], kit: [0.6, 0, 0.1, 0], well: [1, 0, 0, 0], rubber: [0.86, 0, 0, 0], hide: [0.65, 0, 0.1, 0],
  chrome: [0.24, 1, 0, 0], rim: [0.3, 0.45, 0.6, 0], steel: [0.32, 0.9, 0.2, 0], lens: [0.08, 0.1, 1, 0.3], amber: [0.2, 0, 1, 0.25], tail: [0.2, 0, 1, 0.3], glass: [0.04, 0, 1, 0],
};
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

// ------------------------------------------------------------------ planes
const plane = (n, p) => {
  const l = Math.hypot(...n), [a, b, c] = n.map((v) => v / l), d = a * p[0] + b * p[1] + c * p[2];
  return (x, y, z) => a * x + b * y + c * z - d;
};
// Through a line of the side profile (z, y), walked nose up, over the car
// and down the tail; of a cross section (x, y), walked upward; of the plan
// (z, x), walked front to back. The outside is on the left.
const prof = (z0, y0, z1, y1) => plane([0, z1 - z0, y0 - y1], [0, y0, z0]);
const sect = (x0, y0, x1, y1) => plane([y1 - y0, x0 - x1, 0], [x0, y0, 0]);
const plan = (z0, x0, z1, x1) => plane([z1 - z0, 0, x0 - x1], [x0, 0, z0]);
const solid = (k, ...planes) => (x, y, z) => {
  let d = planes[0](x, y, z);
  for (let i = 1; i < planes.length; i++) d = rmax(d, planes[i](x, y, z), k);
  return d;
};
// Convex 2D polygon (any winding), as a distance.
function poly2(pts, k = 0.03) {
  let area = 0;
  pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; area += p[0] * q[1] - q[0] * p[1]; });
  const s = Math.sign(area), e = pts.map((p, i) => {
    const q = pts[(i + 1) % pts.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const a = (s * (q[1] - p[1])) / l, b = (-s * (q[0] - p[0])) / l;
    return [a, b, a * p[0] + b * p[1]];
  });
  return (u, v) => {
    let d = -9;
    for (const [a, b, c] of e) d = rmax(d, a * u + b * v - c, k);
    return d;
  };
}

// Straight runs through the given points, sampled finely.
function run(pts, step = 0.12) {
  const out = [];
  pts.slice(1).forEach((q, i) => {
    const p = pts[i], n = Math.max(1, Math.round(Math.hypot(q[0] - p[0], q[1] - p[1]) / step));
    for (let k = 0; k < n; k++) out.push([mix(p[0], q[0], k / n), mix(p[1], q[1], k / n)]);
  });
  return [...out, pts.at(-1)];
}
const swell = (pts, d) => { // convex polygon moved outward
  const c = pts.reduce((a, p) => [a[0] + p[0] / pts.length, a[1] + p[1] / pts.length], [0, 0]);
  return pts.map((p, i) => {
    const a = pts[(i + pts.length - 1) % pts.length], b = pts[(i + 1) % pts.length];
    const nrm = (u, v) => { const l = Math.hypot(v[0] - u[0], v[1] - u[1]); let n = [(v[1] - u[1]) / l, (u[0] - v[0]) / l]; if (n[0] * (u[0] - c[0]) + n[1] * (u[1] - c[1]) < 0) n = [-n[0], -n[1]]; return n; };
    const m = nrm(a, p), n = nrm(p, b), k = d / (1 + m[0] * n[0] + m[1] * n[1]);
    return [p[0] + (m[0] + n[0]) * k, p[1] + (m[1] + n[1]) * k];
  });
}
const swellRound = (pts, d) => outline(swell(pts, d), 0.045, 3);
// Flat polygon through a mapping (glass, panels).
function flat(pts, map, normal) {
  const g = new THREE.ShapeGeometry(new THREE.Shape(pts.map((p) => new THREE.Vector2(...p)))), p = g.attributes.position, n = g.attributes.normal, q = V3(...normal).normalize();
  for (let i = 0; i < p.count; i++) p.setXYZ(i, ...map(p.getX(i), p.getY(i))), n.setXYZ(i, q.x, q.y, q.z);
  g.deleteAttribute("uv");
  const [a, b, c] = [0, 1, 2].map((i) => V3().fromBufferAttribute(p, g.index.getX(i)));
  if (b.sub(a).cross(c.sub(a)).dot(q) < 0) for (let i = 0, x = g.index.array; i < x.length; i += 3) [x[i], x[i + 1]] = [x[i + 1], x[i]];
  return g;
}
const box = (w, h, d, x, y, z, r = 0.008, rx = 0, ry = 0, rz = 0) => at(softBox(w, h, d, r), x, y, z, rx, ry, rz);
const M = { mirror: true };
export { BLACK, KIT, WELL, TYRE, CHROME, STEEL, HIDE, S, V3, plane, prof, sect, plan, solid, poly2, run, swell, swellRound, flat, box, M };
