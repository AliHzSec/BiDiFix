import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

type BrowserTarget = "chrome" | "firefox";

interface BuildOptions {
  browser: BrowserTarget;
  watch: boolean;
  minify: boolean;
}

function parseArgs(argv: string[]): BuildOptions {
  const options: BuildOptions = { browser: "chrome", watch: false, minify: false };
  for (const arg of argv) {
    if (arg.startsWith("--browser=")) {
      const value = arg.slice("--browser=".length);
      if (value !== "chrome" && value !== "firefox") {
        throw new Error(`Unsupported browser target: ${value}`);
      }
      options.browser = value;
    } else if (arg === "--watch") {
      options.watch = true;
    } else if (arg === "--minify") {
      options.minify = true;
    }
  }
  return options;
}

/** Shallow + background-aware merge of base and browser-specific manifests. */
function mergeManifest(
  base: Record<string, unknown>,
  overrides: Record<string, unknown>,
  version: string,
): Record<string, unknown> {
  return { ...base, ...overrides, version };
}

async function buildManifest(browser: BrowserTarget, outDir: string): Promise<void> {
  const [base, overrides, pkg] = await Promise.all([
    readFile(resolve(ROOT, "manifests/base.json"), "utf8"),
    readFile(resolve(ROOT, `manifests/${browser}.json`), "utf8"),
    readFile(resolve(ROOT, "package.json"), "utf8"),
  ]);
  const manifest = mergeManifest(
    JSON.parse(base) as Record<string, unknown>,
    JSON.parse(overrides) as Record<string, unknown>,
    (JSON.parse(pkg) as { version: string }).version,
  );
  await writeFile(resolve(outDir, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
}

const STATIC_PAGES = ["popup", "options", "diagnostics"] as const;

async function copyStatic(outDir: string): Promise<void> {
  for (const page of STATIC_PAGES) {
    await mkdir(resolve(outDir, page), { recursive: true });
    await cp(resolve(ROOT, `src/${page}/${page}.html`), resolve(outDir, `${page}/${page}.html`));
    await cp(resolve(ROOT, `src/${page}/${page}.css`), resolve(outDir, `${page}/${page}.css`));
  }
  await cp(resolve(ROOT, "icons"), resolve(outDir, "icons"), { recursive: true });
}

async function run(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  const outDir = resolve(ROOT, "dist", options.browser);

  await rm(outDir, { recursive: true, force: true });
  await mkdir(outDir, { recursive: true });

  const buildOptions: esbuild.BuildOptions = {
    entryPoints: {
      "content/content": resolve(ROOT, "src/content/content.ts"),
      "background/background": resolve(ROOT, "src/background/background.ts"),
      "popup/popup": resolve(ROOT, "src/popup/popup.ts"),
      "options/options": resolve(ROOT, "src/options/options.ts"),
      "diagnostics/diagnostics": resolve(ROOT, "src/diagnostics/diagnostics.ts"),
    },
    outdir: outDir,
    bundle: true,
    format: "iife",
    target: ["chrome114", "firefox121"],
    platform: "browser",
    sourcemap: options.minify ? false : "linked",
    minify: options.minify,
    logLevel: "info",
  };

  const finalize = async (): Promise<void> => {
    await copyStatic(outDir);
    await buildManifest(options.browser, outDir);
  };

  if (options.watch) {
    const ctx = await esbuild.context({
      ...buildOptions,
      plugins: [
        {
          name: "bidifix-static",
          setup(build) {
            build.onEnd(() => {
              void finalize();
            });
          },
        },
      ],
    });
    await ctx.watch();
    console.log(`[BiDiFix] watching ${options.browser} build -> ${outDir}`);
  } else {
    await esbuild.build(buildOptions);
    await finalize();
    console.log(`[BiDiFix] built ${options.browser} -> ${outDir}`);
  }
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
