/** The FQN segments as a path, relative to the output directory. */
export function pathForManifestation(fqn: string, extension: string): string {
  return `${fqn.split(".").join("/")}.${extension}`;
}

export function jsonOutputPath(definitionFqn: string): string {
  return pathForManifestation(definitionFqn, "json");
}
