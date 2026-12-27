/** Reads the flat options the host merged from blockml.target.options and blockml.targets. */
export function readTargetOptions(targetOptions) {
    if (targetOptions === null || typeof targetOptions !== "object") {
        return {};
    }
    const record = targetOptions;
    const options = {};
    if (typeof record.mbLibPath === "string" && record.mbLibPath.length > 0) {
        options.mbLibPath = record.mbLibPath;
    }
    if (typeof record.settingsFormat === "string") {
        options.settingsFormat = record.settingsFormat;
    }
    if (typeof record.configSet === "string" && record.configSet.length > 0) {
        options.configSet = record.configSet;
    }
    return options;
}
//# sourceMappingURL=options.js.map