// Age on the sculpted car: sun-bleached paint, road dirt, scratches, rust
// where cars really rust (arches, sills, shut lines, the bonnet's lip),
// tarnished chrome and dusty rubber. Drawn in the material from one small
// noise texture laid over the car in its own space, so it needs no UVs and
// no extra geometry.
import * as THREE from "three";

// 0 none, 1 as designed. Shared by every car drawn with the material.
export const WEAR = { value: 1 };

let texture = null;
// R soft blotches, G scratches, B fine speckle. Mirrored when repeated.
export function wearTexture(size = 512) {
  if (texture) return texture;
  let seed = 20;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const grid = Float32Array.from({ length: 65536 }, rnd);
  const noise = (x, y) => {
    const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
    const g = (p, q) => grid[((q & 255) << 8) | (p & 255)];
    return (g(i, j) * (1 - a) + g(i + 1, j) * a) * (1 - b) + (g(i, j + 1) * (1 - a) + g(i + 1, j + 1) * a) * b;
  };
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d", { willReadFrequently: true });
  g.fillStyle = "#000", g.fillRect(0, 0, size, size), (g.lineCap = "round");
  // Scratches: short, mostly level, a few long ones.
  for (let i = 0; i < 46; i++) {
    const x = rnd() * size, y = rnd() * size, l = (i % 7 ? 8 + rnd() * 26 : 50 + rnd() * 60), a = (rnd() - 0.5) * 0.9;
    g.strokeStyle = `rgba(255,255,255,${0.35 + rnd() * 0.65})`, g.lineWidth = 0.7 + rnd() * 1.3;
    g.beginPath(), g.moveTo(x, y), g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l), g.stroke();
  }
  const img = g.getImageData(0, 0, size, size), d = img.data;
  for (let y = 0, o = 0; y < size; y++) for (let x = 0; x < size; x++, o += 4) {
    const u = (x / size) * 5, v = (y / size) * 5;
    let n = 0;
    for (let k = 0, f = 1, a = 0.5; k < 5; k++, f *= 2.1, a *= 0.55) n += noise(u * f + k * 17, v * f + k * 31) * a;
    d[o + 1] = d[o], d[o] = Math.min(255, Math.max(0, (n - 0.27) * 480)), d[o + 2] = (noise(x / 2.3, y / 2.3) * 0.6 + noise(x / 7, y / 7) * 0.4) * 255, d[o + 3] = 255;
  }
  texture = new THREE.DataTexture(new Uint8Array(d.buffer.slice(0)), size, size, THREE.RGBAFormat);
  Object.assign(texture, { wrapS: THREE.MirroredRepeatWrapping, wrapT: THREE.MirroredRepeatWrapping, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 4, needsUpdate: true });
  return texture;
}

export const WEAR_VERTEX = { head: "attribute float aWear;\nvarying float vWear;\nvarying vec3 vCarP;\nvarying vec3 vCarN;", main: "vWear = aWear; vCarP = position; vCarN = normal;" };
export const WEAR_HEAD = /* glsl */ `
uniform sampler2D uWear;
uniform float uWearK;
varying float vWear;
varying vec3 vCarP;
varying vec3 vCarN;`;
// aWear: 1 paint (up to 1.4: so much less rust), 2 bright metal, 3 rubber and trim, 0 left alone.
export const WEAR_COLOR = /* glsl */ `
float wRust = 0., wDull = 0.;
if (vWear > .5 && uWearK > 0.) {
  vec3 P = vCarP, A = abs(vCarN);
  vec2 uv = A.x > A.y && A.x > A.z ? P.zy + vec2(sign(P.x) * .37, 0.) : A.y > A.z ? P.xz : P.xy + vec2(0., sign(P.z) * .21);
  vec3 w = texture2D(uWear, uv * .62).rgb;
  float big = texture2D(uWear, uv * .21 + .4).r;
  if (vWear < 1.5) {
    float up = smoothstep(.6, .95, vCarN.y), low = smoothstep(.95, .22, P.y);
    // Bleached, most of all on what faces the sun.
    float grey = dot(diffuseColor.rgb, vec3(.3, .59, .11));
    diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(grey), diffuseColor.rgb, .62) * 1.12 + .025, uWearK * (.22 + .4 * up) * smoothstep(.25, .8, big));
    // Road dirt from below, soot in the blotches.
    float dirt = uWearK * clamp(low * (.28 + .6 * big) + .3 * smoothstep(.42, .85, w.r * .6 + big * .4), 0., .72);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(.5, .4, .3), dirt);
    // Run-off below the belt line.
    float run = texture2D(uWear, vec2(uv.x * 1.9, uv.y * .1)).r * smoothstep(.6, .9, P.y) * step(P.y, .905) * step(A.y, .6);
    diffuseColor.rgb *= 1. - uWearK * .3 * smoothstep(.55, .85, run);
    // Where it rusts.
    float ra = min(length(P.yz - vec2(.295, -.9)), length(P.yz - vec2(.295, .86)));
    float m = .62 * smoothstep(.53, .39, ra) * step(.5, abs(P.x));
    m = max(m, .5 * smoothstep(.44, .24, P.y));
    m = max(m, .42 * smoothstep(.05, .0, min(abs(P.z + .455), abs(P.z - .272))) * step(P.y, .88) * step(.6, abs(P.x)));
    m = max(m, up * (.52 * smoothstep(-1.2, -1.47, P.z) + .4 * smoothstep(1.2, 1.44, P.z)) * step(P.y, 1.));
    m = max(m, .26 * smoothstep(.07, .0, abs(P.y - .93 + (big - .5) * .12)));
    m = max(m, .3 * smoothstep(2.08, 2.14, P.y) * smoothstep(.45, .6, abs(P.x)));
    m *= 2. - vWear;
    float n = w.r * .8 + big * .2 + (w.b - .5) * .16, edge = 1. - m * uWearK;
    float halo = smoothstep(edge - .16, edge + .02, n) * step(.01, m);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(.68, .5, .36), halo * .75);
    wRust = smoothstep(edge, edge + .05, n) * step(.01, m);
    vec3 rust = mix(vec3(.085, .028, .012), vec3(.32, .115, .03), w.b * .7 + big * .3);
    diffuseColor.rgb = mix(diffuseColor.rgb, rust, wRust * .92);
    // Scratches: down to pale primer, or dark.
    float s = w.g * uWearK * (1. - wRust);
    diffuseColor.rgb = mix(diffuseColor.rgb, big > .5 ? vec3(.16, .1, .05) : vec3(.72, .6, .4), s * .75);
    wDull = clamp(dirt * .7 + s * .4 + .25 * uWearK * big, 0., 1.);
  } else if (vWear < 2.5) {
    // Tarnish, pitting.
    float t = uWearK * smoothstep(.35, .8, w.r);
    diffuseColor.rgb *= mix(vec3(1.), vec3(.72, .66, .56), t);
    wRust = uWearK * smoothstep(.7, .8, w.r * .75 + w.b * .3) * .75;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.2, .075, .025), wRust);
    wDull = .3 * uWearK + .3 * t;
  } else {
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.13, .105, .078), uWearK * (.16 + .34 * smoothstep(.35, .85, w.r)));
    wDull = .4 * uWearK;
  }
}`;
