// Bakes the STARTER proposal: node scripts/bake-starter.mjs [id]
// Sculpts it densely (src/render/starter/cars.js), thins the sculpted
// panels out to a phone budget (meshoptimizer, keeping silhouettes, normals
// and colour edges; modelled parts are kept as they are) and writes src/render/starter/baked/<id>.js.
import fs from "node:fs";
import { MeshoptSimplifier } from "meshoptimizer";
import { sculptStarter, STARTER_DESIGNS } from "../src/render/starter/cars.js";

// (Weights are in metres here: 0.004 = a full turn of the normal counts as 4 mm.)
const ATTR = [0.004, 0.004, 0.004, 0.001, 0.001, 0.001, 0.002, 0.01];
// Triangles and the most a surface may move (m): the model itself, and the
// one phones draw.
const LEVELS = {
  "": { panels: [9000, 0.002], parts: [10000, 0.0005], wheel: [2200, 0.0012] },
  "-lite": { panels: [4200, 0.006], parts: [3600, 0.004], wheel: [620, 0.006] },
};
const OUT = new URL("../src/render/starter/baked/", import.meta.url);

function thin(g, target, limit = 0.002) {
  const pos = g.attributes.position.array, nor = g.attributes.normal.array, col = g.attributes.color.array, surf = g.attributes.aSurf.array, slot = g.attributes.aSlot.array;
  const n = pos.length / 3, K = 8, at = new Float32Array(n * K);
  for (let i = 0; i < n; i++) at.set([nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2], col[i * 3], col[i * 3 + 1], col[i * 3 + 2], surf[i * 4], slot[i]], i * K);
  const [idx, error] = limit === 0 ? [new Uint32Array(g.index.array), 0] : MeshoptSimplifier.simplifyWithAttributes(new Uint32Array(g.index.array), pos, 3, at, K, ATTR, null, Math.min(target * 3, g.index.count), limit, ["ErrorAbsolute"]);
  // Drop what is not used any more; merge equal vertices.
  const seen = new Map(), use = [], out = new Uint32Array(idx.length);
  idx.forEach((v, i) => {
    const key = [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]].map((q) => Math.round(q * 1e4)).join() + "|" + [nor[v * 3], nor[v * 3 + 1], nor[v * 3 + 2]].map((q) => Math.round(q * 60)).join() + "|" + slot[v] + "|" + [col[v * 3], col[v * 3 + 1], col[v * 3 + 2], surf[v * 4], surf[v * 4 + 3]].map((q) => Math.round(q * 200)).join();
    if (!seen.has(key)) seen.set(key, use.push(v) - 1);
    out[i] = seen.get(key);
  });
  return { use, idx: out, error, pos, nor, col, surf, slot };
}
// Flat panels stay flat: each corner's normal is the mean of the faces
// round it (weighted by size, sharp edges kept), so the shading of a
// rounded edge never bleeds into the panel next to it.
function crisp(m, angle = 32) {
  const P = (i) => { const v = m.use[i]; return [m.pos[v * 3], m.pos[v * 3 + 1], m.pos[v * 3 + 2]]; };
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const key = (p) => p.map((q) => Math.round(q * 1e5)).join(), round = new Map(), faces = [], lim = Math.cos((angle * Math.PI) / 180);
  for (let i = 0; i < m.idx.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => P(m.idx[i + k])), u = sub(b, a), v = sub(c, a);
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n) || 1e-12;
    const f = { n: n.map((q) => q / l), w: l };
    faces.push(f);
    for (const p of [a, b, c]) { const k = key(p); round.has(k) ? round.get(k).push(f) : round.set(k, [f]); }
  }
  const out = { use: [], idx: [], pos: [], nor: [], col: [], surf: [], slot: [], error: m.error }, seen = new Map();
  m.idx.forEach((i, at) => {
    const f = faces[Math.floor(at / 3)], p = P(i), v = m.use[i];
    let n = [0, 0, 0];
    for (const g of round.get(key(p))) if (dot(f.n, g.n) > lim) n = n.map((q, k) => q + g.n[k] * g.w);
    const l = Math.hypot(...n) || 1;
    n = n.map((q) => q / l);
    const id = i + "|" + n.map((q) => Math.round(q * 100)).join();
    if (!seen.has(id)) {
      seen.set(id, out.use.length), out.use.push(out.use.length);
      out.pos.push(...p), out.nor.push(...n), out.col.push(m.col[v * 3], m.col[v * 3 + 1], m.col[v * 3 + 2]), out.surf.push(m.surf[v * 4], m.surf[v * 4 + 1], m.surf[v * 4 + 2], m.surf[v * 4 + 3]), out.slot.push(m.slot[v]);
    }
    out.idx.push(seen.get(id));
  });
  return out;
}
// Several thinned meshes as one.
function join(list) {
  const all = { use: [], idx: [], pos: [], nor: [], col: [], surf: [], slot: [] };
  for (const m of list) {
    const o = all.use.length;
    m.use.forEach((v, i) => {
      all.use.push(o + i), all.slot.push(m.slot[v]);
      for (let k = 0; k < 3; k++) all.pos.push(m.pos[v * 3 + k]), all.nor.push(m.nor[v * 3 + k]), all.col.push(m.col[v * 3 + k]);
      for (let k = 0; k < 4; k++) all.surf.push(m.surf[v * 4 + k]);
    });
    for (const i of m.idx) all.idx.push(o + i);
  }
  return all;
}
function pack(m) {
  const n = m.use.length, scale = Math.max(...m.use.map((v) => Math.max(Math.abs(m.pos[v * 3]), Math.abs(m.pos[v * 3 + 1]), Math.abs(m.pos[v * 3 + 2])))) * 1.0001;
  if (n > 65535) throw new Error("too many vertices");
  let size = n * (6 + 3 + 4 + 1);
  size += size % 2;
  const buf = Buffer.alloc(size + m.idx.length * 2), surfs = [], byKey = new Map();
  let o = 0;
  for (const v of m.use) for (let k = 0; k < 3; k++) o = buf.writeInt16LE(Math.round((m.pos[v * 3 + k] / scale) * 32767), o);
  for (const v of m.use) for (let k = 0; k < 3; k++) o = buf.writeInt8(Math.round(Math.max(-1, Math.min(1, m.nor[v * 3 + k])) * 127), o);
  for (const v of m.use) {
    o = buf.writeUInt8(m.slot[v], o);
    for (let k = 0; k < 3; k++) o = buf.writeUInt8(Math.round(Math.sqrt(Math.max(0, Math.min(1, m.col[v * 3 + k]))) * 255), o);
  }
  for (const v of m.use) {
    const s = [...m.surf.slice(v * 4, v * 4 + 4)].map((q) => +q.toFixed(3)), key = s.join();
    if (!byKey.has(key)) byKey.set(key, surfs.push(s) - 1);
    o = buf.writeUInt8(byKey.get(key), o);
  }
  o += o % 2;
  for (const i of m.idx) o = buf.writeUInt16LE(i, o);
  return { v: n, i: m.idx.length, scale, surfs, data: buf.toString("base64") };
}

await MeshoptSimplifier.ready;
fs.mkdirSync(OUT, { recursive: true });
for (const id of process.argv.length > 2 ? process.argv.slice(2) : Object.keys(STARTER_DESIGNS)) {
  for (const [suffix, L] of Object.entries(LEVELS)) {
  const d = sculptStarter(id, { lite: !!suffix });
  const total = d.dense.reduce((a, g) => a + g.index.count, 0) / 3;
  const panels = d.dense.map((g) => crisp(thin(g, Math.round((L.panels[0] * g.index.count) / 3 / total), L.panels[1])));
  const exact = thin(d.exact, ...L.parts), wheels = d.wheels.map((w) => thin(w.geometry, ...L.wheel));
  const model = { id, body: pack(join([...panels, exact])), glass: pack(thin(d.glass, Infinity, 0)), wheels: wheels.map(pack), axles: d.wheels.map((w) => ({ x: w.x, y: w.y, z: w.z })), lamps: d.lamps, plate: d.plate.rear };
  const text = `// Generated by scripts/bake-starter.mjs from cars.js: do not edit.\nexport default ${JSON.stringify(model)};\n`;
  fs.writeFileSync(new URL(`${id}${suffix}.js`, OUT), text);
  const n = (m) => m.idx.length / 3;
  console.log(id + suffix, `panels ${total} -> ${panels.map(n).join("+")} (error ${Math.max(...panels.map((m) => m.error)).toFixed(4)}), parts ${n(exact)}, wheel ${wheels.map(n).join("/")}; in all ${panels.reduce((a, m) => a + n(m), 0) + n(exact) + wheels.reduce((a, w) => a + n(w) * 2, 0)} triangles, ${(text.length / 1024).toFixed(0)} KB`);
  }
}
