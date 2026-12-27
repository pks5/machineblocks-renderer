import type { BlockDefinition } from "@blockml/bom";
export { presetTarget, type PresetTarget } from "@machineblocks/render";
interface BlockLookup {
    get(fqn: string): {
        block: BlockDefinition;
    } | undefined;
}
export declare function plannedOutputPath(block: BlockDefinition, registry: BlockLookup): {
    ok: true;
    path: string;
} | {
    ok: false;
    code: string;
    message: string;
};
//# sourceMappingURL=preset-target.d.ts.map