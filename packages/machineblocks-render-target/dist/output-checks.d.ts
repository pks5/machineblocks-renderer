export type OutputCheck = {
    ok: true;
} | {
    ok: false;
    code: string;
    message: string;
};
/** Checks one emitted path against the output directory, which may not exist yet. */
export declare function checkOutputPath(outputBasePath: string, filePath: string): OutputCheck;
//# sourceMappingURL=output-checks.d.ts.map