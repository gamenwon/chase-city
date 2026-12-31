// The one picture of every crash and collapse effect (fx.webp, made by
// scripts/downtown-assets.mjs): four clouds of dust, two of fire smoke, a
// shock ring, a flash, three of fire, a soft glow. Grey, the colour comes
// from the effect; only the fire has its own.
export const FX_COLS = 4, FX_ROWS = 3, TILE = 256;
export const FX = { dust: [0, 1, 2, 3], smoke: [4, 5], ring: 6, flash: 7, fire: [8, 9, 10], glow: 11 };
export function drawFx(c) {
  Object.assign(c, { width: FX_COLS * TILE, height: FX_ROWS * TILE });
  const g = c.getContext("2d");
  let s = 91;
  const R = () => ((s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0) / 4294967296);
  const tile = (i, draw) => { g.save(), g.beginPath(), g.rect((i % 4) * TILE, Math.floor(i / 4) * TILE, TILE, TILE), g.clip(), g.translate((i % 4) * TILE + TILE / 2, Math.floor(i / 4) * TILE + TILE / 2), draw(), g.restore(); };
  // A heap of round lobes, each lit from above left, dark ones behind.
  const cloud = (n, spread, lo, hi, light, dark, edge) => () => {
    const lobes = Array.from({ length: n }, () => { const a = R() * 6.3, d = Math.sqrt(R()) * spread, r = lo + R() * (hi - lo) * (1 - d / 160); return [Math.cos(a) * d, Math.sin(a) * d * 0.82, r]; }).sort((a, b) => a[1] * 0.4 - a[2] * 0.6 - (b[1] * 0.4 - b[2] * 0.6));
    lobes.forEach(([x, y, r], i) => {
      const k = Math.max(0, Math.min(1, 0.55 - y / (spread * 1.7) + (i / n) * 0.15)), v = (q) => Math.round(dark + (light - dark) * q), q = g.createRadialGradient(x - r * 0.3, y - r * 0.42, r * 0.05, x, y, r), a = v(0.55 + k * 0.45), b = v(k * 0.45);
      q.addColorStop(0, `rgba(${a},${a},${a},.95)`), q.addColorStop(edge, `rgba(${(a + b) >> 1},${(a + b) >> 1},${(a + b) >> 1},.72)`), q.addColorStop(1, `rgba(${b},${b},${b},0)`);
      (g.fillStyle = q), g.beginPath(), g.arc(x, y, r, 0, 7), g.fill();
    });
  };
  for (const i of FX.dust) tile(i, cloud(26, 66, 26, 54, 255, 150, 0.62));
  for (const i of FX.smoke) tile(i, cloud(22, 62, 24, 58, 215, 70, 0.5));
  tile(FX.ring, () => { for (const [r, w, a] of [[96, 34, 0.35], [104, 14, 0.8]]) (g.strokeStyle = `rgba(255,255,255,${a})`), (g.lineWidth = w), g.beginPath(), g.arc(0, 0, r, 0, 7), g.stroke(); g.globalCompositeOperation = "destination-out"; for (let i = 0; i < 26; i++) { const a = R() * 6.3; (g.globalAlpha = 0.5 + R() * 0.5), g.save(), g.rotate(a), g.fillRect(70, -2 - R() * 5, 58, 3 + R() * 9), g.restore(); } });
  tile(FX.flash, () => { const q = g.createRadialGradient(0, 0, 0, 0, 0, 120); q.addColorStop(0, "#fff"), q.addColorStop(0.3, "rgba(255,255,255,.75)"), q.addColorStop(1, "rgba(255,255,255,0)"); (g.fillStyle = q), g.beginPath(); for (let i = 0; i < 22; i++) { const a = (i / 22) * 6.283, r = i % 2 ? 40 : 80 + R() * 44; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.fill(); });
  // Fire: a boiling ball with tongues, one colour laid on another like a
  // sprayed picture: dark red, orange, yellow, nearly white.
  for (const i of FX.fire) tile(i, () => {
    const lobes = Array.from({ length: 11 }, (_, k) => { const a = (k / 11) * 6.283 + R() * 0.5, d = 34 + R() * 30; return [Math.cos(a) * d, Math.sin(a) * d, 25 + R() * 17]; }), tongues = Array.from({ length: 6 }, (_, k) => [(k / 6) * 6.283 + R(), 92 + R() * 26]);
    for (const [size, colour, blur, up] of [[1, "rgba(190,34,14,.85)", 5, 0], [0.86, "#ee4d0c", 2.5, 1], [0.64, "#ff981a", 3, 5], [0.42, "#ffd447", 4, 9], [0.2, "#fff3bd", 6, 11]]) {
      (g.filter = `blur(${blur}px)`), (g.fillStyle = colour), g.beginPath(), g.arc(0, up, 52 * size, 0, 7), g.fill();
      for (const [x, y, r] of lobes) g.beginPath(), g.arc(x * (0.5 + size * 0.5), y * (0.5 + size * 0.5) + up, r * size, 0, 7), g.fill();
      if (size > 0.6) for (const [a, d] of tongues) { const q = d * size, c = Math.cos(a), n = Math.sin(a), b = 17 * size; g.beginPath(), g.moveTo(c * 30 - n * b, n * 30 + c * b + up), g.quadraticCurveTo(c * q * 0.75 - n * b * 0.6, n * q * 0.75 + c * b * 0.6 + up, c * q, n * q + up), g.quadraticCurveTo(c * q * 0.6 + n * b, n * q * 0.6 - c * b + up, c * 30 + n * b, n * 30 - c * b + up), g.fill(); }
    }
    g.filter = "none";
  });
  tile(FX.glow, () => { const q = g.createRadialGradient(0, 0, 0, 0, 0, 122); q.addColorStop(0, "rgba(255,255,255,.95)"), q.addColorStop(0.45, "rgba(255,255,255,.38)"), q.addColorStop(1, "rgba(255,255,255,0)"), (g.fillStyle = q), g.fillRect(-128, -128, 256, 256); });
}
