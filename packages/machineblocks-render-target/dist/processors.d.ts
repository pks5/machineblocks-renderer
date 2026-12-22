import type { RenderContext, RenderOutput } from "@blockml/compiler";
import type { BlockProcessor, CompileBlock, RenderEngine } from "@blockml/block-render-engine";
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
//# sourceMappingURL=processors.d.ts.map