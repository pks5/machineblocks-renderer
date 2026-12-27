export type HelpTopic = "validate" | "compile" | "init" | "update";
export interface ValidateArgs {
    command: "validate";
    file?: string;
    all: boolean;
    json: boolean;
}
/** Exactly one of selector and file is set. */
export interface CompileArgs {
    command: "compile";
    selector?: string;
    file?: string;
    /** Id of the geometry engine for this run. */
    engine?: string;
    configSet?: string;
    /** Output directory for this run, relative to the project root. */
    out?: string;
    json: boolean;
}
export interface InitArgs {
    command: "init";
    packageFqn: string;
    srcDir?: string;
    noInstall: boolean;
}
export interface UpdateArgs {
    command: "update";
    noInstall: boolean;
}
export type HostCommand = {
    command: "help";
    topic?: HelpTopic;
} | ValidateArgs | CompileArgs | InitArgs | UpdateArgs | {
    command: "usage";
    message: string;
    topic?: HelpTopic;
    json?: boolean;
};
/** A compile argument that ends in .bml or contains a path separator is a file, not a selector. */
export declare function isFileArgument(arg: string): boolean;
export declare function parseArgs(argv: readonly string[]): HostCommand;
//# sourceMappingURL=args.d.ts.map