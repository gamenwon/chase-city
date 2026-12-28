import { defineConfig } from "@playwright/test";
import { baseConfig } from "./tests/browser-support/config.js";

// Current browser suite (tests/browser): the game as it is now.
// The older specs written for earlier versions' UI live in
// tests/browser-legacy and run with playwright.legacy.config.js
// (npm run test:browser:legacy); see tests/browser-legacy/README.md.
export default defineConfig(baseConfig({ testDir: "./tests/browser", report: "test-results/report.json" }));
