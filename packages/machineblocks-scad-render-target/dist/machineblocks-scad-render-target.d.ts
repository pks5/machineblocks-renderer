import type { CompileRequest, CompileScopeKind, RenderContext, RenderOutput, RenderTarget } from "@blockml/compiler";
import type { BlockProcessor, RenderEngine } from "@blockml/block-render-engine";
import { type DispatchTarget } from "@machineblocks/render";
export declare class MachineBlocksScadRenderTarget implements RenderTarget, DispatchTarget<BlockProcessor> {
    readonly name = "machineblocks-v3-scad";
    readonly accepts: CompileScopeKind[];
    readonly engine: RenderEngine;
    readonly processors: BlockProcessor[];
    readonly delegates: DispatchTarget<BlockProcessor>[];
    private readonly options;
    constructor(engine: RenderEngine);
    render(request: CompileRequest, ctx: RenderContext): RenderOutput;
}
//# sourceMappingURL=machineblocks-scad-render-target.d.ts.map