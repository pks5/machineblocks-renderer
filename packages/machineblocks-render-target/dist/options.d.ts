export interface MachineBlocksTargetOptions {
    mbLibPath?: string;
    settingsFormat?: string;
    /** ConfigSet FQN for a geometry block or a set. */
    configSet?: string;
}
/** Reads the flat options the host merged from blockml.target.options and blockml.targets. */
export declare function readTargetOptions(targetOptions: unknown): MachineBlocksTargetOptions;
//# sourceMappingURL=options.d.ts.map