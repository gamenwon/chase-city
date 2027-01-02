// 14th round: graphics quality LOW / STANDARD / HIGH in the game. C's
// numbers (preview/street/presets.js) for the picture only; STANDARD by
// default; a device setting kept apart from the save; the rules never
// read it.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { PRESETS, TIERS } from "../src/preview/street/presets.js";
import { qualitySettings, storedQuality, QUALITY_IDS, QUALITY_DEFAULT, QUALITY_KEY } from "../src/render/quality.js";

test("three options from C's presets, finer step by step; STANDARD the default", () => {
  assert.deepEqual(QUALITY_IDS, ["low", "standard", "high"]);
  assert.equal(QUALITY_DEFAULT, "standard");
  for (const phone of [true, false]) {
    const [L, S, H] = QUALITY_IDS.map((id) => qualitySettings(id, phone));
    for (const [q, id] of [[L, "low"], [S, "standard"], [H, "high"]]) {
      const t = TIERS[PRESETS[id].tiers](phone)[0];
      assert.equal(q.pixelRatio, t.pr);
      assert.equal(q.shadowMap, t.shadow);
      assert.equal(q.post, PRESETS[id].post);
      assert.equal(q.bloom, PRESETS[id].bloom);
    }
    assert.ok(L.pixelRatio <= S.pixelRatio && S.pixelRatio <= H.pixelRatio);
    assert.ok(L.shadowMap <= S.shadowMap && S.shadowMap <= H.shadowMap);
    assert.equal(L.post, false);
  }
  assert.equal(qualitySettings("ultra", true).id, "standard", "an unknown one is STANDARD");
});

test("remembered as a device setting, not in the save; anything unknown reads as STANDARD", () => {
  const store = (v) => ({ getItem: (k) => (k === QUALITY_KEY ? v : null) });
  assert.equal(storedQuality(store(null)), "standard");
  assert.equal(storedQuality(store("high")), "high");
  assert.equal(storedQuality(store("junk")), "standard");
  assert.equal(storedQuality({ getItem: () => { throw new Error("private mode"); } }), "standard");
  assert.notEqual(QUALITY_KEY, "chase-city-progress");
});

test("the rules never read the quality: no game or world module imports it", () => {
  const dirs = ["src/game", "src/world"];
  for (const d of dirs)
    for (const f of readdirSync(d, { recursive: true }).filter((f) => f.endsWith(".js"))) {
      const text = readFileSync(`${d}/${f}`, "utf8");
      assert.ok(!/render\/quality|quality\.js|preview\/street/.test(text), `${d}/${f}`);
    }
  // And the option touches the renderer only (no simulation in it).
  const q = readFileSync("src/render/quality.js", "utf8");
  assert.ok(!/from "\.\.\/game\//.test(q) && !/\bsim\b/.test(q));
  // (15th round: C's city look, which the option turns on, reads where
  // things are but writes nothing of the simulation and imports no rules.)
  const s = readFileSync("src/render/street-look.js", "utf8");
  assert.ok(!/from "\.\.\/game\//.test(s), "street-look imports no rules");
  assert.ok(!/\bsim\.[\w.?\[\]]+\s*(=(?!=)|\+=|-=|\+\+|--)/.test(s), "street-look writes nothing of sim");
  assert.ok(!/Math\.random/.test(s), "street-look throws none of the game's dice");
});
