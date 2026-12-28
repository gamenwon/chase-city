import { defineConfig, mergeConfig } from "vite";
import base from "./vite.config.js";

// Dev server for the Playwright browser tests only (playwright.config.js
// and playwright.legacy.config.js start it). A normal `npm run dev` server
// watches src/ and pushes a full page reload (or an HMR update) to every
// open page when a file changes; during a long browser run any edit, git
// checkout or build output made the game page reload under a running test,
// which then failed at random. Here nothing is watched and there is no HMR
// socket: a page only ever loads the code as it was when its own
// page.goto() ran, and a reload happens only when a test asks for one.
// (Modules already served stay cached for the life of the server: restart
// the run to test new code.)
export default mergeConfig(
  base,
  defineConfig({
    server: { hmr: false, watch: null },
    clearScreen: false,
  }),
);
