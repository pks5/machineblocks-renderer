import type { BlockDefinition } from "@blockml/bom";
import type { RenderContext, RenderOutput } from "@blockml/compiler";
import type { BlockProcessor, CompileBlock, RenderEngine } from "@blockml/block-render-engine";
import { type CompositeSection } from "./composite.js";
import { type LeafSection } from "./leaf.js";
/** Values resolved for the current render call. */
export interface RenderState {
    mbLibPath?: string;
    configSet?: string;
    /** Source folder of the package that owns the host file. */
    sourceRoot?: string;
}
/** Reads the state captured for the current render call. */
export interface OptionSlot {
    current: RenderState;
}
export declare class ScadSetProcessor implements BlockProcessor {
    private readonly options;
    readonly baseType = "com.machineblocks.bml.core.Set";
    constructor(options: OptionSlot);
    process(block: CompileBlock, engine: RenderEngine, context: RenderContext): RenderOutput;
    compile(block: CompileBlock, context: RenderContext): RenderOutput;
}
export declare class ScadConfigSetProcessor implements BlockProcessor {
    private readonly options;
    readonly baseType = "com.machineblocks.bml.core.ConfigSet";
    constructor(options: OptionSlot);
    process(block: CompileBlock, engine: RenderEngine, context: RenderContext): RenderOutput;
    compile(block: CompileBlock, context: RenderContext): RenderOutput;
}
export declare class ScadBlockPresetsProcessor implements BlockProcessor {
    private readonly options;
    readonly baseType = "com.machineblocks.bml.core.BlockPresets";
    constructor(options: OptionSlot);
    process(block: CompileBlock, engine: RenderEngine, context: RenderContext): RenderOutput;
    compile(block: CompileBlock, context: RenderContext): RenderOutput;
}
export declare class ScadBlockProcessor implements BlockProcessor {
    private readonly options;
    readonly baseType = "com.machineblocks.bml.core.Block";
    constructor(options: OptionSlot);
    process(block: CompileBlock, engine: RenderEngine, context: RenderContext): RenderOutput;
    compile(block: CompileBlock, context: RenderContext): RenderOutput;
}
/** The main file of a block on the block path, leaf or composite, with its customizer section data. */
export declare function buildBlockFile(block: BlockDefinition, outputRelativePath: string, outputBasePath: string, mbLibPath: string, registry: RenderContext["session"]["typeRegistry"], sourceRoot: string | undefined, configSet: string | undefined): {
    output: RenderOutput;
    section?: LeafSection | CompositeSection;
};
/** Leaf path: no directives, no Sub-Blocks, and one NativeBlock child. */
export declare function isLeafBlock(block: BlockDefinition): boolean;
//# sourceMappingURL=processors.d.ts.map