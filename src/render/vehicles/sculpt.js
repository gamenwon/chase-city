// Sculpting kit for the V2.0 vehicle polish (stylized miniature cars).
// Bodies are signed distance fields (rounded intersections of a few curved
// surfaces, wheel arches blended on, wells and intakes carved out), meshed
// once with surface nets and smooth gradient normals. Everything that sits
// on the body (glass, stripes, lamp housings, shut lines, arch lips) is
// projected onto the same field, so it follows the curves exactly.
//
// A finished car is ONE mesh for the body, one per wheel and one for the
// plates, all with one material (material.js): the surface (roughness,
// metalness, clear coat, glow) is a vertex attribute, `aSurf`.
//
// Modelling tool only: scripts/bake-starter.mjs runs it once, thins the
// result out and writes baked/<id>.js; the game loads just those.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// ------------------------------------------------------------ field maths
// Intersection / union with a circular edge of radius k.
export function rmax(a, b, k) {
  const u = a + k, v = b + k;
  return u > 0 && v > 0 ? Math.hypot(u, v) - k : Math.max(a, b);
}
export const rmin = (a, b, k) => -rmax(-a, -b, k);
// Soft blend (clay-like).
export function smin(a, b, k) {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const mix = (a, b, t) => a + (b - a) * t;
export function sdBox(x, y, z, cx, cy, cz, hx, hy, hz, r) {
  const qx = Math.abs(x - cx) - hx + r, qy = Math.abs(y - cy) - hy + r, qz = Math.abs(z - cz) - hz + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - r;
}
export const sdEllipsoid = (x, y, z, cx, cy, cz, a, b, c) => {
  const k0 = Math.hypot((x - cx) / a, (y - cy) / b, (z - cz) / c);
  const k1 = Math.hypot((x - cx) / (a * a), (y - cy) / (b * b), (z - cz) / (c * c));
  return k1 < 1e-6 ? -Math.min(a, b, c) : (k0 * (k0 - 1)) / k1;
};
// Smooth curve through [t, v] points that never overshoots them (PCHIP).
export function curve(pts) {
  const n = pts.length, d = [], m = [];
  for (let i = 0; i < n - 1; i++) d.push((pts[i + 1][1] - pts[i][1]) / (pts[i + 1][0] - pts[i][0]));
  for (let i = 0; i < n; i++) {
    if (i === 0) m.push(d[0]);
    else if (i === n - 1) m.push(d[n - 2]);
    else m.push(d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]));
  }
  return (t) => {
    if (t <= pts[0][0]) return pts[0][1];
    if (t >= pts[n - 1][0]) return pts[n - 1][1];
    let i = 0;
    while (t > pts[i + 1][0]) i++;
    const h = pts[i + 1][0] - pts[i][0], s = (t - pts[i][0]) / h, s2 = s * s, s3 = s2 * s;
    return (2 * s3 - 3 * s2 + 1) * pts[i][1] + (s3 - 2 * s2 + s) * h * m[i] + (-2 * s3 + 3 * s2) * pts[i + 1][1] + (s3 - s2) * h * m[i + 1];
  };
}
const E = 0.004;
export function gradient(f, x, y, z, out = new THREE.Vector3()) {
  return out.set(f(x + E, y, z) - f(x - E, y, z), f(x, y + E, z) - f(x, y - E, z), f(x, y, z + E) - f(x, y, z - E)).multiplyScalar(0.5 / E);
}
// First hit of a ray with the field (null when it misses).
export function hit(f, o, d, max = 4) {
  const at = (t) => f(o.x + d.x * t, o.y + d.y * t, o.z + d.z * t);
  let t = 0;
  for (let i = 0; i < 400 && t < max; i++) {
    const v = at(t);
    if (v < 0.0006) {
      // (Stepped a little past it: back out, then close in on it.)
      let a = t, b = t;
      while (at(a) < 0 && a > 0) a -= 0.004;
      for (let k = 0; k < 14; k++) at((a + b) / 2) < 0 ? (b = (a + b) / 2) : (a = (a + b) / 2);
      return o.clone().addScaledVector(d, b);
    }
    t += Math.max(v * 0.6, 0.002);
  }
  return null;
}

// ----------------------------------------------------------- surface nets
// f is symmetric in x: only the right half is sampled, then mirrored.
export function meshField(f, { x1, y0, y1, z0, z1, cell }) {
  const [dx, dy, dz] = cell;
  const nx = Math.ceil(x1 / dx) + 2, ny = Math.ceil((y1 - y0) / dy) + 2, nz = Math.ceil((z1 - z0) / dz) + 2;
  const X = (i) => (i - 0.5) * dx, Y = (j) => y0 + (j - 0.5) * dy, Z = (k) => z0 + (k - 0.5) * dz;
  const V = new Float32Array(nx * ny * nz), at = (i, j, k) => (k * ny + j) * nx + i;
  // (Block by block: one far from the surface is filled from its middle.)
  const Q = 8, reach = (Math.hypot(dx, dy, dz) * Q) / 2;
  for (let K = 0; K < nz; K += Q) for (let J = 0; J < ny; J += Q) for (let I = 0; I < nx; I += Q) {
    const m = f(Math.abs(X(I + Q / 2 - 0.5)), Y(J + Q / 2 - 0.5), Z(K + Q / 2 - 0.5)), far = Math.abs(m) > reach * 1.6;
    for (let k = K; k < Math.min(nz, K + Q); k++) for (let j = J; j < Math.min(ny, J + Q); j++) for (let i = I; i < Math.min(nx, I + Q); i++) V[at(i, j, k)] = far ? m : f(Math.abs(X(i)), Y(j), Z(k));
  }
  const id = new Int32Array(nx * ny * nz).fill(-1), P = [], N = [], g = new THREE.Vector3();
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let sx = 0, sy = 0, sz = 0, n = 0;
    const c = [];
    for (let q = 0; q < 8; q++) c.push(V[at(i + (q & 1), j + ((q >> 1) & 1), k + (q >> 2))]);
    for (let a = 0; a < 8; a++) for (const b of [a | 1, a | 2, a | 4]) {
      if (b === a || c[a] < 0 === c[b] < 0) continue;
      const t = c[a] / (c[a] - c[b]);
      sx += mix(a & 1, b & 1, t), sy += mix((a >> 1) & 1, (b >> 1) & 1, t), sz += mix(a >> 2, b >> 2, t), n++;
    }
    if (!n) continue;
    let x = X(i) + (sx / n) * dx, y = Y(j) + (sy / n) * dy, z = Z(k) + (sz / n) * dz;
    if (i === 0) x = 0;
    // Pull the vertex onto the exact surface (never further than its cell).
    for (let s = 0; s < 3; s++) {
      gradient(f, x, y, z, g);
      const l2 = Math.max(0.2, g.lengthSq()), v = f(x, y, z), m = clamp(v / l2, -0.35 * dy, 0.35 * dy);
      if (i) x -= g.x * m;
      y -= g.y * m, z -= g.z * m;
    }
    gradient(f, x, y, z, g).normalize();
    if (i === 0) g.setX(0).normalize();
    id[at(i, j, k)] = P.length / 3;
    P.push(x, y, z), N.push(g.x, g.y, g.z);
  }
  const I = [], p = (q) => new THREE.Vector3(P[q * 3], P[q * 3 + 1], P[q * 3 + 2]);
  const quad = (a, b, c, d) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    const A = p(a), B = p(b), C = p(c), D = p(d);
    const n = C.clone().sub(A).cross(D.clone().sub(B));
    const s = n.x * (N[a * 3] + N[c * 3]) + n.y * (N[a * 3 + 1] + N[c * 3 + 1]) + n.z * (N[a * 3 + 2] + N[c * 3 + 2]);
    if (s < 0) [b, d] = [d, b];
    if (A.distanceToSquared(C) < B.distanceToSquared(D)) I.push(a, b, c, a, c, d);
    else I.push(a, b, d, b, c, d);
  };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const s = V[at(i, j, k)] < 0;
    if (s !== V[at(i + 1, j, k)] < 0) quad(id[at(i, j - 1, k - 1)], id[at(i, j, k - 1)], id[at(i, j, k)], id[at(i, j - 1, k)]);
    if (s !== V[at(i, j + 1, k)] < 0) quad(id[at(i - 1, j, k - 1)], id[at(i, j, k - 1)], id[at(i, j, k)], id[at(i - 1, j, k)]);
    if (s !== V[at(i, j, k + 1)] < 0) quad(id[at(i - 1, j - 1, k)], id[at(i, j - 1, k)], id[at(i, j, k)], id[at(i - 1, j, k)]);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3));
  geo.setIndex(I);
  return mergeGeometries([geo, mirrored(geo)]);
}
// Cuts a mesh along m(x, y, z) = 0: [the part below, the part above]. The
// two share their cut edge exactly.
export function cut(geo, m) {
  const p = geo.attributes.position, n = geo.attributes.normal, ix = geo.index.array;
  const P = [...p.array], N = [...n.array], F = Array.from({ length: p.count }, (_, i) => m(p.getX(i), p.getY(i), p.getZ(i)) || 1e-9), made = new Map(), sides = [[], []];
  const between = (a, b) => {
    if (a > b) [a, b] = [b, a];
    const key = a * 4194304 + b;
    if (!made.has(key)) {
      const t = clamp(F[a] / (F[a] - F[b]), 0.02, 0.98);
      made.set(key, P.length / 3);
      for (let k = 0; k < 3; k++) P.push(mix(P[a * 3 + k], P[b * 3 + k], t)), N.push(mix(N[a * 3 + k], N[b * 3 + k], t));
    }
    return made.get(key);
  };
  for (let i = 0; i < ix.length; i += 3) {
    const t = [ix[i], ix[i + 1], ix[i + 2]], up = t.map((v) => (F[v] > 0 ? 1 : 0)), sum = up[0] + up[1] + up[2];
    if (sum % 3 === 0) { sides[up[0]].push(...t); continue; }
    const lone = up.findIndex((u) => u === (sum === 1 ? 1 : 0)), a = t[lone], b = t[(lone + 1) % 3], c = t[(lone + 2) % 3], ab = between(a, b), ac = between(a, c);
    sides[up[lone]].push(a, ab, ac), sides[1 - up[lone]].push(ab, b, c, ab, c, ac);
  }
  return sides.map((I) => {
    const seen = new Map(), q = [], r = [], J = I.map((v) => {
      if (!seen.has(v)) seen.set(v, seen.size), q.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]), r.push(N[v * 3], N[v * 3 + 1], N[v * 3 + 2]);
      return seen.get(v);
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(q, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(r, 3));
    g.setIndex(J);
    return g;
  });
}
export function mirrored(geo) {
  const g = geo.clone();
  for (const k of ["position", "normal"]) {
    const a = g.attributes[k];
    for (let i = 0; i < a.count; i++) a.setX(i, -a.getX(i));
  }
  const ix = g.index.array;
  for (let i = 0; i < ix.length; i += 3) [ix[i], ix[i + 1]] = [ix[i + 1], ix[i]];
  return g;
}
// A grid of points (rows x cols) as a smooth surface.
export function gridGeometry(rows, { normals = null, closed = false } = {}) {
  const R = rows.length, C = rows[0].length, P = [], N = [], I = [];
  for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) {
    const p = rows[r][c];
    P.push(p.x, p.y, p.z);
    if (normals) N.push(normals[r][c].x, normals[r][c].y, normals[r][c].z);
  }
  for (let r = 0; r < R - 1; r++) for (let c = 0; c < (closed ? C : C - 1); c++) {
    const a = r * C + c, b = r * C + ((c + 1) % C), d = a + C, e = b + C;
    I.push(a, b, e, a, e, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
  g.setIndex(I);
  if (normals) g.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3));
  else g.computeVertexNormals();
  return g;
}
// Turn every triangle to face the way its vertex normals point.
function faceOut(g) {
  const p = g.attributes.position, n = g.attributes.normal, ix = g.index.array;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), m = new THREE.Vector3();
  for (let i = 0; i < ix.length; i += 3) {
    a.fromBufferAttribute(p, ix[i]), b.fromBufferAttribute(p, ix[i + 1]), c.fromBufferAttribute(p, ix[i + 2]);
    m.fromBufferAttribute(n, ix[i]).add(b.clone().set(n.getX(ix[i + 1]), n.getY(ix[i + 1]), n.getZ(ix[i + 1])));
    if (b.sub(a).cross(c.sub(a)).dot(m) < 0) [ix[i], ix[i + 1]] = [ix[i + 1], ix[i]];
  }
  return g;
}
// The same for a grid (its triangles all wind one way): turned as a whole.
function windGrid(g) {
  const p = g.attributes.position, n = g.attributes.normal, ix = g.index.array;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), m = new THREE.Vector3();
  let vote = 0;
  for (let i = 0; i < ix.length; i += 3) {
    a.fromBufferAttribute(p, ix[i]), b.fromBufferAttribute(p, ix[i + 1]), c.fromBufferAttribute(p, ix[i + 2]), m.fromBufferAttribute(n, ix[i]);
    vote += b.sub(a).cross(c.sub(a)).dot(m);
  }
  if (vote < 0) for (let i = 0; i < ix.length; i += 3) [ix[i], ix[i + 1]] = [ix[i + 1], ix[i]];
  return g;
}

// ------------------------------------------------------- things on the skin
// A 2D outline with rounded corners. pts: [a, b, radius?]
export function outline(pts, r = 0.06, seg = 4) {
  const out = [], n = pts.length;
  for (let i = 0; i < n; i++) {
    const p = pts[i], a = pts[(i + n - 1) % n], b = pts[(i + 1) % n], rr = p[2] ?? r;
    const la = Math.hypot(a[0] - p[0], a[1] - p[1]), lb = Math.hypot(b[0] - p[0], b[1] - p[1]);
    const k = Math.min(rr, la * 0.48, lb * 0.48);
    const s = [p[0] + ((a[0] - p[0]) / la) * k, p[1] + ((a[1] - p[1]) / la) * k], e = [p[0] + ((b[0] - p[0]) / lb) * k, p[1] + ((b[1] - p[1]) / lb) * k];
    for (let q = 0; q <= seg; q++) {
      const t = q / seg, u = 1 - t;
      out.push([u * u * s[0] + 2 * u * t * p[0] + t * t * e[0], u * u * s[1] + 2 * u * t * p[1] + t * t * e[1]]);
    }
  }
  // Long straight runs get points of their own, so they can follow a curve.
  const fine = [];
  out.forEach((p, i) => {
    const q = out[(i + 1) % out.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]), m = Math.max(1, Math.round(l / 0.16));
    for (let k = 0; k < m; k++) fine.push([mix(p[0], q[0], k / m), mix(p[1], q[1], k / m)]);
  });
  return fine;
}
// The same outline moved outward by d (star-shaped outlines).
export function grow(line, d) {
  const n = line.length;
  let area = 0;
  for (let i = 0; i < n; i++) area += line[i][0] * line[(i + 1) % n][1] - line[(i + 1) % n][0] * line[i][1];
  const s = Math.sign(area) || 1;
  return line.map((p, i) => {
    let a = line[(i + n - 1) % n], b = line[(i + 1) % n];
    const tx = b[0] - a[0], ty = b[1] - a[1], l = Math.hypot(tx, ty) || 1;
    return [p[0] + ((s * ty) / l) * d, p[1] - ((s * tx) / l) * d];
  });
}
// A projector: 2D (a, b) on a plane through `o` with axes u, v, thrown
// along d onto the field.
export function projector(f, o, u, v, d) {
  const O = new THREE.Vector3(...o), U = new THREE.Vector3(...u).normalize(), Vv = new THREE.Vector3(...v).normalize(), D = new THREE.Vector3(...d).normalize();
  const sym = (x, y, z) => f(Math.abs(x), y, z);
  return (a, b, lift = 0) => {
    const s = O.clone().addScaledVector(U, a).addScaledVector(Vv, b), p = hit(sym, s, D);
    if (!p) return null;
    const n = gradient(sym, p.x, p.y, p.z).normalize();
    return { p: p.addScaledVector(n, lift), n };
  };
}
// A skin patch filling an outline, `lift` off the body with a rolled edge.
export function patch(proj, line, { lift = 0.018, rings = 4, center = null, dome = 0, edge = 0.02 } = {}) {
  const c = center || line.reduce((a, p) => [a[0] + p[0] / line.length, a[1] + p[1] / line.length], [0, 0]);
  const rows = [], norms = [];
  const steps = [];
  for (let k = 0; k <= rings; k++) steps.push(k / rings);
  for (const s of steps) {
    const row = [], nr = [];
    for (const p of line) {
      const h = proj(c[0] + (p[0] - c[0]) * s, c[1] + (p[1] - c[1]) * s, lift + dome * (1 - s * s));
      if (!h) throw new Error(`patch misses the body at ${p}`);
      row.push(h.p), nr.push(h.n);
    }
    rows.push(row), norms.push(nr);
  }
  // Rolled edge: down into the body.
  rows.push(rows.at(-1).map((p, i) => p.clone().addScaledVector(norms.at(-1)[i], -lift - edge)));
  norms.push(norms.at(-1).map((n, i) => {
    const out = rows.at(-2)[i].clone().sub(rows[0][i]).normalize();
    return n.clone().multiplyScalar(0.5).add(out).normalize();
  }));
  return windGrid(gridGeometry(rows, { normals: norms, closed: true }));
}
// A rectangular skin (nx x nz cells) with rolled edges: stripes, bands.
// xa(b), xb(b): the two long edges at b.
export function sheet(proj, xa, xb, b0, b1, nx, nz, { lift = 0.018, edge = 0.02 } = {}) {
  const rows = [], norms = [];
  for (let j = -1; j <= nz + 1; j++) {
    const row = [], nr = [], b = mix(b0, b1, clamp(j, 0, nz) / nz);
    for (let i = -1; i <= nx + 1; i++) {
      const rim = i < 0 || i > nx || j < 0 || j > nz;
      const h = proj(mix(xa(b), xb(b), clamp(i, 0, nx) / nx), b, rim ? -edge : lift);
      if (!h) throw new Error(`sheet misses the body at ${b}`);
      row.push(h.p), nr.push(h.n);
    }
    rows.push(row), norms.push(nr);
  }
  return windGrid(gridGeometry(rows, { normals: norms }));
}
// A strip along a 2D path (shut lines, light signatures). width may taper.
export function strip(proj, path, width, { lift = 0.02, closed = false, round = 0 } = {}) {
  const pts = closed ? [...path, path[0]] : path, rows = [], norms = [];
  const hs = pts.map((p) => proj(p[0], p[1], 0)).filter(Boolean);
  hs.forEach((h, i) => {
    const a = hs[Math.max(0, i - 1)].p, b = hs[Math.min(hs.length - 1, i + 1)].p;
    const t = b.clone().sub(a);
    if (closed && (i === 0 || i === hs.length - 1)) t.copy(hs[1].p).sub(hs[hs.length - 2].p);
    t.normalize();
    const side = new THREE.Vector3().crossVectors(h.n, t).normalize(), w = (typeof width === "function" ? width(i / (hs.length - 1)) : width) / 2;
    const at = (k, up) => h.p.clone().addScaledVector(side, k * w).addScaledVector(h.n, up);
    if (round) {
      rows.push([at(-1, 0.002), at(-0.9, lift), at(0, lift + round), at(0.9, lift), at(1, 0.002)]);
      norms.push([side.clone().negate(), h.n.clone().addScaledVector(side, -0.6).normalize(), h.n.clone(), h.n.clone().addScaledVector(side, 0.6).normalize(), side.clone()]);
    } else rows.push([at(-1, lift), at(1, lift)]), norms.push([h.n.clone(), h.n.clone()]);
  });
  return windGrid(gridGeometry(rows, { normals: norms }));
}
// Points along a smooth 2D path through the given ones.
export function path2(pts, n = 16, closed = false) {
  const c = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], 0)), closed, "centripetal");
  return Array.from({ length: n }, (_, i) => c.getPoint(i / (closed ? n : n - 1))).map((p) => [p.x, p.y]);
}

// ---------------------------------------------------------------- solids
export const at = (g, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) =>
  g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, "YXZ")), new THREE.Vector3(1, 1, 1)));
// A small box with softly chamfered edges (smooth shaded, 44 triangles).
export function softBox(w, h, d, r = 0.02) {
  r = Math.min(r, w * 0.45, h * 0.45, d * 0.45);
  const P = [], N = [], I = [], s3 = 1 / Math.sqrt(3);
  const S = [-1, 1], H = [w / 2, h / 2, d / 2];
  // 3 vertices per corner, one on each face.
  const id = (sx, sy, sz, ax) => ((sx > 0 ? 1 : 0) + (sy > 0 ? 2 : 0) + (sz > 0 ? 4 : 0)) * 3 + ax;
  for (const sz of S) for (const sy of S) for (const sx of S) for (let ax = 0; ax < 3; ax++) {
    const s = [sx, sy, sz];
    P.push(...s.map((v, i) => v * (H[i] - (i === ax ? 0 : r))));
    N.push(...s.map((v, i) => (i === ax ? v * 0.93 : v * 0.26)));
  }
  const tri = (a, b, c) => I.push(a, b, c);
  for (let ax = 0; ax < 3; ax++) {
    const u = (ax + 1) % 3, v = (ax + 2) % 3;
    for (const s of S) {
      const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => { const c = [0, 0, 0]; c[ax] = s, c[u] = a, c[v] = b; return id(...c, ax); });
      tri(q[0], q[1], q[2]), tri(q[0], q[2], q[3]);
    }
    // Edges along ax: between faces u and v.
    for (const a of S) for (const b of S) {
      const c0 = [0, 0, 0], c1 = [0, 0, 0];
      c0[ax] = -1, c1[ax] = 1, c0[u] = c1[u] = a, c0[v] = c1[v] = b;
      const p = [id(...c0, u), id(...c1, u), id(...c1, v), id(...c0, v)];
      tri(p[0], p[1], p[2]), tri(p[0], p[2], p[3]);
    }
  }
  for (const sz of S) for (const sy of S) for (const sx of S) tri(id(sx, sy, sz, 0), id(sx, sy, sz, 1), id(sx, sy, sz, 2));
  void s3;
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3));
  g.setIndex(I);
  for (let i = 0; i < N.length; i += 3) {
    const l = Math.hypot(N[i], N[i + 1], N[i + 2]);
    g.attributes.normal.setXYZ(i / 3, N[i] / l, N[i + 1] / l, N[i + 2] / l);
  }
  return faceOut(g);
}
// Extruded outline with a small bevel. axis: the direction it is thick in.
export function plate(line, t, axis = "y", bevel = 0.012) {
  const s = new THREE.Shape(line.map((p) => new THREE.Vector2(p[0], p[1])));
  let g = new THREE.ExtrudeGeometry(s, { depth: Math.max(0.001, t - bevel * 2), bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 1, curveSegments: 6 });
  g.translate(0, 0, -t / 2 + bevel);
  if (axis === "y") g.applyMatrix4(new THREE.Matrix4().set(1, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 1)); // (a, b) -> (x, z)
  if (axis === "x") g.applyMatrix4(new THREE.Matrix4().set(0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1)); // (a, b) -> (z, y)
  g.deleteAttribute("uv");
  if (axis !== "z") { // (those two are reflections)
    const p = g.attributes.position.array;
    for (let i = 0; i < p.length; i += 9) for (let k = 0; k < 3; k++) [p[i + k], p[i + 3 + k]] = [p[i + 3 + k], p[i + k]];
    g.computeVertexNormals();
  }
  return indexed(g);
}
export function lathe(profile, seg = 20, axis = "x") {
  const g = new THREE.LatheGeometry(profile.map((p) => new THREE.Vector2(p[0], p[1])), seg);
  if (axis === "x") g.rotateZ(-Math.PI / 2);
  if (axis === "z") g.rotateX(Math.PI / 2);
  g.deleteAttribute("uv");
  return g;
}
export function tube(points, r, seg = 6, n = 24, closed = false) {
  const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points, closed, "centripetal"), n, r, seg, closed);
  g.deleteAttribute("uv");
  return g;
}
export function ball(r, a = 12, b = 8) {
  const g = new THREE.SphereGeometry(r, a, b);
  g.deleteAttribute("uv");
  return g;
}
export function indexed(g) {
  if (!g.index) g.setIndex(Array.from({ length: g.attributes.position.count }, (_, i) => i));
  for (const k of Object.keys(g.attributes)) if (k !== "position" && k !== "normal") g.deleteAttribute(k);
  return g;
}

// ------------------------------------------------------------ the builder
export const SLOTS = ["paint", "accent", "bumper", "rim", "cap"];
const COL = new THREE.Color();
export class Sculpture {
  constructor() {
    this.parts = [];
  }
  // surf: [roughness, metalness, clear coat, glow]; color: hex or
  // (x, y, z, nx, ny, nz) => [hex, surf?]
  add(geo, color, surf, { mirror = false } = {}) {
    indexed(geo);
    const n = geo.attributes.position.count, col = new Float32Array(n * 3), sf = new Float32Array(n * 4), slot = new Float32Array(n);
    const p = geo.attributes.position, q = geo.attributes.normal;
    for (let i = 0; i < n; i++) {
      let c = color, s = surf;
      if (typeof color === "function") [c, s = surf] = color(p.getX(i), p.getY(i), p.getZ(i), q.getX(i), q.getY(i), q.getZ(i));
      // (A palette colour is given by name: "paint", "accent"...)
      slot[i] = typeof c === "string" ? SLOTS.indexOf(c) + 1 : 0;
      if (slot[i]) COL.setRGB(1, 1, 1);
      else if (c.isColor) COL.copy(c);
      else COL.set(c);
      col.set([COL.r, COL.g, COL.b], i * 3), sf.set(s, i * 4);
    }
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    geo.setAttribute("aSurf", new THREE.BufferAttribute(sf, 4));
    geo.setAttribute("aSlot", new THREE.BufferAttribute(slot, 1));
    this.parts.push(geo);
    if (mirror) this.parts.push(mirrored(geo));
    return this;
  }
  // Darkens creases and the underside (occlusion read from the field).
  occlude(f, { sill = 0.2, span = 0.5, floor = 0.62 } = {}) {
    for (const g of this.parts) {
      const p = g.attributes.position, n = g.attributes.normal, c = g.attributes.color, s = g.attributes.aSurf;
      for (let i = 0; i < p.count; i++) {
        if (s.getW(i) > 0) continue;
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        let o = 0;
        for (const h of [0.05, 0.12, 0.22]) o += clamp((h - f(Math.abs(x + n.getX(i) * h), y + n.getY(i) * h, z + n.getZ(i) * h)) / h, 0, 1) * (0.05 / h) ** 0.5;
        const k = (1 - 0.34 * Math.min(1, o / 1.6)) * mix(floor, 1, clamp((y - sill) / span, 0, 1));
        c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k);
      }
    }
    return this;
  }
  geometry() {
    const g = mergeGeometries(this.parts);
    g.computeBoundingSphere();
    return g;
  }
}
