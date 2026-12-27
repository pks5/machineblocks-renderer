import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { packageSrcDir } from "@blockml/framework";
import { pathForManifestation } from "./naming.js";
import { joinPosix } from "./paths.js";

const SCAD_LIBRARY = "@machineblocks/scad-library";
const MACHINEBLOCKS_CORE = "@machineblocks/core";

export const DEFAULT_OUTPUT_DIR = "scad";

/** Nearest directory above `file` that holds a package.json. */
export function packageRootOf(file: string): string | undefined {
  let dir = dirname(resolve(file));
  for (;;) {
    if (existsSync(join(dir, "package.json"))) {
      return dir;
    }
    const parent = dirname(dir);
    if (parent === dir) {
      return undefined;
    }
    dir = parent;
  }
}

/**
 * Source folder of the package that owns `file`: package.json blockml.srcDir, default blocks.
 * Without a package.json, the folder the FQN path of `fqn` hangs from.
 */
export function sourceRootFor(file: string, fqn: string): string | undefined {
  const root = packageRootOf(file);
  if (root !== undefined) {
    return normalize(packageSrcDir(root));
  }
  return blocksRootFromFile(file, fqn);
}

/**
 * Absolute path of the generated file for a definition: always under this compile's output
 * directory, also for definitions of other packages. Packages ship no generated SCAD.
 */
export function generatedFilePath(fqn: string, extension: "scad" | "json", outputBasePath: string): string {
  return joinPosix(outputBasePath, pathForManifestation(fqn, extension));
}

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

export function isInside(file: string, root: string): boolean {
  const normalizedFile = normalize(file);
  const normalizedRoot = normalize(root);
  return normalizedRoot.length > 0 && normalizedFile.startsWith(`${normalizedRoot}/`);
}

export function blocksRootFromFile(file: string, fqn: string): string | undefined {
  const suffix = `/${fqn.split(".").join("/")}.bml`;
  const normalized = normalize(file);
  if (!normalized.endsWith(suffix)) {
    return undefined;
  }
  return normalized.slice(0, normalized.length - suffix.length);
}

export function normalize(file: string): string {
  return file.replace(/\\/g, "/").replace(/\/+$/, "");
}
