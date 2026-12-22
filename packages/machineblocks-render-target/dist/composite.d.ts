import type { BlockDefinition } from "@blockml/bom";
import type { RenderContext, RenderOutput } from "@blockml/compiler";
type Registry = RenderContext["session"]["typeRegistry"];
export declare function renderCompositeFile(block: BlockDefinition, outputRelativePath: string, outputBasePath: string, mbLibPath: string, registry: Registry, sourceRoot: string | undefined, configSet: string | undefined): RenderOutput;
export declare function nativePropertyNames(registry: Registry): Set<string>;
export {};
//# sourceMappingURL=composite.d.ts.map