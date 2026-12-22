import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
import { existsSync, lstatSync, realpathSync } from "node:fs";
import { OUTPUT_ESCAPES_OUT, OUTPUT_OVERWRITES_BML } from "./diagnostics.js";

export type OutputCheck = { ok: true } | { ok: false; code: string; message: string };

/** Checks one emitted path against the output directory, which may not exist yet. */
export function checkOutputPath(outputBasePath: string, filePath: string): OutputCheck {
  const portable = filePath.replaceAll("\\", "/");
  if (portable.length === 0 || isAbsolute(filePath) || portable.startsWith("/") || portable.split("/").includes("..")) {
    return escapes(filePath, outputBasePath);
  }
  const base = realpathLoose(outputBasePath);
  if (base === undefined) {
    return escapes(filePath, outputBasePath);
  }
  const absolute = resolve(base, portable);
  const real = realpathLoose(absolute);
  if (!isInside(base, absolute) || real === undefined || !isInside(base, real)) {
    return escapes(filePath, base);
  }
  if (overwritesBml(absolute)) {
    return { ok: false, code: OUTPUT_OVERWRITES_BML, message: `${filePath} would overwrite a .bml file.` };
  }
  return { ok: true };
}

function escapes(filePath: string, base: string): OutputCheck {
  return { ok: false, code: OUTPUT_ESCAPES_OUT, message: `${filePath} is outside ${base}.` };
}

/** Real path of the nearest existing ancestor plus the missing rest. Undefined for a dangling link. */
function realpathLoose(path: string): string | undefined {
  let existing = resolve(path);
  const rest: string[] = [];
  while (!present(existing)) {
    const parent = dirname(existing);
    if (parent === existing) {
      return undefined;
    }
    rest.unshift(basename(existing));
    existing = parent;
  }
  try {
    return join(realpathSync(existing), ...rest);
  } catch {
    return undefined;
  }
}

function present(path: string): boolean {
  try {
    lstatSync(path);
    return true;
  } catch {
    return false;
  }
}

function overwritesBml(absolute: string): boolean {
  if (!existsSync(absolute)) {
    return false;
  }
  if (absolute.endsWith(".bml")) {
    return true;
  }
  if (!lstatSync(absolute).isSymbolicLink()) {
    return false;
  }
  return realpathSync(absolute).endsWith(".bml");
}

function isInside(root: string, candidate: string): boolean {
  const fromRoot = relative(root, candidate);
  return fromRoot === "" || (!fromRoot.startsWith("..") && !isAbsolute(fromRoot));
}
