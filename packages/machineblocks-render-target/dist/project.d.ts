export declare const DEFAULT_OUTPUT_DIR = "scad";
/** Nearest directory above `file` that holds a package.json. */
export declare function packageRootOf(file: string): string | undefined;
/**
 * Source folder of the package that owns `file`: package.json blockml.srcDir, default blocks.
 * Without a package.json, the folder the FQN path of `fqn` hangs from.
 */
export declare function sourceRootFor(file: string, fqn: string): string | undefined;
/**
 * Absolute path of the generated file for a definition: always under this compile's output
 * directory, also for definitions of other packages. Packages ship no generated SCAD.
 */
export declare function generatedFilePath(fqn: string, extension: "scad" | "json", outputBasePath: string): string;
/** A relative mbLibPath resolves against the project root. A missing one takes the installed library. */
export declare function resolveMbLibPath(configured: string | undefined, rootDir: string | undefined): string | undefined;
/**
 * The installed SCAD library, as seen from the project first and from this package second.
 * A core package that still ships the library (up to 3.0.2) stands in for it.
 */
export declare function defaultMbLibPath(rootDir: string | undefined): string | undefined;
export declare function isInside(file: string, root: string): boolean;
export declare function blocksRootFromFile(file: string, fqn: string): string | undefined;
export declare function normalize(file: string): string;
//# sourceMappingURL=project.d.ts.map