import type { BlockDefinition } from "@blockml/bom";
import { pathForManifestation, presetTarget, PRESET_TARGET_OPEN } from "@machineblocks/render";

export { presetTarget, type PresetTarget } from "@machineblocks/render";

interface BlockLookup {
  get(fqn: string): { block: BlockDefinition } | undefined;
}

export function plannedOutputPath(
  block: BlockDefinition,
  registry: BlockLookup,
): { ok: true; path: string } | { ok: false; code: string; message: string } {
  const target = presetTarget(block, registry);
  if (target.kind === "open") {
    return {
      ok: false,
      code: PRESET_TARGET_OPEN,
      message: `${block.type} leaves BlockPresets parameter T open.`,
    };
  }
  if (target.kind === "closed") {
    return { ok: true, path: pathForManifestation(target.fqn, "json") };
  }
  return { ok: true, path: pathForManifestation(block.type, "scad") };
}
