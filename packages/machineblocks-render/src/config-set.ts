import type { BlockDefinition } from "@blockml/bom";
import type { RenderContext } from "@blockml/compiler";
import { CONFIG_SET_MISSING, CONFIG_SET_UNKNOWN } from "./diagnostics.js";
import { isConfigSet, isRenderBlock } from "./dispatch.js";
import { CONFIG_SET_FQN } from "./fqn.js";
import { presetTarget } from "./preset-target.js";
import { isInside, normalize } from "./project.js";

type Registry = RenderContext["session"]["typeRegistry"];

const CONFIG_SET_FILE = "com/machineblocks/bml/core/ConfigSet.bml";

export function needsConfigSet(block: BlockDefinition, registry: Registry): boolean {
  if (!isRenderBlock(block, registry) || isConfigSet(block, registry)) {
    return false;
  }
  return presetTarget(block, registry).kind === "none";
}

export function resolveConfigSet(
  registry: Registry,
  sourceRoot: string,
): { ok: true; fqn: string } | { ok: false; code: string; message: string } {
  const project = firstConcrete(registry, sourceRoot);
  if (project) {
    return { ok: true, fqn: project };
  }
  const coreRoot = coreBlocksRoot(registry);
  const core = coreRoot === undefined ? undefined : firstConcrete(registry, coreRoot);
  if (core) {
    return { ok: true, fqn: core };
  }
  return {
    ok: false,
    code: CONFIG_SET_MISSING,
    message: "No concrete ConfigSet in the project or in @machineblocks/core.",
  };
}

export function requireConfigSet(
  registry: Registry,
  fqn: string,
): { ok: true; fqn: string } | { ok: false; code: string; message: string } {
  const document = registry.get(fqn);
  if (!document || !isConfigSet(document.block, registry) || document.block.abstract === true) {
    return {
      ok: false,
      code: CONFIG_SET_UNKNOWN,
      message: `${fqn} is not a concrete ConfigSet.`,
    };
  }
  return { ok: true, fqn };
}

function firstConcrete(registry: Registry, root: string): string | undefined {
  const hits: { fqn: string; path: string }[] = [];
  for (const fqn of registry.keys()) {
    const document = registry.get(fqn);
    if (!document || document.block.abstract === true || !isConfigSet(document.block, registry)) {
      continue;
    }
    if (!isInside(document.source.filePath, root)) {
      continue;
    }
    hits.push({ fqn, path: relativeTo(document.source.filePath, root) });
  }
  hits.sort((left, right) => (left.path < right.path ? -1 : left.path > right.path ? 1 : 0));
  return hits[0]?.fqn;
}

function coreBlocksRoot(registry: Registry): string | undefined {
  const file = normalize(registry.get(CONFIG_SET_FQN)?.source.filePath ?? "");
  const marker = `/${CONFIG_SET_FILE}`;
  const index = file.lastIndexOf(marker);
  if (index <= 0) {
    return undefined;
  }
  return file.slice(0, index);
}

function relativeTo(file: string, root: string): string {
  return normalize(file).slice(normalize(root).length + 1);
}
