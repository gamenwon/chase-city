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
export const DEV_CONFIG = {
  unlimitedItems: false,
  unlockChaos: false,
};
