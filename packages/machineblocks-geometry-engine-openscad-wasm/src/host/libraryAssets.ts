import { readdir } from "node:fs/promises";
import * as path from "node:path";
import type { CollectedScad, ScadFile } from "@machineblocks/scad-renderer";
import type { EngineFileReader } from "@machineblocks/geometry-engine";

/** com.machineblocks.bml.geometry.openscad.LibraryAssets */
export const LIBRARY_PACKAGE = "@machineblocks/scad-library";
/** Shipped the library up to version 3.0.2. */
export const LEGACY_LIBRARY_PACKAGE = "@machineblocks/core";
export const LIBRARY_ASSET_DIRECTORY = "pattern";
/** Default projectRoot of collectScadFiles. */
const PROJECT_ROOT = "/project";

/** Real directory the collector placed at the virtual project root. */
function projectDirectory(collected: CollectedScad): string | undefined {
  const real = collected.realPaths[collected.mainPath];
  const prefix = `${PROJECT_ROOT}/`;
  if (!real || !collected.mainPath.startsWith(prefix)) {
    return undefined;
  }
  const relative = collected.mainPath.slice(prefix.length);
  if (!real.endsWith(`/${relative}`)) {
    return undefined;
  }
  return real.slice(0, real.length - relative.length - 1) || "/";
}

/** Name in the directory's package.json; null without package.json. */
async function packageName(readFile: EngineFileReader, directory: string): Promise<string | undefined | null> {
  const content = await readFile(path.posix.join(directory, "package.json"));
  if (content === undefined) {
    return null;
  }
  try {
    const text = typeof content === "string" ? content : new TextDecoder().decode(content);
    const name = (JSON.parse(text) as { name?: unknown }).name;
    return typeof name === "string" ? name : undefined;
  } catch {
    return undefined;
  }
}

/** Roots of the library packages that contain at least one of the files. */
async function libraryRoots(readFile: EngineFileReader, files: readonly string[]): Promise<string[]> {
  const nearest = new Map<string, string | undefined>();
  const names = new Map<string, string | undefined>();
  const roots = new Set<string>();
  for (const file of files) {
    const visited: string[] = [];
    let directory = path.posix.dirname(file);
    let root: string | undefined;
    for (;;) {
      if (nearest.has(directory)) {
        root = nearest.get(directory);
        break;
      }
      visited.push(directory);
      const found = await packageName(readFile, directory);
      if (found !== null) {
        names.set(directory, found);
        root = directory;
        break;
      }
      const parent = path.posix.dirname(directory);
      if (parent === directory) {
        break;
      }
      directory = parent;
    }
    visited.forEach((dir) => nearest.set(dir, root));
    const name = root && names.get(root);
    if (root && (name === LIBRARY_PACKAGE || name === LEGACY_LIBRARY_PACKAGE)) {
      roots.add(root);
    }
  }
  return [...roots];
}

/**
 * Adds the asset files of the MachineBlocks library packages the collected files come from, at
 * the virtual paths that keep their position relative to the collected library files.
 */
export async function withLibraryAssets(collected: CollectedScad, readFile: EngineFileReader): Promise<CollectedScad> {
  const base = projectDirectory(collected);
  if (!base) {
    return collected;
  }
  const realPaths = { ...collected.realPaths };
  const added: ScadFile[] = [];
  const supplied: string[] = [];
  for (const root of await libraryRoots(readFile, Object.values(collected.realPaths))) {
    const directory = path.posix.join(root, LIBRARY_ASSET_DIRECTORY);
    let entries;
    try {
      entries = await readdir(directory, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      const real = path.posix.join(directory, entry.name);
      const relative = path.posix.relative(base, real);
      if (!entry.isFile() || relative.startsWith("..")) {
        continue;
      }
      const virtual = path.posix.join(PROJECT_ROOT, relative);
      const content = realPaths[virtual] ? undefined : await readFile(real);
      if (content !== undefined) {
        realPaths[virtual] = real;
        added.push({ path: virtual, content });
      }
    }
    supplied.push(`${root}/`);
  }
  if (added.length === 0) {
    return collected;
  }
  const files = [...collected.files, ...added].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  const unresolved = collected.unresolved.filter(
    (reference) => reference.reason !== "dynamic" || !supplied.some((root) => reference.from.startsWith(root)),
  );
  return { ...collected, files, realPaths, unresolved };
}
