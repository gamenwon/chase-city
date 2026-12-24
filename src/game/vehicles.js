// V2.0 player vehicles: driving stats per car and the data a later unlock /
// collection screen needs. Only the starter car is in play now; its numbers
// are exactly the values the game used before V2.0 (CONFIG), so choosing it
// changes nothing about difficulty.
//
//   topSpeed   m/s the car settles at (auto-forward driving)
//   turnRate   rad/s at full steering
//   grip       how fast the car's velocity follows its heading (1/s)
//   durability damage taken is scaled by 100 / durability
//   unlock     how a car is obtained: { type: "starter" } or
//              { type: "credits", cost } (game credits, never app points)
import { CONFIG } from "./config.js";

// Vehicle collection: one place for every per-vehicle number. Each car has
// design ratings (1-5: speed, acceleration, steering, mass, destruction)
// and the gameplay parameters derived from them (see TUNE), plus a few
// hand-set specials. Nothing vehicle-specific lives anywhere else: the
// simulation, city, locations and renderer read these fields.
//
//   topSpeed      m/s the car settles at (auto-forward driving)
//   accel         how fast it gets there (1/s; the classic car: 2)
//   turnRate      rad/s at full steering (turning radius = speed/turnRate)
//   steerResponse how fast the steering follows the input (1/s)
//   grip          how fast the velocity follows the heading (1/s)
//   mass          vs the classic car = 1: pushing, being pushed, jumps
//   impact        vehicle-collision power (police / traffic damage, shove)
//   env           environment-destruction power (props, shops, walls,
//                 pillars, facilities break at lower speeds)
//   retain        share of speed kept when hitting a car (0..1)
//   propRetain    share of the speed lost to a knocked-over prop it keeps
//   knockResist   how little a police car's hit moves it (0..1)
//   breakBlocks   can shove a braced roadblock / cordon car a little
//   climbs        drives up and over smaller cars (monster truck)
//   climbsWrecks  rolls up over wrecks and low rubble in the road (climb.js;
//                 wheelRadius, clearance: how high; wheelBase, track: pose)
//   radius        collision circle (m); visuals may stick out further
//   coinRadius    automatic coin pickup distance (m)
//   roll          body roll in turns (visual), bounce: suspension (visual)
//   engine        { pitch, gain } of the engine sound
//   maxHp         durability (restored): the car's own maximum HP
//   resist        per damage category (durability.js) a multiplier on the
//                 damage a 100 HP car would take: heavy machines shrug off
//                 small cars; nobody is immune to explosions or falls
//   durability    = maxHp (legacy name)
const TUNE = Object.freeze({
  speed: [0, 15.5, 19, 22.5, 26, 29.5],
  accel: [0, 0.9, 1.3, 2.0, 2.7, 3.4],
  turn: [0, 1.25, 1.42, 1.65, 1.9, 2.15],
  respond: [0, 4, 5, 7, 9, 11],
  mass: [0, 0.8, 1.0, 1.35, 1.8, 2.5],
  power: [0, 0.6, 0.9, 1.4, 2.0, 2.7],
});
// SPEED (super) tuning, V2.0 vehicle pass: from TUNE.speed[5] = 29.5 and
// TUNE.accel[5] = 3.4.
export const SPEED_TUNING = Object.freeze({ top: 1.1, accel: 1.1 });
const SPEED_TOP = +(TUNE.speed[5] * SPEED_TUNING.top).toFixed(2);
const SPEED_ACCEL = +(TUNE.accel[5] * SPEED_TUNING.accel).toFixed(2);
function build(id, name, description, r, extra = {}) {
  const mass = TUNE.mass[r.mass];
  const stats = {
    topSpeed: TUNE.speed[r.speed],
    accel: TUNE.accel[r.accel],
    turnRate: TUNE.turn[r.steer],
    steerResponse: TUNE.respond[r.steer],
    grip: 10,
    mass,
    impact: TUNE.power[r.destroy],
    env: TUNE.power[r.destroy],
    retain: Math.min(0.75, Math.max(0, (mass - 0.9) * 0.4)),
    propRetain: Math.min(0.85, Math.max(0, (mass - 1) * 0.5)),
    knockResist: Math.min(0.9, Math.max(0, (mass - 0.8) * 0.45)),
    breakBlocks: mass >= 2.4,
    climbs: false,
    climbsWrecks: false,
    radius: CONFIG.radius,
    coinRadius: 2.6,
    roll: 0.045,
    bounce: 0,
    engine: { pitch: 1, gain: 1 },
    ...extra.stats,
  };
  stats.maxHp = extra.maxHp || 100;
  stats.resist = Object.freeze({ civilian: 1, police: 1, wall: 1, heavy: 1, blast: 1, fall: 1, misc: 1, ...(extra.resist || {}) });
  stats.durability = stats.maxHp;
  return Object.freeze({
    id,
    name,
    description,
    ratings: Object.freeze({ ...r }),
    stats: Object.freeze(stats),
    unlock: Object.freeze(extra.unlock || { type: "dev" }),
    model: extra.model || id,
    available: true,
  });
}

export const VEHICLES = Object.freeze({
  starter: Object.freeze({
    id: "starter",
    name: "쿠페",
    description: "기본 차량. 모든 미션의 기준 성능.",
    ratings: Object.freeze({ speed: 3, accel: 3, steer: 3, mass: 2, destroy: 2, durability: 2 }),
    stats: Object.freeze({
      topSpeed: CONFIG.playerSpeed,
      accel: 2,
      turnRate: CONFIG.turnRate,
      steerResponse: 7,
      grip: 10,
      mass: 1,
      impact: 1,
      env: 1,
      retain: 0,
      propRetain: 0,
      knockResist: 0.1,
      breakBlocks: false,
      climbs: false,
      radius: CONFIG.radius,
      coinRadius: 2.6,
      roll: 0.045,
      bounce: 0,
      engine: Object.freeze({ pitch: 1, gain: 1 }),
      maxHp: 100,
      resist: Object.freeze({ civilian: 1, police: 1, wall: 1, heavy: 1, blast: 1, fall: 1, misc: 1 }),
      durability: 100,
    }),
    unlock: Object.freeze({ type: "starter" }),
    model: "classic",
    available: true,
  }),
  mini: build("mini", "미니카", "민첩한 조향, 빠른 가속. 가볍고 좁은 길에 강하지만 부딪히면 잘 밀린다.", { speed: 3, accel: 4, steer: 5, mass: 1, destroy: 1 , durability: 2}, {
    maxHp: 100,
    resist: { civilian: 1.2 },
    // (Smaller than the rest, and narrow enough to slip past a barricade
    // over the pavement: slipsBarricade.)
    stats: { radius: 0.69, slipsBarricade: true, grip: 13, roll: 0.03, engine: { pitch: 1.45, gain: 0.8 } },
  }),
  super: build("super", "슈퍼카", "최고 속도와 가속. 추격과 탈출에 강하고, 큰 충돌에서는 속도를 많이 잃는다.", { speed: 5, accel: 5, steer: 4, mass: 1, destroy: 2 , durability: 2}, {
    maxHp: 100,
    resist: { wall: 1.1 },
    // V2.0 vehicle pass: +10 % top speed (29.5 -> 32.45 m/s) and +10 %
    // acceleration (3.4 -> 3.74) over its rating-5 base. Measured in 40
    // pursuits a map (scratch harness): the police stay ~15 % further back
    // and are on its bumper ~20 % less of the time; it is still arrested as
    // often when a road is blocked (its weakness: no climbing, no shoving,
    // retain 0, wall damage x1.1). +15 % (33.9) was tried: no better in the
    // pursuits, and its wider turning circle (speed / turn rate) ran it
    // into the harbour's tight corners (the lighthouse pier loop failed on
    // 3 of 10 seeds). Police speeds unchanged.
    stats: { topSpeed: SPEED_TOP, accel: SPEED_ACCEL, grip: 12, retain: 0, roll: 0.02, engine: { pitch: 1.25, gain: 1.1 } },
  }),
  // Reserved (not playable now): the off-road map, where its advantage is
  // the terrain (unpaved roads, rough ground, shortcuts), not durability.
  suv: build("suv", "오프로드 SUV", "무겁고 안정적. 경찰차를 밀어내고 작은 장애물에 속도를 덜 잃는다.", { speed: 3, accel: 3, steer: 3, mass: 4, destroy: 4 , durability: 4}, {
    maxHp: 160,
    resist: { civilian: 0.7, police: 0.9 },
    stats: { grip: 11, propRetain: 0.65, roll: 0.035, bounce: 0.06, engine: { pitch: 0.8, gain: 1.1 } },
  }),
  monster: build("monster", "몬스터 트럭", "압도적인 차량 파괴. 작은 차를 타고 넘어 짓누르고 뒤집는다. 회전 반경이 크다.", { speed: 3, accel: 3, steer: 2, mass: 5, destroy: 5 , durability: 4}, {
    maxHp: 170,
    resist: { civilian: 0.4, police: 0.8 },
    // (climbs: over small cars, barricades, and off the elevated road.)
    // (DESERT MINE: big tyres up the steep rocky ramps, no slowing on loose
    // rock and sand.)
    // (climbsWrecks: up over wrecks and low rubble lying in the road, as
    // high as its 0.9 m wheels and 0.88 m frame clearance take: climb.js.)
    stats: { climbs: true, climbsWrecks: true, wheelRadius: 0.9, clearance: 0.88, wheelBase: 2.2, track: 2.6, climb: 0.85, offroad: true, impact: 3.2, env: 2.2, grip: 8, propRetain: 0.75, roll: 0.07, bounce: 0.12, turnRate: 1.3, engine: { pitch: 0.6, gain: 1.4 } },
  }),
  // Reserved: outside the roster until its environmental-destruction role
  // is evaluated.
  dozer: build("dozer", "불도저", "시설물 파괴 특화. 가장 느리지만 무엇이든 밀어내고 부순다.", { speed: 2, accel: 2, steer: 2, mass: 5, destroy: 5 , durability: 5}, {
    maxHp: 200,
    resist: { civilian: 0.5, police: 0.9, wall: 0.8 },
    stats: { impact: 2.0, env: 3.4, grip: 14, propRetain: 0.9, retain: 0.6, roll: 0.015, engine: { pitch: 0.5, gain: 1.2 } },
  }),
  armored: build("armored", "장갑 트럭", "궤도로 달리는 장갑차. 최고 내구도와 뛰어난 접지력, 제자리에서 돌듯 아주 작은 회전 반경. 느리지만 어떤 충돌에도 버틴다.", { speed: 3, accel: 2, steer: 2, mass: 5, destroy: 4 , durability: 5}, {
    maxHp: 220,
    resist: {},
    // (The tracked box: 2.1 m wide, 2.75 m long; a slightly wider circle.)
    // (Tracks: the best grip and the tightest turn of the lineup, though slow
    // to answer the wheel; the mini is the quick one to react.)
    // (Gameplay refinement: destructive frontal power. A head-on hit -
    // within frontArc of straight ahead - counts frontal x its impact on
    // police and the boss, frontalEnv x on buildings and overpass pillars
    // (a wall still needs about 7.7 m/s, the blade's job below that), and
    // police damage already from frontHit m/s, since
    // it is the slow one; police shoving it lose pushResist of their push.
    // No climbing: getting over obstacles stays the MONSTER's.)
    // (5th round: harder in plain driving - impact 2.2 -> 2.3 against cars:
    // more damage per ram, though a police car still survives one head-on
    // ram at speed, which only the MONSTER (3.2) and the items manage; env
    // 1.8 kept: a big tree still stops it slow, buildings as before - and
    // plow: wrecks in its
    // path shoved aside as it comes at them, and with BULLDOZER or SHIELD
    // on it drives through what can be destroyed without stopping;
    // abilities.js ARMOR_PLOW.)
    // (6th round, breakthrough: head-on it keeps frontRetain of its speed
    // through a police car (0.7 elsewhere) and shoves a braced roadblock car
    // frontBlockShare (the MONSTER 0.12, BULLDOZER 0.45); the plow takes
    // less speed off it (ARMOR_PLOW.normal drag) and starts lower.)
    stats: { plow: true, frontRetain: 0.8, frontBlockShare: 0.3, radius: 1.2, retain: 0.7, knockResist: 0.9, impact: 2.3, env: 1.8, frontal: 1.6, frontalEnv: 1.3, frontArc: 0.7, frontHit: 6, pushResist: 0.6, grip: 16, turnRate: 2.5, steerResponse: 5, roll: 0.02, engine: { pitch: 0.65, gain: 1.15 } },
  }),
  // V2.0 data-only sample (not in the collection).
  boxy: Object.freeze({
    id: "boxy",
    name: "박스 미니",
    description: "짧고 단단한 박스카. 느리지만 잘 버틴다.",
    ratings: Object.freeze({ speed: 2, accel: 2, steer: 2, mass: 3, destroy: 2 }),
    stats: Object.freeze({ topSpeed: 22, accel: 2, turnRate: 1.9, steerResponse: 7, grip: 11, mass: 1.25, impact: 1.1, env: 1.1, retain: 0.1, propRetain: 0.1, knockResist: 0.2, breakBlocks: false, climbs: false, radius: CONFIG.radius, coinRadius: 2.6, roll: 0.045, bounce: 0, engine: Object.freeze({ pitch: 1, gain: 1 }), durability: 125 }),
    unlock: Object.freeze({ type: "credits", cost: 3000 }),
    model: "boxy",
    available: false,
  }),
});
// The playable roster: five cars, each with its own reason to pick it.
//   starter  BASIC    balanced
//   super    SPEED    top speed and acceleration
//   mini     MINI     the quickest steering response, slips through gaps
//   monster  MONSTER  wrecks vehicles, climbs over obstacles
//   armored  ARMORED  durability, grip, the tightest turning circle
// No two only differ in looks. The SUV (off-road map) and the bulldozer
// stay configured but reserved; the muscle car and the ice-cream truck are
// archived below (their models stay in render/toon-vehicles.js).
export const PLAYER_LINEUP = Object.freeze(["starter", "super", "mini", "monster", "armored"]);
// How hard a car hits structures (buildings, overpass pillars, the
// lighthouse): its weight x its destruction power, square-rooted, so the
// heavy machines still hit about twice as hard as the coupe (MONSTER 2.35,
// ARMORED 2.12, SPEED 0.95, MINI 0.69, the coupe 1) instead of five times
// (the plain product made a MONSTER bring a tower down with two bumps at
// walking pace). (Destruction balance pass; vehicle collisions, props and
// the drive-through low-rise walls keep their own rules.)
export const structurePower = (mass = 1, env = 1) => Math.sqrt(Math.max(0, mass * env));
// Road pickups, per class (balance values, all in one place):
//   repair        share of the car's own maximum durability a road repair
//                 toolbox restores (never above the maximum; the inventory
//                 REPAIR item has its own share, items.js)
//   healthRadius  magnetic reach for a repair toolbox, m
//   cargoRadius   magnetic reach for a CARGO RUN package, m
// A reach is measured from the car's body to the item's (car radius +
// the item's half size + this), so it means the same gap for a narrow MINI
// and a wide ARMORED. Initial tuning values: adjust here.
export const PICKUP_TUNING = Object.freeze({
  starter: Object.freeze({ repair: 0.3, healthRadius: 2, cargoRadius: 3 }), // BASIC
  super: Object.freeze({ repair: 0.5, healthRadius: 4, cargoRadius: 5 }), // SPEED
  mini: Object.freeze({ repair: 0.5, healthRadius: 4, cargoRadius: 5 }), // MINI
  monster: Object.freeze({ repair: 0.25, healthRadius: 2, cargoRadius: 3 }), // MONSTER
  armored: Object.freeze({ repair: 0.2, healthRadius: 2, cargoRadius: 3 }), // ARMORED
});
// (Any other class - reserved, archived, future: the BASIC values.)
export const pickupTuning = (id) => PICKUP_TUNING[id] || PICKUP_TUNING.starter;

export const COLLECTION = PLAYER_LINEUP;
export const RESERVED_VEHICLES = Object.freeze({ suv: "오프로드 맵 전용 예정 · 비포장 · 험로 · 지름길 주행", dozer: "환경 파괴 역할 검토 후 결정" });
// Archived (not active, not selectable): kept for possible reuse.
export const ARCHIVED_VEHICLES = Object.freeze({
  muscle: build("muscle", "머슬카", "속도와 파괴력의 균형. 묵직한 충돌.", { speed: 4, accel: 4, steer: 3, mass: 3, destroy: 3 , durability: 3}, {
    maxHp: 130,
    resist: {},
    stats: { grip: 9, roll: 0.05, engine: { pitch: 0.72, gain: 1.35 } },
  }),
  icecream: build("icecream", "아이스크림 트럭", "개성 있는 주행. 코인을 더 넓은 범위에서 끌어모으고, 차체가 크게 출렁인다.", { speed: 3, accel: 3, steer: 3, mass: 3, destroy: 3 , durability: 3}, {
    maxHp: 130,
    resist: {},
    stats: { grip: 8, coinRadius: 4.2, roll: 0.1, bounce: 0.08, jingle: true, engine: { pitch: 1.1, gain: 0.9 } },
  }),
});

export const DEFAULT_VEHICLE = "starter";

export function getVehicle(id = DEFAULT_VEHICLE) {
  return VEHICLES[id] || VEHICLES[DEFAULT_VEHICLE];
}

// Ratings 1-5 for a car card: the design ratings.
export function vehicleRatings(vehicle) {
  const r = vehicle.ratings || { speed: 3, accel: 3, steer: 3, mass: 2, destroy: 2 };
  return { speed: r.speed, accel: r.accel, handling: r.steer, mass: r.mass, destroy: r.destroy, durability: r.durability ?? 2 };
}

// One-line specialization for the vehicle select cards.
export const VEHICLE_ROLES = Object.freeze({
  starter: "균형형 · 기본 차량",
  mini: "조향·가속 특화 · 좁은 길",
  super: "최고 속도 · 추격과 탈출",
  muscle: "속도와 파괴력의 균형",
  suv: "경찰차 밀어내기 · 안정성",
  icecream: "넓은 코인 흡수 · 멜로디",
  monster: "차량 타고 넘기 · 뒤집기",
  dozer: "시설 파괴 최강 · 가장 느림",
  armored: "최고 내구 · 접지 · 가장 작은 회전 반경",
});

// The vehicle select page's figures, read from the car's own stats (not
// the design ratings): real values for the label and a 1-5 bar placed
// between the slowest and the best car of the lineup.
//   speed       top speed (km/h)
//   accel       seconds to 90% of top speed (shorter is better)
//   steer       turn rate at driving speed (degrees per second)
//   mass        weight against the basic coupe (x)
//   destroy     ramming power (x the coupe)
//   durability  hit points
export const SPEC_LABELS = Object.freeze({ speed: "속도", accel: "가속", steer: "조향", mass: "중량", destroy: "파괴력", durability: "내구도" });
const specValues = (s) => ({
  speed: s.topSpeed * 3.6,
  accel: Math.LN10 / (s.accel || 2),
  steer: (s.turnRate * (CONFIG.playerTurnScale || 1) * 180) / Math.PI,
  mass: s.mass,
  destroy: s.impact,
  durability: s.maxHp,
});
export function vehicleSpecs(vehicle, lineup = PLAYER_LINEUP) {
  const s = vehicle.stats, mine = specValues(s);
  const all = lineup.map((id) => specValues(getVehicle(id).stats));
  const bar = (k, lowerBetter = false) => {
    const xs = all.map((a) => a[k]), lo = Math.min(...xs), hi = Math.max(...xs);
    let t = hi > lo ? (mine[k] - lo) / (hi - lo) : 1;
    if (lowerBetter) t = 1 - t;
    return 1 + Math.round(Math.max(0, Math.min(1, t)) * 4);
  };
  const rows = [
    { key: "speed", value: `${Math.round(mine.speed)} km/h`, bar: bar("speed") },
    { key: "accel", value: `${mine.accel.toFixed(1)}초`, bar: bar("accel", true) },
    { key: "steer", value: `${Math.round(mine.steer)}°/초`, bar: bar("steer") },
    { key: "mass", value: `×${mine.mass.toFixed(1)}`, bar: bar("mass") },
    { key: "destroy", value: `×${mine.destroy.toFixed(1)}`, bar: bar("destroy") },
    { key: "durability", value: `${Math.round(mine.durability)} HP`, bar: bar("durability") },
  ].map((r) => ({ ...r, label: SPEC_LABELS[r.key] }));
  // What only this car does (from its stats).
  const traits = [];
  if (mine.speed >= Math.max(...all.map((a) => a.speed))) traits.push(mine.accel <= Math.min(...all.map((a) => a.accel)) ? "최고 속도 · 최고 가속" : "최고 속도");
  const resp = (id) => getVehicle(id).stats.steerResponse || 7;
  if ((s.steerResponse || 7) >= Math.max(...lineup.map(resp))) traits.push("가장 빠른 조향 반응 · 민첩한 회피");
  if (mine.steer >= Math.max(...all.map((a) => a.steer))) traits.push("가장 작은 회전 반경");
  if ((s.grip || 10) >= Math.max(...lineup.map((id) => getVehicle(id).stats.grip || 10))) traits.push("최고 접지력");
  if (s.slipsBarricade) traits.push("바리케이드 틈 · 미니 골목 통과");
  if (s.climbs) traits.push(s.climbsWrecks ? "작은 차 · 바리케이드 · 잔해 타고 넘기" : "작은 차 · 바리케이드 타고 넘기");
  if (s.breakBlocks) traits.push("장애물 부수며 돌파");
  if ((s.knockResist || 0) >= 0.85) traits.push("충돌해도 거의 밀리지 않음");
  if ((s.retain || 0) >= 0.6) traits.push("충돌 후 속도 유지");
  if (!traits.length) traits.push("균형 잡힌 기본 성능");
  return { rows, traits: traits.slice(0, 4), description: vehicle.description || "" };
}
