# Legacy browser specs

Browser specs written for earlier versions of the game (V1.2–V1.9) whose
premises the current game no longer has. They are **kept unchanged** (moved
here, not edited and not deleted) so the history of what each version was
checked for stays runnable, but they are not part of the default browser run
(`npm run test:browser`, `playwright.config.js` → `tests/browser`).

Run them with their own config (same dev server, browsers and projects as the
current suite):

```sh
npm run test:browser:legacy                      # all projects
npx playwright test -c playwright.legacy.config.js --project=desktop-chromium
```

A legacy spec that fails is **not** a game defect by itself. Each was
checked in the 7th round (2026-12-28, commit on `claude/v20-r7-stability`):
the failing step depends on something listed below that the current game
replaced on purpose. When a legacy spec covers behaviour that still exists,
the current suite has its own spec for it (right column).

| Spec | Tests | Why it is legacy (verified failing step) | Current coverage |
|---|---|---|---|
| `game.spec.js` | 3 | Opens on the old mission briefing and expects `#start` to read `START →` and a `500` reward line. Since V2.0 `?debug` opens the main screen (`#home`) whose button reads `GAME START →`; there is no briefing. | `chaos.spec.js`, `v20-missions.spec.js`, `v72-menus.spec.js` |
| `v12.spec.js` | 4 | Uses the HUD mute button `#mute` (removed in v71: sound is in the options popup) and the old per-building meshes `renderer.buildings[i].mesh.material` (buildings are batched/modular since V2.0, `mesh` is undefined). | `v71-hud.spec.js`, `v72-menus.spec.js` (sound switches, saved) |
| `v13.spec.js` | 2 | Drives `stageDriver()` / looks up buildings on the **old fixed 30 m downtown grid** (`scripts/pursuit.js` loop at ±60/±90 m; a building at x 0–15, z 15–25). Since V2.1 every run builds a generated city, so the route drives into buildings (the run is over at 10.2 s game time; the test needs ≥ 41 s) and the building lookup is `undefined`. | `v79-chaos.spec.js`, `chaos.spec.js`, node `tests/long-play-perf.test.js` |
| `v14.spec.js` | 1 (`:58`) | After ESCAPED it presses `#start` to retry (old result flow). The result screen's retry is `#restart` (`RETRY →`) now; `#start` is behind the overlay, so the click times out. (`v14.spec.js:2` still passes and stays in this file with its sibling.) | `v20-missions.spec.js` (result screen, retry) |
| `v15.spec.js` | 2 | `:2` expects `#start` to read `RESTART →` on BUSTED (now `#restart`, `RETRY →`). `:84` counts visible flame meshes of a wreck (expects 5); since the V2.0 instanced wreck batches every part mesh is hidden (`render/wrecks.js`, `m.visible = false`) and drawn by its batch, so the count is 0 with the fire on screen. It also calls `planBarricade()` at a hard-coded spot and puts the result in `s.barricades` unchecked: in a generated city that spot can have no street, `planBarricade` returns `null`, and the test's `[null]` crashes `navigation.bypassInputs` (`null.x`). The game itself only adds a barricade `if (b)` (`game/barricades.js`), so this cannot happen in play. | `v79-chaos.spec.js`, node `tests/v15.test.js` |
| `v16.spec.js` | 2 | `:23` expects the player to start at `{x: 0, z: 8}` (old fixed spawn). `:166` "visits" each wreck by setting `cameraRig.follow`; the current camera rig follows the player, so the camera never moves and wrecks off screen never get a render slot (39 of 42). Checked: with the real camera following the player next to each of those wrecks, every one gets its slot (40/40, seed 5). | node `tests/long-play-perf.test.js`, `tests/wreck-elevation.test.js` |
| `v17.spec.js` | 1 | V1.7 natural-chase stages: retries with `#start` after a result (old flow) and steers the old grid route; times out (10 min). | `v79-chaos.spec.js` |
| `v18.spec.js` | 1 | Same as v17 for V1.8 (times out at 15 min on the `#start` retry). | `v79-chaos.spec.js` |
| `v18-police-fix.spec.js` | 6 | The V1.8 police scenarios A–E start the player and the police at **fixed coordinates of the old downtown grid** (a building face at x −40.4, the street z = 0 at x −100, the junction (30, 30)). The page opens a generated city with no seed, so those points are somewhere else every run: A, B, B2, E get no cordon plan (`plan` undefined, no arrest), and in D one car stops against a wall at (30, 35) instead of the T-bone while the city's own chain reactions (a building collapse, parked cars) add 6 more blasts (8, expects 2; the third car survives at 100 %, as the rule wants). Which of them pass depends on the city of that run: in the 7th-round baseline C passed and D failed, in the legacy run C failed and D passed (A, B, B2, E failed both times). Until the 7th round these 6 never ran here (environment: video needs Playwright's ffmpeg, see below). | `v79-chaos.spec.js`, node `tests/v18.test.js`, `tests/pin-arrest.test.js` |
| `v19-city.spec.js` | 4 | The V1.9 city scenarios assume streets every 30 m (`Math.round(z / 30) * 30`), a crossing at x 2.75 / z 40 and a traffic lane on z = 0 — the old grid — so the bin and tree are approached from inside a block (`end` undefined, no fallen tree) and the three pedestrians are often not on the car's way (0 of 3 react in the baseline run; in the legacy run they were, and that test passed). The traffic test also expects no `blast` explosion: V1.9's "traffic is pushed, never explodes" was replaced by the CHAOS chain reactions (`game/blast.js`). Never ran here before the 7th round (video, see below). The file's performance test is still current and stays in the default suite as `tests/browser/v19-city-perf.spec.js`. | node `tests/v19.test.js`, `tests/chaos-stability.test.js` |
| `pin-arrest-oldgrid.spec.js` | 1 | The `pinned-390-roads-9` case of `tests/browser/pin-arrest.spec.js`, moved out on its own. Its fixture is a moment recorded on the old fixed downtown grid (code `755c310`): the walls that boxed the car in are that grid's buildings. The browser game now builds a generated city for the run, so those walls are not there and the car drives away (160 m in 18 s, seed 2139172437): not arresting it is correct. The same fixture is still checked on the old grid by node `tests/pin-arrest.test.js` (`createLayout()`), and the browser keeps the two cases that do not depend on the walls (`pinned-1100-evasive-11`, boxed in by the police cars alone; `stuck-open-1100-roads-8`). | node `tests/pin-arrest.test.js`, `tests/browser/pin-arrest.spec.js` |

## Video (environment)

`v18-police-fix.spec.js` and `v19-city.spec.js` film their runs as evidence
(no assertion reads the video). Playwright records through its own pinned
ffmpeg build (`<PLAYWRIGHT_BROWSERS_PATH>/ffmpeg-<revision>/`, revision from
`playwright-core/browsers.json`, 1013 for Playwright 1.65). Where that build
is missing, every page of a filmed test used to fail at `newPage()` before
the test ran ("Executable doesn't exist"), which hid what the tests check.
`tests/browser-support/env.js` now asks for video only when that ffmpeg
exists (and prints a warning otherwise); set `PW_REQUIRE_VIDEO=1` to make a
missing ffmpeg an error, e.g. when regenerating `docs/evidence/`. No check
was removed.

Shared helpers: `tests/browser-support/` (config, Chromium path, video, the
pin-arrest staging).
