import test from "node:test";
import assert from "node:assert/strict";
import { finalSeconds, FINAL_COUNTDOWN } from "../src/ui/objective.js";

// COIN RUSH's big centre countdown: 10..1 in the last ten seconds of the
// clock, only while the run is on, only in COIN RUSH.
const sim = (id, elapsed, extra = {}) => ({
  started: true,
  result: null,
  elapsed,
  mission: { definition: { id, timeLimit: 180 }, extraTime: 0 },
  ...extra,
});

test("final countdown: COIN RUSH's last ten seconds, whole seconds 10..1", () => {
  assert.equal(FINAL_COUNTDOWN, 10);
  assert.equal(finalSeconds(sim("coinRush", 0)), 0);
  assert.equal(finalSeconds(sim("coinRush", 169.9)), 0); // 10.1 s left
  assert.equal(finalSeconds(sim("coinRush", 170)), 10);
  assert.equal(finalSeconds(sim("coinRush", 170.5)), 10);
  assert.equal(finalSeconds(sim("coinRush", 171)), 9);
  assert.equal(finalSeconds(sim("coinRush", 179.2)), 1);
  assert.equal(finalSeconds(sim("coinRush", 180)), 0);
  assert.equal(finalSeconds(sim("coinRush", 185)), 0);
});

test("final countdown: not before the start, not after the result, not in other missions", () => {
  assert.equal(finalSeconds(sim("coinRush", 175, { started: false })), 0);
  assert.equal(finalSeconds(sim("coinRush", 175, { result: "success" })), 0);
  assert.equal(finalSeconds(sim("mineEscape", 175)), 0);
  assert.equal(finalSeconds(sim("cargoRun", 175)), 0);
  assert.equal(finalSeconds({ mission: null }), 0);
});
