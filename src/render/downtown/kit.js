// How the buildings of the new DOWNTOWN are put together. A building is one
// list of triangles in one shared material, whatever it looks like:
//   walls     brick or plaster in any colour, their pattern worked out from
//             where they stand (the game's own two tiling pictures)
//   pictures  flat pieces of the shared atlas (art.js) on those walls; where
//             a picture is clear the wall behind it shows
//   shapes    boxes and tubes, only for what changes the outline or throws
//             a shadow: sills, cornices, stairs, awnings, roof plant
// The camera always looks from the same side, so faces it can never see
// (-x, -z, underneath) are left out unless asked for.
// Frame: around the building's own middle, y = 0 its foot, +z and +x the
// two sides the camera sees.
import * as THREE from "three";
import { RECTS, ATLAS, TALL } from "./art.js";

export const PLAIN = 0, BRICK = 1, PLASTER = 2, TAR = 3, METAL = 4;
const NUM = { pos: 3, nor: 3, uv: 2, col: 3, s: 4 };
const c = new THREE.Color();

export class Kit {
  // fine: false leaves out what only shows close by.
  constructor(fine = true) { (this.fine = fine), (this.parts = []); }
  // Four corners, anticlockwise from outside: [x, y, z] each.
  // shade: one number, or one for each corner. rect: a picture of the atlas,
  // over a wall of this colour and kind; glow: how much of its light shows.
  // whole: [x, z] keeps the piece in the part of the building at that spot
  // (else it is cut along the lines the building breaks at).
  quad(p, colour, { kind = PLAIN, rough = 0.85, glow = 0, metal = 0, shade = 1, rect = null, flip = false, spin = false, crop = null, whole = this.at, min = false } = {}) {
    if (min && !this.fine) return;
    const u = p[1].map((v, i) => v - p[0][i]), w = p[3].map((v, i) => v - p[0][i]);
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], L = Math.hypot(...n) || 1;
    let uv = null;
    if (rect) {
      let [x, y, W, H] = RECTS[rect];
      if (crop) (x += crop[0] * W), (y += crop[1] * H), (W *= crop[2]), (H *= crop[3]);
      const a = (x + 1.5) / ATLAS, b = (x + W - 1.5) / ATLAS, t = 1 - (y + 1.5) / TALL, d = 1 - (y + H - 1.5) / TALL;
      uv = flip ? [[b, d], [a, d], [a, t], [b, t]] : [[a, d], [b, d], [b, t], [a, t]];
      if (spin) uv.push(uv.shift()); // (read upwards)
    }
    this.poly([p[0], p[1], p[2], p[3]], n.map((v) => v / L), colour, { kind, rough, glow, metal, shade, uv, whole });
  }
  poly(p, n, colour, { kind = PLAIN, rough = 0.85, glow = 0, metal = 0, shade = 1, uv = null, whole = this.at } = {}) {
    c.set(colour);
    const o = { pos: [], nor: [], uv: [], col: [], s: [], whole };
    for (let i = 1; i + 1 < p.length; i++) for (const k of [0, i, i + 1]) {
      const q = Array.isArray(shade) ? shade[k] : shade;
      o.pos.push(...p[k]), o.nor.push(...n), o.uv.push(...(uv ? uv[k] : [-9, -9])), o.col.push(c.r * q, c.g * q, c.b * q), o.s.push(kind, rough, glow, metal);
    }
    this.parts.push(o);
  }
  // A box round x, z, standing on y. faces: which sides to draw; art: a
  // picture for a side, { z: "fan" }.
  box(w, h, d, x, y, z, colour, { faces = "xyz", art = {}, turn = 0, under = 0.62, ...o } = {}) {
    if (o.min && !this.fine) return;
    const X = w / 2, Z = d / 2, s = Math.sin(turn), k = Math.cos(turn), P = (a, b, e) => [x + a * k + e * s, y + b, z - a * s + e * k];
    const S = { z: [[-X, 0, Z], [X, 0, Z], [X, h, Z], [-X, h, Z]], x: [[X, 0, Z], [X, 0, -Z], [X, h, -Z], [X, h, Z]], y: [[-X, h, Z], [X, h, Z], [X, h, -Z], [-X, h, -Z]], Z: [[X, 0, -Z], [-X, 0, -Z], [-X, h, -Z], [X, h, -Z]], X: [[-X, 0, -Z], [-X, 0, Z], [-X, h, Z], [-X, h, -Z]], Y: [[-X, 0, -Z], [X, 0, -Z], [X, 0, Z], [-X, 0, Z]] };
    for (const f of faces) this.quad(S[f].map((q) => P(...q)), colour, { ...o, rect: art[f] || null, shade: /[yY]/.test(f) ? 1 : [under, under, 1, 1] });
  }
  // A flat picture on a wall. face "z": u along x at z = at; "x": u along -z
  // at x = at; "y": flat on a roof.
  art(rect, w, h, u, v, at, face, colour, o = {}) {
    const a = u - w / 2, b = u + w / 2, t = v + h / 2, d = v - h / 2;
    const p = face === "z" ? [[a, d, at], [b, d, at], [b, t, at], [a, t, at]] : face === "x" ? [[at, d, -a], [at, d, -b], [at, t, -b], [at, t, -a]] : [[a, at, v + h / 2], [b, at, v + h / 2], [b, at, v - h / 2], [a, at, v - h / 2]];
    this.quad(p, colour, { rect, ...o });
  }
  // A wall from u0 to u1, y0 to y1, softly darker at its foot and under
  // what overhangs it (metres of each).
  wall(face, u0, u1, y0, y1, at, colour, { foot = 1.6, head = 0.7, dark = 0.55, under = 0.6, ...o } = {}) {
    const rows = [[y0, foot ? dark : 1]];
    if (foot) rows.push([y0 + foot, 1]);
    if (head) rows.push([y1 - head, 1]);
    rows.push([y1, head ? under : 1]);
    for (let i = 0; i + 1 < rows.length; i++) {
      const [a, s] = rows[i], [b, t] = rows[i + 1], q = { z: [[u0, a, at], [u1, a, at], [u1, b, at], [u0, b, at]], x: [[at, a, -u0], [at, a, -u1], [at, b, -u1], [at, b, -u0]], Z: [[u1, a, at], [u0, a, at], [u0, b, at], [u1, b, at]], X: [[at, a, u0], [at, a, u1], [at, b, u1], [at, b, u0]] }[face];
      this.quad(q, colour, { ...o, shade: [s, s, t, t] });
    }
  }
  // An upright tube; top: its upper radius (0: a cone). Only the side the
  // camera sees. art: a picture wrapped round that side.
  tube(r, h, x, y, z, colour, { top = r, seg = 10, cap = true, art = null, min = false, ...o } = {}) {
    if (min && !this.fine) return;
    const at = (i, q, v) => { const a = -Math.PI * 0.42 + (i / seg) * Math.PI * 1.34; return [x + Math.sin(a) * q, y + v, z + Math.cos(a) * q]; };
    const [ax, ay, aw, ah] = art ? RECTS[art] : [0, 0, 0, 0], U = (i) => (ax + 1.5 + (i / seg) * (aw - 3)) / ATLAS, V = (v) => 1 - (ay + ah - 1.5 - v * (ah - 3)) / TALL;
    for (let i = 0; i < seg; i++) {
      const m = at(i + 0.5, 1, 0), n = [m[0] - x, (r - top) / h, m[2] - z], L = Math.hypot(...n), sh = [0.7, 0.7, 1, 1];
      this.poly([at(i, r, 0), at(i + 1, r, 0), at(i + 1, top, h), at(i, top, h)], n.map((v) => v / L), colour, { ...o, shade: sh, uv: art && [[U(i), V(0)], [U(i + 1), V(0)], [U(i + 1), V(1)], [U(i), V(1)]] });
    }
    if (cap && top > 0) this.poly(Array.from({ length: seg }, (_, i) => { const a = (i / seg) * Math.PI * 2; return [x + Math.sin(a) * top, y + h, z + Math.cos(a) * top]; }), [0, 1, 0], colour, o);
  }
  // Everything put between these belongs to the part of the building at x, z.
  on(x, z, draw) { (this.at = [x, z]), draw(), (this.at = null); }
}

// One geometry, its triangles cell by cell (userData.ranges), cut along the
// lines between the cells. cells: [{ x, z, w, d }] in the building's frame,
// or none: whole. size: { w, d }, the building's footprint.
export function assemble(kit, size, cells = null) {
  const keys = Object.keys(NUM), all = (cells || [null]).map(() => Object.fromEntries(keys.map((k) => [k, []])));
  const X = size.w / 2 - 0.02, Z = size.d / 2 - 0.02, far = 30;
  const lim = cells?.map((q) => { const [a, b, e, f] = [q.x - q.w / 2, q.x + q.w / 2, q.z - q.d / 2, q.z + q.d / 2]; return [a < -X ? -far : a, b > X ? far : b, e < -Z ? -far : e, f > Z ? far : f]; });
  const emit = (to, poly) => { for (let i = 1; i + 1 < poly.length; i++) for (const q of [poly[0], poly[i], poly[i + 1]]) { let o = 0; for (const k of keys) for (let j = 0; j < NUM[k]; j++) to[k].push(q[o++]); } };
  for (const p of kit.parts) for (let t = 0; t < p.pos.length / 3; t += 3) {
    const tri = [t, t + 1, t + 2].map((i) => keys.flatMap((k) => p[k].slice(i * NUM[k], (i + 1) * NUM[k])));
    if (!cells) { emit(all[0], tri); continue; }
    if (p.whole) { const [x, z] = p.whole, i = lim.findIndex(([a, b, e, f]) => x >= a && x <= b && z >= e && z <= f); emit(all[Math.max(0, i)], tri); continue; }
    const xs = tri.map((q) => q[0]), zs = tri.map((q) => q[2]);
    lim.forEach((L, i) => {
      if (Math.max(...xs) < L[0] || Math.min(...xs) > L[1] || Math.max(...zs) < L[2] || Math.min(...zs) > L[3]) return;
      let poly = tri;
      for (const [ax, v, s] of [[0, L[0], 1], [0, L[1], -1], [2, L[2], 1], [2, L[3], -1]]) {
        const out = [];
        poly.forEach((a, j) => {
          const b = poly[(j + 1) % poly.length], da = (a[ax] - v) * s, db = (b[ax] - v) * s;
          if (da >= 0) out.push(a);
          if (da >= 0 !== db >= 0) out.push(a.map((q, n) => q + (b[n] - q) * (da / (da - db))));
        });
        if ((poly = out).length < 3) return;
      }
      emit(all[i], poly);
    });
  }
  const g = new THREE.BufferGeometry(), ranges = [];
  let at = 0;
  for (const q of all) ranges.push([at, q.pos.length / 3]), (at += q.pos.length / 3);
  const flat = Object.fromEntries(keys.map((k) => [k, all.flatMap((q) => q[k])]));
  for (const [k, name] of [["pos", "position"], ["nor", "normal"], ["uv", "uv"], ["col", "color"], ["s", "aS"]]) g.setAttribute(name, new THREE.Float32BufferAttribute(flat[k], NUM[k]));
  g.userData.ranges = ranges;
  return g.computeBoundingSphere(), g;
}

// The material of them all. tiles: the game's brick and plaster pictures
// ({ uBrD, uBrN, uPlD, uPlN }). userData.glow: 0 by day, 1 by night.
export function blockMaterial({ atlas, light }, tiles, { bumps = true } = {}) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, shadowSide: THREE.DoubleSide });
  Object.assign(m.userData, { wholeCar: true, env: 1, glow: { value: 0 } });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uAtlas: { value: atlas }, uAtlasL: { value: light }, uBrD: tiles.uBrD, uBrN: tiles.uBrN, uPlD: tiles.uPlD, uPlN: tiles.uPlN, uGlow: m.userData.glow });
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec4 aS;\nvarying vec4 vS;\nvarying vec3 vAt, vN0;\nvarying vec2 vArt;\nvarying mat3 vToView;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\n  vS = aS; vAt = position; vN0 = normal; vArt = uv; vToView = normalMatrix;");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", `#include <common>
varying vec4 vS; varying vec3 vAt, vN0; varying vec2 vArt; varying mat3 vToView;
uniform sampler2D uAtlas, uAtlasL, uBrD, uBrN, uPlD, uPlN;
uniform float uGlow;`)
      .replace("#include <color_fragment>", `#include <color_fragment>
  int kind = int(vS.x + .5);
  vec3 kN = normalize(vN0), aN = abs(kN), kT = vec3(0., 0., 1.), kGlow = vec3(0.);
  vec2 kUv = aN.y > .7 ? vAt.xz : vec2(aN.x > aN.z ? vAt.z : vAt.x, vAt.y);
  // (Read whatever the kind, so the fineness is right along every edge.)
  float blot = texture2D(uPlD, kUv / 6.).r, brick = texture2D(uBrD, kUv / vec2(2., 1.)).r, sand = texture2D(uPlD, kUv / 3.).r;
  vec2 aUv = max(vArt, vec2(0.));
  vec4 pic = texture2D(uAtlas, aUv), pL = texture2D(uAtlasL, aUv);
  bool has = vArt.x > -1.;
  float rough = vS.y;
  if (kind == 1) { diffuseColor.rgb *= brick * 2. * mix(.72, 1.28, smoothstep(.36, .62, blot)); }
  else if (kind == 2) diffuseColor.rgb *= sand * 2. * mix(.84, 1.12, smoothstep(.36, .62, blot));
  else if (kind == 3) diffuseColor.rgb *= sand * 2. * mix(.7, 1.25, smoothstep(.38, .6, blot));
  else if (kind == 4) diffuseColor.rgb *= .82 + .3 * smoothstep(.25, .5, abs(fract(kUv.x * 3.3) - .5));
  if (has) {
    // Paint on a wall keeps a little of its bricks.
    vec3 on = pic.rgb * (kind == 1 ? mix(1., brick * 2., .55) : 1.);
    diffuseColor.rgb = diffuseColor.rgb * (1. - pic.a) + on;
    rough = mix(rough, 1. - pL.g, pic.a);
    vec3 warm = vec3(1., .66, .3) * (.35 + pic.g * 1.3);
    kGlow = mix(pic.rgb * 1.5, warm, step(.35, pL.b) * step(pL.r, .95)) * pL.r * pL.r * vS.z * (.1 + 1.25 * uGlow);
  }`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = rough;")
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor = vS.w;")
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n  totalEmissiveRadiance += kGlow;");
    if (bumps) s.fragmentShader = s.fragmentShader.replace("#include <normal_fragment_maps>", `
  if (kind == 1 || kind == 2) {
    kT = (kind == 1 ? texture2D(uBrN, kUv / vec2(2., 1.)).xyz : texture2D(uPlN, kUv / 3.).xyz) * 2. - 1.;
    float k = kind == 1 ? .75 : .5;
    vec3 T = aN.x > .7 ? vec3(0., 0., 1.) : vec3(1., 0., 0.), B = aN.y > .7 ? vec3(0., 0., 1.) : vec3(0., 1., 0.);
    vec3 b = normalize(T * kT.x * k + B * kT.y * k + kN * max(.25, kT.z));
    normal = normalize(vToView * mix(b, kN, has ? pic.a * .7 : 0.));
  }`);
  };
  m.customProgramCacheKey = () => "downtown" + bumps;
  return m;
}
