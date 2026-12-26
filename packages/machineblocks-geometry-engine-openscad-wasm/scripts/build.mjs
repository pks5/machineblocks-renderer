// Bundles the self-contained host and webview parts named in package.json machineblocks.geometryEngine.
import { build } from "esbuild";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

const common = {
  absWorkingDir: root,
  bundle: true,
  minify: true,
  legalComments: "linked",
  logLevel: "info",
};

await Promise.all([
  build({
    ...common,
    entryPoints: ["src/host/index.ts"],
    outfile: "dist/host.cjs",
    platform: "node",
    format: "cjs",
    target: "node20",
  }),
  build({
    ...common,
    entryPoints: ["src/webview/index.ts"],
    outfile: "dist/webview.js",
    platform: "browser",
    format: "iife",
    target: "es2022",
  }),
]);
