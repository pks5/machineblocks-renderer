/** The FQN segments as a path, relative to the output directory. */
export function pathForManifestation(fqn, extension) {
    return `${fqn.split(".").join("/")}.${extension}`;
}
export function jsonOutputPath(definitionFqn) {
    return pathForManifestation(definitionFqn, "json");
}
//# sourceMappingURL=naming.js.map