import { presetTarget } from "@machineblocks/render";
export { compositionChildren, compositionTemplate, hasDirectives } from "@machineblocks/render";
/** A BlockPresets catalog is JSON. Every other emitted block is SCAD. */
export function artifactExtension(block, registry) {
    return presetTarget(block, registry).kind === "none" ? "scad" : "json";
}
//# sourceMappingURL=composition.js.map