import { readdir, readFile } from "node:fs/promises";
import { homedir } from "node:os";
import * as path from "node:path";
import type { OpenScadFontFile } from "../engine.js";
import { VIRTUAL_FONTS_DIRECTORY } from "../engine.js";
import { fontFileMatches, readFontFaces } from "./fontNames.js";

const FONT_FILE = /\.(ttf|otf|ttc)$/i;

/** com.machineblocks.bml.geometry.openscad.Fonts system font locations. */
export function defaultFontDirectories(
  platform: NodeJS.Platform = process.platform,
  home: string = homedir(),
  env: NodeJS.ProcessEnv = process.env,
): string[] {
  if (platform === "darwin") {
    return ["/System/Library/Fonts", "/Library/Fonts", path.posix.join(home, "Library/Fonts")];
  }
  if (platform === "win32") {
    const windows = env.WINDIR ?? env.windir ?? "C:\\Windows";
    const local = env.LOCALAPPDATA;
    return [
      path.win32.join(windows, "Fonts"),
      ...(local ? [path.win32.join(local, "Microsoft", "Windows", "Fonts")] : []),
    ];
  }
  return [
    "/usr/share/fonts",
    "/usr/local/share/fonts",
    path.posix.join(home, ".fonts"),
    path.posix.join(home, ".local/share/fonts"),
  ];
}

async function walk(directory: string, files: string[]): Promise<void> {
  let entries;
  try {
    entries = await readdir(directory, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      await walk(full, files);
    } else if (entry.isFile() && FONT_FILE.test(entry.name)) {
      files.push(full);
    }
  }
}

function virtualPath(file: string, used: Set<string>): string {
  const base = path.basename(file);
  let name = base;
  let n = 2;
  while (used.has(name.toLowerCase())) {
    const ext = path.extname(base);
    name = `${path.basename(base, ext)}-${n}${ext}`;
    n += 1;
  }
  used.add(name.toLowerCase());
  return `${VIRTUAL_FONTS_DIRECTORY}/${name}`;
}

/**
 * Resolves requested font names against installed fonts. Missing names are omitted.
 * Only matching files are read into the result.
 */
export async function findSystemFonts(
  requested: readonly string[],
  directories: readonly string[] = defaultFontDirectories(),
): Promise<OpenScadFontFile[]> {
  const wanted = [...new Set(requested.map((name) => name.trim()).filter(Boolean))];
  if (wanted.length === 0) {
    return [];
  }
  const candidates: string[] = [];
  for (const directory of directories) {
    await walk(directory, candidates);
  }
  const found: OpenScadFontFile[] = [];
  const used = new Set<string>([
    "fonts.conf",
    "liberationsans-regular.ttf",
    "liberationsans-bold.ttf",
    "liberationsans-italic.ttf",
    "liberationsans-bolditalic.ttf",
  ]);
  const remaining = new Set(wanted);
  for (const file of candidates) {
    if (remaining.size === 0) {
      break;
    }
    let bytes: Uint8Array;
    try {
      bytes = new Uint8Array(await readFile(file));
    } catch {
      continue;
    }
    const faces = readFontFaces(bytes);
    const hits = [...remaining].filter((name) => fontFileMatches(faces, name));
    if (hits.length === 0) {
      continue;
    }
    for (const name of hits) {
      remaining.delete(name);
    }
    found.push({ path: virtualPath(file, used), content: bytes });
  }
  return found;
}
