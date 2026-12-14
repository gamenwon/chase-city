import { defineConfig } from "vite";
import { execSync } from "node:child_process";
// The commit a build was made from (the developer test panel's report
// line): the host's own variable, else git, else unknown.
function commit() {
  const env = process.env.CF_PAGES_COMMIT_SHA || process.env.WORKERS_CI_COMMIT_SHA;
  if (env) return env.slice(0, 7);
  try {
    return execSync("git rev-parse --short HEAD", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
  } catch {
    return "unknown";
  }
}
export default defineConfig({
  define: { __BUILD_COMMIT__: JSON.stringify(commit()) },
  // (The BGM render worker as a classic script: older iOS Safari and
  // Android WebViews have no module workers.)
  worker: { format: "iife" },
  build: {
    rollupOptions: {
      // V2.0: the art comparison sample is its own page next to the game.
      input: {
        main: "index.html",
        art: "art-sample.html",
        direction: "art-direction.html",
        district: "art-district.html",
        locations: "locations.html",
        collapse: "collapse.html",
      },
      output: { manualChunks: { three: ["three"] } },
    },
  },
});
