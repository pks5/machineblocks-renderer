import { pathForManifestation, presetTarget, PRESET_TARGET_OPEN } from "@machineblocks/render";
export { presetTarget } from "@machineblocks/render";
export function plannedOutputPath(block, registry) {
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
//# sourceMappingURL=preset-target.js.map