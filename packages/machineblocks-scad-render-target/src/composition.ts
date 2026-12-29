import type { BlockDefinition } from "@blockml/bom";
import { presetTarget } from "@machineblocks/render";

export { compositionChildren, compositionTemplate, hasDirectives } from "@machineblocks/render";

/** A BlockPresets catalog is JSON. Every other emitted block is SCAD. */
export function artifactExtension(
  block: BlockDefinition,
  registry: { get(fqn: string): { block: BlockDefinition } | undefined },
): "json" | "scad" {
  return presetTarget(block, registry).kind === "none" ? "scad" : "json";
}
