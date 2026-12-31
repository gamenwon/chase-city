// Police radio: short prerecorded transmissions (key-up beep, static,
// band-passed voice, static, roger beep, all baked into each file:
// scripts/radio/make-radio.sh) played on their own layer, never two at
// once, from what actually happens in the run.
//
// Two parts:
// - RadioDirector (no audio, testable): watches the simulation for the
//   radio-worthy moments, keeps one pending call (the most important),
//   and says when a call may go out: never over another one, at most one
//   every RADIO.cooldown seconds, the important ones (boss, escape) first
//   and past the cooldown, each line not repeated too soon, a burst of
//   explosions or a long shove against a car one call at most.
// - RadioPlayer (Web Audio): the decoded files on a radio bus that goes
//   through the effects switch (SFX off = no radio) but not the effects'
//   compressor (the radio never squeezes the crashes and explosions), and
//   the music lowered under each call.
// Shared by every map and mission; silent wherever the police are off
// (training).

export const RADIO_LINES = Object.freeze({
  start: { text: "All units, suspect located.", voice: "f", priority: 3, repeat: Infinity }, // (the opener: always first)
  pursuit: { text: "We're in pursuit!", voice: "m", priority: 1, repeat: 40 },
  backup: { text: "Requesting backup!", voice: "m", priority: 1, repeat: 30 },
  unitDown: { text: "Unit down! Unit down!", voice: "m", priority: 2, repeat: 20 },
  explosions: { text: "Multiple explosions reported!", voice: "f", priority: 2, repeat: 25 },
  roadblock: { text: "Roadblock in position.", voice: "m", priority: 2, repeat: 30 },
  heavy: { text: "Heavy unit inbound.", voice: "f", priority: 3, repeat: 45 },
  exits: { text: "Block all exits!", voice: "f", priority: 3, repeat: Infinity },
  arrested: { text: "Suspect apprehended.", voice: "m", priority: 4, repeat: Infinity },
  lost: { text: "We lost the suspect.", voice: "m", priority: 4, repeat: Infinity },
});

export const RADIO = {
  url: "audio/radio/",
  cooldown: 8, // s between the starts of two calls
  urgent: 3, // priority from which a call skips the cooldown (still never overlaps)
  stale: 9, // s a pending call waits before it is dropped (no stale news; > cooldown)
  staleUrgent: 10,
  startDelay: 1.2, // s into the run for "All units, suspect located."
  pursuitRange: 55, // m: a police car this close = "in pursuit"
  pursuitGap: 12, // s without one close before a new pursuit counts
  burst: { count: 3, window: 2.5 }, // explosions this close together = a chain
  gain: 0.45, // (peaks just under an explosion, over the ducked music)
  duck: 0.55, // music level under a call (× its usual level)
  length: 2.4, // s assumed for a call whose file is not decoded yet
};

export class RadioDirector {
  constructor() {
    this.log = []; // (tests / debug) what went out: { id, time }
    this.reset();
  }
  reset() {
    this.run = null;
    this.pending = null;
    this.busyUntil = -Infinity;
    this.lastStart = -Infinity;
    this.lastSaid = {};
    this.seen = null;
  }
  // The sim's counters as they stand (so only what happens next counts).
  snapshot(sim) {
    return {
      event: sim.eventId || 0,
      spawns: sim.spawnEvents?.length || 0,
      blocks: sim.roadblockEvents?.length || 0,
      barricades: sim.barricades?.length || 0,
      destroyer: sim.destroyer || null,
      open: sim.escape?.phase === "open" || sim.escape?.phase === "escaped",
      near: false,
      nearAt: -Infinity,
      booms: [],
      started: false,
    };
  }
  enabled(sim) {
    return sim.policeEnabled !== false;
  }
  // What the run gives this frame worth a call (ids, most important last
  // wins in `want`).
  scan(sim) {
    const now = sim.elapsed || 0;
    if (this.run !== sim.runNumber || !this.seen || now < (this.seenAt ?? 0)) {
      this.reset();
      this.run = sim.runNumber;
      this.seen = this.snapshot(sim);
      this.seen.open = false; // (an escape open from the start is still news)
    }
    this.seenAt = now;
    const s = this.seen, out = [];
    if (!this.enabled(sim)) return out;
    if (!s.started && now >= RADIO.startDelay) {
      s.started = true;
      out.push("start");
    }
    // Events: police cars blown up, explosions piling up.
    for (const e of sim.events || []) {
      if (e.id <= s.event) continue;
      s.event = Math.max(s.event, e.id);
      // (12th round CHAOS MODE: the pursuit lost the car - "We lost the
      // suspect", the existing call.)
      if (e.type === "chaosShake") {
        out.push("lost");
        continue;
      }
      if (e.type !== "explosion" || e.dust) continue;
      if (e.mode) out.push("unitDown"); // (only police cars carry a mode)
      s.booms.push(now + (e.delay || 0));
      if ((e.chainDepth || 0) >= 2) out.push("explosions");
    }
    s.booms = s.booms.filter((t) => now - t < RADIO.burst.window);
    if (s.booms.length >= RADIO.burst.count) out.push("explosions");
    // Pursuit: a police car close after a while with none.
    const p = sim.player;
    const near = !!p && (sim.police || []).some((c) => c.state === "active" && Math.hypot(c.x - p.x, c.z - p.z) < RADIO.pursuitRange);
    // (The first one on the player's tail counts even if it started
    // close; after that, a new pursuit after a while with none close.)
    // (The first pursuit call counts once it has been said: one pushed
    // aside by a more urgent call comes again while they are close.)
    if (s.pursued && this.lastSaid.pursuit == null && this.pending?.id !== "pursuit") s.pursued = false;
    if (near && now > RADIO.startDelay + 2 && (!s.pursued || (!s.near && now - s.nearAt > RADIO.pursuitGap))) {
      s.pursued = true;
      out.push("pursuit");
    }
    if (near) s.nearAt = now;
    s.near = near;
    // Reinforcements on their way.
    const spawns = sim.spawnEvents || [];
    for (let i = s.spawns; i < spawns.length; i++) if (spawns[i].kind === "reinforcement") out.push("backup");
    s.spawns = spawns.length;
    // A roadblock planned or a barricade put up.
    const blocks = sim.roadblockEvents || [];
    for (let i = s.blocks; i < blocks.length; i++) if (blocks[i].type === "plan") out.push("roadblock");
    s.blocks = blocks.length;
    const bars = sim.barricades?.length || 0;
    if (bars > s.barricades) out.push("roadblock");
    s.barricades = bars;
    // The boss truck coming in.
    const d = sim.destroyer;
    if (d && d !== s.destroyer && d.state !== "wreck" && d.state !== "wrecked") out.push("heavy");
    s.destroyer = d || null;
    // The escape gate opening.
    const open = sim.escape?.phase === "open";
    if (open && !s.open) out.push("exits");
    s.open = open || sim.escape?.phase === "escaped";
    return out;
  }
  // Keep the most important of what came in (ties: the newest).
  want(ids, now) {
    for (const id of ids) {
      const line = RADIO_LINES[id];
      if (!line) continue;
      if (now - (this.lastSaid[id] ?? -Infinity) < line.repeat) continue;
      if (this.pending && RADIO_LINES[this.pending.id].priority > line.priority) continue;
      this.pending = { id, at: now };
    }
  }
  // Per frame: the call to put out now, or null. `length(id)`: its
  // duration in seconds.
  update(sim, length = () => RADIO.length) {
    const now = sim.elapsed || 0;
    this.want(this.scan(sim), now);
    const q = this.pending;
    if (!q) return null;
    if (now < RADIO.startDelay && this.enabled(sim)) return null; // (the run opens with "All units...")
    const line = RADIO_LINES[q.id];
    if (now - q.at > (line.priority >= RADIO.urgent ? RADIO.staleUrgent : RADIO.stale)) {
      this.pending = null;
      return null;
    }
    if (now < this.busyUntil) return null; // (never two voices at once)
    if (line.priority < RADIO.urgent && now - this.lastStart < RADIO.cooldown) return null;
    return this.say(q.id, now, length(q.id));
  }
  say(id, now, seconds) {
    this.pending = null;
    this.lastStart = now;
    this.busyUntil = now + seconds;
    this.lastSaid[id] = now;
    this.log.push({ id, time: Math.round(now * 100) / 100 });
    if (this.log.length > 60) this.log.shift();
    return id;
  }
  // The run's last word (arrested / got away), whatever the cooldown.
  final(sim) {
    if (!this.enabled(sim)) return null;
    const id = sim.result === "arrested" ? "arrested" : sim.result === "success" && sim.escape?.phase === "escaped" ? "lost" : null;
    if (!id) return null;
    return this.say(id, sim.elapsed || 0, 0);
  }
}

// The audio side: owned by the SoundSystem (its context, master, effects
// switch and music bus).
export class RadioPlayer {
  constructor(sound) {
    this.sound = sound;
    this.director = new RadioDirector();
    this.buffers = {};
    this.loading = false;
    this.current = null;
  }
  // The first frame of a run with police (after the START tap): fetch and
  // decode the ten calls (~120 KB).
  load() {
    const c = this.sound.context;
    if (this.loading || !c || typeof fetch !== "function") return;
    this.loading = true;
    this.bus = c.createGain();
    this.bus.gain.value = RADIO.gain;
    this.bus.connect(this.sound.sfxBus);
    const base = globalThis.document?.baseURI ?? globalThis.location?.href;
    for (const id of Object.keys(RADIO_LINES)) {
      const url = base ? new URL(`${RADIO.url}${id}.mp3`, base).href : `${RADIO.url}${id}.mp3`;
      Promise.resolve()
        .then(() => fetch(url))
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(r.status))))
        .then((data) => new Promise((ok, fail) => {
          const p = c.decodeAudioData(data, ok, fail); // (old Safari: callbacks)
          if (p?.then) p.then(ok, fail);
        }))
        .then((buffer) => (this.buffers[id] = buffer))
        .catch(() => {}); // (that call just never plays)
    }
  }
  length(id) {
    return this.buffers[id]?.duration ?? RADIO.length;
  }
  update(sim) {
    // (Fetched the first time a run with police plays: never in training.)
    if (!this.loading && sim.policeEnabled !== false) this.load();
    const id = this.director.update(sim, (k) => this.length(k));
    if (id) this.play(id);
  }
  final(sim) {
    this.stop();
    const id = this.director.final(sim);
    if (id) this.play(id);
  }
  play(id) {
    const s = this.sound, c = s.context, buffer = this.buffers[id];
    if (!buffer || !c || !this.bus || s.muted || c.state !== "running") return false;
    this.stop();
    const source = c.createBufferSource();
    source.buffer = buffer;
    source.connect(this.bus);
    source.start();
    const call = { id, source, until: c.currentTime + buffer.duration };
    this.current = call;
    s.setRadioDuck(true);
    source.onended = () => {
      if (this.current !== call) return;
      this.current = null;
      s.setRadioDuck(false);
    };
    return true;
  }
  // A big explosion or crash: the call steps back for a moment so the
  // blast keeps its punch (the same dip the music takes).
  dip(depth, hold) {
    const c = this.sound.context;
    if (!this.current || !this.bus || !c) return;
    const g = this.bus.gain, now = c.currentTime;
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    g.setTargetAtTime(RADIO.gain * (1 - depth), now, 0.03);
    g.setTargetAtTime(RADIO.gain, now + hold, 0.25);
  }
  // Paused, quit, restarted: the call stops at once, nothing left waiting.
  stop() {
    const call = this.current;
    this.current = null;
    this.director.pending = null;
    if (call) {
      try {
        call.source.onended = null;
        call.source.stop();
      } catch {}
      try {
        call.source.disconnect();
      } catch {}
      this.sound.setRadioDuck(false);
    }
  }
  reset() {
    this.stop();
    this.director.reset();
  }
}
