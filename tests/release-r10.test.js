// 10th round release checks on the game page itself (index.html): the tab
// icon is declared (the browser's automatic /favicon.ico request was a 404
// on every load) and every icon / manifest the page names exists in public/.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
const pub = (p) => new URL(`../public/${p.replace(/^\.\//, "")}`, import.meta.url);

test("index.html declares a tab icon, and the icons and manifest it names exist", () => {
  const icon = html.match(/<link rel="icon"[^>]*href="([^"]+)"/);
  assert.ok(icon, "a <link rel=icon>");
  for (const [, href] of html.matchAll(/<link rel="(?:icon|apple-touch-icon|manifest)"[^>]*href="([^"]+)"/g)) assert.ok(fs.existsSync(pub(href)), href);
  const manifest = JSON.parse(fs.readFileSync(pub("manifest.webmanifest"), "utf8"));
  for (const i of manifest.icons) assert.ok(fs.existsSync(pub(i.src)), i.src);
});
