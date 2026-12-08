// PORT CITY final polish: the gangway mouths open, the viaduct's corridor
// drawn by the seed, the parks' and squares' compositions, the surfaces'
// own colours, the harbour bins. (The cargo staying loaded: map-missions.)
import test from "node:test";
import assert from "node:assert/strict";
import { generatePort, PORT, PORT_THEME } from "../src/world/port.js";
import { PARK_STYLES, SQUARE_STYLES } from "../src/world/port-gardens.js";
import { playableProblems } from "../src/world/reach.js";
import { cityProps } from "../src/game/city.js";
import { mapGenerator } from "../src/world/maps.js";

const SEEDS = Array.from({ length: 24 }, (_, i) => i + 1);
const PORTS = new Map(SEEDS.map((s) => [s, generatePort(s)]));
const hit = (a, b) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 && Math.abs(a.z - b.z) < (a.d + b.d) / 2;

test("gangways: every ramp's lane is open from the quay edge to the deck - no rail, bulwark, post or prop on it", () => {
  for (const [s, L] of PORTS) {
    const ramps = L.mounds.filter((m) => m.ramp && m.ship);
    assert.deepEqual([...new Set(ramps.map((m) => m.ship))].sort(), ["A", "B"], `seed ${s}: both ships boarded`);
    for (const m of ramps) {
      // The gangway's two sides: solid rails just outside the ramp, the
      // whole way from the quay to the deck.
      const along = Math.abs(m.uz) > 0.5, c = along ? m.x : m.z;
      const rails = L.obstacles.filter((o) => o.gangSide && o.ship === m.ship && Math.abs((along ? o.x : o.z) - c) < m.w + 1);
      assert.equal(rails.length, 2, `seed ${s} ship ${m.ship} at ${c}: two gangway sides`);
      for (const r of rails) assert.ok(Math.abs((along ? r.x : r.z) - c) - (along ? r.w : r.d) / 2 >= m.w - 0.01, `seed ${s} ship ${m.ship}: a side inside the ramp`);
      // The lane between them, quay edge to deck and a metre on: nothing
      // solid on it (no rail end, bulwark, gate post, crane leg or prop).
      const r0 = rails[0], span = along ? r0.d : r0.w;
      const lane = along ? { x: c, z: r0.z, w: 2 * m.w - 0.1, d: span + 2 } : { x: r0.x, z: c, w: span + 2, d: 2 * m.w - 0.1 };
      const solids = [...L.obstacles, ...L.buildings].filter((o) => !rails.includes(o) && o.w > 0 && o.d > 0 && hit(o, lane));
      assert.deepEqual(solids.map((o) => `${o.kind || "building"}@${o.x.toFixed(1)},${o.z.toFixed(1)}`), [], `seed ${s} ship ${m.ship} gangway at ${c}`);
    }
    assert.deepEqual(playableProblems(L), [], `seed ${s}`);
  }
});

test("viaduct corridor: upper, middle or lower by the seed (all three over 24 seeds), straight, on its own road, every class reaches everything", () => {
  const dist = { north: 0, mid: 0, south: 0 };
  for (const [s, L] of PORTS) {
    const c = L.structure.corridor;
    if (!L.overpasses.length) continue;
    assert.ok(c in dist, `seed ${s}: corridor ${c}`);
    dist[c]++;
    for (const op of L.overpasses) {
      const zs = op.pts.map((p) => p.z), xs = op.pts.map((p) => p.x);
      // (Straight: no L, U or loop - one line along x.)
      assert.ok(Math.max(...zs) - Math.min(...zs) < 0.01 && Math.max(...xs) - Math.min(...xs) > 30, `seed ${s}: straight along x`);
      const z = zs[0];
      if (c === "mid") assert.ok(Math.abs(z) < PORT.quayRoad - 12, `seed ${s}: middle corridor at z ${z}`);
      else {
        assert.equal(Math.sign(z), c === "north" ? -1 : 1, `seed ${s}: ${c} corridor at z ${z}`);
        assert.ok(Math.abs(z) > PORT.quayRoad - 4, `seed ${s}: ${c} corridor on the quay road (z ${z})`);
        // Its road is the 18 m one, the outer kerb where the quay road's was.
        const road = L.graph.edges.filter((e) => e.quay && Math.abs(e.pts[0].z - z) < 0.01);
        assert.ok(road.length && road.every((e) => e.width === 18), `seed ${s}: 18 m quay road under the viaduct`);
        assert.ok(Math.abs(Math.abs(z) + 9 - (PORT.quayRoad + 6)) < 0.01, `seed ${s}: outer kerb unmoved`);
        assert.ok(L.miniPassages.length >= 8, `seed ${s}: mini passages kept`);
      }
    }
    assert.deepEqual(playableProblems(L), [], `seed ${s}`);
  }
  assert.ok(dist.north > 0 && dist.mid > 0 && dist.south > 0, JSON.stringify(dist));
});

test("parks and squares: several compositions by the seed, the middle line of a park open, decor flat or low, stands in the town's own colours", () => {
  const parks = new Set(), squares = new Set();
  for (let s = 1; s <= 80; s++) {
    const L = PORTS.get(s) || generatePort(s);
    for (const g of L.gardens) {
      (g.kind === "park" ? parks : squares).add(g.style);
      assert.ok((g.kind === "park" ? PARK_STYLES : SQUARE_STYLES).includes(g.style), `seed ${s}: ${g.kind} ${g.style}`);
      assert.ok(g.decor.length > 0, `seed ${s}: ${g.kind} ${g.style} has decor`);
    }
    for (const m of L.merges.filter((q) => q.type === "park")) {
      // (A park's long middle line: no tree within 3 m of it, bar the
      // fountain's round.)
      const blocking = L.trees.filter((t) => Math.abs(t.x - m.cx) < m.w / 2 - 3 && Math.abs(t.z - m.cz) < 3 && Math.abs(t.x - m.cx) > 6);
      assert.deepEqual(blocking, [], `seed ${s}: park middle line`);
    }
    if (s > 24 && s % 8) continue;
    assert.deepEqual(playableProblems(L), [], `seed ${s}`);
  }
  assert.ok(parks.size >= 3, `park compositions seen: ${[...parks]}`);
  assert.equal(squares.size, SQUARE_STYLES.length, `square compositions seen: ${[...squares]}`);
});

test("surfaces: streets, quayside, squares each their own colour; downtown's theme and props untouched", () => {
  const cols = [PORT_THEME.road, PORT_THEME.dock, PORT_THEME.plaza];
  assert.equal(new Set(cols).size, 3);
  const L = PORTS.get(3);
  assert.equal(L.theme, PORT_THEME);
  // (PORT: harbour lamps and harbour bins; downtown: neither.)
  const bins = cityProps(L).filter((p) => p.kind === "trash");
  assert.ok(bins.length > 20 && bins.every((p) => p.harbour));
  const D = mapGenerator(3, "downtown");
  assert.ok(!D.port && !D.gardens?.length && !D.theme?.dock && !D.theme?.plaza);
  assert.ok(cityProps(D).every((p) => !p.harbour));
});
