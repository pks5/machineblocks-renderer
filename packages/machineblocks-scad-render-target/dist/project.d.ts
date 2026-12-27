export { blocksRootFromFile, generatedFilePath, isInside, normalize, packageRootOf, sourceRootFor, } from "@machineblocks/render";
export declare const DEFAULT_OUTPUT_DIR = "scad";
/** A relative mbLibPath resolves against the project root. A missing one takes the installed library. */
export declare function resolveMbLibPath(configured: string | undefined, rootDir: string | undefined): string | undefined;
/**
 * The installed SCAD library, as seen from the project first and from this package second.
 * A core package that still ships the library (up to 3.0.2) stands in for it.
 */
export declare function defaultMbLibPath(rootDir: string | undefined): string | undefined;
//# sourceMappingURL=project.d.ts.map