import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { packageSrcDir, packageTargetOverrides } from "@blockml/framework";
import { pathForManifestation } from "./naming.js";
import { dirnamePosix, joinPosix } from "./paths.js";
import { TARGET_NAME } from "./version.js";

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

/** The package's own blockml.targets["machineblocks-v3-scad"].outputDir, else scad. */
export function outputDirOf(packageRoot: string): string {
  try {
    const value = packageTargetOverrides(packageRoot)[TARGET_NAME]?.outputDir;
    if (typeof value === "string" && value.trim().length > 0) {
      return value.trim();
    }
  } catch {
    // An invalid blockml.targets falls back to the default.
  }
  return DEFAULT_OUTPUT_DIR;
}

/**
 * Absolute path of the generated file for a definition.
 * Inside the host's source folder: under this compile's output directory.
 * Elsewhere: under the defining package's root plus that package's output directory.
 */
export function generatedFilePath(
  definition: { fqn: string; filePath: string },
  extension: "scad" | "json",
  outputBasePath: string,
  sourceRoot: string | undefined,
): string {
  const relative = pathForManifestation(definition.fqn, extension);
  const file = normalize(definition.filePath);
  if (file.length === 0 || (sourceRoot !== undefined && isInside(file, sourceRoot))) {
    return joinPosix(outputBasePath, relative);
  }
  const packageRoot = packageRootOf(file);
  if (packageRoot !== undefined) {
    return joinPosix(normalize(packageRoot), joinPosix(outputDirOf(packageRoot), relative));
  }
  const blocksRoot = blocksRootFromFile(file, definition.fqn);
  if (blocksRoot === undefined) {
    return joinPosix(outputBasePath, relative);
  }
  return joinPosix(dirnamePosix(blocksRoot), joinPosix(DEFAULT_OUTPUT_DIR, relative));
}

/** A relative mbLibPath resolves against the project root. A missing one takes the core default. */
export function resolveMbLibPath(configured: string | undefined, rootDir: string | undefined): string | undefined {
  if (configured !== undefined) {
    if (isAbsolute(configured) || rootDir === undefined) {
      return configured;
    }
    return normalize(resolve(rootDir, configured));
  }
  return defaultMbLibPath(rootDir);
}

/** The project itself when it is @machineblocks/core with lib/block.scad, else the installed core. */
export function defaultMbLibPath(rootDir: string | undefined): string | undefined {
  if (rootDir !== undefined && isCorePackage(rootDir)) {
    return normalize(resolve(rootDir));
  }
  const bases = rootDir === undefined ? [import.meta.url] : [join(rootDir, "package.json"), import.meta.url];
  for (const base of bases) {
    try {
      return normalize(dirname(createRequire(base).resolve(`${MACHINEBLOCKS_CORE}/package.json`)));
    } catch {
      continue;
    }
  }
  return undefined;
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

function isCorePackage(rootDir: string): boolean {
  try {
    const pkg = JSON.parse(readFileSync(join(rootDir, "package.json"), "utf8")) as { name?: unknown };
    return pkg.name === MACHINEBLOCKS_CORE && existsSync(join(rootDir, "lib", "block.scad"));
  } catch {
    return false;
  }
}
