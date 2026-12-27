import { join } from "node:path";
import type { Diagnostic } from "@blockml/bom";
import type { CompileReport, ValidateReport } from "@blockml/cli";
import { TARGET_NAME } from "@machineblocks/scad-render-target";

/**
 * Codes of @blockml/cli for the same causes. compileReportExitCode and
 * validateReportExitCode return 2 for an error whose code starts with BML_CLI_.
 */
export const CLI_USAGE = "BML_CLI_USAGE";
export const CLI_FILE_NOT_FOUND = "BML_CLI_FILE_NOT_FOUND";
export const CLI_INTERNAL_ERROR = "BML_CLI_INTERNAL_ERROR";
export const CLI_TARGET_BOOTSTRAP = "BML_CLI_TARGET_BOOTSTRAP";
export const CLI_UNKNOWN_TARGET = "BML_CLI_UNKNOWN_TARGET";

type Origin = NonNullable<Diagnostic["origin"]>;

/** An error at line 1, column 1 of file. */
export function hostError(code: string, message: string, file: string, origin: Origin): Diagnostic {
  return { severity: "error", code, message, source: { file, line: 1, column: 1 }, origin };
}

export function cliError(code: string, message: string, file: string): Diagnostic {
  return hostError(code, message, file, "cli");
}

/** Rules of the MachineBlocks render target the host applies before or after compile. */
export function targetError(code: string, message: string, file: string): Diagnostic {
  return hostError(code, message, file, "target");
}

export function packageJsonOf(rootDir: string): string {
  return join(rootDir, "package.json");
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function hasErrors(diagnostics: readonly Diagnostic[]): boolean {
  return diagnostics.some((diagnostic) => diagnostic.severity === "error");
}

/** A compile report for a run that stopped before any file was planned. */
export function stoppedCompile(
  rootDir: string,
  outDir: string | undefined,
  diagnostics: Diagnostic[],
  target: string = TARGET_NAME,
): CompileReport {
  return {
    success: !hasErrors(diagnostics),
    target,
    rootDir,
    ...(outDir !== undefined ? { outDir } : {}),
    written: false,
    diagnostics,
    files: [],
  };
}

export function stoppedValidate(diagnostics: Diagnostic[]): ValidateReport {
  return { success: false, blocksTested: 0, blocksWithErrors: 0, diagnostics };
}

/** Drops exact repeats, such as the bootstrap diagnostics every compileProject run reports. */
export function uniqueDiagnostics(diagnostics: readonly Diagnostic[]): Diagnostic[] {
  const seen = new Set<string>();
  return diagnostics.filter((diagnostic) => {
    const key = JSON.stringify([
      diagnostic.severity,
      diagnostic.code,
      diagnostic.message,
      diagnostic.origin,
      diagnostic.source?.file,
      diagnostic.source?.line,
      diagnostic.source?.column,
    ]);
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}
