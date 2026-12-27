import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { normalize } from "@machineblocks/render";

export {
  blocksRootFromFile,
  generatedFilePath,
  isInside,
  normalize,
  packageRootOf,
  sourceRootFor,
} from "@machineblocks/render";

const SCAD_LIBRARY = "@machineblocks/scad-library";
const MACHINEBLOCKS_CORE = "@machineblocks/core";

export const DEFAULT_OUTPUT_DIR = "scad";

/** A relative mbLibPath resolves against the project root. A missing one takes the installed library. */
export function resolveMbLibPath(configured: string | undefined, rootDir: string | undefined): string | undefined {
  if (configured !== undefined) {
    if (isAbsolute(configured) || rootDir === undefined) {
      return configured;
    }
    return normalize(resolve(rootDir, configured));
  }
  return defaultMbLibPath(rootDir);
}

/**
 * The installed SCAD library, as seen from the project first and from this package second.
 * A core package that still ships the library (up to 3.0.2) stands in for it.
 */
export function defaultMbLibPath(rootDir: string | undefined): string | undefined {
  const bases = rootDir === undefined ? [import.meta.url] : [join(rootDir, "package.json"), import.meta.url];
  for (const base of bases) {
    for (const name of [SCAD_LIBRARY, MACHINEBLOCKS_CORE]) {
      const root = installedPackage(name, base);
      if (root !== undefined && existsSync(join(root, "lib", "block.scad"))) {
        return normalize(root);
      }
    }
  }
  return undefined;
}

function installedPackage(name: string, base: string): string | undefined {
  try {
    return dirname(createRequire(base).resolve(`${name}/package.json`));
  } catch {
    return undefined;
  }
}

