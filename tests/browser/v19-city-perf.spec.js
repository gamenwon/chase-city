import { test, expect } from "@playwright/test";
import { filmedVideo } from "../browser-support/env.js";
import { mkdirSync, writeFileSync } from "node:fs";

// (7th round: the performance test of the V1.9 city spec, on its own; the
// scenario tests are in tests/browser-legacy/v19-city.spec.js.)
// V1.9 city interaction in the real game page (real requestAnimationFrame
// loop, city on, the device's own budget). Each scenario only places the
// player (and, where needed, the person or car it is about) when START is
// pressed; the city, police and physics then run unmodified. Filmed, with
// an overhead evidence frame every 0.25 s of game time and a state log.
const OUT = process.env.FIX_OUT || "test-results/v19-city";
test.use({ video: filmedVideo() });

// Frame rate with the city on, on the real frame loop, while chasing (an
// evasive weave). SwiftShader (software GL) here: compare, do not read the
// absolute numbers as phone FPS.
test("performance: frame time with the city on, governor log", async ({
  page,
}, info) => {
  test.setTimeout(300000);
  await page.goto("/?debug&mission=survival60");
  await page.locator("#start").click();
  const result = await page.evaluate(async () => {
    const { sim: s, input, perf } = window.__CHASE__;
    Object.defineProperty(input, "left", {
      configurable: true,
      get: () => Math.floor(s.elapsed / 2) % 3 === 1,
    });
    const frames = [];
    await new Promise((done) => {
      let lastT = performance.now();
      const startT = lastT;
      const tick = (now) => {
        frames.push(now - lastT);
        lastT = now;
        if (now - startT < 15000) requestAnimationFrame(tick);
        else done();
      };
      requestAnimationFrame(tick);
    });
    frames.sort((a, b) => a - b);
    const mean = frames.reduce((a, b) => a + b, 0) / frames.length;
    return {
      viewport: { w: innerWidth, h: innerHeight },
      fps: +(1000 / mean).toFixed(1),
      p95ms: +frames[Math.floor(frames.length * 0.95)].toFixed(1),
      perf: JSON.parse(JSON.stringify(perf)),
      actors: {
        peds: s.city.pedestrians.length,
        traffic: s.city.traffic.length,
      },
      budget: s.cityBudget,
    };
  });
  mkdirSync(OUT, { recursive: true });
  writeFileSync(
    `${OUT}/${info.project.name}-perf.json`,
    JSON.stringify(result, null, 1),
  );
  await info.attach("v19-perf", {
    body: JSON.stringify(result, null, 2),
    contentType: "application/json",
  });
  expect(result.perf.profile).toBe(
    info.project.name.includes("iphone") ? "mobile" : "desktop",
  );
  expect(result.actors.peds).toBeLessThanOrEqual(result.budget.peds);
});
