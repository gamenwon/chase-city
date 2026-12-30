import test from "node:test";
import assert from "node:assert/strict";
import { SoundSystem } from "../src/audio/sound.js";

// 10th round (mobile): no sound while the page is in the background.
function fakeContext() {
  const c = {
    state: "running",
    suspended: 0,
    resumed: 0,
    suspend() {
      c.suspended++;
      c.state = "suspended";
      return Promise.resolve();
    },
    resume() {
      c.resumed++;
      c.state = "running";
      return Promise.resolve();
    },
  };
  return c;
}

test("background: a running audio context is suspended, and resumed on return", () => {
  const sound = new SoundSystem(() => null);
  const c = fakeContext();
  sound.context = c;
  sound.setBackground(true);
  assert.equal(c.suspended, 1);
  assert.equal(c.state, "suspended");
  // (Hidden again before the return: nothing more.)
  sound.setBackground(true);
  assert.equal(c.suspended, 1);
  sound.setBackground(false);
  assert.equal(c.resumed, 1);
  assert.equal(c.state, "running");
  // (Visible again without having been sent away: nothing.)
  sound.setBackground(false);
  assert.equal(c.resumed, 1);
});

test("background: a context it did not stop is left for the first tap; no context, no error", () => {
  const sound = new SoundSystem(() => null);
  assert.doesNotThrow(() => sound.setBackground(true));
  assert.doesNotThrow(() => sound.setBackground(false));
  const c = fakeContext();
  c.state = "suspended"; // (never unlocked: waits for a tap)
  sound.context = c;
  sound.setBackground(true);
  sound.setBackground(false);
  assert.equal(c.suspended, 0);
  assert.equal(c.resumed, 0);
  // A browser that refuses (no gesture) or throws: no error.
  const refusing = {
    state: "running",
    suspend: () => Promise.reject(Error("no")),
    resume() {
      throw Error("needs a tap");
    },
  };
  sound.context = refusing;
  assert.doesNotThrow(() => {
    sound.setBackground(true);
    sound.setBackground(false);
  });
});
