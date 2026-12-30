import { clamp } from "../game/config.js";
import { renderHipHop, HIPHOP_RATE } from "./hiphop.js";
// BGM test selection: the original file, or one of the three hip-hop
// tracks synthesized in code (hiphop.js).
import { RadioPlayer, RADIO } from "./radio.js";
const RADIO_DUCK = RADIO.duck;

export const BGM_TRACKS = Object.freeze(["original", "A", "B", "C"]);
// Render a hip-hop track off the main thread (a worker, dropped when
// done); without workers (or if one fails), on the main thread.
function renderTrack(id) {
  const local = () => new Promise((ok, fail) => setTimeout(() => {
    try {
      ok({ ...renderHipHop(id, HIPHOP_RATE), by: "main" });
    } catch (e) {
      fail(e);
    }
  }, 0));
  let w = null;
  try {
    // (A classic worker: the build makes it one script, which every
    // mobile browser and WebView with workers can start.)
    // (The dev server serves modules: a module worker there.)
    if (typeof Worker === "function")
      w = import.meta.env?.DEV ? new Worker(new URL("./hiphop-worker.js", import.meta.url), { type: "module" }) : new Worker(new URL("./hiphop-worker.js", import.meta.url));
  } catch {
    w = null;
  }
  if (!w) return local();
  return new Promise((ok, fail) => {
    w.onmessage = (e) => {
      w.terminate();
      if (e.data.error) fail(new Error(e.data.error));
      else ok({ ...e.data, by: "worker" });
    };
    w.onerror = () => {
      w.terminate();
      local().then(ok, fail);
    };
    w.postMessage({ id, rate: HIPHOP_RATE });
  });
}
export function soundTargets(sim) {
  const p = sim.player,
    speed = Math.hypot(p.vx, p.vz);
  const lateral = Math.abs(p.vx * Math.cos(p.angle) - p.vz * Math.sin(p.angle));
  const nearest = Math.min(
    200,
    ...sim.police
      .filter((c) => c.state === "active")
      .map((c) => Math.hypot(c.x - p.x, c.z - p.z)),
  );
  // Tire screech: only for a real, held turn at speed (a tap of the
  // button or a slow turn stays quiet); louder and higher with more speed
  // and a harder turn or slide.
  // (Judged against the steering scale: the tighter steering's own
  // extra slide on a tap is not a screech.)
  const ts = p.turnScale || 1;
  const turnLoad = (Math.abs((p.turn || 0) / ts) * speed) / 24 + (lateral * 0.2) / ts;
  // (Not in the air: no tyre on the road.)
  const screech = p.air || p.falling ? 0 :
    clamp((turnLoad - 1.05) / 0.75, 0, 1) * clamp((speed - 9) / 7, 0, 1);
  // Each car sounds like itself (vehicles.js engine: pitch, gain).
  const eng = sim.vehicle?.stats.engine || { pitch: 1, gain: 1 };
  return {
    engineHz: (45 + speed * 6) * eng.pitch,
    engineGain: (0.012 + clamp(speed / 24, 0, 1) * 0.035) * eng.gain,
    sirenGain: 0.06 * Math.pow(clamp(1 - nearest / 75, 0, 1), 2),
    skidGain: 0.055 * screech,
    // Police helicopter: a thudding rotor, louder the nearer it is.
    rotorGain: sim.heli ? 0.085 * Math.pow(clamp(1 - Math.hypot(sim.heli.x - p.x, sim.heli.z - p.z) / 140, 0, 1), 1.4) : 0,
    skidHz: 980 + speed * 14 + clamp(turnLoad, 0, 2.5) * 90,
  };
}
// Background music: "Getaway Club", an original composition made for this
// game (scripts/music/compose.mjs renders it; docs/audio-assets.md). The
// file is loaded on the first user gesture (never autoplayed), loops
// sample-exactly, goes through the master gain (so mute silences it) and
// sits under the gameplay sounds: lower still while paused or on a menu,
// dipped under explosions.
export const MUSIC = {
  url: "audio/chase-city-bgm.mp3",
  loopSeconds: 76.8, // 48 bars at 150 BPM
  playing: 0.26,
  idle: 0.1,
};
// Sound effects are synthesized locally; the music is the only file.
const SFX = {
  glass: { type: "highpass", f0: 3200, rate: 1.7, dur: 0.42, amp: 0.16, attack: 0.004, gap: 0.08 },
  spark: { type: "highpass", f0: 6500, rate: 2.2, dur: 0.16, amp: 0.08, attack: 0.002, gap: 0.12 },
  crack: { type: "lowpass", f0: 900, f1: 160, rate: 0.55, dur: 0.55, amp: 0.2, attack: 0.004, gap: 0.1 },
  metal: { type: "bandpass", f0: 1900, f1: 900, q: 3, rate: 1.1, dur: 0.32, amp: 0.15, attack: 0.003, gap: 0.08 },
  wood: { type: "bandpass", f0: 700, q: 1.5, rate: 0.9, dur: 0.18, amp: 0.14, attack: 0.003, gap: 0.06 },
  thud: { type: "lowpass", f0: 320, f1: 80, rate: 0.5, dur: 0.32, amp: 0.26, attack: 0.004, gap: 0.15 },
  whoosh: { type: "bandpass", f0: 500, f1: 1600, q: 1.2, rate: 0.8, dur: 0.38, amp: 0.1, attack: 0.08, gap: 0.3 },
  rumble: { type: "lowpass", f0: 260, f1: 60, rate: 0.35, dur: 2.2, amp: 0.34, attack: 0.05, gap: 0.6 },
  topple: { type: "lowpass", f0: 700, f1: 120, rate: 0.6, dur: 0.9, amp: 0.22, attack: 0.02, gap: 0.2 },
  // Casual pass: fireworks (a rising whistle, a crackling pop), a water
  // main bursting, a neon tube buzzing out, a giant sculpture landing.
  launch: { type: "bandpass", f0: 900, f1: 3200, q: 4, rate: 1.2, dur: 0.6, amp: 0.08, attack: 0.05, gap: 0.12 },
  pop: { type: "bandpass", f0: 1400, f1: 300, q: 0.8, rate: 1.4, dur: 0.5, amp: 0.2, attack: 0.002, gap: 0.08 },
  water: { type: "highpass", f0: 900, f1: 2400, rate: 0.7, dur: 1.4, amp: 0.13, attack: 0.03, gap: 0.5 },
  buzz: { type: "bandpass", f0: 120, q: 6, rate: 0.3, dur: 0.5, amp: 0.1, attack: 0.01, gap: 0.3 },
  bonk: { type: "lowpass", f0: 600, f1: 90, rate: 0.45, dur: 0.6, amp: 0.3, attack: 0.003, gap: 0.12 },
};
export class SoundSystem {
  constructor(
    factory = () => {
      const Audio = globalThis.AudioContext || globalThis.webkitAudioContext;
      return Audio ? new Audio() : null;
    },
  ) {
    this.factory = factory;
    this.context = null;
    this.muted = false; // sound effects off (the options popup's SFX)
    this.musicOff = false; // music off (BGM), independent of the effects
    this.running = false;
    this.available = true;
    this.voices = new Set();
    this.lastExplosion = 0;
    this.lastImpact = 0;
    this.lastCity = 0;
    this.cooldowns = {};
    this.lastTargets = null;
    this.music = { state: "none", source: null, gain: null, track: "original", token: 0, original: null, generated: null };
    // Police radio: its own layer (audio/radio.js); the music dips under it.
    this.radio = new RadioPlayer(this);
    this.radioDuck = 1;
  }
  unlock() {
    try {
      if (!this.context) {
        const context = this.factory();
        if (!context) {
          this.available = false;
          return Promise.resolve(false);
        }
        this.context = context;
        this.build();
      }
      // Called directly within START/resume/mute user gestures, including Safari.
      return Promise.resolve(this.context.resume())
        .then(() => {
          try {
            this.startMusic();
          } catch {
            this.music.state = "failed";
          }
          return true;
        })
        .catch(() => {
          this.available = false;
          return false;
        });
    } catch {
      this.available = false;
      return Promise.resolve(false);
    }
  }
  build() {
    const c = this.context;
    this.master = c.createGain();
    this.master.gain.value = 0.45;
    this.compressor = c.createDynamicsCompressor();
    Object.assign(this.compressor.threshold, { value: -12 });
    this.compressor.knee.value = 0;
    this.compressor.ratio.value = 12;
    this.compressor.attack.value = 0.003;
    this.compressor.release.value = 0.2;
    // Effects bus (SFX switch) and music bus (BGM switch) meet at the master.
    this.sfxBus = c.createGain();
    this.sfxBus.gain.value = this.muted ? 0 : 1;
    this.compressor.connect(this.sfxBus);
    this.sfxBus.connect(this.master);
    this.master.connect(c.destination);
    // Music bus: straight to the master (not squeezed by the effects'
    // compressor, which would pump it under every crash).
    this.music.gain = c.createGain();
    this.music.gain.gain.value = 0;
    this.music.gain.connect(this.master);
    this.noise = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const data = this.noise.getChannelData(0);
    let n = 12345;
    for (let i = 0; i < data.length; i++) {
      n = (Math.imul(n, 1664525) + 1013904223) >>> 0;
      data[i] = n / 2147483648 - 1;
    }
    this.loops = {};
    for (const name of ["engine", "siren"]) {
      const gain = c.createGain();
      gain.gain.value = 0;
      gain.connect(this.compressor);
      const filter = c.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = name === "engine" ? 500 : 1800;
      filter.Q.value = 0.7;
      filter.connect(gain);
      const source = c.createOscillator();
      source.type = name === "engine" ? "sawtooth" : "sine";
      source.frequency.value = name === "engine" ? 45 : 650;
      source.connect(filter);
      source.start();
      this.loops[name] = { source, gain, filter };
    }
    this.loops.skid = this.buildScreech();
    // (The rotor voice is made the first time a helicopter is heard.)
  }
  // Helicopter rotor: low noise chopped by a ~12 Hz pulse (the blades), a
  // little thump under it. One voice, level only (update()).
  buildRotor() {
    const c = this.context;
    const out = c.createGain();
    out.gain.value = 0;
    out.connect(this.compressor);
    const am = c.createGain();
    am.gain.value = 0.55;
    am.connect(out);
    const filter = c.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 420;
    filter.Q.value = 1.2;
    filter.connect(am);
    const noise = c.createBufferSource();
    noise.buffer = this.noise;
    noise.loop = true;
    noise.playbackRate.value = 0.6;
    noise.connect(filter);
    noise.start();
    const lfo = c.createOscillator();
    lfo.type = "square";
    lfo.frequency.value = 11.5;
    const depth = c.createGain();
    depth.gain.value = 0.45;
    lfo.connect(depth);
    depth.connect(am.gain);
    lfo.start();
    const thump = c.createOscillator();
    thump.type = "sine";
    thump.frequency.value = 46;
    const tg = c.createGain();
    tg.gain.value = 0.35;
    thump.connect(tg);
    tg.connect(am);
    thump.start();
    return { gain: out };
  }
  // Tire screech: one sustained voice, never stacked. Modelled on rubber
  // stick-slip on asphalt rather than on oscillators (which sound
  // electronic): broadband noise rings a bank of narrow resonances (the
  // squeal and two inharmonic partials), its pitch drifts at random a
  // little, its level chatters irregularly (the tread gripping and letting
  // go), and a soft high scrub sits under it. Two noise sources played at
  // different rates never line up, so there is no audible loop. update()
  // only moves its level and pitch (loop.pitch). Its sources exist only
  // while it sounds, so it costs nothing between turns.
  buildScreech() {
    const c = this.context;
    const gain = c.createGain();
    gain.gain.value = 0;
    gain.connect(this.compressor);
    // Chatter: the level wobbles irregularly round 1 (AM by slow noise).
    const chatter = c.createGain();
    chatter.gain.value = 1;
    chatter.connect(gain);
    const PARTIALS = [
      [1, 34, 1.0],
      [2.13, 26, 0.42],
      [3.37, 20, 0.18],
    ];
    const bands = PARTIALS.map(([ratio, q, level]) => {
      const f = c.createBiquadFilter();
      f.type = "bandpass";
      f.frequency.value = 1100 * ratio;
      f.Q.value = q;
      const g = c.createGain();
      g.gain.value = level * 13; // narrow bands pass little energy
      f.connect(g);
      g.connect(chatter);
      return { f, ratio };
    });
    const scrub = c.createBiquadFilter();
    scrub.type = "highpass";
    scrub.frequency.value = 3200;
    const scrubGain = c.createGain();
    scrubGain.gain.value = 0.07;
    scrub.connect(scrubGain);
    scrubGain.connect(chatter);
    // Modulators: slow pitch drift (+-45 cents) and fast level chatter.
    const driftLp = c.createBiquadFilter();
    driftLp.type = "lowpass";
    driftLp.frequency.value = 5;
    const drift = c.createGain();
    drift.gain.value = 45 * 18; // low-passed noise is quiet: scale up
    driftLp.connect(drift);
    for (const b of bands) drift.connect(b.f.detune);
    const chatLp = c.createBiquadFilter();
    chatLp.type = "bandpass";
    chatLp.frequency.value = 38;
    chatLp.Q.value = 0.7;
    const chat = c.createGain();
    chat.gain.value = 2.2;
    chatLp.connect(chat);
    chat.connect(chatter.gain);
    const loop = { gain, level: 0, live: null, quietSince: 0, hz: 1100 };
    loop.pitch = (hz, time = 0.08) => {
      loop.hz = hz;
      for (const b of bands) b.f.frequency.setTargetAtTime(hz * b.ratio, c.currentTime, time);
    };
    loop.start = () => {
      const src = (rate) => {
        const n = c.createBufferSource();
        n.buffer = this.noise;
        n.loop = true;
        n.playbackRate.value = rate;
        return n;
      };
      const a = src(1),
        b2 = src(0.913),
        m1 = src(0.71),
        m2 = src(1.37);
      for (const band of bands) {
        band.f.frequency.value = loop.hz * band.ratio;
        a.connect(band.f);
      }
      b2.connect(scrub);
      m1.connect(driftLp);
      m2.connect(chatLp);
      // Start at a random point in the buffer each time.
      loop.live = [a, b2, m1, m2];
      for (const s of loop.live) s.start(0, Math.random() * 0.9);
    };
    loop.stop = () => {
      for (const s of loop.live || [])
        try {
          s.stop();
          s.disconnect();
        } catch {}
      loop.live = null;
    };
    return loop;
  }
  parameter(param, value, time = 0.04) {
    param.setTargetAtTime(value, this.context.currentTime, time);
  }
  // 10th round: the page in the background (another app on top, the
  // screen locked, another tab): the audio clock stops, so nothing plays
  // while the game is not on screen. (The run was already paused there,
  // but the music went on at its idle level: Android Chrome keeps a
  // page's Web Audio playing in the background.) Back on screen it
  // carries on where it was; only a context stopped here is restarted -
  // one never unlocked stays for the first tap, as before. (A browser
  // that refuses to restart it without a tap - iOS - is restarted by the
  // RESUME / START tap's unlock(), as after any interruption.)
  setBackground(hidden) {
    const c = this.context;
    if (!c) return;
    if (hidden) {
      if (c.state !== "running" || typeof c.suspend !== "function") return;
      this.backgrounded = true;
      try {
        Promise.resolve(c.suspend()).catch(() => {});
      } catch {}
    } else if (this.backgrounded) {
      this.backgrounded = false;
      try {
        Promise.resolve(c.resume()).catch(() => {});
      } catch {}
    }
  }
  // Sound effects on/off (the music is not touched).
  setMuted(value) {
    this.muted = value;
    if (this.sfxBus) this.parameter(this.sfxBus.gain, value ? 0 : 1, 0.015);
    if (value) {
      this.stopVoices();
      this.radio.stop();
    }
  }
  // Music on/off (the effects are not touched).
  setMusic(on) {
    this.musicOff = !on;
    this.musicLevel(0.3);
  }
  // Fetch, decode and start the music loop once (after a user gesture).
  startMusic() {
    const m = this.music;
    if (!this.context || !m.gain || m.state !== "none") return;
    this.loadTrack(m.track);
  }
  // BGM test: switch the music (crossfades; the volume, BGM switch and
  // ducking act on the same music bus whatever plays).
  setTrack(track) {
    const m = this.music;
    if (!BGM_TRACKS.includes(track)) track = "original";
    if (track === m.track && m.state !== "failed") return;
    m.track = track;
    if (this.context && m.gain && m.state !== "none") this.loadTrack(track);
  }
  loadTrack(track) {
    const m = this.music, c = this.context, token = ++m.token;
    if (!m.source) m.state = "loading";
    if (track === "original") {
      if (m.original) return this.playLoop(m.original.buffer, m.original.start, m.original.end, token);
      if (typeof fetch !== "function") return;
      const base = globalThis.document?.baseURI ?? globalThis.location?.href;
      const url = base ? new URL(MUSIC.url, base).href : MUSIC.url;
      Promise.resolve()
        .then(() => fetch(url))
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(r.status))))
        .then((data) => new Promise((ok, fail) => {
          // Old Safari only has the callback form.
          const p = c.decodeAudioData(data, ok, fail);
          if (p?.then) p.then(ok, fail);
        }))
        .then((buffer) => {
          // Skip the encoder's leading padding: the track starts on a hit.
          const ch = buffer.getChannelData(0);
          let first = 0;
          while (first < Math.min(ch.length, 8192) && Math.abs(ch[first]) < 1e-4) first++;
          const start = first / buffer.sampleRate;
          m.original = { buffer, start, end: Math.min(buffer.duration, start + MUSIC.loopSeconds) };
          this.playLoop(buffer, m.original.start, m.original.end, token);
        })
        .catch(() => {
          if (token === m.token && !m.source) m.state = "failed"; // the game carries on without music
        });
      return;
    }
    // A synthesized track: rendered once, kept while it is the one playing
    // (one generated track in memory at a time).
    if (m.generated?.id === track) return this.playLoop(m.generated.buffer, 0, m.generated.buffer.duration, token);
    const t0 = performance.now();
    renderTrack(track)
      .then((r) => {
        if (token !== m.token) return;
        const buffer = c.createBuffer(2, r.left.length, r.sampleRate);
        buffer.getChannelData(0).set(r.left);
        buffer.getChannelData(1).set(r.right);
        m.generated = { id: track, buffer, by: r.by, ms: Math.round(performance.now() - t0) };
        this.playLoop(buffer, 0, r.left.length / r.sampleRate, token);
      })
      .catch(() => {
        if (token === m.token && !m.source) m.state = "failed";
      });
  }
  // Start a loop on the music bus, crossfading from whatever played.
  playLoop(buffer, start, end, token) {
    const m = this.music, c = this.context;
    if (token !== m.token) return;
    const source = c.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.loopStart = start;
    source.loopEnd = end;
    const g = c.createGain();
    const first = !m.source;
    g.gain.value = first ? 1 : 0;
    source.connect(g);
    g.connect(m.gain);
    source.start(0, start);
    if (!first) {
      g.gain.setTargetAtTime(1, c.currentTime, 0.12);
      const old = m.source, og = m.sourceGain;
      og?.gain.setTargetAtTime(0, c.currentTime, 0.12);
      setTimeout(() => {
        try {
          old.stop();
        } catch {}
        try {
          old.disconnect();
          og?.disconnect();
        } catch {}
      }, 900);
    }
    m.source = source;
    m.sourceGain = g;
    m.state = "playing";
    m.playing = buffer === m.original?.buffer ? "original" : m.generated?.id;
    // (A generated track no longer playing is dropped.)
    if (m.generated && m.playing !== m.generated.id) m.generated = null;
    this.musicLevel();
    this.onTrack?.(m.playing);
  }
  // Music level for the current state (fades, never jumps).
  musicLevel(time = 0.6) {
    const m = this.music;
    if (!m.gain || !this.context) return;
    this.parameter(m.gain.gain, this.musicOff ? 0 : this.running ? MUSIC.playing * this.radioDuck : MUSIC.idle, time);
  }
  // Under a police radio call the music steps back a little, then comes
  // back smoothly.
  setRadioDuck(on) {
    const level = on ? RADIO_DUCK : 1;
    if (level === this.radioDuck) return;
    this.radioDuck = level;
    if (this.music.gain && this.context) {
      this.music.gain.gain.cancelScheduledValues(this.context.currentTime);
      this.musicLevel(on ? 0.12 : 0.6);
    }
  }
  // Briefly lower the music under a big sound.
  duck(depth = 0.45, hold = 0.25) {
    const m = this.music;
    if (this.musicOff || m.state !== "playing") this.radio.dip(depth, hold);
    if (!m.gain || m.state !== "playing" || !this.running || this.musicOff) return;
    const g = m.gain.gain, now = this.context.currentTime;
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    g.setTargetAtTime(MUSIC.playing * this.radioDuck * (1 - depth), now, 0.04);
    g.setTargetAtTime(MUSIC.playing * this.radioDuck, now + hold, 0.5);
    this.radio.dip(depth, hold); // (a call steps back under a blast too)
  }
  setRunning(value) {
    this.running = value;
    this.musicLevel(value ? 0.8 : 0.3);
    if (!value && this.context) {
      for (const loop of Object.values(this.loops || {})) {
        try {
          this.parameter(loop.gain.gain, 0, 0.015);
        } catch {}
      }
      // Paused / finished: no screech sources running in the background.
      if (this.loops?.skid?.live) this.loops.skid.stop();
      this.stopVoices();
      this.radio.stop(); // (paused / quit: the call stops at once)
    }
  }
  reset() {
    this.lastExplosion = 0;
    this.lastImpact = 0;
    this.cooldowns = {};
    this.stopVoices();
    this.radio.reset();
  }
  stopVoices() {
    for (const voice of [...this.voices]) {
      try {
        voice.source.stop();
      } catch {}
      voice.dispose();
    }
  }
  // Short filtered-noise effects with their own character (destruction
  // pass): glass, sparks, concrete, metal, a landing, a take-off, a
  // collapse rumble, a big sign coming down.
  sfx(kind, strength = 1, delay = 0) {
    const d = SFX[kind];
    if (!d || !this.context || this.muted || !this.available || this.context.state !== "running") return;
    const c = this.context, start = c.currentTime + delay;
    if (Math.abs(start - (this.cooldowns[kind] ?? -100)) < d.gap) return;
    if (this.voices.size >= 7) return;
    this.cooldowns[kind] = start;
    const source = c.createBufferSource(), gain = c.createGain(), filter = c.createBiquadFilter();
    source.buffer = this.noise;
    source.playbackRate.value = d.rate;
    filter.type = d.type;
    filter.frequency.setValueAtTime(d.f0, start);
    if (d.f1) filter.frequency.exponentialRampToValueAtTime(d.f1, start + d.dur);
    if (d.q) filter.Q.value = d.q;
    const amp = (d.amp * clamp(strength, 0.1, 1)) / Math.sqrt(1 + this.voices.size);
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(amp, start + d.attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + d.dur);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.compressor);
    const voice = { source, dispose: () => { source.disconnect(); filter.disconnect(); gain.disconnect(); this.voices.delete(voice); } };
    source.onended = voice.dispose;
    this.voices.add(voice);
    source.start(start, Math.random() * 0.5);
    source.stop(start + d.dur + 0.03);
  }
  voice(kind, strength = 1, frequency = 200, delay = 0) {
    if (SFX[kind]) return this.sfx(kind, strength, delay);
    if (kind === "explosion") this.duck(0.35, 0.2);
    if (kind === "bigExplosion") {
      this.duck(0.6, 0.6);
      return this.bigExplosion(strength, delay);
    }
    if (
      !this.context ||
      this.muted ||
      !this.available ||
      this.context.state !== "running"
    )
      return;
    const c = this.context,
      now = c.currentTime;
    // Compare scheduled start times so staged chain-reaction explosions
    // queued in the same frame each get their own voice.
    if (
      kind !== "tone" &&
      kind !== "horn" &&
      Math.abs(now + delay - (this.cooldowns[kind] ?? -100)) < 0.07
    )
      return;
    if (this.voices.size >= 6) return;
    this.cooldowns[kind] = now + delay;
    const osc = kind === "tone" || kind === "horn";
    const source = osc ? c.createOscillator() : c.createBufferSource();
    const gain = c.createGain(),
      filter = c.createBiquadFilter();
    const duration =
      kind === "explosion"
        ? 0.85
        : kind === "collision"
          ? 0.2
          : kind === "horn"
            ? 0.32
            : 0.19;
    const start = now + delay,
      amplitude =
        ((kind === "explosion"
          ? 0.26
          : kind === "collision"
            ? 0.14
            : kind === "horn"
              ? 0.045
              : 0.07) *
          clamp(strength, 0.1, 1)) /
        Math.sqrt(1 + this.voices.size);
    if (osc) {
      // V1.9 car horn: a short square-wave beep.
      source.type = kind === "horn" ? "square" : "sine";
      source.frequency.value = frequency;
    } else {
      source.buffer = this.noise;
      source.playbackRate.value = kind === "explosion" ? 0.65 : 1;
    }
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(
      kind === "explosion" ? 1200 : kind === "collision" ? 2200 : 2500,
      start,
    );
    if (kind === "explosion")
      filter.frequency.exponentialRampToValueAtTime(90, start + duration);
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(amplitude, start + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.compressor);
    const voice = {
      source,
      dispose: () => {
        source.disconnect();
        filter.disconnect();
        gain.disconnect();
        this.voices.delete(voice);
      },
    };
    source.onended = voice.dispose;
    this.voices.add(voice);
    source.start(start);
    source.stop(start + duration + 0.03);
  }
  // Major explosion: a sub-bass drop (thump), a sharp crack, a noisy body
  // that darkens, and a low rumble tail (~2.5 s). One at a time: another
  // within 0.35 s is merged into it. Levels sit under the compressor, so
  // there is no clipping; loudness order: impact < car < major.
  bigExplosion(strength = 1, delay = 0) {
    if (!this.context || this.muted || !this.available || this.context.state !== "running") return;
    const c = this.context,
      start = c.currentTime + delay;
    if (Math.abs(start - (this.cooldowns.bigExplosion ?? -100)) < 0.35) return;
    if (this.voices.size >= 6) return;
    this.cooldowns.bigExplosion = start;
    const k = clamp(strength, 0.15, 1);
    const nodes = [];
    const out = c.createGain();
    out.gain.value = k;
    out.connect(this.compressor);
    nodes.push(out);
    const env = (g, peak, attack, decay, at = start) => {
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(peak, at + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay);
    };
    // Thump: sine sweeping 75 -> 30 Hz.
    const sub = c.createOscillator(),
      subGain = c.createGain();
    sub.frequency.setValueAtTime(75, start);
    sub.frequency.exponentialRampToValueAtTime(30, start + 0.9);
    env(subGain, 0.42, 0.006, 1.0);
    sub.connect(subGain);
    subGain.connect(out);
    // Crack: high-passed noise, 70 ms.
    const crack = c.createBufferSource(),
      hp = c.createBiquadFilter(),
      crackGain = c.createGain();
    crack.buffer = this.noise;
    hp.type = "highpass";
    hp.frequency.value = 1400;
    env(crackGain, 0.2, 0.002, 0.07);
    crack.connect(hp);
    hp.connect(crackGain);
    crackGain.connect(out);
    // Body: low-passed noise closing from 2 kHz to 140 Hz over 1.3 s.
    const body = c.createBufferSource(),
      lp = c.createBiquadFilter(),
      bodyGain = c.createGain();
    body.buffer = this.noise;
    body.playbackRate.value = 0.7;
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(2000, start);
    lp.frequency.exponentialRampToValueAtTime(140, start + 1.3);
    env(bodyGain, 0.34, 0.006, 1.3);
    body.connect(lp);
    lp.connect(bodyGain);
    bodyGain.connect(out);
    // Rumble tail: very low noise swelling in, dying over ~2.5 s.
    const tail = c.createBufferSource(),
      tl = c.createBiquadFilter(),
      tailGain = c.createGain();
    tail.buffer = this.noise;
    tail.loop = true;
    tail.playbackRate.value = 0.35;
    tl.type = "lowpass";
    tl.frequency.value = 140;
    // Swells in, holds, then dies away slowly (time constant 0.55 s).
    tailGain.gain.setValueAtTime(0, start);
    tailGain.gain.linearRampToValueAtTime(0.75, start + 0.25);
    tailGain.gain.setTargetAtTime(0, start + 0.45, 0.55);
    tail.connect(tl);
    tl.connect(tailGain);
    tailGain.connect(out);
    nodes.push(subGain, hp, crackGain, lp, bodyGain, tl, tailGain);
    const sources = [sub, crack, body, tail];
    const voice = {
      source: tail,
      dispose: () => {
        for (const n of [...sources, ...nodes])
          try {
            n.disconnect();
          } catch {}
        this.voices.delete(voice);
      },
    };
    tail.onended = voice.dispose;
    this.voices.add(voice);
    for (const s of sources) s.start(start);
    sub.stop(start + 1.1);
    crack.stop(start + 0.1);
    body.stop(start + 1.35);
    tail.stop(start + 2.7);
  }
  // CHAOS MODE mission banner cues (ui/mission-banner.js), played when the
  // card appears: a new mission - a short rising two-note alert; a mission
  // cleared - a bright fanfare over a low thump.
  // CHAOS MODE mission cards (ui/mission-banner.js): their own short
  // jingles, outside the effects' voice cap so a busy chase (explosions,
  // crashes) never swallows them; the music steps back under each one.
  //   start  a rising two-note call with a soft swell
  //   clear  a bright major arpeggio with a shimmer on top
  //   fail   a falling minor figure
  //   end    a quiet airy swish as the card leaves
  missionCue(kind) {
    if (!this.context || this.muted || !this.available || this.context.state !== "running" || !this.compressor) return;
    const c = this.context, t0 = c.currentTime + 0.01;
    const note = (hz, at, len, { type = "triangle", amp = 0.09, glide = 0 } = {}) => {
      const o = c.createOscillator(), g = c.createGain();
      o.type = type;
      o.frequency.setValueAtTime(hz, t0 + at);
      if (glide) o.frequency.exponentialRampToValueAtTime(hz * glide, t0 + at + len);
      g.gain.setValueAtTime(0, t0 + at);
      g.gain.linearRampToValueAtTime(amp, t0 + at + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + len);
      o.connect(g);
      g.connect(this.compressor);
      o.start(t0 + at);
      o.stop(t0 + at + len + 0.03);
      o.onended = () => {
        o.disconnect();
        g.disconnect();
      };
    };
    const air = (at, len, f0, f1, amp) => {
      if (!this.noise) return;
      const src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
      src.buffer = this.noise;
      f.type = "bandpass";
      f.Q.value = 1.4;
      f.frequency.setValueAtTime(f0, t0 + at);
      f.frequency.exponentialRampToValueAtTime(f1, t0 + at + len);
      g.gain.setValueAtTime(0, t0 + at);
      g.gain.linearRampToValueAtTime(amp, t0 + at + len * 0.35);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + len);
      src.connect(f);
      f.connect(g);
      g.connect(this.compressor);
      src.start(t0 + at, Math.random() * 0.5);
      src.stop(t0 + at + len + 0.03);
      src.onended = () => {
        src.disconnect();
        f.disconnect();
        g.disconnect();
      };
    };
    if (kind === "start") {
      this.duck(0.35, 0.5);
      air(0, 0.35, 500, 2600, 0.05);
      note(587, 0.05, 0.2, { amp: 0.08 });
      note(880, 0.17, 0.38, { amp: 0.09 });
      note(1760, 0.17, 0.3, { type: "sine", amp: 0.025 });
    } else if (kind === "clear") {
      this.duck(0.45, 0.8);
      [523, 659, 784, 1047].forEach((hz, i) => note(hz, i * 0.07, 0.24, { amp: 0.085 }));
      note(1319, 0.3, 0.55, { amp: 0.08 });
      note(2637, 0.32, 0.45, { type: "sine", amp: 0.02 });
      air(0.28, 0.5, 3000, 7000, 0.03);
    } else if (kind === "fail") {
      this.duck(0.35, 0.6);
      [494, 415, 330].forEach((hz, i) => note(hz, i * 0.12, 0.26, { amp: 0.08 }));
      note(247, 0.36, 0.5, { type: "sine", amp: 0.07, glide: 0.85 });
    } else if (kind === "end") {
      air(0, 0.3, 2400, 600, 0.03);
    }
  }
  finish(success, sim) {
    this.setRunning(false);
    // The police radio's last word: "Suspect apprehended." / "We lost the suspect."
    if (sim) this.radio.final(sim);
    [...(success ? [523, 659, 784] : [220, 164, 110])].forEach((hz, i) =>
      this.voice("tone", 1, hz, i * 0.12),
    );
  }
  update(sim) {
    if (!this.context || !this.available) return;
    if (!this.running) return;
    try {
      try {
        this.radio.update(sim);
      } catch {} // (a radio fault never silences the game)
      const targets = soundTargets(sim);
      this.lastTargets = targets;
      // Damage warning: 15 % durability and below, a short two-tone beep
      // at most every 1.6 s (repairs.js shows the flashing HP bar).
      const hp = sim.health ?? 100, t = this.context.currentTime;
      if (sim.started && !sim.result && hp > 0 && hp <= 15 && t >= (this.lowHpAt ?? 0)) {
        this.lowHpAt = t + 1.6;
        this.voice("tone", 0.32, 988, 0);
        this.voice("tone", 0.32, 740, 0.13);
      }
      this.parameter(this.loops.engine.source.frequency, targets.engineHz);
      this.parameter(
        this.loops.siren.source.frequency,
        700 + 240 * Math.sin(this.context.currentTime * 5.5),
        0.025,
      );
      for (const name of ["engine", "siren"])
        this.parameter(this.loops[name].gain.gain, targets[`${name}Gain`]);
      if (targets.rotorGain > 0 && !this.loops.rotor && this.compressor) this.loops.rotor = this.buildRotor();
      if (this.loops.rotor) this.parameter(this.loops.rotor.gain.gain, targets.rotorGain, 0.3);
      // Screech: fades in fast (0.06 s), out slowly (0.22 s); pitch follows.
      const skid = this.loops.skid;
      const now = this.context.currentTime;
      skid.hz = targets.skidHz;
      if (targets.skidGain > 0 && !skid.live) skid.start();
      if (targets.skidGain > 0) skid.quietSince = now;
      else if (skid.live && now - skid.quietSince > 1.2) skid.stop(); // faded out a while ago
      this.parameter(skid.gain.gain, targets.skidGain, targets.skidGain > skid.level ? 0.06 : 0.22);
      skid.level = targets.skidGain;
      skid.pitch(targets.skidHz, 0.08);
      // Ice-cream truck: its little tune when it sets off and now and then
      // after (never more often than every 40 s).
      if (sim.vehicle?.stats.jingle && sim.elapsed > 0.5 && sim.elapsed - (this.jingleAt ?? -99) > 40 && sim.player.speed > 5) {
        this.jingleAt = sim.elapsed;
        [1047, 1319, 1568, 1319, 1175, 1047].forEach((hz, i) => this.voice("tone", 0.4, hz, i * 0.16));
      }
      if (sim.elapsed < (this.jingleAt ?? 0)) this.jingleAt = -99;
      // Coins: a bright two-note chime per pickup (rapid ones merge), a
      // brighter run for a destruction reward.
      this.coinSeen ||= new WeakSet();
      for (const f of sim.coinFx || []) {
        if (this.coinSeen.has(f)) continue;
        this.coinSeen.add(f);
        const t = this.context.currentTime;
        if (t - (this.lastCoin ?? -1) < 0.07) continue;
        this.lastCoin = t;
        this.voice("tone", 0.55, f.kind === "pick" ? 1319 : 1175, 0);
        this.voice("tone", 0.5, f.kind === "pick" ? 1760 : 1568, 0.055);
        if (f.kind !== "pick") this.voice("tone", 0.5, 2093, 0.11);
        // (COIN RUSH BIG COIN: a rising fanfare on top.)
        if (f.big) [2093, 2637, 3136].forEach((hz, i) => this.voice("tone", 0.5, hz, 0.11 + i * 0.07));
      }
      // CITY CHAOS cues: a combo tick (higher with the count), target
      // down, a delivery, the wanted level going up. Rapid ones merge.
      const cc = sim.chaos;
      if (cc) {
        const st = (this.chaosSeen ||= { run: -1 });
        if (st.run !== sim.runNumber) Object.assign(st, { run: sim.runNumber, combo: 0, targets: 0, deliveries: 0, level: 1 });
        const t = this.context.currentTime;
        if (cc.combo.count >= 2 && cc.combo.count !== st.combo && t - (st.comboAt ?? -1) > 0.09) {
          st.comboAt = t;
          this.voice("tone", 0.32, 660 * Math.pow(2, Math.min(12, cc.combo.count - 2) / 12), 0);
          // (11th round: a combo reaching 5 / 10 / 20 - the callout's own
          // steps - gets a short rising chord on top.)
          if ([5, 10, 20].some((m) => cc.combo.count >= m && st.combo < m)) [784, 988, 1319].forEach((hz, i) => this.voice("tone", 0.42, hz * (cc.combo.count >= 10 ? 1.26 : 1), i * 0.05));
        }
        st.combo = cc.combo.count;
        if (cc.counts.targets > st.targets) [784, 988, 1175, 1568].forEach((hz, i) => this.voice("tone", 0.55, hz, i * 0.08));
        st.targets = cc.counts.targets;
        if (cc.counts.deliveries > st.deliveries) [880, 1319, 1760].forEach((hz, i) => this.voice("tone", 0.5, hz, i * 0.09));
        st.deliveries = cc.counts.deliveries;
        if (cc.level > st.level) [523, 392, 523, 392].forEach((hz, i) => this.voice("tone", 0.35, hz, i * 0.14));
        // (11th round: the WANTED level falling - the chase easing off.)
        else if (cc.level < st.level) [659, 523, 392].forEach((hz, i) => this.voice("tone", 0.3, hz, i * 0.12));
        st.level = cc.level;
      }
      // Repair toolbox: a rising three-note "fixed" arpeggio.
      this.repairSeen ||= new WeakSet();
      for (const f of sim.repairFx || []) {
        if (this.repairSeen.has(f)) continue;
        this.repairSeen.add(f);
        [523, 659, 784, 1047].forEach((hz, i) => this.voice("tone", 0.5, hz, i * 0.07));
      }
      for (const event of sim.events)
        if (event.id > this.lastExplosion) {
          this.lastExplosion = event.id;
          // Items: REPAIR a rising chime, SHIELD a bright two-note hum,
          // CLEAR a low whoomp and a falling sweep.
          if (event.type === "item") {
            if (event.item === "repair") [523, 659, 784, 1047, 1319].forEach((hz, i) => this.voice("tone", 0.55, hz, i * 0.06));
            else if (event.item === "shield") [392, 587, 784].forEach((hz, i) => this.voice("tone", 0.5, hz, i * 0.05));
            else if (event.item === "clear") {
              this.voice("rumble", 0.55, 200, 0);
              [880, 660, 440].forEach((hz, i) => this.voice("tone", 0.4, hz, i * 0.05));
            }
            // Exclusive items (abilities.js).
            else if (event.item === "bomb") {
              if (event.phase === "defuse") continue;
              // Dropped: a clank, then the fuse ticking faster to the blast.
              this.voice("metal", 0.6, 200, 0);
              const fuse = event.fuse || 1.5;
              for (let t = 0.12, gap = 0.36; t < fuse - 0.04; t += gap, gap = Math.max(0.09, gap * 0.78))
                this.voice("tone", 0.45, 1320 + t * 380, t);
            } else if (event.item === "decoy") {
              if (event.phase === "vanish") this.voice("pop", 0.5, 200, 0), this.voice("whoosh", 0.4, 200, 0.02);
              else if (!event.phase) {
                this.voice("whoosh", 0.7, 200, 0);
                [660, 990, 660, 990].forEach((hz, i) => this.voice("tone", 0.35, hz, 0.04 + i * 0.06));
              }
            } else if (event.item === "giant") {
              if (event.phase === "end") [330, 247, 196].forEach((hz, i) => this.voice("tone", 0.4, hz, i * 0.08));
              else if (event.phase === "hit") this.voice("rumble", 0.6, 200, 0), this.voice("bonk", 0.5, 200, 0);
              else if (!event.phase) {
                this.voice("rumble", 0.7, 200, 0);
                this.voice("bonk", 0.6, 200, 0.02);
                [131, 196, 262, 392].forEach((hz, i) => this.voice("tone", 0.45, hz, i * 0.09));
              }
            } else if (event.item === "bulldozer") {
              if (event.phase === "end") this.voice("metal", 0.4, 200, 0);
              else if (event.phase === "hit") this.voice("metal", 0.65, 200, 0), this.voice("thud", 0.5, 200, 0.01);
              else if (!event.phase) {
                this.voice("metal", 0.7, 200, 0);
                this.voice("thud", 0.7, 200, 0.18);
                this.voice("buzz", 0.5, 200, 0.05);
              }
            }
            continue;
          }
          // CARGO RUN (environment pass): loaded - a bright two-note
          // pick-up; delivered - a fanfare and a low thump. (A loaded
          // package never drops: no drop sound.)
          if (sim.cargo?.zones && event.type === "pickup") {
            if (event.drop) {
              this.voice("rumble", 0.35, 200, 0);
              [659, 784, 1047, 1319, 1568].forEach((hz, i) => this.voice("tone", 0.55, hz, i * 0.07));
            } else [784, 1175].forEach((hz, i) => this.voice("tone", 0.5, hz, i * 0.06));
            continue;
          }
          if (event.type === "explosion" && event.dust) this.voice("rumble", 1 - Math.min(0.8, Math.hypot(event.x - sim.player.x, event.z - sim.player.z) / 120), 200, event.delay || 0);
          else if (event.type === "explosion")
            this.voice(
              // A gas station or a structure going up is a bigger sound
              // than a car (a layered blast, see bigExplosion).
              event.cause === "gas" || event.major || (event.strength || 0) >= 2 ? "bigExplosion" : "explosion",
              1 -
                Math.min(
                  0.8,
                  Math.hypot(event.x - sim.player.x, event.z - sim.player.z) /
                    120,
                ),
              200,
              // Staged chain-reaction links sound when they are shown.
              event.delay || 0,
            );
        }
      // V1.9 city: knocked props, crashes and horns nearby.
      for (const event of sim.city?.events || [])
        if (event.id > (this.lastCity || 0)) {
          this.lastCity = event.id;
          const d = Math.hypot(event.x - sim.player.x, event.z - sim.player.z);
          if (d > 45) continue;
          const near = 1 - d / 50;
          if (event.type === "traffic" && event.action === "honk") {
            this.voice("horn", near, 392);
            this.voice("horn", near, 494, 0.02);
          } else if (event.sound) this.voice(event.sound, near * Math.min(1, (event.strength || 10) / 12));
          else if (event.action === "break" || event.action === "crash")
            this.voice("collision", near * Math.min(1, event.strength / 15));
          else if (event.action === "land")
            this.voice("collision", near * 0.6, 200, 0);
        }
      for (const event of sim.impacts)
        if (event.id > this.lastImpact) {
          this.lastImpact = event.id;
          this.voice("collision", event.strength / 25);
        }
    } catch {
      this.available = false;
      this.setRunning(false);
    }
  }
}
