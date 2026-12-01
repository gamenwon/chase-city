import { defineConfig } from "vite";
export default defineConfig({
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
