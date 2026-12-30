// Renders the menu art from the real game models, in the dev server:
//   npx vite --port 5199 &   node scripts/art.cjs [url] [what,what...]
//   what: thumbs, cars, garage, key, wide, maps (default: all)
// Output: public/vehicles/<id>.webp (cards), public/menu/*.webp.
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path");
const URL = process.argv[2] || "http://127.0.0.1:5199/";
const WHAT = (process.argv[3] || "thumbs,cars,garage,key,wide,maps").split(",");
const SS = Number(process.env.SS || 2), OUT = process.env.OUT || path.join(__dirname, "..", "public");
const IDS = ["starter", "super", "mini", "monster", "armored"];
(async () => {
  const b = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined, args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const save = (f, url) => { const p = path.join(OUT, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, Buffer.from(url.split(",")[1], "base64")); console.log(f, Math.round(fs.statSync(p).size / 1024) + " KB"); };
  const run = async (fn, arg) => {
    const p = await b.newPage();
    p.setDefaultTimeout(0);
    p.on("pageerror", (e) => console.log("ERR", e.message));
    p.on("console", (m) => m.type() === "error" && !/404/.test(m.text()) && console.log("CON", m.text().slice(0, 300)));
    await p.route("**/__art", (r) => r.fulfill({ contentType: "text/html", body: "<!doctype html>" }));
    await p.goto(URL + "__art");
    const out = await p.evaluate(fn, arg);
    await p.close();
    return out;
  };
  const jobs = [];
  if (WHAT.includes("thumbs")) jobs.push((async () => { for (const id of IDS) save(`vehicles/${id}.webp`, await run(async ([id]) => (await import("/src/dev/studio.js")).carShot(id, { w: 480, h: 300, ss: 3, az: 42, el: 13 }), [id])); })());
  if (WHAT.includes("cars")) jobs.push((async () => { for (const id of IDS) save(`menu/car-${id}.webp`, await run(async ([id, ss]) => { const k = await import("/src/dev/keyart.js"); return (await import("/src/dev/studio.js")).carShot(id, { w: 1000, h: 800, ss, ...k.GARAGE_VIEW, fit: k.GARAGE_FIT, shadow: 0.5 }); }, [id, SS])); })());
  if (WHAT.includes("garage")) jobs.push(run(async ([ss]) => (await import("/src/dev/keyart.js")).garage({ ss }), [SS]).then((u) => save("menu/garage.webp", u)));
  if (WHAT.includes("key")) jobs.push(run(async ([ss]) => (await import("/src/dev/keyart.js")).keyArt({ w: 900, h: 1700, ss }), [SS]).then((u) => save("menu/key-portrait.webp", u)));
  if (WHAT.includes("wide")) jobs.push(run(async ([ss]) => (await import("/src/dev/keyart.js")).keyArt({ w: 1680, h: 945, ss, wide: true }), [SS]).then((u) => save("menu/key-wide.webp", u)));
  for (const m of ["downtown", "port"]) if (WHAT.includes("maps") || WHAT.includes(m)) jobs.push((async () => { for (const wide of [false, true]) save(`menu/map-${m}${wide ? "-wide" : ""}.webp`, await run(async ([m, ss, wide]) => (await import("/src/dev/mapart.js")).MAPS_ART[m]({ ss, wide, w: wide ? 1280 : 960, h: wide ? 340 : 640 }), [m, SS, wide])); })());
  await Promise.all(jobs);
  await b.close();
})();
