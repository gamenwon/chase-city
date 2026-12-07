// Map composition weights (map diversity pass): every session draws a
// tendency for its map from the session seed, not a fixed template. Four
// weights in 0..1 steer the structural generator:
//
//   elevated  how many elevated roads (and how high), more avenues
//   hill      how many hill streets, how high they roll
//   dense     narrow lanes, smaller blocks, taller and tighter buildings,
//             more MINI passages, fewer open blocks
//   open      wider streets, merged long blocks, plazas and parks, lower
//             buildings
//
// One tendency leads (Elevated-Road Dominant, Hill Dominant, Dense Urban,
// Open Road) or none does (Balanced Mixed); a second one may rise with it,
// so in-between maps happen too. All draws stay inside validated ranges
// (RANGES); the generator still validates every map and regenerates a bad
// one. Shared by every procedural map (DOWNTOWN, PORT CITY; later maps can
// read the same profile).
function mulberry32(a) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const PROFILES = Object.freeze(["elevated", "hill", "dense", "open", "balanced"]);
export const PROFILE_LABEL = Object.freeze({
  elevated: "Elevated-Road Dominant",
  hill: "Hill Dominant",
  dense: "Dense Urban",
  open: "Open Road",
  balanced: "Balanced Mixed",
});
// Validated ranges of each weight (lead / support / background).
export const RANGES = Object.freeze({ lead: [0.75, 1], second: [0.5, 0.75], base: [0.15, 0.5], balanced: [0.4, 0.62] });
const KEYS = ["elevated", "hill", "dense", "open"];

export function composition(seed, salt = 0x9e3779b9) {
  const R = mulberry32(((seed >>> 0) ^ salt) >>> 0);
  const lerp = ([a, b]) => a + (b - a) * R();
  const label = PROFILES[Math.floor(R() * PROFILES.length)];
  const w = {};
  if (label === "balanced") for (const k of KEYS) w[k] = lerp(RANGES.balanced);
  else {
    for (const k of KEYS) w[k] = lerp(RANGES.base);
    w[label] = lerp(RANGES.lead);
    // A second tendency now and then (dense and open pull against each
    // other: never both high).
    if (R() < 0.55) {
      const others = KEYS.filter((k) => k !== label && !(label === "dense" && k === "open") && !(label === "open" && k === "dense"));
      w[others[Math.floor(R() * others.length)]] = lerp(RANGES.second);
    }
  }
  for (const k of KEYS) w[k] = Math.round(w[k] * 100) / 100;
  return { label, name: PROFILE_LABEL[label], ...w };
}
