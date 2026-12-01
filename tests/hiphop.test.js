// Hip-hop BGM test set (audio/hiphop.js): three original tracks made in
// code. Tempo, length, level, a seamless loop, determinism, variety, no
// external files; and the sound system's track switch (BGM bus, volume
// and effects untouched).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { renderHipHop, HIPHOP, HIPHOP_RATE } from "../src/audio/hiphop.js";
import { SoundSystem, MUSIC, BGM_TRACKS } from "../src/audio/sound.js";

const tracks = Object.fromEntries(["A", "B", "C"].map((id) => [id, renderHipHop(id)]));
const db = (x) => 20 * Math.log10(x);
const rmsOf = (a, i0 = 0, i1 = a.length) => {
  let s = 0;
  for (let i = i0; i < i1; i++) s += a[i] * a[i];
  return Math.sqrt(s / (i1 - i0));
};

test("hip-hop BGM: three tracks at 95-110 BPM, whole bars, clean levels like the existing BGM (no clipping, no NaN)", () => {
  for (const [id, r] of Object.entries(tracks)) {
    const T = HIPHOP[id];
    assert.ok(T.bpm >= 95 && T.bpm <= 110, `${id} ${T.bpm} BPM`);
    assert.equal(r.sampleRate, HIPHOP_RATE);
    assert.equal(r.left.length, Math.round(((T.bars * 4 * 60) / T.bpm) * HIPHOP_RATE), "a whole number of bars");
    assert.ok(r.loopSeconds > 60, `${id}: a long loop (${r.loopSeconds.toFixed(1)} s)`);
    let peak = 0;
    for (const ch of [r.left, r.right]) for (const v of ch) {
      assert.ok(Number.isFinite(v));
      peak = Math.max(peak, Math.abs(v));
    }
    assert.ok(peak < 0.89, `${id}: peak ${db(peak).toFixed(1)} dB`);
    const rms = db((rmsOf(r.left) + rmsOf(r.right)) / 2);
    // (The existing BGM file: -12.1 dB mean.)
    assert.ok(rms > -15 && rms < -11, `${id}: ${rms.toFixed(1)} dB RMS`);
  }
  assert.equal(new Set(Object.values(HIPHOP).map((t) => t.bpm)).size, 3, "three tempos");
});

test("hip-hop BGM: seamless loop: the seam is like any other bar line (no gap, no jump, no drop in level)", () => {
  for (const [id, r] of Object.entries(tracks)) {
    const T = HIPHOP[id], SR = r.sampleRate, n = r.left.length, w = Math.round(0.08 * SR);
    const bar = (4 * 60) / T.bpm;
    // Level just before and just after each bar line, and at the seam.
    const ratios = [];
    for (let b = 1; b < T.bars; b++) {
      const i = Math.round(b * bar * SR);
      ratios.push(rmsOf(r.left, i, i + w) / rmsOf(r.left, i - w, i));
    }
    const seam = rmsOf(r.left, 0, w) / rmsOf(r.left, n - w, n);
    assert.ok(seam > Math.min(...ratios) / 1.5 && seam < Math.max(...ratios) * 1.5, `${id}: seam ratio ${seam.toFixed(2)} vs bar lines ${Math.min(...ratios).toFixed(2)}-${Math.max(...ratios).toFixed(2)}`);
    // No sample jump at the seam bigger than inside the track.
    let inner = 0;
    for (let i = 1; i < n; i++) inner = Math.max(inner, Math.abs(r.left[i] - r.left[i - 1]));
    assert.ok(Math.abs(r.left[0] - r.left[n - 1]) <= inner);
    // The tail is folded on: the start is not silent.
    assert.ok(db(rmsOf(r.left, 0, w)) > -40);
  }
});

test("hip-hop BGM: deterministic, three different tracks, and the music changes over the loop (not one bar repeated)", () => {
  const again = renderHipHop("C");
  assert.deepEqual(again.left.subarray(0, 50000), tracks.C.left.subarray(0, 50000), "the same samples every time");
  // Different tracks: not the same audio.
  const corr = (a, b) => {
    let s = 0, x = 0, y = 0;
    const n = Math.min(a.length, b.length, 32000 * 20);
    for (let i = 0; i < n; i++) (s += a[i] * b[i]), (x += a[i] * a[i]), (y += b[i] * b[i]);
    return s / Math.sqrt(x * y);
  };
  assert.ok(Math.abs(corr(tracks.A.left, tracks.B.left)) < 0.3);
  assert.ok(Math.abs(corr(tracks.B.left, tracks.C.left)) < 0.3);
  // Sections differ: the groove (bars 0-3), the hook (8-11), the break
  // (16-19) and the second groove (20-23) are not copies of each other.
  for (const [id, r] of Object.entries(tracks)) {
    const BAR = Math.round(((4 * 60) / HIPHOP[id].bpm) * r.sampleRate);
    const part = (b) => r.left.subarray(b * BAR, (b + 4) * BAR);
    const levels = [0, 8, 16, 20].map((b) => db(rmsOf(part(b))));
    for (const [p, q] of [[0, 8], [0, 20], [8, 20]]) assert.ok(corr(part(p), part(q)) < 0.97, `${id}: bars ${p} and ${q} differ`);
    assert.ok(Math.max(...levels) - Math.min(...levels) > 0.5, `${id}: the break drops back (${levels.map((v) => v.toFixed(1))})`);
  }
});

test("hip-hop BGM: made entirely in code (no audio files fetched, no samples imported)", () => {
  for (const f of ["src/audio/hiphop.js", "src/audio/hiphop-worker.js"]) {
    const src = readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
    assert.ok(!/fetch\(|\.mp3|\.wav|\.ogg|\.m4a|decodeAudioData/.test(src.replace(/\/\/.*$/gm, "")), f);
  }
});

test("BGM switch: the original file or a synthesized track on the same music bus; crossfade; volume, BGM off, ducking and effects unchanged; back to the original without fetching again", async () => {
  const param = (v = 0) => ({ value: v, setTargetAtTime(x) { this.value = x; }, setValueAtTime(x) { this.value = x; }, cancelScheduledValues() {} });
  const node = () => ({ gain: param(), connect() {}, disconnect() {} });
  const sources = [];
  const ctx = {
    state: "running", currentTime: 0, sampleRate: 44100, destination: {},
    resume: () => Promise.resolve(),
    createGain: node,
    createDynamicsCompressor: () => ({ threshold: param(), knee: param(), ratio: param(), attack: param(), release: param(), connect() {} }),
    createBuffer: (ch, len, sr) => {
      const data = Array.from({ length: ch }, () => new Float32Array(len));
      return { numberOfChannels: ch, length: len, sampleRate: sr, duration: len / sr, getChannelData: (k) => data[k] };
    },
    createOscillator: () => ({ type: "", frequency: param(), connect() {}, start() {} }),
    createBiquadFilter: () => ({ type: "", frequency: param(), Q: param(), connect() {} }),
    createBufferSource: () => {
      const s = { connect() {}, disconnect() {}, start(w, o) { s.offset = o; }, stop() { s.stopped = true; }, playbackRate: param(1) };
      sources.push(s);
      return s;
    },
    decodeAudioData: () => {
      const data = new Float32Array(44100 * 77).fill(0.2, 1105);
      return Promise.resolve({ duration: data.length / 44100, sampleRate: 44100, getChannelData: () => data });
    },
  };
  let fetched = 0;
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => { fetched++; return { ok: true, arrayBuffer: async () => new ArrayBuffer(8) }; };
  const settle = async (n = 8) => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 5)); };
  try {
    assert.deepEqual([...BGM_TRACKS], ["original", "A", "B", "C"]);
    const s = new SoundSystem(() => ctx);
    s.setTrack("B"); // chosen before the first gesture: nothing yet
    assert.equal(fetched, 0);
    await s.unlock();
    s.setRunning(true);
    for (let i = 0; i < 400 && s.music.playing !== "B"; i++) await settle(1);
    assert.equal(s.music.playing, "B");
    assert.equal(fetched, 0, "a synthesized track needs no file");
    const src = s.music.source;
    assert.equal(src.loop, true);
    assert.equal(src.buffer.sampleRate, HIPHOP_RATE);
    assert.equal(src.buffer.getChannelData(0).length, tracks.B.left.length);
    assert.ok(Math.abs(src.loopEnd - tracks.B.loopSeconds) < 1e-9, "loops the whole buffer");
    assert.deepEqual(src.buffer.getChannelData(0).subarray(0, 1000), tracks.B.left.subarray(0, 1000));
    // The music bus as before: level, BGM off/on, ducking; SFX untouched.
    assert.equal(s.music.gain.gain.value, MUSIC.playing);
    s.setMusic(false);
    assert.equal(s.music.gain.gain.value, 0);
    s.setMusic(true);
    assert.equal(s.music.gain.gain.value, MUSIC.playing);
    s.duck();
    assert.ok(s.music.gain.gain.value <= MUSIC.playing);
    assert.equal(s.sfxBus.gain.value, 1);
    // Switch to the original (fetched once), crossfading: the old source
    // fades and stops.
    s.setTrack("original");
    for (let i = 0; i < 100 && s.music.playing !== "original"; i++) await settle(1);
    assert.equal(s.music.playing, "original");
    assert.equal(fetched, 1);
    await new Promise((r) => setTimeout(r, 1000));
    assert.equal(src.stopped, true, "the previous track stopped after the fade");
    assert.equal(s.music.generated, null, "the generated track's buffer is let go");
    // To C and back to the original: the file is not fetched again.
    s.setTrack("C");
    for (let i = 0; i < 400 && s.music.playing !== "C"; i++) await settle(1);
    assert.equal(s.music.playing, "C");
    s.setTrack("original");
    assert.equal(s.music.playing, "original", "straight back, from memory");
    assert.equal(fetched, 1);
  } finally {
    globalThis.fetch = realFetch;
  }
});
