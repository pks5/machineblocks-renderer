import type { BlockDefinition } from "@blockml/bom";
export { compositionChildren, compositionTemplate, hasDirectives } from "@machineblocks/render";
/** A BlockPresets catalog is JSON. Every other emitted block is SCAD. */
export declare function artifactExtension(block: BlockDefinition, registry: {
    get(fqn: string): {
        block: BlockDefinition;
    } | undefined;
}): "json" | "scad";
//# sourceMappingURL=composition.d.ts.map