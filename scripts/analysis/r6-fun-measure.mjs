// Cross-version play metrics. Usage: node fun.mjs ROOT MODE MAP VEHICLE SEEDS [LIVE] [LIMIT]
// ROOT: worktree path. MODE: survival (V1.7 fixed map) | chaosMode | survival60 | free.
const [root, mode, map, vehicle, seedsArg, liveArg = "live", limitArg = "300"] = process.argv.slice(2);
const live = liveArg === "live", LIMIT = +limitArg;
const { Simulation } = await import(`${root}/src/game/simulation.js`);
const ap = await import(`${root}/scripts/autoplay.js`);
const v17 = mode === "survival";
let THREE, BuildingCollapse, mapGenerator, missionBot;
if (!v17) {
  THREE = await import(`${root}/node_modules/three/build/three.module.js`);
  ({ BuildingCollapse } = await import(`${root}/src/preview/locations/collapse-buildings.js`));
  ({ mapGenerator } = await import(`${root}/src/world/maps.js`));
  ({ missionBot } = await import(`${root}/scripts/missionbot.js`));
}
for (const seed of seedsArg.split(",").map(Number)) {
  let s, bot, bc = null;
  if (v17) {
    const { createLayout } = await import(`${root}/src/world/layout.js`);
    s = new Simulation(createLayout(), { random: ap.random(seed) });
    s.start();
    bot = ap.driver(seed);
  } else {
    const mission = mode === "free" ? "chaosMode" : mode;
    s = new Simulation(mapGenerator(seed, map), { mission, city: true, cityProfile: "mobile", cityGenerator: mapGenerator, random: ap.random(seed), seed, stageMap: map, vehicle });
    if (live) s.liveDestruction = true;
    s.start();
    if (live) {
      const geo = new THREE.BoxGeometry(1, 1, 1).toNonIndexed();
      geo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 3).fill(0.5), 3));
      const entries = s.layout.buildings.map((b, i) => ({ batchId: i, visualBounds: { max: { y: b.h } }, geometry: geo }));
      const rt = { sim: s, fx: [], throwChunk() {}, renderer: { world: { entries, batch: { setVisibleAt() {} }, buildingMaterial: new THREE.MeshBasicMaterial() } } };
      bc = new BuildingCollapse(new THREE.Scene(), s.layout, rt);
    }
    bot = missionBot(ap.random(seed * 7 + 1));
  }
  const top = s.vehicle?.stats?.topSpeed || s.player.topSpeed || 24;
  const m = { frames: 0, speedSum: 0, fast: 0, slow: 0, stops: 0, near: 0, nearMax: 0, hpLost: 0, missionT: 0, clockT: 0, idleT: 0, events: {} };
  let slowFor = 0, lastHp = s.hp ?? s.health, seen = new WeakSet();
  const dt = 1 / 60;
  while (!s.result && s.elapsed < LIMIT) {
    s.update(dt, bot(s) || {});
    if (bc) { const st = s.vehicle.stats; bc.touch(s, s.player, st.radius, st.mass, st.env); bc.step(s, s.elapsed); }
    const p = s.player, v = Math.abs(p.speed ?? Math.hypot(p.vx || 0, p.vz || 0));
    m.frames++; m.speedSum += v;
    if (v > 0.8 * top) m.fast++;
    if (v < 3) { slowFor += dt; if (slowFor >= 0.7 && slowFor - dt < 0.7) m.stops++; } else slowFor = 0;
    if (v < 3) m.slow++;
    const near = (s.police || []).filter((c) => c.state !== "wreck" && c.state !== "wrecked" && Math.hypot(c.x - p.x, c.z - p.z) < 30).length;
    m.near += near; m.nearMax = Math.max(m.nearMax, near);
    const hp = s.hp ?? s.health; if (hp < lastHp) m.hpLost += lastHp - hp; lastHp = hp;
    const run = s.chaosRun;
    if (run) { if (run.current) { m.missionT += dt; if (run.current.inst?.limit) m.clockT += dt; } else m.idleT += dt; }
    for (const e of [...(s.events || []), ...(s.city?.events || [])]) {
      if (seen.has(e)) continue; seen.add(e);
      const k = e.type + (e.kind ? ":" + e.kind : "") + (e.chain || e.chainDepth > 0 ? ":chain" : "");
      m.events[k] = (m.events[k] || 0) + 1;
    }
  }
  const T = s.elapsed, mins = T / 60, st = s.stats || {};
  const out = {
    root: root.split("/").pop(), mode, map: v17 ? "v17map" : map, vehicle: v17 ? "v17car" : vehicle, seed, live, result: s.result || "timeout", t: +T.toFixed(1),
    avgSpeed: +(m.speedSum / m.frames).toFixed(1), top: +top.toFixed(1), fastShare: +(m.fast / m.frames).toFixed(2), slowShare: +(m.slow / m.frames).toFixed(2), stopsPerMin: +(m.stops / mins).toFixed(1),
    policeNear: +(m.near / m.frames).toFixed(2), policeNearMax: m.nearMax, hpLostPerMin: +(m.hpLost / mins).toFixed(1),
    explPerMin: +((st.explosions || 0) / mins).toFixed(1), chainPerMin: +((st.chainExplosions || 0) / mins).toFixed(1), wallPerMin: +((st.wallCollisions || 0) / mins).toFixed(1), pairPerMin: +((st.pairCollisions || 0) / mins).toFixed(1),
    collapsed: bc?.stats.collapsed ?? null, cracked: bc?.stats.cracked ?? null,
    score: s.chaos ? Math.round(s.chaos.score) : null, scorePerMin: s.chaos ? Math.round(s.chaos.score / mins) : null, comboBest: s.chaos?.combo?.best ?? null,
    destroyed: s.chaos?.counts ? Object.fromEntries(Object.entries(s.chaos.counts).filter(([, v]) => v)) : null,
    missions: s.chaosRun ? { done: s.chaosRun.completed, failed: s.chaosRun.failed ?? 0, replaced: s.chaosRun.replaced ?? 0, missionShare: +(m.missionT / T).toFixed(2), clockShare: +(m.clockT / T).toFixed(2), idleShare: +(m.idleT / T).toFixed(2), hist: (s.chaosRun.history || []).map((h) => `${h.id}:${h.how || "done"}`).join(" ") } : null,
    events: m.events,
  };
  console.log(JSON.stringify(out));
}
