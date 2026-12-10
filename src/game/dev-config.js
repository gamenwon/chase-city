// Development / QA switches, all in one place. Not production rules:
// each one's release value is the one written here.
//
//   unlimitedItems  every item slot of every car is never used up (the
//                   HUD shows an infinity sign); activation rules, effects
//                   and durations stay as they are, and a timed effect is
//                   still refused while it runs. Release value: false (the
//                   normal 3 / 3 / 3 a game). ?unlimited on the page URL
//                   turns it on for development and QA.
//   unlockChaos     CHAOS MODE open on every map without the GOLD trophy
//                   (?unlockchaos; developers and QA only). Release: false.
//   testBuild       the current build is a test build: the game page opens
//                   CHAOS MODE on every map at start (unlockChaos on), so
//                   testers can play it without earning GOLD first. Add
//                   ?lockchaos to the URL to test the real GOLD lock.
//                   Release value: false (CHAOS locked until GOLD).
//   unlockAllVehicles  every car usable without buying it (?allcars; on with
//                   ?debug, the automated tests' harness, unless ?lockcars).
//                   Release value: false.
//   shopDev         the shop shows the test tools (+points, economy reset).
//                   Release value: false (on in this test build).
export const DEV_CONFIG = {
  unlockAllVehicles: false,
  shopDev: true,
  unlimitedItems: false,
  unlockChaos: false,
  testBuild: true,
};
