// Graphics quality (14th round): LOW / STANDARD / HIGH in the game itself.
//
// Only the picture changes: how many pixels, how fine the shadows, and the
// finishing pass (bloom, colour grade). The numbers are C's, read from the
// graphics test district (its presets.js and post.js), so when C tunes them
// the game follows. Nothing here reads or writes the simulation: the rules,
// collisions, police AI, the rules camera and the dust that hides the car
// from the police are the same in every option (tests/quality.test.js,
// tests/browser/v140-r14-quality.spec.js).
//
// 15th round (integration): C's new city look on DOWNTOWN - its buildings,
// road paint, light, ground pictures, street reflections, street furniture
// and effects (render/street-look.js) - is connected, with each option's
// settings from the same presets. It is C's proposal, not yet approved by
// the user, so it is OFF by default: the options' "거리 TEST" row (or
// ?street=on) turns it on for review; once approved STREET_DEFAULT turns it
// on for everyone. ?quality=off is the game before any of it. Still not brought over: the LOW/MID/HIGH player car
// (every option draws the LOW in-game models, 13th round).
import * as THREE from "three";
import { PRESETS, TIERS } from "../preview/street/presets.js";
import { Post, GRADES } from "../preview/street/post.js";

export const QUALITY_IDS = ["low", "standard", "high"];
export const QUALITY_DEFAULT = "standard"; // (until measured on real phones)
export const QUALITY_KEY = "chase-city-quality"; // (a device setting: not in the save)
export const QUALITY_NAMES = { low: "LOW", standard: "STANDARD", high: "HIGH" };
export const STREET_DEFAULT = false; // (C's look: until the user approves it)
export const STREET_KEY = "chase-city-street-look"; // (a device setting: not in the save)
export function storedStreet(storage = globalThis.localStorage) {
  try {
    const v = storage?.getItem(STREET_KEY);
    return v === "on" ? true : v === "off" ? false : STREET_DEFAULT;
  } catch {
    return STREET_DEFAULT;
  }
}

// What one option sets, for a phone or not. C's first (finest) step; the
// game's own frame-rate governor (main.js) steps the resolution down when a
// device cannot keep up, never above this.
export function qualitySettings(id, phone) {
  const p = PRESETS[QUALITY_IDS.includes(id) ? id : QUALITY_DEFAULT], t = TIERS[p.tiers](phone)[0];
  return {
    id: QUALITY_IDS.includes(id) ? id : QUALITY_DEFAULT,
    pixelRatio: t.pr,
    shadowMap: t.shadow,
    // (the shadow square follows the view: finer for the same map)
    shadowHalf: phone ? 38 : 46,
    post: !!p.post,
    samples: t.samples ?? 0,
    bloom: p.bloom,
    bloomScale: t.scale ?? 0.25,
    bloomLevels: t.levels ?? 3,
    grade: !!p.grade,
  };
}
export function storedQuality(storage = globalThis.localStorage) {
  try {
    const v = storage?.getItem(QUALITY_KEY);
    return QUALITY_IDS.includes(v) ? v : QUALITY_DEFAULT;
  } catch {
    return QUALITY_DEFAULT;
  }
}

// The option on a CityRenderer. attach() once; set(id) any time.
export class Quality {
  constructor(view, { phone = false } = {}) {
    this.view = view;
    this.phone = phone;
    this.on = false;
    this.id = "off";
    const R = view.renderer;
    this.was = { ratio: R.getPixelRatio(), map: view.sun.shadow.mapSize.x, cam: (({ left, right, top, bottom, far }) => ({ left, right, top, bottom, far }))(view.sun.shadow.camera), bias: view.sun.shadow.bias, normalBias: view.sun.shadow.normalBias, pos: view.sun.position.clone(), tone: R.toneMapping, exposure: R.toneMappingExposure };
    this.dir = view.sun.position.clone().normalize();
    this.gameDir = this.dir.clone();
    // (15th round: C's city look, loaded when first wanted; shown on its
    // maps only. Until it is in, a stand-in that draws nothing.)
    this.street = { use() {}, off() {}, frame() {}, reset() {}, parts: null };
    this.streetLoad = null;
    this.streetOn = STREET_DEFAULT;
    this.post = null;
    this.raw = R.render.bind(R);
    this.at = new THREE.Vector3();
    this.right = new THREE.Vector3(this.dir.z, 0, -this.dir.x).normalize();
    this.up = new THREE.Vector3().crossVectors(this.dir, this.right);
    // The main picture goes through the finishing pass; anything drawn into
    // a buffer of its own (captures, reflections) goes straight through.
    R.render = (scene, camera) => {
      if (!this.on || !this.post?.on || scene !== view.scene || R.getRenderTarget()) return this.raw(scene, camera);
      // (Counted as one picture: the city and the finishing passes.)
      const auto = R.info.autoReset;
      if (auto) R.info.reset();
      R.info.autoReset = false;
      try {
        this.post.render(this.raw, scene, camera);
      } finally {
        R.info.autoReset = auto;
      }
    };
  }
  set(id) {
    const s = qualitySettings(id, this.phone), V = this.view, R = V.renderer, sun = V.sun;
    this.applyStreet();
    this.on = true;
    this.id = s.id;
    this.settings = s;
    this.pixelRatio = s.pixelRatio;
    R.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, s.pixelRatio));
    V.resize();
    const sh = sun.shadow;
    Object.assign(sh.camera, { left: -s.shadowHalf, right: s.shadowHalf, top: s.shadowHalf, bottom: -s.shadowHalf }), sh.camera.updateProjectionMatrix();
    (sh.bias = -0.0004), (sh.normalBias = 0.05);
    if (sh.mapSize.x !== s.shadowMap) sh.mapSize.set(s.shadowMap, s.shadowMap), sh.map?.dispose(), (sh.map = null);
    if (s.post) {
      this.post ||= new Post(R);
      this.post.configure({ samples: s.samples, scale: s.bloomScale, levels: s.bloomLevels, bloom: s.bloom, grade: s.grade });
      this.post.on = true;
      this.night = null;
      R.toneMapping = THREE.ACESFilmicToneMapping;
    } else {
      if (this.post) (this.post.on = false), this.post.dispose();
      // (LOW: the same film curve and colours, worked out in each surface.)
      R.toneMapping = s.grade ? THREE.CustomToneMapping : THREE.ACESFilmicToneMapping;
      this.night = null;
    }
    this.frame();
    return s;
  }
  // The classic picture, exactly as before this option existed (?quality=off).
  off() {
    const V = this.view, R = V.renderer, sun = V.sun, w = this.was, sh = sun.shadow;
    this.on = false;
    this.id = "off";
    this.street.off();
    this.aim(null);
    if (this.post) (this.post.on = false), this.post.dispose();
    R.setPixelRatio(w.ratio), V.resize();
    Object.assign(sh.camera, w.cam), sh.camera.updateProjectionMatrix();
    (sh.bias = w.bias), (sh.normalBias = w.normalBias);
    if (sh.mapSize.x !== w.map) sh.mapSize.set(w.map, w.map), sh.map?.dispose(), (sh.map = null);
    sun.position.copy(w.pos), sun.target.position.set(0, 0, 0), sun.target.updateMatrixWorld();
    (R.toneMapping = w.tone), (R.toneMappingExposure = w.exposure);
  }
  // Each frame, before drawing: the shadow square follows what is drawn
  // (the drawn camera's centre, look-ahead included) in whole texels, so
  // edges never crawl; the grade follows day and night.
  frame() {
    if (!this.on) return;
    const V = this.view, s = this.settings, rig = V.cameraRig, f = rig.follow || { x: 0, z: 0 }, o = rig.drawOffset || { x: 0, z: 0 };
    const step = (s.shadowHalf * 2) / s.shadowMap, at = this.at.set(f.x + (o.x || 0), 0, f.z + (o.z || 0));
    const snap = (a) => Math.round(at.dot(a) / step) * step - at.dot(a);
    at.addScaledVector(this.right, snap(this.right)).addScaledVector(this.up, snap(this.up));
    V.sun.target.position.copy(at), V.sun.target.updateMatrixWorld(), V.sun.position.copy(at).addScaledVector(this.dir, 110);
    const night = V.tod === "night";
    if (this.night !== night) {
      this.night = night;
      // (Exposure stays the game's own for the time of day and weather;
      // the grade adds its own step on top, as in the test district.)
      if (this.post?.on) this.post.grade(night);
      // (C's look sets its own light: LOW then takes the grade's exposure
      // in each surface, as on C's page.)
      else if (this.street.parts) V.renderer.toneMappingExposure = GRADES[night ? "night" : "day"].exposure;
    }
  }
  // C's look on or off (the "거리 TEST" row); loaded the first time it is on.
  setStreet(on) {
    this.streetOn = !!on;
    this.applyStreet();
  }
  applyStreet() {
    if (!this.streetOn && !this.streetLoad) return;
    this.streetLoad ||= import("./street-look.js")
      .then(({ StreetLook }) => (this.street = new StreetLook(this.view)))
      .catch((error) => (console.warn("[CHASE CITY] street look", error), this.street));
    this.streetLoad.then((street) => (this.on && this.streetOn ? street.use(this.id) : street.off()));
  }
  // The sun's direction the shadow square is laid along (C's look has its
  // own sun; null: the game's).
  aim(dir) {
    this.dir = (dir ? dir.clone() : this.gameDir.clone()).normalize();
    this.right.set(this.dir.z, 0, -this.dir.x).normalize();
    this.up.crossVectors(this.dir, this.right);
  }
  // The look changed the light: grade again on the next frame.
  regrade() {
    this.night = null;
  }
  bytes() {
    return this.post?.on ? this.post.bytes() : { main: 0, edges: 0, bloom: 0 };
  }
}
