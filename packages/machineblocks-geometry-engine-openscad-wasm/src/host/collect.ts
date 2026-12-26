import * as path from "node:path";
import {
  collectScadFiles,
  type CollectedScad,
  type ScadReference,
} from "@machineblocks/scad-renderer";
import type { CompiledOutput, EngineHostContext, EngineMessage } from "@machineblocks/geometry-engine";

const SHOWN = 3;

/** Forward-slash absolute path, as collectScadFiles expects on every platform. */
export function toScadPath(fsPath: string): string {
  return fsPath.replace(/\\/g, "/");
}

/** Absolute path of the first non-root output with this extension. */
export function outputFile(output: CompiledOutput, extension: string): string | undefined {
  return output.files.find((file) => !file.rootFile && file.absolutePath.endsWith(extension))?.absolutePath;
}

function location(file: string | undefined, line?: number): string {
  if (!file) {
    return "";
  }
  return line ? ` (${path.basename(file)}:${line})` : ` (${path.basename(file)})`;
}

function more(total: number): string {
  return total > SHOWN ? ` …and ${total - SHOWN} more.` : "";
}

function references(list: readonly ScadReference[]): string {
  return list
    .slice(0, SHOWN)
    .map((reference) => `${reference.reference}${location(reference.from, reference.line)}`)
    .join(", ");
}

/** Readable message when the collected files cannot be rendered, or undefined. */
export function collectionProblem(scadPath: string, collected: CollectedScad): string | undefined {
  const name = path.basename(scadPath);
  if (collected.limitExceeded) {
    const { limit, max, reference } = collected.limitExceeded;
    const what = limit === "maxFiles" ? `${max} files` : `${Math.round(max / 1048576)} MiB`;
    return `${name} uses more than ${what}; collection stopped at ${reference.reference}${location(reference.from, reference.line)}.`;
  }
  if (collected.missing.length > 0) {
    return `${name} uses files that do not exist: ${references(collected.missing)}.${more(collected.missing.length)}`;
  }
  return undefined;
}

/**
 * FQN of the definition whose generated file a reference names, when that file lies under the
 * output directory: the render target writes each definition at its FQN path there.
 */
export function generatedDefinition(reference: ScadReference, outDir: string): string | undefined {
  const target = path.resolve(path.dirname(reference.from), reference.reference);
  const relative = path.relative(path.resolve(outDir), target);
  if (!relative || relative.startsWith("..") || path.isAbsolute(relative) || !relative.endsWith(".scad")) {
    return undefined;
  }
  return relative.slice(0, -".scad".length).split(path.sep).join(".");
}

/**
 * Collects a compiled entry file. Generated files it imports that are missing under the output
 * directory are compiled by FQN through the host, until none is missing.
 */
export async function collectWithImports(
  entry: string,
  output: CompiledOutput,
  context: EngineHostContext,
): Promise<CollectedScad> {
  const attempted = new Set<string>();
  const outDir = output.outDir;
  for (;;) {
    const collected = await collectScadFiles(toScadPath(entry), context.readFile);
    const pending =
      collected.limitExceeded || !outDir
        ? []
        : collected.missing
            .map((reference) => generatedDefinition(reference, outDir))
            .filter((fqn): fqn is string => fqn !== undefined && !attempted.has(fqn));
    if (pending.length === 0) {
      const problem = collectionProblem(entry, collected);
      if (problem) {
        throw new Error(problem);
      }
      return collected;
    }
    for (const fqn of new Set(pending)) {
      attempted.add(fqn);
      await context.compileDefinition(fqn);
    }
  }
}

/** Unresolved references, which do not stop rendering, as warnings at their source. */
export function warningsOf(collected: CollectedScad): EngineMessage[] {
  return collected.unresolved.map((reference) => ({
    severity: "warning",
    message: `Not followed: ${reference.reference}`,
    file: reference.from,
    line: reference.line,
  }));
}
