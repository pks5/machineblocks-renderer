/**
 * Prefix for SCAD locals the generator invents.
 * Property locals and customizer parameters stay unprefixed.
 * Hidden customizer variables use HIDDEN_CUSTOMIZER_PREFIX.
 * Change this constant and recompile to rewrite every generated file.
 */
export declare const GENERATED_LOCAL_PREFIX = "gen_";
export declare function generatedLocal(name: string): string;
/**
 * Prefix for every hidden customizer variable.
 * Visible customizer parameters stay unprefixed.
 * Change this constant and recompile to rewrite every generated file.
 */
export declare const HIDDEN_CUSTOMIZER_PREFIX = "hlp_";
export declare function hiddenCustomizer(name: string): string;
/** mb__ plus the FQN segments joined by double underscores. */
export declare function moduleNameForManifestation(fqn: string): string;
/** The FQN segments as a path, relative to the output directory. */
export declare function pathForManifestation(fqn: string, extension: "scad" | "json"): string;
export declare function scadModuleName(definitionFqn: string): string;
/** Path relative to the output directory. The class name is the file, not an extra directory. */
export declare function scadOutputPath(definitionFqn: string): string;
export declare function jsonOutputPath(definitionFqn: string): string;
//# sourceMappingURL=naming.d.ts.map