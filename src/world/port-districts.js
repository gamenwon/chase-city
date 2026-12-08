// PORT CITY: the harbour town's own facilities (no fuel station, no gas
// depot, no downtown park). Placed by the seed on the town's blocks and
// along the two quays; everything here is breakable or explodes through
// the shared hazard / blast systems (preview/locations/hazards.js).
//
//   blocks     distillery   a stone rum distillery and a timber barrel
//                           warehouse along the quay street, a cobbled yard
//                           behind with copper stills and racked oak barrels
//                           (explosive, they chain)
//              shipyard     a boat workshop at one end, the slipway with a
//                           boat half built under a timber crane, planks,
//                           sawhorses, tar kegs
//              plaza        a European fountain square: the fountain, a
//                           café with tables and parasols, benches, flower
//                           beds, lamps
//   waterfront zones between the gangways, cranes and the pier mouth, with
//              driving room between them:
//              fish         fish market stalls, fish boxes, nets, pots
//              boats        a boat yard: 4-8 fishing boats on stands, nets,
//                           rope, barrels, explosive tar kegs
//              repair       a boat on stands being mended, planks, kegs
//              cargo        crate stacks, barrels, a capstan
//              cafe         a waterfront café (one on the whole harbour)
export const MODULE_TYPES = Object.freeze(["distillery", "shipyard", "plaza"]);
export const ZONE_TYPES = Object.freeze(["fish", "boats", "repair", "cargo", "cafe"]);

// One module on block b (interior x0..x1, z0..z1, after the pavement).
// out: { buildings, FL(kind, x, z, ry, extra), IT(kind, x, z, ry), hz(type,
// x, z, ry, extra), solids, plaza(x0, x1, z0, z1), cranes }
export function portModule(type, b, R, out, side = 2.4) {
  const x0 = b.kx0 + side, x1 = b.kx1 - side, z0 = b.kz0 + side, z1 = b.kz1 - side;
  const W = x1 - x0, D = z1 - z0;
  // v: inward from the quay street (the block's outer side).
  const o = b.cz < 0 ? 1 : -1, zo = b.cz < 0 ? z0 : z1;
  const Z = (v) => zo + o * v;
  const zr = (va, vb) => [Math.min(Z(va), Z(vb)), Math.max(Z(va), Z(vb))];
  const face = o > 0 ? Math.PI : 0; // (facing the quay street)
  const flip = R() < 0.5; // (which end what stands at)
  const X = (u) => (flip ? x1 - u : x0 + u);
  const xr = (ua, ub) => [Math.min(X(ua), X(ub)), Math.max(X(ua), X(ub))];
  const bld = (ua, ub, va, vb, h, extra) => {
    const [a0, a1] = xr(ua, ub), [c0, c1] = zr(va, vb);
    out.buildings.push({ x: (a0 + a1) / 2, z: (c0 + c1) / 2, w: a1 - a0, d: c1 - c0, h, color: Math.floor(R() * 6), style: "historic", ...extra });
  };
  const yard = (ua, ub, va, vb) => {
    const [a0, a1] = xr(ua, ub), [c0, c1] = zr(va, vb);
    out.plaza(a0, a1, c0, c1);
  };
  if (type === "distillery") {
    // The hall (stone, chimney) and the barrel warehouse (timber), a 4 m
    // lane between them from the quay street into the yard.
    const hw = Math.round(W * 0.5), ww = Math.round(W * 0.32);
    bld(0, hw, 0, 7.5, 8.5, { district: "industrial", distillery: true });
    bld(W - ww, W, 0, 7.5, 6.5, { district: "industrial", warehouse: true, barrelStore: true });
    yard(0, W, 7.5, D);
    yard(hw, W - ww, 0, 7.5);
    // Copper stills before the hall, barrel racks before the warehouse and
    // along the yard, loose barrels and crates.
    out.hz("still", X(2.6), Z(9.6), face);
    out.hz("still", X(hw - 2.6), Z(9.6), face);
    out.hz("barrels", X(W - ww / 2), Z(9.4), 0);
    out.hz("barrels", X(W / 2 + 0.5), Z(D - 1.6), 0);
    out.hz("barrels", X(2.4), Z(D - 1.6), 0);
    for (const [u, v] of [[hw + 1.2, 3], [hw + 2.8, 6.2], [W - 1, D - 3.5], [hw - 0.8, D - 1.2], [W * 0.62, 12.2]]) out.FL("barrel", X(u), Z(v), R() * 3);
    out.FL("woodCrate", X(W - 1.2), Z(D - 1.2), 0.2);
    out.FL("woodCrate", X(W - 2.4), Z(D - 1.1), 0);
    out.IT("lamp", X(hw + 0.6), Z(0.4), 0);
    return { kind: type, x: b.cx, z: b.cz, area: [x0, x1, z0, z1] };
  }
  if (type === "shipyard") {
    // The workshop (timber, street to street) at one end; the slipway.
    const sw = 8;
    bld(0, sw, 0, D, 7, { district: "industrial", warehouse: true, workshop: true });
    yard(sw, W, 0, D);
    const cx = (X(sw) + X(W)) / 2, cz = Z(D / 2);
    out.hz("hull", cx, cz, 0);
    // The timber crane straddling the slip (its feet solid).
    const fu = Math.min(5.2, (W - sw) / 2 - 0.9), fv = Math.min(4.4, D / 2 - 0.8);
    out.cranes.push({ x: cx, z: cz, h: 9, footU: fu, footV: fv, S: 2 * fv });
    // Planks, sawhorses, a net heap, tar kegs (explosive) by the shed.
    out.FL("lumber", X(sw + 2.2), Z(1.4), 0);
    out.FL("lumber", X(W - 2.0), Z(D - 1.3), 0);
    out.FL("sawhorse", X(sw + 1.6), Z(D - 1.6), 0.3);
    out.FL("sawhorse", X(W - 1.4), Z(1.8), 1.2);
    out.FL("ropeCoil", X(sw + 1.0), Z(D / 2 + 3.4), 0); // (clear of the passage through the workshop)
    out.FL("barrel", X(W - 0.9), Z(D / 2 + 2.5), 0);
    out.hz("keg", X(sw + 1.1), Z(D / 2 - 2.6), 0);
    out.hz("keg", X(W - 1.0), Z(D / 2 - 2.4), 0);
    return { kind: type, x: b.cx, z: b.cz, area: [x0, x1, z0, z1] };
  }
  // The fountain square: the café at one end (outer corner), the rest
  // paved, the fountain in the middle of the open part.
  const cw = 6.5, cd = Math.min(9, D * 0.6);
  bld(0, cw, 0, cd, 7, { district: "harbour", cafe: true });
  yard(cw, W, 0, D);
  yard(0, cw, cd, D);
  const fx = (X(cw) + X(W)) / 2, fz = Z(D / 2);
  out.hz("fountain", fx, fz, 0);
  // Benches facing the fountain, flower beds and lamps at the corners of
  // the open square, café tables before the café.
  const r = Math.min(4.6, (W - cw) / 2 - 1.2);
  for (const [dx, dz, ry] of [[r, 0, -Math.PI / 2], [-r, 0, Math.PI / 2], [0, D / 2 - 1.2, Math.PI], [0, -(D / 2 - 1.2), 0]]) out.IT("bench", fx + dx, fz + dz, ry);
  const ex = Math.abs(X(W) - fx) - 1.2, ez = D / 2 - 1.3;
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    out.IT("planter", fx + sx * ex, fz + sz * ez, sx * sz > 0 ? 0 : Math.PI / 2);
    out.IT("lamp", fx + sx * (ex - 1.6), fz + sz * (ez + 0.2), 0);
  }
  const AW = [0xd62f2a, 0x2f6b4f, 0x2f4f7a, 0xe0a020];
  for (let k = 0; k < 3; k++) {
    const x = X(1.6 + (k % 2) * 3.2), z = Z(cd + 1.8 + Math.floor(k / 2) * 3.2);
    if (Math.abs(z - Z(D)) < 1.2) continue;
    out.FL("table", x, z);
    out.FL("chair", x - 0.8, z, Math.PI / 2, { color: AW[k % 4] });
    out.FL("chair", x + 0.8, z, -Math.PI / 2, { color: AW[k % 4] });
    out.FL("parasol", x, z + 0.1, 0, { color: AW[(k + 1) % 4] });
  }
  // (The open part, for its decor: port-gardens.js.)
  const [sa0, sa1] = xr(cw, W);
  return { kind: type, x: b.cx, z: b.cz, area: [x0, x1, z0, z1], square: { x0: sa0, x1: sa1, z0, z1, fx, fz } };
}

// The waterfront between the gangways, the cranes and the pier mouth:
// split into zones (gaps between them to drive through), typed by the
// seed: a fish market and a boat yard on every quay, the rest repair,
// cargo or (once on the whole harbour) a café.
export function waterfrontZones(free, R) {
  // free: [{ sd, a0, a1 }] (spans along x on quay sd, already clear of the
  // gangway mouths, cranes and the pier mouth).
  const GAP = 5;
  const zones = [];
  for (const f of free) {
    const len = f.a1 - f.a0;
    if (len < 9) continue;
    const n = Math.max(1, Math.round(len / 30));
    const step = (len - GAP * (n - 1)) / n;
    for (let k = 0; k < n; k++) zones.push({ sd: f.sd, a0: f.a0 + k * (step + GAP), a1: f.a0 + k * (step + GAP) + step });
  }
  let cafe = false;
  for (const sd of [-1, 1]) {
    const mine = zones.filter((z) => z.sd === sd).sort((p, q) => q.a1 - q.a0 - (p.a1 - p.a0));
    // (The two longest: the fish market and the boat yard, which is which
    // by the seed; the rest shuffled.)
    const firstFish = R() < 0.5;
    mine.forEach((z, i) => {
      if (i === 0) z.type = firstFish ? "fish" : "boats";
      else if (i === 1) z.type = firstFish ? "boats" : "fish";
      else {
        const pool = cafe ? ["repair", "cargo"] : ["repair", "cargo", "cafe"];
        z.type = pool[Math.floor(R() * pool.length)];
        if (z.type === "cafe") cafe = true;
      }
    });
  }
  return zones.filter((z) => z.type);
}
