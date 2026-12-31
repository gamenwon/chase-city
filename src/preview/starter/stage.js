// The review stage: one set of lights, one ground, one sky for every car
// (the current STARTER, the display model, the in-game model), so only
// the cars differ.
import * as THREE from "three";
import { MaterialPass } from "../../render/pbr.js";
import { MAPS, DEFAULT_MAP } from "../../world/maps.js";
import { loadHigh, buildHigh, sculptMaterial, glossEnvironment } from "../../render/vehicles/high.js";
import { loadLow, buildLow } from "../../render/vehicles/low.js";

export const CARS = ["old", "high", "low"];
export const loadCars = () => Promise.all([loadHigh("starter"), loadLow("starter")]);
// The SUPER proposal (in review): today's SUPER, the proposal, STARTER beside it.
export const SUPER_CARS = ["super-old", "super", "high"];
// The MINI proposal, the same way; beside the others at its size in the game.
export const MINI_CARS = ["mini-old", "mini-game", "high"], MINI_SCALE = 0.66;
export const loadProposal = (id) => Promise.all([loadHigh(id), loadHigh("starter")]);

export function makeRenderer(canvas, extra = {}) {
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, ...extra });
  r.shadowMap.enabled = true;
  r.shadowMap.type = THREE.PCFSoftShadowMap;
  r.toneMapping = THREE.ACESFilmicToneMapping;
  return r;
}
// The game's own daylight (render/scene.js) on a plain backdrop.
export class Stage {
  constructor(renderer, { ground = 0xb9b4c4, sky = 0xd9d3e2 } = {}) {
    this.renderer = renderer;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(sky);
    this.scene.fog = new THREE.Fog(sky, 16, 34);
    this.gfx = new MaterialPass(renderer, new THREE.Scene(), MAPS[DEFAULT_MAP].theme);
    this.gfx.set(true);
    this.scene.add((this.hemi = new THREE.HemisphereLight(0xffffff, 0x5f5a58, 1.35)));
    const sun = (this.sun = new THREE.DirectionalLight(0xfff2e0, 3.3));
    sun.position.set(-6, 12, -5);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 30 });
    sun.shadow.bias = -0.0008;
    sun.shadow.normalBias = 0.02;
    sun.shadow.radius = 5;
    this.scene.add(sun);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(60, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: ground, roughness: 0.95 }));
    floor.receiveShadow = true;
    this.scene.add(floor);
    this.floor = floor;
    this.material = sculptMaterial(glossEnvironment(renderer));
    this.cars = new Map();
  }
  car(id) {
    const key = id;
    if (!this.cars.has(key)) {
      const m = id.endsWith("-old") ? this.gfx.vehicle(id.slice(0, -4)) : /^(super|mini)/.test(id) ? buildHigh(id.split("-")[0], { material: this.material }) : id === "old" ? this.gfx.vehicle("starter") : id === "low" ? buildLow("starter", { env: this.gfx.env }) : buildHigh("starter", { material: this.material });
      if (id === "mini-game") m.scale.setScalar(MINI_SCALE);
      this.cars.set(key, m);
    }
    return this.cars.get(key);
  }
  // Only this car on the stage.
  show(id) {
    const c = this.car(id);
    if (this.current !== c) {
      if (this.current) this.scene.remove(this.current);
      this.scene.add((this.current = c));
    }
    return c;
  }
}
// Named cameras. Same distance for every car, so sizes compare too.
export const VIEWS = {
  quarter: { az: -0.72, el: 0.3 },
  front: { az: 0, el: 0.08 },
  side: { az: -Math.PI / 2, el: 0.06 },
  rear: { az: Math.PI, el: 0.14 },
  back: { az: Math.PI + 0.72, el: 0.3 },
  top: { az: 0, el: 1.45 },
};
export const TARGET = new THREE.Vector3(0, 0.86, 0);
export function aim(camera, az, el, dist = 9, target = TARGET) {
  camera.position.set(target.x + Math.sin(az) * Math.cos(el) * dist, target.y + Math.sin(el) * dist, target.z - Math.cos(az) * Math.cos(el) * dist);
  camera.lookAt(target);
}
export function triangles(o) {
  let n = 0, d = 0;
  o.traverse((m) => {
    if (m.isMesh && !m.userData.xray) (n += (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3), d++;
  });
  return { triangles: n, meshes: d };
}
