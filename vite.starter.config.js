// The STARTER review page on its own (starter-review.html and the in-game
// view it frames), for the review Artifact. The game's build is not touched.
//   npx vite build --config vite.starter.config.js   -> dist/starter-review/
import { defineConfig } from "vite";
export default defineConfig({
  base: "./",
  publicDir: false,
  define: { __BUILD_COMMIT__: JSON.stringify("starter-review") },
  worker: { format: "iife" },
  build: { outDir: "dist/starter-review", emptyOutDir: true, chunkSizeWarningLimit: 2000, rollupOptions: { input: { review: "starter-review.html", drive: "starter-drive.html" }, output: { manualChunks: { three: ["three"] } } } },
});
