// The STARTER review page on its own (starter-review.html and the in-game
// view it frames), for the review Artifact. The game's build is not touched.
//   npx vite build --config vite.starter.config.js   -> dist/starter-review/
import { cpSync } from "node:fs";
import { defineConfig } from "vite";
// (The display pictures, at the path the game serves them from.)
const pictures = { name: "pictures", closeBundle: () => cpSync("public/vehicles/starter", "dist/starter-review/vehicles/starter", { recursive: true }) };
export default defineConfig({
  base: "./",
  publicDir: false,
  plugins: [pictures],
  define: { __BUILD_COMMIT__: JSON.stringify("starter-review") },
  worker: { format: "iife" },
  build: { outDir: "dist/starter-review", emptyOutDir: true, chunkSizeWarningLimit: 2000, rollupOptions: { input: { review: "starter-review.html", drive: "starter-drive.html" }, output: { manualChunks: { three: ["three"] } } } },
});
