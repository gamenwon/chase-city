// Common Playwright settings for the current suite (playwright.config.js)
// and the legacy suite (playwright.legacy.config.js).
import { devices } from "@playwright/test";
import { launchOptions, testPort } from "./env.js";

const GL_ARGS = ["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"];

export function baseConfig({ testDir, report }) {
  const url = `http://127.0.0.1:${testPort}`;
  return {
    testDir,
    timeout: 120000,
    reporter: [["list"], ["json", { outputFile: report }]],
    fullyParallel: false,
    workers: 1,
    use: {
      baseURL: url,
      launchOptions: launchOptions(GL_ARGS),
    },
    // vite.test.config.js: no file watching, no HMR, so a page is never
    // reloaded under a running test when a file changes. Always our own
    // server (never a reused `npm run dev` that watches files) unless
    // PW_REUSE_SERVER=1.
    webServer: {
      command: `npx vite --config vite.test.config.js --host 127.0.0.1 --port ${testPort} --strictPort`,
      url,
      reuseExistingServer: process.env.PW_REUSE_SERVER === "1",
      timeout: 60000,
    },
    projects: [
      {
        name: "desktop-chromium",
        use: { ...devices["Desktop Chrome"], viewport: { width: 1100, height: 740 } },
      },
      {
        name: "iphone-webkit",
        use: { ...devices["iPhone 13"], defaultBrowserType: "webkit", launchOptions: {} },
      },
      // The iPhone 13 screen and touch on Chromium, for machines without
      // WebKit (what the earlier rounds ran from temporary configs).
      {
        name: "iphone-chromium",
        use: { ...devices["iPhone 13"], defaultBrowserType: "chromium" },
      },
    ],
  };
}
