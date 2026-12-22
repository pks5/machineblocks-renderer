export declare const DEFAULT_OUTPUT_DIR = "scad";
/** Nearest directory above `file` that holds a package.json. */
export declare function packageRootOf(file: string): string | undefined;
/**
 * Source folder of the package that owns `file`: package.json blockml.srcDir, default blocks.
 * Without a package.json, the folder the FQN path of `fqn` hangs from.
 */
export declare function sourceRootFor(file: string, fqn: string): string | undefined;
/** The package's own blockml.targets["machineblocks-v3-scad"].outputDir, else scad. */
export declare function outputDirOf(packageRoot: string): string;
/**
 * Absolute path of the generated file for a definition.
 * Inside the host's source folder: under this compile's output directory.
 * Elsewhere: under the defining package's root plus that package's output directory.
 */
export declare function generatedFilePath(definition: {
    fqn: string;
    filePath: string;
}, extension: "scad" | "json", outputBasePath: string, sourceRoot: string | undefined): string;
/** A relative mbLibPath resolves against the project root. A missing one takes the core default. */
export declare function resolveMbLibPath(configured: string | undefined, rootDir: string | undefined): string | undefined;
/** The project itself when it is @machineblocks/core with lib/block.scad, else the installed core. */
export declare function defaultMbLibPath(rootDir: string | undefined): string | undefined;
export declare function isInside(file: string, root: string): boolean;
export declare function blocksRootFromFile(file: string, fqn: string): string | undefined;
export declare function normalize(file: string): string;
//# sourceMappingURL=project.d.ts.map