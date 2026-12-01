// CHASE CITY hip-hop BGM (test set, three tracks). Original music written
// and synthesized entirely in this file: no samples, no recordings, no
// external or third-party material. A track is rendered once into a
// stereo buffer (in a Web Worker in the game: hiphop-worker.js) and then
// looped sample-exactly by an AudioBufferSourceNode, so playing it costs
// no more than the existing BGM file. The render is deterministic (the
// same samples every time) and the loop is seamless: whatever rings past
// the loop's end (reverb, echoes, decays) is folded back onto its start.
//
//   A  "Corner Store"  old-school boom bap   96 BPM, D minor, swung 16ths;
//                      heavy kick and snare, finger bass, electric piano,
//                      a plucked guitar answering, light vinyl crackle
//   B  "Lowrider Run"  West Coast            98 BPM, E dorian; claps,
//                      gliding synth bass, a portamento lead melody,
//                      electric piano, shaker
//   C  "Code Red"      aggressive chase      106 BPM, C# minor; hard
//                      layered snare, distorted 808 bass with glides, dark
//                      piano ostinato, string pad, brass stabs, hat rolls
//
// Each is 32 bars in sections (groove, hook, break, groove with answers,
// turnaround), with fills every 4 bars and melodies built from motifs
// that vary from bar to bar, so the loop does not drone.

export const HIPHOP = Object.freeze({
  A: Object.freeze({ id: "A", name: "Corner Store", style: "Old-School Boom Bap", bpm: 96, bars: 32 }),
  B: Object.freeze({ id: "B", name: "Lowrider Run", style: "West Coast Hip-Hop", bpm: 98, bars: 32 }),
  C: Object.freeze({ id: "C", name: "Code Red", style: "Aggressive Chase Hip-Hop", bpm: 106, bars: 32 }),
});
export const HIPHOP_RATE = 32000; // render rate (the context resamples)

const TAU = Math.PI * 2;
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

// opts.only: render just these instrument families (balance checks).
export function renderHipHop(id, SR = HIPHOP_RATE, opts = {}) {
  const skip = (fam) => opts.only && !opts.only.includes(fam);
  const T = HIPHOP[id];
  if (!T) throw new Error(`no track ${id}`);
  const BEAT = 60 / T.bpm, STEP = BEAT / 4, BAR = BEAT * 4;
  const LOOP = T.bars * BAR, TAIL = 3;
  const LOOPN = Math.round(LOOP * SR), N = LOOPN + Math.round(TAIL * SR);
  const L = new Float32Array(N), R = new Float32Array(N);
  const rev = new Float32Array(N); // reverb send (mono in)
  const echo = new Float32Array(N); // tempo echo send (mono in)

  // Seeded randomness (a different seed per track; fixed: same song).
  let seed = { A: 19790311, B: 19920414, C: 20261201 }[id];
  const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const NOISE = new Float32Array(SR);
  for (let i = 0; i < NOISE.length; i++) NOISE[i] = rnd() * 2 - 1;
  const noiseAt = (k) => NOISE[k % NOISE.length];

  const panL = (p) => Math.cos(((p + 1) * Math.PI) / 4) * 1.414;
  const panR = (p) => Math.sin(((p + 1) * Math.PI) / 4) * 1.414;
  // Swing: every second 16th is late.
  const SWING = { A: 0.6, B: 0.55, C: 0.52 }[id];
  const tOf = (bar, step) => bar * BAR + Math.floor(step / 2) * 2 * STEP + (step % 2 ? SWING * 2 * STEP : 0) + (step - Math.floor(step)) * STEP;
  const iOf = (t) => Math.round(t * SR);

  // A two-pole state-variable filter (trapezoidal, stable at any cutoff
  // and for sweeps). q: damping (2 = no resonance, small = resonant).
  // mode 0 low-pass, 1 band-pass, 2 high-pass.
  const svf = () => {
    let ic1 = 0, ic2 = 0, lastF = -1, lastQ = -1, a1 = 0, a2 = 0, a3 = 0;
    return (x, fc, q, mode) => {
      // (Coefficients only when the cutoff moves by more than 1 %.)
      if (Math.abs(fc - lastF) > lastF * 0.01 || q !== lastQ) {
        const g = Math.tan((Math.PI * clamp(fc, 20, SR * 0.45)) / SR);
        a1 = 1 / (1 + g * (g + q));
        a2 = g * a1;
        a3 = g * a2;
        lastF = fc;
        lastQ = q;
      }
      const v3 = x - ic2, v1 = a1 * ic1 + a2 * v3, v2 = ic2 + a2 * ic1 + a3 * v3;
      ic1 = 2 * v1 - ic1;
      ic2 = 2 * v2 - ic2;
      return mode === 0 ? v2 : mode === 1 ? v1 : x - q * v1 - v2;
    };
  };

  // Rendered hits and notes are kept and reused (a sampler's round robin:
  // a few variants each, so repeats do not sound machine-gunned), which
  // keeps the whole render quick on a phone.
  const cache = new Map();
  function voice(key, n, fill) {
    let b = cache.get(key);
    if (!b) {
      b = new Float32Array(n);
      fill(b);
      cache.set(key, b);
    }
    return b;
  }
  function mix(b, i0, gl, gr, sRev = 0, sEcho = 0) {
    const n = Math.min(b.length, N - i0);
    for (let k = 0; k < n; k++) {
      const v = b[k], i = i0 + k;
      L[i] += v * gl;
      R[i] += v * gr;
      if (sRev) rev[i] += v * sRev;
      if (sEcho) echo[i] += v * sEcho;
    }
  }
  let rr = 0; // round-robin counter

  // ---------------------------------------------------------------- drums --
  function kick(t, vel, p) {
    if (skip("kick")) return;
    const n = Math.round(p.len * SR), var_ = rr++ % 2;
    const b = voice(`k${var_}`, n, (b) => {
      let ph = 0;
      for (let k = 0; k < n; k++) {
        const tt = k / SR;
        const f = p.f1 + (p.f0 - p.f1) * Math.exp(-tt * p.sweep);
        ph += f / SR;
        const env = Math.exp(-tt / p.decay) * (k < 40 ? k / 40 : 1);
        const click = noiseAt(k + var_ * 7919) * Math.exp(-tt * 420) * p.click;
        b[k] = Math.tanh((Math.sin(TAU * ph) * env + click) * p.drive) * p.gain;
      }
    });
    mix(b, iOf(t), vel, vel);
  }
  function snare(t, vel, p) {
    if (skip("snare")) return;
    const n = Math.round(p.len * SR), var_ = rr++ % 3;
    // (Soft ghost notes are their own, darker hit.)
    const soft = vel < 0.5;
    const b = voice(`s${var_}${soft}`, n, (b) => {
      const f = svf();
      for (let k = 0; k < n; k++) {
        const tt = k / SR;
        const body = (Math.sin(TAU * p.tone * tt) + 0.5 * Math.sin(TAU * p.tone * 1.78 * tt)) * Math.exp(-tt * p.bodyDecay) * p.body;
        const nz = f(noiseAt(k * 3 + var_ * 4001), soft ? p.nf * 0.7 : p.nf, 0.9, 1) * Math.exp(-tt / p.noiseDecay) * p.noise;
        let clap = 0;
        if (p.clap) {
          // Three quick hand claps, then the tail.
          const e = tt < 0.03 ? Math.exp(-((tt % 0.01) * 380)) : Math.exp(-(tt - 0.03) * 22);
          clap = noiseAt(k * 7 + var_ * 3001 + 99) * e * p.clap;
        }
        b[k] = Math.tanh((body + nz + clap) * 1.6) * p.gain;
      }
    });
    mix(b, iOf(t), vel * 0.95, vel, vel * p.rev);
  }
  function hat(t, vel, open, pan, p) {
    if (skip("hat")) return;
    const dec = open ? p.open : p.closed, n = Math.round(Math.min(open ? 0.6 : 0.12, dec * 7) * SR), var_ = rr++ % 4;
    const b = voice(`h${open}${var_}`, n, (b) => {
      const f = svf();
      for (let k = 0; k < n; k++) {
        const tt = k / SR;
        // Noise with a metallic edge (two detuned squares), high-passed.
        const metal = (Math.sin(TAU * 540 * tt * 7.3) > 0 ? 0.3 : -0.3) + (Math.sin(TAU * 800 * tt * 6.1) > 0 ? 0.2 : -0.2);
        b[k] = f(noiseAt(k * 5 + var_ * 6007) + metal * p.metal, p.hp, 1.2, 2) * Math.exp(-tt / dec) * (k < 16 ? k / 16 : 1) * p.gain;
      }
    });
    mix(b, iOf(t), vel * panL(pan), vel * panR(pan), vel * 0.08);
  }
  const shf = svf();
  function shaker(t, vel) {
    if (skip("hat")) return;
    const i0 = iOf(t), n = Math.round(0.09 * SR);
    for (let k = 0; k < n; k++) {
      const tt = k / SR;
      const env = Math.min(1, tt / 0.018) * Math.exp(-tt * 40);
      const v = shf(noiseAt(k * 11 + i0), 6200, 1.5, 1) * env * vel * 0.4;
      const i = i0 + k;
      if (i >= N) break;
      L[i] += v * 0.6;
      R[i] += v * 1.3;
    }
  }

  // ----------------------------------------------------------------- bass --
  // style: "finger" (round electric bass), "moog" (gliding synth bass),
  // "808" (sub with glides, driven so it carries on phone speakers).
  const bsf = svf();
  let lastBass = null;
  function bass(t, dur, midi, vel, style, glide = false) {
    if (skip("bass")) return;
    const i0 = iOf(t), rel = 0.05, n = Math.round((dur + rel) * SR);
    const f1 = mtof(midi), f0 = glide && lastBass ? mtof(lastBass) : f1;
    lastBass = midi;
    let ph = 0;
    for (let k = 0; k < n; k++) {
      const tt = k / SR;
      const gl = style === "808" ? 0.09 : 0.06;
      let f = glide ? f1 + (f0 - f1) * Math.exp(-tt / gl * 3) : f1;
      if (style === "808") f *= 1 + 0.5 * Math.exp(-tt * 60); // the knock
      ph += f / SR;
      const off = tt > dur ? Math.exp(-(tt - dur) / (rel / 3)) : 1;
      let v;
      if (style === "finger") {
        const env = Math.min(1, tt / 0.004) * (0.55 + 0.45 * Math.exp(-tt * 7)) * Math.exp(-tt * 0.9);
        const s = Math.sin(TAU * ph), s2 = Math.sin(TAU * 2 * ph), s3 = Math.sin(TAU * 3 * ph);
        v = Math.tanh((s + 0.35 * s2 * Math.exp(-tt * 5) + 0.15 * s3 * Math.exp(-tt * 9)) * 1.4) * env;
        v += noiseAt(k + i0) * Math.exp(-tt * 300) * 0.08;
      } else if (style === "moog") {
        const env = Math.min(1, tt / 0.006) * (0.7 + 0.3 * Math.exp(-tt * 4));
        const saw = 2 * (ph % 1) - 1;
        const fc = 260 + 1300 * Math.exp(-tt * 9) * vel;
        v = (bsf(saw, fc, 0.35, 0) * 1.3 + Math.sin(TAU * ph) * 0.7) * env;
        v = Math.tanh(v * 1.2);
      } else {
        const env = Math.min(1, tt / 0.003) * (0.75 + 0.25 * Math.exp(-tt * 3)) * Math.exp(-tt * 0.35);
        v = Math.tanh(Math.sin(TAU * ph) * 2.6) * env; // the drive adds harmonics
      }
      v *= off * vel * 0.62;
      const i = i0 + k;
      if (i >= N) break;
      L[i] += v;
      R[i] += v;
    }
  }

  // ---------------------------------------------------------------- keys --
  // Electric piano (two-operator FM: a warm tine), each note on its own
  // side of the stereo field.
  function ep(t, dur, midi, vel, pan = 0) {
    if (skip("keys")) return;
    const f = mtof(midi), rel = 0.25, n = Math.round((dur + rel) * SR);
    const b = voice(`e${midi}|${n}`, n, (b) => {
      for (let k = 0; k < n; k++) {
        const tt = k / SR;
        const I = 1.5 * Math.exp(-tt * 4) + 0.25;
        const m = Math.sin(TAU * f * tt) * I;
        const tine = Math.sin(TAU * f * 7.02 * tt) * 0.06 * Math.exp(-tt * 16);
        const env = Math.min(1, tt / 0.003) * Math.exp(-tt * 0.9) * (tt > dur ? Math.exp(-(tt - dur) / (rel / 3)) : 1);
        b[k] = (Math.sin(TAU * f * tt + m) + tine) * env * (id === "A" ? 0.22 : 0.25);
      }
    });
    const p = pan + (midi % 2 ? 0.3 : -0.3);
    mix(b, iOf(t), vel * panL(p), vel * panR(p), vel * 0.18);
  }
  // Plucked guitar (Karplus-Strong): muted funk picking or a ringing lick.
  function pluck(t, dur, midi, vel, pan = 0.35, damp = 0.995) {
    if (skip("lead")) return;
    const i0 = iOf(t), period = Math.max(2, Math.round(SR / mtof(midi))), n = Math.round((dur + 0.08) * SR);
    const buf = new Float32Array(period);
    for (let k = 0; k < period; k++) buf[k] = noiseAt(i0 + k * 13) * 0.8;
    let prev = 0, idx = 0;
    for (let k = 0; k < n; k++) {
      const tt = k / SR;
      const y = buf[idx];
      const nx = (y + prev) * 0.5 * damp;
      prev = y;
      buf[idx] = nx;
      idx = (idx + 1) % period;
      const off = tt > dur ? Math.exp(-(tt - dur) / 0.025) : 1;
      const v = y * off * vel * 0.95;
      const i = i0 + k;
      if (i >= N) break;
      L[i] += v * panL(pan);
      R[i] += v * panR(pan);
      rev[i] += v * 0.2;
      echo[i] += v * 0.12;
    }
  }
  // Portamento lead (the West Coast "whistle"): a soft sine-led tone,
  // gliding in from the previous note, vibrato once it settles.
  let lastLead = null;
  function lead(t, dur, midi, vel, glide = true) {
    if (skip("lead")) return;
    const i0 = iOf(t), rel = 0.09, n = Math.round((dur + rel) * SR);
    const f1 = mtof(midi), f0 = glide && lastLead ? mtof(lastLead) : f1 * 0.97;
    lastLead = midi;
    let ph = 0;
    for (let k = 0; k < n; k++) {
      const tt = k / SR;
      const vib = tt > 0.16 ? 0.012 * Math.sin(TAU * 5.4 * tt) * Math.min(1, (tt - 0.16) / 0.2) : 0;
      const f = (f1 + (f0 - f1) * Math.exp(-tt / 0.035)) * (1 + vib);
      ph += f / SR;
      const s = Math.sin(TAU * ph) + 0.18 * Math.sin(TAU * 2 * ph) + 0.08 * Math.sin(TAU * 3 * ph);
      const env = Math.min(1, tt / 0.02) * (tt > dur ? Math.exp(-(tt - dur) / (rel / 3)) : 1);
      const v = s * env * vel * 0.22;
      const i = i0 + k;
      if (i >= N) break;
      L[i] += v * 0.9;
      R[i] += v * 1.1;
      rev[i] += v * 0.22;
      echo[i] += v * 0.3;
    }
  }
  // String pad (two detuned saws a note, low-passed, slow attack).
  const padF = [svf(), svf()];
  function pad(t, dur, notes, vel) {
    if (skip("keys")) return;
    const i0 = iOf(t), rel = 0.5, n = Math.round((dur + rel) * SR);
    const ph = new Float64Array(notes.length * 2), fr = [];
    for (const m of notes) fr.push(mtof(m) * 0.997, mtof(m) * 1.004);
    for (let k = 0; k < n; k++) {
      const tt = k / SR;
      let a = 0, b = 0;
      for (let j = 0; j < fr.length; j++) {
        ph[j] = (ph[j] + fr[j] / SR) % 1;
        if (j % 2) b += 2 * ph[j] - 1;
        else a += 2 * ph[j] - 1;
      }
      const env = Math.min(1, tt / 0.35) * (tt > dur ? Math.exp(-(tt - dur) / (rel / 3)) : 1);
      const fc = 900 + 500 * Math.sin(TAU * 0.25 * tt);
      const vl = padF[0](a, fc, 0.6, 0) * env * vel * 0.075, vr = padF[1](b, fc, 0.6, 0) * env * vel * 0.075;
      const i = i0 + k;
      if (i >= N) break;
      L[i] += vl;
      R[i] += vr;
      rev[i] += (vl + vr) * 0.3;
    }
  }
  // Brass stab (saws through a closing filter).
  const stF = svf();
  function stab(t, notes, vel) {
    if (skip("lead")) return;
    const i0 = iOf(t), n = Math.round(0.32 * SR);
    const ph = new Float64Array(notes.length), fr = notes.map(mtof);
    for (let k = 0; k < n; k++) {
      const tt = k / SR;
      let s = 0;
      for (let j = 0; j < fr.length; j++) {
        ph[j] = (ph[j] + fr[j] * (1 + 0.003 * j) / SR) % 1;
        s += 2 * ph[j] - 1;
      }
      const env = Math.min(1, tt / 0.012) * Math.exp(-tt * 9);
      const v = stF(s, 400 + 2600 * Math.exp(-tt * 14), 0.5, 0) * env * vel * 0.22;
      const i = i0 + k;
      if (i >= N) break;
      L[i] += v * 1.1;
      R[i] += v * 0.9;
      rev[i] += v * 0.25;
    }
  }
  // Dark piano (FM, a harder attack than the electric piano).
  function piano(t, dur, midi, vel, pan = -0.2) {
    if (skip("keys")) return;
    const f = mtof(midi), rel = 0.2, n = Math.round((dur + rel) * SR);
    const b = voice(`p${midi}|${n}`, n, (b) => {
      for (let k = 0; k < n; k++) {
        const tt = k / SR;
        const m = Math.sin(TAU * f * 2 * tt) * (2.2 * Math.exp(-tt * 9) + 0.3);
        const env = Math.min(1, tt / 0.002) * Math.exp(-tt * 1.6) * (tt > dur ? Math.exp(-(tt - dur) / (rel / 3)) : 1);
        b[k] = Math.sin(TAU * f * tt + m) * env * 0.24;
      }
    });
    mix(b, iOf(t), vel * panL(pan), vel * panR(pan), vel * 0.25, vel * 0.12);
  }
  // Vinyl crackle and hiss (track A, very low).
  function vinyl() {
    if (skip("fx")) return;
    for (let i = 0; i < LOOPN; i++) {
      const h = noiseAt(i * 17) * 0.0025;
      L[i] += h;
      R[i] += h;
    }
    const pops = Math.round(LOOP * 9);
    for (let k = 0; k < pops; k++) {
      const i0 = Math.floor(rnd() * LOOPN), a = (rnd() * 0.5 + 0.2) * 0.05;
      for (let j = 0; j < 24; j++) {
        const v = noiseAt(i0 + j * 31) * a * Math.exp(-j / 4);
        L[i0 + j] += v;
        R[i0 + j] += v * 0.8;
      }
    }
  }

  // ------------------------------------------------------------- melody --
  // A phrase for one bar from a rhythm template, walking the scale from a
  // chord tone and landing on one: motifs repeat with changes, so the line
  // is catchy without looping one bar.
  function phrase(scale, chord, rhythm, start, lift = 0) {
    const idx = (m) => {
      let best = 0;
      for (let j = 0; j < scale.length; j++) if (Math.abs(scale[j] - m) < Math.abs(scale[best] - m)) best = j;
      return best;
    };
    let j = idx(start + lift);
    const notes = [];
    rhythm.forEach(([step, len], k) => {
      if (k > 0) {
        const r = rnd();
        j += r < 0.35 ? 1 : r < 0.65 ? -1 : r < 0.8 ? 2 : r < 0.92 ? -2 : 0;
      }
      j = clamp(j, 0, scale.length - 1);
      let m = scale[j];
      // The last note lands on a chord tone.
      if (k === rhythm.length - 1) {
        let bestM = m, bd = 99;
        for (const c of chord) for (const o of [-12, 0, 12]) if (Math.abs(c + o - m) < bd) (bd = Math.abs(c + o - m)), (bestM = c + o);
        m = bestM;
      }
      notes.push({ step, len, midi: m });
    });
    return notes;
  }

  // ------------------------------------------------------------ the songs --
  const sec = (bar) => (bar < 8 ? "main" : bar < 16 ? "hook" : bar < 20 ? "break" : bar < 28 ? "main2" : "turn");
  if (id === "A") songA();
  else if (id === "B") songB();
  else songC();

  function songA() {
    // D minor: Dm9 | Gm9 | Bbmaj7 | A7(#9)
    const CH = [
      { root: 38, ep: [53, 57, 60, 64], tones: [62, 65, 69, 72] },
      { root: 43, ep: [53, 57, 58, 62], tones: [67, 70, 74, 65] },
      { root: 34, ep: [53, 57, 58, 62], tones: [70, 74, 65, 69] },
      { root: 33, ep: [55, 60, 61, 67], tones: [69, 73, 67, 72] },
    ];
    const SC = [50, 53, 55, 57, 60, 62, 65, 67, 69, 72, 74, 77];
    const K = { f0: 155, f1: 47, sweep: 28, decay: 0.24, click: 0.5, drive: 1.6, gain: 0.9, len: 0.5 };
    const S = { tone: 190, body: 0.7, bodyDecay: 22, nf: 1900, noise: 1.1, noiseDecay: 0.14, clap: 0, gain: 1.2, rev: 0.22, len: 0.4 };
    const H = { closed: 0.035, open: 0.22, hp: 7200, metal: 0.4, gain: 0.85 };
    const KICKS = [[0, 1], [7, 0.75], [10, 0.95]];
    const KICKS2 = [[0, 1], [3, 0.6], [10, 0.95], [14, 0.7]];
    const BASS = [
      [[0, 0, 3, 1], [3, 0, 1, 0.6], [7, 12, 2, 0.8], [10, 0, 3, 0.95], [14, 7, 2, 0.7]],
      [[0, 0, 2, 1], [3, 12, 1, 0.65], [6, 10, 1, 0.6], [7, 7, 2, 0.8], [10, 0, 2, 0.95], [13, 3, 1, 0.6], [14, 5, 2, 0.75]],
    ];
    const RHY = [
      [[2, 1], [3, 1], [6, 2], [10, 3]],
      [[0, 2], [4, 1], [6, 1], [8, 4]],
      [[1, 1], [2, 1], [4, 2], [7, 1], [10, 4]],
      [[0, 1], [3, 2], [6, 2], [9, 1], [11, 3]],
    ];
    let motif = null;
    for (let bar = 0; bar < T.bars; bar++) {
      const s = sec(bar), c = CH[bar % 4], fill = bar % 4 === 3, last = bar === T.bars - 1;
      // Drums.
      if (s !== "break" || bar % 2 === 0) for (const [st, v] of (s === "main2" && bar % 2 ? KICKS2 : KICKS)) kick(tOf(bar, st), v, K);
      if (s === "break") kick(tOf(bar, 0), 1, K);
      for (const st of [4, 12]) snare(tOf(bar, st), 1, S);
      if (s !== "break") {
        snare(tOf(bar, 15), 0.22, S); // ghost
        if (bar % 2) snare(tOf(bar, 9), 0.18, S);
        for (let st = 0; st < 16; st += 2) hat(tOf(bar, st), st % 4 === 2 ? 0.9 : 0.55, false, 0.25, H);
        if (s === "main2" || s === "hook") hat(tOf(bar, 14), 0.5, bar % 2 === 1, -0.2, H);
      } else for (let st = 0; st < 16; st += 4) hat(tOf(bar, st + 2), 0.45, false, 0.25, H);
      if (fill) {
        snare(tOf(bar, 13), 0.45, S);
        snare(tOf(bar, 14), 0.6, S);
        if (last) snare(tOf(bar, 15), 0.75, S);
        else kick(tOf(bar, 15), 0.6, K);
      }
      // Bass.
      const pat = BASS[s === "hook" || s === "turn" ? 1 : (bar >> 1) % 2];
      // (The break: one long root a bar and a pickup, the groove drops out.)
      if (s === "break") {
        bass(tOf(bar, 0), BEAT * 2.5, c.root, 0.8, "finger");
        if (bar % 2) bass(tOf(bar, 14), STEP * 1.8, c.root + 10, 0.7, "finger");
      } else for (const [st, off, len, v] of pat) bass(tOf(bar, st), len * STEP * 0.95, c.root + off, v, "finger");
      // Electric piano comping: a held chord, a push on the "and" of 2.
      const v0 = s === "break" ? 0.8 : 0.65;
      for (const m of c.ep) ep(tOf(bar, 0), BEAT * 1.4, m, v0, -0.25);
      if (s !== "break") for (const m of c.ep) ep(tOf(bar, 6), BEAT * 0.7, m, 0.5, -0.25);
      if (s === "main2" || s === "turn") for (const m of c.ep) ep(tOf(bar, 11), BEAT * 0.5, m + 12, 0.32, 0.3);
      // Guitar: muted chops in the grooves, licks (call and answer) in
      // the hook, the second groove and the turnaround.
      if (s === "main" && bar % 2) for (const st of [2, 3, 10]) pluck(tOf(bar, st), STEP * 0.6, c.tones[0], 0.5, 0.45, 0.97);
      if (s === "hook" || s === "main2" || s === "turn") {
        const q = bar % 2 === 0;
        if (q || !motif) motif = phrase(SC, c.tones, RHY[(bar >> 1) % RHY.length], c.tones[0], s === "turn" ? 5 : 0);
        const line = q ? motif : phrase(SC, c.tones, RHY[(bar + 1) % RHY.length], motif.at(-1).midi, -2);
        if (s !== "main2" || !q) for (const nt of line) pluck(tOf(bar, nt.step), nt.len * STEP, nt.midi, 0.75, 0.35);
      }
    }
    vinyl();
  }

  function songB() {
    // E dorian: Em9 | A13 | Em9 | Cmaj9 B7
    const CH = [
      { root: 40, ep: [55, 59, 62, 66], tones: [67, 71, 74, 78], b2: null },
      { root: 45, ep: [55, 61, 66, 67], tones: [73, 76, 78, 69], b2: null },
      { root: 40, ep: [55, 59, 62, 66], tones: [67, 71, 74, 78], b2: null },
      { root: 36, ep: [55, 59, 62, 64], tones: [71, 76, 79, 74], b2: { root: 35, ep: [54, 57, 63, 67] } },
    ];
    const SC = [59, 62, 64, 66, 67, 69, 71, 73, 74, 76, 78, 79, 81];
    const K = { f0: 130, f1: 44, sweep: 22, decay: 0.32, click: 0.25, drive: 1.3, gain: 0.85, len: 0.6 };
    const S = { tone: 210, body: 0.35, bodyDecay: 26, nf: 1500, noise: 0.6, noiseDecay: 0.1, clap: 1.0, gain: 1.0, rev: 0.3, len: 0.45 };
    const H = { closed: 0.03, open: 0.25, hp: 7800, metal: 0.25, gain: 0.75 };
    const KICKS = [[0, 1], [3, 0.7], [8, 0.9], [11, 0.75]];
    const BASS = [
      [[0, 0, 3, 1, 0], [3, 12, 1, 0.7, 1], [4, 10, 2, 0.75, 1], [7, 7, 1, 0.7, 0], [8, 0, 3, 0.95, 0], [11, 3, 2, 0.75, 1], [14, 5, 2, 0.8, 1]],
      [[0, 0, 2, 1, 0], [2, 0, 1, 0.6, 0], [3, 7, 2, 0.75, 1], [6, 10, 1, 0.7, 1], [8, 12, 2, 0.9, 1], [10, 7, 2, 0.8, 1], [12, 5, 1, 0.7, 1], [14, 3, 2, 0.8, 1]],
    ];
    const RHY = [
      [[0, 3], [4, 2], [6, 2], [8, 6]],
      [[2, 2], [4, 1], [5, 1], [6, 4], [12, 3]],
      [[0, 2], [3, 3], [8, 2], [10, 2], [12, 4]],
      [[0, 6], [8, 2], [10, 1], [11, 1], [12, 4]],
    ];
    let motif = null;
    for (let bar = 0; bar < T.bars; bar++) {
      const s = sec(bar), c = CH[bar % 4], fill = bar % 4 === 3;
      if (s !== "break") for (const [st, v] of KICKS) kick(tOf(bar, st), v, K);
      else kick(tOf(bar, 0), 1, K);
      for (const st of [4, 12]) snare(tOf(bar, st), 1, S);
      for (let st = 0; st < 16; st++) {
        if (s === "break" && st % 4 !== 2) continue;
        hat(tOf(bar, st), st % 4 === 2 ? 0.85 : st % 2 ? 0.35 : 0.55, false, 0.3, H);
      }
      if (s !== "break") for (const st of [2, 6, 10, 14]) shaker(tOf(bar, st), 0.8);
      if (s === "hook" || s === "main2") hat(tOf(bar, 6), 0.45, true, -0.3, H);
      if (fill) {
        snare(tOf(bar, 14), 0.5, S);
        snare(tOf(bar, 15), 0.65, S);
      }
      // Gliding bass (half the bar on the second chord in bar 4).
      const pat = BASS[s === "hook" || s === "turn" ? 1 : (bar >> 1) % 2];
      for (const [st, off, len, v, gl] of pat) {
        const cc = c.b2 && st >= 8 ? c.b2 : c;
        bass(tOf(bar, st), len * STEP * 0.92, cc.root + off, v, "moog", !!gl);
      }
      // Electric piano: on beat 1, an answer on the "and" of 3.
      for (const m of c.ep) ep(tOf(bar, 0), BEAT * 1.6, m, 0.6, 0.2);
      const c2 = c.b2 || c;
      if (s !== "break") for (const m of c2.ep) ep(tOf(bar, c.b2 ? 8 : 10), BEAT * 0.9, m, 0.45, 0.2);
      // The lead: the hook, answered in the second groove, a higher
      // variation in the turnaround; the break leaves it out.
      if (s === "hook" || s === "main2" || s === "turn") {
        const q = bar % 2 === 0;
        if (q || !motif) motif = phrase(SC, c.tones, RHY[(bar >> 1) % RHY.length], c.tones[0], s === "turn" ? 7 : 0);
        const line = q ? motif : phrase(SC, c.tones, RHY[(bar + 2) % RHY.length], motif.at(-1).midi, 2);
        if (s !== "main2" || !q) for (const nt of line) lead(tOf(bar, nt.step), nt.len * STEP * 0.95, nt.midi, 0.85);
      }
      if (s === "main" && bar % 4 === 1) for (const st of [3, 11]) pluck(tOf(bar, st), STEP * 0.5, c.tones[1] - 12, 0.5, -0.4, 0.97);
    }
  }

  function songC() {
    // C# minor: C#m | A | D (the flat second) | G#7
    const CH = [
      { root: 37, pad: [61, 64, 68], stab: [61, 64, 68, 73], tones: [61, 64, 68] },
      { root: 33, pad: [61, 64, 69], stab: [57, 61, 64, 69], tones: [61, 64, 69] },
      { root: 38, pad: [62, 66, 69], stab: [62, 66, 69, 74], tones: [62, 66, 69] },
      { root: 32, pad: [60, 63, 68], stab: [56, 60, 63, 66], tones: [60, 63, 68] },
    ];
    const K = { f0: 170, f1: 50, sweep: 34, decay: 0.2, click: 0.7, drive: 2.2, gain: 0.95, len: 0.45 };
    const S = { tone: 200, body: 0.8, bodyDecay: 18, nf: 2300, noise: 1.3, noiseDecay: 0.16, clap: 0.8, gain: 1.3, rev: 0.25, len: 0.45 };
    const H = { closed: 0.025, open: 0.2, hp: 8000, metal: 0.5, gain: 0.95 };
    const KICKS = [[0, 1], [6, 0.8], [8, 0.9], [11, 0.75], [14, 0.6]];
    // 808 line (step, offset, length, velocity, glide).
    const B808 = [
      [[0, 0, 5, 1, 0], [6, 0, 2, 0.85, 0], [8, 0, 3, 0.95, 0], [11, 12, 2, 0.8, 1], [14, 0, 2, 0.75, 1]],
      [[0, 0, 4, 1, 0], [6, 7, 2, 0.85, 1], [8, 0, 3, 0.95, 1], [11, 3, 2, 0.8, 1], [13, 5, 1, 0.7, 1], [14, 12, 2, 0.8, 1]],
    ];
    // The piano ostinato: a dark eighth-note figure over each chord.
    const OST = [[0, 0], [2, 7], [4, 12], [6, 7], [8, 3], [10, 7], [12, 12], [14, 15]];
    for (let bar = 0; bar < T.bars; bar++) {
      const s = sec(bar), c = CH[bar % 4], fill = bar % 4 === 3, last = bar === T.bars - 1;
      if (s !== "break") for (const [st, v] of KICKS) kick(tOf(bar, st), v, K);
      else if (bar % 2) kick(tOf(bar, 0), 1, K);
      for (const st of [4, 12]) snare(tOf(bar, st), 1, S);
      if (s !== "break") {
        for (let st = 0; st < 16; st++) hat(tOf(bar, st), st % 2 ? 0.4 : 0.7, false, 0.3, H);
        // Hat rolls (32nds) into beat 4 now and then.
        if (bar % 2 === 1) for (let r = 0; r < 4; r++) hat(tOf(bar, 10) + r * STEP / 2, 0.35 + r * 0.1, false, -0.3, H);
        if (s === "hook" || s === "main2") hat(tOf(bar, 2), 0.45, true, -0.25, H);
      }
      if (fill) {
        // Snare roll into the next section (16ths, getting louder).
        for (let r = 0; r < (last ? 8 : 4); r++) snare(tOf(bar, (last ? 8 : 12) + r), 0.35 + r * 0.08, S);
      }
      // 808.
      const pat = B808[s === "hook" || s === "turn" ? 1 : (bar >> 1) % 2];
      if (s === "break") bass(tOf(bar, 0), BAR * 0.9, c.root, 0.9, "808");
      else for (const [st, off, len, v, gl] of pat) bass(tOf(bar, st), len * STEP * 0.95, c.root + off, v, "808", !!gl);
      // Piano ostinato (the hook adds the octave answer).
      const base = c.tones[0] - 12;
      for (const [st, off] of OST) {
        if (s === "break" && st >= 8) break;
        const vary = (s === "main2" || s === "turn") && st === 14 ? -2 : 0;
        piano(tOf(bar, st), STEP * 1.6, base + off + vary, st % 4 ? 0.55 : 0.8);
      }
      if (s === "hook" || s === "turn") for (const [st, off] of [[3, 19], [7, 15], [11, 12]]) piano(tOf(bar, st), STEP * 0.9, base + off, 0.45, 0.35);
      // Strings under the hook, the break and the turnaround.
      if (s === "hook" || s === "break" || s === "turn") pad(tOf(bar, 0), BAR * 0.98, c.pad, 1);
      // Brass stabs on the accents.
      if (s === "main2" || s === "turn" || (s === "hook" && bar % 2)) {
        stab(tOf(bar, 0), c.stab, 0.9);
        if (bar % 2) stab(tOf(bar, 7), c.stab, 0.7);
      }
    }
  }

  // --------------------------------------------------------------- mix --
  // Echo (dotted eighth, ping-pong, darkened).
  {
    const d = Math.round(STEP * 3 * SR), fb = 0.38;
    const eL = new Float32Array(N), eR = new Float32Array(N);
    let lpL = 0, lpR = 0;
    for (let i = 0; i < N; i++) {
      const inL = echo[i] + (i >= d ? eR[i - d] * fb : 0);
      const inR = i >= d ? eL[i - d] : 0;
      lpL += 0.45 * (inL - lpL);
      lpR += 0.45 * (inR - lpR);
      eL[i] = lpL;
      eR[i] = lpR;
      L[i] += eL[i] * 0.55;
      R[i] += eR[i] * 0.55;
    }
  }
  // Reverb (Schroeder: four damped combs and two all-passes a side).
  {
    const sc = SR / 44100;
    const wet = { A: 0.28, B: 0.32, C: 0.3 }[id];
    for (const [out, spread] of [[L, 0], [R, 23]]) {
      const combs = [1116, 1188, 1277, 1356].map((n) => ({ b: new Float32Array(Math.round((n + spread) * sc)), i: 0, lp: 0 }));
      const aps = [556, 441].map((n) => ({ b: new Float32Array(Math.round((n + spread) * sc)), i: 0 }));
      for (let i = 0; i < N; i++) {
        const x = rev[i] * 0.3;
        let y = 0;
        for (const c of combs) {
          const o = c.b[c.i];
          c.lp = o * 0.62 + c.lp * 0.38;
          c.b[c.i] = x + c.lp * 0.8;
          c.i = (c.i + 1) % c.b.length;
          y += o;
        }
        for (const a of aps) {
          const o = a.b[a.i];
          a.b[a.i] = y + o * 0.5;
          a.i = (a.i + 1) % a.b.length;
          y = o - y * 0.5;
        }
        out[i] += y * wet;
      }
    }
  }
  // Fold the tail over the loop's start (seamless loop), clean the lows,
  // glue (soft clip) and set the level to match the existing BGM file
  // (about -12 dB RMS, peaks under -1 dB).
  const left = new Float32Array(LOOPN), right = new Float32Array(LOOPN);
  for (let i = 0; i < LOOPN; i++) {
    left[i] = L[i] + (i + LOOPN < N ? L[i + LOOPN] : 0);
    right[i] = R[i] + (i + LOOPN < N ? R[i + LOOPN] : 0);
  }
  // DC / sub-rumble high-pass (one pole, 25 Hz), run twice round the loop
  // so its state at the seam is the steady one.
  for (const ch of [left, right]) {
    const a = Math.exp((-TAU * 25) / SR);
    let xp = 0, y = 0;
    for (let pass = 0; pass < 2; pass++)
      for (let i = 0; i < LOOPN; i++) {
        const x = ch[i];
        y = a * (y + x - xp);
        xp = x;
        if (pass) ch[i] = y;
      }
  }
  let sum = 0;
  for (let i = 0; i < LOOPN; i++) sum += left[i] * left[i] + right[i] * right[i];
  const rms = Math.sqrt(sum / (2 * LOOPN)) || 1;
  const g = opts.gain ?? 0.25 / rms; // -12 dB RMS before the clipper (opts.gain: a fixed gain, for stems)
  for (const ch of [left, right]) for (let i = 0; i < LOOPN; i++) ch[i] = 0.88 * Math.tanh((ch[i] * g) / 0.88);
  return { id, left, right, sampleRate: SR, loopSeconds: LOOPN / SR, bpm: T.bpm, bars: T.bars, gain: g };
}
