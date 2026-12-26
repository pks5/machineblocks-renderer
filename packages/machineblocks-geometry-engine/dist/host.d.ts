import type { CustomizationPlan, EngineMessage } from "./messages.js";
/** com.machineblocks.bml.geometry.type.CompiledOutput.File */
export interface CompiledFile {
    path: string;
    absolutePath: string;
    rootFile: boolean;
    content?: string;
}
/** com.machineblocks.bml.geometry.type.CompiledOutput */
export interface CompiledOutput {
    target: string;
    rootDir: string;
    outDir?: string;
    files: CompiledFile[];
    customizer?: Record<string, unknown>;
}
/** Reads a file by real absolute path (`/` separators); undefined when it does not exist. */
export type EngineFileReader = (absolutePath: string) => Promise<string | Uint8Array | undefined>;
export interface EngineHostContext {
    readFile: EngineFileReader;
    /** Compiles another definition by FQN; rejects when that compile fails. */
    compileDefinition(fqn: string): Promise<CompiledOutput>;
}
/** com.machineblocks.bml.geometry.type.PreparedGeometry */
export interface PreparedGeometry {
    /** Structured-cloneable, opaque to the host. */
    payload: unknown;
    warnings: EngineMessage[];
    customization?: CustomizationPlan;
}
export interface PreparedPresetGeometry extends PreparedGeometry {
    parameterSets: string[];
}
/** The `host` export of an engine's host module. */
export interface GeometryEngineHost {
    prepareModel(output: CompiledOutput, context: EngineHostContext): Promise<PreparedGeometry>;
    preparePresets(target: CompiledOutput, catalog: CompiledOutput, context: EngineHostContext): Promise<PreparedPresetGeometry>;
}
export interface GeometryEngineHostModule {
    host: GeometryEngineHost;
}
//# sourceMappingURL=host.d.ts.map