import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Build release ZIP artifacts for the Chrome Web Store and Firefox AMO.
 *
 * Each archive is created from *inside* the corresponding dist directory so
 * that `manifest.json` sits at the archive root, which both stores require.
 * Run `npm run build:release` first so the artifacts contain the minified,
 * source-map-free build.
 */
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const TARGETS = ["chrome", "firefox"] as const;

function assertZipAvailable(): void {
  try {
    execFileSync("zip", ["-v"], { stdio: "ignore" });
  } catch {
    throw new Error("`zip` is required to build release artifacts but was not found on PATH.");
  }
}

function run(): void {
  assertZipAvailable();
  const version = (
    JSON.parse(readFileSync(resolve(ROOT, "package.json"), "utf8")) as {
      version: string;
    }
  ).version;
  const outDir = resolve(ROOT, "dist/artifacts");
  mkdirSync(outDir, { recursive: true });

  for (const target of TARGETS) {
    const sourceDir = resolve(ROOT, "dist", target);
    try {
      statSync(resolve(sourceDir, "manifest.json"));
    } catch {
      throw new Error(`Missing build for ${target}: run \`npm run build:release\` first.`);
    }
    const archive = resolve(outDir, `bidifix-${target}-v${version}.zip`);
    rmSync(archive, { force: true });
    // -r recurse, -X strip extra file attributes for reproducible archives.
    execFileSync("zip", ["-r", "-X", archive, "."], { cwd: sourceDir, stdio: "inherit" });
    const size = statSync(archive).size;
    console.log(`[BiDiFix] packaged ${target} -> ${archive} (${(size / 1024).toFixed(1)} KiB)`);
  }
}

run();
