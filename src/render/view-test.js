// How big the player's car looks (in review, not approved): test looks
// asked for with ?viewtest=A|B|C. Drawing only. The car's collision
// circle, speed and every rule stay as they are, and the rules keep using
// the game's own camera (police appear just outside THAT view), so a run
// plays the same whichever look is on.
//   car   scale of the player's model      zoom  how much closer the picture is
export const VIEW_TESTS = Object.freeze({
  A: Object.freeze({ car: 1, zoom: 1 }), // as it is
  B: Object.freeze({ car: 1.25, zoom: 1 }),
  C: Object.freeze({ car: 1.15, zoom: 1.1 }),
});
export const viewTest = (id) => VIEW_TESTS[String(id || "").toUpperCase()] || VIEW_TESTS.A;
