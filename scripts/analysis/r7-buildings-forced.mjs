// V2.0 7th round: the CHAOS "destroy N buildings" mission forced, police
// off, HP held - per car, per seed: cleared (seconds) / expired / timeout,
// with what the marker pointed at, the hits each target took and every
// contact's closing speed (m/s). One JSON line per run.
//   node scripts/analysis/r7-buildings-forced.mjs ROOT MAP SEEDS [VEHICLES]
//   BOT=ram  the player-like driver (scripts/rambot.js: run-up lane, square
//            hit, back out); otherwise r6-fun-forced's run-up rammer over
//            scripts/missionbot.js (RAM=0: the plain mission bot)
//   LIMIT=s  give up after s (150); MISSION=id another mission (buildings)
const [root, map, seedsArg, vehArg] = process.argv.slice(2);
const id = process.env.MISSION || "buildings";
const { Simulation } = await import(`${root}/src/game/simulation.js`);
const ap = await import(`${root}/scripts/autoplay.js`);
const THREE = await import(`${root}/node_modules/three/build/three.module.js`);
const { BuildingCollapse, buildingHits } = await import(`${root}/src/preview/locations/collapse-buildings.js`);
const { mapGenerator } = await import(`${root}/src/world/maps.js`);
const { missionBot } = await import(`${root}/scripts/missionbot.js`);
const rb = process.env.BOT === "ram" ? await import(`${root}/scripts/rambot.js`) : null;
const { startMission } = await import(`${root}/src/game/chaos-run.js`);
const { chaosMission } = await import(`${root}/src/game/chaos-missions.js`);
const { angleDelta } = await import(`${root}/src/game/config.js`);
const RAM = process.env.RAM !== "0";
const LIMIT = +(process.env.LIMIT || 150);
function rammer(base, log) {
  let mode = "go", backPt = null, until = 0, nextOk = 0;
  return (s) => {
    const run = s.chaosRun, m = run?.current, p = s.player;
    const mk = m?.def.markers?.(s, run, m.inst)?.[0];
    const v = Math.hypot(p.vx || 0, p.vz || 0);
    if (RAM && mk && !mk.moving && !mk.object) {
      const d = Math.hypot(mk.x - p.x, mk.z - p.z);
      if (mode === "go" && d < 14 && v < 8 && s.elapsed > nextOk) { const l = d || 1; backPt = { x: mk.x + ((p.x - mk.x) / l) * 40, z: mk.z + ((p.z - mk.z) / l) * 40 }; mode = "back"; until = s.elapsed + 3.2; log.backs++; }
      if (mode === "back") {
        if (s.elapsed > until || Math.hypot(backPt.x - p.x, backPt.z - p.z) < 6) { mode = "go"; nextOk = s.elapsed + 1.5; }
        else { const want = Math.atan2(-(backPt.x - p.x), -(backPt.z - p.z)); const dd = angleDelta(want, p.angle); return { left: dd > 0.06, right: dd < -0.06 }; }
      }
    } else mode = "go";
    return base(s);
  };
}
const vehicles = (vehArg || "starter,super,mini,monster,armored").split(",");
for (const vehicle of vehicles) for (const seed of seedsArg.split(",").map(Number)) {
  const s = new Simulation(mapGenerator(seed, map), { mission: "chaosMode", city: true, cityProfile: "mobile", cityGenerator: mapGenerator, random: ap.random(seed), seed, stageMap: map, vehicle });
  s.liveDestruction = true;
  s.start();
  const geo = new THREE.BoxGeometry(1, 1, 1).toNonIndexed();
  geo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 3).fill(0.5), 3));
  const B = s.layout.buildings;
  const entries = B.map((b, i) => ({ batchId: i, visualBounds: { max: { y: b.h } }, geometry: geo }));
  const bc = new BuildingCollapse(new THREE.Scene(), s.layout, { sim: s, fx: [], throwChunk() {}, renderer: { world: { entries, batch: { setVisibleAt() {} }, buildingMaterial: new THREE.MeshBasicMaterial() } } });
  s.policeEnabled = false; s.police = [];
  const log = { backs: 0 };
  const bot = rb ? rb.ramBot(ap.random(seed * 7 + 1)) : rammer(missionBot(ap.random(seed * 7 + 1)), log);
  const run = s.chaosRun, def = chaosMission(id);
  for (let k = 0; k < 30; k++) s.update(1 / 60, {});
  if (run.current) run.current = null;
  const data = def.available(s, run);
  if (!data || !startMission(s, run, def, data)) { console.log(JSON.stringify({ map, vehicle, seed, res: "n/a" })); continue; }
  const t0 = s.elapsed, before = run.completed, need = run.current.inst.need;
  const start = { x: +s.player.x.toFixed(1), z: +s.player.z.toFixed(1) };
  let res2 = "timeout";
  const focus = new Map(); // building index -> {t, minGap, contacts:[closing], firstAt}
  let stuckT = 0, lastFocus = -1, switches = 0, path = [];
  let near = false;
  while (s.elapsed - t0 < LIMIT) {
    s.police = [];
    s.hp = s.maxHp; s.health = 100;
    const p = s.player, pvx = p.vx || 0, pvz = p.vz || 0;
    s.update(1 / 60, bot(s) || {});
    const st = s.vehicle.stats; bc.touch(s, s.player, st.radius, st.mass, st.env); bc.step(s, s.elapsed);
    const v = Math.hypot(p.vx || 0, p.vz || 0);
    if (v < 2) stuckT += 1 / 60;
    const mk = run.current?.def.markers?.(s, run, run.current.inst)?.[0];
    if (mk) {
      const i = B.findIndex((b) => Math.abs(b.x - mk.x) < 0.01 && Math.abs(b.z - mk.z) < 0.01);
      if (i < 0) { console.error("nomatch", run.current.id, JSON.stringify(run.history?.at(-1))); break; }
      if (i !== lastFocus) { switches++; lastFocus = i; }
      let f = focus.get(i); if (!f) focus.set(i, (f = { t: 0, minGap: 1e9, contacts: [], firstAt: +(s.elapsed - t0).toFixed(1) }));
      f.t += 1 / 60;
      const b = B[i];
      const ox = Math.abs(p.x - b.x) - b.w / 2, oz = Math.abs(p.z - b.z) - b.d / 2;
      const gap = Math.max(ox, oz, 0);
      f.minGap = Math.min(f.minGap, gap);
      const touching = ox < st.radius + 0.5 && oz < st.radius + 0.5;
      if (touching && !near) {
        const dx = p.x - b.x, dz = p.z - b.z; const nx = ox > oz ? Math.sign(dx) : 0, nz = ox > oz ? 0 : Math.sign(dz);
        f.contacts.push(+(-(pvx * nx + pvz * nz)).toFixed(1));
      }
      near = touching;
    }
    if (Math.round((s.elapsed - t0) * 60) % 60 === 0) path.push([+p.x.toFixed(1), +p.z.toFixed(1)]);
    if (s.result) { res2 = s.result; break; }
    if (run.completed > before) { res2 = Math.round(s.elapsed - t0); break; }
    if (!run.current || run.current.id !== id) { res2 = run.history?.at(-1)?.how || "gone"; break; }
  }
  const fl = [...focus.entries()].map(([i, f]) => { const b = B[i] || {}; const stt = bc.state.get(i); return { i, x: +b.x?.toFixed(1), z: +b.z?.toFixed(1), w: +b.w?.toFixed(1), d: +b.d?.toFixed(1), h: b.h, st: b.street, need: b.monument ? 4 : buildingHits(b), hits: stt?.hits || 0, hpLeft: stt ? +stt.hp.toFixed(2) : null, down: !!stt?.collapsing, t: +f.t.toFixed(1), firstAt: f.firstAt, minGap: +f.minGap.toFixed(1), contacts: f.contacts }; });
  console.log(JSON.stringify({ map, vehicle, seed, res: res2, need, have: run.current?.inst?.have ?? need, start, stuckT: +stuckT.toFixed(1), backs: log.backs, rams: bot.stats?.rams, stalls: bot.stats?.stalls, switches, collapsed: bc.stats.collapsed, focus: fl, path }));
}
