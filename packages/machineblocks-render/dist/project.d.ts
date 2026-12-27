/** Nearest directory above `file` that holds a package.json. */
export declare function packageRootOf(file: string): string | undefined;
/**
 * Source folder of the package that owns `file`: package.json blockml.srcDir, default blocks.
 * Without a package.json, the folder the FQN path of `fqn` hangs from.
 */
export declare function sourceRootFor(file: string, fqn: string): string | undefined;
/**
 * Absolute path of the generated file for a definition: always under this compile's output
 * directory, also for definitions of other packages.
 */
export declare function generatedFilePath(fqn: string, extension: string, outputBasePath: string): string;
export declare function isInside(file: string, root: string): boolean;
export declare function blocksRootFromFile(file: string, fqn: string): string | undefined;
export declare function normalize(file: string): string;
//# sourceMappingURL=project.d.ts.map