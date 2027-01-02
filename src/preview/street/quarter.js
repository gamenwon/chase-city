// The ordinary buildings round the test crossing in the new DOWNTOWN look,
// in place of the game's own, on this page only. One mesh for all of them
// (render/downtown/ordinary.js, the corner building's own material), plus
// one for the paint on the road. The rules, and what falls down when, stay
// the game's.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { ordinaryGeometry, covered } from "../../render/downtown/ordinary.js";
import { roadArt, roadMaterial } from "../../render/downtown/road.js";
import roadUrl from "../../render/downtown/road.webp";
import { BRANDS } from "../../world/brands.js";
import { CROSSING } from "./site.js";

// building of the layout: what it wears (ordinary.js WEAR)
export const QUARTER = { 6: 4, 7: 5, 8: 0, 10: 5, 11: 2, 12: 2, 13: 1, 16: 4, 19: 0, 20: 4, 21: 1, 22: 2, 23: 5, 24: 1, 25: 3, 75: 5, 76: 1, 77: 2, 78: 0 };
const BASE = 0.4;

export class Quarter {
  // site (the game, 15th round): which buildings (list), what each wears
  // (wear: index -> 0..5, else by its place), where the road paint is
  // centred and how far it reaches. Left out: the test crossing.
  constructor(view, layout, site = null) {
    Object.assign(this, { view, layout, on: false });
    this.wear = site?.wear ?? QUARTER;
    // (In the whole-city stress run many buildings break cell by cell: those
    // are the game's to draw, render/cells.js.)
    this.list = (site?.list ?? Object.keys(QUARTER).map(Number)).filter((i) => view.world.entries[i]?.batchId !== undefined);
    this.group = new THREE.Group();
    this.group.name = "quarter";
    view.scene.add(this.group);
    this.road = new THREE.Mesh(roadArt(layout, view.world.junctions, view.world.crossings, site?.centre ?? CROSSING, site?.reach ?? 46), (this.roadLook = roadMaterial(roadUrl)));
    (this.road.receiveShadow = true), (this.road.renderOrder = -2);
    this.group.add(this.road);
  }
  // The shared material and pictures are the corner building's (block.js).
  dress(material, fine) {
    this.material = material;
    if (this.fine !== fine) this.build(fine);
    this.mesh.material = material;
    this.ghost?.dispose(), (this.ghost = null);
  }
  build(fine) {
    this.fine = fine;
    if (this.mesh) this.group.remove(this.mesh), this.mesh.geometry.dispose();
    const L = this.layout, geos = this.list.map((i) => {
      const b = L.buildings[i], k = Object.keys(this.wear).indexOf(String(i)), g = ordinaryGeometry(b, { wear: this.wear[i] ?? null, type: BRANDS[b.brand]?.type, fine, paint: k < 0 ? null : k, cover: covered(b, L.buildings) });
      return g.translate(b.x, BASE + (b.baseY || 0), b.z);
    });
    let at = 0;
    this.ranges = geos.map((g) => { const r = [at, g.attributes.position.count]; return (at += r[1]), r; });
    this.whole = geos;
    const g = mergeGeometries(geos);
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(at), 1));
    this.mesh = new THREE.Mesh(g, this.material);
    (this.mesh.castShadow = this.mesh.receiveShadow = true), this.group.add(this.mesh), (this.key = null);
  }
  own(on) {
    this.on = this.group.visible = on;
    if (on) this.claim();
    else this.release();
  }
  // Hide what the game draws of these: walls, lit windows, signs, awnings.
  claim() {
    const W = this.view.world, X = this.view.locations, N = this.view.night;
    this.kept ||= this.list.map((i) => { const e = W.entries[i]; return { e, setOpacity: e.setOpacity, geometry: e.geometry }; });
    this.list.forEach((i, k) => {
      const { e } = this.kept[k];
      e.setOpacity = (o) => void (e.opacity = o); // (faded by us instead)
      e.geometry = this.whole[k]; // (what falls, and the colours of its rubble)
      if (e.ghost) e.ghost.visible = false;
      W.batch.setVisibleAt(e.batchId, false);
      const r = N.ranges[i];
      if (r && !r.gone) for (let q = r.start; q < r.start + r.count; q++) N.placeWindow(q, N.winList[q], 0);
    });
    N.windows.instanceMatrix.needsUpdate = true;
    this.ads = X?.ads, (this.fronts = X?.storefronts);
    if (this.ads) for (const i of this.list) this.ads.clearFootprint(this.layout.buildings[i], 2.3), this.ads.tubeOff?.(this.ads.buildings.get(this.layout.buildings[i]) || {});
    this.awnings(0);
  }
  awnings(s) {
    const F = this.fronts, zero = new THREE.Matrix4().makeScale(0, 0, 0);
    if (!F) return;
    for (const f of F.faces) if (this.list.includes(this.layout.buildings.indexOf(f.b)) && !f.broken) s ? (F.faceMatrix(f), F.awnings.setMatrixAt(f.index, F.m)) : F.awnings.setMatrixAt(f.index, zero);
    F.awnings.instanceMatrix.needsUpdate = true;
  }
  release() {
    if (!this.kept) return;
    const N = this.view.night;
    this.kept.forEach(({ e, setOpacity, geometry }, k) => {
      (e.setOpacity = setOpacity), (e.geometry = geometry), setOpacity(e.opacity);
      const r = N.ranges[this.list[k]];
      if (r && !r.gone) for (let q = r.start; q < r.start + r.count; q++) N.placeWindow(q, N.winList[q], 1);
    });
    N.windows.instanceMatrix.needsUpdate = true;
    this.ads?.restoreFootprints(), this.awnings(1), (this.kept = null);
  }
  update() {
    if (!this.on) return;
    if (this.view.locations?.ads !== this.ads) this.claim(); // (a new run)
    // Only what stands and hides no car is in the one mesh; a building in
    // the way of the camera is drawn by itself, see-through.
    const thin = [], key = this.kept.map(({ e }) => (e.gone ? 2 : e.opacity < 0.999 ? 1 : 0)).join("");
    this.kept.forEach(({ e }, k) => !e.gone && e.opacity < 0.999 && thin.push([k, e.opacity]));
    if (key !== this.key) {
      const g = this.mesh.geometry, ix = g.index.array;
      let n = 0;
      this.ranges.forEach(([at, count], k) => { if (key[k] === "0") for (let i = 0; i < count; i++) ix[n++] = at + i; });
      g.setDrawRange(0, n), (g.index.needsUpdate = true), (this.key = key);
      // What is coming down wears its own walls.
      for (const a of this.view.locations?.buildingCollapse?.active || []) { const k = this.list.indexOf(a.i); if (k >= 0 && a.mesh) a.mesh.material = this.material; }
    }
    this.thin ||= [];
    while (this.thin.length < thin.length) { const m = new THREE.Mesh(this.whole[0], null); (m.renderOrder = 3), this.group.add(m), this.thin.push(m); }
    this.thin.forEach((m, j) => {
      if (!(m.visible = j < thin.length)) return;
      if (!m.material || m.material.userData.of !== this.material) (m.material?.dispose()), (m.material = seeThrough(this.material));
      (m.geometry = this.whole[thin[j][0]]), (m.material.opacity = thin[j][1]), (m.material.envMap = this.material.envMap), (m.material.envMapIntensity = this.material.envMapIntensity);
    });
  }
}
function seeThrough(of) {
  const glow = of.userData.glow, m = of.clone();
  Object.assign(m, { transparent: true, depthWrite: true, onBeforeCompile: of.onBeforeCompile, customProgramCacheKey: of.customProgramCacheKey });
  m.userData = { ...m.userData, glow, of };
  return m;
}
