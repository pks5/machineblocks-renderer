import { type CompileReport } from "@blockml/cli";
import { type BindingPlan } from "@machineblocks/scad-render-target";
import { type EngineChoice } from "./engine.js";
/** Options of compile; mirrors machineblocks compile. Exactly one of selector and file. */
export interface CompileOptions {
    /** Project root; relative paths resolve against it. */
    rootDir: string;
    /** One BlockML type selector: an exact FQN, pkg.*, or pkg.**. */
    selector?: string;
    /** A BML file of the project whose root definition is a Block or a Set. */
    file?: string;
    /**
     * Geometry engine whose compile target is used: an engine id, or the manifest of an engine the
     * caller has loaded. Default package.json machineblocks.engine, else openscad-wasm.
     */
    engine?: string | EngineChoice;
    /** ConfigSet FQN for this run; replaces the configSet target option. */
    configSet?: string;
    /** Output directory relative to rootDir. Default outputDir of the compile target. */
    out?: string;
    /** Write files to disk. Default false: nothing is written and files carry content. */
    write?: boolean;
}
/** CompileReport of machineblocks compile. */
export interface MachineBlocksCompileReport extends CompileReport {
    /**
     * Binding plan of each compiled block file, keyed by its path in files.
     * Omitted when the run failed, compiled no block file, or used a target other than machineblocks-v3-scad.
     */
    customizer?: Record<string, BindingPlan>;
}
/**
 * Compile the selected blocks with the target of the selected geometry engine and return one
 * CompileReport. Never throws; every failure is a diagnostic. Calls run one after another:
 * BlockML holds the registered targets and their options per process.
 */
export declare function compile(options: CompileOptions): Promise<MachineBlocksCompileReport>;
//# sourceMappingURL=compile.d.ts.map