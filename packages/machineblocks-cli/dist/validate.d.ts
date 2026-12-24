import { type ValidateReport } from "@blockml/cli";
/** Options of validate; mirrors machineblocks validate. */
export interface ValidateOptions {
    rootDir: string;
    /** Validate only this file; mutually exclusive with all. */
    file?: string;
    /** Validate every registry document, npm libraries included. */
    all?: boolean;
}
/** validateProject of @blockml/cli. Never throws; an exception becomes BML_CLI_INTERNAL_ERROR. */
export declare function validate(options: ValidateOptions): ValidateReport;
//# sourceMappingURL=validate.d.ts.map