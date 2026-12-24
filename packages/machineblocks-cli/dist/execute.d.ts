/** Exit code and printed lines. With json, lines holds exactly one JSON document for stdout. */
export interface HostResult {
    code: number;
    lines: string[];
    json?: boolean;
}
export declare function execute(argv: readonly string[], rootDir: string): Promise<HostResult>;
//# sourceMappingURL=execute.d.ts.map