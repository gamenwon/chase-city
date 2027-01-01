// Look of the sculpted cars: what they reflect and their one material.
import { uncut } from "./atlas.js";
import * as THREE from "three";
import { WEAR, wearTexture, WEAR_VERTEX, WEAR_HEAD, WEAR_COLOR } from "./wear.js";
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// What the paint and glass mirror: a crisp bright horizon over a dark
// road, a deep sky and one long light overhead. High contrast, so the
// clear coat reads as gloss without washing the colour out. Rendered once.
export function glossEnvironment(renderer) {
  const scene = new THREE.Scene(), geo = new THREE.SphereGeometry(10, 48, 48);
  const p = geo.attributes.position, col = new Float32Array(p.count * 3), c = new THREE.Color();
  const zenith = new THREE.Color(0x3f6fb5), haze = new THREE.Color(0xfff1e2).multiplyScalar(1.15), road = new THREE.Color(0x17151c), far = new THREE.Color(0x3b3640);
  for (let i = 0; i < p.count; i++) {
    const h = p.getY(i) / 10;
    if (h >= 0) c.copy(haze).lerp(zenith, clamp(h * 2.4, 0, 1) ** 0.7);
    else c.copy(far).lerp(road, clamp(-h * 3, 0, 1));
    col.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  scene.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  const lamp = (x, y, z, w, h, k) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xfff8ee).multiplyScalar(k), side: THREE.DoubleSide }));
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    scene.add(m);
  };
  lamp(-3.4, 7.2, 0, 1.2, 9, 8);
  lamp(4.6, 6.2, 0, 0.7, 8, 5);
  const gen = new THREE.PMREMGenerator(renderer), tex = gen.fromScene(scene, 0).texture;
  gen.dispose();
  return tex;
}
// The one material of a sculpted car.
export function sculptMaterial(env, { intensity = 0.55 } = {}) {
  const m = new THREE.MeshPhysicalMaterial({ vertexColors: true, envMap: env, roughness: 1, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.02 });
  m.envMapIntensity = intensity;
  m.userData.env = intensity;
  m.onBeforeCompile = (s) => {
    s.uniforms.uWear = { value: wearTexture() };
    s.uniforms.uWearK = WEAR;
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec4 aSurf;\nvarying vec4 vSurf;\n" + WEAR_VERTEX.head)
      .replace("#include <begin_vertex>", "#include <begin_vertex>\n  vSurf = aSurf;\n" + WEAR_VERTEX.main);
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec4 vSurf;\n" + WEAR_HEAD)
      .replace("#include <color_fragment>", "#include <color_fragment>\n" + WEAR_COLOR)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = mix(vSurf.x, .92, max(wRust, wDull * .5));")
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor = vSurf.y * (1. - wRust);")
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n  totalEmissiveRadiance += vColor.rgb * vSurf.w;")
      .replace("#include <lights_physical_fragment>", "#include <lights_physical_fragment>\n  material.clearcoat = vSurf.z * (1. - max(wRust, wDull));");
  };
  m.customProgramCacheKey = () => "sculpt2";
  return m;
}
// Its window glass: smoked, see-through, mirroring the same surroundings.
export function glassMaterial(env, opacity = 0.5) {
  return new THREE.MeshStandardMaterial({ color: 0x15191a, envMap: env, envMapIntensity: 0.7, roughness: 0.14, metalness: 0, transparent: true, opacity, depthWrite: false });
}
// The same car without any light, for the LOW model's texture
// (src/dev/vehicle-studio.js): its plain colour, age included, or (gloss
// = 1) how glossy it is, as grey.
export function bakeMaterials(bounds) {
  const gloss = { value: 0 }, kit = { value: 0 }, car = sculptMaterial(null);
  const make = car.onBeforeCompile;
  car.onBeforeCompile = (s) => {
    make(s);
    // (Where on the car, for pieces with a place of their own too.)
    s.vertexShader = s.vertexShader.replace("vCarP = position;", "vCarP = position;\n#ifdef USE_INSTANCING\n  vCarP = (instanceMatrix * vec4(vCarP, 1.)).xyz;\n#endif\n  vCarP = (modelMatrix * vec4(vCarP, 1.)).xyz;");
    s.uniforms.uGloss = gloss, (s.uniforms.uKit = kit);
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform float uGloss;\nuniform float uKit;")
      .replace("#include <opaque_fragment>", `${uncut(bounds, "vCarP")}
  vec3 plain = diffuseColor.rgb * (1. + vSurf.w) * mix(1., .8, vSurf.y);
  float shine = clamp(vSurf.y * .75 + vSurf.z * .35 * (1. - vSurf.y) + vSurf.w, 0., .8) * (1. - max(wRust, wDull));
  gl_FragColor = vec4(uGloss > .5 ? vec3(shine) : plain, 1.);`)
      .replace("#include <colorspace_fragment>", "if (uGloss < .5) gl_FragColor = linearToOutputTexel(gl_FragColor);");
  };
  car.customProgramCacheKey = () => "sculptBake";
  // (Windows: what is inside, seen through dark glass; fully glossy.)
  const flat = (o, frag) => new THREE.ShaderMaterial({ ...o, uniforms: { uGloss: gloss, ...o.uniforms }, vertexShader: "varying vec2 vUv2; void main() { vUv2 = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }", fragmentShader: `uniform float uGloss; uniform sampler2D map; varying vec2 vUv2; void main() { ${frag} }` });
  const glass = flat({ transparent: true, depthWrite: false }, "gl_FragColor = uGloss > .5 ? vec4(1.) : vec4(.075, .085, .09, .62);");
  const beyond = flat({ side: THREE.BackSide }, "gl_FragColor = uGloss > .5 ? vec4(1.) : vec4(.2, .2, .215, 1.);");
  car.userData.panes = () => glass;
  return { car, glass, gloss, kit, beyond, plate: (map) => flat({ uniforms: { map: { value: map } } }, "gl_FragColor = uGloss > .5 ? vec4(vec3(.1), 1.) : linearToOutputTexel(texture2D(map, vUv2));") };
}
