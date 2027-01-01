// One measured run: the replay of replay.js, one step of the rules per
// picture, so every look draws exactly the same moments. Frame rate is
// taken from the screen's own rhythm; the cost of a frame from a few
// samples that wait until the graphics chip has finished.
import { textureBytes } from "./memory.js";

const mean = (a) => a.reduce((x, y) => x + y, 0) / (a.length || 1);
const pick = (a, q) => a.sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * q))];
export async function bench(T, preset, query) {
  const { sim, view, R, clock, state } = T, gl = R.getContext(), px = new Uint8Array(4), fast = query.has("fast"), only = JSON.parse(query.get("set") || "{}");
  sim.start();
  await T.apply({ preset, night: query.has("night"), zoom: +query.get("zoom") || 1, tier: 0, ...(query.get("outer") && { outer: query.get("outer") }), ...only });
  T.restart(true);
  const sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px), next = () => new Promise((r) => requestAnimationFrame(r));
  // (Shaders made and pictures sent before the clock runs.)
  R.compile(view.scene, view.camera);
  for (let i = 0; i < 4; i++) T.draw(0, false), sync(), await next();
  const legs = []; // (long runs: what each ten seconds were like)
  const total = Math.round(T.length * 60), rare = fast ? (T.hard ? 90 : 30) : 1, every = fast ? rare : 12, gaps = [], cost = [], cpu = [], calls = [], tris = [];
  let last = 0, peak = 0;
  for (let i = 0; i < total; i++) {
    window.__tick(1000 / 60), T.step();
    if (fast && i % rare) { if (i % (T.hard ? 30 : 6) === 0) T.draw((T.hard ? 30 : 6) / 60); continue; }
    const probe = i % every === 0;
    if (probe) sync();
    const a = clock();
    T.draw(1 / 60);
    const b = clock();
    cpu.push(b - a);
    if (probe) sync(), cost.push(clock() - a);
    if (T.hard && i % 600 >= 600 - every) { const m = textureBytes(T), k = legs.at(-1)?.to || [0, 0]; legs.push({ at: Math.round(i / 60), fps: gaps.length > k[0] ? 1000 / mean(gaps.slice(k[0])) : null, ms: pick(cost.slice(k[1]), 0.5), calls: R.info.render.calls, memory: m.memory, vertex: m.vertex, geometries: R.info.memory.geometries, textures: R.info.memory.textures, wrecks: sim.wrecks.length, police: sim.police.filter((c) => c.state === "active").length, traffic: sim.city?.cars?.length ?? sim.city?.traffic?.length ?? null, broken: sim.buildingCells.broken.length, to: [gaps.length, cost.length] }); }
    calls.push(R.info.render.calls), tris.push(R.info.render.triangles);
    if (query.has("shot") && i >= +query.get("shot")) return (window.__shot = R.domElement.toDataURL("image/png"));
    if (fast) { if (i % 60 === 0) await next(); continue; }
    const at = await next();
    // (Frames that waited for a sample are not part of the rhythm.)
    if (last && !probe && i % every !== 1) gaps.push(at - last);
    last = at;
    if (i % 40 === 0) parent.postMessage({ type: "street-bench", preset, progress: i / total }, "*");
  }
  const p = sim.player, info = gl.getExtension("WEBGL_debug_renderer_info");
  const result = {
    preset, fps: gaps.length ? 1000 / mean(gaps) : null, slow: gaps.length ? 1000 / pick([...gaps], 0.95) : null, ms: pick([...cost], 0.5), ms95: pick([...cost], 0.95), cpu: pick([...cpu], 0.5),
    calls: Math.round(mean(calls)), callsMax: Math.max(...calls), triangles: Math.round(mean(tris)), trianglesMax: Math.max(...tris), ...textureBytes(T), heap: performance.memory?.usedJSHeapSize || null,
    size: [R.domElement.width, R.domElement.height], tier: state.on ? 0 : null, gpu: info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
    ...(T.hard && { legs, metres: Math.round(T.script().travelled.metres), police: T.script().travelled.police, blocks: T.script().travelled.cells.size, explosions: sim.stats.explosions, chains: sim.stats.chainExplosions, broken: sim.buildingCells.broken.length, cells: sim.buildingCells.cells.length, wrecks: sim.wrecks.length }),
    // The same end every time, or the runs were not the same run.
    end: [p.x, p.z, p.angle, sim.buildingCells.broken.length, sim.stats.explosions].map((v) => Math.round(v * 1000) / 1000).join(" / "),
  };
  (window.__result = result), parent.postMessage({ type: "street-bench", preset, result }, "*");
}
