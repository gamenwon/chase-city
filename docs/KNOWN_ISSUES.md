# Known issues (open)

Bugs confirmed in actual gameplay that are **not resolved**. An entry leaves
this list only once the fix is verified in real gameplay (not only in unit
tests) and the reporter has confirmed it.

## OPEN — Invisible obstruction at hill summits

- **Status:** unresolved, needs further investigation. Do not mark resolved.
- **Reported:** again during the V2.0 exclusive-item refinement (2026-12-09),
  after the earlier attempt in `a16d83f` ("Hill streets: a car that slid off
  the edge drives back on; only tall hills (2.4 m+) are side walls").
- **Symptom:** while driving over a hill street, the car is stopped or
  pushed back near the summit by something that is not visible.
- **What is known:** the earlier change addressed cars sliding off a hill's
  side and which hills act as side walls; the unit tests for hill streets
  pass, yet the obstruction still occurs in actual play. The tests therefore
  do not reproduce the real case.
- **Next steps:**
  1. Reproduce in the real game (browser, render + sim): record map, seed,
     vehicle, hill, approach direction and speed when it happens.
  2. At the stopping point, log what the car collides with: building and
     solid boxes (`nearSolids`, `resolveBuilding`), mound edge / side-wall
     rules (`groundHeight`, hill side walls), elevated-road and deck
     surfaces, and the player's `lastLegal` put-back.
  3. Check whether the summit crest (the ground height change at the top)
     triggers a side-wall or "inside a solid" put-back on a car that is on
     the road.
  4. Add a regression test that drives over the real summit at game speed
     before declaring it fixed.
