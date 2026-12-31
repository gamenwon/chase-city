// The shared picture of the new DOWNTOWN's buildings: writes
//   src/render/downtown/{atlas,atlas-l,road,fx}.webp
//   CHROMIUM=/path/to/chromium node scripts/downtown-assets.mjs
import fs from "node:fs";
import { createRequire } from "node:module";
import { createServer } from "vite";
const ROOT = new URL("../", import.meta.url), DIR = new URL("src/render/downtown/", ROOT);
const { chromium } = createRequire(import.meta.url)("@playwright/test");
const server = await createServer({ root: ROOT.pathname, configFile: false, logLevel: "error", server: { host: "127.0.0.1", port: +process.env.TOOL_PORT || 5292, hmr: false } });
await server.listen();
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
try {
  const page = await browser.newPage(), url = server.resolvedUrls.local[0];
  await page.route("**/studio.html", (r) => r.fulfill({ contentType: "text/html", body: "<!doctype html><body></body>" }));
  await page.goto(`${url}studio.html`);
  // (The light picture holds numbers, not a view: kept without loss.)
  const out = await page.evaluate(async () => {
    const { drawAtlas } = await import("/src/render/downtown/art.js"), { drawRoad } = await import("/src/render/downtown/road.js"), { drawFx } = await import("/src/render/downtown/fxart.js"), [a, b, c, d] = [0, 0, 0, 0].map(() => document.createElement("canvas"));
    return drawAtlas(a, b), drawRoad(c), drawFx(d), [a.toDataURL("image/webp", 0.88), b.toDataURL("image/webp", 1), c.toDataURL("image/webp", 0.88), d.toDataURL("image/webp", 0.8)];
  });
  for (const [i, name] of ["atlas.webp", "atlas-l.webp", "road.webp", "fx.webp"].entries()) { const f = new URL(name, DIR); fs.writeFileSync(f, Buffer.from(out[i].split(",")[1], "base64")), console.log(name, `${(fs.statSync(f).size / 1024).toFixed(0)} KB`); }
} finally {
  await browser.close(), await server.close();
}
