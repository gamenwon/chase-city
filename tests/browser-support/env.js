// Shared by playwright.config.js, playwright.legacy.config.js and the specs
// that film their runs. Node-only (read by the Playwright runner, never by
// the game page).
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { homedir, platform } from "node:os";

const require = createRequire(import.meta.url);

function browsersDir() {
  const env = process.env.PLAYWRIGHT_BROWSERS_PATH;
  if (env && env !== "0") return env;
  if (platform() === "darwin") return join(homedir(), "Library", "Caches", "ms-playwright");
  if (platform() === "win32") return join(process.env.LOCALAPPDATA || homedir(), "ms-playwright");
  return join(process.env.XDG_CACHE_HOME || join(homedir(), ".cache"), "ms-playwright");
}

// Playwright records video by piping frames to its own pinned ffmpeg build
// (browsers.json "ffmpeg" revision, e.g. ffmpeg-1013/ffmpeg-linux). When
// that build is not installed, every page in a test that asks for video
// fails at newPage() before the test body runs ("Executable doesn't exist
// ... install ffmpeg"), so the test's own checks never execute.
export function ffmpegPath() {
  try {
    const core = dirname(require.resolve("playwright-core/package.json"));
    const list = JSON.parse(readFileSync(join(core, "browsers.json"), "utf8")).browsers;
    const ff = list.find((b) => b.name === "ffmpeg");
    const exe =
      platform() === "darwin" ? "ffmpeg-mac" : platform() === "win32" ? "ffmpeg-win64.exe" : "ffmpeg-linux";
    return join(browsersDir(), `ffmpeg-${ff.revision}`, exe);
  } catch {
    return null;
  }
}

export const videoAvailable = (() => {
  const p = ffmpegPath();
  return !!p && existsSync(p);
})();

// Video for specs that film their runs as evidence ("on"). The video is
// evidence only: no assertion reads it. Without Playwright's ffmpeg the run
// is not filmed (and says so) but every check still runs. Set
// PW_REQUIRE_VIDEO=1 to make a missing ffmpeg an error instead (e.g. when
// regenerating the evidence films under docs/evidence/).
export function filmedVideo() {
  if (videoAvailable) return "on";
  if (process.env.PW_REQUIRE_VIDEO === "1")
    throw new Error(`PW_REQUIRE_VIDEO=1 but Playwright's ffmpeg is missing: ${ffmpegPath()}`);
  if (!filmedVideo.warned) {
    filmedVideo.warned = true;
    console.warn(`[chase-city] Playwright ffmpeg not found (${ffmpegPath()}): filmed specs run without video.`);
  }
  return "off";
}

// Chromium to launch: the pinned Playwright build by default; set
// PW_CHROMIUM_PATH when only a different Chromium is installed (the
// project's Playwright 1.65 pins chromium-1254; some sandboxes ship
// another revision).
export function launchOptions(args) {
  const opts = { args };
  if (process.env.PW_CHROMIUM_PATH) opts.executablePath = process.env.PW_CHROMIUM_PATH;
  return opts;
}

// Test dev server port (not 5173, so a developer's own `npm run dev` with
// file watching is never reused by a test run).
export const testPort = Number(process.env.PW_PORT || 5179);
