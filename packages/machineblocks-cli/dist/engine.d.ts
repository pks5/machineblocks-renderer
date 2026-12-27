import type { Diagnostic } from "@blockml/bom";
import { type GeometryEngineManifest } from "@machineblocks/geometry-engine";
/** The part of an engine manifest a compile needs. */
export type EngineChoice = Pick<GeometryEngineManifest, "id" | "compileTarget">;
type EngineResult = {
    ok: true;
    engine: EngineChoice;
} | {
    ok: false;
    diagnostic: Diagnostic;
};
/** com.machineblocks.bml.cli.documentation.EngineSelection. Throws when package.json is not valid JSON. */
export declare function selectEngine(requested: string | EngineChoice | undefined, rootDir: string): EngineResult;
export {};
//# sourceMappingURL=engine.d.ts.map