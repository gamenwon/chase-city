// A crawler track: its links spaced evenly round a loop of rollers.
// circles: [z, y, radius] of the outermost rollers, in order round the loop
// (front, bottom front, bottom rear, rear). Points: [z, y, angle], the
// link's own y pointing out of the loop; they run along the ground to the rear.
export function loopOf(circles, thick, pitch = 0.2) {
  // Outer tangents between neighbours, arcs round each.
  const n = circles.length, seg = [], line = [];
  for (let i = 0; i < n; i++) {
    const [z0, y0, r0] = circles[i], [z1, y1, r1] = circles[(i + 1) % n], dz = z1 - z0, dy = y1 - y0, l = Math.hypot(dz, dy), t = Math.atan2(dy, dz), k = Math.acos((r0 - r1) / l);
    const a = t - k; // (the normal's direction: outside is to the right of travel)
    seg.push({ a, from: [z0 + Math.cos(a) * (r0 + thick), y0 + Math.sin(a) * (r0 + thick)], to: [z1 + Math.cos(a) * (r1 + thick), y1 + Math.sin(a) * (r1 + thick)] });
  }
  seg.forEach((s, i) => {
    const next = seg[(i + 1) % n], [z, y, r] = circles[(i + 1) % n];
    line.push([...s.from, s.a]);
    let turn = next.a - s.a;
    while (turn < 0) turn += Math.PI * 2;
    const m = Math.max(1, Math.ceil(turn / 0.06));
    for (let k = 0; k < m; k++) line.push([z + Math.cos(s.a + (turn * k) / m) * (r + thick), y + Math.sin(s.a + (turn * k) / m) * (r + thick), s.a + (turn * k) / m]);
  });
  const all = [...line, line[0]], len = [0];
  for (let i = 1; i < all.length; i++) len.push(len[i - 1] + Math.hypot(all[i][0] - all[i - 1][0], all[i][1] - all[i - 1][1]));
  const total = len.at(-1), count = Math.round(total / pitch), points = [];
  for (let c = 0, i = 0; c < count; c++) {
    const d = (c / count) * total;
    while (len[i + 1] < d) i++;
    const f = (d - len[i]) / (len[i + 1] - len[i] || 1), p = all[i], q = all[i + 1];
    // (Straight runs keep one angle; it only turns round a roller.)
    let da = q[2] - p[2];
    da = Math.atan2(Math.sin(da), Math.cos(da));
    points.push([p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f, p[2] + da * f].map((v) => +v.toFixed(4)));
  }
  return Object.assign(points, { long: total / count });
}
// The pose of link i when the track has run on by `phase` links.
export function linkAt(points, i, phase, out = []) {
  const n = points.length, t = (((i + phase) % n) + n) % n, k = Math.floor(t), f = t - k, a = points[k], b = points[(k + 1) % n], d = b[2] - a[2];
  out[0] = a[0] + (b[0] - a[0]) * f, out[1] = a[1] + (b[1] - a[1]) * f, out[2] = a[2] + Math.atan2(Math.sin(d), Math.cos(d)) * f;
  return out;
}
// The loop's inside as a plain outline [z, y], a few points round each end.
export const outlineOf = (circles, steps = 5) => loopOf(circles, 0.02, 0.02).filter((p, i, all) => {
  // (Kept where it turns; reaches under the links, so no slit.)
  const bend = Math.PI / 2 / steps, q = all[(i + all.length - 1) % all.length];
  return Math.floor(p[2] / bend) !== Math.floor(q[2] / bend);
}).map(([z, y]) => [z, y]);
