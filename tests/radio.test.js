// Police radio (src/audio/radio.js): the ten calls and their files, what
// in the run sets each one off, one voice at a time, the 8 s cooldown, the
// important calls first, no spam from a long shove or a chain of blasts,
// silence without police, the music dipping under a call, and the call
// cut by pause / quit / restart / SFX off.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, statSync, readFileSync } from "node:fs";
import { RADIO, RADIO_LINES, RadioDirector, RadioPlayer } from "../src/audio/radio.js";
import { SoundSystem, MUSIC } from "../src/audio/sound.js";
import { Simulation } from "../src/game/simulation.js";
import { mapGenerator } from "../src/world/maps.js";
import { random } from "../scripts/autoplay.js";

// A bare run the director can watch (only what it reads).
const bare = (extra = {}) => ({
  runNumber: 1, elapsed: 0, eventId: 0, events: [], police: [], spawnEvents: [], roadblockEvents: [], barricades: [],
  destroyer: null, escape: { phase: "locked" }, player: { x: 0, z: 0 }, policeEnabled: true, result: null, ...extra,
});
// Step the bare run by `seconds` at 60 fps, `each(s)` before each frame;
// returns what went out.
function run(d, s, seconds, each) {
  const said = [];
  const frames = Math.round(seconds * 60);
  for (let i = 0; i < frames; i++) {
    s.elapsed += 1 / 60;
    each?.(s);
    const id = d.update(s);
    if (id) said.push({ id, t: s.elapsed });
  }
  return said;
}
const boom = (s, extra = {}) => s.events.push({ id: ++s.eventId, type: "explosion", x: 0, z: 0, ...extra });

test("ten calls, each a short file in the game (1-3 s, small), male and female voices; the asset script and the lines it reads", () => {
  const ids = Object.keys(RADIO_LINES);
  assert.deepEqual(ids, ["start", "pursuit", "backup", "unitDown", "explosions", "roadblock", "heavy", "exits", "arrested", "lost"]);
  const voices = new Set();
  const lines = readFileSync(new URL("../scripts/radio/lines.tsv", import.meta.url), "utf8").trim().split("\n").map((l) => l.split("\t"));
  for (const id of ids) {
    const f = new URL(`../public/audio/radio/${id}.mp3`, import.meta.url);
    assert.ok(existsSync(f), id);
    const bytes = statSync(f).size;
    // 40 kbit/s mono: 1 s ≈ 5 KB; 1-3 s calls.
    assert.ok(bytes > 5000 && bytes < 17000, `${id}: ${bytes} B`);
    voices.add(RADIO_LINES[id].voice);
    assert.deepEqual(lines.find((l) => l[0] === id), [id, RADIO_LINES[id].text]);
  }
  assert.deepEqual([...voices].sort(), ["f", "m"]);
  assert.ok(existsSync(new URL("../scripts/radio/make-radio.sh", import.meta.url)));
});

test("what sets each call off: run start, a car on the tail, backup, a police car blown up, a chain of explosions, a roadblock, the boss, the gate, the end", () => {
  const d = new RadioDirector();
  const s = bare();
  const seen = (fn) => {
    // (each check from a quiet radio: past cooldown, nothing waiting)
    d.busyUntil = d.lastStart = -Infinity;
    d.pending = null;
    fn(s);
    s.elapsed += 1 / 60;
    return d.update(s);
  };
  assert.equal(run(d, s, 1, null).length, 0, "nothing in the first second");
  assert.equal(seen(() => (s.elapsed = 1.3)), "start");
  assert.equal(seen(() => { s.elapsed = 4; s.police.push({ state: "active", x: 20, z: 0 }); }), "pursuit");
  assert.equal(seen(() => s.spawnEvents.push({ kind: "reinforcement" })), "backup");
  assert.equal(seen(() => s.spawnEvents.push({ kind: "respawn" })), null, "a car back on patrol is not backup");
  assert.equal(seen(() => boom(s, { mode: "pursuit", cause: "rammed" })), "unitDown");
  assert.equal(seen(() => boom(s, { cause: "traffic", chainDepth: 2 })), "explosions");
  assert.equal(seen(() => s.roadblockEvents.push({ type: "plan" })), "roadblock");
  assert.equal(seen(() => (s.destroyer = { state: "chase" })), "heavy");
  assert.equal(seen(() => (s.escape.phase = "open")), "exits");
  s.result = "arrested";
  assert.equal(d.final(s), "arrested");
  s.result = "success";
  s.escape.phase = "escaped";
  assert.equal(d.final(s), "lost");
  // (A delivery won without the gate: no "lost".)
  assert.equal(d.final(bare({ result: "success" })), null);
  // A barricade put up is a roadblock too; a dust cloud is no explosion.
  const d2 = new RadioDirector(), s2 = bare({ elapsed: 30 });
  d2.update(s2);
  d2.want = function (ids) { this.got = ids; };
  s2.barricades.push({});
  boom(s2, { dust: true });
  s2.elapsed += 0.1;
  d2.update(s2);
  assert.deepEqual(d2.got, ["roadblock"]);
});

test("one voice at a time, 8 s between calls, the important ones first and past the cooldown, no stale news", () => {
  const d = new RadioDirector(), s = bare();
  const said = run(d, s, 60, (s) => {
    // Something radio-worthy every second (police blown up), the boss at
    // 4.5 s, the gate at 20 s.
    if (Math.abs(s.elapsed % 1) < 1 / 60) boom(s, { mode: "pursuit" });
    if (Math.abs(s.elapsed - 4.5) < 1 / 120) s.destroyer = { state: "chase" };
    if (Math.abs(s.elapsed - 20) < 1 / 120) s.escape.phase = "open";
  });
  for (let i = 1; i < said.length; i++) {
    const gap = said[i].t - said[i - 1].t;
    assert.ok(gap >= RADIO.length - 1e-6, `never over another call (${said[i - 1].id} → ${said[i].id})`);
    if (RADIO_LINES[said[i].id].priority < RADIO.urgent) assert.ok(gap >= RADIO.cooldown - 1e-6, `cooldown before ${said[i].id}: ${gap}`);
  }
  const at = (id) => said.find((x) => x.id === id)?.t;
  assert.equal(said[0].id, "start");
  // Boss: the moment it shows up (4.5 s, inside the start call's 8 s
  // cooldown), ahead of the pile of unit-down calls; the gate the same.
  assert.ok(at("heavy") - 4.5 < 0.1, `heavy at ${at("heavy")}`);
  assert.ok(at("exits") - 20 < 0.1, `exits at ${at("exits")}`);
  // The same line not again too soon.
  const downs = said.filter((x) => x.id === "unitDown").map((x) => x.t);
  for (let i = 1; i < downs.length; i++) assert.ok(downs[i] - downs[i - 1] >= RADIO_LINES.unitDown.repeat - 1e-6);
  // Old news dropped: a backup request that could not go out in time is
  // not read 9 s+ late.
  const d2 = new RadioDirector(), s2 = bare({ elapsed: 10 });
  d2.update(s2);
  d2.lastSaid.start = 0;
  d2.busyUntil = 50;
  s2.spawnEvents.push({ kind: "reinforcement" });
  run(d2, s2, 30, null);
  assert.equal(d2.pending, null);
  assert.ok(!d2.log.some((x) => x.id === "backup"));
});

test("no spam: a long shove against a police car, a 10-blast chain reaction, the same boss truck: one call each", () => {
  const d = new RadioDirector(), s = bare({ elapsed: 10 });
  d.update(s);
  d.lastSaid.start = 0; // (the start call already done)
  d.lastStart = -99;
  // Ten seconds glued to a police car (no explosion, no event): pursuit once.
  s.police.push({ state: "active", x: 3, z: 0 });
  const shove = run(d, s, 10, null);
  assert.deepEqual(shove.map((x) => x.id), ["pursuit"]);
  // A chain reaction: ten blasts in two seconds.
  const chain = run(d, s, 30, (s) => {
    if (s.elapsed < 22 && Math.abs((s.elapsed * 5) % 1) < 0.05) boom(s, { cause: "traffic", chainDepth: 1 });
  });
  assert.deepEqual(chain.map((x) => x.id), ["explosions"]);
  // The boss truck seen frame after frame: one call.
  s.destroyer = { state: "chase" };
  const boss = run(d, s, 30, null);
  assert.deepEqual(boss.map((x) => x.id), ["heavy"]);
});

test("no police, no radio (training); a new run starts the radio over", () => {
  const d = new RadioDirector(), s = bare({ policeEnabled: false });
  const said = run(d, s, 30, (s) => {
    boom(s, { mode: "pursuit" });
    s.escape.phase = "open";
  });
  assert.equal(said.length, 0);
  s.result = "success";
  s.escape.phase = "escaped";
  assert.equal(d.final(s), null);
  // Real training runs: the parcels practice (police off) says nothing.
  const t = new Simulation(mapGenerator(3, "downtown"), { mission: "parcels", city: true, cityProfile: "mobile", cityGenerator: mapGenerator, random: random(3), seed: 3 });
  t.start();
  const r = new RadioDirector();
  for (let i = 0; i < 60 * 15; i++) {
    t.update(1 / 60, { left: false, right: false });
    assert.equal(r.update(t), null);
  }
  // A new run: the start call again.
  const d2 = new RadioDirector(), s2 = bare();
  assert.equal(run(d2, s2, 3, null)[0].id, "start");
  s2.runNumber = 2;
  s2.elapsed = 0;
  assert.equal(run(d2, s2, 3, null)[0].id, "start");
});

test("a real COIN RUSH run: the start call, then the police calls from what happens (unit down when a police car blows up)", () => {
  const s = new Simulation(mapGenerator(3, "downtown"), { mission: "coinRush", city: true, cityProfile: "mobile", cityGenerator: mapGenerator, random: random(3), seed: 3 });
  s.start();
  const d = new RadioDirector();
  const said = [];
  // (One call at a time, the higher priorities first: with police cars
  // going up early in the run, the pursuit call waits its turn. Up to 40 s,
  // until it has been said.)
  for (let i = 0; i < 60 * 40 && !s.result && !said.includes("pursuit"); i++) {
    s.update(1 / 60, { left: false, right: false });
    const id = d.update(s);
    if (id) said.push(id);
  }
  assert.equal(said[0], "start");
  assert.ok(said.includes("pursuit"), said.join());
  // Blow up a police car: a unit-down call.
  const c = s.police.find((c) => c.state === "active");
  d.lastStart = -99;
  d.busyUntil = -99;
  // (A unit may already have gone down by itself in the run: its repeat
  // gap cleared too, like the cooldowns above.)
  delete d.lastSaid.unitDown;
  c.health = 0;
  c.lastDamageCause = "rammed";
  let down = null;
  for (let i = 0; i < 60 && !down; i++) {
    s.update(1 / 60, { left: false, right: false });
    const id = d.update(s);
    if (id === "unitDown") down = id;
  }
  assert.equal(down, "unitDown");
});

// A fake Web Audio for the player.
function fakeSound() {
  const started = [];
  const context = {
    currentTime: 0,
    state: "running",
    createGain: () => ({ gain: { value: 1 }, connect() {} }),
    createBufferSource() {
      const src = { connect() {}, disconnect() {}, start() { started.push(this); this.playing = true; }, stop() { this.playing = false; }, onended: null };
      return src;
    },
  };
  const ducks = [];
  const sound = { context, sfxBus: {}, muted: false, setRadioDuck: (on) => ducks.push(on) };
  return { sound, started, ducks };
}

test("player: plays on its own bus, ducks the music, one call at a time; stops at pause / quit / restart; nothing with SFX off", () => {
  const { sound, started, ducks } = fakeSound();
  const p = new RadioPlayer(sound);
  p.bus = { connect() {} };
  for (const id of Object.keys(RADIO_LINES)) p.buffers[id] = { duration: 2 };
  assert.equal(p.play("start"), true);
  assert.deepEqual(ducks, [true]);
  assert.equal(p.play("exits"), true);
  assert.equal(started[0].playing, false, "the first call cut, never two");
  assert.equal(started.filter((s) => s.playing).length, 1);
  // Ends: the music back.
  started[1].onended();
  assert.deepEqual(ducks, [true, false, true, false].slice(0, ducks.length));
  assert.equal(ducks.at(-1), false);
  // Pause / quit / restart: stop() / reset(): silent at once, nothing pending.
  p.play("pursuit");
  p.director.pending = { id: "backup", at: 0 };
  p.stop();
  assert.equal(started.at(-1).playing, false);
  assert.equal(p.director.pending, null);
  assert.equal(ducks.at(-1), false);
  // SFX off: no call.
  sound.muted = true;
  assert.equal(p.play("heavy"), false);
  sound.muted = false;
  sound.context.state = "suspended";
  assert.equal(p.play("heavy"), false);
});

test("sound system: the radio lives on the effects switch, the music dips under a call and comes back, pause / restart / SFX off cut it", () => {
  const sound = new SoundSystem(() => null);
  const set = [];
  sound.context = { currentTime: 0 };
  sound.music.gain = { gain: { setTargetAtTime: (v) => set.push(v), cancelScheduledValues() {} } };
  sound.running = true;
  sound.setRadioDuck(true);
  assert.ok(Math.abs(set.at(-1) - MUSIC.playing * RADIO.duck) < 1e-9);
  sound.setRadioDuck(false);
  assert.ok(Math.abs(set.at(-1) - MUSIC.playing) < 1e-9);
  let stops = 0, resets = 0;
  sound.radio.stop = () => stops++;
  sound.radio.reset = () => resets++;
  sound.setRunning(false); // pause / quit
  sound.setMuted(true); // SFX off
  sound.reset(); // restart
  assert.equal(stops, 2);
  assert.equal(resets, 1);
});

test("a big blast during a call: the call steps back for a moment (the explosion keeps its punch), then comes back", () => {
  const { sound } = fakeSound();
  const p = new RadioPlayer(sound);
  const targets = [];
  p.bus = { connect() {}, gain: { value: RADIO.gain, cancelScheduledValues() {}, setValueAtTime() {}, setTargetAtTime: (v, t) => targets.push([v, t]) } };
  p.buffers.unitDown = { duration: 2 };
  p.dip(0.6, 0.6);
  assert.equal(targets.length, 0, "no call: nothing to dip");
  p.play("unitDown");
  p.dip(0.6, 0.6);
  assert.ok(Math.abs(targets[0][0] - RADIO.gain * 0.4) < 1e-9);
  assert.deepEqual([targets[1][0], targets[1][1]], [RADIO.gain, 0.6]);
  // Through the sound system: an explosion with the music off still dips it.
  const s = new SoundSystem(() => null);
  let dips = 0;
  s.radio.dip = () => dips++;
  s.musicOff = true;
  s.duck(0.6, 0.6);
  assert.equal(dips, 1);
});
