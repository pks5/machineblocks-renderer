import type { BlockDefinition } from "@blockml/bom";
import type { RenderContext } from "@blockml/compiler";
export interface ProcessorRef {
    baseType: string;
}
export interface DispatchTarget<T extends ProcessorRef = ProcessorRef> {
    processors: readonly T[];
    delegates: readonly DispatchTarget<T>[];
}
/** Authored baseType FQNs, then ancestors loaded in the registry. Nearest type first. */
export declare function baseTypeChain(block: BlockDefinition, registry: RenderContext["session"]["typeRegistry"]): string[];
export declare function isConfigSet(block: BlockDefinition, registry: RenderContext["session"]["typeRegistry"]): boolean;
export declare function isRenderBlock(block: BlockDefinition, registry: RenderContext["session"]["typeRegistry"]): boolean;
/** Exact FQN, then the nearest baseType. Delegates use the same two steps. */
export declare function selectProcessor<T extends ProcessorRef>(block: BlockDefinition, registry: RenderContext["session"]["typeRegistry"], target: DispatchTarget<T>): T | undefined;
//# sourceMappingURL=dispatch.d.ts.map