import type { Diagnostic } from "@blockml/bom";
import type { CompileReport, ValidateReport } from "@blockml/cli";
/**
 * Codes of @blockml/cli for the same causes. compileReportExitCode and
 * validateReportExitCode return 2 for an error whose code starts with BML_CLI_.
 */
export declare const CLI_USAGE = "BML_CLI_USAGE";
export declare const CLI_FILE_NOT_FOUND = "BML_CLI_FILE_NOT_FOUND";
export declare const CLI_INTERNAL_ERROR = "BML_CLI_INTERNAL_ERROR";
export declare const CLI_TARGET_BOOTSTRAP = "BML_CLI_TARGET_BOOTSTRAP";
export declare const CLI_UNKNOWN_TARGET = "BML_CLI_UNKNOWN_TARGET";
type Origin = NonNullable<Diagnostic["origin"]>;
/** An error at line 1, column 1 of file. */
export declare function hostError(code: string, message: string, file: string, origin: Origin): Diagnostic;
export declare function cliError(code: string, message: string, file: string): Diagnostic;
/** Rules of the MachineBlocks render target the host applies before or after compile. */
export declare function targetError(code: string, message: string, file: string): Diagnostic;
export declare function packageJsonOf(rootDir: string): string;
export declare function errorMessage(error: unknown): string;
export declare function hasErrors(diagnostics: readonly Diagnostic[]): boolean;
/** A compile report for a run that stopped before any file was planned. */
export declare function stoppedCompile(rootDir: string, outDir: string | undefined, diagnostics: Diagnostic[], target?: string): CompileReport;
export declare function stoppedValidate(diagnostics: Diagnostic[]): ValidateReport;
/** Drops exact repeats, such as the bootstrap diagnostics every compileProject run reports. */
export declare function uniqueDiagnostics(diagnostics: readonly Diagnostic[]): Diagnostic[];
export {};
//# sourceMappingURL=report.d.ts.map