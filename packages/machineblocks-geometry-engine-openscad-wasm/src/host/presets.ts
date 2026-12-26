import * as path from "node:path";
import type { CompiledOutput } from "@machineblocks/geometry-engine";
import { outputFile } from "./collect.js";

/** The catalog writes its .json at the path of T, next to T's .scad; else its first .json. */
export function presetFileOf(catalog: CompiledOutput, targetScad: string): string | undefined {
  const expected = path.resolve(targetScad.replace(/\.scad$/, ".json"));
  return (
    catalog.files.find((file) => path.resolve(file.absolutePath) === expected)?.absolutePath ??
    outputFile(catalog, ".json")
  );
}

export function parameterSetNames(text: string, file: string): string[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new Error(`${path.basename(file)} is not valid JSON: ${(error as Error).message}`);
  }
  const sets = (parsed as { parameterSets?: unknown } | null)?.parameterSets;
  if (!sets || typeof sets !== "object" || Array.isArray(sets)) {
    throw new Error(`${path.basename(file)} has no parameterSets.`);
  }
  const names = Object.keys(sets);
  if (names.length === 0) {
    throw new Error(`${path.basename(file)} defines no parameter sets.`);
  }
  return names;
}
