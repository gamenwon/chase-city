// Development / QA switches, all in one place. Not production rules:
// each one's release value is the one written here.
//
//   unlimitedItems  every item slot of every car is never used up (the
//                   HUD shows an infinity sign); activation rules, effects
//                   and durations stay as they are, and a timed effect is
//                   still refused while it runs. Release value: false (the
//                   normal 3 / 3 / 3 a game). ?unlimited on the page URL
//                   turns it on for development and QA.
//   unlockChaos     no effect any more: CHAOS MODE is open on every map from
//                   the start (kept for the developer panel's read-out).
//   testBuild       the current build is a test build (sets unlockChaos).
//   unlockAllVehicles  every car usable without buying it (?allcars; on with
//                   ?debug, the automated tests' harness, unless ?lockcars).
//                   Release value: false.
//   unlockModes     TARGET, COIN RUSH, CARGO RUN and ESCAPE open without
//                   their licence (on with ?debug unless ?lockmodes).
//                   Release value: false.
//   shopDev         the shop shows the test tools (+points, economy reset).
//                   Release value: false (on in this test build).
export const DEV_CONFIG = {
  unlockAllVehicles: false,
  unlockModes: false,
  shopDev: true,
  unlimitedItems: false,
  unlockChaos: false,
  testBuild: true,
};
