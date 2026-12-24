import { type CompileReport } from "@blockml/cli";
/** Options of compile; mirrors machineblocks compile. Exactly one of selector and file. */
export interface CompileOptions {
    /** Project root; relative paths resolve against it. */
    rootDir: string;
    /** One BlockML type selector: an exact FQN, pkg.*, or pkg.**. */
    selector?: string;
    /** A BML file of the project whose root definition is a Block or a Set. */
    file?: string;
    /** ConfigSet FQN for this run; replaces the configSet target option. */
    configSet?: string;
    /** Output directory relative to rootDir. Default blockml.targets outputDir, else scad. */
    out?: string;
    /** Write files to disk. Default false: nothing is written and files carry content. */
    write?: boolean;
}
/**
 * Compile the selected blocks with target machineblocks-v3-scad and return one
 * CompileReport. Never throws; every failure is a diagnostic.
 */
export declare function compile(options: CompileOptions): Promise<CompileReport>;
//# sourceMappingURL=compile.d.ts.map