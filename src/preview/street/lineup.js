// The cars nobody drives, brought together round the player's: the game's
// own drawing, camera and light, everything standing still. For the review.
export const LINEUPS = Object.freeze({ police: "경찰", traffic: "일반", port: "항구", lot: "주차·공사", mission: "미션", wreck: "파손·잔해" });

const TRAFFIC = {
  traffic: [["bus", 0, 5.6], ["cargo", 3.7, 4.8], ["van", -3.8, 5], ["compact", -3.6, 0.6], ["city", 3.7, 0.4], ["taxi", -3.6, -4], ["city", 0.1, -4.8], ["compact", 3.8, -4.2], ["van", 0, -10]],
  port: [["harbourTruck", -4, 3.6], ["fishTruck", 0, 5.4], ["flatbed", 4.1, 3.4], ["barrelTruck", -3, -4.6], ["harbourUtility", 3, -4.4]],
};
const LOT = [["dumpTruck", -4.6, 4.4], ["iceTruck", 0.2, 6], ["van", 4.4, 3.6], ["excavator", -5, -4], ["pickup", 4.2, -3.6], ["sedan", 0, -6]];
const POLICE = [[null, -3.7, 3], ["suv", 0, 5], ["armored", 3.8, 3.2]], still = { turn: 0, vx: 0, vz: 0, speed: 0, y: 0, hits: 0, health: 100, maxHealth: 100 };

export function arrange({ sim, view }, kind) {
  const p = sim.player, at = (x, z, turn = 0) => ({ x: p.x + x, z: p.z + z, angle: p.angle + turn }), city = sim.city;
  sim.police.length = 0, city.traffic.length = 0;
  (TRAFFIC[kind] || []).forEach(([vtype, x, z], i) => city.traffic.push({ ...still, ...at(x, z, ((i % 3) - 1) * 0.07), id: 40 + i * 3, vtype, state: "drive", w: 2, d: 3 }));
  if (kind === "police") {
    sim.police.push(...POLICE.map(([heavy, x, z], i) => ({ ...still, ...at(x, z, (1 - i) * 0.12), id: 70 + i, state: "active", heavy, wreckAge: 0 })));
    sim.heli = { ...at(1, -8, 0.5), y: 6, heading: p.angle + 0.5, pitch: 0, bank: 0.05, rotor: 0.5 };
  }
  if (kind === "lot") for (const [name, x, z] of LOT) {
    const v = view.locations.vehicles.list.find((v) => v.spec.kind === name);
    if (v) Object.assign(v, { x: p.x + x, z: p.z + z, ry: p.angle + 0.3, moving: false }), view.locations.vehicles.pose(v);
  }
  if (kind === "mission") {
    const t = { ...still, ...at(-3.6, -2), state: "flee" };
    sim.target = { ...t, trailer: { ...at(-3.6, 2.08), y: 0, w: 2.1, l: 6.2 } };
    sim.carriers = [0, 1, 2].map((i) => ({ ...still, ...at([3.8, 3.4, 0][i], [3.6, -3, -8][i], 0.08), state: "flee", carrier: { id: i, color: ["gold", "blue", "green"][i], stock: 5, hits: 0, damage: 0 } }));
  }
  if (kind === "wreck") {
    const lie = [[null, -4, 1.4, 0.5], ["suv", 0, 5.4, -0.4], ["armored", 4.2, 1.6, 0.3]], old = sim.elapsed - 30;
    sim.police.push(...lie.map(([heavy, x, z, r], i) => ({ ...still, ...at(x, z, r), id: 70 + i, state: "wreck", heavy, wreckAge: 99 })));
    const w = (id, x, z, r, more) => ({ id, ...at(x, z, r), y: 0, sx: p.x + x, sz: p.z + z, w: 3, d: 3, kind: "wreck", born: old, solid: true, ...more });
    sim.wrecks = [...lie.map(([, x, z, r], i) => w(900 + i, x, z, r)), w(950, -1, -6.4, 1.2, { shape: "trailer" })];
  }
}
// Nothing on the street but the player (restart() brings the rest back).
export function clear({ sim }) {
  sim.city.traffic.length = 0;
  (sim.heli = null), (sim.target = null), (sim.carriers = []), (sim.wrecks = []), (sim.police.length = 0);
}
