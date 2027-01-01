// Pictures for the test district's building (in review): writes
//   src/preview/street/baked/{art,house,house-n,house-l}.webp
//   CHROMIUM=/path/to/chromium node scripts/street-assets.mjs [art] [house]
import fs from "node:fs";
import { createRequire } from "node:module";
import { createServer } from "vite";
const ROOT = new URL("../", import.meta.url), DIR = new URL("src/preview/street/baked/", ROOT), only = process.argv.slice(2), does = (k) => !only.length || only.includes(k);
const { chromium } = createRequire(import.meta.url)("@playwright/test");
const server = await createServer({ root: ROOT.pathname, configFile: false, logLevel: "error", server: { host: "127.0.0.1", port: 5291, hmr: false }, optimizeDeps: { include: ["three"] } });
await server.listen();
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined, args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
try {
  const page = await browser.newPage(), url = server.resolvedUrls.local[0];
  page.on("console", (m) => m.type() === "error" && console.error(m.text().slice(0, 900)));
  await page.route("**/studio.html", (r) => r.fulfill({ contentType: "text/html", body: "<!doctype html><body></body>" }));
  await page.goto(`${url}studio.html`);
  const save = (name, data) => { const f = new URL(name, DIR); fs.mkdirSync(DIR, { recursive: true }), fs.writeFileSync(f, Buffer.from(data.split(",")[1], "base64")), console.log(name, `${(fs.statSync(f).size / 1024).toFixed(0)} KB`); };
  const studio = (fn, ...a) => page.evaluate(async ([fn, a]) => (await import("/src/dev/street-studio.js"))[fn](...a), [fn, a]);
  if (does("art")) save("art.webp", await studio("art"));
  if (does("house")) for (const [name, data] of Object.entries(await studio("sheets", "/src/preview/street/baked/art.webp"))) save(name, data);
} finally {
  await browser.close(), await server.close();
}
