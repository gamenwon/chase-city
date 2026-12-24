// V2.0 6th round: structure destruction by hits (buildings, overpass
// pillars, the lighthouse). One rule for every car and every structure:
//
//   A structure takes a number of hits (its `hits`, the coupe's count:
//   small 2, mid 3, big 4, landmark 4, ...). Each fresh hit at
//   DESTRUCTION.min m/s or more takes off
//       carFactor x speedFactor x itemFactor
//   where
//     carFactor    sqrt(structurePower) = (mass x env)^(1/4): coupe 1,
//                  SPEED 0.92, MINI 0.83, ARMORED 1.46, MONSTER 1.53 -
//                  the heavy machines still need fewer hits, the light
//                  ones about one more, never three times as many;
//     speedFactor  0.8 at the threshold, 1 at 16 m/s, up to 1.2 at full
//                  speed: a harder hit counts a little more, but a car
//                  that could not get a long run-up is not punished;
//     itemFactor   the destruction items: BULLDOZER blade head-on (and
//                  ARMORED under SHIELD) x blade power, GIANT x giant -
//                  one hit brings an ordinary building down.
//   Blasts close by count as part of a hit (DESTRUCTION.blast) and can
//   finish a building: a chain of explosions takes the street with it.
//
// (Before, 3rd round: hp by size, damage (closing - 8) x structurePower:
// a coupe needed 5-15 hits and the MINI up to 24, so destruction missions
// were near impossible - see docs/analysis/v2.0-r6-fun-regression.md.)
import { structurePower } from "./vehicles.js";

export const DESTRUCTION = Object.freeze({
  min: 9, // closing speed (m/s) a hit needs to count at all
  speedLow: 0.8, // speedFactor at `min`
  speedRef: 16, // speedFactor 1 here
  speedHigh: 1.2, // speedFactor cap (full speed)
  speedTop: 24,
  giant: 1.6, // itemFactor of GIANT (on top of its grown weight)
  blast: 0.75, // hits a strength-1 blast right at the wall counts for
  // Hits (coupe) by building structure (collapse-buildings buildingHp, by
  // size): up to `small` 2, up to `mid` 3, else 4; a landmark 4.
  small: 60,
  mid: 90,
  landmark: 4,
});

export const carFactor = (mass = 1, env = 1) => Math.sqrt(structurePower(mass, env));
export function speedFactor(closing) {
  const D = DESTRUCTION;
  if (closing < D.min) return 0;
  if (closing <= D.speedRef) return D.speedLow + ((1 - D.speedLow) * (closing - D.min)) / (D.speedRef - D.min);
  return Math.min(D.speedHigh, 1 + ((D.speedHigh - 1) * (closing - D.speedRef)) / (D.speedTop - D.speedRef));
}
// What one hit takes off (in hits).
export const hitValue = (closing, mass, env, item = 1) => speedFactor(closing) * carFactor(mass, env) * item;
