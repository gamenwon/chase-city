// The picture's finishing: the city drawn in full brightness range, light
// that spills from what is really bright (bloom), then one last pass for
// exposure, film curve, colour grading and vignette. Wraps the renderer
// from outside; without it the game draws exactly as before.
import * as THREE from "three";

const VERT = "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }";
const pass = (frag, uniforms, extra) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: "varying vec2 vUv;\n" + frag, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...extra });
const u = (value) => ({ value });

export const GRADES = {
  // lift (shadows), gain (lights), saturation, contrast, vignette
  day: { lift: [-0.004, 0.0, 0.016], gain: [1.05, 1.0, 0.94], sat: 1.12, contrast: 1.07, vignette: 0.2, exposure: 1.06 },
  night: { lift: [0.004, 0.0, 0.022], gain: [1.02, 0.98, 1.06], sat: 1.16, contrast: 1.08, vignette: 0.32, exposure: 1.2 },
};
export class Post {
  constructor(renderer) {
    this.renderer = renderer;
    this.scene = new THREE.Scene();
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), null);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
    this.camera = new THREE.Camera();
    this.options = { samples: 4, bloom: 0.5, levels: 5, scale: 0.5, grade: true };
    this.bright = pass(`uniform sampler2D t; uniform vec2 px; uniform float knee;
vec3 tap(vec2 o) { vec3 c = min(texture2D(t, vUv + o * px).rgb, vec3(24.)); if (!(c.r + c.g + c.b < 80.)) c = vec3(0.); float l = max(c.r, max(c.g, c.b)); return c * smoothstep(knee, knee + 1.1, l) / (1. + l * .12); }
void main() { gl_FragColor = vec4((tap(vec2(-1., -1.)) + tap(vec2(1., -1.)) + tap(vec2(-1., 1.)) + tap(vec2(1., 1.))) * .25, 1.); }`, { t: u(null), px: u(new THREE.Vector2()), knee: u(1.05) });
    this.down = pass(`uniform sampler2D t; uniform vec2 px;
void main() { vec3 c = texture2D(t, vUv).rgb * 4.; for (int i = 0; i < 4; i++) c += texture2D(t, vUv + vec2(i < 2 ? -1. : 1., (i & 1) == 0 ? -1. : 1.) * px).rgb; gl_FragColor = vec4(c / 8., 1.); }`, { t: u(null), px: u(new THREE.Vector2()) });
    this.up = pass(`uniform sampler2D t; uniform vec2 px; uniform float k;
void main() { vec3 c = vec3(0.); for (int y = -1; y < 2; y++) for (int x = -1; x < 2; x++) c += texture2D(t, vUv + vec2(float(x), float(y)) * px).rgb * float((2 - abs(x)) * (2 - abs(y))); gl_FragColor = vec4(c / 16. * k, 1.); }`, { t: u(null), px: u(new THREE.Vector2()), k: u(1) }, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true });
    this.final = pass(`uniform sampler2D t, b; uniform float exposure, bloom, sat, contrast, vignette, graded; uniform vec3 lift, gain;
vec3 fit(vec3 v) { return (v * (v + .0245786) - .000090537) / (v * (.983729 * v + .4329510) + .238081); }
vec3 aces(vec3 c) {
  c = mat3(.59719, .076, .0284, .35458, .90834, .13383, .04823, .01566, .83777) * (c * exposure / .6);
  return clamp(mat3(1.60475, -.10208, -.00327, -.53108, 1.10813, -.07276, -.07367, -.00605, 1.07602) * fit(c), 0., 1.);
}
void main() {
  vec3 c = texture2D(t, vUv).rgb + texture2D(b, vUv).rgb * bloom;
  c = aces(c);
  c = mix(c * 12.92, 1.055 * pow(max(c, vec3(0.)), vec3(1. / 2.4)) - .055, step(.0031308, c));
  if (graded > .5) {
    c = c * gain + lift * (1. - c);
    float l = dot(c, vec3(.2126, .7152, .0722));
    c = mix(vec3(l), c, sat);
    c = mix(c, c * c * (3. - 2. * c), contrast - 1.);
    vec2 q = vUv - .5;
    c *= 1. - vignette * smoothstep(.18, .75, dot(q, q) * 1.6);
  }
  // (A grain finer than one step of colour, against bands in the dark.)
  c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) / 255.;
  gl_FragColor = vec4(c, 1.);
}`, { t: u(null), b: u(null), exposure: u(1), bloom: u(0.5), sat: u(1), contrast: u(1), vignette: u(0), graded: u(1), lift: u(new THREE.Vector3()), gain: u(new THREE.Vector3(1, 1, 1)) });
    this.black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
    this.black.needsUpdate = true;
    this.on = false;
  }
  configure(o) {
    Object.assign(this.options, o);
    this.key = "";
  }
  grade(night) {
    const g = GRADES[night ? "night" : "day"], q = this.final.uniforms;
    q.lift.value.set(...g.lift), q.gain.value.set(...g.gain);
    for (const k of ["sat", "contrast", "vignette"]) q[k].value = g[k];
    this.exposure = g.exposure;
  }
  size() {
    const s = this.renderer.getDrawingBufferSize(new THREE.Vector2()), o = this.options, key = [s.x, s.y, o.samples, o.levels, o.scale, o.bloom > 0].join();
    if (key === this.key) return;
    this.dispose();
    this.key = key;
    const make = (w, h, extra) => new THREE.WebGLRenderTarget(Math.max(1, Math.round(w)), Math.max(1, Math.round(h)), { type: THREE.HalfFloatType, depthBuffer: false, ...extra });
    this.main = make(s.x, s.y, { samples: o.samples, depthBuffer: true, stencilBuffer: true });
    this.chain = o.bloom > 0 ? Array.from({ length: o.levels }, (_, i) => make(s.x * o.scale * 0.5 ** i, s.y * o.scale * 0.5 ** i)) : [];
  }
  dispose() {
    this.main?.dispose();
    for (const t of this.chain || []) t.dispose();
    (this.main = null), (this.chain = []), (this.key = "");
  }
  draw(material, target) {
    this.quad.material = material;
    this.renderer.setRenderTarget(target);
    this.raw(this.scene, this.camera);
  }
  render(raw, scene, camera) {
    this.raw = raw, this.size();
    const r = this.renderer, clear = r.autoClear, shadows = r.shadowMap.autoUpdate, C = this.chain;
    r.setRenderTarget(this.main), raw(scene, camera);
    (r.autoClear = false), (r.shadowMap.autoUpdate = false);
    if (C.length) {
      this.bright.uniforms.t.value = this.main.texture, this.bright.uniforms.px.value.set(0.5 / C[0].width, 0.5 / C[0].height), this.draw(this.bright, C[0]);
      for (let i = 1; i < C.length; i++) this.down.uniforms.t.value = C[i - 1].texture, this.down.uniforms.px.value.set(1 / C[i - 1].width, 1 / C[i - 1].height), this.draw(this.down, C[i]);
      for (let i = C.length - 1; i > 0; i--) this.up.uniforms.t.value = C[i].texture, this.up.uniforms.px.value.set(1 / C[i].width, 1 / C[i].height), (this.up.uniforms.k.value = 0.85), this.draw(this.up, C[i - 1]);
    }
    const q = this.final.uniforms;
    (q.t.value = this.main.texture), (q.b.value = C[0]?.texture || this.black), (q.bloom.value = this.options.bloom / Math.max(1, C.length * 0.6)), (q.graded.value = this.options.grade ? 1 : 0);
    q.exposure.value = r.toneMappingExposure * (this.options.grade ? this.exposure : 1);
    this.draw(this.final, null);
    (r.autoClear = clear), (r.shadowMap.autoUpdate = shadows);
  }
  bytes() {
    if (!this.main) return 0;
    const px = (t) => t.width * t.height * 8;
    return px(this.main) * (1 + this.options.samples * 1.5) + this.chain.reduce((a, t) => a + px(t), 0);
  }
}
