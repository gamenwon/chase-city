// Paint, iron and patches on the road and its corners: flat pieces of one
// small picture (road.webp, made by scripts/downtown-assets.mjs), all in one
// mesh just above the asphalt.
import * as THREE from "three";
import { C, FONT } from "./art.js";
import { makePath, pointAt } from "../../game/citygraph.js";

const SIZE = 512, YELLOW = "#d9a02c", WHITE = "#e2dccb";
const RECT = { dash: [0, 0, 40, 200], bar: [44, 0, 200, 40], ahead: [250, 0, 110, 250], left: [364, 0, 144, 250], manhole: [0, 256, 128, 128], drain: [132, 256, 60, 128], patch: [196, 256, 188, 128], tactile: [388, 256, 120, 60], hatch: [388, 320, 120, 64], crew: [0, 388, 252, 120], tar: [256, 388, 252, 120], plain: [48, 60, 60, 60] };
export function drawRoad(c) {
  Object.assign(c, { width: SIZE, height: SIZE });
  const g = c.getContext("2d", { willReadFrequently: true });
  let s = 77;
  const R = () => ((s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0) / 4294967296);
  const poly = (col, ...p) => { (g.fillStyle = col), g.beginPath(), p.forEach(([x, y], i) => g[i ? "lineTo" : "moveTo"](x, y)), g.fill(); };
  const D = {
    dash: (w, h) => poly(YELLOW, [6, 4], [w - 6, 4], [w - 6, h - 4], [6, h - 4]),
    bar: (w, h) => poly(WHITE, [2, 4], [w - 2, 4], [w - 2, h - 4], [2, h - 4]),
    plain: (w, h) => poly(YELLOW, [0, 0], [w, 0], [w, h], [0, h]),
    ahead: (w, h) => poly(WHITE, [w / 2, 4], [w - 8, 96], [w / 2 + 14, 96], [w / 2 + 14, h - 6], [w / 2 - 14, h - 6], [w / 2 - 14, 96], [8, 96]),
    left: (w, h) => poly(WHITE, [4, 78], [70, 20], [70, 58], [w - 18, 58], [w - 18, h - 6], [w - 48, h - 6], [w - 48, 98], [70, 98], [70, 136]),
    manhole(w) {
      const r = w / 2, ring = (q, t, col) => { (g.lineWidth = t), (g.strokeStyle = col), g.beginPath(), g.arc(r, r, q, 0, 7), g.stroke(); };
      (g.fillStyle = "#3a3a40"), g.beginPath(), g.arc(r, r, r - 3, 0, 7), g.fill(), ring(r - 6, 6, "#1b1b20"), ring(r - 13, 3, "#66656c");
      g.save(), g.beginPath(), g.arc(r, r, r - 18, 0, 7), g.clip();
      for (let i = 0; i < 9; i++) for (let j = 0; j < 9; j++) if ((i + j) & 1) (g.fillStyle = "#5a5960"), g.fillRect(10 + i * 12, 10 + j * 12, 11, 11);
      g.restore(), (g.fillStyle = "#2a2a30"), g.fillRect(r - 28, r - 11, 56, 22), (g.fillStyle = "#8a8890"), (g.font = `900 20px ${FONT}`), (g.textAlign = "center"), (g.textBaseline = "middle"), g.fillText("C+D", r, r + 1);
    },
    drain(w, h) { (g.fillStyle = "#4a494f"), g.fillRect(2, 2, w - 4, h - 4), (g.fillStyle = "#0f0e13"); for (let i = 0; i < 8; i++) g.fillRect(9, 9 + i * 14, w - 18, 8); },
    patch(w, h) { (g.fillStyle = "rgba(12,11,16,.5)"), g.fillRect(4, 4, w - 8, h - 8), (g.strokeStyle = "rgba(6,5,9,.7)"), (g.lineWidth = 5), g.strokeRect(5, 5, w - 10, h - 10); },
    tar(w, h) { (g.strokeStyle = "rgba(8,7,11,.75)"), (g.lineCap = "round"); for (let i = 0; i < 4; i++) { let x = R() * w, y = 10 + i * 30; g.beginPath(), g.moveTo((x = 6), y); while (x < w - 16) (x += 12 + R() * 22), (y += (R() - 0.5) * 24), (g.lineWidth = 3 + R() * 3), g.lineTo(Math.min(w - 5, x), Math.max(5, Math.min(h - 5, y))); g.stroke(); } },
    tactile(w, h) { (g.fillStyle = YELLOW), g.fillRect(0, 0, w, h), (g.fillStyle = "#a87616"); for (let i = 0; i < 8; i++) for (let j = 0; j < 4; j++) g.beginPath(), g.arc(8 + i * 15, 9 + j * 15, 4.2, 0, 7), g.fill(); },
    hatch(w, h) { g.save(), g.beginPath(), g.rect(0, 0, w, h), g.clip(); for (let i = -2; i < 7; i++) poly(YELLOW, [i * 28, h], [i * 28 + 13, h], [i * 28 + 13 + h, 0], [i * 28 + h, 0]); g.restore(); },
    // Painted by the shop on the corner, across its side of the crossing.
    crew(w, h) {
      g.save(), g.translate(w / 2, h * 0.52), g.transform(1, 0, -0.14, 1, 0, 0), (g.font = `900 62px ${FONT}`), (g.textAlign = "center"), (g.textBaseline = "middle"), (g.lineJoin = "round");
      for (const [lw, col] of [[22, C.ink], [12, C.cream]]) (g.lineWidth = lw), (g.strokeStyle = col), g.strokeText("CRASH", 0, 0);
      (g.fillStyle = C.red), g.fillText("CRASH", 0, 0), g.restore();
    },
  };
  for (const [k, [x, y, w, h]] of Object.entries(RECT)) {
    g.save(), g.translate(x, y), g.beginPath(), g.rect(0, 0, w, h), g.clip(), D[k](w, h);
    // Worn by tyres: more on paint than on iron.
    if (!["manhole", "drain", "patch", "tar"].includes(k)) { g.globalCompositeOperation = "destination-out"; for (let i = 0; i < (w * h) / 45; i++) (g.globalAlpha = R() * 0.6), g.fillRect(R() * w, R() * h, R() ** 3 * 14 + 1, R() ** 3 * 9 + 1); }
    g.restore();
  }
}
export function roadMaterial(url) {
  const map = Object.assign(new THREE.TextureLoader().load(url), { colorSpace: THREE.SRGBColorSpace, anisotropy: 8 });
  const m = new THREE.MeshStandardMaterial({ map, transparent: true, roughness: 0.8, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 });
  return Object.assign(m.userData, { wholeCar: true, env: 1 }), m;
}
// Everything within R of a crossing. J, zebra: the game's own junction
// shapes and zebra crossings (render/sidewalks.js).
export function roadArt(L, J, zebra, at, R) {
  const pos = [], nor = [], uv = [], near = (x, z, r = R) => Math.hypot(x - at.x, z - at.z) < r;
  // w across, l along (ux, uz); the picture's top points along (ux, uz).
  const put = (rect, x, z, w, l, ux, uz, y = 0.128, flip = false) => {
    const [a, b, W, H] = RECT[rect], u0 = (a + 1) / SIZE, u1 = (a + W - 1) / SIZE, v1 = 1 - (b + 1) / SIZE, v0 = 1 - (b + H - 1) / SIZE, rx = -uz, rz = ux;
    const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([s, t]) => [x + (rx * w * s + ux * l * t) / 2, y, z + (rz * w * s + uz * l * t) / 2, (flip ? -s : s) < 0 ? u0 : u1, t < 0 ? v0 : v1]);
    for (const i of [0, 1, 2, 0, 2, 3]) pos.push(...q[i].slice(0, 3)), uv.push(q[i][3], q[i][4]), nor.push(0, 1, 0);
  };
  const dice = (n) => { const s = Math.sin(n * 12.9898) * 43758.5453; return s - Math.floor(s); };
  for (const e of L.graph.edges) {
    if (e.kind !== "road" || e.deck) continue;
    const path = makePath(e.pts), len = J.lens.get(e.id) ?? path.len, end = (k) => Math.max(J.trims.get(`${e.id}:${k}:L`) ?? 0, J.trims.get(`${e.id}:${k}:R`) ?? 0);
    const t0 = end("a") + 2, t1 = len - end("b") - 2;
    // Yellow over the game's white dashes (one every 4 m), a little wider.
    for (let t = 4 * Math.ceil(t0 / 4); t <= t1; t += 4) {
      const q = pointAt(path, t);
      if (!near(q.x, q.z)) continue;
      put("dash", q.x, q.z, 0.3, 2.25, q.ux, q.uz);
      const s = (t / 4) & 1 ? 1 : -1, n = dice(t + e.id * 7);
      if (t % 16 === 0) for (const k of [-1, 1]) put("drain", q.x - q.uz * k * (e.width / 2 - 0.36), q.z + q.ux * k * (e.width / 2 - 0.36), 0.5, 1.05, q.ux, q.uz);
      if (n < 0.3) put("patch", q.x - q.uz * s * e.width * 0.24, q.z + q.ux * s * e.width * 0.24, 1.6 + n * 4, 2.6 + n * 5, q.ux, q.uz, 0.124);
      else if (n < 0.62) put("tar", q.x - q.uz * s * e.width * 0.2, q.z + q.ux * s * e.width * 0.2, 3, 1.6, q.ux, q.uz, 0.124, n < 0.45);
      else if (n > 0.86) put("manhole", q.x - q.uz * s * e.width * 0.22, q.z + q.ux * s * e.width * 0.22, 1.15, 1.15, q.ux, q.uz);
    }
  }
  for (const c of zebra) {
    if (!near(c.x, c.z)) continue;
    // Which way its junction lies.
    const n = L.graph.nodes.reduce((a, b) => (Math.hypot(b.x - c.x, b.z - c.z) < Math.hypot(a.x - c.x, a.z - c.z) ? b : a)), s = Math.sign((n.x - c.x) * c.ux + (n.z - c.z) * c.uz) || 1, ux = c.ux * s, uz = c.uz * s, rx = -uz, rz = ux, half = c.width / 2;
    const lane = half / 2, p = (along, side) => [c.x - ux * along + rx * side, c.z - uz * along + rz * side];
    put("bar", ...p(2.15, lane + 0.05), half - 0.5, 0.42, ux, uz);
    const [ax, az] = p(5.6, lane), turn = dice(c.x + c.z * 3);
    if (half > 4) put(turn < 0.5 ? "left" : "ahead", ax, az, turn < 0.5 ? 1.5 : 1.1, 2.9, ux, uz);
    for (const k of [-1, 1]) put("tactile", ...p(0, k * (half + 0.62)), 0.7, 2.5, ux, uz, 0.408);
  }
  put("manhole", at.x - 3.4, at.z + 3.6, 1.2, 1.2, 0, -1);
  put("crew", at.x - 0.2, at.z + 0.2, 6.4, 3.05, -0.72, -0.69);
  const g = new THREE.BufferGeometry();
  for (const [k, a, n] of [["position", pos, 3], ["normal", nor, 3], ["uv", uv, 2]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, n));
  return g;
}
