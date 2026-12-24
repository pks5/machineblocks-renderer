import { resolve } from "node:path";
import { loadConfig, validateProject, type ValidateReport } from "@blockml/cli";
import { CLI_INTERNAL_ERROR, cliError, errorMessage, packageJsonOf, stoppedValidate } from "./report.js";

/** Options of validate; mirrors machineblocks validate. */
export interface ValidateOptions {
  rootDir: string;
  /** Validate only this file; mutually exclusive with all. */
  file?: string;
  /** Validate every registry document, npm libraries included. */
  all?: boolean;
}

/** validateProject of @blockml/cli. Never throws; an exception becomes BML_CLI_INTERNAL_ERROR. */
export function validate(options: ValidateOptions): ValidateReport {
  const rootDir = resolve(options.rootDir);
  try {
    loadConfig(rootDir);
  } catch (error) {
    return stoppedValidate([cliError(CLI_INTERNAL_ERROR, errorMessage(error), packageJsonOf(rootDir))]);
  }
  try {
    return validateProject({
      rootDir,
      ...(options.file !== undefined ? { file: options.file } : {}),
      ...(options.all === true ? { all: true } : {}),
    });
  } catch (error) {
    return stoppedValidate([cliError(CLI_INTERNAL_ERROR, errorMessage(error), rootDir)]);
  }
}
