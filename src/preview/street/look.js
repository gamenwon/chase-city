// Light and ground of the test look: a low warm sun (or a wet neon night),
// shadows fitted to what the camera shows, one reflection of this very
// street for paint, glass and wet asphalt, and ground pictures drawn once:
// where it is dirty, damp and shaded, and where lamps and neon fall.
import * as THREE from "three";
import { HERO, CROSSING } from "./site.js";

const canvas = (n) => Object.assign(document.createElement("canvas"), { width: n, height: n });
const rng = (s) => () => ((s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0) / 4294967296);
export const LOOKS = {
  day: { sun: 0xffd9a6, sunK: 4.6, at: [-0.46, 0.86, 0.6], hemi: 0xb4cdff, ground: 0x9a7a70, hemiK: 2.0, sky: 0xe9c9b0, near: 70, far: 210, env: 0.32, light: 0, wet: 0.5 },
  night: { sun: 0x8fa6ff, sunK: 1.7, at: [-0.46, 0.86, 0.6], hemi: 0x8f98d6, ground: 0x5a4658, hemiK: 1.75, sky: 0x120f2a, near: 60, far: 190, env: 0.55, light: 1, wet: 1 },
};
const SPAN = 216; // metres of the city the dirt picture covers
const POOL = 72; // and the light picture, round the crossing

// R: soft shade by the walls, G: damp, B: dirt and rubber.
function groundPicture(layout, n, site = { centre: CROSSING, corner: true }) {
  const k = n / SPAN, to = (v) => (v + SPAN / 2) * k, R = rng(5), layer = (bg, draw) => { const c = canvas(n), g = c.getContext("2d", { willReadFrequently: true }); (g.fillStyle = bg), g.fillRect(0, 0, n, n), draw(g); return g.getImageData(0, 0, n, n).data; };
  const shade = layer("#fff", (g) => {
    // (shadowBlur, not filter: Safari has no canvas filter.)
    g.shadowColor = "#000", (g.fillStyle = "#000");
    for (const [blur, a] of [[1.6, 0.6], [5, 0.5]]) (g.shadowBlur = blur * k * 2), (g.globalAlpha = a), layout.buildings.forEach((b) => g.fillRect(to(b.x - b.w / 2), to(b.z - b.d / 2), b.w * k, b.d * k));
  });
  const blobs = (g, count, lo, hi, alpha) => { for (let i = 0; i < count; i++) { const x = R() * n, y = R() * n, r = (lo + R() * (hi - lo)) * k, q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, `rgba(255,255,255,${alpha})`), q.addColorStop(0.7, `rgba(255,255,255,${alpha * 0.8})`), q.addColorStop(1, "rgba(255,255,255,0)"), (g.fillStyle = q), g.save(), g.translate(x, y), g.scale(1, 0.55 + R() * 0.5), g.translate(-x, -y), g.fillRect(x - r, y - r, r * 2, r * 2), g.restore(); } };
  const damp = layer("#000", (g) => blobs(g, 520, 0.8, 4.2, 0.62)), dirt = layer("#000", (g) => {
    blobs(g, 700, 0.5, 5, 0.2);
    // Rubber: long arcs on the junctions, and doughnuts on ours.
    g.strokeStyle = "#fff", (g.lineWidth = 0.24 * k);
    const arc = (x, z, r, a, l, o) => { for (const s of [0, 1.45]) (g.globalAlpha = o), g.beginPath(), g.arc(to(x), to(z), (r + s) * k, a, a + l), g.stroke(); };
    for (const q of layout.graph.nodes) for (let i = 0; i < 3; i++) arc(q.x + (R() - 0.5) * 9, q.z + (R() - 0.5) * 9, 5 + R() * 9, R() * 6, 0.6 + R() * 1.1, 0.34);
    if (site.corner) for (let i = 0; i < 5; i++) arc(CROSSING.x + 1.2 + R() * 1.4, CROSSING.z - 0.6 + R() * 1.4, 2.3 + R() * 1.1, R() * 6, 2.5 + R() * 3.4, 0.55);
  });
  const out = new Uint8Array(n * n * 4);
  for (let i = 0; i < out.length; i += 4) (out[i] = shade[i]), (out[i + 1] = damp[i]), (out[i + 2] = dirt[i]), (out[i + 3] = 255);
  const t = new THREE.DataTexture(out, n, n);
  Object.assign(t, { magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 4, needsUpdate: true });
  return t;
}
// Pools under the lamps and the shop windows' glow, drawn out towards the camera
// (it always looks the same way) as wet asphalt would show it.
function lightPicture(layout, lamps, shops, n = 512, site = { centre: CROSSING, pool: POOL, corner: layout.buildings[HERO] }) {
  const C = site.centre, P = site.pool, c = canvas(n), g = c.getContext("2d"), k = n / P, X = (x) => (x - C.x + P / 2) * k, Z = (z) => (z - C.z + P / 2) * k, b = site.corner;
  g.fillStyle = "#000", g.fillRect(0, 0, n, n), (g.globalCompositeOperation = "lighter");
  const glow = (x, z, r, colour, a, long = 1, turn = 0) => {
    g.save(), g.translate(X(x), Z(z)), g.rotate(turn), g.scale(1, long);
    const q = g.createRadialGradient(0, 0, 0, 0, 0, r * k);
    for (const [t, m] of [[0, 1], [0.25, 0.62], [0.6, 0.18], [1, 0]]) q.addColorStop(t, `rgba(${colour},${a * m})`);
    (g.fillStyle = q), g.fillRect(-r * k, -r * k, r * k * 2, r * k * 2), g.restore();
  };
  const cam = -0.578; // the camera's bearing, from +z towards +x
  for (const l of lamps) glow(l.x, l.z, 5.6, "255,176,96", 0.75), glow(l.x + 1.2, l.z + 1.9, 1.1, "255,190,120", 0.5, 4, cam);
  // Warm out of every shop front; the corner's own a little more.
  for (const q of [b, ...shops]) {
    if (!q) continue;
    const X0 = q.x + q.w / 2, Z0 = q.z + q.d / 2, S = q.street || [], k = q === b ? 0.8 : 0.5;
    for (let u = -1; u < 2; u += 2) {
      if (S[0]) glow(q.x + (u * q.w) / 4, Z0 + 1.3, 3.4, "255,190,112", k);
      if (S[2]) glow(X0 + 1.3, q.z + (u * q.d) / 4, 3.4, "255,190,112", k);
      if (S[1]) glow(q.x + (u * q.w) / 4, q.z - q.d / 2 - 1.3, 3.4, "255,190,112", k);
      if (S[3]) glow(q.x - q.w / 2 - 1.3, q.z + (u * q.d) / 4, 3.4, "255,190,112", k);
    }
  }
  const f = b && b.z + b.d / 2, s = b && b.x + b.w / 2;
  if (b) glow(s + 1.5, f + 1.6, 2.6, "255,90,60", 0.45), glow(s + 3.4, f + 5, 1, "255,170,90", 0.32, 5, cam), glow(s + 4.1, f + 6, 0.8, "255,100,70", 0.34, 6, cam);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace, (t.flipY = false);
  return t;
}

export class Look {
  // site (the game: the whole city, 15th round): where the light picture
  // is centred and how far it reaches, the corner building that glows most
  // (none), where the street reflection is taken. Left out: the test crossing.
  constructor(view, layout, lamps, shops = [], site = null) {
    Object.assign(this, { view, layout, on: false });
    this.site = site ? { centre: site.centre, pool: site.pool, corner: site.corner ?? null, eye: site.eye ?? site.centre, size: site.size ?? 512 } : { centre: CROSSING, pool: POOL, corner: layout.buildings[HERO], eye: CROSSING, size: 512 };
    this.uniforms = { uStreet: { value: 0 }, uGround: { value: groundPicture(layout, view.cameraRig.mobile ? 768 : 1024, { centre: this.site.centre, corner: !site }) }, uPools: { value: lightPicture(layout, lamps, shops, this.site.size, this.site) }, uPool: { value: 0 }, uWet: { value: 0 }, uBaked: { value: 1 } };
    for (const [m, ground] of [[view.world.material, true], [view.world.buildingMaterial, false], ...[...(view.weather.extra || [])].map((m) => [m, true])]) if (m) this.patch(m, ground);
    this.was = null;
    this.envs = {};
    this.shadow = { half: 46, map: 2048 };
    this.v = new THREE.Vector3();
  }
  // On top of the game's own surface shader (pbr.js).
  patch(m, ground) {
    // (Patched again by a later look, e.g. the game's next city on a shared
    // surface: on the game's own shader, never on top of the last patch.)
    const was = (m.userData.streetOriginal ||= { before: m.onBeforeCompile, key: m.customProgramCacheKey }), before = was.before, key = was.key;
    m.customProgramCacheKey = () => key.call(m) + "|street" + ground;
    m.onBeforeCompile = (s, r) => {
      before.call(m, s, r);
      Object.assign(s.uniforms, this.uniforms);
      s.fragmentShader = s.fragmentShader
        .replace("#include <common>", "#include <common>\nuniform float uStreet, uPool, uWet, uBaked;\nuniform sampler2D uGround, uPools;\nfloat sWet = 0.;")
        .replace("#include <roughnessmap_fragment>", ground ? `if (uStreet > .5) {
    bool road = pbrKind > .5 && pbrKind < 1.5, flat_ = pbrWN.y > .6;
    vec4 st = texture2D(uGround, vPbrWorld.xz / ${SPAN.toFixed(1)} + .5);
    if (flat_ && vPbrWorld.y < 1.) {
      diffuseColor.rgb *= mix(1., mix(.5, 1., st.r), uBaked) * (1. - st.b * (road ? .38 : .22));
      if (road) diffuseColor.rgb *= vec3(1.02, 1.04, 1.12);
      // Grass: a drier green, worn in patches.
      if (vColor.g > vColor.r * 1.6 && vColor.g > vColor.b * 1.6) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(.33))) * vec3(1.05, 1.12, .42), .62) * (1. - .3 * st.g);
      sWet = smoothstep(.22, .62, st.g + (road ? .12 * uWet : -.12)) * uWet;
      diffuseColor.rgb *= 1. - .45 * sWet;
      pbrNM.xy *= 1. - .9 * sWet;
    }
  }
  #include <roughnessmap_fragment>
  if (uStreet > .5 && pbrWN.y > .6) roughnessFactor = mix(roughnessFactor, .13, sWet);` : `#include <roughnessmap_fragment>
  if (uStreet > .5 && abs(pbrWN.y) < .5) diffuseColor.rgb *= mix(1., mix(.55, 1.04, smoothstep(0., 4.5, vPbrWorld.y)), uBaked);`)
        .replace("#include <emissivemap_fragment>", ground ? `#include <emissivemap_fragment>
  if (uStreet > .5 && uPool > 0. && pbrWN.y > .6) {
    vec2 q = (vPbrWorld.xz - vec2(${this.site.centre.x.toFixed(1)}, ${this.site.centre.z.toFixed(1)})) / ${this.site.pool.toFixed(1)} + .5;
    if (q.x > 0. && q.x < 1. && q.y > 0. && q.y < 1.) totalEmissiveRadiance += texture2D(uPools, q).rgb * uPool * (diffuseColor.rgb * 2.2 + .1 + .3 * sWet);
  }` : "#include <emissivemap_fragment>");
    };
    m.needsUpdate = true;
  }
  // The street as a mirror sees it, taken once by day and once by night.
  environment(night) {
    const k = night ? "night" : "day";
    if (this.envs[k]) return this.envs[k];
    const { renderer: r, scene } = this.view, rt = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType }), cube = new THREE.CubeCamera(0.5, 300, rt), hide = [this.view.player, ...this.view.police].filter((o) => o?.visible);
    cube.position.set(this.site.eye.x, 2.2, this.site.eye.z);
    // (A deeper sky than the haze, with the sun's glow, for the paint.)
    const sky = new THREE.Mesh(new THREE.SphereGeometry(260, 24, 12), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, vertexShader: "varying vec3 d; void main() { d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }", fragmentShader: `varying vec3 d; void main() { float h = max(d.y, 0.); vec3 c = ${night ? "mix(vec3(.34,.12,.4), vec3(.02,.025,.09), pow(h, .45))" : "mix(vec3(1.5,1.02,.7), vec3(.2,.42,.95), pow(h, .55))"}; c += ${night ? "vec3(.5,.6,1.) * 1.5" : "vec3(1.,.78,.5) * 9."} * pow(max(dot(normalize(d), normalize(vec3(${LOOKS[k].at.join()}))), 0.), 60.); gl_FragColor = vec4(c, 1.); }` }));
    sky.position.copy(cube.position), sky.renderOrder = -10;
    for (const o of hide) o.visible = false;
    scene.add(sky), cube.update(r, scene), scene.remove(sky);
    for (const o of hide) o.visible = true;
    // (Through a room of its own: a single broken pixel would spoil the lot.)
    const room = new THREE.Scene(), wall = new THREE.Mesh(new THREE.BoxGeometry(20, 20, 20), new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: { t: { value: rt.texture } }, vertexShader: "varying vec3 d; void main() { d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }", fragmentShader: "uniform samplerCube t; varying vec3 d; void main() { vec3 c = textureCube(t, vec3(-d.x, d.yz)).rgb; bvec3 ok = lessThan(abs(c), vec3(1e4)); gl_FragColor = vec4(ok.x && ok.y && ok.z ? min(c, vec3(14.)) : vec3(.1), 1.); }" }));
    room.add(wall);
    const gen = new THREE.PMREMGenerator(r), t = gen.fromScene(room, 0.01).texture;
    wall.geometry.dispose(), wall.material.dispose();
    gen.dispose(), rt.dispose(), sky.geometry.dispose(), sky.material.dispose();
    return (this.envs[k] = t);
  }
  set(on, night, { env = true, baked = true, walls = true } = {}) {
    const V = this.view, sun = V.sun, L = LOOKS[night ? "night" : "day"];
    this.was ||= { pos: sun.position.clone(), cam: { l: sun.shadow.camera.left, far: sun.shadow.camera.far }, map: sun.shadow.mapSize.x, bias: sun.shadow.bias, near: V.scene.fog.near, far: V.scene.fog.far };
    this.on = on;
    this.uniforms.uStreet.value = on ? 1 : 0, (this.uniforms.uBaked.value = baked ? 1 : 0);
    if (!on) {
      const w = this.was;
      sun.position.copy(w.pos), sun.target.position.set(0, 0, 0), sun.target.updateMatrixWorld();
      this.setShadow(w.cam.l * -1, w.map, w.bias, 0), (V.scene.fog.near = w.near), (V.scene.fog.far = w.far);
      for (const m of [V.world.material, V.world.buildingMaterial]) if (m?.envMap) (m.envMap = null), (m.needsUpdate = true);
      V.applyTimeOfDay(V.tod);
      return;
    }
    sun.color.set(L.sun), (sun.intensity = L.sunK), V.hemi.color.set(L.hemi), V.hemi.groundColor.set(L.ground), (V.hemi.intensity = L.hemiK);
    V.scene.fog.color.set(L.sky), (V.scene.fog.near = L.near), (V.scene.fog.far = L.far), V.renderer.setClearColor(L.sky);
    V.renderer.toneMappingExposure = 1;
    this.dir = new THREE.Vector3(...L.at).normalize();
    this.setShadow(this.shadow.half, this.shadow.map, -0.0004, 0.05);
    this.uniforms.uPool.value = L.light * 1.9, (this.uniforms.uWet.value = L.wet);
    const t = env ? this.environment(night) : null;
    this.env = t;
    for (const [m, e] of [[V.world.material, t], [V.world.buildingMaterial, walls ? t : null]]) if (m) { if (!!m.envMap !== !!e) m.needsUpdate = true; (m.envMap = e), (m.envMapIntensity = L.env); }
    this.hemiK = L.hemiK;
  }
  setShadow(half, map, bias, normalBias) {
    const s = this.view.sun.shadow;
    Object.assign(s.camera, { left: -half, right: half, top: half, bottom: -half }), s.camera.updateProjectionMatrix();
    (s.bias = bias), (s.normalBias = normalBias);
    if (s.mapSize.x !== map) s.mapSize.set(map, map), s.map?.dispose(), (s.map = null);
  }
  // The shadow's square follows the view in whole texels, so edges never crawl.
  follow() {
    if (!this.on) return;
    const { sun, hemi } = this.view, f = this.view.cameraRig.follow, step = (this.shadow.half * 2) / this.shadow.map, d = this.dir;
    const right = this.v.set(d.z, 0, -d.x).normalize(), up = new THREE.Vector3().crossVectors(d, right), at = new THREE.Vector3(f.x - 6, 0, f.z - 9);
    const snap = (a) => Math.round(at.dot(a) / step) * step - at.dot(a);
    at.addScaledVector(right, snap(right)).addScaledVector(up, snap(up));
    sun.target.position.copy(at), sun.target.updateMatrixWorld(), sun.position.copy(at).addScaledVector(d, 110);
    if (this.view.tod === "night") hemi.intensity = this.hemiK + this.view.nightFlash * 1.6;
  }
}
