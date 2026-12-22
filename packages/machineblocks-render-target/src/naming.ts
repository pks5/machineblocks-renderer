/**
 * Prefix for SCAD locals the generator invents.
 * Property locals and customizer parameters stay unprefixed.
 * Hidden customizer variables use HIDDEN_CUSTOMIZER_PREFIX.
 * Change this constant and recompile to rewrite every generated file.
 */
export const GENERATED_LOCAL_PREFIX = "gen_";

export function generatedLocal(name: string): string {
  return `${GENERATED_LOCAL_PREFIX}${name}`;
}

/**
 * Prefix for every hidden customizer variable.
 * Visible customizer parameters stay unprefixed.
 * Change this constant and recompile to rewrite every generated file.
 */
export const HIDDEN_CUSTOMIZER_PREFIX = "hlp_";

export function hiddenCustomizer(name: string): string {
  return `${HIDDEN_CUSTOMIZER_PREFIX}${name}`;
}

/** mb__ plus the FQN segments joined by double underscores. */
export function moduleNameForManifestation(fqn: string): string {
  return `mb__${fqn.split(".").join("__")}`;
}

/** The FQN segments as a path, relative to the output directory. */
export function pathForManifestation(fqn: string, extension: "scad" | "json"): string {
  return `${fqn.split(".").join("/")}.${extension}`;
}

export function scadModuleName(definitionFqn: string): string {
  return moduleNameForManifestation(definitionFqn);
}

/** Path relative to the output directory. The class name is the file, not an extra directory. */
export function scadOutputPath(definitionFqn: string): string {
  return pathForManifestation(definitionFqn, "scad");
}

export function jsonOutputPath(definitionFqn: string): string {
  return pathForManifestation(definitionFqn, "json");
}
