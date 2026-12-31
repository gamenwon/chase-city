// One measured run: the replay of replay.js, one step of the rules per
// picture, so every look draws exactly the same moments. Frame rate is
// taken from the screen's own rhythm; the cost of a frame from a few
// samples that wait until the graphics chip has finished.
import { REPLAY } from "./replay.js";
import { textureBytes } from "./memory.js";

const pick = (a, q) => a.sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * q))];
export async function bench(T, preset, query) {
  const { sim, view, R, clock, state } = T, gl = R.getContext(), px = new Uint8Array(4), fast = query.has("fast"), only = JSON.parse(query.get("set") || "{}");
  sim.start();
  await T.apply({ preset, night: query.has("night"), zoom: +query.get("zoom") || 1, tier: 0, ...only });
  T.restart(true);
  const sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px), next = () => new Promise((r) => requestAnimationFrame(r));
  // (Shaders made and pictures sent before the clock runs.)
  R.compile(view.scene, view.camera);
  for (let i = 0; i < 4; i++) T.draw(0, false), sync(), await next();
  const total = Math.round(REPLAY.seconds * 60), every = fast ? 30 : 12, gaps = [], cost = [], cpu = [], calls = [], tris = [];
  let last = 0, peak = 0;
  for (let i = 0; i < total; i++) {
    window.__tick(1000 / 60), T.step();
    if (fast && i % 30) { if (i % 6 === 0) T.draw(6 / 60); continue; }
    const probe = i % every === 0;
    if (probe) sync();
    const a = clock();
    T.draw(1 / 60);
    const b = clock();
    cpu.push(b - a);
    if (probe) sync(), cost.push(clock() - a);
    calls.push(R.info.render.calls), tris.push(R.info.render.triangles);
    if (query.has("shot") && i >= +query.get("shot")) return (window.__shot = R.domElement.toDataURL("image/png"));
    if (fast) { if (i % 60 === 0) await next(); continue; }
    const at = await next();
    // (Frames that waited for a sample are not part of the rhythm.)
    if (last && !probe && i % every !== 1) gaps.push(at - last);
    last = at;
    if (i % 40 === 0) parent.postMessage({ type: "street-bench", preset, progress: i / total }, "*");
  }
  const mean = (a) => a.reduce((x, y) => x + y, 0) / (a.length || 1), p = sim.player, info = gl.getExtension("WEBGL_debug_renderer_info");
  const result = {
    preset, fps: gaps.length ? 1000 / mean(gaps) : null, slow: gaps.length ? 1000 / pick([...gaps], 0.95) : null, ms: pick([...cost], 0.5), ms95: pick([...cost], 0.95), cpu: pick([...cpu], 0.5),
    calls: Math.round(mean(calls)), callsMax: Math.max(...calls), triangles: Math.round(mean(tris)), trianglesMax: Math.max(...tris), ...textureBytes(T), heap: performance.memory?.usedJSHeapSize || null,
    size: [R.domElement.width, R.domElement.height], tier: state.on ? 0 : null, gpu: info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
    // The same end every time, or the runs were not the same run.
    end: [p.x, p.z, p.angle, sim.buildingCells.broken.length, sim.stats.explosions].map((v) => Math.round(v * 1000) / 1000).join(" / "),
  };
  (window.__result = result), parent.postMessage({ type: "street-bench", preset, result }, "*");
}
