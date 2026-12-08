// PORT CITY: the town's parks and squares, laid out by the seed (final
// polish). A merged park takes one of four compositions, a fountain square
// one of three, so two of them seldom look alike:
//
//   parks    cross      the gravel cross with the fountain where it meets,
//                       four lawns edged in stone, beds by the fountain
//            promenade  an oval walk round the fountain, a straight walk
//                       end to end, round beds inside the oval
//            diagonal   walks from the four corners and the two ends to
//                       the fountain, beds in the lawns between them
//            garden     a formal garden: two round parterres in gravel
//                       rings either side of the fountain, hedges
//   squares  rings      the paving round the fountain in stone rings,
//                       four flower beds at the corners
//            grove      two rows of trees in iron grates along the square
//            beds       long flower beds with low hedges, a compass rose
//
// The decor (walks, beds, stone edging, rings) is flat or knee-high and
// drawn by render/port.js in the harbour's one merged mesh: the lawns and
// the paving stay drivable everywhere. What stands up - trees, benches,
// lamps, clipped-hedge planters, the fountain - is the usual breakable
// props, placed off the through lanes (the middle line each way stays
// open) and never in a row across the block.
export const PARK_STYLES = Object.freeze(["cross", "promenade", "diagonal", "garden"]);
export const SQUARE_STYLES = Object.freeze(["rings", "grove", "beds"]);
export const GARDEN = Object.freeze({
  gravel: 0xd9c9a3, edge: 0xbfb5a2, soil: 0x5d4128, paved: 0xc9b896, ringDark: 0xa89a84, grate: 0x4a4744,
  flowers: Object.freeze([0xe0457b, 0xf2c230, 0xf4f1e8, 0x9b59d0, 0xf07c2a, 0xd62f2a]),
});

// area: { x0, x1, z0, z1 } inside the pavement. Returns { style, decor,
// items, trees, paved: [[x0, x1, z0, z1]] (cells to pave: the cross only),
// focal: { x, z } (the fountain) }.
export function parkLayout(area, R, style = PARK_STYLES[Math.floor(R() * PARK_STYLES.length)]) {
  const { x0, x1, z0, z1 } = area;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, hw = (x1 - x0) / 2, hd = (z1 - z0) / 2;
  const decor = [], items = [], trees = [], paved = [];
  const IT = (kind, x, z, ry = 0) => items.push({ kind, x, z, y: 0.05, ry });
  const pal = shuffled(GARDEN.flowers, R);
  // (Trees in groups of two or three, a little scattered, never within
  // 3.5 m of the middle line along the block or 8 m of the fountain.)
  const grove = (x, z, n = 3) => {
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + R() * 0.8, r = n > 1 ? 1.9 + R() * 0.6 : 0;
      const t = { x: x + Math.cos(a) * r, z: z + Math.sin(a) * r };
      if (Math.abs(t.z - cz) < 3.5 || Math.hypot(t.x - cx, t.z - cz) < 8 || t.x < x0 + 1 || t.x > x1 - 1 || t.z < z0 + 1 || t.z > z1 - 1) continue;
      trees.push(t);
    }
  };
  // A stone edge round the lawn.
  decor.push({ t: "border", x0: x0 + 0.6, x1: x1 - 0.6, z0: z0 + 0.6, z1: z1 - 0.6 });
  const sides = [-1, 1];
  if (style === "cross") {
    paved.push([x0, x1, cz - 2.2, cz + 2.2], [cx - 6, cx + 6, z0, z1]);
    // Four lawns: each edged, a bed at its corner by the fountain.
    for (const sx of sides)
      for (const sz of sides) {
        const ax = sx < 0 ? x0 + 1 : cx + 6.5, bx = sx < 0 ? cx - 6.5 : x1 - 1;
        const az = sz < 0 ? z0 + 1 : cz + 2.7, bz = sz < 0 ? cz - 2.7 : z1 - 1;
        decor.push({ t: "border", x0: ax, x1: bx, z0: az, z1: bz });
        if (bz - az > 4) decor.push({ t: "bed", x: cx + sx * 9.5, z: (az + bz) / 2, w: 4.2, d: Math.min(2.4, bz - az - 1.6), ry: 0, c: pal[(sx + 1) / 2 + (sz + 1)] });
        grove(cx + sx * (hw - 6), cz + sz * (hd * 0.55), 3);
        IT("planter", cx + sx * 15.5, cz + sz * 3.4, 0);
      }
    for (const sd of sides) {
      for (const dx of [-14, 14]) IT("bench", cx + dx, cz + sd * 3.2, sd > 0 ? Math.PI : 0);
      for (const dx of [-20, -9, 9, 20]) IT("lamp", cx + dx, cz + sd * 2.9, 0);
    }
  } else if (style === "promenade") {
    const rx = hw - 7, rz = Math.max(4.5, hd - 3.2);
    decor.push({ t: "oval", x: cx, z: cz, rx, rz, w: 2.6, c: GARDEN.gravel });
    decor.push({ t: "path", pts: [{ x: x0 + 0.6, z: cz }, { x: x1 - 0.6, z: cz }], w: 3.2, c: GARDEN.gravel });
    decor.push({ t: "disc", x: cx, z: cz, r: 5.4, c: GARDEN.paved }, { t: "ring", x: cx, z: cz, r0: 5.4, r1: 5.9, c: GARDEN.ringDark });
    for (const sx of sides)
      for (const sz of sides) {
        decor.push({ t: "round", x: cx + sx * rx * 0.5, z: cz + sz * Math.min(rz * 0.55, rz - 2.2), r: Math.min(1.8, rz * 0.35), c: pal[(sx + 1) / 2 + (sz + 1)] });
        grove(cx + sx * (hw - 3.2), cz + sz * (hd - 2.6), 2);
        IT("bench", cx + sx * rx * 0.45, cz + sz * (rz + 1.7), sz > 0 ? Math.PI : 0);
      }
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + Math.PI / 6;
      IT("lamp", cx + Math.cos(a) * (rx + 1.8), cz + Math.sin(a) * (rz + 1.8), 0);
    }
    for (const sx of sides) for (const sz of sides) IT("planter", (sx < 0 ? x0 : x1) - sx * 2.4, cz + sz * 3.1, Math.PI / 2);
  } else if (style === "diagonal") {
    const ends = [[x0 + 1, z0 + 1], [x1 - 1, z0 + 1], [x0 + 1, z1 - 1], [x1 - 1, z1 - 1]];
    for (const [ex, ez] of ends) decor.push({ t: "path", pts: [{ x: ex, z: ez }, { x: cx, z: cz }], w: 2.4, c: GARDEN.gravel });
    for (const sx of sides) decor.push({ t: "path", pts: [{ x: cx + sx * (hw - 0.6), z: cz }, { x: cx, z: cz }], w: 2.4, c: GARDEN.gravel });
    decor.push({ t: "disc", x: cx, z: cz, r: 6, c: GARDEN.paved }, { t: "ring", x: cx, z: cz, r0: 6, r1: 6.5, c: GARDEN.ringDark });
    // In each of the lawns between the walks (above and below the middle
    // walk, either side): a long bed along the walk and a group of trees.
    for (const sx of sides)
      for (const sz of sides) {
        const u = hw * 0.55, v = hd * 0.5;
        // (Along the corner walk beside it.)
        const ry = -Math.atan2(hd - 1, hw - 1) * sx * sz;
        decor.push({ t: "bed", x: cx + sx * u, z: cz + sz * (v * 0.45), w: 5.5, d: 1.4, ry, c: pal[(sx + 1) / 2 + (sz + 1)] });
        grove(cx + sx * hw * 0.45, cz + sz * (hd - 2.4), 2);
        grove(cx + sx * (hw - 4), cz + sz * hd * 0.45, 1);
        IT("bench", cx + sx * 8.5, cz + sz * 4.2, sz > 0 ? Math.PI : 0);
        IT("lamp", cx + sx * (hw * 0.7), cz + sz * 1.9, 0);
      }
    for (const sx of sides) for (const sz of sides) IT("planter", cx + sx * (hw - 2.4), cz + sz * 2.6, Math.PI / 2);
  } else {
    // garden: the long walk, the fountain's round, two parterres.
    decor.push({ t: "path", pts: [{ x: x0 + 0.6, z: cz }, { x: x1 - 0.6, z: cz }], w: 3, c: GARDEN.gravel });
    decor.push({ t: "disc", x: cx, z: cz, r: 5.2, c: GARDEN.paved });
    const pr = Math.min(6.8, hd - 1.6);
    for (const sx of sides) {
      const px = cx + sx * hw * 0.52;
      decor.push({ t: "ring", x: px, z: cz, r0: pr - 1.8, r1: pr, c: GARDEN.gravel });
      decor.push({ t: "round", x: px, z: cz, r: Math.max(1.6, pr - 2.6), c: pal[sx > 0 ? 0 : 1], ring: pal[sx > 0 ? 2 : 3] });
      // Hedges along the long sides, in short lengths with gaps.
      for (const sz of sides) {
        IT("planter", px - 3.2, cz + sz * (hd - 1.4), 0);
        IT("planter", px + 3.2, cz + sz * (hd - 1.4), 0);
        IT("bench", px, cz + sz * (pr + 1.0), sz > 0 ? Math.PI : 0);
      }
      grove(cx + sx * (hw - 3), cz + (hd - 2.6), 2);
      grove(cx + sx * (hw - 3), cz - (hd - 2.6), 2);
      grove(cx + sx * 9, cz + (sx > 0 ? 1 : -1) * (hd - 2.2), 1);
      for (const sz of sides) IT("lamp", cx + sx * 6.2, cz + sz * 2.2, 0);
    }
  }
  return { style, decor, items, trees, paved, focal: { x: cx, z: cz } };
}

// A fountain square's decor (the module's open part: x0..x1, z0..z1, the
// fountain at fx, fz). Items and trees as above; nothing within 3 m of the
// fountain's lines either way.
export function squareLayout(area, fx, fz, R, style = SQUARE_STYLES[Math.floor(R() * SQUARE_STYLES.length)]) {
  const { x0, x1, z0, z1 } = area;
  const hd = (z1 - z0) / 2;
  const decor = [], items = [], trees = [];
  const pal = shuffled(GARDEN.flowers, R);
  if (style === "rings") {
    for (const [r0, r1, c] of [[3.4, 3.9, GARDEN.ringDark], [6.2, 6.6, GARDEN.ringDark], [6.6, 7.4, GARDEN.paved], [9.4, 9.8, GARDEN.ringDark]])
      if (r1 < hd + 0.4 && r1 < (x1 - x0) / 2 - 0.5) decor.push({ t: "ring", x: fx, z: fz, r0, r1, c });
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) {
        const bx = fx + sx * Math.min(13, (x1 - x0) / 2 - 3), bz = fz + sz * (hd - 1.6);
        if (bx < x0 + 2 || bx > x1 - 2) continue;
        decor.push({ t: "bed", x: bx, z: bz, w: 4.6, d: 1.6, ry: 0, c: pal[(sx + 1) / 2 + (sz + 1)] });
      }
  } else if (style === "grove") {
    for (const sz of [-1, 1])
      for (let x = x0 + 3.5; x <= x1 - 3.5; x += 7) {
        if (Math.abs(x - fx) < 7) continue;
        const z = fz + sz * (hd - 1.8);
        decor.push({ t: "ring", x, z, r0: 0.7, r1: 1.15, c: GARDEN.grate }, { t: "disc", x, z, r: 0.7, c: GARDEN.soil });
        trees.push({ x, z });
        if (R() < 0.5) items.push({ kind: "bench", x: x + 3.5, z: z - sz * 1.4, y: 0.05, ry: sz > 0 ? Math.PI : 0 });
      }
  } else {
    // Long beds parallel to the square's length, a hedge planter at each
    // end, the compass rose round the fountain.
    for (const sz of [-1, 1]) {
      const z = fz + sz * (hd - 1.5);
      for (const sx of [-1, 1]) {
        const a = sx < 0 ? x0 + 1.5 : fx + 3.6, b = sx < 0 ? fx - 3.6 : x1 - 1.5;
        if (b - a < 4) continue;
        // (Long ones in two, a gap to walk - and drive - through.)
        const n = b - a > 16 ? 2 : 1, L = (b - a - (n - 1) * 3) / n;
        for (let k = 0; k < n; k++) decor.push({ t: "bed", x: a + L / 2 + k * (L + 3), z, w: L, d: 1.4, ry: 0, c: pal[(sx + 1) / 2 + (sz + 1)] });
        // (A hedge planter at the outer end.)
        items.push({ kind: "planter", x: sx < 0 ? a + 0.2 : b - 0.2, z: z - sz * 1.9, y: 0.05, ry: 0 });
      }
    }
    decor.push({ t: "rose", x: fx, z: fz, r: Math.max(3.4, Math.min(7.2, hd - 2.6, (x1 - x0) / 2 - 1)), c: GARDEN.ringDark, c2: GARDEN.paved });
  }
  // (A square too short for its rows of trees: the stone rings instead.)
  if (!decor.length && style !== "rings") return squareLayout(area, fx, fz, R, "rings");
  return { style, decor, items, trees };
}

function shuffled(a, R) {
  const o = [...a];
  for (let k = o.length - 1; k > 0; k--) {
    const m = Math.floor(R() * (k + 1));
    [o[k], o[m]] = [o[m], o[k]];
  }
  return o;
}
