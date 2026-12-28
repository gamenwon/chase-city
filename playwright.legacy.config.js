import { defineConfig } from "@playwright/test";
import { baseConfig } from "./tests/browser-support/config.js";

// Legacy browser suite: specs written against earlier versions' UI and
// fixed map (see tests/browser-legacy/README.md). Not part of the default
// run; kept and runnable: npm run test:browser:legacy
export default defineConfig({
  ...baseConfig({ testDir: "./tests/browser-legacy", report: "test-results/report-legacy.json" }),
  outputDir: "test-results/legacy",
});
