// HIGH (display) and LOW (in-game) vehicle models: the limits and files of
// docs/VEHICLE_ASSETS.md, and that the game never pulls in the HIGH side.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { IMAGE_VIEWS } from "../src/render/vehicles/images.js";

const root = new URL("../", import.meta.url), read = (p) => fs.readFileSync(new URL(p, root), "utf8");
const VEHICLES = fs.readdirSync(new URL("src/render/vehicles/", root), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
const model = (id, level) => {
  const s = read(`src/render/vehicles/${id}/${level}.js`);
  return JSON.parse(s.slice(s.indexOf('{"'), s.lastIndexOf("}", level === "low" ? s.lastIndexOf("}") - 1 : undefined) + 1));
};
// Width and height of a WebP file.
function webp(path) {
  const b = fs.readFileSync(new URL(path, root)), kind = b.toString("latin1", 12, 16);
  assert.equal(b.toString("latin1", 8, 12), "WEBP", path);
  if (kind === "VP8X") return { w: b.readUIntLE(24, 3) + 1, h: b.readUIntLE(27, 3) + 1, alpha: !!(b[20] & 16) };
  const n = b.readUInt32LE(21); // VP8L
  return { w: (n & 0x3fff) + 1, h: ((n >> 14) & 0x3fff) + 1, alpha: true };
}

// Design proposals: only the display model until the design is approved. Once
// it is, take the name off this list and the checks below apply to it too.
const PROPOSALS = [];
for (const id of PROPOSALS) test(`${id} (proposal): display model only`, () => {
  const high = model(id, "high");
  const moving = (high.moving || []).reduce((n, p) => n + p.i, 0) + (high.track ? high.track.i * high.track.links.length * 2 : 0);
  assert.ok((high.body.i + high.glass.i + high.wheels.reduce((n, w) => n + w.i * 2, 0) + moving) / 3 <= 50000, "at most 50,000 triangles");
  assert.equal(fs.existsSync(new URL(`src/render/vehicles/${id}/low.js`, root)), false, "approved? then off the list");
});
for (const id of VEHICLES.filter((v) => !PROPOSALS.includes(v))) {
  test(`${id}: the LOW model stays within its budget and HIGH's size`, () => {
    const low = model(id, "low"), high = model(id, "high");
    // (Tracks: one link, drawn as often as it lies round both of them.)
    const moving = (m) => (m.moving || []).reduce((n, p) => n + p.i, 0) + (m.track ? m.track.i * m.track.links.length * 2 : 0);
    assert.ok((low.body.i + (low.wheel?.i ?? 0) * 4 + moving(low)) / 3 <= 1500, "at most 1,500 triangles");
    assert.deepEqual((low.moving || []).map((p) => [p.name, p.on, p.at]), (high.moving || []).map((p) => [p.name, p.on, p.at]), "the same moving pieces");
    const t = webp(`src/render/vehicles/${id}/low.webp`);
    assert.ok(t.w === t.h && t.w <= 320, `texture ${t.w}x${t.h}`);
    assert.deepEqual(low.axles, high.axles, "wheels in the same places");
    assert.deepEqual(low.lamps, high.lamps, "lamps in the same places");
    assert.ok((high.body.i + high.glass.i + high.wheels.reduce((n, w) => n + w.i * 2, 0) + moving(high)) / 3 <= 50000, "display: at most 50,000 triangles");
    assert.equal(low.scale || 1, { mini: 0.66 }[id] || 1, "the approved size in the game");
    const bytes = (f) => fs.statSync(new URL(`src/render/vehicles/${id}/${f}`, root)).size;
    assert.ok(bytes("low.js") + bytes("low.webp") < bytes("high.js") / 6, "a small download");
  });
  test(`${id}: every display picture is there, at its size, see-through`, () => {
    for (const [view, { size: [w, h] }] of Object.entries(IMAGE_VIEWS)) assert.deepEqual(webp(`public/vehicles/${id}/${view}.webp`), { w, h, alpha: true }, view);
  });
}
// The user's rule: STARTER, the free car, looks used; cars bought with coins are clean.
test("only STARTER is worn", () => {
  for (const id of VEHICLES) assert.equal(model(id, "high").age ?? 1, id === "starter" ? 1 : 0, id);
});
test("the game's renderer does not import the HIGH side", () => {
  const seen = new Set();
  const walk = (file) => {
    if (seen.has(file.pathname)) return;
    seen.add(file.pathname);
    const s = fs.readFileSync(file, "utf8");
    for (const [, p] of s.matchAll(/^(?:import|export)[^;]*?from\s+"(\.[^"]+\.js)"/gms)) walk(new URL(p, file));
  };
  walk(new URL("src/render/scene.js", root));
  const names = [...seen].map((p) => p.split("/src/")[1]);
  assert.ok(names.includes("render/vehicles/low.js"));
  assert.deepEqual(names.filter((n) => /vehicles\/(high|material|wear|sculpt|images|atlas|.*\/)/.test(n)), []);
});
