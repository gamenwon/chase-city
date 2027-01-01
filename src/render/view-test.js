// How big the vehicles look (in review, not approved): test looks asked
// for with ?viewtest=A|B|C. Drawing only. Every collision, speed and rule
// stays as it is, and the rules keep using the game's own camera (police
// appear just outside THAT view), so a run plays the same whichever look
// is on.
//   car   scale of every vehicle: the player's, police, traffic, parked
//         cars, the target truck, carriers, the boss, the decoy, wrecks
//         and the sites' vehicles
//   zoom  how much closer the picture is
export const VIEW_TESTS = Object.freeze({
  A: Object.freeze({ car: 1, zoom: 1 }), // as it is
  B: Object.freeze({ car: 1.25, zoom: 1 }),
  C: Object.freeze({ car: 1.15, zoom: 1.1 }),
  // 13th round (integration): phones' default, with the look-ahead camera.
  R13: Object.freeze({ car: 1, zoom: 1.2 }),
});
// The look now in use, read by everything that draws a vehicle.
export const look = { ...VIEW_TESTS.A };
export const setLook = (id) => Object.assign(look, VIEW_TESTS[String(id || "").toUpperCase()] || VIEW_TESTS.A);
// A vehicle model at the size in use (over the scale it was built with).
export const sizeVehicle = (model, k = 1) => model.scale.setScalar((model.userData.builtScale ??= model.scale.x || 1) * look.car * k);
