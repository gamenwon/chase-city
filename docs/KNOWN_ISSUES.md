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

### V2.0 investigation (2026-12-09) — a cause found and fixed; awaiting confirmation

- **Method:** every hill street of DOWNTOWN (seeds 1–3) and PORT CITY
  (seeds 1–3), driven both ways in five lanes across the street with all
  five cars at game speed (850 drives, node sim), then the same drives in
  the real browser page (render, locations runtime, traffic, frame loop and
  keyboard input) on DOWNTOWN seeds 2/5 and PORT seeds 1/3.
- **Cause found:** over a crest the car is airborne for a moment — up to
  ~2 m over an ordinary hill, ~6–8 m over a tall one. The car-to-car
  contacts (player vs civilian traffic in `city.js`, player vs police in
  `simulation.js`) compared only the road *level*, never the height. A car
  standing or driving just past the summit — hidden from the low chase
  camera by the crest itself — therefore stopped the player **in mid air**
  (speed 24 → 11 m/s at 1.8 m above the road; a speed-setter trap traced
  it to `updateTraffic`). This matches "stopped near the summit by
  something not visible".
- **Fix:** `clearAbove()` in `jumps.js` — a car whose underside is above
  the other car's roof (1.35 m) passes over it. Cars on the ground, and a
  low hop that lands on a car, collide exactly as before.
- **Ruled out (no obstruction found):** with traffic and police removed,
  no stop on the street surface at any summit (side-wall rule, mound edges,
  `lastLegal` put-back, building boxes); remaining stops were cars driven
  wide off the street edge into kerb props (legitimate obstacles).
- **Evidence:** `tests/hill-crest.test.js` fails without the fix
  (downtown seed 1, tall hill, stopped 7.3 m above a parked car) and passes
  with it; browser drives over every hill, tall ones included, now pass
  except ground-level hits on visible traffic.
- **Browser drives (final run):** DOWNTOWN seed 2 (super, armored): 20/20
  no stop. PORT seeds 1 and 3 and DOWNTOWN seed 5, all five cars, both
  directions: 90 drives, 1 stop — the mini hitting a traffic car on the
  ground at the foot of a PORT hill (height 0, not airborne; a visible,
  legitimate obstacle), after which it still crossed. Earlier "stops" on
  PORT seeds 1/3 were the test's own fault (its run-up start point fell in
  the harbour or inside a shop); the drive script now starts on clear street.
- **Still open:** keep this entry until the reporter confirms in play.

### V2.0 2차 (2026-12-11) — a second cause found and fixed; awaiting confirmation

- **Cause:** things lying on the road past the crest were solid at any
  height. A police wreck (or the target's / boss truck's wreck) is a
  ground solid box with no height test, and the TARGET / COIN RUSH truck
  contact (`resolveTargetContact`) and the boss truck's player contact
  (`contactPlayer`) never compared heights. A car flying over the summit
  hit them in mid air: 24 → 5 m/s at 1.7–3 m above an ordinary hill, up to
  7 m above a tall one (node: every hill of DOWNTOWN 1/2 and PORT 1/3;
  browser: DOWNTOWN seed 2, 10/10 runs, traced with a speed-setter trap).
- **Fix:** `overWreck()` in `jumps.js` (an airborne car more than 1.35 m
  above a wreck's surface passes over it; `passesBarricade` in
  `simulation.js`), and `clearAbove(..., TRUCK_ROOF = 3 m)` for the target
  truck / coin vans and the boss truck. On the ground or in a low hop the
  wreck still blocks; a car under a truck's cab still hits it; the
  MONSTER still climbs wrecks.
- **Evidence:** three new tests in `tests/hill-crest.test.js` (fail without
  the fix: "over the wreck at 2.0 m (24.0 -> 5.4 m/s)", "over the truck at
  7.3 m (24.0 -> 0.6 m/s)"); browser DOWNTOWN seed 2, starter / super /
  armored, every hill both ways: no stop over a wreck (22–32 m/s kept).
  PORT covered in node only. `tests/coinrush.test.js`: its ram helper now
  waits for a van to be back on the road (it rammed a van flying 3 m up).
- **Still open:** keep this entry until the reporter confirms in play.

## V2.0 — 오래된 브라우저 스펙(레거시) 실패: 기준 커밋에서도 실패

V2.0 브랜치 전체 브라우저 스위트(78개): 신규·최근 스펙(v71–v79, 25개)은 모두 통과. 레거시 스펙 13개 파일(game, chaos, pin-arrest, v12–v19, v20-missions)은 브랜치와 기준 커밋 `f2aabea`에서 파일이 동일하며, 기준 커밋에서 같은 스펙을 따로 돌려 비교했습니다.

- 기준 커밋에서 35개 실패, 7개 통과(46분). 파일별 실패: v20-missions 7, v18-police-fix 5, v12 4, chaos 4, game 3, v19-city 2, v16 2, v14 2, v13 2, v18 1, v17 1, v15 1, pin-arrest 1.
- 원인 대부분은 오래 전에 바뀐 화면 문구·요소입니다(예: `START →`→`GAME START →`, `CITY CHAOS`→`도시 탈출`, `#mission-limit`·`#pick-vehicle`·`#pause-exit`·`#mute` 없음).
- 브랜치에서만 실패한 4개 중 2개는 단독 재실행에서 통과(부하에 의한 시간 초과). 나머지 2개(pin-arrest `pinned-1100-evasive-11` 카운트다운 시작 7.0초, v18-police-fix E 코던 계획 없음)는 기준 커밋에서 단독 실행해도 똑같은 값으로 실패합니다. URL에 `?seed`가 없어 매번 새 도시가 생성되므로 결과가 도시에 따라 달라집니다.
- 브랜치에서만 생긴 레거시 실패(회귀)는 없습니다. 레거시 스펙의 단언은 바꾸지 않았습니다.
- 4차(`claude/v20-refine-4`, 2026-12-15) 전체 실행: 레거시 39개 실패. 그중 11개(v18-police-fix 6, v19-city 5)는 영상 녹화용 ffmpeg가 `/opt/pw-browsers`에 없어 페이지 생성 단계에서 실패(환경 문제). v15 첫 테스트는 실행마다 다른 지점에서 실패하며 3차 브랜치에서도 똑같이 실패해 회귀가 아닙니다.
