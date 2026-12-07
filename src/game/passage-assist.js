// Mini passages (world/passages.js): a driving aid, not a gate. A car
// narrow enough for a passage (the mini) that comes up to one of its
// mouths roughly lined up with it is eased onto the passage's centre line
// and straightened along it, so slipping through a 1.9 m gap at speed is
// natural on a phone. Bigger cars get no help (and the walls stop them,
// as any wall does).
import { PASSAGE } from "../world/passages.js";
import { clamp, angleDelta } from "./config.js";

const REACH = 4; // m before a mouth where the aid starts
const SIDE = 1.7; // m either side of the centre line

export function passageAssist(sim, p, dt, radius) {
  const P = sim.layout?.miniPassages;
  if (!P?.length || (p.level || 0) || p.falling || p.air) return null;
  if (radius > PASSAGE.width / 2 - 0.12) return null;
  const sp = Math.hypot(p.vx, p.vz);
  if (sp < 1.5) return null;
  for (const q of P) {
    const alongZ = (q.axis || "z") === "z";
    const c = alongZ ? (q.x0 + q.x1) / 2 : (q.z0 + q.z1) / 2;
    const lo = alongZ ? q.z0 : q.x0, hi = alongZ ? q.z1 : q.x1;
    const a = alongZ ? p.z : p.x, l = (alongZ ? p.x : p.z) - c;
    if (a < lo - REACH || a > hi + REACH || Math.abs(l) > SIDE) continue;
    const va = alongZ ? p.vz : p.vx;
    if (Math.abs(va) / sp < 0.72) continue; // (not lined up: turning past it)
    const inside = a > lo && a < hi;
    const k = Math.min(1, dt * (inside ? 10 : 6));
    if (alongZ) {
      p.x -= l * k;
      p.vx *= Math.exp(-dt * 8);
    } else {
      p.z -= l * k;
      p.vz *= Math.exp(-dt * 8);
    }
    const heading = alongZ ? (va > 0 ? Math.PI : 0) : va > 0 ? -Math.PI / 2 : Math.PI / 2;
    p.angle += clamp(angleDelta(heading, p.angle), -3 * dt, 3 * dt);
    p.inPassage = inside ? q.id ?? true : null;
    return q;
  }
  p.inPassage = null;
  return null;
}
