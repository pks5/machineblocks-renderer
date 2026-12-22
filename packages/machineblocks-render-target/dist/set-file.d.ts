import type { BlockDefinition } from "@blockml/bom";
import type { RenderContext, RenderOutput } from "@blockml/compiler";
type Registry = RenderContext["session"]["typeRegistry"];
export declare function renderSetFile(block: BlockDefinition, outputRelativePath: string, outputBasePath: string, mbLibPath: string, sourceRoot: string | undefined, registry: Registry, configSet: string | undefined): RenderOutput;
export {};
//# sourceMappingURL=set-file.d.ts.map