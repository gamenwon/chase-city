// One CHAOS mission forced, police off, HP held: how long each car takes. node forced.mjs ROOT MAP MISSION SEEDS
const [root, map, id, seedsArg] = process.argv.slice(2);
const { Simulation } = await import(`${root}/src/game/simulation.js`);
const ap = await import(`${root}/scripts/autoplay.js`);
const THREE = await import(`${root}/node_modules/three/build/three.module.js`);
const { BuildingCollapse } = await import(`${root}/src/preview/locations/collapse-buildings.js`);
const { mapGenerator } = await import(`${root}/src/world/maps.js`);
const { missionBot } = await import(`${root}/scripts/missionbot.js`);
const { startMission } = await import(`${root}/src/game/chaos-run.js`);
const { chaosMission } = await import(`${root}/src/game/chaos-missions.js`);
const res = {};
for (const vehicle of ["starter", "super", "mini", "monster", "armored"]) {
  const out = [];
  for (const seed of seedsArg.split(",").map(Number)) {
    const s = new Simulation(mapGenerator(seed, map), { mission: "chaosMode", city: true, cityProfile: "mobile", cityGenerator: mapGenerator, random: ap.random(seed), seed, stageMap: map, vehicle, destroyer: id === "boss" });
    s.liveDestruction = true;
    s.start();
    const geo = new THREE.BoxGeometry(1, 1, 1).toNonIndexed();
    geo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 3).fill(0.5), 3));
    const entries = s.layout.buildings.map((b, i) => ({ batchId: i, visualBounds: { max: { y: b.h } }, geometry: geo }));
    const bc = new BuildingCollapse(new THREE.Scene(), s.layout, { sim: s, fx: [], throwChunk() {}, renderer: { world: { entries, batch: { setVisibleAt() {} }, buildingMaterial: new THREE.MeshBasicMaterial() } } });
    if (id !== "police" && id !== "boss") { s.policeEnabled = false; s.police = []; }
    const bot = missionBot(ap.random(seed * 7 + 1));
    const run = s.chaosRun, def = chaosMission(id);
    for (let k = 0; k < 30; k++) s.update(1 / 60, {});
    if (run.current) run.current = null;
    const data = def.available(s, run);
    if (!data || !startMission(s, run, def, data)) { out.push("n/a"); continue; }
    const t0 = s.elapsed, before = run.completed;
    let res2 = "timeout";
    while (s.elapsed - t0 < 150) {
      if (id !== "police" && id !== "boss") s.police = [];
      s.hp = s.maxHp; s.health = 100;
      s.update(1 / 60, bot(s) || {});
      const st = s.vehicle.stats; bc.touch(s, s.player, st.radius, st.mass, st.env); bc.step(s, s.elapsed);
      if (s.result) { res2 = s.result; break; }
      if (run.completed > before) { res2 = Math.round(s.elapsed - t0); break; }
      if (!run.current || run.current.id !== id) { res2 = run.history?.at(-1)?.how || "gone"; break; }
    }
    out.push(res2);
  }
  res[vehicle] = out.join(",");
}
console.log(JSON.stringify({ root: root.split("/").pop(), map, id, ...res }));
