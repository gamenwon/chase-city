// The standard for vehicle pictures: what is rendered, from where, how big
// and where the file goes. scripts/vehicle-assets.mjs renders exactly this
// list; screens ask vehicleImage() for a path. See docs/VEHICLE_ASSETS.md.
export const IMAGE_FORMAT = "webp";
// dir: from the car to the camera (the car's front is -z). fov in degrees. The car's box is fitted to
// 88 % of the width or 92 % of the height, whichever comes first.
export const FRAME = Object.freeze({ fov: 34, fillWidth: 0.88, fillHeight: 0.92 });
export const IMAGE_VIEWS = Object.freeze({
  card: { dir: [-0.66, 0.3, -0.7], size: [480, 300] }, // lists, buttons
  front34: { dir: [-0.66, 0.3, -0.7], size: [1600, 1000] }, // the main picture
  rear34: { dir: [0.66, 0.3, 0.7], size: [1600, 1000] },
  side: { dir: [-1, 0.06, 0], size: [1600, 1000] },
  front: { dir: [0, 0.08, -1], size: [1600, 1000] },
  rear: { dir: [0, 0.12, 1], size: [1600, 1000] },
  "front34-shadow": { dir: [-0.66, 0.3, -0.7], size: [1600, 1000], shadow: true }, // ground shadow alone, same frame
});
export const vehicleImage = (id, view = "card", base = import.meta.env?.BASE_URL ?? "/") => `${base}vehicles/${id}/${view}.${IMAGE_FORMAT}`;
