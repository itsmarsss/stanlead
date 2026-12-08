// Remotion CLI config. public/ holds symlinks to ../footage and ../audio (made by scripts/scan.mjs),
// so staticFile("footage/S07.mp4") and staticFile("audio/vo/S05.wav") resolve to the real assets.
import { Config } from "@remotion/cli/config";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

Config.setVideoImageFormat("jpeg");
Config.setJpegQuality(92);
Config.setCodec("h264");
Config.setCrf(18);
Config.setPixelFormat("yuv420p");
Config.setAudioBitrate("320k");
Config.setOverwriteOutput(true);
Config.setConcurrency("50%");

// Remotion's downloaded chrome-headless-shell crashes on this Mac (GPU process: "icudtl.dat not
// found in bundle"). Use $REMOTION_CHROME, else Playwright's headless shell if installed, else
// Remotion's default download.
function pickChrome(): string | null {
  if (process.env.REMOTION_CHROME) return process.env.REMOTION_CHROME;
  const root = path.join(os.homedir(), "Library", "Caches", "ms-playwright");
  try {
    const dirs = fs.readdirSync(root).filter((d) => d.startsWith("chromium_headless_shell-")).sort().reverse();
    for (const d of dirs) {
      for (const sub of ["chrome-headless-shell-mac-arm64", "chrome-headless-shell-mac-x64", "chrome-headless-shell-linux64"]) {
        const p = path.join(root, d, sub, "chrome-headless-shell");
        if (fs.existsSync(p)) return p;
      }
    }
  } catch {}
  return null;
}
const chrome = pickChrome();
if (chrome) Config.setBrowserExecutable(chrome);
