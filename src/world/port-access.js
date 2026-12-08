// PORT CITY access: the ways every car must be able to take (the gangways
// and their mouths on deck, each deck's loop, the lighthouse piers' strips,
// mouths and loops) and the CARGO RUN delivery zones (on each ship's deck
// and round each lighthouse). Shared by the generator (which keeps
// explosives off these ways and sizes them) and CARGO RUN (which puts its
// zones where they say).
//
// Sizing, from the cars themselves (vehicles.js): the widest player car is
// about 2.3 m across, a police car 2.1 m, and the tightest turning circle
// of an ordinary car about 11 m across at chase speed. A lighthouse strip
// of 12 m takes two cars side by side with a metre and more either side;
// the loop round a tower is 12 m wide, so a car turns on it without its
// nose reaching the lawn or the plaza beyond.
// (No import of port.js: it imports this module. The port's own sizes it
// needs, kept equal to PORT's by a test.)
export const PORT_SIZES = Object.freeze({ quay: 52, deckH: 4, lane: 7, gangwayW: 4.5 });
const PORT = PORT_SIZES;

export const ACCESS = Object.freeze({
  pierW: 12, // the lighthouse strip (was 9)
  loopW: 12, // the lighthouse loop road (was 10)
  deckLane: 7, // a deck loop lane kept clear of explosives
  // Explosives are kept this far off an access way's edge.
  margin: 1.2,
  // Explosives round a lighthouse: none closer than this to each other.
  lighthouseSpacing: 12,
  zone: Object.freeze({ W: 13, D: 8 }), // a delivery zone's frame
});

// Breakables that go up (hazards.js). Masts, deckhouses, boats, hulls and
// fountains only break.
export const EXPLOSIVE = new Set(["keg", "magazine", "powder", "drums", "barrels", "tank", "hazmat", "still", "pump", "cart"]);

// A ship's unloading zone: on its deck, on the lane nearer the quay,
// between its gangways (both ways on lead to it).
export function shipZone(ship) {
  const [g0, g1] = [...ship.gangways].sort((a, b) => a - b);
  const sd = ship.side || Math.sign(ship.z) || 1;
  return { x: (g0 + g1) / 2, z: ship.z - sd * PORT.lane, y: ship.deckH ?? PORT.deckH, sd, kind: "ship" };
}

// A lighthouse's unloading zone: on its loop road, the middle of the side
// across the tower from the platform's way in (the loop's third side:
// round the tower either way from the strip; the CARGO RUN package that
// waits on the platform lies on the side beside it, b-c), at ground level.
export function lighthouseZone(pier) {
  const [, , c, d] = pier.loop;
  const L = pier.light;
  const x = (c[0] + d[0]) / 2, z = (c[1] + d[1]) / 2;
  // (sd: outward from the tower; the side runs along x.)
  return { x, z, y: 0, sd: Math.sign(z - L.z) || 1, kind: "lighthouse" };
}

const rect = (x0, x1, z0, z1, kind) => ({ x0: Math.min(x0, x1), x1: Math.max(x0, x1), z0: Math.min(z0, z1), z1: Math.max(z0, z1), kind });

// The access ways, as rectangles (axis-aligned: every way in the port is).
// ships: [{ side, z, beam, gangways }], piers: [{ x, w, mz, plat, loop, light }].
export function accessAreas(ships, piers, quay = PORT.quay) {
  const out = [];
  for (const s of ships) {
    const sd = s.side, zN = s.z - sd * s.beam, [ga, gb] = [...s.gangways].sort((p, q) => p - q);
    // (The loop's lanes: 7 m, two cars abreast, on the nav's 10 m way.)
    const zA = s.z - sd * PORT.lane, zB = s.z + sd * PORT.lane, half = ACCESS.deckLane / 2;
    for (const g of s.gangways) {
      // The gangway itself and its mouth on deck (up to the loop).
      out.push({ ...rect(g - PORT.gangwayW - 1, g + PORT.gangwayW + 1, sd * quay, zN, "gangway"), ship: s.id });
      out.push({ ...rect(g - PORT.gangwayW - 2.5, g + PORT.gangwayW + 2.5, zN - sd * 0.5, zA, "mouth"), ship: s.id });
    }
    // The deck loop: two lanes along the ship, one across at each gangway.
    out.push({ ...rect(ga - half, gb + half, zA - half, zA + half, "deckLoop"), ship: s.id });
    out.push({ ...rect(ga - half, gb + half, zB - half, zB + half, "deckLoop"), ship: s.id });
    for (const x of [ga, gb]) out.push({ ...rect(x - half, x + half, zA, zB, "deckLoop"), ship: s.id });
    const z = shipZone(s);
    // (The zone's frame lies on the quay-side lane, 13 x 8 m: kept clear
    // with a metre either end, half a metre either side.)
    out.push({ ...rect(z.x - ACCESS.zone.W / 2 - 1, z.x + ACCESS.zone.W / 2 + 1, z.z - ACCESS.zone.D / 2 - 0.5, z.z + ACCESS.zone.D / 2 + 0.5, "zone"), ship: s.id });
  }
  piers.forEach((P, i) => {
    const hw = P.w / 2, qz = P.mz * quay, pz = P.mz > 0 ? P.plat.z0 : P.plat.z1;
    // The strip, its mouth on the quay and where it comes onto the platform.
    out.push({ ...rect(P.x - hw, P.x + hw, qz, pz, "strip"), pier: i });
    out.push({ ...rect(P.x - hw - 6, P.x + hw + 6, qz - P.mz * 8, qz + P.mz * 2, "stripMouth"), pier: i });
    // The loop round the tower (12 m) and its corners (room to turn).
    const lh = ACCESS.loopW / 2;
    for (let k = 0; k < 4; k++) {
      const [p, q] = [P.loop[k], P.loop[(k + 1) % 4]];
      out.push({ ...rect(Math.min(p[0], q[0]) - lh, Math.max(p[0], q[0]) + lh, Math.min(p[1], q[1]) - lh, Math.max(p[1], q[1]) + lh, "loop"), pier: i });
    }
    const z = lighthouseZone(P);
    out.push({ ...rect(z.x - 9, z.x + 9, z.z - 9, z.z + 9, "zone"), pier: i });
  });
  return out;
}

// Does a breakable with this footprint (centre, half extents, turned ry)
// reach into any of these areas (with the margin)?
export function inAccess(areas, h, half = [0.9, 0.9], margin = ACCESS.margin) {
  const along = Math.abs(Math.sin(h.ry || 0)) > 0.5;
  const hx = (along ? half[1] : half[0]) + margin, hz = (along ? half[0] : half[1]) + margin;
  return areas.find((a) => h.x + hx > a.x0 && h.x - hx < a.x1 && h.z + hz > a.z0 && h.z - hz < a.z1) || null;
}

// The whole lighthouse district (for counting): platform, strip and mouth.
export function lighthouseArea(P, quay = PORT.quay, pad = 6) {
  const qz = P.mz * quay;
  return [rect(P.plat.x0 - pad, P.plat.x1 + pad, P.plat.z0 - pad, P.plat.z1 + pad), rect(P.x - P.w / 2 - pad - 6, P.x + P.w / 2 + pad + 6, qz - P.mz * 14, P.mz > 0 ? P.plat.z0 : P.plat.z1)];
}
