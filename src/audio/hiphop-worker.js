// Renders a hip-hop BGM track (hiphop.js) off the main thread, so the
// game keeps its frame rate while the loop is synthesized; the samples
// are handed back without copying (transferred).
import { renderHipHop } from "./hiphop.js";

self.onmessage = (e) => {
  const { id, rate, token } = e.data;
  try {
    const r = renderHipHop(id, rate);
    self.postMessage({ token, id, left: r.left, right: r.right, sampleRate: r.sampleRate }, [r.left.buffer, r.right.buffer]);
  } catch (err) {
    self.postMessage({ token, id, error: String(err?.message || err) });
  }
};
