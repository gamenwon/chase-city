import { mapGenerator } from "../../src/world/maps.js";
import { buildingHp } from "../../src/preview/locations/collapse-buildings.js";
const q = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
for (const map of ["downtown", "port"]) {
  const hs = [], mons = {}, ratios = [], hp = [];
  for (let seed = 1; seed <= 10; seed++) {
    const L = mapGenerator(seed, map);
    const plain = L.buildings.filter((b) => !b.monument && b.h);
    hs.push(...plain.map((b) => b.h)); hp.push(...plain.map(buildingHp));
    for (const m of L.monuments || []) {
      const near = plain.filter((b) => Math.hypot(b.x - m.x, b.z - m.z) < 40).map((b) => b.h);
      const k = m.monument; (mons[k] ||= []).push({ h: m.h, w: Math.round(m.w), d: Math.round(m.d), nearMax: Math.max(...near), nearMed: q(near, 0.5), hp: Math.round(buildingHp(m)) });
    }
  }
  console.log(map, "plain building h: median", q(hs, .5), "p90", q(hs, .9), "max", Math.max(...hs), "| hp median", Math.round(q(hp, .5)), "p90", Math.round(q(hp, .9)));
  for (const [k, v] of Object.entries(mons)) console.log("  ", k, "n", v.length, "h", v[0].h, "lot", v.map((x) => `${x.w}x${x.d}`).slice(0, 4).join(","), "near40m max(med)", Math.round(v.reduce((a, x) => a + x.nearMax, 0) / v.length), "median-near", Math.round(v.reduce((a, x) => a + x.nearMed, 0) / v.length), "ratio vs near median", (v[0].h / (v.reduce((a, x) => a + x.nearMed, 0) / v.length)).toFixed(1), "hp", v.map((x) => x.hp).slice(0, 4).join(","));
}
