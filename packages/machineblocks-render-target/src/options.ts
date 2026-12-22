export interface MachineBlocksTargetOptions {
  mbLibPath?: string;
  settingsFormat?: string;
  /** ConfigSet FQN for a geometry block or a set. */
  configSet?: string;
}

/** Reads the flat options the host merged from blockml.target.options and blockml.targets. */
export function readTargetOptions(targetOptions: unknown): MachineBlocksTargetOptions {
  if (targetOptions === null || typeof targetOptions !== "object") {
    return {};
  }
  const record = targetOptions as Record<string, unknown>;
  const options: MachineBlocksTargetOptions = {};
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
