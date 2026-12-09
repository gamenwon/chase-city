// Development / QA switches, all in one place. Not production rules:
// flip each back to its release value before shipping.
//
//   unlimitedItems  every item slot of every car is never used up (the
//                   HUD shows an infinity sign); activation rules, effects
//                   and durations stay as they are, and a timed effect is
//                   still refused while it runs. Release value: false.
//                   (?limited on the page URL turns it off for one run;
//                   tests that check the normal one-a-game inventory set
//                   it to false themselves.)
export const DEV_CONFIG = {
  unlimitedItems: true,
};
