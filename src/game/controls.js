// Control system comparison test: three selectable control modes on top of
// the same driving (simulation.js drivePlayer). Each mode is its own block
// of settings; mode A changes nothing at all.
//
//   A  ORIGINAL   the left/right steering exactly as it was (the baseline)
//   B  ASSISTED   the same left/right buttons and automatic acceleration,
//                 with assists: gradual slowing in sharp turns, a tighter
//                 circle at low speed, less sideways sliding, steering that
//                 settles at once when the button is let go, and a quicker
//                 way out when pinned against a wall. It never steers or
//                 avoids anything by itself.
//   C  JOYSTICK   a 360-degree stick in screen directions: the car turns
//                 toward the stick's direction at its own steering rate
//                 (never snaps), keeps driving forward, and holds its
//                 course when the stick is let go. Keyboard arrows / WASD
//                 give the eight screen directions.
//
// The car's own speed, acceleration, steering, weight, grip, destruction
// power and durability are untouched: the assists scale how the player's
// input is applied, not the car's figures.
import { clamp, angleDelta } from "./config.js";

export const CONTROL_MODES = Object.freeze({
  A: Object.freeze({ id: "A", name: "ORIGINAL" }),
  B: Object.freeze({
    id: "B",
    name: "ASSISTED",
    // Sharp turns: at full lock the speed eases down to this share of top
    // speed (gradually, slowRate per second); straight again, it builds
    // back up with the car's own acceleration.
    turnSpeed: 0.72,
    turnFrom: 0.35, // steering amount where the slowing starts
    slowRate: 1.8,
    // Low speed: up to this much more turn rate below lowSpeed m/s, fading
    // out by lowSpeedEnd (a tighter circle when slow).
    lowTurn: 1.35,
    lowSpeed: 10,
    lowSpeedEnd: 18,
    // Sideways slide: grip times this (less drift).
    grip: 1.6,
    // Steering settles this fast when the button is let go (the car's own
    // response when pressing).
    settle: 22,
    // Pinned against a wall or post: turn out after this long (A: 1.2 s).
    stuckAfter: 0.6,
  }),
  C: Object.freeze({
    id: "C",
    name: "JOYSTICK",
    deadzone: 0.28, // stick travel (0..1) below which it counts as let go
    // Full steering until the car is within this angle of the stick's
    // direction, then less and less (a smooth arrival, no overshoot).
    fullLock: 0.45,
  }),
});
export const DEFAULT_CONTROL = "A";
export const controlMode = (id) => CONTROL_MODES[id] || CONTROL_MODES[DEFAULT_CONTROL];

// The world heading (game convention: forward = (-sin a, -cos a)) of a
// screen direction (sx right, sy up) seen through the chase camera.
export function screenToHeading(camera, sx, sy) {
  let fx = -0.55, fz = -0.84; // (no camera: the chase camera's usual view)
  const m = camera?.matrixWorld?.elements;
  if (m) {
    const l = Math.hypot(m[8], m[10]);
    if (l > 1e-6) {
      fx = -m[8] / l;
      fz = -m[10] / l;
    }
  }
  const rx = -fz, rz = fx; // screen right on the ground
  const wx = rx * sx + fx * sy, wz = rz * sx + fz * sy;
  return Math.atan2(-wx, -wz);
}

// The steering amount (-1..1, + = left / angle up) the player asks for
// this step, in this mode.
export function controlSteering(sim, input, p) {
  const mode = controlMode(sim.controlMode);
  if (mode.id !== "C") return (input.left ? 1 : 0) - (input.right ? 1 : 0);
  const s = input.stick;
  if (!s || Math.hypot(s.x, s.y) < mode.deadzone) {
    p.stickHeading = null;
    return 0; // let go: on as it goes
  }
  const heading = screenToHeading(sim.cameraRig?.camera, s.x, s.y);
  p.stickHeading = heading;
  return clamp(angleDelta(heading, p.angle) / mode.fullLock, -1, 1);
}
