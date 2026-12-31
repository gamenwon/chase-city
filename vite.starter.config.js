// The review pages on their own, for the review Artifact: index.html (two
// tabs), the graphics test district (street.html) and the STARTER page
// (starter-review.html and the in-game view it frames). The game's build is
// not touched.
//   npx vite build --config vite.starter.config.js   -> dist/starter-review/
import { cpSync, renameSync } from "node:fs";
import { defineConfig } from "vite";
// (The display pictures, at the path the game serves them from.)
const pictures = { name: "pictures", closeBundle: () => (["starter", "super", "mini", "monster", "armored", "boss"].forEach((id) => cpSync(`public/vehicles/${id}`, `dist/starter-review/vehicles/${id}`, { recursive: true })), renameSync("dist/starter-review/review-index.html", "dist/starter-review/index.html")) };
export default defineConfig({
  base: "./",
  publicDir: false,
  plugins: [pictures],
  define: { __BUILD_COMMIT__: JSON.stringify("starter-review") },
  worker: { format: "iife" },
  build: { outDir: "dist/starter-review", emptyOutDir: true, chunkSizeWarningLimit: 2000, rollupOptions: { input: { index: "review-index.html", street: "street.html", review: "starter-review.html", drive: "starter-drive.html" }, output: { manualChunks: { three: ["three"] } } } },
});
