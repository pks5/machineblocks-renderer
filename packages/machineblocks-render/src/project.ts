import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { packageSrcDir } from "@blockml/framework";
import { pathForManifestation } from "./naming.js";
import { joinPosix } from "./paths.js";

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
 * directory, also for definitions of other packages.
 */
export function generatedFilePath(fqn: string, extension: string, outputBasePath: string): string {
  return joinPosix(outputBasePath, pathForManifestation(fqn, extension));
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
