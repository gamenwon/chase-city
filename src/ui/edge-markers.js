// Shared direction indicators (CITY CHAOS / CHAOS MODE targets, repairs,
// the DECOY): a bold arrow with a strong dark outline and the distance
// under it, on the screen edge toward what it points at.
//
// Placement keeps clear of the HUD: the score and objective cards, the
// pause button, the HP gauge, the item buttons and the steering pads (their
// on-screen boxes, re-read a few times a second). A marker whose edge spot
// is covered slides along the screen edge to the nearest free spot, and its
// arrow is re-aimed from where it ended up toward the target, so the
// direction stays true. Markers also keep apart from each other.

const HUD_PARTS = ["#hud-score", "#objective", "#pause", "#hp-box", "#items .item", "#touch .steering button", "#mission-banner", "#chaos-pop", "#escape-guidance"];
const PAD = 6; // px kept round a HUD box
const SIZE = 46; // px a marker takes (arrow and distance)
const EDGE = 28; // px from the screen edge

let cache = { at: -1, w: 0, h: 0, rects: [] };
export function hudRects(now = performance.now()) {
  if (now - cache.at < 250 && cache.w === innerWidth && cache.h === innerHeight) return cache.rects;
  const rects = [];
  for (const sel of HUD_PARTS)
    for (const el of document.querySelectorAll(sel)) {
      if (el.hidden || el.closest("[hidden]")) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) continue;
      const cs = getComputedStyle(el);
      if (cs.display === "none" || cs.visibility === "hidden" || +cs.opacity === 0) continue;
      rects.push({ l: r.left - PAD, t: r.top - PAD, r: r.right + PAD, b: r.bottom + PAD });
    }
  cache = { at: now, w: innerWidth, h: innerHeight, rects };
  return rects;
}

const hits = (x, y, q, half) => x + half > q.l && x - half < q.r && y + half > q.t && y - half < q.b;

// The edge rectangle as a loop: position t (px along it) <-> point.
function loop(W, H) {
  const l = EDGE, t = EDGE + 8, r = W - EDGE, b = H - EDGE;
  const w = r - l, h = b - t, L = 2 * (w + h);
  const at = (s) => {
    s = ((s % L) + L) % L;
    if (s < w) return { x: l + s, y: t };
    if (s < w + h) return { x: r, y: t + (s - w) };
    if (s < 2 * w + h) return { x: r - (s - w - h), y: b };
    return { x: l, y: b - (s - 2 * w - h) };
  };
  const of = (x, y) => {
    x = Math.min(r, Math.max(l, x));
    y = Math.min(b, Math.max(t, y));
    const d = [y - t, r - x, b - y, x - l];
    const k = d.indexOf(Math.min(...d));
    return k === 0 ? x - l : k === 1 ? w + (y - t) : k === 2 ? w + h + (r - x) : 2 * w + h + (b - y);
  };
  return { at, of, L };
}

// Place one marker. q: { sx, sy } its edge spot (0..1 from the top left),
// { hx, hy } the player's screen spot and { dx, dy } the direction to the
// target (screen px, y down). Returns { x, y, angle } (deg, 0 = up).
export function placeMarker(q, rects, placed, W = innerWidth, H = innerHeight) {
  const E = loop(W, H), half = SIZE / 2;
  const free = (p) => !rects.some((r) => hits(p.x, p.y, r, half)) && !placed.some((o) => Math.abs(o.x - p.x) < SIZE && Math.abs(o.y - p.y) < SIZE);
  const t0 = E.of(q.sx * W, q.sy * H);
  let best = E.at(t0);
  if (!free(best))
    for (let s = 12; s < E.L / 2; s += 12) {
      const a = E.at(t0 + s), b = E.at(t0 - s);
      if (free(a)) {
        best = a;
        break;
      }
      if (free(b)) {
        best = b;
        break;
      }
    }
  // Aim from where it is toward the target (far along the true direction
  // from the player's spot).
  let angle = q.angle ?? 0;
  if (q.hx != null && (q.dx || q.dy)) {
    const len = Math.hypot(q.dx, q.dy), far = 4 * Math.max(W, H);
    const fx = q.hx * W + (q.dx / len) * far, fy = q.hy * H + (q.dy / len) * far;
    angle = (Math.atan2(fx - best.x, -(fy - best.y)) * 180) / Math.PI;
  }
  placed.push(best);
  return { x: best.x, y: best.y, angle };
}

// The marker element: an outlined arrow (rotates) over a distance pill.
export const ARROW_HTML =
  '<svg class="em-arrow" viewBox="0 0 40 40" aria-hidden="true"><path d="M20 3 L35 25 L26 23 L26 36 L14 36 L14 23 L5 25 Z"/></svg><b class="em-dist"></b>';
export function drawMarker(el, pos, distance, label = "") {
  el.style.left = `${pos.x.toFixed(0)}px`;
  el.style.top = `${pos.y.toFixed(0)}px`;
  el.firstChild.style.transform = `rotate(${pos.angle.toFixed(0)}deg)`;
  const text = label ? `${label} ${distance}m` : `${distance}m`;
  if (el.lastChild.textContent !== text) el.lastChild.textContent = text;
}
